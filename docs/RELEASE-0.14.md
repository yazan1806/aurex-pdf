# Aurex PDF 0.14.0 development release

The security, editing and conversion pass builds on 0.13.0.

## Changes

- Copy restrictions are enforced when merging passwordless encrypted PDFs.
- SVG and EPUB preflight reject external resources and active markup. Modern Office containers are checked for macro files and external resource relationships before LibreOffice runs. Binary Office files still depend on the headless profile restrictions.
- External worker inputs are staged as fingerprint-verified copies. Worker exports are staged in the revision directory and published only after destination checks. Source changes during processing, newly created destination files and externally changed originals cause operations to fail without replacing those files.
- The app uses a single-instance lock, forwards newly opened documents to separate windows, cleans orphaned revision files and removes obsolete operation staging directories. Recovery manifests protect their referenced files.
- Find and replace uses Unicode-aware glyph matching across font runs and refuses rotated or interleaved matches that cannot be handled safely. Independent readback verified a French mixed-font text match and preservation of an adjacent line.
- Word layout export preserves image dimensions within page bounds and handles mixed RTL/LTR base direction. Modern Office import defaults to LibreOffice rendering when installed, with the built-in importer remaining available.

## Verification and limits

All 67 Python tests passed. Ten frozen worker checks and ten desktop suites passed against the unpacked package, including security, reader, conversion, objects, forms, archival/legacy formats, revision management, OCR, accessibility and document workflows. An additional packaged find-and-replace test independently verified the saved PDF. The comparison and software print-area suite also passed against source. Installer container integrity and portable/source ZIP CRCs passed, and SHA-256 checksums were produced. Separate extraction of the new payloads and the installer wizard were omitted to conserve disk space.

The worker still has the signed-in user's operating-system privileges. Full Windows AppContainer isolation requires a separate process-launch boundary with scoped file grants, reliable resource access and compatible Office, OCR, signing and WIA operations. No independent professional security review or Windows 10 installer-wizard check has been completed. Conversion of complicated Office documents and advanced PDF typography and vector editing remain format dependent. Physical printer and scanner tests remain outside the software-only test scope.
