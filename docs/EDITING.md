# PDF editing and comparison

## How edits work

The Electron shell invokes a local worker. Each editing operation starts from a newly opened, authenticated revision. Geometry passed to `engine/editing.py` uses PDF points relative to the unrotated crop rectangle, with the origin at top left. Page numbers in the interface start at one. Arrays passed to the worker start at zero. Never reuse an object identifier after committing a revision.

The worker writes a separate PDF, removing orphaned objects and compressing streams. If an operation fails, the caller discards the mutated document. The original file and earlier revisions can still contain removed material. Saving the final copy does not erase backups, local recovery data or other files.

### Text, images and markup

- **Edit PDF** targets a text span. MuPDF removes the original glyphs with no fill while preserving images and line art. It then lays out escaped text with the selected local font and writes real PDF text. Clear a selected span to delete it. The selected rectangle, target dimensions and font size matter. The engine can shrink text to keep it inside its box.
- **Find and replace** searches a single line at a time using extracted glyphs, Unicode normalization and case folding. It can match across font runs and avoids replacing part of a ligature. It refuses rotated, vertical and visually interleaved matches when they cannot be edited safely. Embedded fonts are replaced with a chosen locally installed font. Check complex-script output before saving. There is no paragraph reflow across pages.
- The editor supports French and Arabic text using MuPDF shaping. Some fonts produce presentation forms or nonbreaking spaces during extraction. The tests normalize these with Unicode NFKC. Font substitutions can affect layout. Manually verify unusual scripts and mixed writing directions.
- **Edit image** affects the whole PDF image resource, including repeated uses. Inline images cannot be replaced individually. Deletion replaces a resource with a transparent pixel. Replacement keeps the original object transform. The insert operation can resize to fit the drawn rectangle, apply transparency, mirror, rotate or remove near-white background pixels.
- Highlights, geometric markup, notes and ink use PDF annotations. Typed and drawn signatures place visual content on the page. These marks provide no certificate verification.
- Form fields are AcroForm widgets. Date entry is a text field with a length hint, without scripting or calendar validation. Dynamic XFA and calculation scripts are unsupported. Signature fields are distinct from drawn signatures. Flattening makes widgets non-interactive.

### Organizing and compressing pages

Dragging pages or applying a range changes the in-memory working revision. The engine moves pages with form fields separately to retain the catalog field tree. A page with interactive widgets must be flattened before duplication. Crop changes the visible bounds only. Content outside those bounds may be recovered. Complex document-level structures, field calculations, tags and named destinations may not survive page manipulations intact.

Maximum quality preserves images unless overrides are supplied. Balanced targets 160 DPI and JPEG quality 82. Maximum compression targets 96 DPI and quality 59. Compression can enlarge an already optimized file. Compare the output before retaining it. No strict size target is guaranteed.

### Redaction

A marked rectangle invokes MuPDF text removal, pixel redaction and intersecting line-art removal. The engine also removes intersecting widgets and annotations. The writer must save to a new file with garbage collection, never incrementally. This operation is scoped to the page and region. It does not search for copies elsewhere in the PDF, attachments, earlier revisions, metadata, bookmarks, tags or backups. Shared images may remain where they are referenced elsewhere. Vector objects that intersect a region can be removed in their entirety. For sensitive material inspect the exported copy with independent tools before sharing. The included checks cover test fixtures, not a general security certification.

### Comparison and printing

The comparison worker aligns unchanged pages using raster fingerprints, then compares lines and image digests on unmatched pairs. A changed appearance with no matching text or image difference is identified at page level. This method can miss invisible, very small or metadata-only changes. When an entire block of pages changes, pairing follows document order. The side-by-side view uses a shared scroll area. Export creates a PDF of highlighted page previews and counts. Keep both inputs unchanged until the report is exported because the worker reopens them.

Printing renders the requested pages with PDF.js using print intent, at up to the selected resolution, before invoking the desktop print dialog. Raster dimensions are bounded to control memory. Very large jobs can consume substantial memory. The OS printer driver controls available paper and device options. Printing retains no searchable PDF text layer.

## Verification

Run the following PowerShell commands in the repository after installing dependencies.

```powershell
.\.venv\Scripts\python tests\samples.py
.\.venv\Scripts\python -X utf8 -m unittest tests.test_comparison tests.test_editing -v
npm.cmd run build
node tests\compare.cjs
```

The Python checks passed 12 of 12 cases in 2.021 seconds on the development machine. See `qa/editing.log`. They generated and reopened working files, checked content and annotation types independently with pypdf and checked saved object streams with pikepdf. The redaction test checked the original text at the object level, checked for an unmodified image digest, inspected the RGB values of a redacted image and validated the final rendered black mark. The form tests checked both the catalog field tree and widget appearances. The report tests compared inserted pages, changed text, changed images and a visual-only change. The original three-page example, edited page and exported report were rendered and visually inspected. These are engine tests. Coverage of the user interface and independent physical printing is separate.

The sample PDFs generated in `qa/samples` include a bilingual report with an additional Arabic heading, a 600-page monitoring log, a scanned page, a table, an encrypted sample with demonstration passwords `read123` and `owner123`, a redaction fixture and a deliberately damaged file. They contain synthetic content.

