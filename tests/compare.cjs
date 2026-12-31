// Run npm run build, .venv/Scripts/python -m unittest tests.test_editing,
// then node tests/compare.cjs. No jobs reach a physical print queue.
const path = require("node:path");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const qa = path.join(root, "qa");
const source = path.join(qa, "samples", "brief.pdf");
const revised = path.join(qa, "edited.pdf");
const report = path.join(qa, "comparison-export.pdf");
const printed = path.join(qa, "print-range.pdf");
const areaPrinted = path.join(qa, "print-area.pdf");

if (process.versions.electron) {
  // Test host controls only the OS boundaries, leaving the renderer, worker,
  // file grants and document processing on their normal runtime paths.
  const { BrowserWindow, dialog } = require("electron");
  BrowserWindow.prototype.show = function () {
    /* Keep the application hidden */
  };
  dialog.showOpenDialog = async () => ({
    canceled: false,
    filePaths: [revised],
  });
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: report });
  const { app } = require("electron");
  app.on("browser-window-created", (_, win) => {
    const wc = win.webContents;
    let printCount = 0;
    wc.print = async (opts, done) => {
      try {
        const data = await wc.printToPDF({
          printBackground: opts.printBackground,
          pageSize: "A4",
        });
        fs.writeFileSync(printCount++ === 0 ? printed : areaPrinted, data);
        done(true);
      } catch (e) {
        done(false, String(e));
      }
    };
  });
  require("../desktop/main.cjs");
} else {
  const { _electron } = require("playwright");
  async function check() {
    const profile = fs.mkdtempSync(path.join(qa, "compare-test-"));
    const launched = Date.now();
    const app = await _electron.launch({
      args: [
        __filename,
        source,
        "--user-data-dir=" + profile,
        "--disable-background-timer-throttling",
        "--disable-backgrounding-occluded-windows",
        "--disable-renderer-backgrounding",
      ],
    });
    let page;
    try {
      page = await app.firstWindow();
      assert.equal(
        path.resolve(await app.evaluate(({ app }) => app.getPath("userData"))),
        profile,
      );
      page.setDefaultTimeout(18000);
      page.on("pageerror", (err) => console.log("Renderer error", err));
      await page
        .locator(".viewport canvas[data-rendered=true]")
        .first()
        .waitFor();
      console.log("Initial document rendered");
      await page.keyboard.press("Control+k");
      const search = page.getByRole("dialog").getByRole("textbox").first();
      await search.fill("Compare PDFs");
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Compare PDFs" })
        .first()
        .click();
      await page
        .locator(".cmp-side canvas[data-rendered=true]")
        .nth(1)
        .waitFor();
      await page
        .locator(".cmp-summary")
        .getByText(/New crossings/i)
        .waitFor();
      assert.equal(await page.locator(".cmp-focus").count(), 2);
      await page.screenshot({ path: path.join(qa, "compare-screen.png") });
      console.log(
        "Compared original with revision and rendered both highlighted pages",
      );
      await page.getByRole("button", { name: "Next change" }).click();
      await page
        .locator(".cmp-summary")
        .getByText(/Après le marché/)
        .waitFor();
      await page.getByRole("button", { name: "Previous change" }).click();
      await page.getByRole("button", { name: "Export report" }).click();
      await waitForFile(report, launched);
      console.log("Exported comparison PDF");
      await page
        .locator(".cmp-controls")
        .getByRole("button", { name: "Close", exact: true })
        .click();
      await page
        .locator(".viewport canvas[data-rendered=true]")
        .first()
        .waitFor();
      await page.keyboard.press("Control+p");
      await page.getByRole("dialog").getByRole("textbox").fill("1, 3");
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Continue" })
        .click();
      await waitForFile(printed, launched);
      await page.locator("#print").waitFor({ state: "detached" });
      console.log("Rendered custom print range to Chromium PDF backend");
      await page.locator(".thumbs button[data-page='0']").click();
      await page.locator(".ribbon nav").getByRole("button", {name:"File", exact:true}).click();
      await page.locator('[data-tool="printArea"]').click();
      await page.keyboard.press("Control+Enter");
      const position = page.getByRole("dialog");
      await position.getByLabel("Left", {exact:true}).fill("45");
      await position.getByLabel("Top", {exact:true}).fill("65");
      await position.getByLabel("Width", {exact:true}).fill("300");
      await position.getByLabel("Height", {exact:true}).fill("110");
      await position.getByRole("button", {name:"Continue"}).click();
      await page.getByRole("dialog").getByRole("heading", {name:"Print", exact:true}).waitFor();
      await page.getByRole("dialog").getByRole("button", {name:"Continue"}).click();
      await waitForFile(areaPrinted, launched);
      await page.locator("#print").waitFor({state:"detached"});
      const verify = String.raw`
from pathlib import Path
from pypdf import PdfReader
import pymupdf as pdf
out=Path('qa')
report=PdfReader(out/'comparison-export.pdf')
assert len(report.pages)==2
assert 'Modified   1' in report.pages[0].extract_text()
printed=pdf.open(out/'print-range.pdf')
assert len(printed)==2, len(printed)
for n,p in enumerate(printed):
    im=p.get_pixmap(matrix=pdf.Matrix(.65,.65))
    assert not im.is_unicolor, n
    im.save(str(out/f'print-range-{n}.png'))
area=pdf.open(out/'print-area.pdf')
assert len(area)==1
assert not area[0].get_pixmap().is_unicolor
images=area[0].get_images(full=True)
assert any(abs(img[2]/img[3]-300/110)<.03 for img in images),images
print('Independent check passed for comparison, custom page range and cropped print area.')
`;
      const result = require("node:child_process").spawnSync(
        path.join(root, ".venv", "Scripts", "python.exe"),
        ["-X", "utf8", "-c", verify],
        { cwd: root, windowsHide: true, encoding: "utf8" },
      );
      if (result.status !== 0)
        throw Error(result.stderr || String(result.error));
      console.log(result.stdout);
    } catch (error) {
      if (page) {
        console.log((await page.locator("body").innerText()).slice(-800));
        await page.screenshot({ path: path.join(qa, "compare-error.png") });
      }
      throw error;
    } finally {
      await app.close();
    }
  }
  async function waitForFile(filename, started) {
    for (let i = 0; i < 180; i++) {
      if (fs.existsSync(filename) && fs.statSync(filename).mtimeMs > started)
        return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw Error("Timed out waiting for " + filename);
  }
  check().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
