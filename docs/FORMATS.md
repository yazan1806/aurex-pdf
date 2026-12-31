# Offline conversion add-ons

Aurex can create image-only PDF/A-2b files with its built-in engine. A local veraPDF installation enables independent validation and an additional option to preserve text and graphics. The older DOC, XLS and PPT formats require LibreOffice. Neither add-on requires an account. Provision the files before going offline.

## Installing on Windows x64

1. Close Aurex. Locate the folder containing `Aurex PDF.exe`. The portable version has a `resources` directory next to that file.
2. Place the optional engines in the following locations. Keep the LibreOffice directory tree intact. If an add-on archive includes the `resources` folder, extract that folder alongside the application. Avoid a second nested `resources` directory.
3. For validation, provide Java 17 or later. Either set `JAVA_HOME` to the root of your Java installation or place its runtime tree in `resources\validator\runtime`. The app also checks common JDK folders under Program Files. A Java runtime is separate from the validator JAR.
4. Restart Aurex. Open a PDF, choose **Convert → Convert PDF** and inspect the output list. The DOC, XLS and PPT choices appear when the Office executable is found. Choose PDF/A-2b to see whether verification is available.

| Component | Relative path from the application folder |
| --- | --- |
| LibreOffice | `resources\office\program\soffice.com` |
| veraPDF CLI | `resources\validator\verapdf.jar` |
| Optional local Java runtime | `resources\validator\runtime\bin\java.exe` |

An existing system installation under `Program Files\LibreOffice` is supported. Preserve the accompanying license files. Only install software and runtime files from a trusted source. Check paths again after updating the application.

## Using the formats

- Scanned ruled tables with OCR text can be recognized by matching horizontal and vertical raster grid lines. Spreadsheet export assigns words to their cells, including empty cells. The detection is limited to continuous, near-axis-aligned grids with sufficiently visible lines.

- **Archive content → Preserve text and graphics** keeps page text, graphics and images, and allows optional OCR on image scans. Standard fonts may be substituted and embedded. Forms and annotations are flattened. Links and digital signatures become inactive. Hidden or cropped content may remain. This is unsuitable for sanitization. Layered or noncompliant files can fail. The app always requires a successful veraPDF check in this mode. If it fails, choose **Image only** explicitly to make a flattened visual archive.

- **PDF/A-2b, preserve text and graphics** rebuilds the native page contents and validates them with local veraPDF. OCR can be enabled for scanned pages. Annotations and widgets are flattened. Catalog actions, interactive behavior and digital signatures do not carry over. Unsupported fonts, layers or other content can cause validation to fail. The output is saved only after a pass.
- **PDF/A-2b, image only** creates a flattened RGB page image with an embedded sRGB profile and archival identification. Select 72–600 DPI. Very large pages are downsampled and the completion screen reports that change. Visually check the result. Search, selectable text, interactive fields, links and certificate signatures do not carry over. Keep the original file. This is unsuitable for a searchable or tagged archive.
- **Validation** runs locally before saving when both Java and the CLI are found. A failing check aborts the export. If the validator is missing, Aurex labels the result unverified. Confirm the conversion result explicitly before treating it as validated.
- **DOC, XLS, PPT** exports reconstruct editable content in modern Office format, then use the corresponding LibreOffice 97–2003 binary filter. XLS exports detected tables. Compare row and column values, fonts and pagination with the original. Older formats have stricter size and styling limits.
- **Create PDF** accepts genuine Office 97–2003 compound files. The optional LibreOffice rendering checkbox is available for modern Word, Excel, PowerPoint and OpenDocument inputs. It can improve layout when matching fonts are installed. The built-in modern format importer remains available.
- LibreOffice rendering is selected by default for modern Office files when installed. Modern containers with external resource links or macro files are refused before rendering. Word layout export preserves image dimensions within page bounds and handles paragraph direction from the first strong character. Complex document fidelity remains dependent on the input.
- LibreOffice runs headlessly with a fresh temporary profile and macro restrictions. Temporary copies are created on this PC. Use trusted documents only. The profile does not provide an OS sandbox, and abnormal termination may leave temporary files. Password prompts, macro execution and exact reproduction of all Office features are unsupported.

## Reproducing in a source checkout

Use the repository Python environment from PowerShell. The staging script downloads the pinned Windows x64 MSI and validator archive only when absent from the local cache. It verifies the SHA-256 digests, expands LibreOffice as an administrative image and extracts the CLI JAR. Existing Office trees are preserved. For an offline build, prepopulate `qa` with `LibreOffice-26.8.3.msi` and `vera-1.30.4.zip`. URLs and expected digests are in [the staging script](../engine/fetch_formats.py).

```powershell
.\.venv\Scripts\python.exe engine\fetch_formats.py
.\.venv\Scripts\python.exe tests\samples.py
.\.venv\Scripts\python.exe -X utf8 -m unittest tests.test_formats -v
npm.cmd run build
node tests\formats-app.cjs
```

Use `--only office` or `--only validator` for one component. The default destination is `vendor`. Copy the staged `office` and `validator` folders into `resources` to use them in the desktop build. To test that build, set `AUREX_APP` to the absolute path of the executable before running the Electron test. The tests report unavailable engines separately.

## Observed results

The Windows development tests used LibreOffice 26.8.3, veraPDF 1.30.4 and Java 17. All five focused tests passed. The validator accepted a generated three-page archive and rejected the unconverted input. Independent PDF readback checked the metadata, single RGB image per page, page order selection and removal of form interactivity. DOC, XLS and PPT files had compound-document headers. After conversion back to PDF, an independent reader recovered the test table and the expected prose where applicable. These checks cover the synthetic samples. They do not establish fidelity for arbitrary documents.

The source desktop test exported and validated a two-page archive. It converted a report page to DOC, converted the DOC back to PDF and reopened the result. The illustration and heading remained visible. Spacing and page dimensions changed in editable mode. Screenshots are written to `output\playwright\formats`.
