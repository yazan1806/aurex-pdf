"""AcroForm editing. Caller discards the in-memory document if validation fails."""
import datetime
import json
import math
import re
from decimal import Decimal
import pymupdf as pdf

if __package__:
    from .editing import FIELD_TYPES, region, field_action, write_text
else:
    from editing import FIELD_TYPES, region, field_action, write_text

FLAGS_REQUIRED = pdf.PDF_FIELD_IS_REQUIRED
FLAGS_READONLY = pdf.PDF_FIELD_IS_READ_ONLY
RULES = ("none", "email", "date", "integer", "number", "phone", "postal", "letters", "digits")


def owner(doc, ref):
    """Field dictionaries may be either combined widgets or separate parents."""
    visited = set()
    while doc.xref_get_key(ref, "T")[0] == "null":
        if ref in visited:
            raise ValueError("This form contains a circular field hierarchy.")
        visited.add(ref)
        typ, value = doc.xref_get_key(ref, "Parent")
        if typ != "xref":
            break
        ref = int(value.split()[0])
    return ref


def refs(doc, xref, key):
    kind, raw = doc.xref_get_key(xref, key)
    if kind == "xref":
        raw = doc.xref_object(int(raw.split()[0]), compressed=True)
    if not re.fullmatch(r"\[\s*(?:\d+\s+0\s+R\s*)*\]", raw):
        raise ValueError("This document uses an unsupported field array.")
    return [int(v) for v in re.findall(r"(\d+)\s+0\s+R", raw)]


def radio_state(value):
    """Serialize a PDF name, including literal punctuation and whitespace."""
    safe = b"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_"
    return "/" + "".join(chr(c) if c in safe else f"#{c:02X}" for c in value.encode("utf8"))


def decoded_name(raw):
    encoded = re.sub(rb"#([0-9a-fA-F]{2})", lambda m: bytes([int(m[1],16)]), raw.encode())
    return encoded.decode("utf8",errors="replace")


def shaped_label(doc, choice, width, height):
    """Render complex scripts via MuPDF's shaping engine for the small caption appearance.
    The AcroForm export state and readable label remain Unicode strings.
    """
    size=min(11,height*.64)
    if width<8 or height<6:
        raise ValueError("Draw a larger box for the option labels.")
    scale=min(4,2400/width)
    with pdf.open() as scratch:
        label=scratch.new_page(width=width,height=height)
        write_text(label,label.rect,choice,{"size":size,"color":"#192d4c"})
        pixels=label.get_pixmap(matrix=pdf.Matrix(scale,scale))
    ref=doc.get_new_xref()
    doc.update_object(ref,f"<</Type/XObject/Subtype/Image/Width {pixels.width}/Height {pixels.height}"
                          "/ColorSpace/DeviceRGB/BitsPerComponent 8>>")
    doc.update_stream(ref,pixels.samples)
    return ref


def radio_label(page, ref, temporary, choice, row, side):
    """Keep the label inside both widget appearances so deletion leaves no page text."""
    doc=page.parent
    try:
        encoded=choice.encode("cp1252").hex()
        size=min(11,side*.65,(row.width-side-6)/pdf.get_text_length(choice,fontsize=1))
        if size<4:
            raise ValueError("Draw a larger box for the option labels.")
        resources="<</Font<</Caption<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>>>>>"
        text=(f"q .1 .18 .3 rg BT /Caption {size:.4f} Tf {side+5:.4f} {side/2-size*.36:.4f} Td "
              f"<{encoded}> Tj ET Q\n").encode("ascii")
    except UnicodeEncodeError:
        width=row.width-side-6
        image=shaped_label(doc,choice,width,side)
        resources=f"<</XObject<</Caption {image} 0 R>>>>"
        text=f"q {width:.4f} 0 0 {side:.4f} {side+5:.4f} 0 cm /Caption Do Q\n".encode("ascii")
    off=doc.xref_get_key(ref,"AP/N/Off")[1]
    on=doc.xref_get_key(ref,"AP/N/"+temporary)[1]
    for stream_ref in (off,on):
        xref=int(stream_ref.split()[0])
        doc.xref_set_key(xref,"BBox",f"[0 0 {row.width:.5f} {side:.5f}]")
        doc.xref_set_key(xref,"Resources",resources)
        doc.update_stream(xref,doc.xref_stream(xref)+text)
    doc.xref_set_key(ref,"AP/N",f"<</Off {off} {radio_state(choice)} {on}>>")
    bounds=pdf.Rect([float(x) for x in doc.xref_get_key(ref,"Rect")[1].strip("[]").split()])
    bounds.x1=bounds.x0+row.width*(bounds.width/side)
    doc.xref_set_key(ref,"Rect","["+" ".join(f"{p:.5f}" for p in bounds)+"]")


def options(w):
    return [v[0] if isinstance(v, (tuple,list)) else v for v in w.choice_values or []]


def field_value(doc, w, kind):
    if kind=="signature":
        return "Signed" if w.is_signed else ""
    if kind=="radio":
        typ, value = doc.xref_get_key(owner(doc, w.xref), "V")
        return value[1:] if typ=="name" else (w.field_value or "Off")
    return w.field_value or ""


def validate_spec(spec):
    rule = spec.get("rule","none")
    if rule not in RULES:
        raise ValueError("Unknown input rule.")
    result = {"rule":rule}
    if rule in ("integer", "number"):
        for key in ("minimum","maximum"):
            if spec.get(key) not in ("",None):
                n=float(spec[key])
                if not math.isfinite(n):
                    raise ValueError("The range must use finite numbers.")
                result[key]=n
        if result.get("minimum",-math.inf)>result.get("maximum",math.inf):
            raise ValueError("Minimum exceeds maximum.")
    return result


def stored_spec(doc, ref):
    typ,value = doc.xref_get_key(ref,"AurexValidation")
    if typ=="string":
        spec = json.loads(value)
        if isinstance(spec,dict):
            return validate_spec(spec)
    return {"rule":"none"}


def describe(page, w):
    doc=page.parent
    ref=owner(doc,w.xref)
    kind=next((name for name,code in FIELD_TYPES.items() if w.field_type==code),"button")
    spec=stored_spec(doc,ref)
    if kind=="text" and w.field_flags & pdf.PDF_TX_FIELD_IS_MULTILINE:
        kind="multiline"
    if kind=="text" and spec["rule"]=="date":
        kind="date"
    name=w.field_name or ""
    data=dict(page=page.number, xref=w.xref, type=kind, rect=list(w.rect), name=name, label=w.field_label or "",
              value=field_value(doc,w,kind), options=options(w), required=bool(w.field_flags & FLAGS_REQUIRED),
              readOnly=bool(w.field_flags & FLAGS_READONLY), maxLength=w.text_maxlen or 0, **spec)
    if kind=="radio":
        data["choice"]=decoded_name(w.on_state() or "")
    if kind=="button":
        data["caption"]=w.button_caption or name
        # The only action Aurex executes in a button is a local page jump.
        if doc.xref_get_key(w.xref,"A/S")[1]=="/GoTo":
            dest=doc.xref_get_key(w.xref,"A/D")[1]
            m=re.match(r"\[\s*(\d+)\s+0\s+R",dest)
            if m:
                data["destination"]=next((i+1 for i in range(len(doc)) if doc.page_xref(i)==int(m[1])), None)
    return data


def fields(doc, pages):
    return [describe(p,w) for n in pages for p in (doc[n],) for w in p.widgets()]


def field(page, xref):
    w=next((w for w in page.widgets() if w.xref==int(xref)), None)
    if not w:
        raise ValueError("The selected field no longer exists.")
    return w


def validate_value(item, value):
    kind=item["type"]
    if kind=="button":
        return
    empty=value in (None,"") or not str(value).strip()
    if kind in ("checkbox","radio"):
        empty=value in (False,None,"","Off","false")
    if empty:
        if item["required"]:
            raise ValueError("A value is required.")
        return
    s=str(value)
    if item["maxLength"] and len(s)>item["maxLength"]:
        raise ValueError(f'Use at most {item["maxLength"]} characters.')
    rule=item["rule"]
    if rule=="email" and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+",s):
        raise ValueError("Enter an email address.")
    if rule=="date":
        try:
            if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}",s):
                raise ValueError
            datetime.date.fromisoformat(s)
        except ValueError:
            raise ValueError("Enter a calendar date in YYYY-MM-DD format.") from None
    if rule in ("number","integer"):
        if not re.fullmatch(r"[+-]?\d+" if rule=="integer" else r"[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)",s):
            raise ValueError("Enter a whole number." if rule=="integer" else "Enter a number.")
        number=Decimal(s.replace(",","."))
        if number<Decimal(str(item.get("minimum","-Infinity"))) or number>Decimal(str(item.get("maximum","Infinity"))):
            raise ValueError("Number outside the permitted range.")
    if rule=="phone" and not (re.fullmatch(r"\+?[\d ()-]+",s) and 6<=sum(c.isdigit() for c in s)<=15):
        raise ValueError("Enter a phone number with 6–15 digits.")
    if rule=="postal" and not re.fullmatch(r"[^\W_][\w -]{1,14}",s):
        raise ValueError("Enter a postal code.")
    if rule=="letters" and not all(c.isalpha() or c in " -'’" for c in s):
        raise ValueError("Use letters only.")
    if rule=="digits" and not s.isdecimal():
        raise ValueError("Use digits only.")


def configure(page, ref, q, kind):
    doc=page.parent
    owner_ref=owner(doc,ref)
    if kind=="button":
        num=int(q["destination"])-1
        if not 0<=num<len(doc):
            raise ValueError("Choose an existing destination page.")
        doc.xref_set_key(ref,"A",f"<</S /GoTo /D [{doc.page_xref(num)} 0 R /Fit]>>")
    if kind in ("text","multiline","date"):
        spec=validate_spec({**q,"rule":"date"} if kind=="date" else q)
        length=int(q.get("maxLength") or 0)
        if length<0 or length>2147483647:
            raise ValueError("Maximum length must be zero or a positive whole number.")
        doc.xref_set_key(owner_ref,"MaxLen",str(10 if kind=="date" else length) if length or kind=="date" else "null")
        doc.xref_set_key(owner_ref,"AurexValidation",pdf.get_pdf_str(json.dumps(spec)))
    if "label" in q:
        doc.xref_set_key(owner_ref,"TU",pdf.get_pdf_str(q["label"]) if q["label"] else "null")
    flags=doc.xref_get_key(owner_ref,"Ff")
    if flags[0]!="int":
        flags=("int",str(field(page,ref).field_flags))
    flags=int(flags[1])
    for key,bit in (("readOnly",FLAGS_READONLY),("required",FLAGS_REQUIRED)):
        if key in q:
            flags=flags|bit if q[key] else flags&~bit
    doc.xref_set_key(owner_ref,"Ff",str(flags))


def create(page,q,names):
    doc=page.parent
    kind=q["type"]
    name=q["name"].strip()
    if not name or "." in name or name in names or "\0" in name:
        raise ValueError("Choose a unique field name without periods.")
    rect=region(page,q["rect"])
    choices=[str(c).strip() for c in q.get("options",[]) if str(c).strip()]
    if kind in ("radio","dropdown","list") and len(choices)!=len(set(choices)):
        raise ValueError("Each option needs a distinct value.")
    if kind=="radio":
        if len(choices)<2 or rect.height/len(choices)<9 or rect.width<32:
            raise ValueError("Enter at least two choices and draw a taller box for the group.")
        if any(c=="Off" or not c.isprintable() or len(c.encode())>100 for c in choices):
            raise ValueError("Use short, printable radio values other than Off.")
        height=rect.height/len(choices)
        side=min(18,height-2)
        kids=[]
        for i,choice in enumerate(choices):
            mid=rect.y0+height*(i+.5)
            w=pdf.Widget()
            w.field_type=pdf.PDF_WIDGET_TYPE_RADIOBUTTON
            w.field_name=name
            temporary=f"Pick{i}"
            w.field_value=temporary
            w.field_flags=FLAGS_REQUIRED if q.get("required") else 0
            w.rect=pdf.Rect(rect.x0,mid-side/2,rect.x0+side,mid+side/2)
            w.border_width=1
            w.border_color=(.17,.29,.45)
            w.fill_color=(.97,.98,1)
            ref=page.add_widget(w).xref
            kids.append(ref)
            radio_label(page,ref,temporary,choice,pdf.Rect(rect.x0,mid-side/2,rect.x1,mid+side/2),side)
        parent=owner(doc,kids[0])
        if set(refs(doc,parent,"Kids"))!=set(kids):
            raise ValueError("The radio group could not be assembled.")
        for ref in kids:
            doc.xref_set_key(ref,"AS","/Off")
        doc.xref_set_key(parent,"V","/Off")
        ref=kids[0]
    elif kind=="button":
        caption=q.get("caption","").strip() or name
        w=pdf.Widget()
        w.field_type=pdf.PDF_WIDGET_TYPE_BUTTON
        w.field_name=name
        w.button_caption=caption
        w.text_fontsize=min(12,rect.height*.55,(rect.width-6)/max(.1,pdf.get_text_length(caption,fontsize=1)))
        if w.text_fontsize<4:
            raise ValueError("Draw a larger rectangle for the button.")
        w.rect=rect
        w.text_color=(0.06,0.22,0.5)
        w.fill_color=(.85,.92,1)
        ref=page.add_widget(w).xref
    else:
        field_action(page,{**q,"action":"addField","rect":list(rect),"options":choices})
        ref=next(w.xref for w in page.widgets() if w.field_name==name)
    configure(page,ref,q,kind)
    names.add(name)
    return ref


def change(page,w,q):
    doc=page.parent
    ref=w.xref
    old=describe(page,w)
    if w.is_signed:
        raise ValueError("Signed fields cannot be changed here.")
    if q["action"]=="formDelete":
        if old["type"]=="radio":
            parent=owner(doc,ref)
            for p in doc:
                for choice in list(p.widgets()):
                    if owner(doc,choice.xref)==parent:
                        p.delete_widget(choice)
        else:
            page.delete_widget(w)
        return
    dest=owner(doc,ref)
    name=q.get("name",old["name"]).strip()
    if name!=old["name"]:
        if ("." in old["name"] or not name or "." in name or "\0" in name or
            any(f.field_name==name for p in doc for f in p.widgets())):
            raise ValueError("Use a unique, flat field name. Hierarchical names cannot be changed.")
        doc.xref_set_key(dest,"T",pdf.get_pdf_str(name))
    if "rect" in q and old["type"]!="radio":
        w.rect=region(page,q["rect"])
        if old["type"]=="button":
            w.button_caption=q.get("caption") or old["caption"]
        w.update()
    configure(page,ref,{**old,**q},old["type"])


def fill(page, w, value):
    doc=page.parent
    data=describe(page,w)
    if data["readOnly"]:
        raise ValueError("This field is read-only.")
    try:
        validate_value(data,value)
    except ValueError as exc:
        raise ValueError(f'{data["name"]} — {exc}') from exc
    if data["type"]=="radio":
        parent=owner(doc,w.xref)
        choices=refs(doc,parent,"Kids")
        states={}
        for ref in choices:
            key=doc.xref_get_key(ref,"AP/N")[1]
            if doc.xref_get_key(ref,"AP/N")[0]=="xref":
                key=doc.xref_object(int(key.split()[0]),compressed=True)
            match=next((v for v in re.findall(r"/([^\s/<>]+)",key) if v!="Off"),None)
            if not match:
                raise ValueError("Cannot determine radio option values.")
            states[ref]="/"+match
        new=next((v for v in states.values() if decoded_name(v[1:])==value),"/Off")
        if new=="/Off" and value not in ("Off","",None):
            raise ValueError("Choose a listed radio option.")
        for ref in choices:
            doc.xref_set_key(ref,"AS",new if states[ref]==new else "/Off")
        doc.xref_set_key(parent,"V",new)
    else:
        field_action(page,dict(action="fill",xref=w.xref,value=value))


def set_order(page,order):
    doc=page.parent
    original=refs(doc,page.xref,"Annots")
    widgets={w.xref for w in page.widgets()}
    if set(order)!=widgets or len(order)!=len(widgets):
        raise ValueError("Include each field on this page exactly once.")
    items=iter(order)
    final=[next(items) if ref in widgets else ref for ref in original]
    doc.xref_set_key(page.xref,"Annots","["+" ".join(f"{r} 0 R" for r in final)+"]")
    doc.xref_set_key(page.xref,"Tabs","/A")


def scan_boxes(page):
    """Find blank, ruled rectangles on largely image-based pages at bounded resolution."""
    bounds=page.rect*page.derotation_matrix
    if not any((pdf.Rect(i["bbox"]) & bounds).get_area()>=bounds.get_area()*.35 for i in page.get_image_info()):
        return []
    import numpy as np
    scale=min(2,3000/max(bounds.width,bounds.height))
    if scale<.7:
        return []
    pix=page.get_pixmap(matrix=page.derotation_matrix*pdf.Matrix(scale,scale),
                        colorspace=pdf.csGRAY,annots=False)
    dark=np.frombuffer(pix.samples,dtype=np.uint8).reshape((pix.height,pix.width))<160
    # Pair nearly identical upper and lower lines. Both sides must be continuous,
    # and the interior may only contain a small amount of scanner noise.
    lines=[]
    result=[]
    inset=max(2,round(2*scale))
    for y,row in enumerate(dark):
        changes=np.flatnonzero(np.diff(row,prepend=False,append=False))
        spans=changes.reshape((-1,2))
        for left,right in spans[(spans[:,1]-spans[:,0])>=8*scale]:
            if left<1 or right>=pix.width or right-left>pix.width*.94:
                continue
            for x1,x2,top in reversed(lines):
                if y-top>120*scale:
                    break
                if abs(x1-left)>inset or abs(x2-right)>inset or y-top<8*scale:
                    continue
                width=(right-left)/scale
                height=(y-top)/scale
                check=width<=32 and height<=32 and .8<=width/height<=1.2
                if not check and (width<45 or height<12):
                    continue
                inner=dark[top+inset:y-inset,left+inset:right-inset]
                if not inner.size or inner.mean()>.01:
                    continue
                if any(dark[top:y,max(0,x-inset):x+inset].any(axis=1).mean()<.92 for x in (left,right)):
                    continue
                result.append((pdf.Rect(left/scale,top/scale,right/scale,y/scale),
                               "checkbox" if check else "multiline" if height>=48 else "text"))
                break
            lines.append((left,right,y))
            if len(lines)>2000 or len(result)>250:
                return result
    return result


def detect(page,names):
    """Offer blank vector boxes, square check areas, rules and underscore runs for review."""
    width=(page.rect*page.derotation_matrix).width
    words=page.get_text("words")
    used=[w.rect for w in page.widgets()]
    used.extend(a.rect for a in page.annots())
    used.extend(link["from"] for link in page.get_links() if "from" in link)
    boxes=[]
    for path in page.get_drawings():
        if path["type"] not in ("s","fs"):
            continue
        for item in path["items"]:
            if item[0]=="re":
                r=item[1]
                if 8<=r.width<=32 and 8<=r.height<=32 and .8<=r.width/r.height<=1.2:
                    boxes.append((r,"checkbox"))
                elif 45<=r.width<=width*.94 and 12<=r.height<=120:
                    boxes.append((r,"multiline" if r.height>=48 else "text"))
            if item[0]=="l":
                a,b=item[1:3]
                if abs(a.y-b.y)<.8 and 48<=abs(b.x-a.x)<=width*.89:
                    boxes.append((pdf.Rect(min(a.x,b.x),a.y-17,max(a.x,b.x),a.y),"text"))
    for w in words:
        if re.fullmatch("_+",w[4]) and w[2]-w[0]>=45:
            boxes.append((pdf.Rect(w[:4]),"text"))
    boxes.extend(scan_boxes(page))
    found=[]
    for r,kind in sorted(boxes,key=lambda pair:(pair[0].y0,pair[0].x0)):
        if r.y0<0 or r.x0<0 or any(r.intersects(s) for s in used):
            continue
        if any(r.contains(pdf.Point((w[0]+w[2])/2,(w[1]+w[3])/2)) and w[4].strip("_") for w in words):
            continue
        adjacent=[w for w in words if (w[2]<=r.x0 and r.x0-w[2]<150 or
                   kind=="checkbox" and 0<=w[0]-r.x1<=120) and r.y0-4<=(w[1]+w[3])/2<=r.y1+4]
        label=" ".join(w[4] for w in adjacent).strip(" _:")
        stem=(label or f"Field {page.number+1}-{len(found)+1}").replace("."," ").strip()[:80] or "Field"
        name=stem
        serial=2
        while name in names:
            name=f"{stem} {serial}"
            serial+=1
        names.add(name)
        used.append(r)
        found.append(dict(name=name,type=kind,page=page.number,rect=list(r),label=label))
    return found


def calculation_formula(spec):
    if not isinstance(spec, dict) or spec.get("operation") not in ("add", "subtract", "multiply", "divide"):
        raise ValueError("Unknown calculation.")
    if any(not isinstance(spec.get(key), str) or not spec[key] for key in ("left", "right")):
        raise ValueError("Choose two operand fields.")
    return {key: spec[key] for key in ("left", "right", "operation")}


def calculation_value(spec, values):
    from decimal import DecimalException, InvalidOperation
    try:
        left, right = (Decimal(str(values[spec[key]]).replace(",", ".")) for key in ("left", "right"))
        if not left.is_finite() or not right.is_finite():
            raise InvalidOperation
        if spec["operation"] == "add":
            result = left + right
        elif spec["operation"] == "subtract":
            result = left - right
        elif spec["operation"] == "multiply":
            result = left * right
        else:
            result = left / right
    except (KeyError, DecimalException):
        raise ValueError("Enter valid numeric operands and avoid division by zero.") from None
    if not result.is_finite() or abs(result.adjusted()) > 100:
        raise ValueError("The calculation is outside the supported numeric range.")
    return format(result.normalize(), "f")


def recalculate(doc, override=None):
    """Evaluate stored arithmetic formulas without executing PDF JavaScript."""
    items = {item["name"]: item for item in fields(doc, range(len(doc)))
             if item["type"] in ("text", "multiline")}
    values = {name: item["value"] for name, item in items.items()}
    formulas = {}
    for name, item in items.items():
        kind, raw = doc.xref_get_key(owner(doc, item["xref"]), "AurexCalculation")
        if kind == "string":
            formulas[name] = calculation_formula(json.loads(raw))
    if override:
        name, spec = override
        if name not in items or items[name]["readOnly"]:
            raise ValueError("Choose a writable text field for the result.")
        formulas[name] = calculation_formula(spec)
    visiting, complete = set(), set()

    def evaluate(name):
        if name not in items:
            raise ValueError("A calculation refers to a missing field.")
        if name in visiting:
            raise ValueError("A calculation cannot depend on itself.")
        if name in formulas and name not in complete:
            visiting.add(name)
            spec = formulas[name]
            for key in ("left", "right"):
                evaluate(spec[key])
            values[name] = calculation_value(spec, values)
            validate_value(items[name], values[name])
            if items[name]["readOnly"]:
                raise ValueError("A calculated field must be writable.")
            visiting.remove(name)
            complete.add(name)

    for name in formulas:
        evaluate(name)
    for name in formulas:
        item = items[name]
        if values[name] != item["value"]:
            page = doc[item["page"]]
            fill(page, field(page, item["xref"]), values[name])
    return items, values


def forms(doc,q):
    action=q["action"]
    pages=q.get("pages",range(len(doc)))
    if action=="formCalculate":
        name = q["target"]
        spec = calculation_formula(q)
        items, values = recalculate(doc, (name, spec))
        target = items[name]
        doc.xref_set_key(owner(doc, target["xref"]), "AurexCalculation",
                         pdf.get_pdf_str(json.dumps(spec)) if q.get("automatic") else "null")
        return {"value": values[name]}
    if action=="formList":
        return dict(fields=fields(doc,pages))
    if action=="formCheck":
        issues=[]
        items=fields(doc,pages)
        checked=set()
        for item in items:
            if item["name"] in checked:
                continue
            checked.add(item["name"])
            try:
                validate_value(item,item["value"])
            except ValueError as exc:
                issues.append({**item,"error":str(exc)})
        return {"issues":issues,"count":len(checked)}
    if action=="fieldData":
        return dict(values={i["name"]:i["value"] for i in fields(doc,pages)
                            if i["type"] not in ("button","signature")})
    if action=="importFields":
        values=json.loads(q["text"])
        if not isinstance(values,dict):
            raise ValueError("Choose a JSON object with field names and values.")
        count=0
        imported=set()
        for p in doc:
            for w in list(p.widgets()):
                if w.field_name in values and w.field_name not in imported and w.field_type not in (1,6):
                    if w.field_flags & FLAGS_READONLY:
                        continue
                    fill(p,w,values[w.field_name])
                    imported.add(w.field_name)
                    count+=1
        if count==0:
            raise ValueError("No matching writable fields.")
        recalculate(doc)
        return dict(count=count)
    if action in ("formDetect","formAuto","formCreate"):
        names={w.field_name for p in doc for w in p.widgets()}
        if action=="formDetect":
            return dict(candidates=[c for n in pages for c in detect(doc[n],names)])
        if action=="formAuto":
            for spec in q["candidates"]:
                create(doc[spec["page"]],spec,names)
            return dict(count=len(q["candidates"]))
        return dict(xref=create(doc[q["page"]],q,names))
    page=doc[q["page"]]
    if action=="formOrder":
        set_order(page,q["order"])
    else:
        w=field(page,q["xref"])
        if action=="formFill":
            fill(page,w,q.get("value"))
            recalculate(doc)
        elif action in ("formEdit","formDelete"):
            change(page,w,q)
            recalculate(doc)
        else:
            raise ValueError("Unknown form action.")
    return {}
