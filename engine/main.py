"""Aurex local JSON-lines worker. Only stdout records with an Aurex prefix are IPC."""
import json, sys, os, datetime, re, traceback, gc
import pymupdf as pdf

def emit(**event):
    print("AUREX:"+json.dumps(event,ensure_ascii=True,default=str),flush=True)

def progress(current,total,message="Processing"):
    emit(progress=dict(current=current,total=total,message=message))

def load(src,pw):
    doc=pdf.open(src)
    if not doc.is_pdf or not len(doc): raise ValueError("This file is not a readable PDF.")
    auth=doc.authenticate(pw or "") if doc.is_encrypted or doc.needs_pass or doc.metadata.get("encryption") else 4
    if not auth: raise ValueError("Password required or incorrect.")
    return doc,auth

def process(src,dest,q):
    action=q['action']
    if action=='assistantSupport':
        from assistant import available
        return {'available':available()}
    if action=='formatSupport':
        from office import available
        from archival import validator_available
        return {'office':available(), 'validator':validator_available()}
    if action in ('scanners','scanDevice'):
        from acquisition import scan, devices
        if action=='scanners': return {'devices':devices()}
        return scan(q,dest)
    if action=='convert':
        from conversion import convert
        return convert(src,dest,q,progress)
    if action=='create':
        d=pdf.open()
        d.new_page(width=q.get("width",595),height=q.get("height",842))
        d.save(dest)
        return {}
    if action in ['protect','unprotect','sign','verify','sanitize','sensitive']:
        from security import secure
        return secure(src,dest,q)
    d,auth=load(src,q.get('password'))
    from pages import transfer,resize,optimize,attachment
    from security import is_signed,redact
    if action in ('assistant','attachment','fieldData','extract','ocr','correctOCR') and auth in (1,2) and not d.permissions & pdf.PDF_PERM_COPY:
        raise ValueError("This document restricts copying.")
    if action=='assistant':
        from assistant import assist
        return assist(d,q,progress)
    if action=="attachment":
        attachment(d,q["name"],dest)
        return {}
    if action in ("compare", "compareReport"):
        from comparison import compare, report
        other,other_auth=load(q['path'],q.get('otherPassword'))
        if any(a in (1,2) and not f.permissions & pdf.PDF_PERM_COPY for f,a in [(d,auth),(other,other_auth)]):
            raise ValueError("This document restricts copying.")
        result=compare(d,other,progress)
        if action=="compareReport":
            report(d,other,result["diffs"],dest,progress)
            return {}
        return result
    if action=="exportImage":
        if auth in (1,2) and not d.permissions & pdf.PDF_PERM_COPY:
            raise ValueError("Image extraction is restricted.")
        ref=int(q['xref'])
        if ref not in [s[0] for s in d[q['page']].get_images(full=True)]:
            raise ValueError("This image cannot be extracted separately.")
        pix=pdf.Pixmap(d,ref)
        if pix.colorspace and pix.colorspace.n>3:
            pix=pdf.Pixmap(pdf.csRGB,pix)
        mask=d.extract_image(ref).get("smask")
        if mask and not pix.alpha:
            pix=pdf.Pixmap(pix,pdf.Pixmap(d,mask))
        pix.save(dest,output="png")
        return {}
    if action=="information":
        return dict(count=len(d),metadata=d.metadata,toc=d.get_toc(),attachments=d.embfile_names(),layers=d.get_ocgs(),signed=is_signed(d),permissions=d.permissions,auth=auth)
    if action=="comments":
        return dict(comments=[dict(page=p.number,xref=a.xref,type=a.type[1],replyTo=a.irt_xref,rect=list(a.rect),resolved=d.xref_get_key(a.xref,"State")[1]=="Accepted",**a.info) for p in d for a in p.annots()])
    if action=="blanks":
        return dict(pages=[p.number for p in d if not p.get_text().strip() and (pix:=p.get_pixmap(matrix=pdf.Matrix(.5,.5),colorspace=pdf.csGRAY)).is_unicolor and pix.pixel(0,0)[0]==255])
    if action in ('fieldData','formList','formDetect','formCheck'):
        from forms import forms
        return forms(d,q)
    if auth in (1,2) and action!='inspect' and not d.permissions & pdf.PDF_PERM_MODIFY:
        if action not in ('fill','formFill','importFields') or not d.permissions & pdf.PDF_PERM_FORM: raise ValueError("This file restricts changes. Reopen with its owner password.")
    result={}
    if action=='transfer':
        other,oa=load(q['path'],q.get('otherPassword'))
        if oa in (1,2) and not other.permissions & pdf.PDF_PERM_COPY: raise ValueError("This document restricts copying.")
        result=transfer(d,other,q["pages"])
    elif action=='resizePages':
        resize(d,q["pages"],q["width"],q["height"],q.get("stretch"))
    elif action=='compress' and (q.get("targetKB") or q.get("web")):
        return optimize(d,src,dest,q,progress,load)
    elif action in ('inspectObjects','applyObjects'):
        from objects import objects
        result=objects(d,q)
        if action=='inspectObjects': return result
    elif action=='redact':
        result=redact(d,q)
    elif action=='metadata':
        d.set_metadata({**d.metadata,**q['metadata']})
    elif action=='bookmark':
        d.set_toc(d.get_toc()+[[1,q['text'],q['page']+1]])
    elif action=='link':
        if not re.match(r'^https?://',q['text']): raise ValueError('Enter an http or https address.')
        d[q['page']].insert_link(dict(kind=pdf.LINK_URI,from_=pdf.Rect(q["rect"]),uri=q['text'],**{'from':pdf.Rect(q['rect'])}))
    elif action=='ocr':
        from recognition import ocr
        result=ocr(d,q,progress)
    elif action=='correctOCR':
        from recognition import correct_ocr
        correct_ocr(d,q)
    elif action in ('importFields','formCreate','formEdit','formDelete','formFill','formOrder','formAuto','formCalculate'):
        from forms import forms
        result=forms(d,q)
    else:
        from editing import edit
        result=edit(d,q) or {}
        if action=="inspect": return result
    if dest:
        d.save(dest,garbage=4,deflate=True,use_objstms=1 if action=='compress' else 0,encryption=pdf.PDF_ENCRYPT_KEEP)
        with pdf.open(dest) as check:
            if not len(check): raise ValueError("Empty result")
    return result

if __name__=="__main__":
    from security import confine_worker
    confine_worker()
    for raw in sys.stdin.buffer:
        try:
            request=json.loads(raw)
            result=process(**request)
            gc.collect()
            emit(result=result or {})
        except Exception as e:
            traceback.print_exc(file=sys.stderr)
            e.__traceback__=None
            gc.collect()
            emit(error=str(e) or type(e).__name__)
