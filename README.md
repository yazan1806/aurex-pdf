# Aurex PDF 0.15.0 for Windows x64

An offline PDF reader, editor and converter. Download the [latest Windows release](https://github.com/yazan1806/aurex-pdf/releases/latest). See the [0.14 release report](docs/RELEASE-0.14.md), [baseline feature matrix](docs/FEATURES.md) and [known issues](BUGS.md).

## Start

- **Install** with `Aurex-PDF-Setup-0.15.0-x64.exe` after verification. Select the install location in the wizard. Windows may warn about the unsigned installer.
- **Portable** — extract the entire `Aurex-PDF-0.15.0-x64.zip` after verification into a writable local folder and open `Aurex PDF.exe`. Keep the neighboring files and resources together. No administrator access, Python installation, Office license or online account is required to use the portable build. It still uses the Windows user profile for settings and recovery.
- **Already unpacked** — run `release/win-unpacked/Aurex PDF.exe` in this workspace.

Start with a non-sensitive copy. Open the [user manual](docs/MANUAL.md) or press Ctrl+K inside the app. Signed PDFs, password handling, irreversible content removal and font substitution need special care.

## Download with PowerShell

Run this in Windows PowerShell or PowerShell 7. It saves the latest setup EXE in Downloads and checks the GitHub SHA-256 digest. Open the verified file to start the wizard.

```powershell
$r = Invoke-RestMethod https://api.github.com/repos/yazan1806/aurex-pdf/releases/latest
$a = $r.assets | Where-Object name -like 'Aurex-PDF-Setup-*-x64.exe'
if (!$a -or $a.digest -notmatch '^sha256:[0-9a-f]{64}$') { throw 'No verified installer found' }
$file = Join-Path "$env:USERPROFILE\Downloads" $a.name
curl.exe -fL --output "$file" $a.browser_download_url
if ($LASTEXITCODE -or "sha256:$((Get-FileHash $file).Hash)" -ne $a.digest) { throw 'Download verification failed' }
Write-Output "Verified installer $file"
```

## Updates

Press Ctrl+K and search for **Check for updates** or choose it on the Help ribbon. The public release requires no GitHub account. Aurex checks only when requested. It verifies the signed version, installer size and SHA-256 before asking to close the app and start setup. Save open documents first. To stay portable, download and extract the new ZIP separately.

To publish a new version, increment the npm version, rebuild, test and push the source to main. Run `tests/bundle.py` with the project Python environment to verify archives and generate checksums. On the signing PC, run `powershell -NoProfile -File tests/publish.ps1 -Publish` with Git Credential Manager signed in. The script signs the manifest, verifies the GitHub asset digests and publishes the draft. The private key is bound to the original Windows user and PC in `%LOCALAPPDATA%\AurexReleaseKeys`. Preserve the signing environment for future updates.

## Build from source

Use Windows x64 PowerShell, Python 3.14 x64 with the Python launcher and Node.js 24 with npm. Development here used Node 24.16 and npm 12. The initial setup and packaging need downloads. Normal document operations use the bundled local engine.

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --no-deps -r requirements.txt
npm.cmd ci
node node_modules/electron/install.js
.\.venv\Scripts\python.exe engine/fetch_ocr.py
.\.venv\Scripts\python.exe engine/fetch_assistant.py
.\.venv\Scripts\python.exe engine/fetch_formats.py
# Run with JDK 17 installed, once per clean validator staging tree
jlink.exe --add-modules java.base,java.xml,java.logging,java.desktop,java.management,java.naming,java.sql,java.security.jgss,java.instrument,jdk.unsupported,jdk.crypto.ec,jdk.zipfs,jdk.charsets --strip-debug --no-header-files --no-man-pages --compress=2 --output vendor/validator/runtime
.\.venv\Scripts\python.exe assets/icon.py
.\.venv\Scripts\python.exe tests/samples.py
npm.cmd run build
.\node_modules\.bin\electron.cmd .
```

The explicit Electron install step supports npm environments that skip package install scripts. Vite copies local PDF.js decoder, font and CMap files. Do not serve the built renderer in a standalone browser. It expects Electron's isolated bridge.

## Package

Close any running apps from the release directory before rebuilding. These steps generate an independent native engine, collect notices and build the NSIS installer and portable ZIP.

```powershell
npm.cmd run worker
.\.venv\Scripts\python.exe tests/notices.py
npm.cmd run package
```

The worker runs PyInstaller in one-directory mode and verifies downloaded OCR model digests. The build excludes the optional PyMuPDF Layout and ONNX components. The source archive omits third-party binaries, test profiles and generated build directories. Extract the source archive into a short path to avoid Windows path-length issues.

## Test

Generate samples first. Run the tests from this directory. The editing tests create a revised fixture needed by the comparison UI suite.

```powershell
.\.venv\Scripts\python.exe -X utf8 -m unittest discover -s tests -v
.\.venv\Scripts\python.exe tests/worker.py --source
.\.venv\Scripts\python.exe tests/worker.py
npm.cmd test
node tests/workflows.cjs
node tests/conversion-app.cjs
node tests/ocr-app.cjs
node tests/compare.cjs
node tests/access.cjs
```

For packaged UI checks use `$env:AUREX_APP=(Resolve-Path 'release/win-unpacked/Aurex PDF.exe').Path` and `node tests/app.cjs $env:AUREX_APP`. The workflows, conversion, OCR and accessibility scripts read that variable. The comparison harness uses a development host to substitute Chromium PDF printing for the printer. Tests use isolated profiles in qa and synthetic data, including locally generated test certificates. No test requires a real certificate or printer. Logs and screenshots can contain local paths.

## Project

- [Architecture](ARCHITECTURE.md) and [recovery notes](CONTINUE.md)
- [Editing and comparison](docs/EDITING.md), [conversion](docs/CONVERSION.md), [OCR and protection](docs/SECURITY-OCR.md)
- [Third-party notices and licensing](docs/LICENSES.md) and [AGPLv3](LICENSE)
- [Original requirements](docs/SPEC.md) and [task status](TASKS.md)

Keep this source with corresponding binaries. Review the license and distribution notes before redistribution. The application is provided without a commercial license, code-signing certificate or warranty.
