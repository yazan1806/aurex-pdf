# Resume Aurex PDF 0.11.0 development

Disk cleanup: superseded 0.12.1 and 0.13.0 release archives were removed at the user's request. The latest 0.14.0 installer, portable ZIP, source ZIP, and checksum manifest remain in release. Generated extracted test and staging directories were moved from qa to D:/Aurex-Test-Archive. The working source, dependencies, fixtures, logs and unpacked 0.14.0 application remain in their original project locations. Older verification records are historical.

The user reported 5% usage remaining. Release 0.14.0 built successfully, its installer container passed 7-Zip verification, and the portable/source archives passed CRC and checksum generation. The actual unpacked package passed the tests detailed below. No separate extraction or installer wizard was run. Next, preserve standalone non-overlapping native vector artwork in layout-oriented Word and PowerPoint conversion, expand complicated text editing, and implement/test the dedicated Windows AppContainer launcher boundary. A PDF-to-Word-to-PDF screenshot in docs/screenshots/0.14 shows the main text and image but omits the small original vector logo. A stronger model may be useful for the native isolation architecture once the user resumes.

The 0.14.0 source prioritizes security, editing and conversion accuracy. Fixes include copy permission checks for passwordless encrypted PDFs, external-resource preflight for SVG/EPUB/modern Office, Unicode glyph-based find-and-replace, mixed-direction Word layout and native image sizing, LibreOffice by default when available, destination and source fingerprint checks, per-operation file staging and single-instance orphan cleanup. All 67 Python tests, 10 packaged worker tests, ten packaged desktop suites, dedicated packaged find-and-replace and software comparison/print tests passed. Archive completion is tracked by release/BUILD-0.14.txt. True Windows AppContainer isolation remains a separate architectural task with native engine, Office, OCR, WIA and signing compatibility requirements. Current staging reduces accidental file access but does not confer an OS sandbox.

The 0.13.0 release has built and passed archive integrity after OCR grid reconstruction and manual/automatic form calculations. All 61 Python regression tests passed. The unpacked package passed ten worker tests plus forms, conversion and reader desktop suites. See docs/RELEASE-0.13.md. Build log qa/package20.log and status release/BUILD-0.13.txt. The user asked to conserve disk space, so the exact installer payload and portable archive were not separately extracted for this version. The 0.12.1 release is retained as a fallback with separately tested payloads.

Latest source work after 0.12.1 includes scan-table grid reconstruction for spreadsheet export (real OCR and XLSX readback, including blank cells) and form arithmetic (add, subtract, multiply, divide) with localized controls, optional automatic dependencies, cycle rejection and saved/reopened PDF readback. Calculations are executed locally by Aurex using declarative data, without PDF scripts. The source conversion and forms Electron suites passed, as did focused Python checks. See qa/conversion20.log and qa/forms20.log. Remaining work includes complex table/Office fidelity, editing, localization, accessibility and isolation. The user wants sequential implementation to conserve usage.

The user reported 8% usage remaining. The corrected 0.12.1 installer and portable ZIP completed, with CRC checks and extracted portable and installer payload worker/desktop tests passing. The 0.12.0 build failed its portable test and is superseded. The installer wizard was not tested. See release/BUILD-0.12.txt.

After packaging, source received translations for comment filtering, sorting, reply and reopening in six supported languages. Build and general desktop accessibility checks passed in qa/build19.log and qa/access19.log. Individual translated comment workflows still need verification and the changes are not in 0.12.1. Complete outstanding editing, conversion, forms, localization, accessibility and isolation work in future. Continue with Terra and avoid parallel agents to conserve usage.

The 0.12.0 portable test failed because the prior keyboard fix blocked Ctrl+Z while a range control retained focus. Source 0.12.1 distinguishes range controls from editable text and preserves their arrow-key behavior. The full source desktop and accessibility regressions passed. The 0.12.0 package is superseded and must not be presented as verified. The 0.12.1 build is tracked in qa/package18.log and release/BUILD-0.12.txt, with extracted payload checks scheduled by tests/finish-release.ps1. Continue remaining original specification work with Terra.

The user asked to continue all outstanding work with Terra. Source 0.12.0 includes named dialogs, current page semantics, corrected keyboard slider navigation, comment reopening and replies verified via pypdf, nested unnamed form-owner traversal and cycle detection, and command search word-boundary handling. See qa/access17.log, qa/forms16.log and qa/flows15.log. The build process for 0.12.0 is tracked in qa/package17.log and release/BUILD-0.12.txt. Do not treat packaging as completion of the original specification. Further editing fidelity, conversion, localization, assistive technology coverage and security work remain.

The user reiterated that all remaining work should continue with Terra. Latest source update traverses multiple unnamed AcroForm ancestors and detects circular references. Seven form unit tests and the form desktop workflow passed. This is a narrow hierarchy fix, not complete nested-form support. Logs are qa/forms16.log and qa/forms16-app.log. The new source remains unpackaged. Continue with the remaining release gaps sequentially.

Latest Terra work added an Electron regression for resolving, reopening and replying to a highlight. The saved PDF was independently checked with pypdf for the review state and reply link. Keyboard handling now leaves arrow keys to sliders and other controls instead of intercepting them for page navigation. See qa/flows15.log and qa/access15.log. Changes remain source-only and need packaging.

Latest Terra source changes add reopening resolved comments and a blank reply prompt. Nine editing tests and the desktop workflow suite passed. The reopen/reply interface still needs a dedicated end-to-end test. These changes and the accessibility changes below are source-only. The existing 0.11.0 downloads remain unchanged. No model escalation was needed for this work.

The user selected Terra and asked to continue sequentially. The source now provides accessible dialog titles and descriptions, live search result announcements, and current-page semantics for thumbnails. The production frontend build and desktop accessibility suite passed, including named command and Delete dialogs. Changes are source-only and have not been packaged into the 0.11.0 installer. Continue with the remaining 0.11 release gaps below. The user asked to conserve usage and use software tests only.

The user reset usage, selected Sol High and reported rapid usage consumption during parallel work. The agents finished their current independent modules and stopped. The new source is 0.11.0, with searchable native-content PDF/A independently validated, improved paragraph typography and RTL handling, stronger file grants and worker process controls, conservative redaction checks, near-viewport page component virtualization, and software print-area verification. Read docs/RELEASE-0.11.md first. Sol handled this work without an identified Astra dependency.

57 Python tests, ten frozen-worker tests, nine source desktop suites and dedicated reader and comparison/print suites passed. The 0.11.0 installer and portable build finished. Seven desktop suites passed from win-unpacked. The extracted ZIP and exact NSIS payload each passed ten worker checks and the desktop reader, editing and recovery workflow. Archive CRCs and release SHA-256 checksums were generated. See release/BUILD-0.11.txt and docs/results/0.11. Preserve prior installer and portable files. All tests are software-only at the user's request.

Next work: close the remaining original specification gaps listed in docs/RELEASE-0.11.md, with sequential tasks if usage remains a concern. Full hostile-file filesystem isolation, complex PDF editing and conversion fidelity deserve careful engineering and independent verification. Escalate to Astra only for a specific technical blocker. No physical printing or scanning. Windows 10 and install/uninstall need a suitable disposable Windows environment.

## 0.10.1 historical checkpoint

The 0.10.0 installer and portable ZIP are built and the archive verification/checksums are complete. The user had 10% usage remaining and authorized a focused follow-up. Source 0.10.1 contains two additional fixes. The existing installer and portable ZIP still contain 0.10.0.

- Continuous-view navigation preserves explicit page selection. The advanced Electron test now signs the final page in Continuous view, scrolls manually to the first page, and goes back to the last page. It passed, including independent position readback.
- OCR review now replaces words in the generated nonpainting search layer, preserves the original image, and permits optional TXT export. The seven recognition tests and OCR/security Electron suite passed. Corrections can share word boxes and do not edit pre-existing PDF text. The review dialog has new translations.
- Next session, continue the specification gaps and package 0.10.1 or a later version after rebuilding the frozen worker. No new installer or portable package was built for these two source fixes. Test logs are under qa/advanced11.log, qa/ocr-unit11.log and qa/ocr-app11.log.
- The user intends to use Sol High after their usage resets. Continue with that model and report any specific technical blocker that would benefit from Astra High.

The 0.10.0 app under release/win-unpacked passed all six recorded desktop suites. Check release/BUILD-0.10.txt for the prior packaging result.

Read docs/RELEASE-0.10.md first. The user asked to conserve remaining usage and specified software tests only. Never print on physical devices or acquire a scanner image as part of tests. No release was published.

- New integrations are in engine/forms.py, objects.py, office.py, archival.py, assistant.py, acquisition.py and pages.py. The optional runtimes are staged in vendor, then included automatically by electron-builder. Read README.md before reproducing the build.
- Use qa/unit10.log, qa/pages10.log, qa/worker10.log, qa/release-*.log and qa/package10.log for this version. Tests use synthetic documents and isolated profiles. Do not copy real profile data, certificate fixtures, scanner identifiers or passwords into reports.
- Start the next development pass with the open issues from the release report and the completed 0.10.1 fixes above. Rerun accessibility and security reviews and close remaining coverage gaps. Avoid overwriting prior versioned packages. Use tests/bundle.py only after updating documentation and packaging.

## 0.9.0 historical notes

This project was created locally in the user's phantom pdf folder. Keep the existing source and integration tests. No remote repository, publication, paid license, signing identity or external service was configured. The original task is in docs/SPEC.md. Read TASKS.md, BUGS.md and docs/FEATURES.md before claiming completion.

## Current state

- release contains the unsigned x64 NSIS setup program, portable ZIP, unpacked binary tree, source bundle and checksums. The compiled worker is under worker/AurexEngine. Python 3.14 is in .venv and npm dependencies in node_modules. Use npm.cmd from PowerShell.
- The latest 28 unit cases passed. The ten frozen worker cases passed on the actual extracted NSIS payload. Desktop workflows passed on unpacked binaries and extracted ZIP. Details and logs are in docs/VERIFICATION.md and docs/results. Screenshots are in docs/screenshots. qa and output are generated scratch directories. Do not include test profiles or test keys when redistributing.
- The release used the AGPL option for PyMuPDF. See docs/LICENSES.md for third-party obligations and unfinished review. Do not convert to a closed-source distribution without review.
- To run the source UI use npm.cmd start. The local worker is engine/main.py. See README.md for a clean build. npm.cmd run package does not rebuild the worker or collect licenses. If Python changes, run npm.cmd run worker and the full test suite before packaging. Rebuild notices from tests/notices.py whenever dependencies change.
- The real reader requires the sandboxed preload. App E2E scripts launch Electron from the project or use AUREX_APP to run a specified build. Use fresh qa profiles with --user-data-dir. Never point tests at a user's real profile, printer or identity certificate.
- The installer extraction can be repeated with 7-Zip, first opening the setup EXE then extracting the embedded app-64.7z. This verifies contents and permits testing the exact program without running an installer wizard or writing Windows file associations.
- Source packaging uses tests/bundle.py after the binaries and reports are ready. Verify ZIP CRCs and the release/SHA256SUMS.txt manifest after any changes.

## Continue development

1. Close outstanding coverage gaps on disposable Windows 10 and 11 machines. Exercise installation, repair and removal, native printer drivers, screen readers and system DPI changes. Add stress benchmarks on an 8 GB PC and bound the file snapshot cache.
2. Improve signed-file detection for malformed signature flags and assure isolation for especially untrusted documents. Review all file grants, recovery storage, hidden objects and external resources. Recheck redactions across nested graphics and duplicated image references.
3. Expand the text engine from span edits to paragraph reflow and glyph metrics. Add visual resize handles, page and object manipulation, advanced form validation, grouped radio fields and robust RTL text selection.
4. Address remaining translation gaps and validate all reader and editing workflows in each language. Make page placement accessible without a pointer. Add validated archival output and additional format engines only after obtaining suitable libraries and tests. Separate optional AI from all local core operations.

## Known test conventions

- Test inputs may include names such as read123 and owner123. They are synthetic only.
- The compare harness requires qa/edited.pdf generated by tests.test_editing. The generic app workflow writes qa/ui-edited.pdf to keep its fixture separate.
- A pypdf readback of text written with Windows fonts can use nonbreaking spaces. Normalize Unicode or whitespace for semantic checks. The Poppler build on this host emitted a missing Symbol display-font warning for a report with form controls. The inspected page showed the requested content.
- The corrupt-file test deliberately logs an invalid PDF structure message. Do not count it as a pass if it becomes an uncaught renderer exception.
- Do not use the scratch qa/pack preflight installer for distribution. Only release artifacts match the final UI and worker.
## 0.15.0 GitHub release

Public repository https://github.com/yazan1806/aurex-pdf. Published v0.15.0 at 893c6b6. The packaged desktop suite, archive tests, public PowerShell download and SHA-256 verification passed. The live update check returned up to date. The wizard and a real upgrade to a later version remain untested. See qa/package22.log, qa/publish22.log and qa/updates22.log. For the next release follow README.md and use the same signing account. The original 0.14.0 build is retained.

