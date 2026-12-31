const { _electron } = require("playwright"),
  fs = require("fs"),
  p = require("path"),
  assert = require("assert/strict"),
  { execFileSync } = require("child_process");
const profile = fs.mkdtempSync(p.resolve("qa/flows-")),
  sample = (name) => p.resolve("qa/samples/" + name + ".pdf"),
  dir = p.resolve("output/playwright/flows");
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
  page.setDefaultTimeout(9500);
  page.on("pageerror", (e) => errors.push(e.message));
  const shot = async (n) => {
    await page.waitForTimeout(200);
    await page.screenshot({ path: p.join(dir, n + ".png") });
  };
  const key = (k) => page.keyboard.press(k);
  const pick = async (names, file) =>
    app.evaluate(
      ({ dialog }, { paths, file, folder }) => {
        dialog.showOpenDialog = async (_, cfg) => ({
          filePaths: cfg.properties.includes("openDirectory")
            ? [folder]
            : paths,
        });
        dialog.showSaveDialog = async () => ({ filePath: file });
      },
      {
        paths: names.map(sample),
        file: p.join(profile, file || "output.pdf"),
        folder: profile,
      },
    );
  const tab = (x) =>
      page
        .locator(".ribbon nav")
        .getByRole("button", { name: x, exact: true })
        .click(),
    tool = (id) =>
      page
        .locator('[data-tool="' + id + '"]')
        .first()
        .click(),
    dialog = page.locator("dialog[open]"),
    submit = () => dialog.locator(".primary").click();
  const ready = () =>
      page.locator(".stack canvas[data-rendered=true]").first().waitFor(),
    changed = () =>
      page.locator(".filename small").getByText("Unsaved").waitFor();
  async function save(file) {
    await pick([], file);
    await key("Control+Shift+s");
    await page
      .locator(".filename")
      .filter({ hasText: file })
      .locator("small")
      .getByText("Saved", { exact: true })
      .waitFor();
  }
  async function drag(x, y, w, h) {
    const sheet = page.locator(".stack .sheet").first();
    await sheet.locator("canvas[data-rendered=true]").waitFor();
    await page.waitForTimeout(320);
    const b = await sheet.boundingBox(),
      s = b.width / 595;
    await page.mouse.move(b.x + x * s, b.y + y * s);
    await page.mouse.down();
    await page.mouse.move(b.x + (x + w) * s, b.y + (y + h) * s, { steps: 10 });
    await page.mouse.up();
  }
  try {
    await page.locator(".hero").waitFor();
    await pick(["protected"]);
    await key("Control+o");
    await dialog.locator("input").fill("bad");
    await submit();
    await dialog.getByText("That password was incorrect.").waitFor();
    await key("Escape");
    await page.locator(".veil").waitFor({ state: "detached" });
    await pick(["protected"]);
    await key("Control+o");
    await dialog.locator("input").fill("read123");
    await submit();
    await ready();
    await key("Control+w");
    console.log("PASS password rejection, cancellation and open");
    await pick(["brief", "table"]);
    await key("Control+o");
    await page.locator(".filename").filter({ hasText: "table.pdf" }).waitFor();
    await key("Control+Tab");
    await page.locator(".filename").filter({ hasText: "brief.pdf" }).waitFor();
    await key("Control+0");
    await page.locator(".thumbs button").nth(2).click();
    await page.locator('button.field[title="Name"]').click();
    await dialog.locator("input").fill("Aurex Reader");
    await submit();
    await changed();
    await page.locator('button.field[title="Invite"]').click();
    await dialog.locator('[type="checkbox"]').check();
    await submit();
    await page.locator(".veil").waitFor({ state: "detached" });
    await page.waitForTimeout(500);
    await shot("form");
    await save("filled.pdf");
    console.log("PASS two tabs, text and checkbox form submission");
    await tab("Fill & Sign");
    await tool("signature");
    await submit();
    const canvas = dialog.locator("canvas"),
      rect = await canvas.boundingBox();
    await page.mouse.move(rect.x + 20, rect.y + 60);
    await page.mouse.down();
    for (let n = 0; n < 200; n++)
      await page.mouse.move(
        rect.x + 20 + n,
        rect.y + 62 + Math.sin(n / 12) * 30,
      );
    await page.mouse.up();
    await shot("signature");
    await submit();
    await page.locator(".thumbs button").first().click();
    await drag(351, 708, 180, 51);
    await changed();
    await save("signed-mark.pdf");
    await tab("Comment");
    await tool("highlight");
    await drag(50, 96, 132, 15);
    await dialog.locator("textarea").fill("Review highlight");
    await submit();
    await changed();
    await save("marked.pdf");
    await tab("Comment");
    await tool("comments");
    await page
      .getByText(/Review highlight/)
      .first()
      .waitFor();
    await shot("comments");
    const commentRow = () => page.locator(".panel-list button").filter({hasText:"Review highlight"}).first();
    await commentRow().click();
    await dialog.getByLabel("Action").selectOption("Resolve");
    await submit();
    await page.locator(".panel-list button").filter({hasText:"✓"}).first().waitFor();
    await commentRow().click();
    await dialog.getByLabel("Action").selectOption("Reopen");
    await submit();
    await page.waitForFunction(() => {
      const row = [...document.querySelectorAll(".panel-list button")].find(el => el.textContent.includes("Review highlight"));
      return row && !row.textContent.includes("✓");
    });
    await commentRow().click();
    await dialog.getByLabel("Action").selectOption("Reply");
    await submit();
    await dialog.getByRole("heading", {name:"Reply"}).waitFor();
    await dialog.getByLabel("Message").fill("Reply from reviewer");
    await submit();
    await page.locator(".panel-list button").filter({hasText:"Reply from reviewer"}).waitFor();
    await shot("comments-reply");
    await save("comments-reopened.pdf");
    require("child_process").execFileSync(p.resolve(".venv/Scripts/python.exe"), ["-c",
      "import pypdf,sys; p=pypdf.PdfReader(sys.argv[1]); a=[x.get_object() for x in p.pages[0]['/Annots']]; parent=next(x for x in a if x.get('/Contents')=='Review highlight'); reply=next(x for x in a if x.get('/Contents')=='Reply from reviewer'); assert parent.get('/State')=='/None' or parent.get('/State')=='None'; assert reply.get('/IRT').idnum==parent.indirect_reference.idnum",
      p.join(profile,"comments-reopened.pdf")]);
    console.log("PASS drawn signature and saved annotation");
    await key("Control+w");
    await key("Control+w");
    await pick(["brief", "table"]);
    await tool("merge");
    await page.locator(".cards button").nth(3).waitFor();
    await save("combined.pdf");
    await tool("split");
    await dialog.locator('input[type="text"]').fill("1-2;3-4");
    await submit();
    await page.getByText("Saved 2 PDFs").waitFor();
    console.log("PASS merge and split by ranges");
    await tab("Home");
    await tool("compress");
    await submit();
    await dialog.getByText("Compression result").waitFor();
    await shot("compression");
    await key("Escape");
    await page
      .locator(".filename small")
      .getByText("Saved", { exact: true })
      .waitFor();
    console.log(
      "PASS compression preview and cancel restored working document",
    );
    await key("Control+w");
    await tool("create");
    await submit();
    await ready();
    await tab("Edit");
    await tool("addText");
    await drag(35, 51, 255, 42);
    await dialog.locator("textarea").fill("Aurex new document");
    await submit();
    await page
      .locator(".textLayer")
      .getByText("Aurex new document")
      .waitFor({ state: "attached" });
    await save("new.pdf");
    execFileSync(
      p.resolve(".venv/Scripts/python.exe"),
      [
        "-X",
        "utf8",
        "-c",
        `import sys,pypdf
from pathlib import Path
p=Path(sys.argv[1])
def doc(n):return pypdf.PdfReader(p/n)
fields=doc('filled.pdf').get_fields()
assert fields['Name']['/V']=='Aurex Reader'
assert fields['Invite']['/V']!='/Off'
assert len(doc('signed-mark.pdf').pages[0].images)>1
assert any(a.get_object().get('/Contents')=='Review highlight' for a in doc('marked.pdf').pages[0]['/Annots'])
assert len(doc('combined.pdf').pages)==4
for n in [1,2]:assert len(doc(f'combined - {n}.pdf').pages)==2
assert 'Aurex new document' in ' '.join(doc('new.pdf').pages[0].extract_text().split())`,
        profile,
      ],
      { stdio: "inherit" },
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS new PDF, independent form, image, comment, page, text checks",
    );
  } catch (e) {
    console.error(
      errors,
      await page
        .locator("body")
        .innerText()
        .then((s) => s.slice(-460)),
    );
    await shot("failure");
    throw e;
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

