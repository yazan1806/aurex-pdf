"""Exercise genuine ancillary applications on local synthetic files when present."""
from pathlib import Path
import tempfile
import unittest

from pypdf import PdfReader
import pymupdf as pdf
import openpyxl
from engine import archival, office, conversion


class FormatTests(unittest.TestCase):
    def setUp(self):
        self.src = Path("qa/samples/brief.pdf")
        self.before = self.src.read_bytes()
        self.scratch = tempfile.TemporaryDirectory()
        self.addCleanup(self.scratch.cleanup)
        self.work = Path(self.scratch.name) / "Format check"
        self.work.mkdir()
        self.events = []

    def tearDown(self):
        self.assertEqual(self.before, self.src.read_bytes())

    def convert(self, src, dest, fmt, **options):
        self.events.clear()
        report = conversion.convert(src, dest, dict(format=fmt, **options),
                                    lambda *args: self.events.append(args))
        self.assertEqual(self.events[-1][0], self.events[-1][1])
        self.assertEqual(report["size"], dest.stat().st_size)
        self.assertGreater(report["size"], 0)
        return report

    def test_svg_import_blocks_external_resources(self):
        source = self.work / "drawing.svg"
        target = self.work / "drawing.pdf"
        source.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">'
                          '<style>rect { fill: blue; }</style><rect width="100" height="100"/></svg>')
        self.convert(source, target, "pdf")
        before = target.read_bytes()
        for body in ('<image href="file:///C:/Windows/win.ini"/>',
                     '<style>@import "https://example.invalid/x.css";</style>',
                     '<rect fill="url(https://example.invalid/image.svg#x)"/>',
                     '<script>alert(1)</script>'):
            source.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">'
                              + body + '</svg>')
            with self.assertRaises(ValueError):
                self.convert(source, target, "pdf")
            self.assertEqual(target.read_bytes(), before)

    def test_office_external_relationship_preflight(self):
        from zipfile import ZipFile
        path = self.work / "relationships.docx"
        def write_relationship(kind, target):
            with ZipFile(path, "w") as archive:
                archive.writestr("word/_rels/document.xml.rels",
                    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
                    + kind + '" Target="' + target + '" TargetMode="External"/></Relationships>')
        write_relationship("hyperlink", "https://example.invalid/")
        office.check_container(path)
        write_relationship("image", "file:///C:/Windows/win.ini")
        with self.assertRaisesRegex(ValueError, "external resources"):
            office.check_container(path)
        write_relationship("attachedTemplate", "https://example.invalid/template.dotx")
        with self.assertRaisesRegex(ValueError, "external resources"):
            office.check_container(path)

    def test_epub_conversion_blocks_external_images(self):
        from zipfile import ZipFile
        book = self.work / "book.epub"
        unsafe = self.work / "unsafe.epub"
        target = self.work / "book.pdf"
        self.convert(self.src, book, "epub", pages=[0])
        self.convert(book, target, "pdf")
        before = target.read_bytes()
        with ZipFile(book) as original, ZipFile(unsafe, "w") as modified:
            for entry in original.infolist():
                data = original.read(entry)
                if entry.filename == "p1.xhtml":
                    data = data.replace(b"</body>", b'<img src="file:///C:/Windows/win.ini"/></body>')
                modified.writestr(entry, data)
        with self.assertRaisesRegex(ValueError, "outside the book"):
            self.convert(unsafe, target, "pdf")
        self.assertEqual(target.read_bytes(), before)

    def test_word_layout_preserves_image_dimensions_and_mixed_direction(self):
        import io
        from PIL import Image
        from docx import Document
        source = self.work / "mixed.pdf"
        target = self.work / "mixed.docx"
        raster = io.BytesIO()
        Image.new("RGB", (390, 40), "#2164ab").save(raster, format="PNG")
        with pdf.open() as document:
            page = document.new_page(width=400, height=300)
            page.insert_image(pdf.Rect(5, 5, 395, 45), stream=raster.getvalue())
            page.insert_htmlbox(pdf.Rect(10, 70, 390, 100),
                                '<div dir="ltr">English العربية</div>')
            page.insert_htmlbox(pdf.Rect(10, 130, 390, 160),
                                '<div dir="rtl">العربية English</div>')
            document.save(source)
        self.convert(source, target, "docx", mode="layout")
        word = Document(target)
        self.assertAlmostEqual(word.inline_shapes[0].width.pt, 390, delta=1)
        paragraphs = [p for p in word.paragraphs if p.text.strip()]
        self.assertTrue(any("English" in p.text and not p._p.xpath("./w:pPr/w:bidi")
                            for p in paragraphs))
        self.assertTrue(any(p._p.xpath("./w:pPr/w:bidi") for p in paragraphs))
        self.assertTrue(all(len(p._p.xpath("./w:pPr/w:bidi")) <= 1 for p in paragraphs))

    def test_scanned_ruled_table_to_excel(self):
        source = self.work / "scanned table.pdf"
        target = self.work / "scanned table.xlsx"
        rows = [["Item", "Count", "Price"], ["Apple", "", "2"], ["Pear", "10", "3"]]
        with pdf.open() as original, pdf.open() as scanned:
            page = original.new_page(width=400, height=300)
            for y in (50, 100, 150, 200):
                page.draw_line((50, y), (350, y))
            for x in (50, 150, 250, 350):
                page.draw_line((x, 50), (x, 200))
            for row, values in enumerate(rows):
                for col, value in enumerate(values):
                    if value:
                        page.insert_text((60 + col * 100, 80 + row * 50), value, fontsize=14)
            image = scanned.new_page(width=400, height=300)
            image.insert_image(image.rect, pixmap=page.get_pixmap(matrix=pdf.Matrix(3, 3)))
            scanned.save(source)
        self.convert(source, target, "xlsx", ocrLang="eng")
        workbook = openpyxl.load_workbook(target, data_only=True)
        self.addCleanup(workbook.close)
        self.assertEqual(list(workbook.active.values),
                         [("Item", "Count", "Price"), ("Apple", None, 2), ("Pear", 10, 3)])

    def test_archival_structure(self):
        out = self.work / "two pages.pdf"
        report = self.convert(self.src, out, "pdfa", dpi=72, pages=[2, 0], validate=False)
        self.assertEqual(report["pages"], 2)
        self.assertIn("not been independently validated", report["warnings"][0])
        doc = PdfReader(out, strict=True)
        self.assertEqual(len(doc.pages), 2)
        root = doc.trailer["/Root"]
        self.assertIn(b"<pdfaid:part>2</pdfaid:part>", root["/Metadata"].get_data())
        self.assertIn(b"<pdfaid:conformance>B</pdfaid:conformance>", root["/Metadata"].get_data())
        self.assertEqual(root["/OutputIntents"][0].get_object()["/DestOutputProfile"]["/N"], 3)
        self.assertNotIn("/AcroForm", root)
        for i, original in enumerate((2, 0)):
            page = doc.pages[i]
            self.assertEqual(page.mediabox, PdfReader(self.src).pages[original].mediabox)
            self.assertEqual(len(page.images), 1)
            self.assertEqual(page.extract_text(), "")
            self.assertNotIn("/Annots", page)
            pixels = page.images[0].image
            self.assertEqual(pixels.mode, "RGB")
            self.assertLess(pixels.getextrema()[0][0], 200)

    def test_failure_retains_target(self):
        out = self.work / "existing.pdf"
        out.write_bytes(b"untouched")
        with self.assertRaisesRegex(ValueError, "600 DPI"):
            self.convert(self.src, out, "pdfa", dpi=601)
        self.assertEqual(out.read_bytes(), b"untouched")
        self.assertEqual(list(self.work.iterdir()), [out])

    @unittest.skipUnless(archival.validator_available(), "optional veraPDF and Java required")
    def test_archive_validates(self):
        out = self.work / "archive.pdf"
        report = self.convert(self.src, out, "pdfa", dpi=96, validate=True)
        self.assertTrue(report["warnings"][0].startswith("veraPDF passed"))
        self.assertEqual(len(PdfReader(out).pages), 3)
        with self.assertRaisesRegex(ValueError, "compliance"):
            archival.validate(self.src)

    @unittest.skipUnless(office.available(), "optional LibreOffice required")
    def test_legacy_roundtrip(self):
        for fmt in ("doc", "xls", "ppt"):
            with self.subTest(fmt=fmt):
                binary = self.work / ("legacy." + fmt)
                self.convert(self.src, binary, fmt, pages=[1] if fmt == "xls" else [0, 1])
                self.assertEqual(binary.read_bytes()[:8], office.OLE)
                out = self.work / (fmt + ".pdf")
                self.convert(binary, out, "pdf")
                pages = PdfReader(out).pages
                text = "\n".join(p.extract_text() for p in pages)
                if fmt != "xls":
                    self.assertIn("The estuary corridor", text)
                self.assertIn("West Pier", text)
                self.assertIn("14250", text)

    @unittest.skipUnless(archival.validator_available(), "optional veraPDF and Java required")
    def test_native_archive_and_scanned_text(self):
        out = self.work / "native.pdf"
        report = self.convert(self.src, out, "pdfa", archiveMode="preserve", validate=False)
        self.assertIn("veraPDF passed", report["warnings"][0])
        doc = PdfReader(out, strict=True)
        self.assertEqual(len(doc.pages), 3)
        self.assertIn("The estuary corridor", doc.pages[0].extract_text())
        self.assertIn("West Pier", doc.pages[1].extract_text())
        self.assertGreater(len(doc.pages[0].images), 0)
        self.assertNotIn("/AcroForm", doc.trailer["/Root"])
        with archival.pdf.open(out) as rendered:
            self.assertGreater(len(rendered[1].get_drawings()), 10)
        scan = self.work / "searchable.pdf"
        report = self.convert(Path("qa/samples/scan.pdf"), scan, "pdfa", archiveMode="preserve", ocrLang="eng")
        self.assertIn("veraPDF passed", report["warnings"][0])
        self.assertIn("Northbank", PdfReader(scan).pages[0].extract_text())

    @unittest.skipUnless(office.available(), "optional LibreOffice required")
    def test_office_choice(self):
        word = self.work / "source.docx"
        self.convert(self.src, word, "docx", pages=[0])
        out = self.work / "converted.pdf"
        self.convert(word, out, "pdf", useOffice=True)
        self.assertIn("The estuary corridor", PdfReader(out).pages[0].extract_text())
        fake = word.with_suffix(".doc")
        fake.write_bytes(word.read_bytes())
        with self.assertRaisesRegex(ValueError, "binary document"):
            self.convert(fake, out, "pdf")
        self.assertIn("The estuary corridor", PdfReader(out).pages[0].extract_text())
