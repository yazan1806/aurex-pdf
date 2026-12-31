# Windows verification report

The results below refer to 0.9.0. See the [0.10 release report](RELEASE-0.10.md) for new results.

The test host ran Windows 11 Pro x64 build 26300 on an Intel Core i5-12400F with approximately 32 GB RAM. This evidence is limited to this host, build and synthetic documents. See [coverage and limitations](FEATURES.md).

## Results

| Suite | Outcome | Evidence |
| --- | --- | --- |
| Python unittest discovery | 28 passed in 6.453 s | [Log](results/unit.log) |
| Frozen worker extracted from the installer | 10 passed in 6.223 s | [Log](results/worker-installer.log) and [request timings](results/worker-packaged-timing.json) |
| Portable app after ZIP extraction | Passed opening, search, editing, save/reopen, rotate, undo, redo, damaged file rejection, 600-page navigation, forced exit and recovery | [Log](results/packed-app.log) and [measurements](results/app-packaged.json) |
| Packaged document workflows | Passed bad-password retry, tabs, AcroForm text and checkbox, visual signature, highlight, merge, split, compression preview cancellation and new document readback | [Log](results/packed-workflows.log) |
| Packaged conversion UI | Passed editable Office export, image ZIP, batch, history and DOCX round-trip | [Log](results/packed-conversion-app.log) |
| OCR, password and signature UI | Passed on unpacked build and NSIS payload. Verified untrusted self-signed result and modification warning | [Build](results/packed-ocr-app.log) and [payload](results/installer-ocr.log) |
| Redaction and save guards | Passed regional redaction inspection, source protection and external file-change guard on extracted ZIP | [Log](results/packed-safety.log) |
| Compare and print | Passed side-by-side comparison, report and range printing to Chromium PDF target | [Log](results/compare.log) |
| Accessibility and layout | No axe violations reported in the tested Home, Simple Home and reader states. Scale, languages and keyboard checks passed on the development build | [Data](results/access.json) |

### What the checks prove

The sample generator builds an original report with paragraphs, illustration, ruled table, columns, internal link, French, Arabic and three interactive fields. Separate fixtures exercise a scan, 600 pages, redaction, encryption, corrupt input and a table. Office files were reopened using python-docx, openpyxl and python-pptx. Checks included a paragraph title, numeric cell 14250, slide text and an editable slide table. XML and ZIP structures, image decoding and PDF round trips were exercised for Markdown, RTF, TXT, CSV, ODT, ODS, EPUB, HTML, SVG, PNG, JPEG, TIFF, BMP and WebP.

pypdf independently checked content and canonical field values. pikepdf scanned saved objects for the fixture's removed text in several encodings. MuPDF checked rendered pixels and image digests on the redaction fixture. PDF.js reopened edited documents. The scanned PDF retained a searchable text layer. Tests do not establish fidelity for every PDF or resistance to all possible forensic recovery.

Electron tests used Playwright against the running desktop shell. The file choosers supplied test paths in lieu of interactive OS selection. Codecs, processing, revision logic and file output ran normally. The comparison test intercepted the final print boundary with webContents.printToPDF instead of sending a printer job. Independent verification found two nonblank pages for a 1,3 range. The workflow tests generated a temporary certificate, not a trusted identity. Recovery used a forced application exit after a completed edit. This does not model power failure during an in-progress disk write.

The ZIP extracted successfully with 1,503 files. NSIS extraction yielded 1,504 files including its elevation helper. The application archive SHA-256 matched in both extractions and the build directory. See the [ZIP](results/portable.log) and [NSIS](results/installer.log) extraction logs. The installer wizard was not installed into the user's Windows profile. The release executables lack Authenticode signatures.

### Performance

Three additional launches from the extracted portable build were measured using fresh app profiles at device pixel ratio 1.25. Samples are in [benchmark.json](results/benchmark.json). An observer measured the interval from the shortcut event to the animation frame following the first completed PDF.js canvas. The small test PDF was 187,660 bytes. The native picker was substituted. All timings include harness overhead and benefit from OS caches.

| Measurement | Runs | Median |
| --- | --- | --- |
| Launch to Home visible | 357, 342, 339 ms | 342 ms |
| Ctrl+O to first canvas frame | 590, 642, 656 ms | 642 ms |
| Ctrl+O to Playwright visibility observation | 610, 857, 850 ms | 850 ms |
| Summed Electron working sets | 481, 481, 484 MiB | 481 MiB |
| Summed Electron CPU, short idle sample | 0.01%, 0.01%, 0.01% | 0.01% |

Earlier visibility polling reported 1,045, 835 and 1,044 ms, including two observations over one second. See [initial observations](results/benchmark-preliminary.json). The frame observer was added to distinguish rendering from the polling interval. The sub-second target is not guaranteed. The 600-page small-text PDF took 258 ms to open in the 100% scale workflow, with page 600 rendered 368 ms after starting to open. One main-view canvas remained allocated at that check. This does not measure large scanned books. The working-set sum can double-count shared pages. It excludes the separate worker and any heavy editing operation. These figures are not a benchmark of an 8 GB PC.

### Display testing

Captured the Home screen at 1366 × 768, 1536 × 864, 1920 × 1080, 2560 × 1440 and 3840 × 2160. Also exercised the reader, Simple and Professional modes, light, dark and high-contrast variants and all seven language selections. The scale suite used Electron device scale factors 1, 1.25, 1.5 and 2, separately from application zoom. The host's system-wide DPI setting was left unchanged. This was not an exhaustive cross-product of screens and modes.

[Home](screenshots/01-home.png) · [Reader](screenshots/02-reader.png) · [Search](screenshots/03-find.png) · [Organization](screenshots/04-organize.png) · [Edit](screenshots/05-edit.png) · [Simple](screenshots/08-simple.png) · [Compression](screenshots/compression.png) · [OCR](screenshots/review.png) · [Compare](screenshots/compare-screen.png) · [Arabic](screenshots/home-العربية-1.png)

The complete test commands are in the [README](../README.md). Additional checks use `node tests/safety.cjs` and `node tests/benchmark.cjs` with AUREX_APP set to the extracted executable.

### Extra readback

The [portable workflow rerun](results/portable-workflows.log) saved a synthetic drawn mark in a clear area at the foot of the report. Poppler pdfinfo detected the three-page AcroForm. The [independent Poppler render](screenshots/marked-poppler.png) showed both the mark and the highlight. This host's Poppler reported a missing Symbol display font, so symbol coverage is not assumed. [Readback log](results/poppler.log). A separate [pypdf check](results/pypdf-edit.log) found the replacement text in the reopened UI-edited file.
