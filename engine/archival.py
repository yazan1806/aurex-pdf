"""Image-only and native PDF/A-2b export with local veraPDF validation."""
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import uuid
import zlib

import pymupdf as pdf
from PIL import ImageCms

META = """<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">
   <pdfaid:part>2</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>""".encode()


def validator_paths():
    vendor = Path(sys.executable).parent.parent if getattr(sys, 'frozen', False) else Path(__file__).resolve().parents[1] / "vendor"
    jar = vendor / "validator" / "verapdf.jar"
    # No PATH lookup. The file being inspected must not control the executable.
    javas = [jar.parent / "runtime" / "bin" / "java.exe"]
    if os.environ.get("JAVA_HOME"):
        javas.append(Path(os.environ["JAVA_HOME"]) / "bin" / "java.exe")
    if os.environ.get("ProgramFiles"):
        base = Path(os.environ["ProgramFiles"])
        for name in ("Eclipse Adoptium", "Java", "Microsoft"):
            javas += list((base/name).glob("jdk-*/bin/java.exe"))
    java = next((p for p in javas if p.is_absolute() and p.is_file()), None)
    return java, jar


def validator_available():
    java, jar = validator_paths()
    return bool(java and jar.is_file())


def validate(path):
    java, jar = validator_paths()
    if not java or not jar.is_file():
        raise ValueError("Install the optional local veraPDF add-on and Java 17 or later.")
    with tempfile.TemporaryDirectory(prefix="AurexCheck-") as work:
        result = subprocess.run(
            [str(java), "-Djava.awt.headless=true", "-Duser.home="+work,
             "--add-exports=java.base/sun.security.pkcs=ALL-UNNAMED", "-cp", str(jar),
             "org.verapdf.apps.GreenfieldCliWrapper", "-f", "2b", "--format", "text",
             str(Path(path).resolve())],
            cwd=work, capture_output=True, timeout=600, stdin=subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        report = result.stdout.decode("utf-8", "replace").strip()
        if result.returncode or not report.startswith("PASS ") or not report.endswith(" 2b"):
            raise ValueError("veraPDF could not confirm PDF/A-2b compliance. No output saved.")
        return report


def preserve(source, pages, count, path):
    """Rebuild page contents without catalog actions. Always validate before publishing."""
    if not validator_available():
        raise ValueError("Install veraPDF and Java to preserve native content in PDF/A.")
    source.bake(annots=True, widgets=True)
    if source.get_ocgs():
        raise ValueError("Layered PDFs need image-only archiving to preserve the visible layers.")
    with pdf.open() as out:
        for src in pages:
            w, h = src.rect.width, src.rect.height
            if not (1 <= w <= 14400 and 1 <= h <= 14400):
                raise ValueError("PDF/A archive requires page sides between 1 and 14,400 points.")
            page = out.new_page(width=w, height=h)
            if src.get_contents():
                page.show_pdf_page(page.rect, source, src.number)
        seen = set()
        for page in out:
            for ref, ext, kind, name, _, encoding in page.get_fonts():
                if ref in seen or ext != "n/a" or kind != "Type1" or encoding != "WinAnsiEncoding":
                    continue
                seen.add(ref)
                if name not in pdf.Base14_fontnames or name in {"ZapfDingbats", "Symbol"}:
                    continue
                # Embed the same standard-face substitutes MuPDF renders.
                # Standard single-byte CFF programs must be marked Type1C.
                font = pdf.Font(fontname=name)
                embedded = page.insert_font(fontname="Archive"+str(ref), fontbuffer=font.buffer, set_simple=True)
                data = out.xref_get_key(embedded, "FontDescriptor/FontFile3")
                if data[0] == "xref":
                    out.xref_set_key(int(data[1].split()[0]), "Subtype", "/Type1C")
                out.xref_copy(embedded, ref)
        out.set_xml_metadata(META.decode("utf-8"))
        profile = out.get_new_xref()
        out.update_object(profile, "<< /N 3 >>")
        out.update_stream(profile, ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes())
        out.xref_set_key(out.pdf_catalog(), "OutputIntents",
                         f"[<< /Type /OutputIntent /S /GTS_PDFA1 /OutputConditionIdentifier (sRGB) "
                         f"/DestOutputProfile {profile} 0 R >>]")
        out.save(path, garbage=4, deflate=True)
    with pdf.open(path) as output:
        if len(output) != count or output.is_repaired:
            raise ValueError("Could not verify the archive structure.")


def archive(pages, count, path, dpi):
    """Emit a narrow PDF 1.7 profile without retaining all rendered page data."""
    if not 72 <= dpi <= 600:
        raise ValueError("Choose PDF/A resolution between 72 and 600 DPI.")
    profile = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
    reduced = False
    offsets = []
    with Path(path).open("wb") as stream:
        def write(s):
            stream.write(s.encode("ascii"))

        def obj(body, data=None):
            offsets.append(stream.tell())
            write(f"{len(offsets)} 0 obj\n<<{body}")
            if data is not None:
                write(f" /Length {len(data)}>>\nstream\n")
                stream.write(data)
                write("\nendstream\n")
            else:
                write(">>\n")
            write("endobj\n")

        stream.write(b"%PDF-1.7\n%\xd0\xd4\xc5\xd8\n")
        obj("/Type /Catalog /Metadata 2 0 R /OutputIntents [3 0 R] /Pages 5 0 R")
        obj("/Type /Metadata /Subtype /XML", META)
        obj("/Type /OutputIntent /S /GTS_PDFA1 /OutputConditionIdentifier (sRGB) /DestOutputProfile 4 0 R")
        obj("/N 3", profile)
        refs = " ".join(f"{6+i*3} 0 R" for i in range(count))
        obj(f"/Type /Pages /Kids [{refs}] /Count {count}")
        for page in pages:
            w, h = page.rect.width, page.rect.height
            if not (1 <= w <= 14400 and 1 <= h <= 14400):
                raise ValueError("PDF/A archive requires page sides between 1 and 14,400 points.")
            ratio = min(dpi / 72, math.sqrt(32_000_000 / (w*h)), 24000 / max(w,h))
            reduced |= ratio < dpi/72
            pix = page.get_pixmap(matrix=pdf.Matrix(ratio, ratio), colorspace=pdf.csRGB, alpha=False, annots=True)
            index = len(offsets) + 1
            obj(f"/Type /Page /Parent 5 0 R /MediaBox [0 0 {w:.5f} {h:.5f}] "
                f"/Resources << /XObject << /PageImage {index+2} 0 R >> >> /Contents {index+1} 0 R")
            obj("", f"q {w:.5f} 0 0 {h:.5f} 0 0 cm /PageImage Do Q".encode())
            obj(f"/Type /XObject /Subtype /Image /Width {pix.width} /Height {pix.height} "
                "/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode",
                zlib.compress(pix.samples_mv, level=5))
            del pix
        first = stream.tell()
        size = len(offsets) + 1
        identifier = uuid.uuid4().hex
        write(f"xref\n0 {size}\n0000000000 65535 f \n")
        for offset in offsets:
            if offset > 9_999_999_999:
                raise ValueError("The PDF cross-reference table overflowed. Use a lower resolution.")
            write(f"{offset:010d} 00000 n \n")
        write(f"trailer\n<< /Size {size} /Root 1 0 R /ID [<{identifier}> <{identifier}>] >>\n"
              f"startxref\n{first}\n%%EOF\n")
    with pdf.open(path) as output:
        if len(output) != count or output.is_repaired:
            raise ValueError("Could not verify the archive structure.")
    return reduced
