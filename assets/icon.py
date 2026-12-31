from PIL import Image,ImageDraw
im=Image.new("RGBA",(512,512))
p=ImageDraw.Draw(im)
p.rounded_rectangle((0,0,511,511),106,fill="#115dfa")
p.polygon([(62,410),(215,98),(298,98),(160,410)],fill="white")
p.polygon([(298,98),(450,410),(350,410),(254,193)],fill="#85d7ff")
p.polygon([(226,350),(270,255),(387,255),(430,350)],fill="white")
im.resize((256,256),Image.Resampling.LANCZOS).save('assets/icon.ico',sizes=[(i,i) for i in [16,24,32,48,64,128,256]])
