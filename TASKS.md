# Aurex PDF progress

## Current development

- [x] Enforce copy permissions for passwordless encrypted PDFs during merge
- [x] Reject external resource and active markup in SVG, EPUB and modern Office import preflight
- [x] Improve Unicode find-and-replace across font runs and refuse unsafe geometry
- [x] Improve mixed-direction Word conversion and preserve positioned image dimensions
- [x] Guard source/destination file changes and stage worker inputs and outputs
- [x] Clean orphaned revisions and coordinate app instances; verify crash recovery
- [x] Pass 67 Python tests, ten frozen-worker checks, ten packaged desktop suites, and independent find-and-replace and software print checks
- [ ] Complete Windows AppContainer worker isolation and verify Office, OCR, signatures and scanner compatibility
- [x] Package and verify 0.14.0
- [ ] Preserve independent native vector artwork in layout-oriented Office exports

- [x] Reconstruct continuous ruled scanned tables for spreadsheet exports, including blank cells
- [x] Add manual arithmetic calculations for form fields, with unit and desktop readback checks
- [x] Support automatic arithmetic dependencies, circular-reference rejection and saved/reopened recalculation
- [x] Pass 61 Python tests and packaged worker, forms, conversion and reader checks
- [x] Confirm 0.13.0 archive completion and checksum verification
- [ ] Extend nested-field handling and additional calculation operations where needed

- [x] Translate comment filtering, sorting, reply and reopening controls into six supported languages
- [ ] Verify translated comment controls in each locale and include them in a future release

- [x] Fix Ctrl+Z after range-control focus, caught by the 0.12.0 portable regression
- [x] Rebuild and verify 0.12.1, including portable and installer payload tests

- [x] Correct command search matching for words inside unrelated terms
- [ ] Rebuild and independently verify 0.12.0 packages

- [x] Traverse unnamed AcroForm field ancestors and reject circular hierarchies
- [ ] Extend and verify editing, conversion, localization, and security gaps from the release report

- [x] Add reopening resolved comments and a blank reply prompt, with editing regression and desktop workflow checks
- [x] Add targeted end-to-end coverage for comment reopening and replies
- [ ] Complete keyboard navigation, localization, and remaining feature fidelity work
- [ ] Package and verify source changes in a new installer and portable build

- [x] Add accessible names and descriptions to standard and command dialogs
- [x] Announce document search results and expose the current thumbnail to assistive technology
- [x] Validate dialog and navigation accessibility in the desktop app

## 0.11.0 development

- [x] Add searchable archival PDF/A output with independent validation
- [x] Improve paragraph direction, script shaping, font matching and baseline controls
- [x] Harden file and recovery grants, redaction, worker process lifecycle and signature detection
- [x] Mount only near-viewport document and thumbnail components for large PDFs
- [x] Complete cross-module regression tests on source and unpacked release
- [x] Confirm new installer and portable archives, independent extraction tests and integrity manifest
- [ ] Complete additional accessibility, translation, and feature fidelity work

## 0.10.1 development

- [x] Correct continuous-view selected page and verify final-page signature placement
- [x] Apply reviewed OCR text to the PDF search layer and independently verify saved output
- [ ] Rebuild frozen worker and package the updated source, then exercise the new packages

## 0.10.0 release

- [x] Resume the existing workspace, retain 0.9.0 packages and reassign interrupted modules
- [x] Integrate and exercise object manipulation, forms, Office and archival engines
- [x] Implement grouped page moves, cross-tab copies, resize, selection printing and keyboard placement. Selection printing still needs a dedicated test
- [x] Add WIA device enumeration and capture code. Physical devices excluded by request
- [x] Improve revision storage, signed-file warnings, search and compression
- [x] Freeze worker, run regression suites and inspect rendered screens
- [x] Update verification, coverage and continuation notes
- [x] Confirm final package completion and portable ZIP CRCs
- [ ] Independently test the installer wizard and extracted 0.10.0 ZIP payload

## 0.9.0 baseline

The 0.9.0 preview covers working paths in all six phases. Checked items describe delivered slices. Remaining specification items stay open. See [detailed coverage](docs/FEATURES.md), [results](docs/VERIFICATION.md) and [the original requirements](docs/SPEC.md).

- [x] Establish project directory, specification, module ownership, dependencies and local build
- [x] Implement native window and sandboxed React workspace with file access, tabs, PDF.js pages, thumbnails, search, views, settings and revision management
- [x] Test reading and damaged inputs, recovery, printing through a file backend and large-file navigation
- [x] Implement and exercise content-level text and bitmap edits, page elements and PDF annotation persistence
- [x] Implement local conversion workers, page management, batch tools and measured compression comparison
- [x] Implement and exercise OCR, form filling, visible and certificate signatures, encryption and regional redaction
- [x] Implement comparison, three modes, seven language choices, themes and local command search
- [x] Verify saved outputs with independent parsers, inspect screens and record display and performance checks
- [x] Build unsigned x64 installer and portable ZIP. Extract both and exercise their payloads
- [x] Collect notices, source, build instructions, user guide, test logs and limitations
- [ ] Validate actual install, uninstallation, Windows 10, Windows system scale changes and printer drivers on disposable test machines
- [ ] Expand text reflow, object editing, cross-document organization and form design
- [ ] Add archival conversion with a validator, legacy Office support and broader layout guarantees
- [ ] Complete translation and manual assistive technology coverage, scanner support and untrusted-file isolation
- [ ] Complete remaining items in docs/FEATURES.md and review distribution terms before a public production release
- [x] Add an on-demand GitHub update check and verify version and download validation.
- [x] Publish and verify the 0.15.0 release and test the live update check.
- [x] Download the public installer with PowerShell and verify its SHA-256.
