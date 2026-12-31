/** Electron integration test. Native pickers get isolated test paths. PDF processing is real. */
const { _electron } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const sample = path.join(root, "qa", "samples", "scan.pdf");
const profile = fs.mkdtempSync(path.join(root, "qa", "ocr-profile-"));
const output = path.join(root, "output", "playwright", "security");
fs.mkdirSync(output, { recursive: true });
const python = path.join(root, ".venv", "Scripts", "python.exe");
const script = (code, ...args) =>
  execFileSync(python, ["-X", "utf8", "-c", code, ...args], {
    cwd: root,
    encoding: "utf8",
  });
const key = path.join(profile, "qa.pfx");
const executablePath = process.env.AUREX_APP;
const args = [
  "--user-data-dir=" + profile,
  ...(executablePath ? [] : [root]),
  sample,
];

async function main() {
  const original = fs.readFileSync(sample);
  const app = await _electron.launch({ executablePath, args, cwd: root });
  const errors = [];
  let page;
  try {
    assert.equal(
      await app.evaluate(({ app }) => app.getPath("userData")),
      profile,
    );
    page = await app.firstWindow();
    page.setDefaultTimeout(18000);
    page.on("pageerror", (e) => errors.push(String(e)));
    const dialog = page.locator("dialog[open]");
    const title = (name) =>
      dialog.getByRole("heading", { name, exact: true }).waitFor();
    const click = (id) =>
      page
        .locator('[data-tool="' + id + '"]')
        .first()
        .click();
    const tab = (name) =>
      page
        .locator(".ribbon nav")
        .getByRole("button", { name, exact: true })
        .click();
    const saveTo = (file) =>
      app.evaluate(
        ({ dialog }, dest) => {
          dialog.showSaveDialog = async () => ({
            canceled: false,
            filePath: dest,
          });
        },
        path.join(profile, file),
      );
    const primary = () => dialog.locator("footer button.primary").click();
    const capture = (name) =>
      page.screenshot({
        path: path.join(output, name + ".png"),
        animations: "disabled",
      });
    const saved = async (name) => {
      await page
        .locator(".filename")
        .filter({ hasText: name })
        .locator("small")
        .getByText("Saved", { exact: true })
        .waitFor();
      assert.ok(fs.statSync(path.join(profile, name)).size > 500);
    };
    await page.locator(".filename").filter({ hasText: "scan.pdf" }).waitFor();
    await tab("OCR");
    await click("ocr");
    await title("Recognize text");
    await capture("recognize");
    await primary();
    await title("Recognized text");
    const text = dialog.locator("textarea");
    assert.match(await text.inputValue(), /Northbank/);
    await dialog.locator("canvas[width]").waitFor();
    await capture("review");
    await saveTo("manual.txt");
    await text.fill("Northbank corrected by QA");
    await primary();
    await page.getByText("Saved manual.txt", { exact: true }).waitFor();
    assert.equal(
      fs.readFileSync(path.join(profile, "manual.txt"), "utf8"),
      "Northbank corrected by QA",
    );
    await saveTo("recognized.pdf");
    await page.keyboard.press("Control+Shift+s");
    await saved("recognized.pdf");
    script(
      'import pypdf,sys; p=pypdf.PdfReader(sys.argv[1]); text=p.pages[0].extract_text(); assert all(x in text for x in ["Northbank","corrected","QA"]),text',
      path.join(profile, "recognized.pdf"),
    );
    console.log(
      "PASS | OCR recognition, side by side preview, corrected text export and independently reopened corrected PDF search layer",
    );
    await tab("Protect");
    await click("protect");
    await title("Protect PDF");
    await capture("protect");
    for (const label of ["New password", "Confirm password"])
      await dialog.getByLabel(label, { exact: true }).fill("read123");
    await dialog
      .getByLabel("New owner password", { exact: true })
      .fill("owner123");
    await dialog.getByLabel("Allow copying").uncheck();
    await primary();
    await page
      .getByText("Save a copy to keep your changes.", { exact: true })
      .waitFor();
    await saveTo("encrypted.pdf");
    await page.keyboard.press("Control+s");
    await saved("encrypted.pdf");
    script(
      'import pypdf,sys; p=pypdf.PdfReader(sys.argv[1]);assert p.is_encrypted and p.decrypt("wrong")==0 and p.decrypt("read123")==1 and p.decrypt("owner123")==2',
      path.join(profile, "encrypted.pdf"),
    );
    await click("unprotect");
    await title("Remove password");
    await dialog.getByLabel("Current owner password").fill("owner123");
    await primary();
    await page
      .locator(".filename small")
      .getByText("Unsaved", { exact: true })
      .waitFor();
    await saveTo("unlocked.pdf");
    await page.keyboard.press("Control+s");
    await saved("unlocked.pdf");
    script(
      'import pypdf,sys; p=pypdf.PdfReader(sys.argv[1]);assert not p.is_encrypted and "Northbank" in p.pages[0].extract_text().replace(" ","")',
      path.join(profile, "unlocked.pdf"),
    );
    console.log(
      "PASS | PDF open password, permission restriction, owner password removal, independent verification",
    );
    script(
      "from tests.test_security import create_key;from pathlib import Path;import sys;create_key(Path(sys.argv[1]))",
      key,
    );
    await app.evaluate(({ dialog }, certificate) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [certificate],
      });
    }, key);
    await click("sign");
    await title("Digitally sign");
    await dialog.getByLabel("Certificate password").fill("test123");
    await primary();
    await page
      .locator(".filename small")
      .getByText("Unsaved", { exact: true })
      .waitFor();
    await saveTo("signed.pdf");
    await page.keyboard.press("Control+s");
    await saved("signed.pdf");
    await click("verify");
    await title("Digital signatures");
    for (const msg of [
      "Signed data intact",
      "Certificate trust not established",
      "Covers this entire file",
    ]) {
      await dialog.getByText(msg, { exact: true }).waitFor();
    }
    await capture("verification");
    await primary();
    script(
      'import pypdf,sys; p=pypdf.PdfReader(sys.argv[1]);assert any(f["/FT"]=="/Sig" for f in p.get_fields().values())',
      path.join(profile, "signed.pdf"),
    );
    console.log(
      "PASS | PKCS#12 signing and offline verification including untrusted status, independent field check",
    );
    await click("sanitize");
    await title("Sanitize PDF");
    await primary();
    await title("Signed document");
    await dialog.getByText("Cancel", { exact: true }).click();
    assert.deepEqual(fs.readFileSync(sample), original);
    assert.deepEqual(errors, []);
    console.log(
      "PASS | signature warning and cancellation, source unchanged, no renderer exceptions",
    );
  } catch (e) {
    if (page && !page.isClosed()) {
      await page
        .screenshot({ path: path.join(output, "failure.png") })
        .catch(() => {});
      console.error(
        (await page.locator("body").innerText()).slice(-800),
        errors,
      );
    }
    throw e;
  } finally {
    fs.rmSync(key, { force: true });
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((w) => w.destroy()),
      )
      .catch(() => {});
    await app.close().catch(() => {});
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
