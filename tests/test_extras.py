import sys
import unittest
from pathlib import Path
import tempfile
import pymupdf as pdf
from pypdf import PdfReader
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine'))
from main import process
from editing import edit
import io
class Extras(unittest.TestCase):
    def setUp(self):
        self.src='qa/samples/brief.pdf'
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.dest=str(Path(self.temp.name)/'out.pdf')
        self.p=pdf.open(self.src)
        self.addCleanup(self.p.close)
    def test_move_image(self):
        image=edit(self.p,dict(action='inspect',page=0))['images'][0]
        edit(self.p,dict(action='transformImage',page=0,xref=image['xref'],rect=[300,100,550,170],angle=90,opacity=.7,flipX=True,imageCrop=[0,0,500,500]))
        with pdf.open(stream=self.p.tobytes(garbage=4)) as result:
            images=result[0].get_image_info()
            self.assertTrue(any(i['width']==500 and i['bbox'][1]<110 for i in images))
        path=str(Path(self.temp.name)/'out.png')
        process(self.src,path,dict(action='exportImage',xref=image['xref'],page=0))
        self.assertTrue(Path(path).read_bytes().startswith(b'\x89PNG'))
    def test_callout(self):
        edit(self.p,dict(action='callout',rect=[100,100,300,150],callout=[[70,160],[100,150]],text='Check'))
        self.assertIn('/FreeText',[x.get_object()['/Subtype'] for x in PdfReader(io.BytesIO(self.p.tobytes())).pages[0]['/Annots']])
    def test_extra_actions(self):
        self.assertFalse(process(self.src,'',dict(action='information'))['signed'])
        process(self.src,self.dest,dict(action='metadata',metadata={'author':'Test Author'}))
        self.assertEqual(PdfReader(self.dest).metadata.author,'Test Author')
        process(self.src,self.dest,dict(action='link',text='https://example.com',page=0,rect=[150,150,230,200]))
        self.assertIn('https://example.com',[x.get_object().get('/A',{}).get('/URI') for x in PdfReader(self.dest).pages[0]['/Annots']])
        process(self.src,self.dest,dict(action='qr',page=0,text='local text',rect=[300,220,360,280]))
        self.assertGreater(len(PdfReader(self.dest).pages[0].images),1)
        process('',self.dest,dict(action='create'))
        self.assertEqual(process(self.dest,'',dict(action='blanks'))['pages'],[0])
    def test_all_presets(self):
        for preset in ['quality','balanced','small']:
            process(self.src,self.dest,dict(action='compress',preset=preset))
            self.assertEqual(len(PdfReader(self.dest).pages),3)
    def test_elements(self):
        for a in ('header','footer','bates','numbers','watermark','background'):
            process(self.src,self.dest,dict(action=a,text='Sample',color='#446677'))
            doc=PdfReader(self.dest)
            if a!='background':self.assertIn('Sample',doc.pages[0].extract_text())
