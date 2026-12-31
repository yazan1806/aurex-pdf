const { _electron } = require("playwright");
const fs = require("fs"),
  p = require("path"),
  assert = require("assert/strict");
const profile = fs.mkdtempSync(p.resolve("qa/safety-")),
  src = p.join(profile, "specimen.pdf"),
  dest = p.join(profile, "clean.pdf");
const original = fs.readFileSync("qa/samples/redact.pdf");
fs.writeFileSync(src, original);
async function test() {
  const bin = process.env.AUREX_APP;
  const app = await _electron.launch({
    executablePath: bin,
    args: [...(bin ? [] : [process.cwd()]), "--user-data-dir=" + profile, src],
  });
  const pg = await app.firstWindow(),
    errors = [];
  pg.on("pageerror", (e) => errors.push(String(e)));
  pg.setDefaultTimeout(7500);
  const key = (k) => pg.keyboard.press(k);
  const submit = () => pg.locator("dialog .primary").click();
  const file = (f) =>
    app.evaluate(({ dialog }, f) => {
      dialog.showSaveDialog = async () => ({ filePath: f });
    }, f);
  try {
    await pg.locator(".stack canvas[data-rendered=true]").first().waitFor();
    await key("Control+0");
    await pg
      .locator(".ribbon nav")
      .getByText("Protect", { exact: true })
      .click();
    await pg.locator("[data-tool=redact]").click();
    await pg.waitForTimeout(600);
    const box = await pg.locator(".stack .sheet").first().boundingBox();
    function pointer(x, y) {
      return pg.mouse.move(
        box.x + (x * box.width) / 595,
        box.y + (y * box.height) / 842,
      );
    }
    await pointer(35, 54);
    await pg.mouse.down();
    await pointer(300, 103);
    await pg.mouse.up();
    await submit();
    await pg.locator(".filename small").getByText("Unsaved").waitFor();
    await file(src);
    await key("Control+s");
    await pg
      .locator("dialog")
      .getByText(/Choose a different destination/)
      .waitFor();
    await submit();
    assert.deepEqual(fs.readFileSync(src), original);
    await file(dest);
    await key("Control+s");
    await pg
      .locator(".filename small")
      .getByText("Saved", { exact: true })
      .waitFor();
    const check = `from tests.test_editing import check_streams
from pypdf import PdfReader
from pathlib import Path
import sys
doc=PdfReader(sys.argv[1])
check_streams(Path(sys.argv[1]).read_bytes(),"CONFIDENTIAL")
assert "Visible text" in doc.pages[0].extract_text()
print("PASS redacted copy inspected independently with pypdf and pikepdf")`;
    require("child_process").execFileSync(
      p.resolve(".venv/Scripts/python.exe"),
      ["-X", "utf8", "-c", check, dest],
      { stdio: "inherit" },
    );
    await pg.screenshot({ path: p.resolve("output/playwright/redaction.png") });
    await key("Control+w");
    await app.evaluate(({ dialog }, src) => {
      dialog.showOpenDialog = async () => ({ filePaths: [src] });
    }, src);
    await key("Control+o");
    await pg.locator(".stack canvas[data-rendered=true]").first().waitFor();
    await key("Control+k");
    await pg.locator("dialog input").fill("rotate all pages");
    await key("Enter");
    await submit();
    await pg.locator(".filename small").getByText("Unsaved").waitFor();
    const external = fs.readFileSync("qa/samples/table.pdf");
    fs.writeFileSync(src, external);
    await key("Control+s");
    await pg
      .locator("dialog")
      .getByText(/changed outside Aurex/)
      .waitFor();
    await submit();
    assert.deepEqual(fs.readFileSync(src), external);
    console.log("PASS external change guard and redaction source guard");
    const race = p.join(profile,"destination-race.pdf");
    await file(race);
    const selected = await pg.evaluate(() => window.aurex.call("target", {name:"destination-race", ext:"pdf"}));
    assert.equal(selected, race);
    fs.writeFileSync(race, external);
    await assert.rejects(pg.evaluate(({src,dest}) => window.aurex.call("save", {src,dest}),
      {src,dest:race}), /destination changed outside Aurex/);
    assert.deepEqual(fs.readFileSync(race),external);
    console.log("PASS externally created destination preserved after save dialog");
    const second = require("node:child_process").spawn(bin || require("electron"), [
      ...(bin ? [] : [process.cwd()]), "--user-data-dir=" + profile,
      p.resolve("qa/samples/table.pdf")
    ], {windowsHide:true, stdio:"ignore"});
    let forwarded;
    for (let i=0;i<100 && !forwarded;i++) {
      forwarded = app.windows().find(candidate => candidate !== pg);
      if (!forwarded) await new Promise(resolve => setTimeout(resolve,100));
    }
    assert(forwarded, "Second launch did not open a window in the existing instance");
    await forwarded.locator(".filename").filter({hasText:"table.pdf"}).waitFor();
    await forwarded.close();
    assert(second.exitCode !== null || second.killed || app.windows().length === 1);
    console.log("PASS a second launch forwards the PDF to a separate window");
    assert.equal(fs.readdirSync(p.join(profile,"Revisions")).filter(name=>name.startsWith("operation-")).length,0);
    assert.deepEqual(errors, []);
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
