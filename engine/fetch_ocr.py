"""Build-time only. Provision the optional cache of OCR assets from pinned upstream commits."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
from importlib.metadata import distribution
from pathlib import Path
import shutil
import urllib.request

ROOT = Path(__file__).resolve().parents[1] / "vendor" / "ocr"
LANGUAGES = "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/87416418657359cb625c412a48b6e1d6d41c29bd/"
FONT = "https://raw.githubusercontent.com/tesseract-ocr/tessconfigs/3decf1c8252ba6dbeef0bf908f4b0aab7f18d113/"
DIGESTS = {
    "ara.traineddata": "e3206d3dc87fd50c24a0fb9f01838615911d25168f4e64415244b67d2bb3e729",
    "deu.traineddata": "19d219bbb6672c869d20a9636c6816a81eb9a71796cb93ebe0cb1530e2cdb22d",
    "eng.traineddata": "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2",
    "fra.traineddata": "ced037562e8c80c13122dece28dd477d399af80911a28791a66a63ac1e3445ca",
    "ita.traineddata": "b8f89e1e785118dac4d51ae042c029a64edb5c3ee42ef73027a6d412748d8827",
    "LICENSE": "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30",
    "nld.traineddata": "ced0e5e046a84c908a6aa7accbef9a232c4a5d9a8276691b81c6ee64d02963f6",
    "osd.traineddata": "9cf5d576fcc47564f11265841e5ca839001e7e6f38ff7f7aacf46d15a96b00ff",
    "pdf.ttf": "c7845420925a23d88ed830a63957b8af85a66a8daf8d9fc90e843673b2ef1a59",
    "spa.traineddata": "6f2e04d02774a18f01bed44b1111f2cd7f3ba7ac9dc4373cd3f898a40ea6b464",
}


def install(name):
    dest = ROOT / name
    if not dest.is_file() or hashlib.sha256(dest.read_bytes()).hexdigest() != DIGESTS[name]:
        source = (FONT if name == "pdf.ttf" else LANGUAGES) + name
        with urllib.request.urlopen(source, timeout=90) as response:
            data = response.read()
        if hashlib.sha256(data).hexdigest() != DIGESTS[name]:
            raise RuntimeError(f"Unexpected digest for {source}")
        dest.write_bytes(data)
    print("Verified", name)


def provision():
    ROOT.mkdir(exist_ok=True, parents=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(install, DIGESTS))
    wheel = distribution("tesserocr")
    for item in wheel.files:
        if "/licenses/" in item.as_posix():
            rel = item.as_posix().split("/licenses/", 1)[1]
            dest = ROOT / "licenses" / rel.replace(".wheel-licenses/", "wheel-licenses/")
            dest.parent.mkdir(exist_ok=True, parents=True)
            shutil.copyfile(wheel.locate_file(item), dest)


if __name__ == "__main__":
    provision()
