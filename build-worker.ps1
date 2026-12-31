$ErrorActionPreference='Stop'
& .\.venv\Scripts\python.exe engine/fetch_ocr.py
if ($LASTEXITCODE -ne 0) {throw 'OCR asset check failed'}
& .\.venv\Scripts\python.exe -m PyInstaller --noconfirm --onedir --name AurexEngine --distpath worker --icon assets/icon.ico --collect-all tesserocr --add-binary ".venv/Lib/site-packages/tesserocr.libs/*.dll:tesserocr.libs" --collect-data docx --collect-data pptx --collect-all mistune --collect-data pyhanko --collect-data pikepdf --exclude-module pymupdf.layout --hidden-import win32timezone --hidden-import tokenizers --hidden-import onnxruntime --collect-binaries onnxruntime --exclude-module tkinter --exclude-module pymupdf4llm engine/main.py
if ($LASTEXITCODE -ne 0) {throw 'Failed to build AurexEngine'}

