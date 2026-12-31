const { _electron } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { manifest, newer, download } = require("../desktop/updates.cjs");
const { version } = require("../package.json");
const profile = fs.mkdtempSync(path.resolve("qa/update-"));
async function test() {
  assert(newer("0.15.0", "0.14.9"));
  assert(!newer("0.15.0", "0.15.0"));
  assert(!newer("0.9.9", "0.15.0"));
  assert.throws(() => newer("0.15.0-beta", "0.14.0"));
  const file = path.join(profile, "sample");
  const data = {size:3, sha256:createHash("sha256").update("abc").digest("hex")};
  await download(new Response("abc"), data, file);
  await assert.rejects(download(new Response("xyz"), data, file + "2"), /verification/);
  await assert.rejects(download(new Response("abcd"), data, file + "3"), /size/);
  if (fs.existsSync("release/update.sig")) {
    const bytes = fs.readFileSync("release/update.json");
    const sig = fs.readFileSync("release/update.sig");
    assert.equal(manifest(bytes, sig, "v" + version).version, version);
    assert.throws(() => manifest(bytes, sig, "v0.9.0"));
    assert.throws(() => manifest(Buffer.concat([bytes, Buffer.from(" ")]), sig, "v" + version));
  }
  const app = await _electron.launch({
    executablePath:path.resolve("release/win-unpacked/Aurex PDF.exe"),
    args:["--user-data-dir=" + profile]
  });
  try {
    const page = await app.firstWindow();
    await page.locator(".hero").waitFor();
    await page.keyboard.press("Control+k");
    await page.locator("dialog input").fill("Check for updates");
    const update = page.getByText("Check for updates", {exact:true}).first();
    await update.waitFor({timeout:5000});
    await page.waitForTimeout(350);
    await page.screenshot({path:"output/playwright/updates.png"});
    await app.evaluate(({dialog}) => {
      dialog.showMessageBox = async (window, options) => {
        global.updateResult = options.message + " " + options.detail;
        return {response:0};
      };
    });
    await update.click();
    const status = await app.evaluate(async () => {
      for (let i=0; i<200 && !global.updateResult; i++) await new Promise(r=>setTimeout(r,100));
      return global.updateResult;
    });
    console.log(status);
    assert.match(status, process.argv.includes("--published") ? /up to date/ : /HTTP 404|up to date/);
  } finally { await app.close(); }
}
test().catch(error => {console.error(error); process.exitCode = 1;});
