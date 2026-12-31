# Aurex PDF 0.11.0 Windows x64 development release

This release incorporates the 0.10.1 source corrections and additional native-content archival, editing, document security and performance work. The original requirements remain in SPEC.md. The previous report describes the 0.10.0 baseline.

## New and tested features

- Explicit page selection remains stable in Continuous view, including the final page. The desktop test verified signature placement, manual scrolling and repositioning.
- OCR review now updates the invisible PDF text layer and optionally exports TXT. Independent extractors confirmed corrected text, and rendered scan pixels remained unchanged. Corrections can share word boxes. Existing PDF text remains intact.
- PDF/A-2b can preserve native text, vectors, Arabic and bitmap content. Optional recognition makes scanned input searchable. veraPDF validation is mandatory for this mode, and a failed check prevents saving. Image-only archival remains a separate option. Widgets and annotations are flattened, signatures do not carry over, and layered or unsupported documents may require the image-only path.
- Paragraph tools support writing direction, paragraph spacing for shaped scripts, superscript, subscript and improved font selection and alignment. The renderer exposes native spell-check suggestions. The updated object editing workflow was inspected and passed independent saved-content checks.
- Windows worker Job Objects limit descendants and resource consumption and terminate related helpers when the worker exits. File and recovery grants were tightened. Signature detection handles additional malformed flag cases. Regional redaction checks nested and repeated graphics and refuses edits that would retain another affected artwork reference. Keep an original and review the edited output.
- Large PDFs retain lightweight page positions but mount only near-viewport document and thumbnail components. The 600-page test opened the file and jumped to the last page with one active canvas, two mounted document pages and six mounted thumbnails.
- The dedicated cropped print-area path passed a real Chromium print-to-PDF test, including independent crop aspect ratio and nonblank page checks. No physical print or scan was initiated.

## Test evidence

On Windows 11 x64, 57 Python tests, ten frozen-worker tests, the reader and comparison/print suites, and nine additional source Electron suites passed. Source desktop checks covered objects, forms, formats, revisions and signatures, OCR and security, accessibility, conversion and familiar workflows. Results and screenshots are recorded in results/0.11 and screenshots/0.11.

The actual 0.11.0 unpacked package passed ten worker tests and seven Electron suites covering the reader, objects, forms, archival and Office conversion, revisions and signatures, OCR and security. Both the extracted portable ZIP and the exact NSIS installer payload then passed ten worker cases and the desktop reader/edit/recovery suite. Source and portable archive CRCs were checked and SHA-256 checksums recorded. The installer wizard was not exercised.

Three benchmark runs measured startup at 378–434 ms, report opening at 850–1002 ms and first canvas rendering at 564–830 ms. Combined Electron working sets ranged from 478 to 615 MiB, with sampled idle CPU at 0.01–0.08%. Measurements are specific to this machine and cache state. In the accessibility test, axe reported zero violations on the tested home, Simple home and reader screens. Seven language selections and four forced device scales were exercised. Complete accessibility conformance and real screen-reader behavior have not been established.

## Remaining work and limits

- Advanced typography, mixed RTL layout, nested graphics, complex form fields and exact Office layout fidelity still have limitations. Native PDF/A validation is format dependent, and the engine does not preserve every archival feature.
- Remaining specification features include polished advanced form calculation and nested field handling, deeper OCR table reconstruction, broader annotation and stamp editing, complete interface localization, full keyboard and screen-reader coverage, and more extensive image-heavy document stress tests.
- Worker process controls constrain descendants and memory. The worker retains the signed-in user's filesystem privileges and does not provide complete OS-level isolation. Regional redaction can refuse repeated artwork to avoid reporting unsafe success. Prior copies and recovery files may retain sensitive information.
- Windows 10, hardware printer and scanner, native DPI changes, installer/uninstaller wizard, hardware signing tokens and independent production certification remain unverified. Software-only tests were requested.
- The installer and portable ZIP are unsigned. Their build and payload integrity checks passed, as recorded by release/BUILD-0.11.txt and the release logs. The installer wizard and production certification remain unverified.
