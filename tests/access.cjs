const { _electron } = require("playwright");
const fs = require("fs"),
  p = require("path"),
  assert = require("assert/strict");
const out = p.resolve("output/playwright/access"),
  appPath = process.env.AUREX_APP;
fs.mkdirSync(out, { recursive: true });
const report = [],
  errors = [];
async function test(scale) {
  const profile = fs.mkdtempSync(p.resolve("qa/a11y-"));
  const app = await _electron.launch({
    executablePath: appPath,
    args: [
      ...(appPath ? [] : [process.cwd()]),
      "--user-data-dir=" + profile,
      "--force-device-scale-factor=" + scale,
    ],
  });
  const pg = await app.firstWindow();
  pg.setDefaultTimeout(7500);
  pg.on("pageerror", (e) => errors.push(String(e)));
  async function inspect(name) {
    await pg.waitForTimeout(330);
    const result = await pg.evaluate(() => ({
      width: innerWidth,
      height: innerHeight,
      dpr: devicePixelRatio,
      overflow: document.querySelector(".app").scrollWidth - innerWidth,
      clipped: [...document.querySelectorAll(".quick button,.hero button")]
        .filter((el) => el.clientWidth < el.scrollWidth - 1)
        .map((x) => x.innerText),
    }));
    if (scale === 1 && ["home", "simple", "reader"].includes(name)) {
      await pg.evaluate(
        fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"),
      );
      result.axe = await pg.evaluate(async () =>
        (
          await window.axe.run(document, {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
            },
          })
        ).violations.map((v) => [
          v.id,
          v.impact,
          v.nodes.length,
          v.nodes.slice(0, 4).map((n) => n.target),
        ]),
      );
    }
    report.push({ name, scale, ...result });
    const shot = await app.evaluate(async ({ BrowserWindow }) =>
      (await BrowserWindow.getAllWindows()[0].webContents.capturePage())
        .toPNG()
        .toString("base64"),
    );
    fs.writeFileSync(
      p.join(out, name + "-" + scale + ".png"),
      Buffer.from(shot, "base64"),
    );
  }
  try {
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setContentSize(1366, 768),
    );
    await pg.locator(".hero").waitFor();
    await inspect("home");
    if (scale === 1) {
      await pg.keyboard.press("Tab");
      assert(
        await pg.evaluate(() => document.activeElement.tagName === "BUTTON"),
      );
      await pg.locator(".mode select").selectOption("Simple");
      await inspect("simple");
      await pg.locator(".mode select").selectOption("Professional");
      for (const [language, theme, zoom] of [
        ["Français", "Dark", "100"],
        ["العربية", "High contrast", "100"],
        ["Nederlands", "Light", "125"],
        ["Deutsch", "Light", "150"],
        ["Español", "Light", "200"],
        ["Italiano", "Light", "100"],
        ["English", "Light", "100"],
      ]) {
        await pg.locator('.titlebar button[data-tool="settings"]').click();
        const selects = pg.locator("dialog select");
        await selects.nth(1).selectOption(theme);
        await selects.nth(2).selectOption(language);
        await selects.nth(3).selectOption(zoom);
        await pg.locator("dialog .primary").click();
        await pg.locator("dialog").waitFor({ state: "detached" });
        await inspect("home-" + language);
        if (language === "العربية")
          assert.equal(await pg.locator("html").getAttribute("dir"), "rtl");
      }
    }
    await app.evaluate(
      ({ dialog }, f) =>
        (dialog.showOpenDialog = async () => ({ filePaths: [f] })),
      p.resolve("qa/samples/brief.pdf"),
    );
    await pg.keyboard.press("Control+o");
    await pg.locator(".stack canvas[data-rendered=true]").first().waitFor();
    await pg.keyboard.press("Control+0");
    await pg.keyboard.press("PageDown");
    const zoom = pg.getByRole("slider", {name:"Zoom"});
    await zoom.focus();
    const beforeZoom = await zoom.inputValue();
    await pg.keyboard.press("ArrowRight");
    assert.notEqual(await zoom.inputValue(), beforeZoom);
    await pg.keyboard.press("Control+k");
    await pg.getByRole("dialog").waitFor();
    await pg.keyboard.press("Escape");
    await pg.getByRole("dialog").waitFor({state:"detached"});
    await pg.locator(".viewport").focus();
    await inspect("reader");
    if (scale === 1) {
      await pg.keyboard.press("Control+k");
      assert.equal(await pg.getByRole("dialog").getAttribute("aria-labelledby") !== null, true);
      await pg.getByRole("dialog").getByRole("textbox").fill("  password  ");
      assert.equal(await pg.getByRole("dialog").getByRole("button", {name:"PDF to Word"}).count(), 0);
      await pg.getByRole("dialog").getByRole("textbox").fill("");
      await pg.keyboard.type("delete page 2");
      await pg.keyboard.press("Enter");
      await pg
        .getByRole("dialog")
        .getByRole("heading", { name: "Delete" })
        .waitFor();
      assert.equal(await pg.getByRole("dialog").getAttribute("aria-labelledby") !== null, true);
      await pg.keyboard.press("Escape");
      await pg.locator("dialog").waitFor({ state: "detached" });
      assert(
        await pg.locator(".filename small").getByText("Saved").isVisible(),
      );
    }
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
  }
}
async function run() {
  for (const n of [1, 1.25, 1.5, 2]) await test(n);
  assert.deepEqual(errors, []);
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    fs.writeFileSync(
      "qa/access.json",
      JSON.stringify({ errors, report }, null, 2),
    );
    console.log(JSON.stringify({ errors, report }));
  });
