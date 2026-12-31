"""Visual and text differences. Detection uses normalized page coordinates."""
import difflib
import itertools
import unicodedata
import pymupdf as pdf

COLORS = {"insert": (.03, .52, .31), "delete": (.80, .16, .21), "replace": (.93, .48, .06)}


def content(page):
    def normalize(box):
        r = (pdf.Rect(box) * page.rotation_matrix) & page.rect
        return [r.x0 / page.rect.width, r.y0 / page.rect.height, r.x1 / page.rect.width, r.y1 / page.rect.height]
    words = page.get_text("words", sort=True)
    lines = []
    for _, group in itertools.groupby(words, key=lambda w: (w[5], w[6])):
        box = pdf.Rect()
        row = []
        for word in group:
            box |= pdf.Rect(word[:4])
            row.append(word[4])
        value = unicodedata.normalize("NFKC", " ".join(row))
        lines.append((value, normalize(box), value))
    images = [("Image", normalize(x["bbox"]), x["digest"]) for x in page.get_image_info(hashes=True)]
    return lines, images


def changes(a, b):
    changes = []
    for before, after in zip(content(a), content(b)):
        matcher = difflib.SequenceMatcher(None, [item[2] for item in before], [item[2] for item in after])
        for kind, i, j, k, l in matcher.get_opcodes():
            left, right = before[i:j], after[k:l]
            if kind == "equal":
                continue
            changes.append(dict(type=kind, old="\n".join(item[0] for item in left),
                                new="\n".join(item[0] for item in right),
                                left=[item[1] for item in left], right=[item[1] for item in right]))
    return changes


def fingerprint(page):
    scale = min(1.0, 1440 / max(page.rect.width, page.rect.height))
    return (page.rect.width, page.rect.height, page.get_pixmap(matrix=pdf.Matrix(scale, scale)).digest)


def compare(doc, other, progress):
    total = len(doc) + len(other)
    count = 0
    def keys(d):
        nonlocal count
        keys = []
        for p in d:
            count += 1
            keys.append(fingerprint(p))
            progress(count, total, "Matching pages")
        return keys
    # Match unmodified pages across insertions and deletions before comparing
    # unmatched groups in reading order.
    entries = []
    for op, i, j, k, l in difflib.SequenceMatcher(None, keys(doc), keys(other), autojunk=False).get_opcodes():
        if op != "equal":
            entries.extend(itertools.zip_longest(range(i,j), range(k,l)))
    diffs = []
    for num, (left, right) in enumerate(entries):
        progress(num + 1, len(entries), "Comparing changes")
        if left is None:
            rows = [dict(type="insert", old="", new="Page added", left=[], right=[])]
        elif right is None:
            rows = [dict(type="delete", old="Page removed", new="", left=[], right=[])]
        else:
            rows = changes(doc[left], other[right])
            if not rows:
                rows = [dict(type="replace", old="Appearance", new="Layout or appearance changed", left=[], right=[])]
        diffs.append(dict(page=left if left is not None else right, before=left, after=right, changes=rows))
    return dict(diffs=diffs)


def report(doc, other, diffs, dest, progress):
    output = pdf.open()
    navy = (.07, .16, .30)
    for num, entry in enumerate(diffs):
        progress(num + 1, len(diffs), "Writing report")
        p = output.new_page(width=842, height=650)
        p.insert_text((26, 36), "Document comparison", fontsize=20, fontname="hebo", color=navy)
        p.insert_text((695, 36), f"Pair {num+1} of {len(diffs)}", fontsize=12, color=navy)
        for side, file, index, x, label in [
            ("left", doc, entry["before"], 26, "Original"),
            ("right", other, entry["after"], 431, "Revision")
        ]:
            title = label + ("   |   Page " + str(index + 1) if index is not None else "   |   No page")
            p.insert_text((x, 65), title, fontsize=11, fontname="hebo", color=navy)
            if index is None:
                continue
            src = file[index]
            r = src.rect
            scale = min(385/r.width, 500/r.height)
            box = pdf.Rect(x, 79, x + r.width * scale, 79 + r.height * scale)
            pix = src.get_pixmap(matrix=pdf.Matrix(2*scale, 2*scale))
            p.insert_image(box, pixmap=pix)
            p.draw_rect(box, color=(.78,.82,.86), width=.6)
            for change in entry["changes"]:
                for x0,y0,x1,y1 in change[side]:
                    mark = pdf.Rect(x+x0*box.width, 79+y0*box.height, x+x1*box.width, 79+y1*box.height)
                    if not mark.is_empty:
                        c = COLORS[change["type"]]
                        p.draw_rect(mark, color=c, fill=c, width=.6, fill_opacity=.19)
        for k, (kind, label) in enumerate([("insert", "Added"), ("delete", "Deleted"), ("replace", "Modified")]):
            n = sum(row["type"] == kind for row in entry["changes"])
            p.insert_text((26+k*152, 616), f"{label}   {n}", fontsize=12, color=COLORS[kind], fontname="hebo")
    if not len(output):
        output.new_page().insert_text((32, 54), "No visual differences detected.", fontsize=16)
    output.save(dest, deflate=True, garbage=4)

