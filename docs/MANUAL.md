# Using Aurex PDF

## New tools in 0.10

- **Edit → Edit objects** selects original text, vectors and pictures. Shift or Ctrl adds objects. Drag the handles, adjust numeric geometry, use the arrow keys or open the paragraph editor. Apply creates one undoable revision. Review the saved rendering for clipping and substituted fonts.
- **Organize** lets you select multiple pages with Shift or Ctrl. Use Move pages to provide a position. Drag the group onto another tab to append copies. Resize pages takes millimetres before rotation.
- **View → Rulers** displays millimetres. Under a placement tool, Ctrl+Enter opens numeric coordinates or an object list. Use points from the top left of the unrotated page. Confirm the page number in the dialog before placing a signature or comment.
- **Forms → Detect fields** previews candidates. Select the boxes to include, edit their properties, use Tab order, then Check fields. Review the result in the receiving reader.
- **File → Print area** uses a rectangle on one page. Regular printing also offers odd pages, even pages and reverse order. The printer dialog is the last step. **OCR → From scanner** asks for a WIA device and resolution before capture.
- **Compress PDF** can try a target size in KB. The target overrides manual settings. A separate option linearizes the output for fast web viewing.
- **Settings** can enable protected prior saves. File → Versions opens one as a separate document. Replacing a file over 32 MB requires disabling this option or saving to a new name. Removing previous saves is permanent. Visual signature storage is separately opt-in. Anyone using your Windows account can potentially reuse the mark. A typed or drawn mark does not authenticate the document.
- **Compare → Local assistant** runs an optional local model. Treat drafts as unverified. Consult [assistant limits](ASSISTANT.md) and [conversion notes](FORMATS.md). The 0.10.0 packages include the model, Office runtime, validator and a Java runtime.

## Open, read, sign and print

1. Choose **Simple** in the top bar for larger controls. Select **Open PDF** and choose a file, or drop it anywhere on the window. A password prompt only appears for a locked PDF. Opening files does not upload them.
2. Select a thumbnail to change pages. Type a page number in the bottom bar or use Page Up and Page Down. Press Ctrl+0 to see a whole page and Ctrl+1 for actual size. Ctrl+F searches text. Run OCR first if a scan contains no selectable text.
3. Choose **Sign PDF**. Pick **Draw**, **Type** or **Image**. Draw your name in the box or enter a name and choose a font. Select **Place signature** and drag a rectangle where the signature belongs. A click uses a default size. Ctrl+Z reverses the mark. A visual signature can be copied and does not verify identity.
4. Save to a fresh filename with Ctrl+Shift+S. Check the saved file, especially on forms or scans.
5. Press Ctrl+P. Enter All, a range such as `1-3`, or a list such as `1, 3-5`. Select a resolution and continue to the Windows print dialog. Review the paper size, orientation and preview before printing. Larger jobs use more memory.

Switch back to Standard or Professional at any time for the full ribbon. Switching modes does not close documents. Press Escape to cancel an active tool. Close the current file with Ctrl+W. Click the house to return to the start screen without closing your documents.

## Find a tool or change settings

Use Ctrl+K to search tool names or type an English phrase such as “delete page 5”, “rotate all pages” or “make the file smaller”. Review the page list in the confirmation window. Press Ctrl+Tab to switch tabs. Drag tabs to reorder them. Ctrl+Shift+T reopens a closed file during the same session.

Use the gear for language, theme, scale, font spacing, spoken tool names and reduced motion. **Help → Shortcuts** changes supported key assignments. **Home → Favorites** pins common commands to the Home ribbon. Use the stars on recent files to pin documents separately. Clearing recent files preserves starred entries. Conversion history has its own clear option. At high zoom or in narrow windows, scroll along the ribbon for more tools.

## Edit, annotate and fill

- Select **Edit PDF** and click directly on an existing text line. Choose a substitute Windows font. Review size, style and position. Empty text removes the selected run. Check adjacent words and lines after applying. Text can shrink to fit. There is no automatic page-to-page reflow.
- Select **Add text** or **Add image** and drag a box. **Edit image** targets an existing embedded bitmap. Move and resize use page points, measured from the unrotated top left. Cropping uses pixel coordinates. Replacing or deleting an image can affect every use of a shared resource. Duplicate shared images before changing placement.
- On **Comment**, drag areas for highlights and geometric annotations. Use the pencil for freehand strokes. Click the page for a sticky note. The comments rail lists annotations and supports filtering, editing, replies, resolution and deletion. Summary exports text.
- Click a visible field while reading, or choose **Fill form**. **Forms → New field** adds interactive fields inside a drawn rectangle. Use unique names. Choice lists use comma-separated options. Export and import values as JSON. Flattening removes interactivity. Keep an unflattened original.
- **Protect → Certificate sign** uses a local PKCS#12 key file. The result is a cryptographic signature without a visible mark. Add visual marks before signing. **Verify** reports integrity, coverage and certificate trust separately. A mathematically intact signature from an untrusted key is not proof of identity. Offline checks do not determine live revocation status.

## Pages and exports

**Organize** displays a thumbnail grid. Select pages with Ctrl or Shift. Drag a page to a new position, or double-click to return to reading. Blank pages and inserted files go after the current page. Merge appends documents. Extract keeps the chosen pages in the working version and requests another filename on save. Split writes new files into the selected folder. Use semicolons between output groups, for example `1-3;4-6;7,9`. Check the resulting pages before sharing.

Choose **Compress PDF** to try a preset or override DPI and JPEG quality. Check the measured size and compare the current page at higher zoom. Cancel restores the prior version. Already compressed documents can grow.

**Convert** offers editable Office exports, tables, text, page images and more. Word to PDF and From file use local reflow. Enable OCR in the conversion dialog for scans. For multiple image pages, choose ZIP output when requested. Use **Batch convert** for multiple inputs. See [conversion limits](CONVERSION.md).

**Scan & OCR** operates on existing scans. Pick languages, set page numbers and run recognition. Review the recognized text beside each scan. Manual corrections apply to the exported TXT file. Save the PDF to retain its searchable layer. **Compare** asks for a second PDF, then shows synchronized changes. Use the arrows and Export report.

## Keep originals safe

Save As creates or switches to a separate file. Save a copy retains the active file. Normal Save can overwrite the active original. Use Ctrl+Z and Ctrl+Y for session undo and redo. **File → Versions** restores a session revision. After an interrupted exit, open the offered recovery copy and save it under a new name. Recovery covers applied operations, excluding partially typed dialog input.

**Protect PDF** requests an opening password. Set a distinct owner password for permission restrictions. Keep both securely. Some software ignores PDF permissions. **Unlock** needs the correct owner credentials. **Sanitize** makes a visible, image-only copy and discards hidden PDF objects, selectable text, forms, passwords and signatures.

**Redact** removes content in the selected area of the resulting PDF. Cropping and drawing black rectangles are unsuitable for confidential content. Review repeated text, images, layers, attachments and metadata separately. Sensitive pattern search can miss information. Original files, local previews, undo copies and backups can still contain removed content. Review the exported file independently before disclosure.
