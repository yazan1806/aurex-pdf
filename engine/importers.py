"""Offline PDF creation. Office documents are parsed as data, never executed."""
import csv
from html import escape
import io
import re
import unicodedata
from zipfile import ZipFile
from xml.etree import ElementTree as ET

import pymupdf as pdf
from PIL import Image, ImageOps, ImageSequence

CSS = """
body {font-family:sans-serif; font-size:11pt; line-height:1.28; margin:0; color:#192839}
p {margin:0 0 5pt}
h1,h2,h3 {color:#143255; margin:10pt 0 6pt}
table {border-collapse:collapse; width:100%; margin:8pt 0; font-size:10pt}
td,th {border:0.65pt solid #bcc8d8; padding:4pt}
th {background-color:#e5edf7}
img {max-width:100%}
"""


def safe(value):
    return escape(str(value if value is not None else "")).replace("\n", "<br/>")


def story(out, html, archive=None, width=595, height=842, margin=38):
    if not html.strip():
        return
    page = pdf.Rect(0, 0, width, height)
    area = page + (margin, margin, -margin, -margin)
    if area.is_empty:
        raise ValueError("This page is too small to lay out.")
    story = pdf.Story(html, user_css=CSS, archive=archive or pdf.Archive())
    def place(i, prev):
        if i and pdf.Rect(prev).height <= 0:
            raise ValueError("A document element could not fit on the page.")
        return page, area, None
    with story.write_with_links(place) as doc:
        out.insert_pdf(doc)


def docx_to_pdf(src, out, warnings):
    from docx import Document
    from docx.text.paragraph import Paragraph
    from docx.text.hyperlink import Hyperlink
    from docx.oxml.ns import qn
    from docx.enum.text import WD_ALIGN_PARAGRAPH

    word = Document(src)
    section = word.sections[0]
    width, height = (section.page_width or 7556500)/12700, (section.page_height or 10693400)/12700
    archive = pdf.Archive()
    image_index = 0

    def inline(run):
        nonlocal image_index
        result = safe(run.text)
        if run.bold:
            result = "<b>" + result + "</b>"
        if run.italic:
            result = "<i>" + result + "</i>"
        if run.underline:
            result = "<u>" + result + "</u>"
        style = ""
        if run.font.size:
            style += f"font-size:{run.font.size.pt}pt;"
        if run.font.color.rgb:
            style += f"color:#{run.font.color.rgb};"
        if style and result:
            result = f'<span style="{style}">{result}</span>'
        for pic in run._r.xpath(".//a:blip"):
            rel_id = pic.get(qn("r:embed"))
            if not rel_id:
                warnings.append("Skipped externally linked Word image.")
                continue
            raw = run.part.related_parts[rel_id].blob
            name = f"picture-{image_index}.png"
            image_index += 1
            buffer = io.BytesIO()
            try:
                with Image.open(io.BytesIO(raw)) as im:
                    im.convert("RGBA").save(buffer, "PNG")
                    w, h = im.size
            except OSError:
                warnings.append("Skipped unsupported Word image.")
                continue
            extent = pic.xpath("ancestor::wp:inline/wp:extent | ancestor::wp:anchor/wp:extent")
            if extent:
                w, h = float(extent[0].get("cx"))/12700, float(extent[0].get("cy"))/12700
            archive.add((buffer.getvalue(), name))
            scale = min(1, (width-80)/max(1,w), (height-90)/max(1,h))
            result += f'<img src="{name}" style="width:{w*scale:.1f}pt;height:{h*scale:.1f}pt"/>'
        return result

    def paragraph(p):
        body = ""
        for part in p.iter_inner_content():
            if isinstance(part, Hyperlink):
                content = "".join(inline(run) for run in part.runs)
                if re.match(r"https?://", part.url, re.I):
                    content = f'<a href="{escape(part.url)}">{content}</a>'
                body += content
            else:
                body += inline(part)
        style = p.style.name if p.style else ""
        tag = {"Title":"h1", "Heading 1":"h1", "Heading 2":"h2", "Heading 3":"h3"}.get(style, "p")
        align = {WD_ALIGN_PARAGRAPH.RIGHT:"right", WD_ALIGN_PARAGRAPH.CENTER:"center",
                 WD_ALIGN_PARAGRAPH.JUSTIFY:"justify"}.get(p.alignment,"left")
        if "List" in style:
            body = "• " + body
        explicit = p._p.xpath("./w:pPr/w:bidi")
        first = next((unicodedata.bidirectional(c) for c in p.text
                      if unicodedata.bidirectional(c) in {"L", "R", "AL"}), "L")
        rtl = (explicit[0].get(qn("w:val"), "1") not in {"0", "false", "off"}
               if explicit else first in {"R", "AL"})
        direction = 'dir="rtl"' if rtl else 'dir="ltr"'
        if rtl:
            align = {"right":"left", "left":"right"}.get(align, align)
        return f'<{tag} {direction} style="text-align:{align}">{body}</{tag}>'

    content = []
    positioned = []
    def flush():
        if content:
            story(out, "".join(content), archive, width, height)
        if positioned:
            if not content:
                out.new_page(width=width, height=height)
            page = out[-1]
            for rect, markup in positioned:
                page.insert_htmlbox(rect, markup, archive=archive,
                                    css=CSS+"body,p {line-height:1.04; margin:0}")
        content.clear()
        positioned.clear()

    if not section.header.is_linked_to_previous:
        content.extend(paragraph(p) for p in section.header.paragraphs)
    for block in word.iter_inner_content():
        if isinstance(block, Paragraph):
            if block.paragraph_format.page_break_before:
                flush()
            frame = block._p.xpath("./w:pPr/w:framePr[@w:hAnchor='page'][@w:vAnchor='page'][@w:x][@w:y][@w:w]")
            if frame:
                x, y, w = (int(frame[0].get(qn("w:"+key))) / 20 for key in ["x","y","w"])
                h = int(frame[0].get(qn("w:h"), "0")) / 20
                positioned.append((pdf.Rect(x,y,min(x+w,width),min(y+h+3,height) if h else height),paragraph(block)))
            elif block.text or block._p.xpath(".//a:blip") or not positioned:
                content.append(paragraph(block))
            if block._p.xpath("./w:pPr/w:sectPr | .//w:br[@w:type='page']"):
                flush()
        else:
            markup = ["<table>"]
            for row in block.rows:
                markup.append("<tr>")
                for cell in row.cells:
                    markup.append("<td>" + "".join(paragraph(p) for p in cell.paragraphs) + "</td>")
                markup.append("</tr>")
            markup.append("</table>")
            frame = block._tbl.xpath("./w:tblPr/w:tblpPr[@w:horzAnchor='page'][@w:vertAnchor='page'][@w:tblpX][@w:tblpY]")
            if frame:
                x, y = (int(frame[0].get(qn("w:"+key))) / 20 for key in ["tblpX","tblpY"])
                positioned.append((pdf.Rect(x,y,width-x,height), "".join(markup)))
            else:
                content.extend(markup)
    if not section.footer.is_linked_to_previous:
        content.extend(paragraph(p) for p in section.footer.paragraphs)
    flush()


def table_markup(rows):
    parts = ["<table>"]
    for i, row in enumerate(rows):
        tag = "td" if i else "th"
        parts.append("<tr>" + "".join(f"<{tag}>{safe(v)}</{tag}>" for v in row) + "</tr>")
    return "".join(parts)+"</table>"


def grid(out, title, rows):
    rows = [list(r) for r in rows if any(c is not None and c != "" for c in r)]
    width = max((len(row) for row in rows), default=0)
    for start in range(0, width, 8):
        chunk = [r[start:start+8] for r in rows]
        label = f"<h2>{safe(title)}</h2>" if title else ""
        story(out, label+table_markup(chunk), width=842, height=595)


def powerpoint(src, out, warnings, progress):
    from pptx import Presentation
    from pptx.enum.shapes import MSO_SHAPE_TYPE
    from pptx.enum.dml import MSO_COLOR_TYPE

    slides = Presentation(src)
    def rgb(color):
        if color.type == MSO_COLOR_TYPE.RGB:
            return "#" + str(color.rgb)
        return ""
    def paint(page, shapes, origin=(0,0), ratio=(1,1)):
        for shape in shapes:
            if shape.left is None or shape.width is None:
                continue
            x, y = origin[0]+shape.left*ratio[0], origin[1]+shape.top*ratio[1]
            w, h = shape.width*ratio[0], shape.height*ratio[1]
            box = pdf.Rect(x,y,x+w,y+h) * (1/12700)
            if box.is_empty:
                continue
            if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
                transform = shape._element.grpSpPr.xfrm
                ratio2 = (w / (transform.chExt.cx or 1), h / (transform.chExt.cy or 1))
                offset = (x-transform.chOff.x*ratio2[0], y-transform.chOff.y*ratio2[1])
                paint(page, shape.shapes, offset, ratio2)
            elif shape.shape_type == MSO_SHAPE_TYPE.PICTURE:
                page.insert_image(box, stream=shape.image.blob, keep_proportion=False)
            elif shape.has_table:
                page.insert_htmlbox(box, table_markup([[c.text for c in row.cells] for row in shape.table.rows]), css=CSS)
            elif shape.has_text_frame:
                if shape.fill.type == 1:
                    color = rgb(shape.fill.fore_color)
                    if color:
                        page.draw_rect(box, fill=tuple(c/255 for c in bytes.fromhex(color[1:])), color=None)
                body = []
                for p in shape.text_frame.paragraphs:
                    line = []
                    for run in p.runs:
                        font = run.font
                        css = f"font-size:{font.size.pt if font.size else 18}pt;"
                        if font.bold:
                            css += "font-weight:bold;"
                        if font.italic:
                            css += "font-style:italic;"
                        color = rgb(font.color)
                        if color:
                            css += "color:" + color
                        line.append(f'<span style="{css}">{safe(run.text)}</span>')
                    body.append("".join(line))
                if shape.text:
                    page.insert_htmlbox(box, "<br/>".join(body), css="*{font-family:sans-serif;line-height:1.05;margin:0}")
            else:
                warnings.append("Some PowerPoint graphic objects were omitted.")
    for i, slide in enumerate(slides.slides):
        progress(i, len(slides.slides), f"Converting slide {i+1}")
        page = out.new_page(width=slides.slide_width/12700, height=slides.slide_height/12700)
        paint(page, slide.shapes)


def open_document(src, out, warnings):
    def tag(el):
        return el.tag.split("}")[-1]
    def attr(el, key):
        return next((v for k,v in el.attrib.items() if k.split("}")[-1]==key), "")
    with ZipFile(src) as z:
        xml = ET.fromstring(z.read("content.xml"))
        archive = pdf.Archive()
        def render(node):
            body = safe(node.text) + "".join(render(c)+safe(c.tail) for c in node)
            name = tag(node)
            if name in {"p","h","table","table-row","table-cell","list","list-item"}:
                kind = {"h":"h2","table-row":"tr","table-cell":"td","list":"ul","list-item":"li"}.get(name,name)
                return f"<{kind}>{body}</{kind}>"
            if name == "line-break":
                return "<br/>"
            if name == "image":
                file = attr(node, "href")
                if file in z.namelist():
                    data = z.read(file)
                    with Image.open(io.BytesIO(data)) as im:
                        w,h = im.size
                    archive.add((data, file))
                    scale = min(1, 508/w, 733/h)
                    return f'<img src="{escape(file)}" style="width:{w*scale:.1f}pt;height:{h*scale:.1f}pt"/>'
                warnings.append("Linked image omitted.")
            return body
        start = next(el for el in xml.iter() if tag(el)=="body")
        if src.suffix.lower() == ".ods":
            for sheet in start.iter():
                if tag(sheet) != "table":
                    continue
                rows = []
                for row in sheet.iter():
                    if tag(row) != "table-row":
                        continue
                    cells = []
                    blanks = 0
                    for cell in row:
                        if tag(cell) in {"table-cell","covered-table-cell"}:
                            value = "".join(cell.itertext()).strip() or attr(cell,"value")
                            repeat = int(attr(cell,"number-columns-repeated") or 1)
                            if value:
                                if len(cells)+blanks+repeat > 16384:
                                    raise ValueError("Sheet exceeds 16,384 columns.")
                                cells.extend([""]*blanks+[value]*repeat)
                                blanks = 0
                            else:
                                blanks += repeat
                    if cells:
                        rows.append(cells)
                grid(out, attr(sheet, "name"), rows)
        elif src.suffix.lower() == ".odp":
            for slide in start.iter():
                if tag(slide) == "page":
                    story(out, render(slide), archive, 842, 595)
        else:
            story(out, render(start), archive)


def text_file(src):
    raw = src.read_bytes()
    if raw.startswith((b"\xff\xfe",b"\xfe\xff")):
        return raw.decode("utf-16")
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("cp1252", "replace")


def html_file(out, text):
    from lxml import html
    doc = html.document_fromstring(text, parser=html.HTMLParser(no_network=True))
    for el in doc.xpath("//script|//iframe|//object|//style|//link|//base|//embed|//meta"):
        el.drop_tree()
    for el in doc.iter():
        for key in list(el.attrib):
            if key == "href" and re.match("https?://", el.get(key), re.I):
                continue
            if key == "src" and re.match("data:image/(png|jpeg|gif|webp);base64,", el.get(key), re.I):
                continue
            if key not in {"dir","colspan","rowspan","alt","title","lang"}:
                del el.attrib[key]
    story(out, html.tostring(doc, encoding="unicode"))


def safe_svg(data):
    """Require a self-contained SVG before passing it to the native renderer."""
    from lxml import etree
    parser = etree.XMLParser(resolve_entities=False, no_network=True, load_dtd=False)
    root = etree.fromstring(data, parser)
    if root.getroottree().docinfo.doctype or etree.QName(root).localname != "svg":
        raise ValueError("Choose a self-contained SVG without external declarations.")
    if root.getroottree().xpath("//processing-instruction()"):
        raise ValueError("SVG processing instructions are unsupported.")
    def check_style(value):
        value = re.sub(r"/\*.*?\*/", "", value, flags=re.S)
        if "\\" in value or "@" in value:
            raise ValueError("SVG external style references are unsupported.")
        for match in re.finditer(r"url\s*\(([^)]*)\)", value, re.I):
            if not match[1].strip(" \'\"").startswith("#"):
                raise ValueError("The SVG references an external resource. Embed it before importing.")

    for element in root.iter():
        if not isinstance(element.tag, str):
            continue
        kind = etree.QName(element).localname.lower()
        if kind in {"script", "foreignobject", "iframe", "object", "embed",
                    "animate", "animatetransform", "animatemotion", "set"}:
            raise ValueError("SVG scripts and embedded documents are unsupported.")
        if kind == "style":
            check_style("".join(element.itertext()))
        for key, value in element.attrib.items():
            name = etree.QName(key).localname.lower()
            value = value.strip()
            if name.startswith("on") or name == "base":
                raise ValueError("SVG active attributes are unsupported.")
            if name in {"href", "src"} and not (
                value.startswith("#") or
                (kind == "image" and re.fullmatch(r"data:image/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=\s]+", value, re.I))
            ):
                raise ValueError("The SVG references an external resource. Embed it before importing.")
            if name == "style" or "url" in value.lower() or "\\" in value:
                check_style(value)
    return data


def safe_epub(data):
    """Keep EPUB resource resolution within the supplied archive."""
    import posixpath
    from urllib.parse import unquote, urlsplit
    from lxml import etree
    from zipfile import BadZipFile

    def local_reference(value, member, hyperlink=False):
        value = value.strip()
        if not value or value.startswith("#"):
            return
        url = urlsplit(value)
        if hyperlink and url.scheme.lower() in ("http", "https", "mailto"):
            return
        if re.fullmatch(r"data:image/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=\s]+", value, re.I):
            return
        reference = unquote(url.path)
        combined = posixpath.normpath(posixpath.join(posixpath.dirname(member), reference))
        if (url.scheme or url.netloc or reference.startswith(("/", "\\")) or "\\" in reference
                or combined == ".." or combined.startswith("../")):
            raise ValueError("The EPUB references resources outside the book.")

    def css_references(value, member):
        value = re.sub(r"/\*.*?\*/", "", value, flags=re.S)
        if "\\" in value:
            raise ValueError("Escaped EPUB style references are unsupported.")
        for match in re.finditer(r"url\s*\(([^)]*)\)", value, re.I):
            local_reference(match[1].strip(" \'\""), member)
        for match in re.finditer(r"@import\s+['\"]([^'\"]+)['\"]", value, re.I):
            local_reference(match[1], member)

    try:
        with ZipFile(io.BytesIO(data)) as archive:
            for entry in archive.infolist():
                member = entry.filename
                if member.startswith(("/", "\\")) or "\\" in member or ".." in member.split("/"):
                    raise ValueError("The EPUB contains an unsafe archive path.")
                suffix = member.lower().rsplit(".", 1)[-1]
                if suffix not in {"css", "html", "htm", "xhtml", "opf", "ncx", "svg", "xml"}:
                    continue
                if entry.file_size > 64 * 1024 * 1024:
                    raise ValueError("An EPUB markup file is too large to inspect safely.")
                raw = archive.read(entry)
                if suffix == "css":
                    css_references(raw.decode("utf-8-sig"), member)
                    continue
                if suffix == "svg":
                    safe_svg(raw)
                    continue
                root = etree.fromstring(raw, etree.XMLParser(
                    resolve_entities=False, no_network=True, load_dtd=False))
                info = root.getroottree().docinfo
                if info.system_url or info.public_id or (info.internalDTD and info.internalDTD.entities()):
                    raise ValueError("EPUB external XML declarations are unsupported.")
                for element in root.iter():
                    if not isinstance(element.tag, str):
                        continue
                    kind = etree.QName(element).localname.lower()
                    if kind in {"script", "iframe", "object", "embed", "base"}:
                        raise ValueError("The EPUB contains active or embedded documents.")
                    if kind == "style":
                        css_references("".join(element.itertext()), member)
                    for attr, value in element.attrib.items():
                        name = etree.QName(attr).localname.lower()
                        if name.startswith("on") or name in {"base", "srcset"}:
                            raise ValueError("Active EPUB attributes are unsupported.")
                        if name in {"href", "src", "poster", "data", "full-path"}:
                            local_reference(value, member, hyperlink=kind == "a" and name == "href")
                        if name == "style":
                            css_references(value, member)
    except (BadZipFile, etree.XMLSyntaxError, UnicodeError) as exc:
        raise ValueError("The EPUB archive or markup is malformed.") from exc
    return data


def import_pdf(src, dest, q, warnings, progress):
    fmt = src.suffix.lower().lstrip(".")
    if __package__:
        from . import office
    else:
        import office
    if fmt in office.BINARY or (fmt in office.OFFICE_TYPES and q.get("useOffice")):
        progress(0, 1, "Rendering with LibreOffice")
        return office.run(src, dest, "pdf")
    with pdf.open() as out:
        if fmt == "docx":
            docx_to_pdf(src, out, warnings)
        elif fmt == "xlsx":
            import openpyxl
            book = openpyxl.load_workbook(src, read_only=True, data_only=True, keep_links=False)
            try:
                for i, sheet in enumerate(book.worksheets):
                    if sheet.sheet_state == "visible":
                        progress(i,len(book.worksheets),"Reading worksheet " + sheet.title)
                        grid(out, sheet.title, sheet.values)
            finally:
                book.close()
        elif fmt == "pptx":
            powerpoint(src, out, warnings, progress)
        elif fmt in {"odt","ods","odp"}:
            open_document(src, out, warnings)
        elif fmt in {"jpg","jpeg","png","tif","tiff","bmp","webp"}:
            with Image.open(src) as im:
                for i, frame in enumerate(ImageSequence.Iterator(im)):
                    progress(i, im.n_frames if hasattr(im, "n_frames") else 1, f"Reading image {i+1}")
                    frame = ImageOps.exif_transpose(frame)
                    dpi = float(frame.info.get("dpi", (96,96))[0] or 96)
                    width, height = frame.width*72/dpi, frame.height*72/dpi
                    page = out.new_page(width=width, height=height)
                    buf = io.BytesIO()
                    frame.convert("RGBA" if "A" in frame.mode or "transparency" in frame.info else "RGB").save(buf, "PNG")
                    page.insert_image(page.rect, stream=buf.getvalue())
        elif fmt in {"svg","epub"}:
            data = src.read_bytes()
            data = safe_svg(data) if fmt == "svg" else safe_epub(data)
            with pdf.open(stream=data, filetype=fmt) as doc:
                with pdf.open(stream=doc.convert_to_pdf(), filetype="pdf") as converted:
                    out.insert_pdf(converted)
        elif fmt == "csv":
            data = text_file(src)
            try:
                dialect = csv.Sniffer().sniff(data[:4096], delimiters=",\t;|")
            except csv.Error:
                dialect = "excel"
            grid(out, src.stem, csv.reader(io.StringIO(data), dialect))
        elif fmt in {"txt","rtf","md","html","htm"}:
            data = text_file(src)
            if fmt in {"html","htm"}:
                html_file(out, data)
            elif fmt == "md":
                import mistune
                html_file(out, mistune.html(data))
            else:
                if fmt == "rtf":
                    from striprtf.striprtf import rtf_to_text
                    data = rtf_to_text(data)
                for page in data.split("\f"):
                    story(out, "<p>" + safe(page) + "</p>")
        else:
            raise ValueError("Unsupported input format.")
        if not len(out):
            raise ValueError("No visible content found.")
        out.subset_fonts()
        out.save(dest, garbage=3, deflate=True)
        return len(out)

