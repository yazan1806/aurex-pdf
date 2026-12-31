You are a senior software architect, full-stack developer, UI/UX designer,
and PDF processing engineer.

Build a complete, production-quality PDF management application called
"Aurex PDF" that competes with Foxit PhantomPDF, Adobe Acrobat Pro,
and PDF-XChange Editor.

The application must be fully functional, visually polished, fast,
accessible, and intuitive enough for both elderly users and younger
generations.

This must be a REAL working application, not a visual prototype,
static mockup, or demonstration.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
1. DESIGN PHILOSOPHY
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Create an original visual identity inspired by the usability of
Foxit PhantomPDF, Microsoft Office, Adobe Acrobat, and modern Windows 11
applications.

The application should feel like premium commercial software worth
€150–€250.

Design requirements:

- Modern, clean, professional interface.
- White and light grey backgrounds.
- Deep navy blue primary color.
- Vibrant blue accent color.
- Carefully designed SVG icons.
- Subtle shadows and rounded corners.
- Clear visual hierarchy.
- Smooth and subtle animations.
- High-quality typography using Inter or Segoe UI.
- Consistent spacing and alignment.
- Professional loading indicators.
- Beautiful empty states.
- Light mode, dark mode and high-contrast mode.
- Responsive layout.
- No excessive gradients.
- No unnecessary decorative elements.
- No generic AI-generated dashboard appearance.
- No advertisements or subscription pop-ups.

Every feature must be easy to discover without requiring a tutorial.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
2. APPLICATION LAYOUT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Create a professional desktop-style workspace.

TOP TITLE BAR:

- Application logo and name.
- Current document filename.
- Save status indicator.
- Undo and redo.
- Quick save.
- Search.
- Settings.
- Window controls in the desktop version.

DOCUMENT TABS:

- Open multiple PDFs simultaneously.
- Drag and reorder tabs.
- Close individual documents.
- Reopen recently closed documents.
- Display unsaved changes.
- Open files in separate windows.

RIBBON TOOLBAR:

Create a Microsoft Office-style ribbon with the following tabs:

- File
- Home
- View
- Edit
- Convert
- Comment
- Organize
- Fill & Sign
- Protect
- Forms
- OCR
- Compare
- Help

Each tab must display relevant tools with recognizable icons and
clear text labels.

Allow users to collapse the ribbon and customize their favorite tools.

LEFT SIDEBAR:

- Page thumbnails.
- Bookmarks.
- Document outline.
- Attachments.
- Layers.
- Comments.
- Search results.

CENTER WORKSPACE:

- High-quality PDF rendering.
- Realistic white document pages.
- Subtle document shadows.
- Neutral grey workspace.
- Smooth scrolling.
- Adjustable zoom.
- Drag-and-drop file support.

RIGHT SIDEBAR:

Context-sensitive properties panel containing relevant settings for
the selected text, image, annotation, form field or object.

BOTTOM STATUS BAR:

- Current page and total pages.
- Page dimensions.
- Zoom percentage and slider.
- View modes.
- Document language.
- Processing status.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
3. HOME SCREEN
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Create a polished welcome screen with the following quick actions:

- Open PDF
- Create PDF
- Edit PDF
- PDF to Word
- Word to PDF
- Merge PDFs
- Split PDF
- Compress PDF
- Sign PDF
- Scan & OCR
- Protect PDF
- Organize Pages

Include:

- Recent documents with previews.
- Favorite documents.
- Recently used tools.
- Large drag-and-drop upload area.
- Search and filter.
- List and grid views.
- Clear recent history.
- Local file browsing.

The user must be able to access the most common features in one
or two clicks.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
4. PDF READER
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Implement a complete PDF reading experience.

- Open local PDF files.
- Open password-protected PDFs with the correct password.
- High-resolution rendering.
- Smooth scrolling.
- Text selection and copying where permitted.
- Search within documents.
- Case-sensitive search.
- Whole-word search.
- Highlight all search results.
- Navigate between search results.
- Page navigation.
- Jump to a specific page.
- Zoom from 10% to 6400%.
- Fit width.
- Fit height.
- Fit page.
- Actual size.
- Single-page view.
- Continuous scrolling.
- Two-page view.
- Book view.
- Full-screen mode.
- Presentation mode.
- Rotate document view.
- Read aloud with adjustable speed.
- Automatic scrolling.
- Bookmarks.
- Remember last reading position.
- Print with full configuration.
- Print selection and custom page ranges.
- Support internal and external hyperlinks.

Optimize performance for documents containing thousands of pages
using virtualized rendering and intelligent caching.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
5. TRUE PDF EDITING
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Implement real PDF content editing comparable to professional
commercial PDF editors.

TEXT EDITING:

- Click existing text to edit it directly.
- Detect existing text blocks and paragraphs.
- Add, delete and replace text.
- Preserve existing formatting whenever possible.
- Change font family.
- Change font size.
- Bold, italic, underline and strikethrough.
- Text color.
- Background color.
- Text alignment.
- Line spacing.
- Character spacing.
- Paragraph spacing.
- Move and resize text boxes.
- Superscript and subscript.
- Find and replace.
- Spell checking.
- Support Unicode.
- Support Arabic and right-to-left text.
- Support French and English.

Do not simulate existing text editing by simply covering text with
white rectangles and drawing new text on top.

Modify the actual PDF content using a suitable PDF processing engine.

If a font is unavailable or a document cannot be edited faithfully,
provide a clear warning and a font substitution option.

IMAGE EDITING:

- Insert images.
- Replace existing images.
- Extract images.
- Delete images.
- Resize using handles.
- Maintain aspect ratio.
- Crop.
- Rotate.
- Flip.
- Adjust opacity.
- Move freely.
- Change object stacking order.

OBJECT EDITING:

- Select individual PDF objects.
- Move objects.
- Resize objects.
- Duplicate objects.
- Group and ungroup supported objects.
- Align and distribute objects.
- Snap to guides.
- Display measurement rulers.
- Support keyboard arrow positioning.

DOCUMENT ELEMENTS:

- Headers and footers.
- Page numbers.
- Watermarks.
- Backgrounds.
- Hyperlinks.
- QR codes.
- Bookmarks.
- Bates numbering.
- Custom stamps.

Implement a reliable revision history with undo and redo.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
6. DOCUMENT CONVERSION ENGINE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Create a powerful file conversion center.

PDF TO:

- Microsoft Word (.docx, .doc)
- Microsoft Excel (.xlsx, .xls)
- Microsoft PowerPoint (.pptx, .ppt)
- OpenDocument Text (.odt)
- OpenDocument Spreadsheet (.ods)
- PNG
- JPG / JPEG
- TIFF
- BMP
- WebP
- SVG
- HTML
- Plain Text (.txt)
- Rich Text Format (.rtf)
- CSV
- Markdown (.md)
- EPUB
- PDF/A

CONVERT TO PDF FROM:

- Word
- Excel
- PowerPoint
- OpenDocument files
- JPG / JPEG
- PNG
- TIFF
- BMP
- WebP
- SVG
- HTML
- TXT
- RTF
- Markdown
- CSV
- EPUB
- Scanned documents

CONVERSION REQUIREMENTS:

- Preserve layout as accurately as possible.
- Preserve tables.
- Preserve images.
- Preserve fonts where licensing and availability permit.
- Preserve hyperlinks.
- Preserve page structure.
- Preserve headers and footers.
- Detect columns and paragraphs.
- Recognize scanned documents automatically.
- Support selectable page ranges.
- Support batch conversion.
- Support drag-and-drop conversion.
- Choose output destination.
- Choose image resolution and quality.
- Display real conversion progress.
- Show estimated remaining time when available.
- Allow cancellation.
- Open converted files.
- Provide conversion history.
- Allow ZIP downloads for multiple files.

PDF to Word must produce genuinely editable text and document
elements, not screenshots pasted into a Word document.

PDF to Excel must detect tables and preserve rows and columns.

PDF to PowerPoint should reconstruct editable elements where possible.

Provide selectable conversion modes:

- Preserve original layout.
- Prioritize editable content.
- Extract text only.
- Extract images only.
- Extract tables only.

Explain any unavoidable conversion limitations honestly.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
7. ORGANIZE PDF PAGES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Create a dedicated visual page organization workspace.

- Display all pages as adjustable thumbnails.
- Drag and drop to reorder pages.
- Select multiple pages using Ctrl and Shift.
- Merge multiple PDFs.
- Split PDFs by page ranges.
- Split every specified number of pages.
- Split by bookmarks.
- Extract selected pages.
- Delete pages.
- Duplicate pages.
- Insert blank pages.
- Insert pages from another PDF.
- Insert images as pages.
- Replace pages.
- Rotate individual or multiple pages.
- Crop pages.
- Resize pages.
- Change page orientation.
- Reverse page order.
- Detect blank pages.
- Remove blank pages with confirmation.
- Rearrange pages between documents.

All operations must provide a visual preview before final export.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
8. ANNOTATIONS AND COMMENTS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Include professional annotation tools:

- Highlight.
- Underline.
- Strikethrough.
- Squiggly underline.
- Sticky notes.
- Text boxes.
- Callouts.
- Freehand drawing.
- Pencil.
- Eraser for annotations.
- Lines.
- Arrows.
- Rectangles.
- Circles.
- Polygons.
- Custom stamps.
- Measurement tools.

Allow customization of:

- Color.
- Thickness.
- Opacity.
- Font.
- Author name.
- Creation date display.

Include a comments panel with:

- Search.
- Sorting.
- Filtering.
- Replies.
- Resolve comments.
- Delete comments.
- Export comment summaries.

Save annotations as standard PDF annotations so that they remain
compatible with other PDF applications.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
9. FILL AND SIGN
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Implement:

- Fill existing PDF forms.
- Add text to non-interactive forms.
- Checkmarks.
- Cross marks.
- Radio buttons.
- Checkboxes.
- Date fields.
- Initials.
- Draw signatures using mouse or touchscreen.
- Type signatures using multiple signature fonts.
- Upload signature images.
- Remove signature image backgrounds.
- Resize and position signatures.
- Save signatures locally with explicit consent.
- Certificate-based digital signatures.
- Digital signature validation.

Clearly distinguish visual electronic signatures from
cryptographically verified digital signatures.

Warn users before modifications that could invalidate existing
digital signatures.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
10. OCR AND SCANNED DOCUMENTS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Integrate a real OCR engine.

- Recognize scanned PDF documents.
- Convert scanned pages into searchable PDFs.
- Extract editable text.
- Preserve original scanned appearance when requested.
- Automatic language detection where supported.
- Multi-language recognition.
- Automatic page rotation.
- Deskew scanned documents.
- Remove background noise.
- Improve contrast.
- Detect tables.
- Batch OCR.
- Display recognition confidence when available.
- Allow manual correction.

Required OCR languages:

- English
- French
- Arabic
- Dutch
- German
- Spanish
- Italian

Additional language packs should be installable.

Provide a side-by-side comparison between the scanned document
and recognized text.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
11. PDF COMPRESSION
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Create a dedicated compression tool with three presets:

- Maximum quality.
- Balanced.
- Maximum compression.

Advanced options:

- Image resolution.
- Image compression quality.
- Downsampling.
- Remove unnecessary metadata.
- Remove duplicate resources.
- Remove unused objects.
- Optimize for web viewing.
- Target file size where achievable.

Display:

- Original file size.
- Estimated compressed size.
- Actual compressed size.
- Percentage saved.
- Before and after visual comparison.

Never silently overwrite the original document.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
12. SECURITY AND PRIVACY
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Implement:

- Password protection.
- AES-256 encryption using established libraries.
- PDF permission settings.
- Authorized password removal using the correct password.
- Restrict printing.
- Restrict copying.
- Restrict editing.
- Document metadata management.
- Permanent redaction.
- Sensitive information detection.
- Remove hidden information.
- Document sanitization.

Redaction must permanently remove the underlying content,
including affected text and images.

A black rectangle placed over existing text is NOT sufficient.

Process documents locally by default.

Never upload private documents to external servers without clear,
explicit user consent.

Disable embedded JavaScript execution by default.

Validate untrusted files and isolate document processing.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
13. PDF COMPARISON
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Allow users to compare two versions of a PDF.

Include:

- Side-by-side document view.
- Synchronized scrolling.
- Highlight added content in green.
- Highlight deleted content in red.
- Highlight modified content in orange.
- Detect text differences.
- Detect image differences.
- Detect page changes.
- Navigate between differences.
- Generate a comparison report.
- Export comparison results as a PDF.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
14. FORM CREATOR
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Allow users to create interactive PDF forms.

- Text fields.
- Multiline text fields.
- Checkboxes.
- Radio buttons.
- Dropdown menus.
- List boxes.
- Date fields.
- Signature fields.
- Buttons.
- Required fields.
- Input validation.
- Automatic field detection.
- Tab order management.
- Import and export form data.
- Flatten completed forms.

Create standards-compatible PDF forms.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
15. ACCESSIBILITY AND ELDERLY USERS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

This is one of the most important parts of the application.

Create three interface modes:

1. SIMPLE MODE

Designed for elderly users and beginners.

- Large, clearly labelled buttons.
- Minimum 18px interface text.
- Large icons.
- High contrast.
- Generous spacing.
- Minimal distractions.
- Step-by-step workflows.
- Plain language instructions.
- Large clickable areas.
- Visible Back and Cancel buttons.
- Clear confirmation messages.
- Optional voice guidance.

Display the following primary actions:

- Open a document
- Read a document
- Edit a document
- Convert a document
- Combine documents
- Sign a document
- Print a document
- Save a document

2. STANDARD MODE

Designed for everyday users.

- Balanced interface.
- Common tools immediately available.
- Advanced tools accessible through the ribbon.
- Modern, uncluttered design.

3. PROFESSIONAL MODE

Designed for advanced users.

- Full ribbon.
- Advanced editing tools.
- Customizable workspace.
- Detailed properties.
- Keyboard shortcuts.
- Advanced conversion settings.
- Batch processing.

Allow instant switching between all three modes without losing
document changes.

Additional accessibility requirements:

- WCAG 2.2 AA accessibility target.
- Complete keyboard navigation.
- Screen reader support.
- Accessible focus indicators.
- Adjustable interface scaling from 100% to 200%.
- High-contrast theme.
- Reduced-motion setting.
- Dyslexia-friendly font option.
- Do not rely on color alone to communicate information.
- Minimum 48px touch targets in Simple Mode.
- Tooltips explaining what each button does.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
16. MULTILINGUAL INTERFACE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Provide complete interface translations for:

- English
- French
- Arabic
- Dutch
- German
- Spanish
- Italian

Arabic must support a complete right-to-left interface.

Users must be able to switch languages without restarting
the application.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
17. SMART FEATURES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Implement a universal command search accessible through Ctrl+K.

Users should be able to type natural phrases such as:

- Convert this PDF to Word
- Delete page 5
- Merge two PDFs
- Make the file smaller
- Add my signature
- Rotate all pages
- Extract pages 3 to 10

Match these commands to actual application tools.

Require confirmation before destructive operations.

Optional AI features:

- Summarize documents.
- Explain selected text.
- Translate documents.
- Ask questions about a PDF.
- Extract important information.
- Generate study notes.
- Generate practice questions.
- Explain complicated terminology.

AI features must be optional and independent of core PDF functions.

Prefer local AI processing when available. External AI services must
require explicit user consent before document content is transmitted.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
18. FILE MANAGEMENT AND RECOVERY
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Implement:

- Save.
- Save As.
- Save a copy.
- Automatic recovery every 30 seconds.
- Crash recovery.
- Recent files.
- Favorite files.
- Version history.
- Restore previous versions.
- Unsaved changes warning.
- Duplicate filename handling.
- Temporary file cleanup.
- Configurable default export folders.
- Document properties.
- File metadata viewer.
- Batch file processing.

Protect original documents against accidental data loss.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
19. KEYBOARD SHORTCUTS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Implement standard keyboard shortcuts:

Ctrl + O       Open
Ctrl + S       Save
Ctrl + Shift + S   Save As
Ctrl + P       Print
Ctrl + F       Search
Ctrl + H       Find and replace
Ctrl + Z       Undo
Ctrl + Y       Redo
Ctrl + C       Copy
Ctrl + V       Paste
Ctrl + X       Cut
Ctrl + A       Select all
Ctrl + K       Command search
Ctrl + W       Close document
Ctrl + Tab     Switch documents
Ctrl + +       Zoom in
Ctrl + -       Zoom out
Ctrl + 0       Fit page
Ctrl + 1       Actual size
F11            Full screen
Escape         Cancel current action

Allow users to customize keyboard shortcuts.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
20. TECHNICAL ARCHITECTURE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Build a Windows desktop application first, with an architecture
that can later support macOS and Linux.

Recommended architecture:

Frontend:
- React
- TypeScript
- Tailwind CSS
- Lucide icons
- Zustand
- Accessible UI components

Desktop framework:
- Tauri 2 with Rust
- Or Electron if technically better justified

PDF rendering:
- Mozilla PDF.js
- PDFium where appropriate

PDF processing:
- MuPDF / PyMuPDF
- pikepdf
- qpdf
- pdf-lib
- A suitable native PDF editing engine

Document conversion:
- LibreOffice headless
- python-docx
- openpyxl
- python-pptx
- Pandoc
- pdfplumber
- Other suitable conversion libraries

OCR:
- Tesseract OCR
- OCRmyPDF
- OpenCV

Local storage:
- SQLite

Use the appropriate combination of these technologies based on
capabilities, maintainability, compatibility and licensing.

Review all third-party licenses before integration, particularly
AGPL and commercial PDF engines.

Do not assume that one PDF library can support every requirement.

Use a modular architecture separating:

- User interface
- Document renderer
- PDF editing engine
- Conversion engine
- OCR engine
- File management
- Background processing
- Security
- Preferences
- Recovery
- Localization

Run heavy operations in background workers to prevent the interface
from freezing.

The application must work offline after installation, except for
explicitly enabled online services.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
21. PERFORMANCE TARGETS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Optimize for ordinary computers with 8GB of RAM.

Target:

- Application startup under 3 seconds.
- Small PDF opening under 1 second.
- Smooth scrolling and zooming.
- Efficient memory management.
- Low idle CPU usage.
- Progressive page rendering.
- Virtualized page thumbnails.
- Background conversion.
- Cancellable long-running operations.
- No unnecessary background services.

Benchmark and report actual performance.

Do not claim performance targets have been achieved without testing.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
22. FUNCTIONALITY RULES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

STRICT REQUIREMENTS:

- No fake buttons.
- No placeholder functionality in the released interface.
- No fabricated conversion results.
- No simulated progress bars.
- No fake file downloads.
- No hardcoded document previews.
- No simulated PDF editing.
- No buttons that simply display "Coming soon".
- No unnecessary login requirements.
- No dependency on paid APIs for basic functionality.
- No mandatory internet connection.
- No watermarks added to exported documents.
- No artificial file-size restrictions.
- No artificial daily usage limits.

Every visible feature must work.

If a feature cannot be implemented in the current environment,
document the limitation and keep it out of the released interface
until it is functional.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
23. TESTING AND QUALITY ASSURANCE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Create automated and manual tests covering:

- Opening and rendering PDFs.
- Editing existing text.
- Saving modified documents.
- Reopening edited documents.
- PDF to Word conversion.
- Word to PDF conversion.
- Excel table extraction.
- PowerPoint conversion.
- PDF merging and splitting.
- Image extraction.
- OCR recognition.
- Arabic text rendering.
- Password-protected documents.
- Permanent redaction.
- Digital signatures.
- Printing.
- Large documents.
- Corrupted files.
- Undo and redo.
- Crash recovery.
- Accessibility.
- Keyboard navigation.

Test exported PDFs in independent PDF readers.

Verify that converted Word documents contain editable text.

Verify that spreadsheet exports contain actual spreadsheet cells.

Verify that redacted information cannot be recovered through text
extraction or inspection of saved document objects.

Test the interface at:

- 1366 × 768
- 1536 × 864
- 1920 × 1080
- 2560 × 1440
- 3840 × 2160

Test Windows display scaling at 100%, 125%, 150% and 200%.

Fix discovered bugs before declaring the application complete.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
24. DEVELOPMENT PHASES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Develop the application in functional stages.

PHASE 1:
Professional interface, file opening, PDF rendering, tabs,
navigation, search, printing and saving.

PHASE 2:
Real PDF text and image editing, annotations, undo and redo.

PHASE 3:
PDF conversion, merging, splitting, page organization
and compression.

PHASE 4:
OCR, signatures, forms, security and redaction.

PHASE 5:
Accessibility modes, translations, comparison, batch processing
and optional AI features.

PHASE 6:
Performance optimization, automated testing, bug fixing,
packaging and installer creation.

Do not stop after creating the visual interface.

Complete and verify each phase before moving forward.
Continue working autonomously through all phases within the
available environment and resources.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
25. FINAL DELIVERABLES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Provide:

1. Complete application source code.
2. Working Windows desktop application.
3. Windows .exe or .msi installer.
4. Portable Windows version where supported.
5. Original professional application icon.
6. All necessary dependencies or installation instructions.
7. README with build instructions.
8. User manual.
9. Technical architecture documentation.
10. Automated test suite.
11. Verified feature checklist.
12. Known limitations.
13. Third-party license information.
14. Screenshots of the finished application.
15. Actual test and performance reports.

If Windows compilation is unavailable in your environment,
provide a working Windows build pipeline and exact reproducible
build instructions.

Do not declare the application finished simply because it compiles.

Actually run it, test it, inspect the interface, verify exported
files and correct any problems.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
FINAL INSTRUCTION
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

I want an application that a 75-year-old person can confidently use
to open, read, sign and print a document, while a professional lawyer,
engineer, accountant or university student can use the same application
for advanced PDF editing and conversion.

Prioritize reliability, document fidelity, simplicity, accessibility,
professional visual design and real functionality.

You have permission to make reasonable technical and design decisions
without asking me for approval at every stage.

Start building the actual application immediately.

Do not respond with only an implementation plan.

Do not stop once the interface looks good.

Build the product.