const { _electron } = require("playwright");
const fs = require("fs"),
  path = require("path"),
  assert = require("assert/strict");
const { execFileSync } = require("child_process");
const profile = fs.mkdtempSync(path.resolve("qa/object-"));
const dir = path.resolve("output/playwright/objects");
const input = path.resolve("qa/samples/brief.pdf"),
  output = path.join(profile, "edited-elements.pdf");
fs.mkdirSync(dir, { recursive: true });
async function run() {
  const app = await _electron.launch({
    executablePath: process.env.AUREX_APP,
    args: [
      ...(process.env.AUREX_APP ? [] : [process.cwd()]),
      "--user-data-dir=" + profile,
      "--force-device-scale-factor=1",
    ],
  });
  const page = await app.firstWindow(),
    errors = [];
  page.setDefaultTimeout(9000);
  page.on("pageerror", (e) => errors.push(e.message));
  const shot = async (n) => {
    await page.waitForTimeout(170);
    await page.screenshot({ path: path.join(dir, n + ".png") });
  };
  try {
    await app.evaluate(
      ({ dialog }, { input, output }) => {
        dialog.showOpenDialog = async () => ({ filePaths: [input] });
        dialog.showSaveDialog = async () => ({ filePath: output });
      },
      { input, output },
    );
    await page.locator(".hero").waitFor();
    await page.keyboard.press("Control+o");
    await page.locator(".stack canvas[data-rendered=true]").first().waitFor();
    await page
      .locator(".ribbon nav")
      .getByRole("button", { name: "Edit", exact: true })
      .click();
    await page.locator("[data-tool=objects]").first().click();
    const panel = page.locator(".obj-panel");
    const overlay = page.locator(".obj-overlay");
    const box = overlay.locator(".obj-box");
    await overlay.waitFor();
    assert.ok((await box.count()) > 20);
    await box.nth(2).click();
    await box.nth(3).click({ modifiers: ["Control"] });
    await box.nth(8).click({ modifiers: ["Control"] });
    await panel.getByRole("button", { name: "Align top", exact: true }).click();
    await panel
      .getByRole("button", { name: "Distribute horizontally", exact: true })
      .click();
    const positions = (
      await overlay
        .locator(".obj-box.active")
        .evaluateAll((els) =>
          els.map((el) => el.getBoundingClientRect().toJSON()),
        )
    ).sort((a, b) => a.x - b.x);
    assert.equal(positions.length, 3);
    assert.ok(positions.every((r) => Math.abs(r.top - positions[0].top) < 0.1));
    assert.ok(
      Math.abs(
        positions[1].left -
          positions[0].right -
          (positions[2].left - positions[1].right),
      ) < 0.1,
    );
    await panel.getByRole("button", { name: "Reset", exact: true }).click();
    await box.nth(0).click({ position: { x: 3, y: 1 } });
    await box.nth(1).click({ modifiers: ["Control"] });
    await panel.getByRole("button", { name: "Group", exact: true }).click();
    await shot("01-group");
    const img = overlay.getByRole("button", { name: /^Image / }).first();
    await img.click();
    await img.press("Shift+ArrowDown");
    const handle = overlay.locator("[data-handle=se]");
    const b = await handle.boundingBox();
    await page.mouse.move(b.x + 5, b.y + 5);
    await page.mouse.down();
    await page.mouse.move(b.x - 40, b.y - 10, { steps: 10 });
    await page.mouse.up();
    assert.ok(+(await panel.getByLabel("Width").inputValue()) < 500);
    await shot("02-resize");
    const heading = overlay.getByRole("button", {
      name: /The estuary corridor/,
    });
    await heading.click();
    await panel.getByRole("button", { name: "Edit paragraph" }).click();
    const dialog = page.locator("dialog[open]");
    await dialog.locator("textarea").fill("Estuary survey");
    await dialog.getByLabel("Character spacing").fill("0.6");
    await shot("03-paragraph");
    await dialog.locator(".primary").click();
    await panel.locator(".obj-preview").waitFor();
    await shot("04-changes");
    await panel.locator(".primary").click();
    await page.locator(".filename small").getByText("Unsaved").waitFor();
    await page.locator(".stack canvas[data-rendered=true]").first().waitFor();
    await shot("05-edited");
    await page.keyboard.press("Control+Shift+s");
    await page
      .locator(".filename")
      .filter({ hasText: "edited-elements.pdf" })
      .locator("small")
      .getByText("Saved", { exact: true })
      .waitFor();
    execFileSync(path.resolve(".venv/Scripts/python.exe"), [
      "-X",
      "utf8",
      "-c",
      [
        "import sys,pymupdf as pdf,unicodedata",
        "from pypdf import PdfReader",
        'text=unicodedata.normalize("NFKC",PdfReader(sys.argv[1]).pages[0].extract_text())',
        'assert "Estuary survey" in text and "The estuary corridor" not in text, text',
        "d=pdf.open(sys.argv[1])",
        'assert d[0].read_contents().count(b"/AurexGroup")==2',
        'rect=pdf.Rect(d[0].get_image_info()[0]["bbox"])',
        "assert rect.width < 500 and rect.y0>219, rect",
      ].join("\n"),
      output,
    ]);
    assert.deepEqual(errors, []);
    console.log(
      "PASS alignment, distribution, grouping, keyboard move, pointer resize, styled paragraph replacement, Save As, pypdf + MuPDF readback",
      output,
    );
  } catch (e) {
    await shot("failed");
    console.error(errors);
    throw e;
  } finally {
    await app.close().catch(() => {});
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
