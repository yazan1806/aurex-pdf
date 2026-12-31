# Aurex PDF 0.9.0 feature coverage

This is the historical 0.9.0 baseline. See the [0.10.0 release report](RELEASE-0.10.md) for updated coverage and remaining limitations.

The reference is [the complete specification](SPEC.md). This is a tested Windows preview. The full commercial feature set is incomplete. “Verified” applies to the named paths and sample files. A feature outside those checks should be treated as unverified. No production, legal, archival, trust or accessibility certification is implied.

## Implemented and exercised

| Area | Observed behavior |
| --- | --- |
| Desktop | Windows 11 x64 launch from the extracted portable ZIP and the extracted NSIS payload. Offline local worker. Original icon, native windows, multi-document tabs, Ctrl+Tab, close, save as and reopen. |
| Reading | Rendered the report, image scan, forms and 600-page file. Jumped to the last page. Search returned individual highlighted matches. Opened an encrypted PDF, handled a wrong password and cancellation, rejected corrupt input. |
| Text editing | A real run was removed and replacement text saved, extracted and reopened. Tested adding text to a new file, French and Arabic content and engine-level find and replace. Undo and redo, session revisions and recovery after forced exit were exercised. |
| Images and decoration | Engine checks cover image changes, movement, extraction, rotation, cropping, opacity, headers, footers, watermark, numbering, QR output and links. Shared image resources have restrictions. |
| Organization | Rotated, merged, split by ranges and reopened results. Page selection, extraction and form-preserving reordering have engine coverage. |
| Compression | Verified three engine presets and measured output sizes. Tested UI before/after comparison and Cancel restoring the prior version. |
| Comments | Created and saved standard annotations, opened the comments list and independently inspected a highlight. Unit tests cover annotation types, replies, resolution and deletion. |
| Forms and signing | Filled text and checkboxes in the UI and checked AcroForm values. Engine tests cover field construction and flattening. Drew and placed a signature. Created and checked a separate PKCS#12 digital signature. Warned before a change to a signed document. |
| OCR | Searchable PDF and corrected text export exercised in the app. Test suite exercised seven models, rotation and recognition preprocessing. Tested conversion of a scan into actual DOCX paragraphs. |
| Protection | Checked AES-256 output, passwords, restrictions, authorized removal and raster sanitization. Inspected selected redactions in text, object streams and image pixels. Tested original-file protection and external modification guard. |
| Conversion | Verified DOCX paragraphs, table cells and images, XLSX typed cells and PPTX text and tables. Tested Word import, JPEG ZIP, batch PNG and history. Additional worker-level import/export readbacks are listed in [verification](VERIFICATION.md). |
| Comparison | Verified text and image changes, inserted pages and visual-only changes in worker tests. Exercised synchronized display, navigation and report export via the desktop harness. |
| Access | Switched UI modes, languages and themes. Checked Arabic direction, scaling, keyboard shortcuts, command search and cancellation. Ran axe on three states. |
| Print pipeline | Prepared a custom page range in the UI, sent it to Chromium's PDF print backend and reopened two nonblank pages. No physical print was sent. |

## Partial capabilities

- **Editing fidelity** — operations target text runs and embedded bitmap resources. Text can shrink and fonts may be substituted. No complete paragraph reflow, full typographic metrics, character spacing control or guaranteed RTL round-trip. Image position and crop use numeric fields and page rectangles. Reused graphics, masks and nested objects may limit editing.
- **Reading** — virtual canvas rendering retains DOM slots for all pages. Large documents still load their full bytes and can be memory intensive. Very high zoom uses capped raster resolution. Text search is per extracted run. Words spanning runs may be missed. PDF language is not continuously detected. Attachment and layer panels are listings.
- **Navigation and tools** — ctrl-based command matching is local, rule-based and strongest for English. Favorites, a subset of shortcut bindings and mode changes are supported. Some long ribbons require horizontal scrolling. Professional mode shares most tools with Standard.
- **Organization** — thumbnail grid and working revisions provide a preview. Splitting exports directly. Inserting a file supports exchange between saved documents. Cross-tab page dragging, arbitrary page resizing and multi-page drag groups are absent. Blank detection is conservative.
- **Annotations** — PDF comments are compatible on the fixtures. Measurement reports point-to-point distance. Author, width, opacity and colors vary by tool. Reply and resolution display, custom stamp collections, advanced callouts, editing existing markup and sorting are limited.
- **Form design** — supported field types are text, multiline, checkbox, dropdown, list, date-like text and signatures. Existing radio buttons have a fill path. No new radio groups, pushbutton designer, automatic detection, comprehensive validation, calculation scripts or tab-order editor. Visual signatures are placed as text or images. There is no signature library.
- **OCR and comparison** — automatic script selection is approximate. Deskew and filtering operate on recognition inputs. Manual correction changes exported TXT only. A side-by-side comparison focuses on page pairs containing changes. Layout changes and image-only changes can be coarse.
- **Conversion** — local reconstruction can alter complex Office layouts, fonts, hyperlinks, page structure and formulas. Tables and columns are inferred. Some formats only support one output mode. No reliable remaining-time estimate. Batch failures can leave completed outputs. No target-size compression loop or explicit linearization.
- **Security and persistence** — local worker separation is not OS-level containment. Redaction applies to the selected region. Sensitive patterns are advisory. Other copies, previews, recovery files, metadata and backups may retain information. Local version history is session-only. Recovery tracks committed revisions rather than partially completed interactions. Preferences are stored in JSON. No credential vault, qualified signature or live revocation service.
- **Accessibility and languages** — seven interface languages with an Arabic RTL layout and English fallback. Not all dialogs, errors, option values, tooltips and help text are translated. Simple mode enlarges the primary controls. Complete 48-pixel targets, a specialist dyslexia font, keyboard-only placement, all screen readers and WCAG 2.2 AA conformance have not been established.

## Implemented paths without full verification

Native setup, uninstallation and registration, Windows 10, real Windows system DPI changes, hardware printing, link launching, installed local speech voices, saved-file association, external drag/drop, separate-window conflicts, layer listings and attachment listings, all shortcut remappings, typed or uploaded signature styling, very high zoom, batch interruption, bookmark split, ODP input and rare PDF encodings still need targeted user acceptance testing. Testing on devices with 8 GB of memory and thousands of image-heavy pages is pending.

## Missing

Legacy binary DOC/XLS/PPT import and export, PDF/A generation and validation, comprehensive vector object and group manipulation, snapping, measurement rulers, full scanner acquisition, optional AI features, a full print selection editor, automated semantic form recognition and complete commercial editor parity are not delivered. Missing features have no placeholder controls.
