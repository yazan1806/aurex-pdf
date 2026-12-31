"""Build-time staging for optional conversion engines. Never imported by Aurex."""
import argparse
import hashlib
from io import BytesIO
from pathlib import Path
import shutil
import subprocess
import tempfile
from urllib.request import urlopen
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
VERA = (
    "vera-1.30.4.zip",
    "04415ef3f149526a3048b9889723e81320ddf013bd891bcc7f0f297f3eadcc23",
    "https://software.verapdf.org/releases/1.30/verapdf-greenfield-1.30.4-installer.zip",
)
MSI = (
    "LibreOffice-26.8.3.msi",
    "0e6918c273eabbdbbd800ee0dacbbf130a14c13c2e4cec861b06dd59e015bf94",
    "https://download.documentfoundation.org/libreoffice/stable/26.8.3/win/x86_64/"
    "LibreOffice_26.8.3_Win_x86-64.msi",
)
JAR_HASH = "61f833f6766ca277784fe70b2048161b2ca65ee0de2f3ba092b822ba883c63ac"


def digest(path):
    with path.open("rb") as fp:
        return hashlib.file_digest(fp, "sha256").hexdigest()


def acquire(cache, package):
    name, expected, url = package
    path = cache / name
    if not path.exists():
        print("Downloading", name, flush=True)
        with tempfile.TemporaryDirectory(dir=cache) as tmp:
            stage = Path(tmp) / name
            with urlopen(url, timeout=90) as response, stage.open("wb") as file:
                shutil.copyfileobj(response, file, 1 << 20)
            if digest(stage) != expected:
                raise ValueError(f"Unexpected download checksum for {name}.")
            stage.rename(path)
    if digest(path) != expected:
        raise ValueError(f"Unexpected cache checksum for {name}.")
    return path


def stage_validator(cache, destination):
    target = destination / "validator" / "verapdf.jar"
    if target.exists():
        if digest(target) != JAR_HASH:
            raise ValueError(f"Refusing to overwrite an existing validator at {target}.")
        return
    archive = acquire(cache, VERA)
    with ZipFile(archive) as outer:
        embedded = outer.read("verapdf-greenfield-1.30.4/verapdf-izpack-installer-1.30.4.jar")
    with ZipFile(BytesIO(embedded)) as installer:
        # This version's IzPack CLI entry starts with the JAR, followed by its launch scripts.
        jar = installer.read("resources/packs/pack-veraPDF CLI")[:16_057_024]
    if hashlib.sha256(jar).hexdigest() != JAR_HASH:
        raise ValueError("Unexpected validator checksum.")
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("xb") as file:
        file.write(jar)


def stage_office(cache, destination):
    target = destination / "office"
    app = Path("program") / "soffice.com"
    if target.exists():
        if not (target / app).is_file():
            raise ValueError(f"Refusing to overwrite an existing directory at {target}.")
        print("Keeping existing installation at", target)
        return
    msi = acquire(cache, MSI)
    with tempfile.TemporaryDirectory(dir=destination) as tmp:
        folder = Path(tmp) / "office"
        # Administrative image only, no desktop installation or file associations.
        # Windows Installer requires the quotes after the property name when
        # the destination contains spaces. No shell is used.
        subprocess.run(f'msiexec.exe /a "{msi}" /qn /norestart TARGETDIR="{folder}"',
                       check=True, timeout=600, creationflags=subprocess.CREATE_NO_WINDOW)
        if not (folder / app).is_file():
            raise ValueError("The administrative image has no soffice.com.")
        (folder / msi.name).unlink(missing_ok=True)
        folder.rename(target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", choices=["office", "validator"])
    parser.add_argument("--cache", type=Path, default=ROOT / "qa")
    parser.add_argument("--destination", type=Path, default=ROOT / "vendor")
    args = parser.parse_args()
    cache = args.cache.resolve()
    destination = args.destination.resolve()
    cache.mkdir(parents=True, exist_ok=True)
    destination.mkdir(parents=True, exist_ok=True)
    if args.only != "office":
        stage_validator(cache, destination)
        print("Validator checked. Requires a separate Java 17+ runtime.")
    if args.only != "validator":
        stage_office(cache, destination)
        print("LibreOffice available.")
