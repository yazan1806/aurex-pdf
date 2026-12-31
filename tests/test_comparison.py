"""Regression checks for page alignment, changed content and report output."""
from pathlib import Path
import tempfile
import unittest

import pymupdf as pdf
from pypdf import PdfReader

from engine.comparison import compare, report
from engine.editing import edit

SAMPLES = Path(__file__).resolve().parents[1] / "qa" / "samples"


class ComparisonTests(unittest.TestCase):
    def setUp(self):
        self.original = pdf.open(SAMPLES / "brief.pdf")
        self.revision = pdf.open(SAMPLES / "brief.pdf")
        self.addCleanup(self.original.close)
        self.addCleanup(self.revision.close)

    def test_alignment(self):
        self.assertEqual(compare(self.original, self.revision, lambda *_:None)["diffs"], [])
        self.revision.new_page(pno=1)
        added = compare(self.original, self.revision, lambda *_:None)["diffs"]
        self.assertEqual(len(added), 1)
        self.assertIsNone(added[0]["before"])
        self.assertEqual(added[0]["after"], 1)
        deleted = compare(self.revision, self.original, lambda *_:None)["diffs"]
        self.assertEqual(deleted[0]["changes"][0]["type"], "delete")
        self.assertIsNone(deleted[0]["after"])

    def test_changed_text_image_and_report(self):
        progress = []
        def record(n, total, label):
            self.assertLessEqual(n,total)
            progress.append(label)
        img = self.revision[0].get_images()[0][0]
        edit(self.revision, dict(action="replaceImage",xref=img, path=str(SAMPLES / "estuary.png"), flipX=True))
        edit(self.revision, dict(action="findReplace",find="Growth", text="Rate"))
        tasks = compare(self.original, self.revision, record)["diffs"]
        self.assertEqual(len(tasks), 2)
        self.assertEqual(tasks[0]["changes"][0]["new"],"Image")
        self.assertIn("Rate", tasks[1]["changes"][0]["new"])
        self.assertIn("Growth", tasks[1]["changes"][0]["old"])
        for task in tasks:
            for box in task["changes"][0]["left"] + task["changes"][0]["right"]:
                self.assertTrue(all(0 <= v <= 1 for v in box))
        with tempfile.TemporaryDirectory() as work:
            dest = Path(work) / "comparison.pdf"
            report(self.original, self.revision, tasks, dest, record)
            pages = PdfReader(dest).pages
            self.assertEqual(len(pages), 2)
            self.assertEqual(len(pages[0].images), 2)
            self.assertIn("Modified   1",pages[0].extract_text())
            self.assertEqual(progress[-1],"Writing report")

    def test_visual_only(self):
        self.revision[1].draw_rect((25,45,95,118), fill=(0,0,1))
        changes = compare(self.original, self.revision, lambda *_:None)["diffs"]
        self.assertEqual(len(changes), 1)
        self.assertEqual(changes[0]["changes"][0]["new"], "Layout or appearance changed")

