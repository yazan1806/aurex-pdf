# Conversion engine

All transformations run in the local worker. Office applications and network access are unnecessary.

| Direction | Formats and implementation |
| --- | --- |
| PDF to editable documents | DOCX with editable paragraphs, images and tables. PPTX with text objects and table elements. XLSX, ODS and CSV from detected rows and cells. ODT, HTML, RTF, TXT, Markdown and EPUB. |
| PDF to images | PNG, JPEG, BMP, WebP, TIFF and SVG. Multiple pages are packaged in ZIP for single-image formats or combined into one TIFF. Separate ZIP mode extracts raster image resources. |
| To PDF | DOCX, XLSX, PPTX, ODT, ODS, ODP, SVG, EPUB, common raster images, HTML, Markdown, CSV, TXT and RTF. Some formats use MuPDF's native reader. Others use a local HTML layout pipeline, Pillow or Python Office libraries. |

The DOCX writer offers editable content, layout-oriented and text-only modes. A fixed-layout PDF has no reliable native record of paragraphs, reading order or tables. This engine uses positions and line and table heuristics. The layout mode attempts reconstruction. It can change spacing, headers, columns, styles, text flow, ligatures, charts and pagination. Scans require recognition. The OCR conversion option skips pages with an existing text layer. Use dedicated OCR for manual review.

Legacy binary DOC, XLS and PPT, PDF/A generation or validation, exact Office rendering and a complete Office feature model are absent. Complex files should be checked in their target applications. Formularies, macros, animations, embedded objects, formulas and linked resources are not generally preserved. Do not interpret converted spreadsheets as recalculated workbooks.

The conversion UI stages files before publication. Batch processing preserves completed files if an input fails. It records local conversion paths, timestamps and sizes. Cancel stops the active worker. The next command starts another. Removing history leaves exported files in place. The worker tests check Office structure with independent readers and parse image, archive and XML outputs. See VERIFICATION.md.
