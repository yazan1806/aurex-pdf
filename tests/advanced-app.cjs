// Isolated Electron regression suite. Only synthetic files in the new QA profile are overwritten.
const { _electron } = require("playwright");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const profile = fs.mkdtempSync(path.resolve("qa/advanced-"));
const file = (n) => path.join(profile, n + ".pdf");
const dir = path.resolve("output/playwright/advanced");
fs.mkdirSync(dir, { recursive: true });
const python = (code, ...args) =>
  execFileSync(
    path.resolve(".venv/Scripts/python.exe"),
    ["-X", "utf8", "-c", code, ...args],
    { stdio: "inherit" },
  );
python(
  `
import pymupdf as pdf,sys
for dest,items in zip(sys.argv[1:],[["Cover"],["Oak","Elm","Ash","Fir","Yew"],["Conflict"]]):
    with pdf.open() as doc:
        for index,name in enumerate(items):
            p=doc.new_page(width=595,height=842)
            p.draw_rect((0,0,595,22),fill=(.12,.28+.06*index,.6),color=None)
            p.insert_text((50,85),name,fontsize=30,color=(.1,.2,.4))
            p.insert_text((50,125),"Aurex QA",fontsize=12)
        doc.save(dest)
`,
  file("book"),
  file("pages"),
  file("watch"),
);
const coverBytes = fs.readFileSync(file("book")),
  sourceBytes = fs.readFileSync(file("pages"));
const markFile = path.join(profile, "Private", "mark.bin");
const vaultFiles = () =>
  fs
    .readdirSync(path.join(profile, "Private"))
    .filter((n) => n.endsWith(".bin") && n !== "mark.bin");
const clock = 1700000000;
fs.utimesSync(file("watch"), clock, clock);
const errors = [];
async function launch(work) {
  const bin = process.env.AUREX_APP;
  const app = await _electron.launch({
    executablePath: bin,
    args: [
      ...(bin ? [] : [process.cwd()]),
      "--user-data-dir=" + profile,
      "--force-device-scale-factor=1",
    ],
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(12500);
  page.on("pageerror", (e) => errors.push(e.message));
  const key = (k) => page.keyboard.press(k);
  const dialog = page.locator("dialog[open]");
  const submit = () => dialog.locator(".primary").click();
  const shot = async (n) => {
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(dir, n + ".png") });
  };
  const tab = (name) =>
    page
      .locator(".ribbon nav")
      .getByRole("button", { name, exact: true })
      .click();
  const tool = (id) =>
    page
      .locator('[data-tool="' + id + '"]')
      .first()
      .click();
  const wait = async () => {
    await page.waitForTimeout(150);
    await page.locator(".veil").waitFor({ state: "detached" });
    if (await dialog.isVisible()) throw new Error(await dialog.innerText());
  };
  const active = (name) =>
    page.locator(".filename").filter({ hasText: name }).waitFor();
  const ready = async () => {
    await wait();
    await page.locator(".stack canvas[data-rendered=true]").first().waitFor();
  };
  const open = async (...names) => {
    await app.evaluate(({ dialog }, paths) => {
      dialog.showOpenDialog = async () => ({ filePaths: paths });
    }, names.map(file));
    await key("Control+o");
    await active(names.at(-1) + ".pdf");
    await ready();
  };
  const save = async (name) => {
    if (name)
      await app.evaluate(({ dialog }, dest) => {
        dialog.showSaveDialog = async () => ({ filePath: dest });
      }, file(name));
    await key(name ? "Control+Shift+s" : "Control+s");
    if (name) await active(name + ".pdf");
    await page
      .locator(".filename small")
      .getByText("Saved", { exact: true })
      .waitFor();
    await wait();
  };
  const position = async (top) => {
    await page.locator(".stack .sheet.drawing").first().waitFor();
    await key("Control+Enter");
    await dialog.getByText("Set position", { exact: true }).waitFor();
    await dialog.getByLabel("Left", { exact: true }).fill("75");
    await dialog.getByLabel("Top", { exact: true }).fill(String(top));
    await dialog.getByLabel("Width", { exact: true }).fill("290");
    await dialog.getByLabel("Height", { exact: true }).fill("60");
    await shot("position-" + top);
    await submit();
  };
  const jump = async (n) => {
    await page.locator('.thumbs button[data-page="' + (n - 1) + '"]').click();
    await page
      .locator(
        '.stack .sheet[data-page="' + (n - 1) + '"] canvas[data-rendered=true]',
      )
      .waitFor();
    await page.waitForTimeout(250);
  };
  try {
    await page.locator(".hero").waitFor();
    assert.equal(
      (await app.evaluate(({ app }) => app.getPath("userData"))).toLowerCase(),
      profile.toLowerCase(),
    );
    await work({
      page,
      key,
      dialog,
      submit,
      shot,
      tab,
      tool,
      wait,
      active,
      ready,
      open,
      save,
      position,
      jump,
    });
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(errors, (await page.locator("body").innerText()).slice(-800));
    await shot("failure");
    throw e;
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
  }
}
async function compose({
  page,
  key,
  dialog,
  submit,
  shot,
  tab,
  tool,
  wait,
  active,
  ready,
  open,
  save,
  position,
  jump,
}) {
  await open("book", "pages");
  await tool("settings");
  const keep = dialog.getByLabel(/Protect previous saves/);
  assert.equal(await keep.isChecked(), false);
  await keep.check();
  await submit();
  await wait();
  await tool("organize");
  const cards = page.locator(".cards > button");
  await cards.nth(1).click();
  await cards.nth(3).click({ modifiers: ["Control"] });
  const selected = page.locator(".cards > button.current");
  assert.equal(await selected.count(), 2);
  await shot("01-group");
  await cards.nth(1).dragTo(cards.first());
  await page.locator(".filename small").getByText("Unsaved").waitFor();
  await wait();
  assert.deepEqual(
    await selected.evaluateAll((list) => list.map((x) => +x.dataset.page)),
    [0, 1],
  );
  await shot("02-reorder");
  await cards
    .first()
    .dragTo(page.locator(".tabs").getByText("book.pdf", { exact: true }));
  await active("book.pdf");
  await ready();
  assert.equal(await page.locator(".thumbs button").count(), 3);
  assert.deepEqual(fs.readFileSync(file("book")), coverBytes);
  await shot("03-transfer");
  await tool("resizePages");
  await dialog.getByLabel("Pages", { exact: true }).fill("2-3");
  await dialog.getByLabel("Width (mm)").fill("180");
  await dialog.getByLabel("Height (mm)").fill("240");
  await shot("04-resize");
  await submit();
  await ready();
  await save();
  assert.equal(vaultFiles().length, 1);
  const stored = fs.readFileSync(
    path.join(profile, "Private", vaultFiles()[0]),
  );
  assert(
    !stored.includes(coverBytes) &&
      !stored.includes(coverBytes.toString("base64")),
  );
  python(
    `
from pypdf import PdfReader
import sys
doc=PdfReader(sys.argv[1])
assert len(doc.pages)==3
for page,label in zip(doc.pages,["Cover","Elm","Fir"]):
    assert label in page.extract_text()
    w,h=(595,842) if label=="Cover" else (180*72/25.4,240*72/25.4)
    for box in (page.mediabox,page.cropbox):
        assert abs(float(box.width)-w)<.01 and abs(float(box.height)-h)<.01
`,
    file("book"),
  );
  await page.locator(".tabs").getByText("pages.pdf", { exact: true }).click();
  await ready();
  await save("reordered");
  assert.deepEqual(fs.readFileSync(file("pages")), sourceBytes);
  python(
    `
from pypdf import PdfReader
import sys
doc=PdfReader(sys.argv[1])
assert len(doc.pages)==5
for page,label in zip(doc.pages,["Elm","Fir","Oak","Ash","Yew"]):
    assert label in page.extract_text()
`,
    file("reordered"),
  );
  console.log(
    "PASS multi-select reorder, drag to tab, original preservation and selected page sizing via pypdf",
  );
  await page.locator(".tabs").getByText("book.pdf", { exact: true }).click();
  await ready();
  await key("Control+0");
  await jump(2);
  await tab("View");
  await tool("rulers");
  const rulers = page.locator('.stack .sheet[data-page="1"] .ruler');
  await rulers.first().waitFor();
  assert.equal(await rulers.count(), 2);
  for (const axis of ["x", "y"]) {
    const labels = await page
      .locator('.stack .sheet[data-page="1"] .ruler.' + axis + " span")
      .allTextContents();
    assert.equal(labels[0], "mm");
    assert(labels.length > 3 && Number(labels[2]) === 2 * Number(labels[1]));
  }
  await shot("05-rulers");
  await tab("Edit");
  await tool("addText");
  await position(185);
  await dialog.locator("textarea").fill("Keyboard proof");
  assert.equal(await dialog.getByLabel("Left (pt)").inputValue(), "75");
  assert.equal(await dialog.getByLabel("Top (pt)").inputValue(), "185");
  await submit();
  await ready();
  await tab("Fill & Sign");
  await tool("signature");
  await dialog.getByLabel("Signature type").selectOption("Type");
  await dialog.getByLabel(/Save this new signature/).check();
  await submit();
  await dialog.getByLabel("Name", { exact: true }).fill("Aurex Test");
  await dialog.locator("select").selectOption("Georgia");
  await submit();
  await position(300);
  await ready();
  assert(!fs.readFileSync(markFile).includes("Aurex Test"));
  await shot("06-placement");
  await save();
  assert.equal(vaultFiles().length, 2);
  console.log(
    "PASS ruler labels, Ctrl+Enter text insertion and private typed mark storage",
  );
}
async function reopen({
  page,
  key,
  dialog,
  submit,
  shot,
  tab,
  tool,
  wait,
  active,
  ready,
  open,
  save,
  position,
  jump,
}) {
  await open("book");
  const latest = fs.readFileSync(file("book"));
  await tab("File");
  await tool("versions");
  const versions = dialog.locator("select");
  const saved = (await versions.locator("option").allTextContents()).filter(
    (v) => v.startsWith("Saved "),
  );
  assert.equal(saved.length, 2);
  await versions.selectOption(saved.at(-1));
  await shot("07-versions");
  await submit();
  await active("book - restored.pdf");
  await ready();
  await save("restored");
  assert.deepEqual(fs.readFileSync(file("restored")), coverBytes);
  assert.deepEqual(fs.readFileSync(file("book")), latest);
  console.log(
    "PASS previous save restored byte for byte in a separate tab after restart",
  );
  await page.locator(".tabs").getByText("book.pdf", { exact: true }).click();
  await ready();
  await key("Control+0");
  await tab("View"); await tool("scroll"); await jump(3);
  assert.equal(await page.locator(".thumbs button.current").getAttribute("data-page"), "2");
  await page.locator(".reader .viewport").hover();
  await page.mouse.wheel(0, -10000);
  await page.waitForFunction(() => document.querySelector(".thumbs button.current")?.getAttribute("data-page") === "0");
  await jump(3);
  await tab("Fill & Sign");
  await tool("signature");
  await dialog.getByLabel("Signature type").selectOption("Use saved signature");
  await shot("08-reuse");
  await submit();
  await position(330);
  await ready();
  await save();
  python(
    `
import sys
from pypdf import PdfReader
import pymupdf as pdf
p=PdfReader(sys.argv[1])
texts=[" ".join(page.extract_text().split()) for page in p.pages]
assert "Keyboard proof" in texts[1],texts
assert all("Aurex Test" in s for s in texts[1:]),texts
assert "Aurex Test" not in texts[0]
with pdf.open(sys.argv[1]) as doc:
    for index,key,y in [(1,"Keyboard proof",185),(1,"Aurex Test",300),(2,"Aurex Test",330)]:
        hit=doc[index].search_for(key)[0]
        assert abs(hit.x0-75)<3 and abs(hit.y0-y)<14,hit
`,
    file("book"),
  );
  await tool("signature");
  await dialog
    .getByLabel("Signature type")
    .selectOption("Forget saved signature");
  await submit();
  await dialog.getByText(/Permanently remove/).waitFor();
  await submit();
  await wait();
  assert(!fs.existsSync(markFile));
  await tool("settings");
  await dialog.getByLabel(/Delete all saved versions/).check();
  await submit();
  await dialog.getByText(/permanently removes archived versions/).waitFor();
  await submit();
  await wait();
  assert.deepEqual(vaultFiles(), []);
  console.log(
    "PASS mark reuse after relaunch, independent text and placement readback, vault cleanup",
  );
  await open("watch");
  const before = fs.statSync(file("watch"));
  await tab("Edit");
  await tool("addText");
  await position(245);
  await dialog.locator("textarea").fill("Pending local change");
  await submit();
  await ready();
  const external = fs.readFileSync(file("watch"));
  const at = external.indexOf("%PDF-1.");
  assert(at >= 0);
  external[at + 7] = external[at + 7] === 55 ? 54 : 55;
  fs.writeFileSync(file("watch"), external);
  fs.utimesSync(file("watch"), clock, clock);
  const after = fs.statSync(file("watch"));
  assert.equal(before.size, after.size);
  assert.equal(before.mtimeMs, after.mtimeMs);
  await key("Control+s");
  await dialog.getByText(/changed outside Aurex/).waitFor();
  await shot("09-conflict");
  await submit();
  await save("preserved");
  assert.deepEqual(fs.readFileSync(file("watch")), external);
  python(
    `
import sys
from pypdf import PdfReader
assert "Pending local change" in " ".join(PdfReader(sys.argv[1]).pages[0].extract_text().split())
assert "Pending local change" not in PdfReader(sys.argv[2]).pages[0].extract_text()
`,
    file("preserved"),
    file("watch"),
  );
  console.log(
    "PASS external overwrite refused for same size and timestamp, pending edit preserved separately",
  );
}
launch(compose)
  .then(() => launch(reopen))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });


