"""Optional headless LibreOffice adapter. No COM automation or user profile reuse."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from zipfile import ZipFile, BadZipFile

import pymupdf as pdf

BINARY = {"doc":"docx", "xls":"xlsx", "ppt":"pptx"}
FILTER = {"doc":"MS Word 97", "xls":"MS Excel 97", "ppt":"MS PowerPoint 97"}
OFFICE_TYPES = frozenset("doc docx xls xlsx ppt pptx odt ods odp".split())
OLE = bytes.fromhex("d0cf11e0a1b11ae1")
PROFILE = """<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry">
<item oor:path="/org.openoffice.Office.Common/Security/Scripting">
 <prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop>
 <prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop>
</item>
<item oor:path="/org.openoffice.Office.Writer/Content/Update">
 <prop oor:name="Link" oor:op="fuse"><value>2</value></prop>
</item>
<item oor:path="/org.openoffice.Office.Calc/Content/Update">
 <prop oor:name="Link" oor:op="fuse"><value>2</value></prop>
</item>
<item oor:path="/org.openoffice.Office.Common/Misc">
 <prop oor:name="UseSystemFileDialog" oor:op="fuse"><value>false</value></prop>
</item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting">
 <prop oor:name="BlockUntrustedRefererLinks" oor:op="fuse"><value>true</value></prop>
</item>
<item oor:path="/org.openoffice.Office.Jobs/Jobs/org.openoffice.Office.Jobs:Job['UpdateCheck']/Arguments">
 <prop oor:name="AutoCheckEnabled" oor:op="fuse"><value>false</value></prop>
</item>
</oor:items>
"""


def executable():
    root = Path(sys.executable).parent.parent if getattr(sys,"frozen",False) else Path(__file__).resolve().parents[1] / "vendor"
    roots = [root / "office"]
    if os.environ.get("AUREX_OFFICE"):
        roots.insert(0,Path(os.environ["AUREX_OFFICE"]))
    for base in ["ProgramFiles","ProgramFiles(x86)"]:
        if os.environ.get(base):
            roots.append(Path(os.environ[base]) / "LibreOffice")
    for folder in roots:
        app = folder / "program" / "soffice.com"
        if app.is_absolute() and app.is_file():
            return app
    return None


def available():
    return executable() is not None


def check_container(source):
    """Reject active or externally linked resources before headless Office import."""
    from lxml import etree
    try:
        with ZipFile(source) as archive:
            for entry in archive.infolist():
                name = entry.filename.lower()
                if name.endswith("vbaproject.bin") or name.startswith(("basic/", "scripts/")):
                    raise ValueError("This Office file contains macros or scripts. Use a copy without active content.")
                if name.endswith(".rels") or name in {"content.xml", "styles.xml"}:
                    if entry.file_size > 64 * 1024 * 1024:
                        raise ValueError("An Office relationship or XML part is too large to inspect safely.")
                    root = etree.fromstring(archive.read(entry), etree.XMLParser(
                        resolve_entities=False, no_network=True, load_dtd=False))
                    if root.getroottree().docinfo.doctype:
                        raise ValueError("Office files with external XML declarations are unsupported.")
                    for node in root.iter():
                        if not isinstance(node.tag, str):
                            continue
                        local = etree.QName(node).localname.lower()
                        if node.get("TargetMode", "").lower() == "external" and not node.get("Type", "").endswith("/hyperlink"):
                            raise ValueError("The Office file uses external resources. Embed or remove the links before conversion.")
                        href = node.get("{http://www.w3.org/1999/xlink}href", "")
                        if href and local != "a" and (
                            href.startswith(("/", "\\")) or ":" in href or ".." in href.replace("\\", "/").split("/")
                        ):
                            raise ValueError("The Office file uses external resources. Embed or remove the links before conversion.")
    except (BadZipFile, etree.XMLSyntaxError) as exc:
        raise ValueError("The Office container is malformed.") from exc


def run(source, dest, fmt):
    """Run LibreOffice with an isolated profile, fixed file names and no first-run UI."""
    app = executable()
    if not app:
        raise ValueError("The offline Office conversion add-on is unavailable. Install LibreOffice or stage resources/office.")
    ext = source.suffix.lower().lstrip(".")
    if ext not in OFFICE_TYPES or fmt not in {*BINARY, "pdf"}:
        raise ValueError("Unsupported Office transition.")
    if ext in BINARY:
        with source.open("rb") as file:
            if file.read(8) != OLE:
                raise ValueError("Expected a Word, Excel or PowerPoint 97–2003 binary document.")
    else:
        check_container(source)
    with tempfile.TemporaryDirectory(prefix="AurexOffice-",ignore_cleanup_errors=True) as scratch:
        work = Path(scratch)
        profile = work/"profile"
        (profile/"user").mkdir(parents=True)
        (profile/"user"/"registrymodifications.xcu").write_text(PROFILE,encoding="utf-8")
        src = work / ("document."+ext)
        out = work / ("document."+fmt)
        shutil.copyfile(source,src)
        target = fmt if fmt=="pdf" else fmt+":"+FILTER[fmt]
        command = [str(app), "-env:UserInstallation="+profile.as_uri(), "--headless", "--norestore",
                   "--invisible","--nodefault","--nologo","--nofirststartwizard",
                   "--convert-to",target, "--outdir",str(work),str(src)]
        try:
            completed = subprocess.run(command,cwd=work,timeout=300,
                stdin=subprocess.DEVNULL,capture_output=True,
                creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
        except subprocess.TimeoutExpired as e:
            raise TimeoutError("LibreOffice did not finish in time.") from e
        if completed.returncode or not out.is_file() or out.stat().st_size==0:
            raise ValueError("LibreOffice could not convert this document. Check its format and password.")
        if fmt=="pdf":
            with pdf.open(out) as rendered:
                if not rendered.is_pdf or not len(rendered) or rendered.is_repaired:
                    raise ValueError("The converted PDF is malformed or empty.")
                count = len(rendered)
        else:
            with out.open("rb") as file:
                if file.read(8) != OLE:
                    raise ValueError("LibreOffice did not produce the requested binary document.")
            count = 0
        shutil.copyfile(out,dest)
        return count
