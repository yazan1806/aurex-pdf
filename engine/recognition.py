"""Offline OCR with Tesseract. Add a searchable, nonpainting Unicode layer."""
from contextlib import ExitStack
from difflib import SequenceMatcher
import math
import os
from pathlib import Path
import re
import unicodedata
import uuid

from PIL import Image, ImageFilter, ImageOps
import pymupdf as pdf
import tesserocr as tess


DATA = Path(os.environ.get("AUREX_OCR") or Path(__file__).resolve().parents[1] / "vendor" / "ocr")
LATIN = "eng+fra+nld+deu+spa+ita"


def _skew(image):
    """Estimate slight rotation by maximizing contrast between horizontal rows."""
    small = image.copy()
    small.thumbnail((1000, 1000))
    binary = small.point(lambda level: 0 if level < 155 else 255)

    def score(angle):
        sample = binary.rotate(angle, fillcolor=255).resize((1, binary.height), Image.Resampling.BOX)
        rows = sample.tobytes()
        return sum((a - b) ** 2 for a, b in zip(rows, rows[1:]))

    best = max(range(-5, 6), key=score)
    fine = max((best + delta / 4 for delta in range(-3, 4)), key=score)
    return fine if score(fine) > 1.15 * score(0) else 0


def _render(page, dpi):
    rect = page.rect
    scale = min(dpi / 72, math.sqrt(24_000_000 / rect.get_area()),
                30000 / max(rect.width, rect.height))
    pix = page.get_pixmap(matrix=pdf.Matrix(scale, scale), colorspace=pdf.csGRAY, annots=False)
    return Image.frombytes("L", (pix.width, pix.height), pix.samples), max(1, round(72 * scale))


def _words(api):
    for line in api.GetTSVText(0).splitlines():
        columns = line.split("\t", 11)
        if len(columns) != 12 or columns[0] != "5":
            continue
        x, y, w, h = map(int, columns[6:10])
        word = columns[11].strip()
        if word and w and h:
            yield word, x, y, w, h


# A two-byte Identity-H glyphless font as used for OCR by Tesseract. Only
# extracted Unicode is meaningful. Character codes never paint on the scan.
_CMAP = b"""/CIDInit /ProcSet findresource begin
12 dict begin begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def /CMapType 2 def
1 begincodespacerange <0000> <FFFF> endcodespacerange
1 beginbfrange <0000> <FFFF> <0000> endbfrange
endcmap CMapName currentdict /CMap defineresource pop end end
"""


def _object(doc, body, data=None):
    ref = doc.get_new_xref()
    doc.update_object(ref, f"<<{body}>>")
    if data is not None:
        doc.update_stream(ref, data)
    return f"{ref} 0 R"


def _font(doc):
    binary = (DATA / "pdf.ttf").read_bytes()
    face = _object(doc, f"/Length1 {len(binary)}", binary)
    descriptor = _object(doc, f"/Type/FontDescriptor /FontName/GlyphLessFont /FontFile2 {face}"
                         " /Ascent 1000 /Descent -1 /CapHeight 1000 /Flags 5 /StemV 80"
                         " /ItalicAngle 0 /FontBBox [0 0 500 1000]")
    gid = _object(doc, "", b"\x00\x01" * 65536)
    cid = _object(doc, "/Type/Font /Subtype/CIDFontType2 /BaseFont/GlyphLessFont"
                  " /CIDSystemInfo <</Registry(Adobe)/Ordering(Identity)/Supplement 0>>"
                  f" /FontDescriptor {descriptor} /CIDToGIDMap {gid} /DW 500")
    cmap = _object(doc, "", _CMAP)
    return _object(doc, "/Type/Font /Subtype/Type0 /BaseFont/GlyphLessFont /Encoding/Identity-H"
                   f" /DescendantFonts [{cid}] /ToUnicode {cmap}")


def _bidi_word(word):
    return word[::-1] if any(unicodedata.bidirectional(ch) in ("R", "AL") for ch in word) else word


def _overlay(layers, font, page, words, size, angle):
    """Map recognized word boxes back to the original (possibly rotated) image."""
    width, height = size
    sx, sy = page.rect.width / width, page.rect.height / height
    angle = math.radians(-angle)
    c, s = math.cos(angle), math.sin(angle)
    commands = ["q BT 3 Tr /OCR 1 Tf"]
    for word, x, y, w, h in words:
        encoded = _bidi_word(word).encode("utf-16-be")
        dx, dy = x - width / 2, height / 2 - y - h
        ox = (width / 2 + dx * c - dy * s) * sx
        oy = (height / 2 + dx * s + dy * c) * sy
        scale = 4 * w / len(encoded)
        matrix = (scale*c*sx, scale*s*sy, -h*s*sx, h*c*sy, ox, oy)
        commands.append(" ".join(f"{n:.6f}" for n in matrix) + f" Tm <{encoded.hex()}> Tj")
    commands.append("ET Q")
    layer = layers.new_page(width=page.rect.width, height=page.rect.height)
    layers.xref_set_key(layer.xref, "Resources", f"<</Font <</OCR {font}>>>>")
    stream = _object(layers, "", "\n".join(commands).encode("ascii"))
    layers.xref_set_key(layer.xref, "Contents", stream)
    rotation = page.rotation
    try:
        page.set_rotation(0)
        ref = page.show_pdf_page(page.rect, layers, layer.number, rotate=rotation, keep_proportion=False)
    finally:
        page.set_rotation(rotation)
    tag = uuid.uuid4().hex
    page.parent.xref_set_key(ref, "AurexOCRId", pdf.get_pdf_str(tag))
    return tag


def correct_ocr(doc, q):
    """Rewrite only the identified, nonpainting OCR Form XObject."""
    for edit in q["corrections"]:
        number, tag, corrected = edit["page"], edit["layer"], edit["text"]
        if type(number) is not int or not 0 <= number < len(doc):
            raise ValueError("Invalid OCR page.")
        if not isinstance(tag, str) or not re.fullmatch(r"[a-f0-9]{32}", tag):
            raise ValueError("Invalid OCR layer.")
        if not isinstance(corrected, str):
            raise ValueError("Invalid OCR text.")
        refs = {ref for ref, *_ in doc[number].get_xobjects()
                if doc.xref_get_key(ref, "AurexOCRId") == ("string", tag)}
        if len(refs) != 1:
            raise ValueError("The recognized layer is no longer available for correction.")
        ref = refs.pop()
        lines = doc.xref_stream(ref).decode("ascii").splitlines()
        if not lines or lines[0] != "q BT 3 Tr /OCR 1 Tf" or lines[-1] != "ET Q":
            raise ValueError("The OCR layer has an unexpected format.")
        matrices, original, lengths = [], [], []
        for line in lines[1:-1]:
            match = re.fullmatch(r"([-0-9. ]+) Tm <([a-f0-9]+)> Tj", line)
            if not match:
                raise ValueError("Unable to read recognized word positions.")
            matrix = list(map(float, match[1].split()))
            if len(matrix) != 6 or not all(math.isfinite(x) for x in matrix):
                raise ValueError("Invalid recognized word position.")
            data = bytes.fromhex(match[2])
            original.append(_bidi_word(data.decode("utf-16-be")))
            matrices.append(matrix)
            lengths.append(len(data))
        if not original:
            raise ValueError("The OCR layer has no word positions.")
        words = corrected.split()
        if len(corrected) > 1_000_000 or any(ord(char) > 0xffff for char in corrected):
            raise ValueError("Corrected OCR text must use supported Unicode characters.")
        assigned = [[] for _ in original]
        # Retain exact boxes for unchanged words. Associate replacements with
        # the original boxes, sharing one box when extra words are inserted.
        matcher = SequenceMatcher(None, original, words, autojunk=False)
        for op, start, end, new_start, new_end in matcher.get_opcodes():
            if op == "insert":
                assigned[max(0, start - 1)].extend(words[new_start:new_end])
            elif op != "delete":
                for i, word in enumerate(words[new_start:new_end]):
                    slot = start + i * (end - start) // (new_end - new_start)
                    assigned[slot].append(word)
        commands = [lines[0]]
        for matrix, length, group in zip(matrices, lengths, assigned):
            if not group:
                continue
            data = " ".join(_bidi_word(word) for word in group).encode("utf-16-be")
            ratio = length / len(data)
            matrix[0] *= ratio
            matrix[1] *= ratio
            commands.append(" ".join(f"{n:.6f}" for n in matrix) + f" Tm <{data.hex()}> Tj")
        commands.append(lines[-1])
        doc.update_stream(ref, "\n".join(commands).encode("ascii"))


def ocr(doc, q, progress):
    """Recognize selected zero-based pages and retain original images and PDF objects."""
    lang = q.get("lang") or "eng"
    if lang != "auto":
        for tag in lang.split("+"):
            if not re.fullmatch(r"[a-z]{3}(?:_[A-Za-z0-9]+)?", tag) or tag == "osd" or not (
                DATA / f"{tag}.traineddata"
            ).is_file():
                raise ValueError(f"OCR language not installed: {tag}")
    pages = list(dict.fromkeys(q.get("pages") or range(len(doc))))
    if any(type(n) is not int or not 0 <= n < len(doc) for n in pages):
        raise ValueError("Check OCR page numbers.")
    dpi = int(q.get("dpi") or 250)
    if not 72 <= dpi <= 600:
        raise ValueError("Choose OCR resolution between 72 and 600 dpi.")
    results = []
    skipped = 0
    with ExitStack() as stack:
        apis = {}

        def api(language):
            if language not in apis:
                mode = tess.PSM.OSD_ONLY if language == "osd" else tess.PSM.AUTO
                apis[language] = stack.enter_context(tess.PyTessBaseAPI(
                    path=str(DATA), lang=language, psm=mode))
            return apis[language]

        layers = stack.enter_context(pdf.open())
        font = _font(layers)
        for index, n in enumerate(pages):
            page = doc[n]
            progress(index, len(pages), f"Recognizing page {n + 1}")
            if q.get("skipText", True) and page.get_text().strip():
                skipped += 1
                continue
            image, effective_dpi = _render(page, dpi)
            language = lang
            if q.get("autoRotate") or lang == "auto":
                detector = api("osd")
                detector.SetImage(image)
                detector.SetSourceResolution(effective_dpi)
                info = detector.DetectOrientationScript() or {}
                detector.Clear()
                if lang == "auto":
                    script = info.get("script_name")
                    language = "ara+eng" if script == "Arabic" else LATIN if script == "Latin" else LATIN + "+ara"
                correction = info.get("orient_deg", 0)
                if q.get("autoRotate") and correction and info.get("orient_conf", 0) >= 8:
                    page.set_rotation((page.rotation - correction) % 360)
                    image = image.rotate(correction, expand=True)
            if q.get("enhance"):
                image = ImageOps.autocontrast(image.filter(ImageFilter.MedianFilter(3)), cutoff=(0, 1))
            skew = _skew(image) if q.get("deskew") else 0
            if skew:
                image = image.rotate(skew, resample=Image.Resampling.BICUBIC, fillcolor=255)
            recognizer = api(language)
            recognizer.SetImage(image)
            recognizer.SetSourceResolution(effective_dpi)
            text = recognizer.GetUTF8Text().strip()
            words = list(_words(recognizer))
            confidence = recognizer.MeanTextConf()
            recognizer.Clear()
            layer = _overlay(layers, font, page, words, image.size, skew) if words else None
            results.append(dict(page=n, text=text, confidence=confidence if words else None,
                                lang=language, rotation=page.rotation, skew=skew, layer=layer))
            del image
    progress(len(pages), len(pages), "Recognition complete")
    return dict(results=results, text="\n\n".join(r["text"] for r in results),
                recognized=sum(r["confidence"] is not None for r in results), skipped=skipped)
