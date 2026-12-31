/** End-to-end conversion tests with real PDF and Office files. Only native file dialogs are substituted. */
const { _electron } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const profile = fs.mkdtempSync(path.join(root, "qa", "conversion-profile-"));
const src = path.join(root, "qa", "samples", "brief.pdf");
const original = fs.readFileSync(src);
const output = path.join(root, "output", "playwright", "conversion");
fs.mkdirSync(output, { recursive: true });
const executablePath = process.env.AUREX_APP;
const python = path.join(root, ".venv", "Scripts", "python.exe");

async function test() {
  const app = await _electron.launch({
    executablePath,
    cwd: root,
    args: [
      "--user-data-dir=" + profile,
      ...(executablePath ? [] : [root]),
      src,
    ],
  });
  let page;
  const issues = [];
  try {
    assert.equal(
      await app.evaluate(({ app }) => app.getPath("userData")),
      profile,
    );
    page = await app.firstWindow();
    page.on("pageerror", (err) => issues.push(err.message));
    page.setDefaultTimeout(60000);
    const modal = page.locator("dialog[open]");
    const tool = (id) =>
      page
        .locator('[data-tool="' + id + '"]')
        .first()
        .click();
    const capture = (file) =>
      page.screenshot({
        path: path.join(output, file + ".png"),
        animations: "disabled",
      });
    const title = (name) =>
      modal.getByRole("heading", { name, exact: true }).waitFor();
    const submit = () => modal.locator("footer .primary").click();
    const cancel = () =>
      modal.getByRole("button", { name: "Cancel", exact: true }).click();
    const ribbon = () =>
      page
        .locator(".ribbon nav")
        .getByRole("button", { name: "Convert", exact: true })
        .click();
    const pick = async (dest, ...inputs) =>
      app.evaluate(
        ({ dialog }, { dest, inputs, dir }) => {
          dialog.showSaveDialog = async () => ({
            canceled: false,
            filePath: dest,
          });
          dialog.showOpenDialog = async (_, cfg) => ({
            canceled: false,
            filePaths: cfg.properties.includes("openDirectory")
              ? [dir]
              : inputs,
          });
        },
        { dest, inputs, dir: profile },
      );
    const save = async (name) => {
      const dest = path.join(profile, name);
      await pick(dest);
      await submit();
      await title("Conversion complete");
      assert.ok(fs.statSync(dest).size > 500);
      await cancel();
      return dest;
    };
    await page.locator(".filename").filter({ hasText: "brief.pdf" }).waitFor();
    await ribbon();
    await tool("docx");
    await title("Convert PDF");
    assert.equal(await modal.getByLabel("Output format").inputValue(), "docx");
    await modal.getByLabel("Pages (1–3)").fill("1-2");
    await modal.getByLabel("Conversion mode").selectOption("layout");
    await capture("word-options");
    const word = await save("output.docx");
    await tool("xlsx");
    await title("Convert PDF");
    assert.equal(await modal.getByLabel("Output format").inputValue(), "xlsx");
    await modal.getByLabel("Pages (1–3)").fill("2");
    const sheet = await save("output.xlsx");
    await tool("pptx");
    await title("Convert PDF");
    const presentation = await save("output.pptx");
    await tool("png");
    await title("Convert PDF");
    await modal.getByLabel("Output format").selectOption("jpg");
    await modal.getByLabel("Resolution (DPI)").fill("100");
    await modal.getByLabel("Quality").fill("87");
    const images = await save("raster.zip");
    await pick(null, src, path.join(root, "qa", "samples", "table.pdf"));
    await tool("batch");
    await title("Batch convert");
    await modal.getByLabel("Output format").selectOption("png");
    await modal.getByLabel("Resolution (DPI)").fill("72");
    await submit();
    await title("Batch results");
    assert.match(await modal.innerText(), /2 \/ 2 files saved/);
    await capture("batch");
    await submit();
    await tool("history");
    await title("Conversion history");
    assert.match(await modal.innerText(), /output\.xlsx/);
    await capture("history");
    await cancel();
    const pdf = path.join(profile, "roundtrip.pdf");
    await pick(pdf, word);
    await tool("from");
    await title("Create PDF");
    await submit();
    await title("Conversion complete");
    await capture("created");
    await submit();
    await page
      .locator(".filename")
      .filter({ hasText: "roundtrip.pdf" })
      .waitFor();
    await page.locator(".viewport canvas[data-rendered=true]").first().waitFor();
    await capture("word-to-pdf");
    execFileSync(
      python,
      [
        "-X",
        "utf8",
        "-c",
        String.raw`
import docx,openpyxl,pptx,pypdf,sys,io,zipfile
from pathlib import Path
from PIL import Image
word,sheet,pres,photos,pdf=sys.argv[1:]
doc=docx.Document(word)
assert len(doc.sections)==2
assert "The estuary corridor" in [p.text for p in doc.paragraphs]
assert doc.tables[0].cell(1,1).text=="14250" and len(doc.inline_shapes)==1
ws=openpyxl.load_workbook(sheet).active
assert ws["A2"].value=="West Pier" and ws["B2"].value==14250 and ws.max_row==5
slides=pptx.Presentation(pres).slides
assert len(slides)==3 and any(s.has_table for s in slides[1].shapes)
assert any(s.has_text_frame and s.text=="The estuary corridor" for s in slides[0].shapes)
for file,format in [(photos,"JPEG"),(Path(pdf).with_name("brief.zip"),"PNG")]:
 with zipfile.ZipFile(file) as z:
  assert len(z.namelist())==3
  for part in z.namelist():
   with Image.open(io.BytesIO(z.read(part))) as im:
    assert im.format==format
    im.load()
with Image.open(Path(pdf).with_name("table.png")) as im:
 assert im.format=="PNG"
 im.load()
rd=pypdf.PdfReader(pdf)
assert len(rd.pages)==2
assert "The estuary corridor" in rd.pages[0].extract_text() and "West Pier" in rd.pages[1].extract_text()
`.trim(),
        word,
        sheet,
        presentation,
        images,
        pdf,
      ],
      { stdio: "inherit" },
    );
    assert.deepEqual(fs.readFileSync(src), original);
    assert.deepEqual(issues, []);
    console.log(
      "PASS Electron PDF to editable DOCX, XLSX, PPTX, JPEG ZIP, batch PNG, history, DOCX to PDF and reopened result. Source unchanged.",
    );
  } catch (err) {
    if (page) {
      await page
        .screenshot({ path: path.join(output, "failure.png") })
        .catch(() => {});
      console.error(await page.locator("dialog[open]").allTextContents());
    }
    throw err;
  } finally {
    await app.evaluate(({app}) => app.exit(0)).catch(()=>{});
    await app.close().catch(()=>{});
  }
}
test().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
