"""Build-time downloader for the optional local model. No runtime network API."""
import argparse
import hashlib
from pathlib import Path
import shutil
import tempfile
from urllib.request import urlopen

from assistant import FILES, HOME, verify

MODEL = "https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct/resolve/22942cb7d7ba4cc81bb4673549ca4d4614469b5e/"
LICENSE = "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct/resolve/7ae557604adf67be50417f59c2c2f167def9a775/LICENSE"
LICENSE_HASH = "832dd9e00a68dd83b3c3fb9f5588dad7dcf337a0db50f7d9483f310cd292e92e"


def fetch(target, url, expected):
    def check(file):
        with file.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
                raise ValueError(f"{target.name} failed integrity checks. No files replaced.")
    if target.exists():
        check(target)
        print("Verified", target.name)
        return
    print("Downloading", target.name, flush=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
        path = Path(tmp) / target.name
        with urlopen(url, timeout=120) as source, path.open("wb") as file:
            shutil.copyfileobj(source, file, 1 << 20)
        check(path)
        path.rename(target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--destination", type=Path, default=HOME)
    args = parser.parse_args()
    directory = args.destination.resolve()
    directory.mkdir(exist_ok=True, parents=True)
    fetch(directory / "LICENSE.txt", LICENSE, LICENSE_HASH)
    for name, (_, digest) in FILES.items():
        relative = "onnx/" + name if name.endswith(".onnx") else name
        fetch(directory / name, MODEL + relative, digest)
    verify(directory)
    print("Qwen2.5-0.5B-Instruct ready for offline inference in", directory)
