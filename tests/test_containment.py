"""Focused regressions for PDF hygiene and Windows process limits."""
import io
import os
import subprocess
import sys
import unittest
import pymupdf as pdf
from pypdf import PdfReader
from engine.security import is_signed, redact


class Containment(unittest.TestCase):
    def test_signature_without_fields_or_flags(self):
        with pdf.open() as doc:
            doc.new_page()
            self.assertFalse(is_signed(doc))
            signature=doc.get_new_xref()
            doc.update_object(signature,"<</ByteRange [0 20 30 400] /Contents <abcd> /Type /Sig>>")
            self.assertTrue(is_signed(doc))

    def test_nested_forms(self):
        with pdf.open() as base,pdf.open() as inner,pdf.open() as doc:
            page=base.new_page(width=400,height=200)
            page.insert_text((30,55),"Nested secret")
            page.insert_text((30,155),"Stay")
            page=inner.new_page(width=400,height=200)
            page.show_pdf_page(page.rect,base,0)
            page=doc.new_page(width=400,height=200)
            page.show_pdf_page(page.rect,inner,0)
            redact(doc,dict(page=0,rect=[25,36,140,68]))
            raw=doc.tobytes(garbage=4)
            self.assertEqual(PdfReader(io.BytesIO(raw)).pages[0].extract_text().strip(),"Stay")
            with pdf.open(stream=raw) as saved:
                for ref in range(1,saved.xref_length()):
                    if saved.xref_is_stream(ref):
                        stream=saved.xref_stream(ref)
                        self.assertNotIn(b"Nested",stream)
                        self.assertNotIn(b"Nested".hex().encode(),stream.lower())

    def test_duplicate_image_and_form(self):
        with pdf.open() as base:
            base.new_page().insert_text((50,85),"Duplicate")
            for kind in ("image","form"):
                with self.subTest(kind=kind),pdf.open() as doc:
                    for _ in range(2):
                        page=doc.new_page()
                        if kind=="image":
                            page.insert_image(page.rect,pixmap=base[0].get_pixmap())
                        else:
                            page.show_pdf_page(page.rect,base,0)
                    with self.assertRaisesRegex(ValueError,"repeated elsewhere"):
                        redact(doc,dict(page=0,rect=[25,35,180,105]))

    @unittest.skipUnless(os.name=="nt","Windows job")
    def test_windows_job(self):
        subprocess.run([sys.executable,"-c","""
from engine import security
import win32api,win32job as j
security.confine_worker()
job=security._job
assert j.IsProcessInJob(win32api.GetCurrentProcess(),job)
limits=j.QueryInformationJobObject(job,j.JobObjectExtendedLimitInformation)
assert limits["BasicLimitInformation"]["LimitFlags"] & j.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
assert limits["BasicLimitInformation"]["ActiveProcessLimit"]==12
assert limits["JobMemoryLimit"]==6*1024**3
"""],check=True,timeout=10)
