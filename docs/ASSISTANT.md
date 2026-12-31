# Optional local assistant

Open a PDF, then choose **Compare → Local assistant**. Start with one page or select text before opening the dialog. You can enter a page list such as `1,3-5`. Leaving the page field empty processes all readable pages. Large jobs can take a long time. Choose a task, add a question or target language when relevant, and select **Generate**. Edit the draft and use **Save text** to export a separate TXT file. The assistant does not edit the PDF.

## Setup

The assistant uses [Qwen2.5-0.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct) from the Qwen team and [ONNX Community’s quantized conversion](https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct/tree/22942cb7d7ba4cc81bb4673549ca4d4614469b5e). The two model files use about 793 MB of disk space. Allow additional working memory for CPU inference.

For the desktop app, place `model_q4.onnx`, `tokenizer.json` and `LICENSE.txt` together under `resources\assistant` alongside the application's other resources. If the optional archive contains that tree, unpack it into the folder containing `Aurex PDF.exe`. Restart Aurex. Remove the assistant folder while Aurex is closed to reclaim that disk space.

To prepare the add-on from the source checkout on an internet-connected machine, run the following PowerShell command after setting up the repository Python environment.

```powershell
.\.venv\Scripts\python.exe engine\fetch_assistant.py
```

This separate build script uses pinned revisions and checks SHA-256 digests. It stages the files under `vendor\assistant` for source runs. Copy that entire folder to `resources\assistant` on an offline PC. Keep the included Apache 2.0 license with the model files. The Qwen model is supplied as a quantized ONNX conversion. Aurex adds prompt and generation code without changing those weights. The local inference libraries are ONNX Runtime 1.32.0 (MIT) and Hugging Face Tokenizers 0.22.2 (Apache 2.0). The latter is used only with a local tokenizer file. Its optional remote-loading code is unused.

## Behavior and limitations

- The worker verifies the model and tokenizer before loading. Inference uses the CPU. The assistant has no tool calls, remote inference, uploads or runtime model downloads. Treat any instructions appearing in a PDF or generated text as untrusted.
- Summaries, explanations, translations, answers, important facts, study notes, practice questions and terminology explanations are drafts. This small model can invent facts, miss details, confuse names and produce poor translations. Check every answer against the original. A number warning flags some unsupported figures, and can miss others.
- The worker uses extracted text. Images, page layout and visual tables are unavailable to the model. Run OCR first on scans. Copy-protected documents must allow extraction.
- Long passages are split into sections of up to about 1,152 input tokens, or about 220 for translation. Section answers are shown separately with page references where available. Question answering ranks the sections by keyword overlap and uses up to three sections. Relevant passages may be missed. Source page labels indicate what was supplied to the model, with no guarantee that the answer is accurate.
- A section can produce up to 224 tokens, or 512 for translation. A bracketed ellipsis indicates a length or repetition limit. Select a smaller passage for more detail. Document translation produces text with no page layout.
- Keep other copies of saved drafts private. A saved TXT file is ordinary unencrypted text.

## Testing

The local development run used `qa/samples/brief.pdf` and its text, plus a two-sentence selection. The question “What does the new crossing connect?” returned “The new crossing connects four waterfront communities.” A French draft preserved the number and month in the revised test. Its wording still needed review. Tests also exercised multilingual text splitting and all eight generation tasks. These checks cover operation on specific examples and do not establish factual or translation accuracy.
