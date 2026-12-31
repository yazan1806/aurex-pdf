"""Page geometry, copy, optimization and safe attachment export."""
import math, os, re, zipfile
import pymupdf as pdf

def transfer(doc, other, pages):
    if not pages or len(set(pages))!=len(pages) or any(type(i)!=int or not 0<=i<len(other) for i in pages):
        raise ValueError("Choose distinct source pages.")
    from editing import select_pages
    select_pages(other,pages)
    doc.insert_pdf(other,widgets=True,join_duplicates=False)
    return dict(count=len(pages))

def resize(doc, pages, width, height, stretch=False):
    if not pages or any(not 0<=n<len(doc) for n in pages) or not all(18<=x<=14400 for x in (width,height)):
        raise ValueError("Choose valid pages and a size from 6.35 to 5080 mm.")
    for n in pages:
        page=doc[n]
        if doc.xref_get_key(page.xref,"UserUnit")[0]!="null":
            raise ValueError("Custom PDF user units are unsupported for resize.")
        crop=page.cropbox
        left,bottom=crop.x0,page.mediabox.y1-crop.y1
        sx,sy=width/crop.width,height/crop.height
        if not stretch: sx=sy=min(sx,sy)
        dx=(width-sx*crop.width)/2
        dy=(height-sy*crop.height)/2
        tx,ty=dx-sx*left,dy-sy*bottom
        prefix=f"q {dx:.7f} {dy:.7f} {sx*crop.width:.7f} {sy*crop.height:.7f} re W n {sx:.9f} 0 0 {sy:.9f} {tx:.7f} {ty:.7f} cm\n".encode()
        # Put the original streams in a graphics-state pair. Keep resources, widgets and link actions.
        data=page.read_contents()
        ref=doc.get_new_xref()
        doc.update_object(ref,"<<>>")
        doc.update_stream(ref,prefix+data+b"\nQ\n")
        page.set_contents(ref)
        for ref,*_ in page.annot_xrefs():
            for key in ("Rect","QuadPoints","Vertices","L","CL","InkList"):
                kind,raw=doc.xref_get_key(ref,key)
                if kind=="null": continue
                if kind!="array" or re.search(r"[^0-9.\s+\-\[\]]",raw):
                    raise ValueError("An annotation has unsupported geometry. Flatten it first.")
                idx=iter(range(len(raw)))
                def scale(m):
                    x=float(m.group())
                    return "%.6f"%(x*sy+ty if next(idx)%2 else x*sx+tx)
                doc.xref_set_key(ref,key,re.sub(r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)",scale,raw))
        page.set_mediabox(pdf.Rect(0,0,width,height))

def optimize(doc,src,dest,q,progress,load):
    from editing import edit
    target=int(q.get("targetKB") or 0)*1024
    if target<0: raise ValueError("Target size must be positive.")
    if q.get("web") and doc.metadata.get("encryption"):
        raise ValueError("Unlock the file before optimizing for web viewing.")
    settings=[{}]
    if target:
        settings=[dict(dpi=d,quality=v) for d,v in [(300,94),(220,88),(160,82),(125,72),(96,58),(72,45),(54,32)]]
    best=None
    for i,setting in enumerate(settings):
        progress(i+1,len(settings),"Optimizing PDF")
        with load(src,q.get('password'))[0] if i else doc as trial:
            edit(trial,{**q,**setting})
            data=trial.tobytes(garbage=4,deflate=True,use_objstms=1,encryption=pdf.PDF_ENCRYPT_KEEP)
        if q.get("web"):
            import pikepdf,io
            stream=io.BytesIO()
            with pikepdf.open(io.BytesIO(data)) as out:
                out.save(stream,linearize=True)
            data=stream.getvalue()
        if best is None or len(data)<len(best): best=data
        if not target or len(best)<=target: break
    with pdf.open(stream=best,filetype="pdf") as check:
        if not len(check): raise ValueError("Empty result")
    with open(dest,"wb") as out: out.write(best)
    return dict(metTarget=not target or len(best)<=target, attempts=i+1)

def attachment(doc, name, dest):
    if name not in doc.embfile_names(): raise ValueError("Attachment missing.")
    base=re.split(r"[\\/]",name)[-1]
    base="attachment-"+re.sub(r'[^A-Za-z0-9._ -]',"_",base).strip(". ")[:130]
    with zipfile.ZipFile(dest,"w",zipfile.ZIP_DEFLATED) as out:
        out.writestr(base,doc.embfile_get(name))

def is_signed(doc):
    from security import is_signed as detect
    return detect(doc)
