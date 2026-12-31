/** Exercise PDF/A and optional Office engines in the actual desktop app. */
const { _electron } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");

async function main() {
  const root = path.resolve(__dirname, "..");
  const user = fs.mkdtempSync(path.join(root, "qa", "formats-"));
  const screenshots = path.join(root, "output", "playwright", "formats");
  fs.mkdirSync(screenshots, { recursive: true });
  const src = path.join(root, "qa", "samples", "brief.pdf");
  const before = fs.readFileSync(src);
  const executablePath = process.env.AUREX_APP;
  const app = await _electron.launch({
    executablePath,
    cwd: root,
    args: ["--user-data-dir=" + user, ...(executablePath ? [] : [root]), src],
  });
  const errors = [];
  let page;
  try {
    assert.equal(
      await app.evaluate(({ app }) => app.getPath("userData")),
      user,
    );
    page = await app.firstWindow();
    page.on("pageerror", (err) => errors.push(err.message));
    page.setDefaultTimeout(75000);
    const dialog = page.locator("dialog[open]");
    const title = (name) =>
      dialog.getByRole("heading", { name, exact: true }).waitFor();
    const tool = (id) =>
      page
        .locator('[data-tool="' + id + '"]')
        .first()
        .click();
    const save = () => dialog.locator("footer .primary").click();
    const dismiss = () =>
      dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    const snap = (file) =>
      page.screenshot({
        path: path.join(screenshots, file + ".png"),
        animations: "disabled",
      });
    const choose = (output, source) =>
      app.evaluate(
        ({ dialog }, { output, source }) => {
          dialog.showSaveDialog = async () => ({
            canceled: false,
            filePath: output,
          });
          dialog.showOpenDialog = async () => ({
            canceled: false,
            filePaths: [source],
          });
        },
        { output, source },
      );
    await page.locator(".filename").filter({ hasText: "brief.pdf" }).waitFor();
    await page
      .locator(".ribbon nav")
      .getByRole("button", { name: "Convert", exact: true })
      .click();
    const archive = path.join(user, "archive.pdf");
    await choose(archive);
    await tool("docx");
    await title("Convert PDF");
    const format = dialog.getByLabel("Output format");
    const office = (await format.locator("option[value='doc']").count()) === 1;
    await format.selectOption("pdfa");
    const validator = (await dialog.innerText()).includes("veraPDF will check");
    await dialog.getByLabel("Pages (1–3)").fill("1-2");
    await dialog.getByLabel("Resolution (DPI)").fill("96");
    await snap("archive-settings");
    await save();
    await title("Conversion complete");
    assert.match(
      await dialog.innerText(),
      validator ? /veraPDF passed/ : /not been independently validated/,
    );
    await snap("archive-result");
    await dismiss();
    const native = path.join(user, "native.pdf");
    if (validator) {
      await choose(native);
      await tool("docx");
      await title("Convert PDF");
      await format.selectOption("pdfa");
      await dialog.getByLabel("Archive content").selectOption("preserve");
      await snap("native-settings");
      await save();
      await title("Conversion complete");
      assert.match(await dialog.innerText(), /veraPDF passed/);
      await snap("native-result");
      await dismiss();
      execFileSync(path.join(root, ".venv", "Scripts", "python.exe"), [
        "-c",
        "from pypdf import PdfReader; import sys; doc=PdfReader(sys.argv[1]); assert len(doc.pages)==3 and 'The estuary corridor' in doc.pages[0].extract_text()",
        native,
      ]);
      console.log(
        "PASS PDF/A native content, verification and independent text readback",
      );
    }
    if (process.env.AUREX_ARCHIVE_ONLY === "1") {
      assert.deepEqual(fs.readFileSync(src), before);
      assert.deepEqual(errors, []);
      return;
    }
    const roundtrip = path.join(user, "roundtrip.pdf");
    if (office) {
      const binary = path.join(user, "export.doc");
      await choose(binary);
      await tool("docx");
      await title("Convert PDF");
      await format.selectOption("doc");
      await dialog.getByLabel("Pages (1–3)").fill("1");
      await snap("legacy-settings");
      await save();
      await title("Conversion complete");
      assert.equal(
        fs.readFileSync(binary).subarray(0, 8).toString("hex"),
        "d0cf11e0a1b11ae1",
      );
      await dismiss();
      await choose(roundtrip, binary);
      await tool("from");
      await title("Create PDF");
      await save();
      await title("Conversion complete");
      await save();
      await page
        .locator(".filename")
        .filter({ hasText: "roundtrip.pdf" })
        .waitFor();
      await page.locator(".viewport canvas[data-rendered]").first().waitFor();
      await page
        .locator(".viewport .textLayer")
        .filter({ hasText: "estuary" })
        .first()
        .waitFor();
      await snap("legacy-reopened");
    }
    execFileSync(
      path.join(root, ".venv", "Scripts", "python.exe"),
      [
        "-X",
        "utf8",
        "-c",
        String.raw`
from pypdf import PdfReader
import sys
doc=PdfReader(sys.argv[1])
assert len(doc.pages)==2
assert b"pdfaid:part>2" in doc.trailer["/Root"]["/Metadata"].get_data()
assert all(len(p.images)==1 and not p.extract_text() for p in doc.pages)
if len(sys.argv)>2:
    assert "The estuary corridor" in PdfReader(sys.argv[2]).pages[0].extract_text()
`,
        archive,
        ...(office ? [roundtrip] : []),
      ],
      { stdio: "inherit" },
    );
    assert.deepEqual(fs.readFileSync(src), before);
    assert.deepEqual(errors, []);
    console.log(
      "PASS PDF/A image archive; independent validation " +
        (validator ? "passed" : "unavailable") +
        "; DOC round-trip " +
        (office ? "passed" : "optional engine unavailable"),
    );
  } catch (e) {
    if (page) {
      await page
        .screenshot({ path: path.join(screenshots, "failure.png") })
        .catch(() => {});
      console.error(await page.locator("dialog[open]").allTextContents());
    }
    throw e;
  } finally {
    await app.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
