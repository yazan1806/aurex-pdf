# Aurex PDF

## 0.14 security boundaries

Electron owns the file grants and final publication. External inputs are copied into a uniquely named operation directory after hashing. The worker receives staged paths, writes exported results into that directory, and returns metadata. Electron checks that source and destination fingerprints still match expectations before copying the output to a temporary file beside the requested destination and publishing it. Temporary operation directories are removed at completion or the next primary-instance startup. Crash recovery references prevent cleanup of needed PDF revisions.

The Windows worker Job Object constrains descendants and memory. It does not impose a file-access sandbox. The next isolation implementation should launch an AppContainer with no network capabilities, grant scoped read access to the engine/runtime assets and scoped write access to its per-operation directory, and broker acquisition and signing operations where required. It must test the actual native worker, LibreOffice, OCR, local fonts and PDF signing under the restricted process before making the isolation mode a default. See [Microsoft's AppContainer launch documentation](https://learn.microsoft.com/windows/win32/secauthz/implementing-an-appcontainer).

## 0.11 additions

The reader shares one intersection observer per scrolling surface for large documents. Offscreen pages keep lightweight layout slots and mount rendering components near the viewport. The worker uses Windows Job Objects for process-tree limits and cleanup. The signed-document check and regional redaction checks live in security.py. PDF/A conversion has a validator-gated native-content path and a separate raster path.

## 0.10.1 source additions

The reader distinguishes explicit page navigation from manual scrolling. This preserves the chosen sheet when the viewport cannot align its top with the scroll boundary. Manual scrolling selects a visible sheet.

The OCR worker tags its generated Form XObject with a revision-specific identifier. Review corrections update the associated nonpainting text stream and retain the original word positions where possible. New words can share existing boxes. Original image resources and other PDF content are preserved. Corrections are a separate undoable revision.

## 0.10.0 additions

The renderer routes each operation through the existing single-request worker queue. The forms and object modules separate discovery from mutation. pages.py handles resizing, copying, attachment ZIPs and measured compression. Native scanner discovery and transfer are separate WIA operations. Running discovery never acquires an image.

The Electron main process stamps opened PDFs using size, time and SHA-256. desktop/storage.cjs keeps opt-in prior saves and one visual signature under the Windows profile using safeStorage. Session history is capped at 40 entries. Recovery and live revisions are separate ordinary files and remain sensitive.

LibreOffice uses temporary profiles for conversion. veraPDF checks image-only PDF/A-2b with a private Java runtime. Optional Qwen inference uses ONNX Runtime on the CPU and a local tokenizer. Generated content is displayed as editable text. It cannot invoke commands. See docs/FORMATS.md and docs/ASSISTANT.md.
Electron supplies a local Windows window, native file and print dialogs and a consistent Chromium version for PDF.js, text selection and accessibility. No development server or web service is needed. React renders the workspace. The isolated preload exposes narrow IPC methods. Main owns filesystem grants and revision paths. A Python child process handles local document operations with PyMuPDF, office file writers, OCR and certificate libraries. Passwords travel over pipes, never in arguments.
 
The original spec is preserved at docs/SPEC.md. Module owners work against a JSON request with action, zero-based page indices, and unrotated top-left PDF point coordinates.

## Ownership and data flow

- desktop/main.cjs creates BrowserWindows with sandbox, context isolation, no Node integration in page scripts, denied permissions, blocked renderer HTTP(S), blocked new windows and navigation. The preload bridge exposes IPC calls, file drop paths and event notifications. Explicitly confirmed external links are passed to Windows. The main process chooses files with native dialogs, checks grants, stages output and manages the child process. The renderer is part of the trusted application. Neither arbitrary code in that renderer nor untrusted native library exploits are covered by a hardened sandbox.
- src/main.tsx owns desktop chrome, start and recent files, tabs, workspace modes and keyboard wiring. src/tools.ts describes commands and ribbons. src/i18n.ts provides English-keyed translations. src/modal.tsx handles form dialogs, signature capture and the command palette. CSS uses tokens and responsive rules.
- src/state.ts provides a React external store, UI subscriptions, document state, PDF.js lifecycle, progress and session revisions. src/Reader.tsx uses an IntersectionObserver to allocate and release canvases. TextLayer provides selection, with custom match rectangles and links. Mouse coordinates map through the viewport back to unrotated crop-relative points. The thumbnail rail and organizer reuse the same page component.
- src/actions.ts routes commands to the engine. Conversion, security, compression and comparison have separate UI modules. Windows printing prepares page images and invokes webContents.print. The test host intercepts only the final OS print boundary.
- A per-window Python child handles one JSON-lines transaction at a time. engine/main.py dispatches to editing, comparison, conversion, importers, recognition and security. Standard output events start with AUREX and contain result, progress or error data. The shell reads line events and relays progress. Cancellation terminates the child. Future requests relaunch it. Long-running PDF.js search and print preparation are handled in the renderer with asynchronous yield points.
- The worker writes a new PDF for every mutation. PyMuPDF garbage collection and deflation are used for content removals. Each revision has a unique path and is immutable from the UI. Undo/redo loads an earlier/later snapshot. A new edit truncates the redo branch. The current saved revision is tracked by identity. Passwords are in memory for open revisions. Passwords can still exist in process memory or system crash dumps.
- An applied change updates recovery manifests immediately. A 30-second heartbeat refreshes them and reading positions. Documents are in Electron userData/Revisions. Preferences and recent thumbnails use preferences.json. Atomic temp-and-rename saves and file size/mtime checks help guard against conflicts. The original source is separately snapshotted for undo at first change. Session history is released at document close. Interrupted sessions with a manifest are offered on startup. A process killed during a write can leave orphan temporary files. JSON persistence and per-window child processes were selected to avoid a database service and network listener.
- Image conversion uses Pillow and MuPDF. Office import parses document content locally. It does not launch macros or depend on Office automation. The Python process packages native DLLs via PyInstaller. Tesseract models are staged by SHA-256 and located via AUREX_OCR. PDF.js font, map and decoder assets are copied before Vite builds.
- electron-builder assembles the compiled renderer, preload, main script, ICO and extraResources directories for engine, OCR and notices. Packaging emits an NSIS installer and a standard portable ZIP. The code targets Windows x64. macOS and Linux would need local font mapping, packaging, Windows-specific build command replacements, fresh native dependencies and platform QA.

## Design choices

Electron was selected for bundled Chromium, consistent PDF.js and canvas behavior and the native print dialog. The environment had Node.js and CPython but no Rust toolchain on PATH. The bundled engine avoids a separate browser, web server, account or remote API. This costs a larger download and more baseline memory than a shared system webview. Preferences use small JSON records instead of SQLite. The technical scope does not include a cloud service or automatic telemetry.
## Windows releases

The Electron main process handles explicit update checks in desktop/updates.cjs. It uses GitHub Releases and per-user credentials for private downloads. The renderer receives no tokens. The pinned Ed25519 public key verifies the manifest before a streamed download checks size and SHA-256. The release script uses a Windows-protected signing key outside the source tree. User confirmation and clean windows are required for setup.

