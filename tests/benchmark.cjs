const { _electron } = require("playwright"),
  fs = require("fs"),
  p = require("path");
const results = [];
async function bench() {
  const bin = process.env.AUREX_APP;
  const profile = fs.mkdtempSync(p.resolve("qa/bench-"));
  const start = performance.now();
  const app = await _electron.launch({
    executablePath: bin,
    args: [...(bin ? [] : [process.cwd()]), "--user-data-dir=" + profile],
  });
  try {
    const pg = await app.firstWindow();
    await pg.locator(".hero").waitFor();
    const home = performance.now() - start;
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ filePaths: [file] });
    }, p.resolve("qa/samples/brief.pdf"));
    await pg.evaluate(() => {
      document.addEventListener("keydown", () => {
        const t = performance.now();
        const obs = new MutationObserver(() => {
          if (!document.querySelector(".stack canvas[data-rendered=true]")) return;
          obs.disconnect();
          requestAnimationFrame(() => {window.firstCanvas = Math.round(performance.now()-t)});
        });
        obs.observe(document.body,{subtree:true,attributes:true,attributeFilter:["data-rendered"]});
      },{once:true,capture:true});
    });
    const time = performance.now();
    await pg.keyboard.press("Control+o");
    await pg.locator(".stack canvas[data-rendered=true]").first().waitFor();
    const opened = performance.now() - time;
    const metrics = () =>
      app.evaluate(({ app }) =>
        app
          .getAppMetrics()
          .map((m) => ({
            cpu: m.cpu.percentCPUUsage,
            ram: m.memory.workingSetSize,
          })),
      );
    await pg.waitForTimeout(1500);
    await metrics();
    await pg.waitForTimeout(3000);
    const data = await metrics();
    const r = {
      home_ms: Math.round(home),
      open_ms: Math.round(opened),
      firstCanvas_ms: await pg.evaluate(() => window.firstCanvas),
      dpr: await pg.evaluate(() => devicePixelRatio),
      processes: data.length,
      totalWorkingSetMiB: Math.round(
        data.reduce((a, b) => a + b.ram, 0) / 1024,
      ),
      cpuPercentSum: +data.reduce((a, b) => a + b.cpu, 0).toFixed(2),
    };
    console.log(r);
    results.push(r);
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
  }
}
async function run() {
  for (let i = 0; i < 3; i++) await bench();
  fs.writeFileSync("qa/benchmark.json", JSON.stringify(results, null, 2));
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
