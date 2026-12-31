# Engineering log

## 0.14.0

- Fixed a merge permission bypass for an owner-protected PDF with an empty user password.
- Added SVG, EPUB and modern Office external-resource preflight. Unsupported linked resources are rejected before native rendering.
- Fixed word-boundary and Unicode find-and-replace across font spans, preserving surrounding test text and refusing unsafe rotated geometry.
- Corrected Word layout image sizing and paragraph base direction.
- Added destination fingerprints, input staging and source checks, recovery cache cleanup and a single-instance lock. Independent desktop tests verified destination-race protection, crash recovery and forwarding a second launch.

- The 0.12.0 portable desktop regression found that keyboard shortcuts were blocked when a range control retained focus after a dialog. Source 0.12.1 treats range controls separately from text editing fields and leaves arrow keys to the slider. Source, portable and extracted installer-payload desktop tests passed.

- Command search matched the word “password” as a PDF-to-Word request. Matching now uses word boundaries and trims input. The desktop accessibility suite passed.

- Forms with multiple unnamed ancestors could resolve validation and properties against the wrong dictionary. Field ownership now traverses unnamed ancestors and rejects cycles. Unit and existing desktop form workflows passed.

- Resolved comments could not be reopened through the interface. Source now supports reopening and prompts for reply text. Engine regression passed. Dedicated desktop coverage remains open.

- Accessibility source update after 0.11.0 gives dialogs accessible names and descriptions, announces search results, and identifies the current thumbnail. The desktop accessibility suite passed. Manual screen-reader testing remains outstanding.

## 0.11.0

- Fixed print-area failure caused by the removed PDF.js viewport rectangle API. The software print backend independently verified the crop and page range.
- Reduced expensive page component mounting in large documents. The 600-page regression observed two mounted document pages and six thumbnails at the end.
- Hardened signature detection and redaction handling for reused artwork. Added process-tree limits and cleanup. Worker filesystem access is still the signed-in user's access.
- Improved native-content PDF/A validation and RTL paragraph handling. Some complex documents will require fallback or manual review.

## 0.10.1 source fixes

- Continuous mode could select the preceding page when the last sheet reached the bottom of the viewport. Explicit navigation now remains selected until manual scrolling or choosing a different sheet. The regression test verified the final-page signature and manual scrolling.
- OCR corrections previously changed TXT only. The worker now tags the generated invisible Form XObject and rewrites that layer using original word positions. Independent extractors confirmed corrected text and removal of replaced words. Rendered pixels were unchanged in the unit check. Inserted words share nearby positions. New source builds only until packaging is repeated.

## 0.10.0

- Fixed object resize handle typing and overlapping selection blocking objects underneath.
- Fixed grouped radio selection and Unicode radio captions. Form detection now excludes existing annotations.
- Fixed fractional millimetre resize failing when a redundant CropBox rounded just beyond the MediaBox. Verified a 180 × 240 mm resize with form readback.
- Windows reported a sharing violation during an in-place save after copying pages. Worker now collects unreachable PDF references before signalling completion. Retest status is in the release report.
- Known limits include image-only archival output, incomplete translation coverage, large local runtime files, and inaccurate local model answers. OCR review still corrects the TXT export only.
- Environment — Python launcher listed a missing 3.11 runtime on F:. Created project environment using installed 3.14 x64, verified imports.

## Reproduced and resolved

- PDF.js 6 removed convertToViewportRectangle. A link on the report caused the workspace to disappear. Map both corners with convertToViewportPoint. Reopened the report and verified reader, field and comparison views.
- PDF.js exposes permissions as a Set and disposal through loadingTask. Updated reader and print paths. Failed password cancellation previously displayed the worker password error after dismissal. Cancel now terminates the pending load and the retry test passes.
- An unsigned document returned a negative MuPDF signature flag. Masking the negative value produced a false warning. Require a positive signature flag before applying the mask. Confirmed both unsigned OCR and a signed document warning.
- Shutdown cleanup could remove the manifest on a forced application exit. Preserve the active recovery manifest and its PDF. Verified recovery after a forced exit in the exported application.
- A signature pad nested in an HTML label activated Clear when a stroke ended. Separated the canvas from label activation and cropped unused margins. The UI test drew a mark and independently checked an additional embedded image in the saved document.
- Standard page selection could discard the AcroForm field tree. The page engine now handles interactive documents through explicit moves and widget removal. Tests check catalog values, appearances, reorder and flatten.
- Search originally selected an entire line and counted one result per page. It now navigates and marks individual matches within extracted text runs.
- Image crop bounds are checked before creation. Moving a shared resource is refused to avoid changing other copies. PNG extraction and moving a unique image passed independent checks.
- Added a destination-conflict test for external modification after opening. A second process changing the PDF blocked the ordinary save and left the externally modified file unchanged.
- Windows launcher metadata contained a path-specific tesserocr wheel reference. Pinned 2.13.0 in requirements.txt and verified the downloaded Windows x64 CPython 3.14 wheel had the same digest.

## Open issues

- Nonbreaking spaces, missing Unicode mappings and Arabic presentation forms affect text extraction and matching. Text replacement can change metrics. Compare content and appearance before release.
- At high scale, some controls require scrolling. Several advanced messages fall back to English. Keyboard-only placement and screen reader behavior need dedicated testing.
- File conflict checks use size and modification time. They cannot detect all external changes. Multiple windows can update recent-history preferences independently.
- Working files and local history can retain sensitive information. Abrupt termination may leave unused revision files. Closing a tab is not secure erasure. Some structured or shared content can remain elsewhere after regional redaction.
- Whole-document search and printing, every full-file undo snapshot, and placeholders for all pages can use substantial resources. Large scanned books and low-memory machines need load tests.
- See docs/FEATURES.md for unimplemented requirements. The release executables are unsigned.
## 0.15.0

- The welcome screen has no document ribbon. The update test now uses Ctrl+K from the welcome screen.
- Windows publisher verification requires an Authenticode certificate. The in-app update signature protects the download independently.

