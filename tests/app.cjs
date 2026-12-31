const { _electron } = require("playwright"),
  fs = require("fs"),
  p = require("path"),
  assert = require("assert/strict");
const out = p.resolve("output/playwright"),
  profile = p.resolve("qa/profile-" + Date.now()),
  sample = (x) => p.resolve("qa/samples/" + x + ".pdf");
fs.mkdirSync(out, { recursive: true });
const packed = process.argv[2],
  results = { build: packed || "development" },
  errors = [];
let app, page;
async function launch() {
  const time = Date.now();
  app = await _electron.launch({
    executablePath: packed ? p.resolve(packed) : require("electron"),
    args: [
      ...(packed ? [] : ["."]),
      "--user-data-dir=" + profile,
      "--force-device-scale-factor=1",
    ],
  });
  page = await app.firstWindow();
  page.setDefaultTimeout(7500);
  page.on("console", (m) => {
    if (m.type() !== "log") console.log(m.type(), m.text().slice(0, 320));
  });
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  await page.locator(".hero").waitFor();
  results.startup = Date.now() - time;
  console.log("Home ready", results.startup);
}
async function size(width, height) {
  await app.evaluate(
    ({ BrowserWindow }, s) =>
      BrowserWindow.getAllWindows()[0].setContentSize(...s),
    [width, height],
  );
  await page.waitForTimeout(200);
}
async function shot(name) {
  await page.waitForTimeout(230);
  await page.screenshot({ path: p.join(out, name + ".png") });
}
async function choose(file, dest) {
  await app.evaluate(
    ({ dialog }, args) => {
      dialog.showOpenDialog = async () => ({
        filePaths: args[0],
        canceled: false,
      });
      dialog.showSaveDialog = async () => ({
        filePath: args[1],
        canceled: false,
      });
    },
    [[file].flat(), dest],
  );
}
const key = (k) => page.keyboard.press(k),
  tool = (k) =>
    page
      .locator('[data-tool="' + k + '"]')
      .last()
      .click(),
  tab = (x) =>
    page
      .locator(".ribbon nav")
      .getByRole("button", { name: x, exact: true })
      .click(),
  btn = (x) =>
    page.getByRole("button", { name: x, exact: true }).last().click();
const ready = () =>
    page.locator(".stack canvas[data-rendered=true]").first().waitFor(),
  submit = () => page.locator("dialog .primary").click();
async function main() {
  await launch();
  await size(1366, 768);
  await shot("01-home");
  await choose(sample("brief"));
  let start = Date.now();
  await key("Control+o");
  await ready();
  results.open = Date.now() - start;
  console.log("PDF open", results.open);
  await shot("02-reader");
  console.log((await page.locator("body").innerText()).slice(0, 730));
  if (process.env.SHOTS) return;
  await key("Control+f");
  await page.locator("#search").fill("the");
  await key("Enter");
  await page.locator(".finder>button").first().waitFor();
  await shot("03-find");
  await key("Escape");
  await tab("Organize");
  await page.locator(".cards button").nth(1).click();
  await shot("04-organize");
  await tool("rotate");
  await submit();
  await page.locator(".filename small").getByText("Unsaved").waitFor();
  await key("Control+z");
  await page
    .locator(".filename small")
    .getByText("Saved", { exact: true })
    .waitFor();
  await key("Control+y");
  await page.locator(".filename small").getByText("Unsaved").waitFor();
  await choose(sample("brief"), p.resolve("qa/rotated.pdf"));
  await key("Control+Shift+s");
  await page.locator(".filename").getByText("Saved", { exact: true }).waitFor();
  assert(fs.existsSync("qa/rotated.pdf"));
  await tab("Home");
  await ready();
  await key("Control+Home");
  await page.locator(".thumbs button").first().click();
  await tool("edit");
  await page
    .locator(".stack .textLayer span")
    .first()
    .waitFor({ state: "attached" });
  const line = page
    .locator(".stack .textLayer span")
    .filter({ hasText: /[a-z]{4}/i })
    .first();
  const box = await line.boundingBox();
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.52);
  await page.locator("dialog textarea").fill("Aurex edit");
  await shot("05-edit");
  await submit();
  await page
    .locator(".stack .textLayer")
    .getByText("Aurex edit", { exact: false })
    .first()
    .waitFor({ state: "attached" });
  await choose(sample("brief"), p.resolve("qa/ui-edited.pdf"));
  await key("Control+Shift+s");
  await page
    .locator(".filename small")
    .getByText("Saved", { exact: true })
    .waitFor();
  await key("Control+w");
  await choose(p.resolve("qa/ui-edited.pdf"));
  await key("Control+o");
  await ready();
  await page
    .locator(".stack .textLayer")
    .getByText("Aurex edit", { exact: false })
    .first()
    .waitFor({ state: "attached" });
  await tab("Edit");
  await tool("findReplace");
  await page.getByRole("dialog").getByLabel("Find",{exact:true}).fill("Aurex edit");
  await page.getByRole("dialog").getByLabel("Replace with",{exact:true}).fill("Aurex verified");
  await submit();
  await page.locator(".stack .textLayer").getByText("Aurex verified",{exact:false}).first().waitFor({state:"attached"});
  const replacement = p.resolve("qa/ui-replaced.pdf");
  await choose(sample("brief"),replacement);
  await key("Control+Shift+s");
  await page.locator(".filename small").getByText("Saved",{exact:true}).waitFor();
  require("node:child_process").execFileSync(p.resolve(".venv/Scripts/python.exe"),["-c",
    "from pypdf import PdfReader; import sys,unicodedata; text=' '.join(unicodedata.normalize('NFKC',p.extract_text()) for p in PdfReader(sys.argv[1]).pages); assert 'Aurex verified' in text and 'Aurex edit' not in text",replacement]);
  results.findReplace = true;
  await choose(sample("large"));
  start = Date.now();
  await key("Control+o");
  await page.locator(".filename").filter({ hasText: "large.pdf" }).waitFor();
  await ready();
  results.large = Date.now() - start;
  await page.locator(".status input").first().fill("600");
  await key("Enter");
  await page
    .locator('.stack .sheet[data-page="599"] canvas[data-rendered=true]')
    .waitFor();
  results.largeLast = Date.now() - start;
  results.activeCanvases = await page
    .locator(".stack canvas")
    .evaluateAll(
      (cs) => cs.filter((c) => c.width > 0 && c.dataset.rendered).length,
    );
  assert(results.activeCanvases < 15);
  results.mountedPages = await page.locator(".stack .sheet").count();
  results.mountedThumbnails = await page.locator(".thumbs .sheet").count();
  assert(results.mountedPages < 25 && results.mountedThumbnails < 30);
  await shot("06-large");
  await key("Control+w");
  await choose(sample("corrupt"));
  await key("Control+o");
  await page.locator("dialog").waitFor();
  console.log(await page.locator("dialog").innerText());
  await submit();
  await key("Control+k");
  await page.locator("dialog input").fill("rotate all pages");
  await key("Enter");
  await submit();
  await page.locator(".filename small").getByText("Unsaved").waitFor();
  await page.waitForTimeout(400);
  const files = fs.readdirSync(p.join(profile, "Revisions"));
  assert(files.some((x) => x.endsWith(".json")));
  results.recoveryManifest = true;
  await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
  await new Promise((r) => setTimeout(r, 500));
  const stale = p.join(profile,"Revisions","12345678-0000-0000-0000-123456789abc.pdf");
  fs.copyFileSync(sample("brief"), stale);
  const old = new Date(Date.now() - 48*60*60*1000);
  fs.utimesSync(stale, old, old);
  const initial = results.startup;
  await launch();
  assert.equal(fs.existsSync(stale), false);
  results.startup = initial;
  await page.getByText("Recover changes?").waitFor();
  await submit();
  await ready();
  await page.locator(".filename small").getByText("Unsaved").waitFor();
  results.recovered = true;
  await shot("07-recovery");
  await key("Control+w");
  await btn("Discard");
  await page.locator(".mode select").selectOption("Simple");
  await shot("08-simple");
  await page.locator(".mode select").selectOption("Standard");
  await shot("09-history");
  for (const [w, h] of [
    [1536, 864],
    [1920, 1080],
    [2560, 1440],
    [3840, 2160],
  ]) {
    await size(w, h);
    results[w] = await page.evaluate(() => [innerWidth, innerHeight]);
    await shot("home-" + w);
  }
  assert.deepEqual(errors, []);
}
main()
  .then(() => {
    results.success = true;
  })
  .catch(async (e) => {
    console.error(e);
    process.exitCode = 1;
    await shot("failure").catch(() => {});
    console.error(
      await page
        ?.locator("body")
        .innerText()
        .then((x) => x.slice(-640))
        .catch(() => ""),
    );
  })
  .finally(async () => {
    console.log(results);
    fs.writeFileSync(
      "qa/app-" + (packed ? "packaged" : "dev") + ".json",
      JSON.stringify(results, null, 2),
    );
    if (app) await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app?.close().catch(() => {});
  });
