"""Local Aurex PDF mutation engine. The caller must discard doc on any error.

All geometry uses unrotated crop-relative points. xrefs are valid only until
the next operation. Always commit as a new, garbage-collected PDF.
"""
from __future__ import annotations

import base64
import html
import io
import math
import os
import re
import unicodedata
from pathlib import Path

import pymupdf as pdf
from PIL import Image, ImageOps

FONTS = {
    "Arial": ("arial", "arialbd", "ariali", "arialbi"),
    "Times New Roman": ("times", "timesbd", "timesi", "timesbi"),
    "Courier New": ("cour", "courbd", "couri", "courbi"),
    "Segoe UI": ("segoeui", "segoeuib", "segoeuii", "segoeuiz"),
    "Calibri": ("calibri", "calibrib", "calibrii", "calibriz"),
    "Georgia": ("georgia", "georgiab", "georgiai", "georgiaz"),
    "Segoe Script": ("segoesc", "segoescb", "segoesc", "segoescb"),
    "Segoe Print": ("segoepr", "segoeprb", "segoepr", "segoeprb"),
}
FIELD_TYPES = {
    "text": pdf.PDF_WIDGET_TYPE_TEXT, "multiline": pdf.PDF_WIDGET_TYPE_TEXT,
    "date": pdf.PDF_WIDGET_TYPE_TEXT, "signature": pdf.PDF_WIDGET_TYPE_SIGNATURE,
    "checkbox": pdf.PDF_WIDGET_TYPE_CHECKBOX, "dropdown": pdf.PDF_WIDGET_TYPE_COMBOBOX,
    "list": pdf.PDF_WIDGET_TYPE_LISTBOX, "radio": pdf.PDF_WIDGET_TYPE_RADIOBUTTON,
}
ANNOTATIONS = {"highlight", "underline", "strike", "squiggly", "note", "rectangle", "circle",
               "line", "arrow", "ink", "stamp", "freeText", "polygon", "callout"}
ELEMENTS = {"watermark", "header", "footer", "numbers", "bates", "background"}


def bounded(value, lo, hi):
    val = float(value)
    if not lo <= val <= hi:
        raise ValueError(f"Value must be between {lo} and {hi}.")
    return val


def color(code):
    if not re.fullmatch(r"#[a-fA-F0-9]{6}", code):
        raise ValueError("Select an RGB color.")
    return tuple(c / 255 for c in bytes.fromhex(code[1:]))


def bounds(page):
    return page.rect * page.derotation_matrix


def region(page, value):
    if not value or len(value) != 4 or not all(math.isfinite(v) for v in value):
        raise ValueError("Select an area on this page.")
    r = pdf.Rect(value).normalize() & bounds(page)
    if r.width < 0.1 or r.height < 0.1:
        raise ValueError("Draw a larger area on the page.")
    return r


def collect(page):
    spans = []
    for block in page.get_text("dict", flags=pdf.TEXTFLAGS_DICT & ~pdf.TEXT_PRESERVE_IMAGES)["blocks"]:
        for line in block.get("lines", []):
            for s in line["spans"]:
                if not s["text"].strip():
                    continue
                spans.append({"text": s["text"], "rect": list(s["bbox"]), "font": s["font"],
                              "size": round(s["size"], 3), "color": f'#{s["color"]:06x}',
                              "bold": bool(s["flags"] & 16), "italic": bool(s["flags"] & 2),
                              "direction": list(line["dir"]), "block": block["number"]})
    images = [dict(xref=s["xref"], rect=list(s["bbox"]), width=s["width"], height=s["height"])
              for s in page.get_image_info(xrefs=True)]
    comments = []
    for a in page.annots():
        info = a.info
        comments.append(dict(xref=a.xref, type=a.type[1], rect=list(a.bounds), text=info["content"],
                             author=info["title"], date=info["creationDate"], replyTo=a.irt_xref,
                             resolved=page.parent.xref_get_key(a.xref, "State")[1] == "Accepted"))
    fields = []
    for w in page.widgets():
        field_type = next((name for name, kind in FIELD_TYPES.items() if kind == w.field_type), "button")
        if field_type == "text" and w.field_flags & pdf.PDF_TX_FIELD_IS_MULTILINE:
            field_type = "multiline"
        options = [opt[0] if isinstance(opt, (list, tuple)) else opt for opt in (w.choice_values or [])]
        fields.append(dict(xref=w.xref, name=w.field_name, type=field_type, rect=list(w.rect),
                           value=w.field_value or "", options=options,
                           required=bool(w.field_flags & pdf.PDF_FIELD_IS_REQUIRED),
                           readOnly=bool(w.field_flags & pdf.PDF_FIELD_IS_READ_ONLY)))
    return dict(spans=spans, images=images, comments=comments, fields=fields)


def field_action(page, q):
    if q["action"] != "addField":
        w = next((w for w in page.widgets() if w.xref == int(q["xref"])), None)
        if not w:
            raise ValueError("The selected field no longer exists.")
        if q["action"] == "deleteField":
            page.delete_widget(w)
            return
        if w.field_flags & pdf.PDF_FIELD_IS_READ_ONLY:
            raise ValueError("This field is read-only.")
        if w.field_type in (pdf.PDF_WIDGET_TYPE_BUTTON, pdf.PDF_WIDGET_TYPE_SIGNATURE):
            raise ValueError("This field cannot be filled with text.")
        value = q["value"]
        if w.field_type in (pdf.PDF_WIDGET_TYPE_CHECKBOX, pdf.PDF_WIDGET_TYPE_RADIOBUTTON):
            value = (w.on_state() or "Yes") if value not in (False, None, "false", "", "Off", "0") else "Off"
        else:
            value = str(value)
            if w.text_maxlen and len(value) > w.text_maxlen:
                raise ValueError(f"Use at most {w.text_maxlen} characters.")
            if w.choice_values and value and not (w.field_flags & pdf.PDF_CH_FIELD_IS_EDIT):
                choices = [item[0] if isinstance(item, (list, tuple)) else item for item in w.choice_values]
                if value not in choices:
                    raise ValueError("Select an option in the list.")
        w.field_value = value
        w.update()
        if w.field_type in (pdf.PDF_WIDGET_TYPE_CHECKBOX, pdf.PDF_WIDGET_TYPE_RADIOBUTTON):
            # MuPDF writes a string to a separate parent even when /AS is
            # a Name. Keep /V in the same form that independent readers use.
            doc = page.parent
            typ, parent = doc.xref_get_key(w.xref, "Parent")
            as_type, state = doc.xref_get_key(w.xref, "AS")
            if typ == "xref" and as_type == "name":
                doc.xref_set_key(int(parent.split()[0]), "V", state)
        return
    name = q["name"].strip()
    if not name or "." in name or any(f.field_name == name for p in page.parent for f in p.widgets()):
        raise ValueError("Choose a unique field name without periods.")
    w = pdf.Widget()
    kind = q.get("type", "text")
    if kind == "radio" or kind not in FIELD_TYPES:
        raise ValueError("Unsupported form field type.")
    w.field_name = name
    w.field_type = FIELD_TYPES[kind]
    w.field_flags = pdf.PDF_FIELD_IS_REQUIRED if q.get("required") else 0
    w.rect = region(page, q["rect"])
    w.text_fontsize = bounded(q.get("size", 11), 0, 144)
    w.border_color, w.border_width = color(q.get("color", "#495e7d")), 1
    w.fill_color = (0.97, 0.98, 1)
    if kind in {"dropdown", "list"}:
        w.choice_values = [opt.strip() for opt in q.get("options", []) if opt.strip()]
        if not w.choice_values:
            raise ValueError("Enter at least one choice.")
    if kind == "multiline":
        w.field_flags |= pdf.PDF_TX_FIELD_IS_MULTILINE
    if kind == "date":
        w.field_label = f"{name} (YYYY-MM-DD)"
        w.text_maxlen = 10
    page.add_widget(w)


def add_annotation(page, q):
    kind = q["action"]
    text = q.get("text", "")
    stroke = color(q.get("color", "#ffe34a" if kind == "highlight" else "#1462d3"))
    width = bounded(q.get("width", 1.5), 0.1, 100)
    if kind in ("ink", "polygon"):
        points = [(float(x), float(y)) for x, y in q["points"]]
        if len(points) < (2 if kind == "ink" else 3) or any(pdf.Point(pt) not in bounds(page) for pt in points):
            raise ValueError("Draw a path within the page.")
        a = page.add_ink_annot([points]) if kind == "ink" else page.add_polygon_annot(points)
    else:
        if kind in {"line", "arrow"}:
            x, y, x1, y1 = q["rect"]
            if (x == x1 and y == y1) or not all(math.isfinite(z) for z in q["rect"]):
                raise ValueError("Draw a line between two different points.")
        else:
            r = region(page, q["rect"])
        if kind == "note":
            a = page.add_text_annot(r.tl, text)
        elif kind in {"freeText", "callout"}:
            a = page.add_freetext_annot(r, text, fontsize=bounded(q.get("size", 12), 1, 600),
                                        text_color=stroke, callout=q.get("callout"))
        elif kind in {"line", "arrow"}:
            a = page.add_line_annot((x, y), (x1, y1))
            if kind == "arrow":
                a.set_line_ends(pdf.PDF_ANNOT_LE_NONE, pdf.PDF_ANNOT_LE_CLOSED_ARROW)
        elif kind == "stamp":
            stamp = getattr(pdf, "STAMP_" + text.replace(" ", "").title(), pdf.STAMP_Approved)
            a = page.add_stamp_annot(r, stamp=stamp)
        else:
            method = {"rectangle": page.add_rect_annot, "circle": page.add_circle_annot,
                      "strike": page.add_strikeout_annot, "highlight": page.add_highlight_annot,
                      "underline": page.add_underline_annot, "squiggly": page.add_squiggly_annot}
            a = method[kind](r)
    if kind not in {"freeText", "callout"}:
        a.set_colors(stroke=stroke)
    if kind in {"ink", "line", "arrow", "rectangle", "circle", "polygon"}:
        a.set_border(width=width)
    a.set_opacity(bounded(q.get("opacity", 1), 0, 1))
    date = pdf.get_pdf_now()
    a.set_info(title=q.get("author", "Aurex PDF"), content=text, creationDate=date, modDate=date)
    if q.get("replyTo"):
        a.set_irt_xref(int(q["replyTo"]))
    a.update()


def remove_text(page, rects, permanent=False):
    if next(page.annots(types=[pdf.PDF_ANNOT_REDACT]), None):
        raise ValueError("There are unapplied redaction marks on this page. Resolve them first.")
    for r in rects:
        if permanent:
            for a in list(page.annots()):
                if a.rect.intersects(r):
                    page.delete_annot(a)
            for w in list(page.widgets()):
                if w.rect.intersects(r):
                    page.delete_widget(w)
        else:
            # Limit text surgery to the center of the glyph run. Adjacent lines
            # often have overlapping ascender and descender boxes.
            dx = min(.2, r.width * .1)
            r = r + (dx, r.height * .35, -dx, -r.height * .35)
        page.add_redact_annot(r, fill=(0, 0, 0) if permanent else False, cross_out=False)
    if not page.apply_redactions(images=2 if permanent else 0, graphics=2 if permanent else 0, text=0):
        raise ValueError("Could not remove the original content.")


def write_text(page, rect, text, q):
    if not text:
        return
    family = q.get("font", "Arial")
    if family not in FONTS:
        raise ValueError("Choose a substitute font installed on this device.")
    stem = FONTS[family][int(bool(q.get("bold"))) + 2 * int(bool(q.get("italic")))]
    folder = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
    font_path = folder / (stem + ".ttf")
    if not font_path.is_file():
        raise ValueError(f"{family} is unavailable. Choose a different font.")
    size = bounded(q.get("size", 12), 1, 1000)
    leading = bounded(q.get("lineHeight", 1.12), .8, 4)
    code = q.get("color", "#141b29")
    color(code)
    opacity = bounded(q.get("opacity", 1), 0, 1)
    direction = q.get("direction","auto")
    if direction not in ("auto","ltr","rtl"):
        raise ValueError("Choose automatic, left-to-right or right-to-left text.")
    if direction=="auto":
        # Use the first strong character. A single Arabic word in an English
        # paragraph must not make the entire paragraph run right-to-left.
        first = next((unicodedata.bidirectional(c) for c in text
                      if unicodedata.bidirectional(c) in {"L","R","AL"}),"L")
        direction = "rtl" if first in {"R","AL"} else "ltr"
    align = q.get("align", "right" if direction=="rtl" else "left")
    if align not in ("left", "center", "right", "justify"):
        raise ValueError("Unknown text alignment.")
    if direction=="rtl":
        # MuPDF interprets these CSS labels as logical start and end.
        align = {"right":"left","left":"right"}.get(align,align)
    if q.get("background"):
        page.draw_rect(rect, fill=color(q["background"]), color=None, fill_opacity=opacity)
    # MuPDF Story performs Unicode shaping. Explicitly reference the chosen
    # local font and escape all user content, including markup and URI text.
    gap = bounded(q.get("paragraphGap") or 0,0,500)
    if q.get("superscript") and q.get("subscript"):
        raise ValueError("Choose either superscript or subscript.")
    blocks=[]
    for n,line in enumerate(text.replace("\r\n","\n").replace("\r","\n").split("\n")):
        body = html.escape(line) or "&#160;"
        for option, tag in [("underline", "u"), ("strike", "s"), ("superscript", "sup"), ("subscript", "sub")]:
            if q.get(option):
                body = f"<{tag}>{body}</{tag}>"
        blocks.append(f'<div style="padding-top:{gap if n else 0}pt">{body}</div>')
    body="".join(blocks)
    css = (f'@font-face {{ font-family: aurex; src: url("{font_path.name}"); }}'
           f' * {{margin:0; padding:0; font-family:aurex; color:{code}; font-size:{size}pt; '
           f'line-height:{leading}; text-align:{align};}}'
           f' sup,sub {{ font-size:{size*.7}pt; }}')
    first_new_object = page.parent.xref_length()
    space, factor = page.insert_htmlbox(rect, f'<div dir="{direction}">{body}</div>', css=css,
                                   archive=pdf.Archive(str(folder)), opacity=opacity, scale_low=.1)
    if factor <= 0 or space < 0:
        raise ValueError("Text does not fit. Select a larger area or reduce the font size.")
    # Some Windows fonts have supplementary-plane characters. MuPDF emits
    # bare 5-digit scalars for these mappings, which other readers reject.
    # Normalize only the ToUnicode streams of newly embedded fonts.
    doc = page.parent
    for ref, *_ in page.get_fonts():
        if ref < first_new_object:
            continue
        typ, pointer = doc.xref_get_key(ref, "ToUnicode")
        if typ == "xref" and (cmap := int(pointer.split()[0])) >= first_new_object:
            raw = doc.xref_stream(cmap)
            def utf16(match):
                point = int(match[1], 16)
                return b"<" + chr(point).encode("utf-16-be").hex().encode() + b">"
            fixed = re.sub(rb"<([A-Fa-f0-9]{5,6})>(?=\r?\n)", utf16, raw)
            if fixed != raw:
                doc.update_stream(cmap, fixed)
    return factor


def replacements(doc, pages, q):
    needle = q["find"]
    if not needle.strip() or "\n" in needle:
        raise ValueError("Enter a phrase on a single line.")
    def normalized(text):
        value = unicodedata.normalize("NFKD", text)
        return value if q.get("caseSensitive") else value.casefold()

    term = normalized(needle)
    if not term:
        raise ValueError("Enter text to find.")
    total = 0
    for i in pages:
        p = doc[i]
        hits = []
        flags = pdf.TEXTFLAGS_RAWDICT & ~pdf.TEXT_PRESERVE_IMAGES
        for block in p.get_text("rawdict", flags=flags)["blocks"]:
            for line in block.get("lines", []):
                glyphs = [(char, span) for span in line["spans"] for char in span["chars"]]
                chunks = [normalized(char["c"]) for char, _ in glyphs]
                text = "".join(chunks)
                positions = [0]
                for chunk in chunks:
                    positions.append(positions[-1] + len(chunk))
                boundaries = {offset: n for n, offset in enumerate(positions)}
                start = 0
                while (start := text.find(term, start)) >= 0:
                    end = start + len(term)
                    if start in boundaries and end in boundaries:
                        if abs(line["dir"][1]) > .01 or line["dir"][0] < .99:
                            raise ValueError("Find and replace cannot safely edit rotated or vertical text.")
                        first, last = boundaries[start], boundaries[end]
                        selected = glyphs[first:last]
                        rect = pdf.Rect()
                        for char, _ in selected:
                            rect |= pdf.Rect(char["bbox"])
                        # Mixed-direction runs may be visually interleaved with
                        # unrelated characters. Do not remove those characters.
                        for char, _ in glyphs[:first] + glyphs[last:]:
                            box = pdf.Rect(char["bbox"])
                            if rect.contains((box.tl + box.br) / 2):
                                raise ValueError("The match overlaps unrelated text. Edit the paragraph instead.")
                        span = selected[0][1]
                        opts = dict(size=span["size"], color=f'#{span["color"]:06x}',
                                    bold=bool(span["flags"] & 16), italic=bool(span["flags"] & 2))
                        hits.append((rect, opts))
                    start = end
        if not hits:
            continue
        remove_text(p, [rect for rect, _ in hits])
        for rect, opts in hits:
            write_text(p, rect, q.get("text", ""), {**opts, **q})
        total += len(hits)
    if not total:
        raise ValueError("No matching text found.")
    return {"count": total}


def image_data(q):
    if q["action"] == "qr":
        import qrcode
        im = qrcode.make(q["text"]).convert("RGB")
    else:
        source = q.get("path")
        if q.get("_pixels"):
            source = io.BytesIO(q["_pixels"])
        if q.get("data"):
            source = io.BytesIO(base64.b64decode(q["data"].split(",")[-1], validate=True))
        with Image.open(source) as src:
            im = ImageOps.exif_transpose(src).convert("RGBA")
    if q.get("imageCrop"):
        left, top, right, bottom = map(int, q["imageCrop"])
        if not (0 <= left < right <= im.width and 0 <= top < bottom <= im.height):
            raise ValueError("Choose crop coordinates within the image in pixels.")
        im = im.crop((left, top, right, bottom))
    if q.get("flipX"):
        im = ImageOps.mirror(im)
    if q.get("flipY"):
        im = ImageOps.flip(im)
    if q.get("angle"):
        im = im.rotate(-float(q["angle"]), expand=True, resample=Image.Resampling.BICUBIC)
    if q.get("removeBackground"):
        alpha = im.convert("L").point(lambda x: 255 if x < 207 else max(0, 5 * (250 - x)))
        from PIL import ImageChops
        im.putalpha(ImageChops.multiply(alpha, im.getchannel("A")))
    if "opacity" in q:
        mult = bounded(q["opacity"], 0, 1)
        if im.mode != "RGBA":
            im = im.convert("RGBA")
        im.putalpha(im.getchannel("A").point(lambda x: x * mult))
    buf = io.BytesIO()
    im.save(buf, format="PNG")
    return buf.getvalue()


def import_pages(doc, files, at):
    if not files:
        raise ValueError("Choose one or more files.")
    total = 0
    for path in files:
        if Path(path).suffix.lower() == ".pdf":
            with pdf.open(path) as src:
                if not src.is_pdf or src.is_encrypted:
                    raise ValueError("Choose an unlocked PDF.")
                if src.metadata.get("encryption") and not src.permissions & pdf.PDF_PERM_COPY:
                    # A PDF can be open without a password but still have an
                    # owner password and copy restrictions.
                    raise PermissionError("This PDF restricts copying. Unlock a copy with its owner password first.")
                doc.insert_pdf(src, start_at=at + total)
                total += len(src)
        else:
            with Image.open(path) as img:
                for index in range(getattr(img, "n_frames", 1)):
                    img.seek(index)
                    im = ImageOps.exif_transpose(img)
                    size = 842 / max(im.width, im.height)
                    p = doc.new_page(pno=at + total, width=im.width * size, height=im.height * size)
                    buf = io.BytesIO()
                    im.convert("RGBA").save(buf, format="PNG")
                    p.insert_image(p.rect, stream=buf.getvalue())
                    total += 1
    return {"count": total}


def element(page, q, seq):
    kind = q["action"]
    r = bounds(page)
    if kind == "background":
        page.draw_rect(r, color=None, fill=color(q["color"]), overlay=False)
        return
    text = q.get("text", "")
    if kind == "bates":
        text += str(int(q.get("start", 1)) + seq).zfill(int(bounded(q.get("digits", 6), 1, 24)))
    if kind == "numbers":
        text += f"{page.number + 1} / {len(page.parent)}"
    watermark = kind == "watermark"
    size = bounded(q.get("size", 48 if watermark else 11), 1, 1000)
    y = (r.height - size * 1.4) / 2 if watermark else (12 if kind == "header" else r.height - 12 - size * 1.4)
    rect = region(page, (20, y, r.width - 20, y + size * 1.4))
    write_text(page, rect, text, {**q, "size": size, "align": q.get("align", "center"),
                                   "opacity": q.get("opacity", .22 if watermark else 1)})


def delete_pages(doc, pages):
    # Page deletion alone leaves references to removed widgets in /Fields.
    if doc.is_form_pdf:
        for i in pages:
            page = doc[i]
            for widget in list(page.widgets()):
                page.delete_widget(widget)
    if pages:
        doc.delete_pages(pages)


def select_pages(doc, pages):
    if not doc.is_form_pdf:
        doc.select(pages)
        return
    # Document.select strips the AcroForm even when all its pages survive.
    kept = set(pages)
    delete_pages(doc, [i for i in range(len(doc)) if i not in kept])
    order = sorted(kept)
    for new, original in enumerate(pages):
        if order[new] != original:
            old = order.index(original, new)
            doc.move_page(old, new)
            order.insert(new, order.pop(old))


def edit(doc, q):
    """Mutate an authenticated document; return a JSON-serializable result."""
    a = q["action"]
    n = int(q.get("page", 0))
    all_pages = a in ELEMENTS or a in ("reverse", "findReplace")
    pages = list(q.get("pages", range(len(doc)) if all_pages else [n]))
    if (not pages or any(not isinstance(i, int) or i < 0 or i >= len(doc) for i in pages)
            or len(set(pages)) != len(pages)):
        raise ValueError("Choose valid, distinct pages.")
    if a == "compress":
        preset = q.get("preset", "balanced")
        dpi, qual = {"quality": (0, 100), "balanced": (160, 82), "small": (96, 59)}[preset]
        dpi = int(bounded(q.get("dpi", dpi), 0, 2400))
        qual = int(bounded(q.get("quality", qual), 1, 100))
        if dpi or qual < 100:
            doc.rewrite_images(dpi_threshold=dpi + 1 if dpi else None, dpi_target=dpi, quality=qual, bitonal=False)
        if q.get("metadata"):
            doc.set_metadata({})
            doc.del_xml_metadata()
    elif a == "flatten":
        doc.bake(annots=False, widgets=True)
    elif a == "findReplace":
        return replacements(doc, pages, q)
    elif a in {"extract", "order", "reverse"}:
        if a == "order" and len(pages) != len(doc):
            raise ValueError("A reorder must include every page.")
        if a == "reverse":
            indexes = list(range(len(doc)))
            for index, value in zip(pages, reversed(pages)):
                indexes[index] = value
            pages = indexes
        select_pages(doc, pages)
    elif a == "delete":
        if len(pages) == len(doc):
            raise ValueError("Keep at least one page in the document.")
        delete_pages(doc, pages)
    elif a == "duplicate":
        for i in sorted(pages, reverse=True):
            if next(doc[i].widgets(), None):
                raise ValueError("Flatten the form before duplicating pages with fields.")
            doc.fullcopy_page(i, to=i + 1 if i + 1 < len(doc) else -1)
    elif a in {"blank", "merge", "replacePages"}:
        at = int(q.get("at", len(doc) if a != "replacePages" else min(pages)))
        if not 0 <= at <= len(doc):
            raise ValueError("Choose an insertion position within the document.")
        if a != "blank":
            result = import_pages(doc, q["paths"], at)
            if a == "replacePages":
                delete_pages(doc, [i + result["count"] if i >= at else i for i in pages])
            return result
        r = doc[max(0, at - 1)].rect
        doc.new_page(pno=at, width=q.get("width", r.width), height=q.get("height", r.height))
    elif a in ELEMENTS or a in {"rotate", "crop", "orientation"}:
        for index, i in enumerate(pages):
            p = doc[i]
            if a == "rotate":
                angle = int(q.get("angle", 90))
                if angle % 90:
                    raise ValueError("Choose a multiple of 90 degrees.")
                p.set_rotation((p.rotation + angle) % 360)
            elif a == "orientation":
                if (p.rect.width > p.rect.height) != (q["orientation"] == "landscape"):
                    p.set_rotation((p.rotation + 90) % 360)
            elif a == "crop":
                dx, dy = p.cropbox_position
                p.set_cropbox(region(p, q["rect"]) + (dx, dy, dx, dy))
            else:
                element(p, q, index)
    else:
        if not 0 <= n < len(doc):
            raise ValueError("Choose a valid page.")
        p = doc[n]
        if a == "inspect":
            return collect(p)
        if a in {"addField", "fill", "deleteField"}:
            field_action(p, q)
        elif a in ANNOTATIONS:
            add_annotation(p, q)
        elif a in {"deleteComment", "resolve", "reopenComment", "editComment"}:
            annot = p.load_annot(int(q["xref"]))
            if a == "deleteComment":
                p.delete_annot(annot)
            elif a in {"resolve", "reopenComment"}:
                doc.xref_set_key(annot.xref, "StateModel", "(Review)")
                doc.xref_set_key(annot.xref, "State", "(Accepted)" if a == "resolve" else "(None)")
            else:
                annot.set_info(content=q["text"], modDate=pdf.get_pdf_now())
                annot.update()
        elif a in {"insertImage", "qr"}:
            p.insert_image(region(p, q["rect"]), stream=image_data(q), keep_proportion=q.get("keepAspect", True),
                           overlay=not q.get("behind", False))
        elif a == "transformImage":
            ref = int(q["xref"])
            if not ref or ref not in {s[0] for s in p.get_images(full=True)}:
                raise ValueError("Only embedded raster images can be moved.")
            if not q.get("duplicate") and sum(len(pg.get_image_rects(ref)) for pg in doc) != 1:
                raise ValueError("Moving a shared image would change other pages. Choose Duplicate instead.")
            source = doc.extract_image(ref)
            raw = source["image"]
            if source.get("smask"):
                pix = pdf.Pixmap(doc, ref)
                if pix.alpha:
                    pix = pdf.Pixmap(pix, 0)
                raw = pdf.Pixmap(pix, pdf.Pixmap(doc, source["smask"])).tobytes("png")
            data = image_data({**q, "_pixels": raw})
            if not q.get("duplicate"):
                p.delete_image(ref)
            p.insert_image(region(p,q["rect"]), stream=data, keep_proportion=q.get("keepAspect", True),
                           overlay=not q.get("behind", False))
        elif a in {"deleteImage", "replaceImage"}:
            ref = int(q["xref"])
            if not ref or ref not in {s[0] for s in p.get_images(full=True)}:
                raise ValueError("This image is not an independently editable resource.")
            if a == "deleteImage":
                p.delete_image(ref)
            else:
                p.replace_image(ref, stream=image_data(q))
        elif a in {"replaceText", "addText", "redact"}:
            r = region(p, q["rect"])
            if a != "addText":
                remove_text(p, [r], permanent=a == "redact")
            if a != "redact":
                factor = write_text(p, region(p, q.get("target", r)), q.get("text", ""), q)
                return {"scale": factor}
        else:
            raise ValueError(f"Unknown edit operation: {a}")
    return {}
