import io
import unittest

from PIL import Image, ImageDraw, ImageFont
import pymupdf as pdf
import pypdf

from engine.recognition import ocr, correct_ocr


def scan(doc, text, rotation=0, skew=0, rows=1):
    image = Image.new("L", (1650, 360 + (rows - 1) * 90), 255)
    draw = ImageDraw.Draw(image)
    for i in range(rows):
        draw.text((40, 95 + i * 90), text, font=ImageFont.truetype("arial.ttf", 65), fill=0)
    image = image.rotate(skew, fillcolor=255).rotate(rotation, expand=True)
    data = io.BytesIO()
    image.save(data, format="PNG")
    page = doc.new_page(width=image.width / 3, height=image.height / 3)
    page.insert_image(page.rect, stream=data.getvalue())
    page.set_rotation(rotation)


class OcrTest(unittest.TestCase):
    def setUp(self):
        self.doc = pdf.open()
        self.addCleanup(self.doc.close)
        self.steps = []

    def recognize(self, **q):
        return ocr(self.doc, q, lambda *args: self.steps.append(args[:2]))

    def test_orientation(self):
        for rotation in (0, 90, 180, 270):
            scan(self.doc, "Aurex quality control. 456", rotation)
        self.doc.new_page().insert_text((20, 50), "Existing text")
        before = [p.get_pixmap().digest for p in self.doc]
        result = self.recognize()
        self.assertEqual(self.steps, [(i, 5) for i in range(6)])
        self.assertEqual(result["recognized"], 4)
        self.assertEqual(result["skipped"], 1)
        self.assertGreater(result["results"][0]["confidence"], 75)
        saved = self.doc.tobytes(garbage=4, deflate=True)
        with pdf.open(stream=saved, filetype="pdf") as reopened:
            self.assertEqual(before, [p.get_pixmap().digest for p in reopened])
            for i in range(4):
                page = reopened[i]
                mark = page.search_for("Aurex")[0] * page.rotation_matrix
                self.assertAlmostEqual(mark.x0, 13, delta=2)
                self.assertAlmostEqual(mark.y0, 36, delta=2)
        reader = pypdf.PdfReader(io.BytesIO(saved))
        for page in reader.pages[:4]:
            self.assertIn("Aurex quality control. 456", page.extract_text())
        self.assertEqual(reader.pages[4].extract_text(), "Existing text")

    def test_languages(self):
        for lang, phrase, expected in [
            ("fra", "Le document est prêt pour Paris", "document"),
            ("deu", "Das Dokument ist fertig", "Dokument"),
            ("nld", "Onze documenten zijn klaar", "documenten"),
            ("spa", "El documento está listo", "documento"),
            ("ita", "Il documento è pronto", "documento"),
        ]:
            with self.subTest(lang=lang):
                scan(self.doc, phrase)
                result = self.recognize(pages=[len(self.doc) - 1], lang=lang)
                self.assertIn(expected, result["text"])
                self.assertIn(expected, self.doc[-1].get_text())

    def test_arabic(self):
        phrase = "اللغة العربية و المدرسة العربية"
        # This build of Pillow lacks RAQM, so shape Arabic with MuPDF before rasterizing it.
        with pdf.open() as source:
            page = source.new_page(width=550, height=120)
            page.insert_htmlbox(page.rect + (20, 20, -20, -20),
                                f'<div dir="rtl" style="font-size:21pt">{phrase}</div>')
            scan_page = self.doc.new_page(width=550, height=120)
            scan_page.insert_image(page.rect, pixmap=page.get_pixmap(matrix=pdf.Matrix(3, 3)))
        result = self.recognize(lang="ara")
        self.assertIn("العربية", result["text"])
        self.assertIn("العربية", scan_page.get_text())

    def test_preprocess(self):
        scan(self.doc, "Aurex quality control 456", skew=3, rows=3)
        result = self.recognize(lang="eng+fra", enhance=True, deskew=True)
        self.assertIn("quality control", result["text"])
        self.assertAlmostEqual(result["results"][0]["skew"], -3, delta=0.5)

    def test_correct_search_layer(self):
        scan(self.doc, "Aurex quality control 456")
        scan(self.doc, "Separate page stays unchanged")
        result = self.recognize()
        before = [p.get_pixmap().digest for p in self.doc]
        with pdf.open(stream=self.doc.tobytes(garbage=4), filetype="pdf") as reopened:
            row = result["results"][0]
            position = reopened[0].search_for("Aurex")[0]
            correct_ocr(reopened, {"corrections": [{
                "page": 0, "layer": row["layer"], "text": "Aurex verified 789"
            }]})
            saved = reopened.tobytes(garbage=4)
        with pdf.open(stream=saved, filetype="pdf") as reopened:
            self.assertEqual(before, [p.get_pixmap().digest for p in reopened])
            self.assertEqual(position, reopened[0].search_for("Aurex")[0])
            self.assertTrue(reopened[0].search_for("verified"))
            self.assertFalse(reopened[0].search_for("quality"))
            self.assertIn("Separate page stays unchanged", reopened[1].get_text())
        reader = pypdf.PdfReader(io.BytesIO(saved))
        extracted = reader.pages[0].extract_text()
        self.assertIn("verified", extracted)
        self.assertIn("789", extracted)
        self.assertNotIn("quality", extracted)

    def test_autorotate(self):
        scan(self.doc, "The quick brown fox jumps over lazy dogs.", 90, rows=12)
        self.doc[0].set_rotation(0)
        result = self.recognize(lang="auto", autoRotate=True)
        self.assertEqual(self.doc[0].rotation, 90)
        self.assertIn("quick brown fox", result["text"])

    def test_invalid_language_and_page(self):
        scan(self.doc, "Test")
        for options in (dict(lang="../eng"), dict(lang="osd"), dict(pages=[-1]), dict(pages=[1])):
            with self.assertRaises(ValueError):
                self.recognize(**options)


if __name__ == "__main__":
    unittest.main()
