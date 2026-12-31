"""Integration checks with a second PDF parser. Run python -m unittest tests.test_editing."""
from pathlib import Path
import io
import unittest
import json
import unicodedata

import pikepdf
from pypdf import PdfReader
import pymupdf as pdf
from engine.editing import edit

SAMPLES = Path(__file__).resolve().parents[1] / "qa" / "samples"
IMG = str(SAMPLES / "estuary.png")
BOX = [49, 230, 268, 291]


def saved(d, name=None):
    raw = d.tobytes(garbage=4, deflate=True)
    if name:
        (SAMPLES.parent / name).write_bytes(raw)
    return pdf.open(stream=raw), PdfReader(io.BytesIO(raw)), raw


def check_streams(raw, forbidden):
    with pikepdf.open(io.BytesIO(raw)) as d:
        for obj in d.objects:
            if isinstance(obj, pikepdf.Stream):
                try:
                    value = obj.read_bytes()
                except pikepdf.PdfError:
                    value = obj.read_raw_bytes()
            else:
                value = str(obj).encode("utf-8")
            for needle in (forbidden.encode(), forbidden.encode().hex().encode(), forbidden.encode("utf-16-be")):
                if needle.lower() in value.lower():
                    raise AssertionError(f"{forbidden} remains in object {obj.objgen}")


class EditingTests(unittest.TestCase):
    def setUp(self):
        self.d = pdf.open(SAMPLES / "brief.pdf")
        self.addCleanup(self.d.close)

    def e(self, action, **kwargs):
        result = edit(self.d, {"action": action, **kwargs})
        json.dumps(result)
        return result

    def test_edit(self):
        span = next(s for s in self.e("inspect")["spans"] if s["text"] == "The estuary corridor")
        self.e("replaceText", text="New crossings", rect=span["rect"], font="Times New Roman",
               color=span["color"], size=span["size"], bold=True)
        self.e("addText", text="Après le marché", rect=[315, 710, 530, 750], size=15, color="#0080ab", italic=True)
        self.e("addText", text="مدينة جميلة", rect=[50, 563, 500, 622], page=2, size=20, align="right")
        d, rd, raw = saved(self.d, "edited.pdf")
        normalized = unicodedata.normalize("NFKC", rd.pages[0].extract_text())
        self.assertIn("New crossings", normalized)
        self.assertIn("Après le marché", normalized)
        self.assertIn("مدينة", unicodedata.normalize("NFKC", d[2].get_text()))
        self.assertNotIn(span["text"], rd.pages[0].extract_text())
        # The original document title also appears in metadata and outline.
        self.assertIn(span["text"], str(rd.metadata.title))
        self.assertNotIn(span["text"].encode().hex().encode(), d[0].read_contents().lower())
        self.assertEqual(len(rd.get_fields()), 3)
        self.assertTrue(rd.pages[0].images)
        self.assertEqual(len(rd.pages[0]["/Annots"]), 1, "Internal link must survive")
        d[0].get_pixmap().save(str(SAMPLES.parent / "edited.png"))

    def test_find_replace(self):
        result = self.e("findReplace", find="Northbank", text="Riverside")
        self.assertEqual(result["count"], 6)
        d, rd, raw = saved(self.d)
        for page in rd.pages:
            self.assertNotIn("northbank", page.extract_text().lower())
            self.assertIn("Riverside", page.extract_text())

    def test_find_replace_unicode_across_spans(self):
        with pdf.open() as document:
            page = document.new_page()
            page.insert_text((40, 70), "CAFÉ ", fontsize=12, fontname="hebo")
            x = 40 + pdf.get_text_length("CAFÉ ", fontname="hebo", fontsize=12)
            page.insert_text((x, 70), "noir", fontsize=12, fontname="heit")
            page.insert_text((40, 95), "Keep this line", fontsize=12)
            result = edit(document, {"action":"findReplace", "find":"café noir", "text":"Espresso"})
            self.assertEqual(result["count"], 1)
            _, independent, _ = saved(document)
            text = independent.pages[0].extract_text()
            self.assertIn("Espresso", text)
            self.assertIn("Keep this line", text)
            self.assertNotIn("CAFÉ", text)
            self.assertNotIn("noir", text)

    def test_redact(self):
        d = pdf.open(SAMPLES / "redact.pdf")
        old_image = d[0].get_images()[0][0]
        old_digest = pdf.Pixmap(d, old_image).digest
        edit(d, dict(action="redact", rect=[35, 54, 300, 103]))
        edit(d, dict(action="redact", rect=[47, 212, 150, 305]))
        result, rd, raw = saved(d, "redacted.pdf")
        self.assertNotIn("CONFIDENTIAL", rd.pages[0].extract_text())
        self.assertIn("Visible text", rd.pages[0].extract_text())
        check_streams(raw, "CONFIDENTIAL")
        images = [pdf.Pixmap(result, i) for i in range(1, result.xref_length()) if result.xref_is_image(i)]
        self.assertTrue(images)
        for im in images:
            self.assertNotEqual(im.digest, old_digest)
            self.assertEqual(im.pixel(120, 110), (255, 255, 255))
        self.assertEqual(result[0].get_pixmap().pixel(90, 250), (0, 0, 0))

    def test_annotations(self):
        expected = set("Highlight Underline StrikeOut Squiggly Text Square Circle Line Ink Stamp FreeText Polygon".split())
        for action in ("highlight", "underline", "strike", "squiggly", "note", "rectangle", "circle", "line",
                       "arrow", "ink", "stamp", "freeText", "polygon"):
            with self.subTest(action=action):
                self.e(action, rect=BOX, text="Draft", points=[[60, 222], [120, 243], [85, 286]],
                       author="Reader", color="#3a6dd8", opacity=.6)
        ref = self.e("inspect")["comments"][0]["xref"]
        self.e("editComment", xref=ref, text="Checked")
        self.e("resolve", xref=ref)
        self.e("note", replyTo=ref, rect=BOX, text="OK")
        comments = self.e("inspect")["comments"]
        self.assertTrue(comments[0]["resolved"])
        self.e("reopenComment", xref=ref)
        self.assertFalse(self.e("inspect")["comments"][0]["resolved"])
        self.assertEqual(comments[-1]["replyTo"], ref)
        self.e("deleteComment", xref=comments[-1]["xref"])
        d, rd, raw = saved(self.d)
        types = {str(x.get_object()["/Subtype"])[1:] for x in rd.pages[0]["/Annots"]}
        self.assertTrue(expected.issubset(types), types)
        self.assertEqual(next(d[0].annots()).info["content"], "Checked")

    def test_fields(self):
        for i, kind in enumerate(("text", "multiline", "checkbox", "dropdown", "list", "date", "signature")):
            name = f"custom-{kind}"
            self.e("addField", rect=[20, i*60 + 10, 300, i*60 + 51], type=kind, name=name, options=["One", "Two"], required=True)
        fields = self.e("inspect")["fields"]
        self.assertEqual(len(fields), 7)
        for w, v in zip(fields, ["Jean", "First\nLast", True, "Two", "One", "2026-03-19"]):
            self.e("fill", xref=w["xref"], value=v)
        for w, v in zip(self.e("inspect", page=2)["fields"], ["Dupont", "West Pier", True]):
            self.e("fill", page=2, xref=w["xref"], value=v)
        d, rd, raw = saved(self.d, "fields.pdf")
        values = {k:v.get("/V") for k,v in rd.get_fields().items()}
        self.assertEqual(values["Name"], "Dupont")
        self.assertEqual(values["custom-text"], "Jean")
        self.assertEqual(values["custom-dropdown"], "Two")
        self.assertEqual(values["custom-list"], "One")
        self.assertEqual(values["custom-checkbox"], "/Yes")
        self.assertEqual(values["Invite"], "/Yes")
        self.assertEqual(len(values), 10)
        for page in rd.pages:
            for w in page.get("/Annots", []):
                a = w.get_object()
                field = a.get("/Parent", a).get_object()
                if a["/Subtype"] == "/Widget" and field.get("/FT") != "/Sig":
                    self.assertIn("/N", a["/AP"])
                    self.assertEqual(values[field["/T"]], a.get("/V", field.get("/V")))
        self.e("flatten")
        d, rd, raw = saved(self.d)
        self.assertFalse(rd.get_fields())
        self.assertIn("Jean", rd.pages[0].extract_text())
        self.assertFalse(any(a.get_object()["/Subtype"] == "/Widget" for p in rd.pages for a in p.get("/Annots", [])))

    def test_organize(self):
        self.e("rotate", pages=[1], angle=90)
        self.e("crop", page=1, rect=[20, 20, 575, 822])
        self.e("reverse")
        self.e("duplicate", pages=[2])
        self.e("blank", at=0)
        self.e("merge", paths=[str(SAMPLES / "table.pdf"), IMG], at=5)
        self.assertEqual(len(self.d), 7)
        self.assertEqual(self.d[2].rect.width, 802)
        self.assertTrue(self.d[6].get_images())
        self.e("delete", pages=[0,5])
        self.e("order", pages=[4,3,2,1,0])
        self.e("extract", pages=[2,3,4])
        d, rd, raw = saved(self.d)
        self.assertEqual(len(rd.pages), 3)
        self.assertIn("District counts", rd.pages[1].extract_text())
        self.assertEqual(len(rd.get_fields()), 3)
        with self.assertRaises(ValueError):
            edit(d, dict(action="delete", pages=[0, 1, 2]))

    def test_images(self):
        self.e("insertImage", rect=BOX, path=IMG, flipX=True, removeBackground=True, opacity=.6)
        self.e("qr", rect=[10, 400, 120, 510], text="Northbank")
        images = self.e("inspect")["images"]
        self.assertEqual(len(images), 3)
        self.e("replaceImage", xref=images[0]["xref"], path=IMG, angle=90)
        self.e("deleteImage", xref=images[1]["xref"])
        d, rd, raw = saved(self.d)
        self.assertIn(680, [img[2] for img in d[0].get_images()])
        self.assertIn(1, [img[2] for img in d[0].get_images()])

    def test_compress(self):
        path = SAMPLES / "redact.pdf"
        for preset in ("quality", "balanced", "small"):
            with self.subTest(preset=preset), pdf.open(path) as d:
                edit(d, dict(action="compress", preset=preset, metadata=True))
                raw = d.tobytes(garbage=4, deflate=True, use_objstms=1)
                self.assertLess(len(raw), path.stat().st_size)
                self.assertIn("Visible text", PdfReader(io.BytesIO(raw)).pages[0].extract_text())

    def test_elements(self):
        for name in ("header", "footer", "watermark", "bates", "numbers"):
            self.e(name, text=name.upper(), pages=[1])
        d, rd, raw = saved(self.d)
        for term in ("HEADER", "FOOTER", "WATERMARK", "BATES000001", "NUMBERS2 / 3"):
            self.assertIn(term, unicodedata.normalize("NFKC", rd.pages[1].extract_text()))

