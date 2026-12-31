"""Aurex offline conversion. All format writers run inside the worker process."""
import csv
from html import escape
import io
import os
from pathlib import Path
import re
import tempfile
import unicodedata
from zipfile import ZipFile, ZIP_STORED, ZIP_DEFLATED

import pymupdf as pdf
from PIL import Image
if __package__:
    from . import archival, office
else:
    import archival, office

BITMAP = {"png", "jpg", "jpeg", "bmp", "webp", "svg", "tiff", "tif"}
FORMATS = BITMAP | {"pdf", "docx", "xlsx", "pptx", "csv", "txt", "md", "html", "rtf",
                    "zip", "epub", "ods", "odt", "pdfa"} | set(office.BINARY)


def convert(src: str, dest: str, q: dict, progress):
    """Write a complete staged result before replacing the selected destination."""
    src, dest = Path(src), Path(dest)
    fmt = q["format"].lower().lstrip(".")
    if fmt not in FORMATS:
        raise ValueError(f"Unknown output format: {fmt}")
    if src.resolve() == dest.resolve() or (dest.exists() and src.samefile(dest)):
        raise ValueError("Choose a destination different from the source.")
    if q.get("action") == "convert" and not dest.exists():
        # The Electron caller already passes a disposable staging path, cleaned
        # by the parent even if the worker is killed during cancellation.
        staged = dest
    else:
        suffix = ".pdf" if fmt == "pdfa" else "." + fmt
        with tempfile.NamedTemporaryFile(dir=dest.parent, delete=False, suffix=suffix,
                                         prefix=".aurex-") as tmp:
            staged = Path(tmp.name)
    warnings = []
    try:
        if fmt == "pdf":
            if __package__:
                from .importers import import_pdf
            else:
                from importers import import_pdf
            progress(0, 1, "Reading " + src.name)
            count = import_pdf(src, staged, q, warnings, progress)
        else:
            with pdf.open(src, filetype="pdf") as doc:
                protected = doc.needs_pass or doc.metadata.get("encryption")
                auth = doc.authenticate(q.get("password") or "") if protected else 0
                if doc.needs_pass and not auth:
                    raise ValueError("A valid PDF password is required.")
                if not auth & 4 and not doc.permissions & pdf.PDF_PERM_COPY:
                    raise ValueError("This document restricts copying. Enter its owner password.")
                pages = q.get("pages") or range(len(doc))
                if any(type(p) is not int or p < 0 or p >= len(doc) for p in pages):
                    raise ValueError("Invalid page selection.")
                count = len(pages)
                if not count:
                    raise ValueError("No pages to export.")
                preserve = fmt == "pdfa" and q.get("archiveMode") == "preserve"
                ocr_language = q.get("ocrLang") if preserve or fmt not in BITMAP | {"zip", "pdfa"} else None
                if ocr_language:
                    if __package__:
                        from .recognition import ocr
                    else:
                        from recognition import ocr
                    recognized = ocr(doc, dict(lang=ocr_language, pages=pages, skipText=True),
                                     lambda n, total, msg: progress(n, total*2, msg))
                    if recognized["recognized"]:
                        warnings.append("Check recognized text for OCR errors.")

                def selected():
                    for rank, pos in enumerate(pages):
                        progress(rank + (count if ocr_language else 0), count*(2 if ocr_language else 1),
                                 f"Converting page {pos + 1}")
                        yield doc[pos]

                mode = q.get("mode", "editable")
                if fmt == "pdfa":
                    if preserve:
                        archival.preserve(doc, selected(), count, staged)
                        warnings.append("Page contents preserved. Check fonts, annotations and searchable text. Links, forms and signatures are inactive.")
                    elif archival.archive(selected(), count, staged, int(q.get("dpi", 150))):
                        warnings.append("Resolution was reduced for very large pages.")
                    if preserve or q.get("validate", archival.validator_available()):
                        progress(0, 1, "Checking PDF/A-2b with veraPDF")
                        try:
                            archival.validate(staged)
                        except ValueError as exc:
                            if preserve:
                                raise ValueError(str(exc) + " Try the image-only archive instead.") from exc
                            raise
                        warnings.insert(0, "veraPDF passed the PDF/A-2b check.")
                    else:
                        warnings.insert(0, "This archive has not been independently validated.")
                    if not preserve:
                        warnings.append("Image-only copy. Original text, links, forms and signatures are inactive.")
                elif fmt in office.BINARY:
                    with tempfile.TemporaryDirectory(prefix="AurexExport-") as work:
                        intermediate = Path(work) / ("export." + office.BINARY[fmt])
                        if fmt == "doc":
                            word(selected(), intermediate, mode, warnings)
                        elif fmt == "ppt":
                            slides(selected(), intermediate, mode, warnings)
                        else:
                            sheets(selected(), intermediate, "xlsx")
                        progress(0, 1, "Writing " + fmt.upper() + " with LibreOffice")
                        office.run(intermediate, staged, fmt)
                        warnings.append("Review layout and content after conversion to the older Office format.")
                elif fmt in BITMAP or fmt == "zip":
                    images(selected(), count, staged, q, fmt)
                elif fmt == "docx":
                    word(selected(), staged, mode, warnings)
                elif fmt == "pptx":
                    slides(selected(), staged, mode, warnings)
                elif fmt in {"csv", "xlsx", "ods"}:
                    sheets(selected(), staged, fmt)
                elif fmt in {"odt", "epub"}:
                    publication(selected(), staged, fmt, mode, warnings)
                else:
                    text_export(selected(), staged, fmt, mode, warnings)
        if not staged.stat().st_size:
            raise ValueError("No content found. Try OCR for a scanned document.")
        final = count*2 if fmt != "pdf" and ocr_language else count
        progress(final, final, "Writing output")
        if staged != dest:
            os.replace(staged, dest)
    except Exception:
        if staged == dest:
            staged.unlink(missing_ok=True)
        raise
    finally:
        if staged != dest:
            staged.unlink(missing_ok=True)
    return dict(path=str(dest), pages=count, size=dest.stat().st_size,
                warnings=list(dict.fromkeys(warnings)))


def images(pages, count, path, q, fmt):
    """Stream raster pages into a ZIP except for single files and multi-frame TIFF."""
    dpi = int(q.get("dpi") or 150)
    quality = int(q.get("quality") or 90)
    if dpi <= 0 or not 1 <= quality <= 100:
        raise ValueError("Use positive DPI and quality between 1 and 100.")

    def raster(page):
        pix = page.get_pixmap(dpi=dpi, colorspace=pdf.csRGB, alpha=False)
        return Image.frombytes("RGB", (pix.width, pix.height), pix.samples)

    if fmt in ("tiff", "tif"):
        frames = (raster(page) for page in pages)
        next(frames).save(path, format="TIFF", save_all=True, append_images=frames,
                          compression="tiff_deflate", dpi=(dpi, dpi))
        return
    archive = ZipFile(path, "w", ZIP_DEFLATED) if count > 1 or fmt == "zip" else None
    try:
        total = 0
        for seq, page in enumerate(pages, 1):
            if fmt == "zip":
                for i, block in enumerate(page.get_text("dict")["blocks"]):
                    if block["type"] == 1:
                        archive.writestr(f"page-{seq:04}-image-{i+1}.{block['ext']}", block["image"])
                        total += 1
                continue
            if fmt == "svg":
                data = page.get_svg_image().encode("utf-8")
            else:
                out = io.BytesIO()
                raster(page).save(out, format="JPEG" if fmt == "jpg" else fmt.upper(),
                                  quality=quality, dpi=(dpi, dpi))
                data = out.getvalue()
            if archive:
                archive.writestr(f"page-{seq:04}.{fmt}", data)
            else:
                path.write_bytes(data)
        if fmt == "zip" and not total:
            raise ValueError("No embedded images found in the selected pages.")
    finally:
        if archive:
            archive.close()


def clean(text):
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]", "", str(text or ""))
    return re.sub(r"[\ufb50-\ufdff\ufe70-\ufeff]", lambda m: unicodedata.normalize("NFKC",m[0]), text)


def extract(page, kind, warnings):
    flags = pdf.TEXTFLAGS_DICT if kind == "dict" else pdf.TEXTFLAGS_TEXT
    data = page.get_text(kind, sort=kind=="text", flags=flags & ~pdf.TEXT_USE_CID_FOR_UNKNOWN_UNICODE)
    if kind == "text":
        if "\ufffd" in data:
            warnings.append(f"Page {page.number+1} contains characters without a Unicode mapping. Review the text.")
        return clean(data)
    return data["blocks"]


def unruled(page):
    """Only treat repeated, aligned gutters as columns. Never cut through words."""
    lines = []
    for x0, y0, x1, y1, word, *_ in sorted(page.get_text("words"), key=lambda w: (w[3],w[0])):
        if not lines or y1 - lines[-1][0][3] > 4:
            lines.append([])
        lines[-1].append((x0, y0, x1, y1, word))
    running = []
    for line in lines + [[]]:
        row = []
        for x0, y0, x1, y1, word in sorted(line):
            if not row or x0 - row[-1][0].x1 > max(10, (y1-y0)*.9):
                row.append([pdf.Rect(x0,y0,x1,y1), word])
            else:
                row[-1][0] |= pdf.Rect(x0,y0,x1,y1)
                row[-1][1] += " " + word
        if running and (len(row) != len(running[0])
                        or row[0][0].y0 - running[-1][0][0].y1 > 40
                        or any(min(abs(a.x0-b.x0), abs(a.x1-b.x1)) > 8
                               for (a,_),(b,_) in zip(row, running[0]))):
            if len(running) >= 3 and any(re.search(r"\d", v) for r in running for _,v in r):
                box = pdf.Rect()
                for r in running:
                    for cell, _ in r:
                        box |= cell
                yield dict(kind="table", box=box, rows=[[clean(v) for _,v in r] for r in running])
            running = []
        if len(row) >= 2:
            running.append(row)


def scanned_grid(page):
    """Recover a continuous ruled table from a scan with searchable text."""
    import numpy as np

    bounds = page.rect * page.derotation_matrix
    words = page.get_text("words")
    if not words or not any(
        (pdf.Rect(item["bbox"]) & bounds).get_area() >= bounds.get_area() * .35
        for item in page.get_image_info()
    ):
        return
    scale = min(2, 2400 / max(bounds.width, bounds.height))
    pix = page.get_pixmap(matrix=page.derotation_matrix * pdf.Matrix(scale, scale),
                          colorspace=pdf.csGRAY, annots=False)
    dark = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width) < 150
    tolerance = max(3, round(scale * 2))
    groups = []
    for y, row in enumerate(dark):
        spans = np.flatnonzero(np.diff(row, prepend=False, append=False)).reshape(-1, 2)
        for left, right in spans:
            if right - left < max(100 * scale, pix.width * .2):
                continue
            group = next((g for g in groups if abs(g[0] - left) <= tolerance
                          and abs(g[1] - right) <= tolerance), None)
            if group is None:
                groups.append([left, right, [y]])
            else:
                group[2].append(y)
    def centres(indices):
        return [round(float(np.mean(run))) for run in np.split(indices, np.where(np.diff(indices) > tolerance)[0] + 1)
                if len(run)]

    for left, right, lines in groups:
        ys = centres(np.array(lines))
        if len(ys) < 3 or min(np.diff(ys)) < 8 * scale:
            continue
        top, bottom = ys[0], ys[-1]
        columns = np.flatnonzero(dark[top:bottom + 1, left:right].mean(axis=0) > .85) + left
        xs = centres(columns)
        if len(xs) < 3 or min(np.diff(xs)) < 12 * scale:
            continue
        if abs(xs[0] - left) > tolerance or abs(xs[-1] - right) > tolerance:
            continue
        cells = [[[] for _ in xs[1:]] for _ in ys[1:]]
        for word in words:
            x, y = ((word[0] + word[2]) * scale / 2, (word[1] + word[3]) * scale / 2)
            col = int(np.searchsorted(xs, x)) - 1
            row = int(np.searchsorted(ys, y)) - 1
            if 0 <= row < len(cells) and 0 <= col < len(cells[row]):
                cells[row][col].append(word)
        rows = [[" ".join(clean(w[4]) for w in sorted(cell, key=lambda w: (w[1], w[0])))
                 for cell in row] for row in cells]
        if sum(bool(cell) for row in rows for cell in row) < max(4, len(rows) + len(xs) - 2):
            continue
        yield dict(kind="table", box=pdf.Rect(xs[0]/scale, top/scale, xs[-1]/scale, bottom/scale), rows=rows)


def tables(page, fallback=False):
    found = page.find_tables(use_layout=False).tables
    if not found and fallback:
        grids = list(scanned_grid(page))
        yield from grids if grids else unruled(page)
    for table in found:
        if table.col_count >= 2 and table.row_count >= 2:
            rows = [[clean(c).strip() for c in r] for r in table.extract()]
            yield {"kind": "table", "box": pdf.Rect(table.bbox), "rows": [r for r in rows if any(r)]}


def sheets(pages, path, fmt):
    """Never allow untrusted cells to create formulas, macros or external references."""
    collected = []
    for page in pages:
        for i, table in enumerate(tables(page, True), 1):
            if table["rows"]:
                collected.append((f"Page {page.number + 1} T{i}", table["rows"]))
    if not collected:
        raise ValueError("No tables detected. For scanned pages, run OCR first.")
    if fmt == "ods":
        body = "".join(od_table(name, rows) for name, rows in collected)
        return opendocument(path, "spreadsheet", body)
    if fmt == "csv":
        with path.open("w", newline="", encoding="utf-8-sig") as file:
            writer = csv.writer(file)
            for i, (_, rows) in enumerate(collected):
                if i:
                    writer.writerow([])
                for row in rows:
                    writer.writerow(["'" + c if re.match(r"^\s*[=+@-]", c) and not re.fullmatch(
                        r"[+-]?\d+([.,]\d+)?", c) else c for c in row])
        return
    import openpyxl
    from openpyxl.styles import Font, PatternFill, Alignment
    from openpyxl.utils import get_column_letter
    book = openpyxl.Workbook()
    book.remove(book.active)
    for name, rows in collected:
        sheet = book.create_sheet(name)
        for y, row in enumerate(rows, 1):
            for x, val in enumerate(row, 1):
                cell = sheet.cell(y, x)
                if y > 1 and len(val) <= 15 and re.fullmatch(r"-?(?:0|[1-9]\d*)(?:\.\d+)?", val):
                    cell.value = float(val)
                else:
                    if len(val) > 32767:
                        raise ValueError("A table cell exceeds Excel's 32,767 character limit.")
                    cell.value, cell.data_type = val, "s"
                cell.alignment = Alignment(wrap_text=True, vertical="top")
                if y == 1:
                    cell.font = Font(bold=True, color="FFFFFF")
                    cell.fill = PatternFill("solid", fgColor="173660")
                col = sheet.column_dimensions[get_column_letter(x)]
                col.width = min(70, max(col.width, len(val) + 3))
        sheet.freeze_panes = "A2"
        sheet.auto_filter.ref = sheet.dimensions
    book.save(path)


def elements(page, mode, warnings):
    """Find real text spans and native images, yielding ruled regions only once."""
    if mode == "text":
        text = extract(page, "text", warnings)
        if text.strip():
            yield {"kind": "text", "box": page.rect,
                   "lines": [[{"text": text, "font": "Arial", "size": 11, "flags": 0, "color": 0}]]}
        else:
            warnings.append(f"Page {page.number + 1} has no extractable text. Try OCR.")
        return
    regions = list(tables(page, mode == "tables"))
    if mode == "tables":
        yield from regions
        return
    pieces = list(regions)
    links = [(pdf.Rect(link["from"]), link["uri"]) for link in page.get_links()
             if re.match("https?://", link.get("uri") or "", re.I)]
    text_found = bool(regions)
    blocks = extract(page, "dict", warnings)
    searchable_scan = any(s["font"] == "GlyphLessFont" for b in blocks
                          for line in b.get("lines", []) for s in line["spans"])
    for block in blocks:
        box = pdf.Rect(block["bbox"])
        if box.is_empty:
            continue
        if block["type"] == 1:
            if searchable_scan and box.get_area() > .85 * page.rect.get_area():
                continue
            try:
                output = io.BytesIO()
                with Image.open(io.BytesIO(block["image"])) as img:
                    img = img.convert("RGBA")
                    if block.get("mask"):
                        img.putalpha(Image.open(io.BytesIO(block["mask"])).convert("L"))
                    img.save(output, "PNG")
                pieces.append(dict(kind="image", box=box, data=output.getvalue()))
            except (OSError, ValueError):
                warnings.append(f"Skipped unsupported image on page {page.number + 1}.")
        elif block["type"] == 0:
            lines = []
            for line in block["lines"]:
                r = pdf.Rect(line["bbox"])
                if any(((r.x0+r.x1)/2, (r.y0+r.y1)/2) in reg["box"] for reg in regions):
                    continue
                spans = line["spans"]
                for span in spans:
                    span["text"] = clean(span["text"])
                    if "\ufffd" in span["text"]:
                        warnings.append(f"Page {page.number+1} contains characters without a Unicode mapping. Review the text.")
                    if span["font"] == "GlyphLessFont":
                        span["font"] = "Arial"
                    span["href"] = next((uri for b, uri in links if b.intersects(pdf.Rect(span["bbox"]))), "")
                if spans and mode == "layout":
                    pieces.append(dict(kind="text", box=r, lines=[spans]))
                    text_found = True
                elif spans:
                    lines.append(spans)
            if lines:
                pieces.append(dict(kind="text", box=box, lines=lines))
                text_found = True
    if not text_found:
        warnings.append(f"Page {page.number + 1} has no extractable text. Try OCR.")
    # Separate vertical bands before inferring column gutters. This keeps small
    # headers, running footers and callout labels beside the text they describe.
    pieces.sort(key=lambda e: (round(e["box"].y0), e["box"].x0))
    def columns(band):
        edges = sorted((e["box"].x0, e["box"].x1) for e in band)
        gutters = []
        right = -1
        for x0, x1 in edges:
            if right >= 0 and x0 - right > 10:
                gutters.append((x0 + right) / 2)
            right = max(right, x1)
        return sorted(band, key=lambda e: sum(x < e["box"].x0 for x in gutters))
    group = []
    bottom = 0
    for item in pieces:
        if item["box"].y0 - bottom > 18:
            yield from columns(group)
            group.clear()
        group.append(item)
        bottom = max(bottom,item["box"].y1)
    yield from columns(group)


def font_name(span):
    font = re.sub(r"^[A-Z]{6}\+", "", span["font"])
    font = re.split("[-,]", font)[0]
    return {"Helvetica": "Arial", "Times": "Times New Roman",
            "TimesNewRomanPSMT": "Times New Roman", "Courier": "Courier New"}.get(font, font)


def word(pages, path, mode, warnings):
    from docx import Document
    from docx.shared import Pt, RGBColor
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.opc.constants import RELATIONSHIP_TYPE as RT
    out = Document()
    for i, page in enumerate(pages):
        section = out.add_section() if i else out.sections[0]
        w, h = page.cropbox.width, page.cropbox.height
        if mode == "layout":
            section.page_width, section.page_height = Pt(min(w, 1584)), Pt(min(h, 1584))
        margin = 12 if mode == "layout" else 44
        section.top_margin = section.bottom_margin = Pt(margin)
        section.left_margin = section.right_margin = Pt(margin)
        usable = max(24, section.page_width.pt - 2*margin)
        for item in elements(page, mode, warnings):
            box = item["box"]
            if item["kind"] == "table":
                rows = item["rows"]
                if not rows:
                    continue
                table = out.add_table(rows=len(rows), cols=len(rows[0]))
                table.style = "Table Grid"
                for r, row in zip(table.rows, rows):
                    for cell, value in zip(r.cells, row):
                        cell.text = value
                if mode == "layout":
                    position = OxmlElement("w:tblpPr")
                    for key, value in dict(horzAnchor="page", vertAnchor="page",
                                           tblpX=int(box.x0 * 20), tblpY=int(box.y0 * 20)).items():
                        position.set(qn("w:" + key), str(value))
                    table._tbl.tblPr.insert(1,position)
                continue
            p = out.add_paragraph()
            settings = p.paragraph_format
            settings.space_after = Pt(0 if mode == "layout" else 5)
            if mode == "layout":
                frame = OxmlElement("w:framePr")
                for key, value in dict(hAnchor="page", vAnchor="page", wrap="none",
                                       x=int(box.x0 * 20), y=int(box.y0 * 20),
                                       w=int(max(1, min(w-box.x0, box.width*1.18+6))*20),
                                       h=int(max(1,box.height)*20), hRule="atLeast").items():
                    frame.set(qn("w:" + key), str(value))
                p._p.get_or_add_pPr().insert(0, frame)
                settings.space_before = Pt(0)
                settings.line_spacing = 1.0
            if item["kind"] == "image":
                if mode == "layout":
                    scale = min(1, max(1, w-box.x0) / box.width, max(1, h-box.y0) / box.height)
                else:
                    scale = min(1, usable / box.width, max(20, section.page_height.pt-2*margin-22) / box.height)
                p.add_run().add_picture(io.BytesIO(item["data"]), width=Pt(box.width*scale),
                                        height=Pt(box.height*scale))
                continue
            # Paragraph direction is determined by the first strong character.
            # Individual RTL runs retain their own direction without changing a
            # Latin-leading mixed-language paragraph's base direction.
            content = "".join(s["text"] for line in item["lines"] for s in line)
            direction = next((unicodedata.bidirectional(c) for c in content
                              if unicodedata.bidirectional(c) in {"L", "R", "AL"}), "L")
            if direction in {"R", "AL"}:
                p._p.get_or_add_pPr().append(OxmlElement("w:bidi"))
            for line_num, spans in enumerate(item["lines"]):
                if line_num:
                    p.add_run("\n" if mode == "layout" else " ")
                for s in spans:
                    run = p.add_run(s["text"])
                    run.font.name = font_name(s)
                    run.font.size = Pt(max(1, min(500, s["size"])))
                    run.bold, run.italic = bool(s["flags"] & 16), bool(s["flags"] & 2)
                    run.font.color.rgb = RGBColor.from_string(f"{s['color']:06X}")
                    if re.search(r"[\u0600-\u06ff]", s["text"]):
                        run.font.rtl = True
                    if s.get("href"):
                        link = OxmlElement("w:hyperlink")
                        link.set(qn("r:id"), p.part.relate_to(s["href"], RT.HYPERLINK, is_external=True))
                        link.append(run._r)
                        p._p.append(link)
    out.save(path)


def slides(pages, path, mode, warnings):
    from pptx import Presentation
    from pptx.util import Pt
    from pptx.dml.color import RGBColor
    out = Presentation()
    for i, page in enumerate(pages):
        w, h = page.cropbox.width, page.cropbox.height
        if i == 0:
            out.slide_width, out.slide_height = Pt(min(4032, max(72, w))), Pt(min(4032, max(72, h)))
        scale = min(out.slide_width.pt/w, out.slide_height.pt/h)
        slide = out.slides.add_slide(out.slide_layouts[6])
        for item in elements(page, "layout" if mode == "editable" else mode, warnings):
            r = item["box"]
            xywh = tuple(Pt(n * scale) for n in (r.x0, r.y0, r.width, r.height))
            if item["kind"] == "image":
                slide.shapes.add_picture(io.BytesIO(item["data"]), *xywh)
            elif item["kind"] == "table":
                rows = item["rows"]
                if not rows:
                    continue
                table = slide.shapes.add_table(len(rows), len(rows[0]), *xywh).table
                for y, row in enumerate(rows):
                    for x, val in enumerate(row):
                        cell = table.cell(y, x)
                        cell.text = val
                        cell.text_frame.paragraphs[0].font.size = Pt(min(14, r.height / len(rows) * .55))
            else:
                tf = slide.shapes.add_textbox(*xywh).text_frame
                tf.margin_left = tf.margin_right = tf.margin_bottom = tf.margin_top = 0
                tf.word_wrap = mode == "text"
                for idx, spans in enumerate(item["lines"]):
                    paragraph = tf.add_paragraph() if idx else tf.paragraphs[0]
                    for s in spans:
                        run = paragraph.add_run()
                        run.text = s["text"]
                        run.font.name = font_name(s)
                        run.font.size = Pt(max(1, min(400, s["size"] * scale)))
                        run.font.bold, run.font.italic = bool(s["flags"] & 16), bool(s["flags"] & 2)
                        run.font.color.rgb = RGBColor.from_string(f"{s['color']:06X}")
                        if s.get("href"):
                            run.hyperlink.address = s["href"]
    out.save(path)


def rtf_escape(text):
    stream = text.encode("utf-16-le")
    for pos in range(0, len(stream), 2):
        n = int.from_bytes(stream[pos:pos+2], "little", signed=True)
        if n == 10:
            yield r"\par "
        elif 32 <= n <= 126:
            yield ("\\" if chr(n) in r"\{}" else "") + chr(n)
        else:
            yield rf"\u{n}?"


def html_content(page, mode, warnings, image_writer):
    out = []
    for item in elements(page, mode, warnings):
        if item["kind"] == "image":
            src = image_writer(item["data"])
            out.append(f'<p><img src="{src}" alt="Document image" style="max-width:100%"/></p>')
        elif item["kind"] == "table":
            out.append("<table>")
            for row in item["rows"]:
                out.append("<tr>" + "".join(f"<td>{escape(v)}</td>" for v in row) + "</tr>")
            out.append("</table>")
        else:
            out.append('<p dir="auto">')
            for line in item["lines"]:
                for s in line:
                    text = escape(s["text"]).replace("\n", "<br/>")
                    if s.get("href"):
                        text = '<a href="' + escape(s["href"]) + '">' + text + "</a>"
                    if s["flags"] & 16:
                        text = "<strong>" + text + "</strong>"
                    if s["flags"] & 2:
                        text = "<em>" + text + "</em>"
                    out.append(f'<span style="font-size:{s["size"]:.1f}pt;color:#{s["color"]:06x}">{text}</span>')
                out.append("<br/>")
            out.append("</p>")
    return "".join(out)


def text_export(pages, path, fmt, mode, warnings):
    from base64 import b64encode
    starts = {"rtf": r"{\rtf1\ansi\deff0{\fonttbl{\f0 Arial;}}\uc1\f0\fs22 ",
              "html": '<!doctype html><meta charset="utf-8"><title>PDF export</title>'
                      '<style>body{margin:auto;max-width:50em;font:12pt Arial}'
                      'td{padding:5px;border:1px solid #ccc}table{border-collapse:collapse}'
                      'section{break-after:page;padding:1em}</style>'}
    with path.open("w", encoding="utf-8") as file:
        file.write(starts.get(fmt, ""))
        for i, page in enumerate(pages):
            if fmt == "html":
                content = html_content(page, mode, warnings,
                                       lambda data: "data:image/png;base64,"+b64encode(data).decode())
                file.write("<section>" + content + "</section>")
                continue
            text = extract(page, "text", warnings).strip()
            if not text:
                warnings.append(f"Page {page.number + 1} has no extractable text. Try OCR.")
            if fmt == "rtf":
                if i:
                    file.write(r"\page ")
                file.writelines(rtf_escape(text))
            elif fmt == "md":
                if i:
                    file.write("\n\n---\n\n")
                file.write(f"## Page {page.number+1}\n\n")
                file.write(re.sub(r"([\\\[\]!*_\x60#<>])", r"\\\1", text).replace("\n", "  \n"))
            else:
                if i:
                    file.write("\n\f\n")
                file.write(text)
        if fmt == "rtf":
            file.write("}")


def od_table(name, rows):
    content = [f'<table:table table:name="{escape(name)}"><table:table-column '
               f'table:number-columns-repeated="{len(rows[0])}"/>']
    for row in rows:
        content.append("<table:table-row>")
        for val in row:
            content.append('<table:table-cell office:value-type="string"><text:p>'
                           + escape(val) + '</text:p></table:table-cell>')
        content.append("</table:table-row>")
    return "".join(content) + "</table:table>"


def opendocument(path, kind, body, images=None):
    mime = "application/vnd.oasis.opendocument." + kind
    with ZipFile(path, "w", ZIP_DEFLATED) as z:
        z.writestr("mimetype", mime, ZIP_STORED)
        namespaces = "".join(f' xmlns:{x}="urn:oasis:names:tc:opendocument:xmlns:{x}:1.0"'
                             for x in ["office", "table", "text", "style", "draw"])
        z.writestr("content.xml", f"""<office:document-content{namespaces}
          xmlns:xlink="http://www.w3.org/1999/xlink"
          xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
          xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
          office:version="1.2"><office:automatic-styles>
          <style:style style:name="next" style:family="paragraph">
            <style:paragraph-properties fo:break-before="page"/>
          </style:style></office:automatic-styles>
          <office:body><office:{kind}>{body}</office:{kind}></office:body>
          </office:document-content>""")
        files = {"/": mime, "content.xml": "text/xml"}
        for name, data in (images or {}).items():
            files[name] = "image/png"
            z.writestr(name, data)
        manifest = "".join(f'<manifest:file-entry manifest:full-path="{name}" manifest:media-type="{ft}"/>'
                           for name, ft in files.items())
        z.writestr("META-INF/manifest.xml",
                   '<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" '
                   f'manifest:version="1.2">{manifest}</manifest:manifest>')


def publication(pages, path, fmt, mode, warnings):
    if fmt == "odt":
        body = []
        pictures = {}
        for i, page in enumerate(pages):
            if i:
                body.append('<text:p text:style-name="next"/>')
            for item in elements(page, mode, warnings):
                if item["kind"] == "text":
                    lines = ["".join(escape(s["text"]) for s in l) for l in item["lines"]]
                    body.append("<text:p>" + "<text:line-break/>".join(lines) + "</text:p>")
                elif item["kind"] == "table" and item["rows"]:
                    body.append(od_table("Table" + str(len(body)), item["rows"]))
                elif item["kind"] == "image":
                    name = f"Pictures/image{len(pictures)}.png"
                    pictures[name] = item["data"]
                    box = item["box"]
                    scale = min(1, 420/box.width, 620/box.height)
                    body.append('<text:p><draw:frame text:anchor-type="as-char" '
                                f'svg:width="{box.width*scale:.1f}pt" svg:height="{box.height*scale:.1f}pt">'
                                f'<draw:image xlink:href="{name}" xlink:type="simple" xlink:show="embed" '
                                'xlink:actuate="onLoad"/></draw:frame></text:p>')
        return opendocument(path, "text", "".join(body), pictures)

    import uuid
    uid = "urn:uuid:" + str(uuid.uuid4())
    manifest, spine, nav = [], [], []
    with ZipFile(path, "w", ZIP_DEFLATED) as z:
        z.writestr("mimetype", "application/epub+zip", ZIP_STORED)
        z.writestr("META-INF/container.xml", '<container version="1.0" '
                   'xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>'
                   '<rootfile full-path="package.opf" media-type="application/oebps-package+xml"/>'
                   '</rootfiles></container>')

        def store_image(data):
            key = "img" + str(len(manifest))
            z.writestr(key+".png", data)
            manifest.append(f'<item id="{key}" href="{key}.png" media-type="image/png"/>')
            return key+".png"

        for i, page in enumerate(pages, 1):
            content = html_content(page, mode, warnings, store_image)
            z.writestr(f"p{i}.xhtml", '<html xmlns="http://www.w3.org/1999/xhtml">'
                       f'<head><title>Page {i}</title></head><body>{content}</body></html>')
            manifest.append(f'<item id="p{i}" href="p{i}.xhtml" media-type="application/xhtml+xml"/>')
            spine.append(f'<itemref idref="p{i}"/>')
            nav.append(f'<navPoint id="p{i}" playOrder="{i}"><navLabel><text>Page {i}</text></navLabel>'
                       f'<content src="p{i}.xhtml"/></navPoint>')
        z.writestr("toc.ncx", '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">'
                   f'<head><meta name="dtb:uid" content="{uid}"/></head>'
                   f'<docTitle><text>PDF export</text></docTitle><navMap>{"".join(nav)}</navMap></ncx>')
        z.writestr("package.opf", '<package xmlns="http://www.idpf.org/2007/opf" version="2.0" '
                   'unique-identifier="book"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
                   f'<dc:identifier id="book">{uid}</dc:identifier><dc:title>PDF export</dc:title>'
                   '<dc:language>und</dc:language></metadata><manifest>'
                   '<item id="toc" href="toc.ncx" media-type="application/x-dtbncx+xml"/>'
                   f'{"".join(manifest)}</manifest><spine toc="toc">{"".join(spine)}</spine></package>')

