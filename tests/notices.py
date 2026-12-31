"""Collect real release notices from the local Python and npm environments.

Run from the root with .venv/Scripts/python tests/notices.py after installing
dependencies and staging the Tesseract data. No network access is required.
"""
from importlib.metadata import distributions
from pathlib import Path
import hashlib
import json
import re
import shutil
import sys
import platform

import pikepdf
import pymupdf
import tesserocr

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "notices"
UPSTREAM = ROOT / "tests" / "upstream"
NPM = ROOT / "node_modules"
SITE = ROOT / ".venv" / "Lib" / "site-packages"


def copy(source, relative):
    dest = OUT / relative
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, dest)


def write(relative, content):
    dest = OUT / relative
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(content, encoding="utf-8", newline="\n")


def validate():
    if Path(sys.prefix).resolve() != SITE.parents[1].resolve():
        raise SystemExit("Run this script under the project's .venv.")
    if pymupdf.VersionFitz != "1.28.7" or pikepdf.__libqpdf_version__ != "12.4.2":
        raise SystemExit("Refresh tests/upstream notices to match MuPDF and qpdf.")
    for name, info in json.loads((UPSTREAM / "sources.json").read_text()).items():
        data = (UPSTREAM / name).read_bytes()
        if info["sha256"] != hashlib.sha256(data).hexdigest():
            raise SystemExit(f"Upstream license file changed: {name}")


def js_notices():
    rows = []
    for name in ("electron", "react", "react-dom", "scheduler", "lucide-react", "pdfjs-dist","@fontsource/opendyslexic"):
        source = NPM / name
        meta = json.loads((source / "package.json").read_text(encoding="utf-8"))
        rows.append((name, meta["version"], meta["license"], "javascript/" + name))
        if name == "electron":
            source /= "dist"
            files = [source / "LICENSE", source / "LICENSES.chromium.html"]
        elif name == "pdfjs-dist":
            files = [f for f in source.rglob("LICENSE*") if f.is_file()]
        else:
            files = [source / "LICENSE"]
        for file in files:
            copy(file, Path("javascript") / name / file.relative_to(source))
    return rows


def mit_supplement(name, folder):
    # The upstream openpyxl and et_xmlfile wheels declare MIT but omit the
    # full text. Preserve their copyright lines and append standard MIT terms.
    src = "openpyxl/_constants.py" if name == "openpyxl" else "et_xmlfile/xmlfile.py"
    header = next(line.lstrip("# ") for line in (SITE/src).read_text(encoding="utf-8").splitlines()
                  if "Copyright" in line)
    license_text = (NPM / "react" / "LICENSE").read_text(encoding="utf-8")
    terms = license_text[license_text.index("Permission is hereby"):].strip()
    write(folder/"LICENSE-MIT.txt", header + "\n\n" + terms + "\n")
    if name == "et_xmlfile":
        element = (SITE/"et_xmlfile"/"incremental_tree.py").read_text(encoding="utf-8")
        write(folder/"ElementTree.txt", element.split("import contextlib")[0])


def python_notices():
    copy(Path(sys.base_prefix)/"LICENSE.txt", "python/CPython/LICENSE.txt")
    rows = [("CPython", platform.python_version(), "PSF and bundled notices", "python/CPython")]
    for d in sorted(distributions(path=[str(SITE)]), key=lambda x:x.name.lower()):
        if d.name.lower() in {"pip", "pymupdf_layout", "pymupdf4llm"}:
            # Package manager, two empty compatibility wheels and excluded runtime.
            continue
        folder = Path("python") / d.name
        files = []
        for f in d.files or []:
            if not (re.search(r"licen[cs]e|copying|notice|copyright", f.name, re.I) or "licenses" in f.parts):
                continue
            if f.suffix.lower() in {".py", ".pyc", ".pyd", ".exe"} or ".." in f.parts:
                continue
            src = Path(d.locate_file(f)).resolve()
            if src.is_file() and src.is_relative_to(SITE):
                files.append(f)
                copy(src, folder / f)
        if d.name in {"openpyxl", "et_xmlfile"}:
            mit_supplement(d.name, folder)
        elif d.name=="tokenizers":
            copy(UPSTREAM/"tokenizers"/"LICENSE",folder/"LICENSE")
        elif not files:
            raise SystemExit(f"Missing wheel license for {d.name}. Review this package.")
        md = d.metadata
        tag = md.get("License-Expression") or md.get("License") or ""
        if len(tag)>80 or "\n" in tag or not tag or tag=="UNKNOWN":
            tags = [s.rsplit(" :: ",1)[-1] for s in md.get_all("Classifier", []) if s.startswith("License ::")]
            tag = ", ".join(tags) or "See package notice"
        rows.append((d.name,d.version,tag,folder.as_posix()))
    return rows


def main():
    validate()
    copy(ROOT/"LICENSE","Aurex-AGPL-3.0.txt")
    copy(ROOT/"docs"/"LICENSES.md","README.md")
    shutil.copytree(UPSTREAM, OUT/"native", dirs_exist_ok=True)
    copy(ROOT/"vendor"/"ocr"/"LICENSE","ocr/tessdata/LICENSE")
    shutil.copytree(ROOT/"vendor"/"ocr"/"licenses",OUT/"ocr"/"runtime",dirs_exist_ok=True)
    write("ocr/versions.txt",tesserocr.tesseract_version()+"\n")
    rows = js_notices() + python_notices()
    rows += [
        ("MuPDF",pymupdf.VersionFitz,"AGPL-3.0","native/MuPDF"),
        ("qpdf",pikepdf.__libqpdf_version__,"Apache-2.0","native/qpdf"),
        ("Tesseract",tesserocr.tesseract_version().split()[1],"Apache-2.0","ocr/runtime"),
    ]
    table = ["# Aurex PDF build inventory", "",
             "This is a superset of the bundled packages. Some packages are build or test dependencies.",
             "See README.md and individual license files for terms. Each folder is relative to this file.", "",
             "| Component | Version | Declared terms | Notices |","|---|---|---|---|"]
    table.extend("| " + " | ".join(x.replace("|"," / ") for x in row) + " |" for row in rows)
    write("INVENTORY.md", "\n".join(table)+"\n")
    files = sorted(f for f in OUT.rglob("*") if f.is_file())
    print(f"Collected {len(rows)} inventory rows. {len(files)} notice files, {sum(f.stat().st_size for f in files):,} bytes.")


if __name__ == "__main__":
    main()

