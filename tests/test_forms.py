"""Form designer integration tests. PDF bytes are re-read by independent parsers."""
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

import pymupdf as pdf
from pypdf import PdfReader

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"engine"))
from forms import forms, owner
from security import secure
from tests.test_security import create_key


class FormTest(unittest.TestCase):
    def setUp(self):
        self.doc=pdf.open()
        self.doc.new_page()
        self.doc.new_page()
        self.addCleanup(self.doc.close)

    def call(self,action,**kw):
        return forms(self.doc,dict(action=action,page=0,**kw))

    def insert(self,name,kind,top=40,**kw):
        return self.call("formCreate",name=name,type=kind,rect=[48,top,280,top+42],**kw)["xref"]

    def reader(self):
        return PdfReader(io.BytesIO(self.doc.tobytes(garbage=4,deflate=True)))

    def test_numeric_calculation(self):
        left = self.insert("Quantity", "text", 40)
        right = self.insert("Unit price", "text", 90)
        self.insert("Total", "text", 140, rule="number")
        self.call("formFill", xref=left, value="3")
        self.call("formFill", xref=right, value="2,50")
        result = self.call("formCalculate", target="Total", left="Quantity",
                           right="Unit price", operation="multiply")
        self.assertEqual(result["value"], "7.5")
        self.assertEqual(self.reader().get_fields()["Total"]["/V"], "7.5")
        right = next(f["xref"] for f in self.call("formList")["fields"] if f["name"] == "Unit price")
        self.call("formFill", xref=right, value="0")
        with self.assertRaises(ValueError):
            self.call("formCalculate", target="Total", left="Quantity",
                      right="Unit price", operation="divide")
        self.assertEqual(self.reader().get_fields()["Total"]["/V"], "7.5")

    def test_automatic_calculation_and_cycle(self):
        refs = {name: self.insert(name, "text", 40+i*50)
                for i, name in enumerate(("Quantity", "Price", "Total", "Grand total"))}
        self.call("formFill", xref=refs["Quantity"], value="3")
        self.call("formFill", xref=refs["Price"], value="2")
        self.call("formCalculate", target="Total", left="Quantity", right="Price",
                  operation="multiply", automatic=True)
        self.call("formCalculate", target="Grand total", left="Total", right="Price",
                  operation="add", automatic=True)
        with self.assertRaisesRegex(ValueError, "depend on itself"):
            self.call("formCalculate", target="Quantity", left="Grand total", right="Price",
                      operation="add", automatic=True)
        self.call("formFill", xref=refs["Quantity"], value="5")
        result = self.reader().get_fields()
        self.assertEqual(result["Total"]["/V"], "10")
        self.assertEqual(result["Grand total"]["/V"], "12")

    def test_owner_walks_unnamed_parents_and_rejects_cycles(self):
        named = self.doc.get_new_xref()
        middle = self.doc.get_new_xref()
        widget = self.doc.get_new_xref()
        self.doc.update_object(named, "<< /T (Account) >>")
        self.doc.update_object(middle, f"<< /Parent {named} 0 R >>")
        self.doc.update_object(widget, f"<< /Parent {middle} 0 R >>")
        self.assertEqual(owner(self.doc, widget), named)
        self.doc.xref_set_key(middle, "Parent", f"{widget} 0 R")
        with self.assertRaisesRegex(ValueError, "circular"):
            owner(self.doc, widget)

    def test_grouped_radio(self):
        ref=self.insert("District","radio",options=["East end","Montréal","A+B !"],required=True)
        self.assertEqual(len(self.call("formCheck")["issues"]),1)
        with self.assertRaises(ValueError):
            self.call("formFill",xref=ref,value="Unknown")
        self.call("formFill",xref=ref,value="East end")
        self.assertEqual(self.call("fieldData")["values"],{"District":"East end"})
        self.call("importFields",text=json.dumps({"District":"Montréal"}))
        self.assertEqual(self.call("formCheck")["issues"],[])
        field=self.reader().get_fields()["District"]
        self.assertEqual(field["/V"],"/Montréal")
        self.assertEqual([k.get_object()["/AS"] for k in field["/Kids"]],["/Off","/Montréal","/Off"])
        self.assertTrue(field["/Ff"]&32768)
        with pdf.open(stream=self.doc.tobytes(garbage=4)) as restored:
            choices=forms(restored,{"action":"formList"})["fields"]
            self.assertEqual([c["choice"] for c in choices],["East end","Montréal","A+B !"])
            self.assertFalse(restored[0].get_pixmap().is_unicolor)
            forms(restored,dict(action="formDelete",page=0,xref=choices[0]["xref"]))
            self.assertEqual(forms(restored,{"action":"formList"})["fields"],[])
            self.assertTrue(restored[0].get_pixmap().is_unicolor)

    def test_scanned_boxes_and_unicode_group(self):
        with pdf.open() as original:
            p=original.new_page()
            p.draw_rect((60,65,215,95))
            p.draw_rect((60,110,75,125))
            p.draw_rect((60,180,215,210))
            p.insert_text((70,200),"Already filled")
            pix=p.get_pixmap(matrix=pdf.Matrix(2,2))
        page=self.doc[0]
        page.insert_image(page.rect,pixmap=pix)
        page.set_rotation(90)
        candidates=self.call("formDetect",pages=[0])["candidates"]
        self.assertEqual([s["type"] for s in candidates],["text","checkbox"])
        self.assertAlmostEqual(candidates[0]["rect"][0],60,delta=2)
        self.assertEqual(self.call("formAuto",candidates=candidates)["count"],2)
        ref=self.insert("Language","radio",300,options=["Français","العربية"])
        self.call("formFill",xref=ref,value="العربية")
        self.assertEqual(self.call("fieldData")["values"]["Language"],"العربية")
        self.assertEqual(self.reader().get_fields()["Language"]["/V"],"/العربية")

    def test_detect_edit_order(self):
        page=self.doc[0]
        page.insert_text((20,62),"Account")
        page.draw_rect((100,40,245,68))
        page.draw_rect((20,100,36,116))
        page.insert_text((40,112),"Confirm")
        page.draw_line((20,156),(220,156))
        page.draw_rect((20,200,130,240))
        page.insert_text((25,220),"Already filled")
        page.add_text_annot((40,320),"Other annotation")
        candidates=self.call("formDetect",pages=[0])["candidates"]
        self.assertEqual([s["type"] for s in candidates],["text","checkbox","text"])
        self.assertEqual(candidates[0]["name"],"Account")
        self.assertEqual(self.call("formAuto",candidates=candidates)["count"],3)
        self.assertFalse(self.call("formDetect")["candidates"])
        refs=[i["xref"] for i in self.call("formList")["fields"]]
        self.call("formEdit",xref=refs[0],name="Age",label="Enter age",required=True,
                  rect=[130,40,260,68],rule="integer",minimum=18,maximum=110)
        self.assertEqual(len(self.call("formCheck")["issues"]),1)
        for bad in ["","17","40.1","111","not numeric"]:
            with self.assertRaises(ValueError):
                self.call("formFill",xref=refs[0],value=bad)
        self.call("formFill",xref=refs[0],value="30")
        self.assertFalse(self.call("formCheck")["issues"])
        with self.assertRaises(ValueError):
            self.call("formOrder",order=refs[:2])
        self.call("formOrder",order=refs[::-1])
        out=self.reader()
        self.assertEqual(out.pages[0]["/Tabs"],"/A")
        annotations=[a.get_object() for a in out.pages[0]["/Annots"]]
        self.assertEqual(annotations[0]["/Subtype"],"/Text")
        self.assertEqual([a["/Parent"]["/T"] for a in annotations if a["/Subtype"]=="/Widget"],
                         [candidates[2]["name"],"Confirm","Age"])
        self.assertEqual(out.get_fields()["Age"]["/V"],"30")
        self.assertEqual(out.get_fields()["Age"]["/TU"],"Enter age")
        with pdf.open(stream=self.doc.tobytes(garbage=4)) as restored:
            age=forms(restored,dict(action="formList"))["fields"][-1]
            self.assertEqual(age["rule"],"integer")
            self.assertEqual(age["rect"],[130,40,260,68])
            self.assertEqual(age["maximum"],110)
            self.assertTrue(age["required"])

    def test_validation_choices_and_readonly(self):
        entries=[
            ("date",{}, "2028-02-29","2027-02-29"),
            ("multiline",dict(rule="email"),"user@example.test","invalid"),
            ("text",dict(rule="number",minimum=-1,maximum=1),"0,3","2"),
            ("text",dict(rule="letters"),"Éléonore","user1"),
            ("text",dict(rule="digits",maxLength=6),"012344","1234567"),
            ("text",dict(rule="phone"),"+33 122 345 678","ab"),
            ("text",dict(rule="postal"),"AB 12","!?"),
            ("dropdown",dict(options=["UK","US"]),"UK","FR"),
            ("list",dict(options=["UK","US"]),"US","FR"),
        ]
        for n,(kind,opts,good,bad) in enumerate(entries):
            with self.subTest(kind=kind,opts=opts):
                ref=self.insert("v"+str(n),kind,45+n*60,**opts)
                with self.assertRaises(ValueError):
                    self.call("formFill",xref=ref,value=bad)
                self.call("formFill",xref=ref,value=good)
        self.assertFalse(self.call("formCheck")["issues"])
        ref=self.insert("locked","text",650,readOnly=True)
        with self.assertRaises(ValueError):
            self.call("formFill",xref=ref,value="Test")
        with self.assertRaises(ValueError):
            self.call("importFields",text='{"locked":"Test"}')
        with self.assertRaises(ValueError):
            self.insert("locked","text",700)

    def test_page_button(self):
        ref=self.insert("Next","button",caption="Next page",destination=2)
        self.assertEqual(self.call("formList")["fields"][0]["destination"],2)
        out=self.reader()
        button=out.pages[0]["/Annots"][0].get_object()
        self.assertEqual(button["/A"]["/S"],"/GoTo")
        self.assertEqual(button["/A"]["/D"][0],out.pages[1].indirect_reference)
        self.assertEqual(button["/MK"]["/CA"],"Next page")
        self.assertEqual(self.call("fieldData")["values"],{})
        ref=self.call("formList")["fields"][0]["xref"]
        self.call("formEdit",xref=ref,destination=1,caption="Go",rect=[100,100,250,160])
        self.assertEqual(self.call("formList")["fields"][0]["destination"],1)
        self.assertEqual(self.reader().pages[0]["/Annots"][0].get_object()["/MK"]["/CA"],"Go")

    def test_existent_signature_field(self):
        self.insert("Approval","signature",required=True)
        self.assertEqual(len(self.call("formCheck")["issues"]),1)
        with tempfile.TemporaryDirectory() as work:
            source,signed,key=[Path(work)/name for name in ("source.pdf","signed.pdf","sample.p12")]
            create_key(key)
            self.doc.save(source,garbage=4)
            secure(source,signed,dict(action="sign",field="Approval",certificate=str(key),certificatePassword="test123"))
            fields=PdfReader(signed).get_fields()
            self.assertEqual(list(fields),["Approval"])
            self.assertIn("/ByteRange",fields["Approval"]["/V"])
            with pdf.open(signed) as restored:
                self.assertEqual(forms(restored,dict(action="formCheck"))["issues"],[])
                ref=forms(restored,dict(action="formList"))["fields"][0]["xref"]
                with self.assertRaises(ValueError):
                    forms(restored,dict(action="formDelete",page=0,xref=ref))
