const { _electron } = require("playwright");
const fs = require("fs"),
  path = require("path"),
  assert = require("assert/strict");
const { execFileSync } = require("child_process");
const profile = fs.mkdtempSync(path.resolve("qa/form-"));
const source = path.join(profile, "contact.pdf");
const output = path.join(profile, "contact-final.pdf");
const dir = path.resolve("output/playwright/forms");
const python = path.resolve(".venv/Scripts/python.exe");
fs.mkdirSync(dir, { recursive: true });
execFileSync(python, [
  "-c",
  `
import pymupdf as pdf, sys
d=pdf.open()
p=d.new_page()
p.insert_text((50,64),"Stay in touch",fontsize=22)
p.insert_text((50,115),"Email")
p.draw_rect((120,95,345,125))
p.draw_rect((50,148,65,163))
p.insert_text((75,160),"I agree")
p.insert_text((50,204),"Choose a district")
d.save(sys.argv[1])`,
  source,
]);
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
  page.setDefaultTimeout(11000);
  page.on("pageerror", (e) => errors.push(e.message));
  const dialog = page.locator("dialog[open]");
  const tool = (id) =>
    page
      .locator('[data-tool="' + id + '"]')
      .first()
      .click();
  const submit = () => dialog.locator(".primary").click();
  const key = (k) => page.keyboard.press(k);
  const shot = async (n) => {
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(dir, n + ".png") });
  };
  const ready = async () => {
    await dialog.waitFor({ state: "detached" });
    await page.locator(".veil").waitFor({ state: "detached" });
    await page.locator(".stack canvas[data-rendered=true]").first().waitFor();
    await page.waitForTimeout(200);
  };
  try {
    await page.locator(".hero").waitFor();
    await app.evaluate(
      ({ dialog }, { source, output }) => {
        dialog.showOpenDialog = async () => ({ filePaths: [source] });
        dialog.showSaveDialog = async () => ({ filePath: output });
      },
      { source, output },
    );
    await key("Control+o");
    await ready();
    await key("Control+0");
    await page
      .locator(".ribbon nav")
      .getByRole("button", { name: "Forms", exact: true })
      .click();
    await tool("detectFields");
    await dialog.getByText("Email", { exact: true }).waitFor();
    assert.equal(await dialog.locator("input[type=checkbox]").count(), 2);
    const preview = dialog.getByRole("button", { name: "Field 1 Email" });
    await preview.click();
    const first = dialog.locator("input[type=checkbox]").first();
    assert.equal(await first.isChecked(), false);
    await first.check();
    assert.equal(await preview.getAttribute("aria-pressed"), "true");
    await shot("01-detect");
    await submit();
    await ready();
    await tool("manageFields");
    await dialog
      .getByRole("button", { name: "Edit", exact: true })
      .first()
      .click();
    await dialog.getByLabel("Input validation").selectOption("email");
    await dialog.getByLabel("Required").check();
    await dialog.getByLabel("Accessible label").fill("Work address");
    await shot("02-edit");
    await submit();
    await ready();
    await tool("checkFields");
    await dialog.getByText(/A value is required/).waitFor();
    await dialog.getByRole("button", { name: "Fill form" }).click();
    await dialog.locator("input").fill("qa@example.test");
    await submit();
    await ready();
    console.log("PASS detection, edit, required check and email fill");
    await tool("addField");
    await page.waitForTimeout(300);
    const b = await page.locator(".stack .sheet").first().boundingBox(),
      s = b.width / 595;
    await page.mouse.move(b.x + 50 * s, b.y + 214 * s);
    await page.mouse.down();
    await page.mouse.move(b.x + 230 * s, b.y + 312 * s, { steps: 10 });
    await page.mouse.up();
    await dialog.getByLabel("Field name").fill("District");
    await dialog.getByLabel("Field type").selectOption("radio");
    await dialog
      .getByLabel("Choices separated by commas")
      .fill("East End,West End");
    await shot("03-create");
    await submit();
    await ready();
    await key("Escape");
    await tool("manageFields");
    await dialog.getByText("District · West End").waitFor();
    await shot("04-manage");
    await dialog.getByRole("button", { name: "Fill form" }).last().click();
    assert.equal(await dialog.locator("select").inputValue(), "West End");
    await submit();
    await ready();
    await tool("fieldOrder");
    await dialog.getByRole("button", { name: "Move up I agree" }).click();
    await shot("05-order");
    await submit();
    await ready();
    await tool("checkFields");
    await dialog.getByText(/No validation errors found/).waitFor();
    await submit();
    await ready();
    await shot("06-filled");
    await key("Control+Shift+s");
    await page
      .locator(".filename")
      .filter({ hasText: "contact-final.pdf" })
      .waitFor();
    execFileSync(python, [
      "-c",
      `
from pypdf import PdfReader
import sys
doc=PdfReader(sys.argv[1])
f=doc.get_fields()
assert f['Email']['/V']=='qa@example.test'
assert f['Email']['/TU']=='Work address'
assert f['District']['/V']=='/West End'
assert [i.get_object()['/AS'] for i in f['District']['/Kids']]==['/Off','/West End']
assert doc.pages[0]['/Tabs']=='/A'
assert doc.pages[0]['/Annots'][0].get_object()['/Parent']['/T']=='I agree'
`,
      output,
    ]);
    assert.deepEqual(errors, []);
    console.log(
      "PASS grouped radio creation and selection, tab order, independent pypdf output verification",
    );
    const calcSource = path.join(profile, "invoice.pdf");
    const calcOutput = path.join(profile, "invoice-result.pdf");
    execFileSync(python, ["-c", `
import pymupdf as pdf, sys
d=pdf.open(); p=d.new_page()
for i,(name,value) in enumerate([("Quantity","3"),("Unit price","2.50"),("Total","")]):
    w=pdf.Widget(); w.field_type=pdf.PDF_WIDGET_TYPE_TEXT
    w.field_name=name; w.field_value=value; w.rect=pdf.Rect(50,50+i*55,250,85+i*55)
    p.add_widget(w)
d.save(sys.argv[1])`, calcSource]);
    await app.evaluate(({dialog}, args) => {
      dialog.showOpenDialog = async () => ({filePaths:[args[0]]});
      dialog.showSaveDialog = async () => ({filePath:args[1]});
    }, [calcSource, calcOutput]);
    await key("Control+o");
    await page.locator(".filename").filter({hasText:"invoice.pdf"}).waitFor();
    await ready();
    await page.locator(".ribbon nav").getByRole("button", {name:"Forms",exact:true}).click();
    await tool("calculateFields");
    await dialog.getByLabel("First operand").selectOption("Quantity");
    await dialog.getByLabel("Second operand").selectOption("Unit price");
    await dialog.getByLabel("Operation").selectOption("Multiply");
    await dialog.getByLabel("Result field").selectOption("Total");
    await dialog.getByLabel("Recalculate when fields change").check();
    await shot("07-calculation");
    await submit();
    await ready();
    await key("Control+Shift+s");
    await page.locator(".filename").filter({hasText:"invoice-result.pdf"}).waitFor();
    execFileSync(python, ["-c", "from pypdf import PdfReader; import sys; assert PdfReader(sys.argv[1]).get_fields()['Total']['/V']=='7.5'", calcOutput]);
    await key("Control+w");
    await app.evaluate(({dialog}, file) => {
      dialog.showOpenDialog = async () => ({filePaths:[file]});
    }, calcOutput);
    await key("Control+o");
    await page.locator(".filename").filter({hasText:"invoice-result.pdf"}).waitFor();
    await ready();
    await page.locator(".ribbon nav").getByRole("button", {name:"Forms",exact:true}).click();
    await tool("manageFields");
    await dialog.getByRole("button", {name:"Fill form"}).first().click();
    await dialog.locator("input").fill("4");
    await submit();
    await ready();
    await key("Control+s");
    await page.locator(".filename small").getByText("Saved",{exact:true}).waitFor();
    execFileSync(python, ["-c", "from pypdf import PdfReader; import sys; assert PdfReader(sys.argv[1]).get_fields()['Total']['/V']=='10'", calcOutput]);
    console.log("PASS field calculation saved in the result field");
  } catch (e) {
    console.error(errors, (await page.locator("body").innerText()).slice(-660));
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
