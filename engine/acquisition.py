"""Windows Image Acquisition. Device enumeration never opens a device."""
import io
import pymupdf as pdf
from PIL import Image, ImageOps

def _sources():
    from win32com.client.dynamic import Dispatch
    manager = Dispatch("WIA.DeviceManager")
    for item in manager.DeviceInfos:
        if int(item.Type) == 1:
            yield item

def devices():
    return [dict(id=str(item.DeviceID), name=str(item.Properties.Item("Name").Value)) for item in _sources()]

def scan_pdf(data, dest, dpi, mode):
    if dpi not in (100,150,200,300,600) or mode not in ("Color","Grayscale","Black and white"):
        raise ValueError("Invalid scan settings")
    with Image.open(io.BytesIO(data)) as original:
        image=ImageOps.exif_transpose(original).convert({"Color":"RGB","Grayscale":"L","Black and white":"1"}[mode])
        buf=io.BytesIO()
        image.save(buf,"PNG")
        with pdf.open() as out:
            page=out.new_page(width=image.width*72/dpi,height=image.height*72/dpi)
            page.insert_image(page.rect,stream=buf.getvalue())
            out.save(dest,deflate=True)
        return dict(width=image.width,height=image.height,dpi=dpi)

def scan(q,dest):
    source=next((x for x in _sources() if str(x.DeviceID)==q["device"]),None)
    if source is None: raise ValueError("Scanner unavailable. Check the connection.")
    dpi=int(q["dpi"])
    if dpi not in (100,150,200,300,600): raise ValueError("Unsupported resolution.")
    try:
        device=source.Connect()
        item=device.Items.Item(1)
        props={int(p.PropertyID):p for p in item.Properties}
        for key in (6147,6148):
            props[key].Value=dpi
        if any(int(props[key].Value)!=dpi for key in (6147,6148)):
            raise ValueError("Scanner did not accept the requested resolution.")
        for extent in (6151,6152):
            if extent in props and props[extent].SubType==1:
                props[extent].Value=props[extent].SubTypeMax
        frame=item.Transfer("{B96B3CAB-0728-11D3-9D7B-0000F81EF32E}")
        data=bytes(frame.FileData.BinaryData)
    except Exception as exc:
        raise ValueError("Unable to capture a page. Check the WIA driver or choose a supported DPI. "+str(exc)) from exc
    return scan_pdf(data,dest,dpi,q["mode"])
