"""Create the release source bundle and SHA-256 manifest from a strict input list."""
from hashlib import file_digest
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json

root = Path(__file__).resolve().parents[1]
dist = root / 'release'
version = json.loads((root / 'package.json').read_text(encoding="utf-8"))["version"]
folder = f'Aurex-PDF-{version}-source'
archive = dist / (folder + '.zip')
targets = [
    dist / f'Aurex-PDF-Setup-{version}-x64.exe',
    dist / f'Aurex-PDF-{version}-x64.zip',
    archive,
]
sources = [root / n for n in [
    '.gitattributes', '.gitignore', 'LICENSE', 'README.md', 'ARCHITECTURE.md', 'CONTINUE.md',
    'BUGS.md', 'TASKS.md', 'package.json', 'package-lock.json', 'requirements.txt',
    'tsconfig.json', 'vite.config.mjs', 'index.html', 'build-worker.ps1'
]]
for directory in ['assets','desktop','docs','engine','src','tests']:
    sources.extend(x for x in (root/directory).rglob('*')
                   if x.is_file() and '__pycache__' not in x.parts and 'results' not in x.parts
                   and x.suffix.lower() not in {'.pyc','.pfx','.p12','.pem','.key','.dpapi'}
                   and not x.name.startswith('.env'))
with ZipFile(archive, 'w', compression=ZIP_DEFLATED, compresslevel=8) as output:
    for source in sorted(sources):
        output.write(source,folder + '/' + source.relative_to(root).as_posix())
with ZipFile(archive) as check:
    assert check.testzip() is None
    assert len(check.namelist()) == len(set(check.namelist())) == len(sources)
    print(f'{len(sources)} project files verified')
import sys
if '--source-only' in sys.argv:
    sys.exit(0)
with ZipFile(targets[1]) as portable:
    assert portable.testzip() is None
    for name in ['Aurex PDF.exe', 'resources/app.asar', 'resources/engine/AurexEngine.exe',
                 'resources/notices/INVENTORY.md', 'resources/ocr/eng.traineddata']:
        assert name in portable.namelist(), name
    print('Portable CRCs checked')
with (dist/'SHA256SUMS.txt').open('w', encoding='ascii') as out:
    for item in targets:
        with item.open('rb') as stream:
            out.write(file_digest(stream,'sha256').hexdigest()+'  '+item.name+'\n')
