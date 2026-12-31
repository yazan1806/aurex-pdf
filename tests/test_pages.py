from pathlib import Path
import io, sys, tempfile, unittest, zipfile
import pikepdf, pymupdf as pdf
from pypdf import PdfReader
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine'))
from main import process
from acquisition import scan_pdf

class PageTools(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dest=str(Path(tmp.name)/'out.pdf')
        self.src='qa/samples/brief.pdf'
    def test_resize_form(self):
        process(self.src,self.dest,dict(action='resizePages',pages=[0,2],width=180*72/25.4,height=240*72/25.4))
        d=PdfReader(self.dest)
        self.assertAlmostEqual(float(d.pages[2].mediabox.width),180*72/25.4,places=3)
        self.assertTrue(d.get_fields())
        self.assertIn('estuary',d.pages[0].extract_text().lower())
    def test_linearized(self):
        r=process(self.src,self.dest,dict(action='compress',targetKB=2000,web=True))
        self.assertTrue(r['metTarget'])
        with pikepdf.open(self.dest) as d:self.assertTrue(d.is_linearized)
    def test_copy(self):
        process(self.src,self.dest,dict(action='transfer',path=self.src,pages=[1,0]))
        d=PdfReader(self.dest)
        self.assertEqual(len(d.pages),5)
        self.assertIn('estuary',d.pages[4].extract_text().lower())
    def test_synthetic_scan(self):
        data=io.BytesIO()
        Image.new("RGB",(900,1200),"red").save(data,"BMP")
        scan_pdf(data.getvalue(),self.dest,300,"Grayscale")
        p=PdfReader(self.dest).pages[0]
        self.assertEqual(p.mediabox.width,216)
        self.assertEqual(len(p.images),1)
    def test_export_attachment(self):
        inp=self.dest+".in.pdf"
        with pdf.open(self.src) as d:
            d.embfile_add("../../note.txt",b"offline")
            d.save(inp)
        process(inp,self.dest,dict(action="attachment",name="../../note.txt"))
        with zipfile.ZipFile(self.dest) as z:
            self.assertEqual(z.read("attachment-note.txt"),b"offline")
