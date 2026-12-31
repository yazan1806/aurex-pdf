"""Generate all original regression fixtures offline. Run from the repository root."""
from pathlib import Path
import math
from PIL import Image, ImageDraw, ImageFont
import pymupdf as pdf

ROOT = Path(__file__).resolve().parents[1] / "qa" / "samples"
ROOT.mkdir(parents=True, exist_ok=True)
NAVY = (0.055, 0.145, 0.255)
TEAL = (0.0, 0.39, 0.42)
SLATE = (0.25, 0.31, 0.39)
PALE = (0.89, 0.92, 0.94)


def landscape():
    """Original vector-style illustration of the estuary and footbridge."""
    im = Image.new("RGB", (1920, 680), "#f6ddd1")
    d = ImageDraw.Draw(im)
    d.ellipse((1370, 60, 1610, 300), fill="#ff9568")
    d.polygon([(0, 175), (100, 220), (330, 147), (520, 200), (990, 335), (1280, 260),
               (1480, 310), (1810, 140), (1920, 155), (1920, 400), (0, 400)], fill="#99c7be")
    d.polygon([(0, 193), (480, 314), (600, 302), (1020, 380), (1570, 315), (1920, 190),
               (1920, 400), (0, 400)], fill="#428f91")
    d.rectangle((0, 388, 1920, 680), fill="#95d5cf")
    for x in range(610, 1890, 74):
        y = 425 + int(43 * math.sin(x * 0.03))
        d.line((x, y + 34, x + 120, y + 34), "#e8eadc", 6)
    for x in [490, 1140]:
        d.rectangle((x, 76, x + 26, 445), "#185068")
        d.rectangle((x, 76, x + 9, 445), "#f4b588")
        for a in range(50, 315, 33):
            d.line((x + 13, 55 + int(a * .55), x + 13 + a, 337), "#185068", 4)
            d.line((x + 13, 55 + int(a * .55), x + 13 - a, 337), "#185068", 4)
    d.rectangle((0, 332, 1920, 347), "#185068")
    d.polygon([(0, 277), (690, 411), (304, 473), (845, 583), (1000, 680), (0, 680)], fill="#116876")
    d.polygon([(1920, 280), (1430, 404), (1800, 449), (1650, 530), (1920, 573)], fill="#125368")
    for x in range(-20, 630, 29):
        y = 389 + x // 3
        h = int(200 * (1 - x / 800) * (1 + math.sin(x * .33) * .28))
        d.polygon([(x - 40, y), (x, y - h), (x + 40, y)], fill="#0c3f56")
    d.polygon([(0, 430), (1060, 680), (0, 680)], fill="#0c3f56")
    im.save(ROOT / "estuary.png")


def write(p, x, y, text, size=11, color=NAVY, face="helv"):
    p.insert_text((x, y), text, fontsize=size, color=color, fontname=face)


def para(p, x, y, w, text):
    assert p.insert_textbox((x, y, x + w, y + 126), text, fontsize=11, fontname="helv",
                            color=SLATE, lineheight=1.48) >= 0


def sheet(doc):
    p = doc.new_page(width=595, height=842)
    p.draw_rect((46, 39, 62, 55), color=None, fill=TEAL)
    p.draw_line((46, 52), (62, 42), color=(1, 1, 1), width=3)
    write(p, 70, 51, "NORTHBANK", 11, NAVY, "hebo")
    write(p, 438, 51, "RESEARCH    /    2026", 10, SLATE)
    p.draw_line((46, 72), (549, 72), color=PALE)
    p.draw_line((46, 778), (549, 778), color=PALE)
    write(p, 46, 801, "Northbank Studio    /    Coastal research series", 9, SLATE)
    write(p, 537, 801, f"{len(doc):02}", 10, TEAL, "hebo")
    return p


def table(p, top):
    rows = [("District", "Trips", "Growth", "New stops"), ("West Pier", "14250", "18%", "5"),
            ("Garden Quay", "11800", "12%", "4"), ("Beacon Hill", "9350", "9%", "3"),
            ("Salt Marsh", "6400", "21%", "2")]
    for i, row in enumerate(rows):
        y = top + i * 33
        p.draw_rect((46, y, 549, y + 33), color=PALE, fill=NAVY if not i else None)
        for x, val in zip([46, 211, 320, 427], row):
            if x != 46:
                p.draw_line((x, y), (x, y + 33), color=PALE)
            write(p, x + 12, y + 21, val, 11, (1, 1, 1) if not i else NAVY, "hebo" if not i else "helv")


def brief():
    landscape()
    d = pdf.open()
    p = sheet(d)
    write(p, 46, 107, "FIELD REPORT     /     04", 10, TEAL, "hebo")
    write(p, 45, 154, "The estuary corridor", 40, NAVY, "tibo")
    write(p, 46, 184, "A new crossing connects four waterfront communities.", 16, SLATE)
    p.insert_image((46, 211, 549, 389.15), filename=str(ROOT / "estuary.png"))
    write(p, 46, 430, "Six months on the water", 21, NAVY, "tibo")
    para(p, 46, 447, 503, "This spring we counted the people walking and cycling across the new footbridge. "
         "Morning trips rose fastest at the western landing, while the marsh path attracted more visitors on weekends.")
    for x, n, label in [(46, "41,800", "Recorded trips"), (222, "14", "New transit stops"), (398, "2.6 km", "Connected paths")]:
        p.draw_line((x, 523), (x + 151, 523), color=TEAL, width=1.7)
        write(p, x, 561, n, 25, TEAL, "hebo")
        write(p, x, 582, label, 11, SLATE)
    write(p, 46, 639, "Looking ahead", 21, NAVY, "tibo")
    para(p, 46, 657, 503, "The next phase will add seating, drinking fountains and shelter at each landing. "
         "Local residents will help choose locations during a series of guided walks in September.")
    write(p, 46, 744, "See the district breakdown on page 2", 11, TEAL, "hebo")
    p = sheet(d)
    write(p, 46, 132, "District counts", 34, NAVY, "tibo")
    table(p, 173)
    for x, title, words in [(46, "Weekday patterns", "From 7 to 9 in the morning, cyclists made most crossings. On Fridays we saw more people walking in groups near the school and the covered market."),
                            (310, "Weekend patterns", "Short recreational walks accounted for most trips after midday. The new bird hide near the southern path was a popular destination on sunny afternoons.")]:
        write(p, x, 390, title, 19, NAVY, "tibo")
        para(p, x, 412, 235, words)
    write(p, 46, 578, "Notes de terrain", 21, NAVY, "tibo")
    para(p, 46, 602, 500, "Après la pluie, les familles ont préféré la promenade du marché. Les étudiants ont emprunté le nouveau pont pour rejoindre la bibliothèque.")
    p = sheet(d)
    write(p, 46, 135, "Community survey", 32, NAVY, "tibo")
    p.insert_htmlbox((46, 165, 549, 235), '<div dir="rtl" style="font-size:20pt">جسر جديد يربط الأحياء على ضفتي النهر</div>')
    for i, label in enumerate(["Full name", "District", "Send me an invitation"]):
        y = 279 + i * 80
        write(p, 46, y, label, 12, NAVY, "hebo")
        w = pdf.Widget()
        w.field_type = [pdf.PDF_WIDGET_TYPE_TEXT, pdf.PDF_WIDGET_TYPE_COMBOBOX, pdf.PDF_WIDGET_TYPE_CHECKBOX][i]
        w.field_name = ["Name", "District", "Invite"][i]
        w.rect = pdf.Rect(46, y + 10, 410 if i < 2 else 68, y + (40 if i < 2 else 32))
        w.border_color, w.border_width = TEAL, 1
        if i == 1:
            w.choice_values = ["West Pier", "Garden Quay", "Beacon Hill", "Salt Marsh"]
        p.add_widget(w)
    d[0].insert_link({"kind":pdf.LINK_GOTO,"from":pdf.Rect(46,725,255,750),"page":1,"to":pdf.Point(0,0)})
    d.set_toc([[1, title, i + 1] for i, title in enumerate(["The estuary corridor", "District counts", "Community survey"])])
    d.set_metadata({"title": "The estuary corridor", "author":"Northbank Studio"})
    d.save(ROOT / "brief.pdf", deflate=True)
    d.select([1])
    d.save(ROOT / "table.pdf", garbage=4, deflate=True)


def other():
    d = pdf.open()
    for i in range(600):
        p = d.new_page()
        write(p, 48, 98, f"Estuary monitoring log   /   {i + 1}", 21, NAVY, "tibo")
        write(p, 48, 152, f"Station {i % 16 + 1}     Water level: {120 + i % 82} cm", 13)
    d.save(ROOT / "large.pdf", deflate=True)
    d = pdf.open()
    p = d.new_page()
    write(p, 42, 94, "CONFIDENTIAL-37714", 17)
    write(p, 42, 134, "Visible text", 17)
    p.insert_image((40, 200, 544, 374), filename=str(ROOT / "estuary.png"))
    d.save(ROOT / "redact.pdf")
    d.save(ROOT / "protected.pdf", encryption=pdf.PDF_ENCRYPT_AES_256, owner_pw="owner123", user_pw="read123",
           permissions=pdf.PDF_PERM_PRINT)
    (ROOT / "corrupt.pdf").write_bytes(b"%PDF-1.6\n corrupt document\n%%EOF")
    im = Image.new("RGB", (1654, 2339), "white")
    pen = ImageDraw.Draw(im)
    for i, line in enumerate(["Northbank Studio", "Waterfront survey report", "The new bridge opened in April.",
                              "We recorded 41800 trips across the river.", "The community meeting starts at noon.",
                              "Merci pour votre visite."]):
        pen.text((140, 180 + i * 142), line, "#101820", font=ImageFont.truetype("arial.ttf", 78 if not i else 54))
    im.save(ROOT / "scan.pdf", resolution=200)


if __name__ == "__main__":
    brief()
    other()

