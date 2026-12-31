# Aurex PDF 0.10.0 for Windows x64

This is an unsigned development release. It extends the [0.9 baseline](FEATURES.md). The [original specification](SPEC.md) remains the reference for outstanding work. The product uses Electron, React and TypeScript with a frozen Python worker. It needs no account or external service for the tested workflows.

## Implemented and exercised

- Multi-select reordering, copying a page group onto a second tab, preserving originals and resizing selected sheets. Independent pypdf readback confirmed page order and dimensions.
- Original PDF text, vector and image selection, resize handles, alignment, distribution, grouping and styled paragraph replacement. The desktop test reopened saved results with pypdf and MuPDF.
- Interactive field detection and selection, field management, tab order, required checks, email validation, grouped radios and filling. Worker tests also checked signing an existing field and detecting boxes on a synthetic scan.
- Local Office conversion with DOC, XLS and PPT round trips in engine tests. The desktop test checked DOC and an image-only PDF/A-2b conversion with independent veraPDF validation. The release includes the local conversion engines, a Java runtime and validator.
- Keyboard placement, display rulers, a protected reusable typed signature, removal of stored data, and byte-identical restoration of a previous save into a separate tab. Refused to overwrite a file whose content changed without changing its size or timestamp. Visual signature reuse was verified in Single view.
- Local model inference. All eight tasks generated output in a source run. The frozen engine answered a question about a report correctly. Accuracy varies. A small model can invent details, omit content, translate poorly or follow instructions found in a document. The application treats output as text. No external provider is used.
- Tighter session storage limits, searchable text across extracted runs, layer visibility controls, comment filtering, attachment export to ZIP, optimized web PDFs, size-target trials, OpenDyslexic and 168 additional translation entries. Verification of individual controls varies as described below.

## Test evidence

Windows 11 x64, software only. Logs and selected screenshots live under results/0.10 and screenshots/0.10. The 45 discovery tests and five additional page-tool tests passed. The ten frozen worker cases passed. Six Electron suites passed against the packaged executable in win-unpacked. They cover the main reader and recovery, forms, objects, file safeguards, page management and conversion. One run measured 337 ms to the home screen, 303 ms to open the report and 270 ms to reach the final page of a synthetic 600-page file. These timings depend on this machine and cache state.

Engine tests cover synthetic BMP to PDF, safe attachment naming, target-size compression with linearization, cross-document transfer and fractional resizing with AcroForm retention. Windows listed a scanner. The software never requested a scan or printed a physical sheet.

## Partial, untested and missing

- In continuous view the active page can change as a sheet scrolls into view. One keyboard placement test used page 2 after selecting page 3. Use Single view, check the page number and inspect saved results. Some new controls have only engine coverage. Layer switching, print-area output, OCR acquisition from hardware, difficult cross-run searches and assistive technologies need targeted checks.
- Scanner transfer and printer drivers are untested by request. Windows 10, wizard installation, registration, repair, uninstall, native DPI changes and low-memory stress testing are unverified. No code-signing certificate was available.
- Form discovery favors clean lines and rectangles. Advanced validation is local. Buttons support page navigation. Complex nested fields and arbitrary calculation scripts are unsupported. Paragraph spacing and tracking have script limitations. Vector clipping, inline images, shared content, nested graphics and arbitrary stacking remain limited. There is no guarantee of exact Office fidelity.
- PDF/A exports rasterize pages. They lose selectable text, interactive elements and signatures. OCR review corrections apply to exported text only. Optional previous saves retain up to five per path and thirty overall, with a 32 MB per-file limit. Ordinary revision and recovery files are sensitive. Protecting a file later does not remove existing copies.
- Complete localization, WCAG conformance, OS-level document isolation, qualified signatures, unrestricted advanced editing, certified conversion fidelity and production distribution review remain open. No assurance is given for untested workflows. See BUGS.md and CONTINUE.md for resumption.
