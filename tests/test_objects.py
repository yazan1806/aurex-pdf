"""Round-trip PDF geometry, paragraph reflow and spacing on real page streams."""
from io import BytesIO
from pathlib import Path
import math
import unicodedata
import unittest

import pikepdf
import pymupdf as pdf
from pypdf import PdfReader

from engine.objects import objects


class ObjectTests(unittest.TestCase):
    def setUp(self):
        self.doc=pdf.open(Path(__file__).resolve().parents[1]/"qa"/"samples"/"brief.pdf")
        self.addCleanup(self.doc.close)

    def inspect(self, n=0):
        return objects(self.doc,{"action":"inspectObjects","page":n})["items"]

    def apply(self,*changes):
        return objects(self.doc,dict(action="applyObjects",page=0,changes=changes))

    def saved(self):
        data=self.doc.tobytes(garbage=4,deflate=True)
        with pikepdf.open(BytesIO(data)) as check:
            self.assertEqual(len(check.pages),3)
            self.assertFalse(check.check_pdf_syntax())
            self.assertNotIn(b"0.91463 0.32176",check.pages[0].Contents.read_bytes() if isinstance(check.pages[0].Contents,pikepdf.Stream) else b"")
        return PdfReader(BytesIO(data))

    def test_detect(self):
        original=[p.read_contents() for p in self.doc]
        for n in range(3):
            items=self.inspect(n)
            self.assertTrue(any(i.get("text")=="NORTHBANK" for i in items))
        self.assertIn("fastest at the western",next(i["text"] for i in self.inspect() if "This spring" in i.get("text","")))
        self.assertEqual(original,[p.read_contents() for p in self.doc])

    def test_move_group_duplicate_and_delete(self):
        a,b=self.inspect()[:2]
        original=len(self.doc[0].get_drawings())
        self.apply(dict(id=a['id'],rect=[60,80,92,112],group=13),dict(id=b['id'],group=13))
        self.assertEqual(sum(it['group']==13 for it in self.inspect()),2)
        self.assertEqual(len(self.doc[0].get_drawings()),original)
        self.assertEqual([round(x) for x in self.doc[0].get_drawings()[0]["rect"]],[60,80,92,112])
        self.apply(dict(id=a['id'],group=0),dict(id=b['id'],group=0))
        self.assertFalse(any(it["group"] for it in self.inspect()))
        self.apply(dict(id=a['id'],rect=[120,80,152,112],duplicate=True))
        self.assertEqual(len(self.doc[0].get_drawings()),original+1)
        self.assertTrue(all(i["stack"] for i in self.inspect()[:2]))
        self.apply(dict(id=self.inspect()[1]['id'],delete=True))
        self.assertEqual(len(self.doc[0].get_drawings()),original)
        self.saved()

    def test_bitmap_and_stacking(self):
        item=next(i for i in self.inspect() if i["kind"]=="Image")
        self.assertTrue(item["stack"])
        self.apply(dict(id=item["id"],stack="back",rect=[100,200,400,300]))
        self.assertEqual(self.inspect()[0]['kind'],'Image')
        self.assertEqual([round(v) for v in self.doc[0].get_image_info()[0]["bbox"]],[100,200,400,300])
        self.apply(dict(id=self.inspect()[0]['id'],stack='front'))
        self.assertEqual(self.inspect()[-1]['kind'],'Image')
        self.assertTrue(self.inspect()[0]['stack'])
        self.assertIn("The estuary corridor",self.saved().pages[0].extract_text())

    def test_paragraph_and_typography(self):
        item=next(i for i in self.inspect() if "This spring" in i.get("text",""))
        s=dict(size=14,font="Arial",color="#104092",text="Été du port\nÉté du port",spacing=1.5,paragraphGap=6,lineHeight=1.25,bold=True,underline=True,strike=True)
        out=self.apply(dict(id=item["id"],style=s,rect=[46,450,500,518]))
        self.assertEqual(out['minScale'],1)
        reader=self.saved()
        text=unicodedata.normalize("NFKC",reader.pages[0].extract_text())
        self.assertEqual(text.count("Été du port"),2)
        self.assertNotIn("This spring",text)
        trace=next(t for t in self.doc[0].get_texttrace() if t["chars"][0][0]==ord("É"))
        glyphs=trace["chars"]
        self.assertAlmostEqual(glyphs[1][2][0]-glyphs[0][3][2],1.5,delta=.03)
        self.assertAlmostEqual(glyphs[11][2][1]-glyphs[0][2][1],23.5,delta=.03)
        revised=next(i for i in self.inspect() if i.get('text','').startswith('Été'))
        self.assertEqual(revised['text'],s["text"])
        self.assertTrue(revised["bold"])
        self.assertEqual(revised["color"],s["color"])

    def test_replace_paragraph_after_rotation(self):
        self.doc[0].set_rotation(90)
        item=next(i for i in self.inspect() if "This spring" in i.get("text",""))
        style=dict(text="Bridges provide access to the islands. "*4,size=16,align="left",font="Georgia")
        self.apply(dict(id=item["id"],style=style,rect=[46,450,400,520]))
        self.assertEqual(self.doc[0].rotation,90)
        text=self.saved().pages[0].extract_text()
        self.assertNotIn("This spring",text)
        self.assertIn("Bridges",text)
        self.assertGreater(len([b for b in self.doc[0].get_text("words") if b[4]=="Bridges"]),1)

    def test_invalid_changes(self):
        for c in (dict(id=8000),dict(id=0,rect=[0,0,1,math.inf]),dict(id=0,style={"text":"x"})):
            with self.assertRaises(ValueError):
                self.apply(c)
        with self.assertRaises(ValueError):
            self.apply(dict(id=0),dict(id=0))

    def test_rtl_spacing_and_base_font(self):
        title=next(i for i in self.inspect() if i.get("text")=="The estuary corridor")
        style=dict(text="New heading",font="Times",bold=True,size=title["size"])
        self.apply(dict(id=title["id"],style=style))
        revised=next(i for i in self.inspect() if i.get("text")=="New heading")
        self.assertIn(revised["font"],("Times-Bold","NimbusRoman-Bold"))
        self.assertAlmostEqual(revised["size"],title["size"],delta=.02)
        rtl=dict(text="نص عربي\nمحتوى",font="Arial",size=18,align="right",paragraphGap=8,lineHeight=1.15)
        self.apply(dict(id=revised["id"],style=rtl,rect=[40,110,510,190]))
        item=next(i for i in self.inspect() if i.get("rtl"))
        self.assertEqual(item["text"],rtl["text"])
        self.assertAlmostEqual(item["rect"][2],509,delta=1)
        self.assertAlmostEqual(item["rect"][3]-item["rect"][1],46.7,delta=.1)


if __name__=="__main__":
    unittest.main()
