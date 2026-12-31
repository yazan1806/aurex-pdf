"""Black-box smoke checks. Run .venv\\Scripts\\python tests/worker.py [--source]."""
from pathlib import Path
import tempfile
import json
import os
import subprocess
import sys
import time
import unicodedata
import unittest
from zipfile import ZipFile
from xml.etree import ElementTree
import io

import docx
import openpyxl
from PIL import Image
import pptx
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from test_security import create_key
from test_editing import check_streams

SAMPLES = ROOT / "qa" / "samples"
BRIEF = SAMPLES / "brief.pdf"
COMMAND = [os.getenv("AUREX_WORKER", str(ROOT / "worker/AurexEngine/AurexEngine.exe"))]
if "--source" in sys.argv:
    COMMAND = [sys.executable, "-u", str(ROOT / "engine/main.py")]
    sys.argv.remove("--source")


def text(path):
    data = "\n".join(p.extract_text() for p in PdfReader(path).pages)
    return unicodedata.normalize("NFKC", data)


class Worker(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        cls.root = Path(temp.name)
        env = dict(os.environ, PYTHONUTF8="1", AUREX_OCR=os.environ.get("AUREX_OCR",str(ROOT / "vendor/ocr")))
        stderr = (ROOT / "qa/worker-stderr.log").open("wb")
        cls.addClassCleanup(stderr.close)
        cls.proc = subprocess.Popen(COMMAND, cwd=cls.root, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                    stderr=stderr, encoding="utf-8", bufsize=1)
        cls.metrics = []
        print("Testing", COMMAND, flush=True)

    @classmethod
    def tearDownClass(cls):
        cls.proc.stdin.close()
        cls.proc.wait(timeout=15)
        cls.proc.stdout.close()
        test = "source" if len(COMMAND)>1 else "packaged"
        (ROOT / f"qa/worker-{test}-timing.json").write_text(json.dumps(cls.metrics,indent=2))
        if cls.proc.returncode:
            raise RuntimeError(f"Worker exited with {cls.proc.returncode}.")

    def request(self, action, src=BRIEF, dest="", **options):
        record = {"src":str(src),"dest":str(dest),"q":{"action":action,"page":0,**options}}
        start = time.perf_counter()
        self.proc.stdin.write(json.dumps(record)+"\n")
        seen = []
        for line in self.proc.stdout:
            if not line.startswith("AUREX:"):
                continue
            data = json.loads(line[6:])
            if "progress" in data:
                seen.append(data["progress"])
                continue
            self.metrics.append(dict(action=action, source=Path(src).suffix, output=Path(dest).suffix,
                                     ms=round((time.perf_counter()-start)*1000,1), events=len(seen)))
            if "error" in data:
                raise ValueError(data["error"])
            if dest:
                self.assertGreater(Path(dest).stat().st_size,0)
            if action in {"convert","ocr"}:
                self.assertTrue(seen)
                self.assertEqual(seen[-1]["current"],seen[-1]["total"])
            return data["result"]
        self.fail("Worker exited before replying. See qa/worker-stderr.log.")

    def test_01_inspection(self):
        self.assertEqual(self.request("information")["count"],3)
        self.assertEqual(self.request("information",SAMPLES/"large.pdf")["count"],600)
        with self.assertRaises(ValueError):
            self.request("information",SAMPLES/"corrupt.pdf")
        self.assertEqual(len(self.request("fieldData")["values"]),3)

    def test_02_edit_and_compare(self):
        output = self.root / "révision.pdf"
        selected = next(s for s in self.request("inspect")["spans"] if s["text"]=="The estuary corridor")
        self.request("replaceText",dest=output,text="New crossings",rect=selected["rect"],font="Times New Roman",
                     color=selected["color"],size=selected["size"],bold=True)
        self.assertIn("New crossings",text(output))
        self.assertNotIn("The estuary corridor",text(output))
        self.assertTrue(self.request("compare",path=str(output))["diffs"])
        report = self.root/"report.pdf"
        self.request("compareReport",dest=report,path=str(output))
        self.assertTrue(PdfReader(report).pages)

    def test_03_organize(self):
        output = self.root / "joined.pdf"
        self.request("merge",dest=output,paths=[str(SAMPLES / "table.pdf")],at=3)
        self.assertEqual(len(PdfReader(output).pages),4)
        split = self.root / "one.pdf"
        self.request("extract",output,split,pages=[3])
        self.assertEqual(len(PdfReader(split).pages),1)
        self.assertIn("District counts",text(split))
        self.request("highlight",split,self.root/"marked.pdf",rect=[50,109,270,140],text="Check",color="#ffdd00")
        self.assertIn("/Highlight",[a.get_object()["/Subtype"] for a in PdfReader(self.root/"marked.pdf").pages[0]["/Annots"]])

    def test_04_compress_redact(self):
        source = SAMPLES / "redact.pdf"
        small = self.root / "compact.pdf"
        self.request("compress",source,small,preset="balanced",metadata=True)
        self.assertLess(small.stat().st_size,source.stat().st_size)
        self.assertIn("Visible text",text(small))
        output = self.root/"redacted.pdf"
        self.request("redact",source,output,rect=[35,54,300,103])
        self.assertNotIn("CONFIDENTIAL",text(output))
        self.assertIn("Visible text",text(output))
        check_streams(output.read_bytes(),"CONFIDENTIAL-37714")

    def test_05_password(self):
        encrypted = self.root / "protected.pdf"
        self.request("protect",dest=encrypted,newPassword="read123",ownerPassword="owner123",allowCopy=False)
        doc = PdfReader(encrypted)
        self.assertTrue(doc.is_encrypted)
        self.assertEqual(doc.trailer["/Encrypt"]["/Length"],256)
        self.assertEqual(doc.decrypt("bad"),0)
        self.assertEqual(doc.decrypt("read123"),1)
        with self.assertRaises(ValueError):
            self.request("convert",encrypted,self.root/"blocked.txt",format="txt",password="read123")
        clear = self.root / "restored.pdf"
        self.request("unprotect",encrypted,clear,password="owner123")
        self.assertFalse(PdfReader(clear).is_encrypted)
        self.assertIn("The estuary corridor",text(clear))

    def test_06_sign_validate(self):
        pfx = self.root / "ephemeral.pfx"
        create_key(pfx)
        signed = self.root / "signed.pdf"
        self.request("sign",dest=signed,certificate=str(pfx),certificatePassword="test123",reason="QA")
        self.assertTrue(any(f["/FT"]=="/Sig" for f in PdfReader(signed).get_fields().values()))
        sig = self.request("verify",signed)["signatures"][0]
        self.assertTrue(sig["intact"] and sig["valid"] and sig["unchanged"],sig)
        self.assertFalse(sig["trusted"],sig)

    def test_07_ocr(self):
        output = self.root / "recognized.pdf"
        result = self.request("ocr",SAMPLES / "scan.pdf",output,lang="eng+fra",dpi=180)
        self.assertIn("Northbank",result["text"])
        self.assertIn("Northbank",text(output).replace(" ",""))
        self.assertEqual(result["recognized"],1)
        converted = self.root / "recognized.docx"
        self.request("convert",SAMPLES/"scan.pdf",converted,format="docx",ocrLang="eng")
        document = docx.Document(converted)
        self.assertIn("Northbank Studio",[p.text for p in document.paragraphs])
        self.assertFalse(document.inline_shapes)

    def test_08_office(self):
        for fmt in ("docx","xlsx","pptx"):
            with self.subTest(format=fmt):
                exported = self.root / ("conversion."+fmt)
                self.request("convert",dest=exported,format=fmt)
                if fmt=="docx":
                    doc = docx.Document(exported)
                    self.assertIn("The estuary corridor",[p.text for p in doc.paragraphs])
                    self.assertEqual(doc.tables[0].cell(1,1).text,"14250")
                    self.assertTrue(doc.inline_shapes)
                elif fmt=="xlsx":
                    sheet = openpyxl.load_workbook(exported).active
                    self.assertEqual(sheet["A2"].value,"West Pier")
                    self.assertEqual(sheet["B2"].value,14250)
                else:
                    slides = pptx.Presentation(exported).slides
                    self.assertEqual(len(slides),3)
                    self.assertIn("The estuary corridor",[s.text for s in slides[0].shapes if s.has_text_frame])
                    self.assertTrue(any(s.has_table for s in slides[1].shapes))
                back = self.root / (fmt + ".pdf")
                self.request("convert",exported,back,format="pdf")
                self.assertIn("West Pier",text(back))
                if fmt!="xlsx":
                    self.assertIn("The estuary corridor",text(back))

    def test_09_documents(self):
        for fmt in ("md","rtf","txt","csv","odt","ods","epub","html"):
            with self.subTest(format=fmt):
                exported = self.root / ("conversion."+fmt)
                self.request("convert",dest=exported,format=fmt)
                if fmt in ("odt","ods","epub"):
                    with ZipFile(exported) as z:
                        self.assertIsNone(z.testzip())
                        for part in z.namelist():
                            if part.endswith((".xml",".xhtml",".opf",".ncx")):
                                ElementTree.fromstring(z.read(part))
                else:
                    self.assertIn("West Pier",exported.read_text(encoding="utf-8"))
                back = self.root / (fmt + ".pdf")
                self.request("convert",exported,back,format="pdf")
                self.assertIn("West Pier",text(back))

    def test_10_images(self):
        for fmt in ("svg","png","jpg","tiff","bmp","webp"):
            with self.subTest(format=fmt):
                exported = self.root / ("render."+fmt)
                self.request("convert",dest=exported,format=fmt,pages=[0],dpi=100,quality=84)
                if fmt=="svg":
                    self.assertTrue(ElementTree.parse(exported).getroot().tag.endswith("svg"))
                else:
                    with Image.open(exported) as img:
                        self.assertGreater(img.width,800)
                        img.load()
                back = self.root / (fmt+".pdf")
                self.request("convert",exported,back,format="pdf")
                self.assertEqual(len(PdfReader(back).pages),1)
        for fmt,n in [("png",3),("zip",1)]:
            with self.subTest(format=fmt):
                path = self.root / (fmt+".zip")
                self.request("convert",dest=path,format=fmt,dpi=72)
                with ZipFile(path) as archive:
                    self.assertEqual(len(archive.namelist()),n)
                    with Image.open(io.BytesIO(archive.read(archive.namelist()[0]))) as img:
                        img.load()


if __name__=="__main__":
    unittest.main(verbosity=2)

