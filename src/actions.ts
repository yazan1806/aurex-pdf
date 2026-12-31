import {placeField,formTool} from './forms'
import {positionTool,language} from "./reading"
import {openObjects} from './Objects'
import {
  S,
  api,
  t,
  nameOf,
  base,
  pretty,
  patch,
  refresh,
  pref,
  toast,
  attempt,
  form,
  info,
  confirm,
  filePick,
  target,
  current,
  dirty,
  all,
  range,
  job,
  run,
  query,
  activate,
  go,
  open,
  undo,
  modify,
  save,
  close,
} from "./state";
import { beforeCompression, reviewCompression } from "./compression";
import { languages } from "./i18n";
import { tools, quick, defaultKeys } from "./tools";
import { compareDoc, printDoc } from "./Compare";
import { securityTool } from "./security";
import {
  batchConvert,
  convertDoc,
  conversionHistory,
  importDoc,
} from "./convert";
const text = ["text", "Text", "area", "", true],
  author = ["author", "Author", "text", "Aurex PDF"],
  color = ["color", "Color", "color", "#165ad6"],
  opacity = ["opacity", "Opacity (0–1)", "number", 1];
const pagesField = (v = "") => ["pages", "Pages (blank for all)", "text", v];
const fonts = [
  "Arial",
  "Times New Roman",
  "Courier New",
  "Segoe UI",
  "Calibri",
  "Georgia",
  "Segoe Script",
  "Segoe Print",
];
const imageFields = [
  ["keepAspect", "Keep aspect ratio", "check", true],
  ["behind", "Behind content", "check"],
  ["removeBackground", "Remove white background", "check"],
  ["angle", "Rotation in degrees", "number", 0],
  ["flipX", "Flip horizontally", "check"],
  ["flipY", "Flip vertically", "check"],
  opacity,
];
const annotations =
  "highlight underline strike squiggly note freeText callout ink line arrow rectangle circle polygon stamp".split(
    " ",
  );
const toolsOnPage = [
  ...annotations,
  ..."edit addText insertImage image link qr crop signature check cross date initials fill redact addField fields measure eraser printArea".split(
    " ",
  ),
];
export const action = (id: string, arg?: any) =>
  attempt(() => execute(id, arg));
export function zoom(scale: number) {
  const d = S.active;
  d.fit = "";
  d.zoom = Math.max(0.1, Math.min(64, scale));
  refresh();
  go(d.page);
}
export async function inspect(page = S.active.page) {
  const d = S.active;
  if (d.inspect?.page !== page)
    d.inspect = { ...(await query("inspect", { page })), page };
  return d.inspect;
}
export async function selectPanel(panel) {
  patch({ panel, sideData: null });
  if (panel === "Comments")
    patch({ sideData: (await query("comments")).comments });
  if(panel==="Layers"){
    const d=S.active;
    d.layers??=await d.pdf.getOptionalContentConfig();
    patch({sideData:{layers:d.layers.getGroups()||{}}});
  }
  if (["Bookmarks", "Attachments"].includes(panel))
    patch({ sideData: await query("information") });
}
function speak(str, rate = 1,lang=S.prefs.lang) {
  const s = new SpeechSynthesisUtterance(str);
  s.rate = rate;
  s.lang = lang;
  const voices=speechSynthesis.getVoices().filter(v=>v.localService);
  if(!voices.length)return toast("No offline speech voice is available.");
  s.voice=voices.find(v=>v.lang.startsWith(lang))||voices[0];
  speechSynthesis.cancel();
  speechSynthesis.speak(s);
}
export async function copyPages(source, dest, pages: number[]) {
  if(!dest||source===dest||!pages.length)return;
  if(!source.canCopy)throw Error("This document restricts copying.");
  const first=dest.pdf.numPages;
  const r=await modify({action:"transfer",path:current(source).src,otherPassword:current(source).pw,pages},"Copy to tab",dest);
  if(r){activate(dest,"Organize");go(first);toast("Copied "+pages.length+" pages to "+dest.name)}
}
export async function execute(id: string, arg?: any) {
  let d = S.active,
    v: any;
  const label = tools[id]?.[0];
  if (!label) throw Error("Unknown command.");
  if (quick.includes(id))
    pref({
      used: [id, ...(S.prefs.used || []).filter((k) => k !== id)].slice(0, 5),
    });
  switch (id) {
    case "positionTool": return positionTool();
    case "rulers": return patch({rulers:!S.rulers});
    case "open":
      return open();
    case "scanDevice": {
      const {devices} = await query("scanners",{},null);
      if (!devices.length) return info(label,"No WIA scanner found. Connect a scanner and check its Windows driver.");
      const names = devices.map((x,i)=> (i+1)+" · "+x.name);
      v = await form(label,[
        ["name","Scanner",names], ["dpi","Resolution (DPI)",["100","150","200","300","600"],"300"],
        ["mode","Output",["Color","Grayscale","Black and white"]],["ocr","Run OCR after scanning","check"]
      ],"Place one page on the scanner glass. The scan will open in a new tab.","Scan");
      if (!v) return;
      const r=await job("Scanning page",()=>run({action:id,device:devices[names.indexOf(v.name)].id,dpi:v.dpi,mode:v.mode},null));
      await open(undefined,{src:r.src,name:"Scan.pdf"});
      if(v.ocr) return securityTool("ocr");
      return;
    }
    case "create": {
      v = await form(
        "Create PDF",
        [
          ["type", "Source", ["Blank page", "From file", "From scanner"]],
          ["size", "Page size", ["A4", "Letter", "A3"]],
          ["landscape", "Landscape", "check"],
        ],
        "",
        "Create",
      );
      if (!v) return;
      if (v.type === "From file") return importDoc();
      if (v.type === "From scanner") return execute("scanDevice");
      let [width, height] =
        v.size === "A4"
          ? [595, 842]
          : v.size === "A3"
            ? [842, 1191]
            : [612, 792];
      if (v.landscape) [width, height] = [height, width];
      const r = await job("Creating PDF", () =>
        run({ action: "create", width, height }, null),
      );
      return open(undefined, {
        src: r.src,
        name: "Untitled " + (S.docs.length + 1) + ".pdf",
      });
    }
    case "import":
    case "from":
      return importDoc();
    case "batch":
      return batchConvert();
    case "history":
      return conversionHistory();
    case "batchOCR":
      return securityTool(id);
    case "window":
      return api("window", d?.path);
    case "reopen":
      return S.closed.length
        ? open(S.closed.pop())
        : toast("No recently closed files");
    case "commands":
      return patch({ command: true });
    case "full":
      return api("full");
    case "folder": {
      const folder = await api("folder");
      if (folder) {
        pref({ folder });
        toast("Default export folder • " + folder);
      }
      return;
    }
    case "settings": {
      const p = S.prefs;
      v = await form(
        "Settings",
        [
          ["mode", "Workspace", ["Simple", "Standard", "Professional"], p.mode],
          ["theme", "Theme", ["Light", "Dark", "High contrast"], p.theme],
          ["language", "Language", Object.values(languages), languages[p.lang]],
          [
            "scale",
            "Interface scale (%)",
            ["100", "110", "125", "150", "175", "200"],
            String(p.scale),
          ],
          ["reduce", "Reduce motion", "check", p.reduce],
          ["readable", "Dyslexia-friendly spacing", "check", p.readable],
          ["voice", "Speak tool names", "check", p.voice],
          ["keepVersions","Protect previous saves on this PC (up to 32 MB per file)","check",p.keepVersions],
          ["clearVersions","Delete all saved versions on this PC","check",false],
        ],
        "",
        "Save",
      );
      if (v) {
        v.lang = Object.keys(languages).find(
          (k) => languages[k] === v.language,
        );
        v.scale = +v.scale;
        if(v.clearVersions && await confirm("Delete previous saves?","This permanently removes archived versions for all documents.","Delete"))await api("clearVersions");
        delete v.clearVersions;
        await pref(v);
        api("scale", v.scale / 100);
      }
      return;
    }
    case "shortcuts": {
      const keys = { ...defaultKeys, ...S.prefs.keys };
      v = await form(
        "Shortcuts",
        Object.keys(keys).map((k) => [k, tools[k][0], "text", keys[k], true]),
        "Use Ctrl plus a letter or number, with optional Shift. Ctrl+Tab switches documents. Escape cancels the active tool.",
        "Save",
      );
      if (v) {
        if (
          new Set(Object.values(v)).size !== Object.keys(v).length ||
          Object.values(v).some(
            (k) => !/^Ctrl\+(Shift\+)?[A-Z0-9+-]$|^F11$/.test(String(k)),
          )
        )
          throw Error("Use unique shortcuts like Ctrl+S or Ctrl+Shift+S.");
        pref({ keys: v });
      }
      return;
    }
    case "favorites": {
      const keys = Object.keys(tools).filter(
        (k) => !["favorites", "close"].includes(k),
      );
      v = await form(
        "Favorite tools",
        keys.map((k) => [k, tools[k][0], "check", S.prefs.pins?.includes(k)]),
        "Pinned tools appear on the Home ribbon.",
        "Save",
      );
      if (v) pref({ pins: keys.filter((k) => v[k]) });
      return;
    }
    case "updates":
      return api("updates");
    case "about":
      return info(
        "Aurex PDF",
        "Version " + await api("version") + " • Windows x64\nLocal processing with PDF.js, MuPDF and Tesseract. AGPL-3.0. See resources/notices for third-party license information.",
      );
    case "guide":
      return info(
        "User guide",
        "Open or drop a PDF. Use the page rail to navigate, or Ctrl+F to find text.\n\nTo edit existing text, choose Edit PDF and click a line. To add text, images, comments or signatures, select the tool and drag a box. Press Escape to return to reading.\n\nTo reorder pages, open Organize and drag thumbnails. Ctrl and Shift select multiple pages. Ctrl+Z undoes changes.\n\nChoose Save as to keep your original. Review exported files before sharing. Ctrl+K finds commands. Switch to Simple mode for larger controls.",
      );
  }
  if (!d) {
    if (id === "merge") {
      const paths = await filePick("pdf", true);
      if (!paths.length) return;
      if (paths.length < 2) throw Error("Select at least two PDFs together.");
      d = await open(paths.shift());
      d.copyOnly = true;
      patch({ grid: true, tab: "Organize" });
      return modify({ action: "merge", paths }, label);
    }
    if (["close", "undo", "redo", "in", "out", "fit", "actual"].includes(id))
      return;
    d = await open();
    if (!d) return;
  }
  if (S.prefs.voice) speak(t(label));
  if (
    !d.canCopy &&
    [
      "docx",
      "xlsx",
      "pptx",
      "png",
      "zip",
      "convert",
      "speak",
      "compare",
      "ocr",
      "exportData",
      "assistant",
    ].includes(id)
  )
    return info(
      "Protected PDF",
      "The document restricts copying. Use Unlock with the owner password.",
    );
  if (id==="objects")return openObjects()
  if (id==="assistant"){
    const text=window.getSelection()?.toString().trim()||"";
    if(!(await query("assistantSupport",{},null)).available)return info(label,"The optional model is missing. See docs/ASSISTANT.md for offline setup.");
    v=await form(label,[
      ["task","Task",["Summarize","Explain","Translate","Ask a question","Extract important information","Study notes","Practice questions","Explain terminology"]],
      ["pages","Pages","text",String(d.page+1)],
      ["language","Translation language",Object.values(languages),languages[S.prefs.lang]],
      ...(text?[["selection","Use selected text instead of pages","check",true]]:[]),
      ["question","Question","area",""]
    ],"Qwen2.5 runs on this computer. Leave Pages empty for the whole PDF. Check every answer against the original. The model can make mistakes.","Generate");
    if(!v)return;
    const r=await job("Reading locally",()=>run({...v,action:"assistant",text:v.selection?text:"",pages:range(v.pages,d)},d));
    const review=await form(label,[["answer","Draft","area",r.result.text]],"Generated offline. Review facts, names, figures and translations before use.","Save text",{wide:true,assistant:true});
    if(review){const dest=await target(base(d.name)+" - "+v.task,"txt");if(dest)await api("save",{dest,text:review.answer})}
    return;
  }
  if (['detectFields','fieldOrder','checkFields','manageFields','calculateFields'].includes(id))return formTool(id)
  if (toolsOnPage.includes(id)) {
    if (id === "signature") {
      const saved=await api("mark",{op:"exists"});
      v = await form(
        label,
        [["style", "Signature type", ["Draw", "Type", "Image",...(saved?["Use saved signature","Forget saved signature"]:[])]],
          ["remember","Save this new signature on this PC for reuse","check",false]],
        "Adds a visual mark. Use Certificate sign for a digital signature.",
        "Next",
      );
      if (!v) return;
      const remember=v.remember;
      if(v.style==="Forget saved signature"){
        if(await confirm(label,"Permanently remove your saved signature from this PC?","Remove"))await api("mark",{op:"remove"});
        return;
      }
      if(v.style==="Use saved signature") v=await api("mark",{op:"load"});
      if (v.style === "Draw")
        v = await form(
          "Draw signature",
          [["data", "Sign in the box", "signature", "", true]],
          "",
          "Place signature",
        );
      if (v?.style === "Type")
        v = await form(
          "Type signature",
          [
            ["text", "Name", "text", "", true],
            ["font", "Font", ["Segoe Script", "Segoe Print", "Georgia"]],
          ],
          "",
          "Place signature",
        );
      if (v?.style === "Image") {
        const [path] = await filePick("image");
        if (!path) return;
        v = { path, removeBackground: true };
      }
      if (!v) return;
      if(remember && (!saved||await confirm(label,"Replace the saved signature?","Replace")))await api("mark",{op:"save",value:v});
    }
    if (id === "insertImage") {
      const [path] = await filePick("image");
      if (!path) return;
      v = { path };
    }
    patch({
      grid: false,
      mode: id,
      placement: v,
      drawer: null,
      compare: null,
      tab:
        annotations.includes(id) || ["measure", "eraser"].includes(id)
          ? "Comment"
          : id === "redact"
            ? "Protect"
            : [
                  "signature",
                  "fill",
                  "check",
                  "date",
                  "initials",
                  "cross",
                ].includes(id)
              ? "Fill & Sign"
              : ["fields", "addField"].includes(id)
                ? "Forms"
                : id === "crop"
                  ? "Organize"
                  : "Edit",
    });
    go(d.page);
    return;
  }
  switch (id) {
    case "save":
      return save();
    case "saveAs":
      return save(true);
    case "copy":
      return save(true, true);
    case "close":
      return close(d);
    case "undo":
    case "redo":
      return undo(id === "undo" ? -1 : 1);
    case "versions": {
      const names = d.history.map((r, i) => i + 1 + " · " + r.label);
      const saved=d.path?await api("versions",d.path):[];
      const files=saved.map((f,i)=>"Saved "+(i+1)+" · "+new Date(f.date).toLocaleString());
      v = await form(
        label,
        [["index", "Version", [...names,...files], names[d.index]]],
        "Previous saves open as separate copies. Keep up to five per document and thirty overall by enabling previous saves in Settings.",
        "Restore",
      );
      if(v&&files.includes(v.index)){
        const src=await api("restore",{path:d.path,id:saved[files.indexOf(v.index)].id});
        return open(undefined,{src,name:base(d.name)+" - restored.pdf"})
      }
      if (v) return undo(names.indexOf(v.index) - d.index);
      return;
    }
    case "print":
      if (!d.canPrint) throw Error("Printing is restricted by this PDF.");
      return printDoc();
    case "compare":
      return compareDoc();
    case "convert":
    case "docx":
    case "xlsx":
    case "pptx":
    case "png":
    case "zip":
      return convertDoc(id === "convert" ? undefined : id);
    case "protect":
    case "unprotect":
    case "verify":
    case "sign":
    case "sanitize":
    case "sensitive":
    case "ocr":
      return securityTool(id);
    case "select":
    case "hand":
      return patch({
        mode: id === "select" ? "" : id,
        grid: false,
        compare: null,
        drawer: null,
      });
    case "find":
      patch({ panel: "Search", grid: false, compare: null });
      requestAnimationFrame(() =>
        document.querySelector<HTMLInputElement>("#search")?.focus(),
      );
      return;
    case "in":
    case "out":
      return zoom(d.zoom * (id === "in" ? 1.2 : 1 / 1.2));
    case "actual":
      return zoom(1);
    case "fit":
    case "high":
    case "wide":
      d.fit = label;
      return go(d.page);
    case "scroll":
    case "single":
    case "two":
    case "book":
      d.view = label;
      patch({ grid: false });
      return go(d.page);
    case "rotateView":
      d.rotation = (d.rotation + 90) % 360;
      return go(d.page);
    case "present":
      d.fit = "Fit page";
      d.view = "Single";
      patch({ present: true, grid: false });
      return api("full", true);
    case "auto":
      if (S.auto) {
        clearInterval(S.auto);
        return patch({ auto: null });
      }
      v = await form(
        label,
        [["speed", "Pixels per second", "number", 50, true]],
        "Run this command again to stop.",
        "Start",
      );
      if (v)
        patch({
          auto: setInterval(
            () => {
              d.navigationPage = undefined;
              document.querySelector(".viewport")?.scrollBy(0, v.speed / 25);
            },
            40,
          ),
        });
      return;
    case "speak": {
      if (speechSynthesis.speaking) return speechSynthesis.cancel();
      v = await form(
        label,
        [["rate", "Speed (0.5–2)", "number", 1]],
        "Reads the current page. Choose again to stop.",
        "Read",
      );
      if (v) {
        const c = await (await d.pdf.getPage(d.page + 1)).getTextContent();
        const text=c.items.map((i) => i.str).join(" ");
        speak(text,v.rate,language(text)||S.prefs.lang);
      }
      return;
    }
    case "bookmark":
      v = await form(label, [text]);
      if (v) {
        await modify({ action: id, ...v }, label);
        await selectPanel("Bookmarks");
      }
      return;
    case "comments":
      return selectPanel("Comments");
    case "summary":
    case "exportData": {
      const dest = await target(
        base(d.name) + (id === "summary" ? " comments" : " fields"),
        id === "summary" ? "txt" : "json",
      );
      if (dest) {
        const data = await query(id === "summary" ? "comments" : "fieldData");
        await api("save", {
          dest,
          text:
            id === "summary"
              ? data.comments
                  .map(
                    (a) =>
                      "Page " +
                      (a.page + 1) +
                      " · " +
                      a.type +
                      " · " +
                      a.title +
                      "\n" +
                      a.content,
                  )
                  .join("\n\n")
              : JSON.stringify(data.values, null, 2),
        });
        toast("Exported " + nameOf(dest));
      }
      return;
    }
    case "importData": {
      const [file] = await filePick("json");
      if (file)
        return modify(
          {
            action: "importFields",
            text: new TextDecoder().decode(await api("read", file)),
          },
          label,
        );
      return;
    }
    case "flatten":
      if (await confirm(label, "Convert all fields into fixed page content?"))
        return modify({ action: id }, label);
      return;
    case "properties": {
      const m = (await query("information")).metadata;
      v = await form(
        "Properties",
        ["title", "author", "subject", "keywords", "creator"].map((k) => [
          k,
          k[0].toUpperCase() + k.slice(1),
          "text",
          m[k],
        ]),
        d.name +
          " • " +
          pretty(d.size) +
          " • " +
          m.format +
          "\n" +
          (d.path || "Unsaved document"),
      );
      if (v) return modify({ action: "metadata", metadata: v }, label);
      return;
    }
    case "organize":
      patch({
        grid: !S.grid,
        tab: "Organize",
        mode: "",
        compare: null,
        selected: [],
      });
      go(d.page);
      return;
    case "blank":
      return modify({ action: id, at: d.page + 1 }, label);
    case "transfer": {
      const dests=S.docs.filter(x=>x!==d);
      if(!dests.length)return info(label,"Open a second PDF first.");
      const names=dests.map((x,i)=>(i+1)+" · "+x.name);
      v=await form(label,[["name","Destination",names],["pages","Pages","text",(S.selected.length?S.selected:[d.page]).map(i=>i+1).join(", ")]],"Copies are appended to the destination. The source stays open.","Copy");
      if(v)return copyPages(d,dests[names.indexOf(v.name)],range(v.pages,d));
      return;
    }
    case "resizePages": {
      v=await form(label,[["pages","Pages","text",S.selected.map(i=>i+1).join(", ")],["width","Width (mm)","number",210,true],["height","Height (mm)","number",297,true],["fit","Fit",["Keep proportions","Stretch"]]],"Leave pages blank for all. Enter the sheet size before rotation.","Resize");
      if(v)return modify({action:id,pages:range(v.pages,d),width:v.width*72/25.4,height:v.height*72/25.4,stretch:v.fit==="Stretch"},label);
      return;
    }
    case "insert":
    case "merge":
    case "photos":
    case "replacePages": {
      const paths = await filePick(id === "photos" ? "image" : "pdf", true);
      if (!paths.length) return;
      if (
        id === "replacePages" &&
        !(await confirm(
          label,
          "Replace selected pages with the chosen documents?",
        ))
      )
        return;
      return modify(
        {
          action: id === "replacePages" ? id : "merge",
          paths,
          at:
            id === "merge"
              ? d.pdf.numPages
              : id === "replacePages"
                ? undefined
                : d.page + 1,
          pages: S.selected.length ? S.selected : [d.page],
        },
        label,
      );
    }
    case "blanks": {
      const { pages } = await query("blanks");
      if (!pages.length) return info(label, "No blank pages detected.");
      patch({ grid: true, selected: pages });
      if (
        await confirm(
          label,
          "Remove pages " + pages.map((i) => i + 1).join(", ") + "?",
          "Remove",
        )
      )
        return modify({ action: "delete", pages }, label);
      return;
    }
    case "split": {
      v = await form(
        label,
        [
          ["kind", "Split by", ["Page ranges", "Every N pages", "Bookmarks"]],
          [
            "ranges",
            "Ranges separated by semicolons",
            "text",
            "1; 2-" + d.pdf.numPages,
          ],
          ["n", "Pages per file", "number", 1],
        ],
        "Choose a folder in the next step.",
        "Next",
      );
      if (!v) return;
      let groups: number[][] = [];
      if (v.kind === "Page ranges")
        groups = v.ranges.split(";").map((x) => range(x));
      else if (v.kind === "Bookmarks") {
        const starts = [
          ...new Set<number>([
            0,
            ...(await query("information")).toc
              .filter((a) => a[0] === 1 && a[2] > 0)
              .map((a) => a[2] - 1),
          ]),
        ].sort((a, b) => a - b);
        groups = starts.map((i, n) => all().slice(i, starts[n + 1]));
      } else {
        if (!Number.isInteger(v.n) || v.n < 1)
          throw Error("Choose a positive whole number.");
        const list = all();
        for (let i = 0; i < list.length; i += v.n)
          groups.push(list.slice(i, i + v.n));
      }
      if (!(await api("folder"))) return;
      await job(label, async () => {
        for (const [i, pages] of groups.entries()) {
          if (S.cancelled) throw Error("Cancelled");
          patch({
            progress: {
              current: i + 1,
              total: groups.length,
              message: "Splitting",
            },
          });
          await run(
            { action: "extract", pages },
            d,
            await target(base(d.name) + " - " + (i + 1), "pdf", true),
          );
        }
      });
      return toast("Saved " + groups.length + " PDFs");
    }
    case "compress": {
      v = await form(
        label,
        [
          [
            "preset",
            "Preset",
            ["Balanced", "Maximum quality", "Maximum compression"],
          ],
          ["dpi", "Image DPI override", "number", ""],
          ["quality", "JPEG quality override (1–100)", "number", ""],
          ["targetKB","Target size in KB (overrides preset and quality)","number",""],
          ["web","Optimize for fast web viewing","check"],
          ["metadata", "Remove metadata", "check"],
        ],
        "Original size • " + pretty(d.size) + ". Save the result as a new PDF.",
        "Compress",
      );
      if (!v) return;
      if (v.dpi === "") delete v.dpi;
      if (v.quality === "") delete v.quality;
      const before = await beforeCompression(d);
      const result = await modify(
        {
          ...v,
          action: id,
          preset:
            v.preset === "Balanced"
              ? "balanced"
              : v.preset === "Maximum quality"
                ? "quality"
                : "small",
        },
        label,
      );
      if (result) {
        if(result.result.metTarget===false)await info(label,"The smallest trial was "+pretty(d.size)+". The target could not be reached.");
        await reviewCompression(d, before);
      }
      return;
    }
    case "findReplace": {
      v = await form(
        "Find and replace",
        [
          ["find", "Find", "text", S.search, true],
          ["text", "Replace with"],
          ["font", "Substitute font", fonts],
          pagesField(),
          ["caseSensitive", "Match case", "check"],
        ],
          "Replaces matches within a line, including across font runs. Text may shrink to fit.",
        "Replace all",
      );
      if (v) {
        const result = await modify(
          { action: id, ...v, pages: range(v.pages) },
          label,
        );
        if (result) toast("Replaced " + result.result.count + " matches");
      }
      return;
    }
    case "watermark":
    case "background":
    case "header":
    case "footer":
    case "numbers":
    case "bates": {
      v = await form(label, [
        pagesField(),
        ...(id === "background"
          ? []
          : [
              [
                "text",
                ["numbers", "bates"].includes(id) ? "Prefix" : "Text",
                "text",
                "",
                !["numbers", "bates"].includes(id),
              ],
              ["size", "Size", "number", id === "watermark" ? 48 : 11],
              ["align", "Alignment", ["center", "left", "right"]],
            ]),
        color,
      ]);
      if (v) return modify({ action: id, ...v, pages: range(v.pages) }, label);
      return;
    }
    case "extract":
    case "delete":
    case "duplicate":
    case "rotate":
    case "reverse":
    case "orientation": {
      const list =
        arg === "all" || (id === "reverse" && !S.selected.length)
          ? ""
          : arg ||
            (S.selected.length ? S.selected : [d.page])
              .map((i) => i + 1)
              .join(", ");
      v = await form(
        label,
        [
          pagesField(list),
          ...(id === "rotate"
            ? [["angle", "Clockwise degrees", ["90", "180", "270"]]]
            : id === "orientation"
              ? [["orientation", "Orientation", ["landscape", "portrait"]]]
              : []),
        ],
        id === "extract"
          ? "Keep only these pages in the working copy. The original file is preserved."
          : id === "delete"
            ? "Remove the listed pages from this document?"
            : "",
        label,
      );
      if (v) return modify({ action: id, ...v, pages: range(v.pages) }, label);
      return;
    }
  }
}
export async function place(
  page: number,
  rect: number[],
  points: number[][],
  id = S.mode,
) {
  if(id==="printArea") {patch({mode:""}); return printDoc({page,rect})}
  if(['fill','fields','addField'].includes(id))return placeField(id,page,rect,points[0])
  const label = tools[id][0],
    q: any = { action: id, page, rect },
    [x, y] = points[0];
  const data = S.placement;
  let v: any,
    fields: any[] = [],
    msg = "";
  if (id === "measure") {
    const [u, v] = points[0],
      [a, b] = points.at(-1),
      length = Math.hypot(u - a, v - b);
    return info(
      "Measure",
      ((length * 25.4) / 72).toFixed(2) +
        " mm   ·   " +
        (length / 72).toFixed(2) +
        " in   ·   " +
        length.toFixed(2) +
        " pt",
    );
  }
  if (id === "eraser") {
    const object = (await inspect(page)).comments.find(
      (o) =>
        o.rect[0] <= x && o.rect[1] <= y && o.rect[2] >= x && o.rect[3] >= y,
    );
    if (!object) return toast("Click inside a comment or drawing.");
    if (
      await confirm(
        "Delete comment?",
        object.type + " " + object.text,
        "Delete",
      )
    )
      return modify(
        { action: "deleteComment", page, xref: object.xref },
        label,
      );
    return;
  }
  if (["edit", "fill", "image", "fields"].includes(id)) {
    const selection = await inspect(page);
    const list =
      id === "image"
        ? selection.images
        : id === "edit"
          ? selection.spans
          : selection.fields;
    const obj = list.find(
      (o) =>
        o.rect[0] - 1 <= x &&
        o.rect[1] - 1 <= y &&
        o.rect[2] + 1 >= x &&
        o.rect[3] + 1 >= y,
    );
    if (!obj)
      return toast(
        "Click directly on an existing " +
          (id === "edit" ? "text line" : id === "image" ? "image" : "field") +
          ".",
      );
    if (id === "image") {
      v = await form(
        label,
        [
          [
            "what",
            "Action",
            [
              "Move or resize",
              "Duplicate",
              "Crop or rotate",
              "Extract PNG",
              "Replace",
              "Delete",
            ],
          ],
        ],
        "This affects every use of this image resource.",
        "Continue",
      );
      if (!v) return;
      q.xref = obj.xref;
      if (v.what === "Extract PNG") {
        const dest = await target(base(S.active.name) + " - image", "png");
        if (dest) {
          await job("Extracting image", () =>
            run({ ...q, action: "exportImage" }, S.active, dest),
          );
          toast("Saved " + nameOf(dest));
        }
        return;
      }
      if (["Move or resize", "Duplicate", "Crop or rotate"].includes(v.what)) {
        const [x0, y0, x1, y1] = obj.rect;
        const duplicate = v.what === "Duplicate";
        const values = await form(
          v.what,
          [
            ...["Left", "Top", "Width", "Height"].map((k, i) => [
              k,
              k + " (pt)",
              "number",
              +[
                x0 + (duplicate ? 15 : 0),
                y0 + (duplicate ? 15 : 0),
                x1 - x0,
                y1 - y0,
              ][i].toFixed(2),
              true,
            ]),
            ...imageFields,
            [
              "crop",
              "Crop in pixels (left, top, right, bottom)",
              "text",
              "0, 0, " + obj.width + ", " + obj.height,
              true,
            ],
          ],
          "The edited image is reinserted at the front or back of the page.",
        );
        if (!values) return;
        const { Left, Top, Width, Height, crop } = values;
        return modify(
          {
            ...q,
            ...values,
            action: "transformImage",
            duplicate,
            imageCrop: crop.split(",").map(Number),
            rect: [Left, Top, Left + Width, Top + Height],
          },
          label,
        );
      }
      if (v.what === "Delete")
        return modify({ ...q, action: "deleteImage" }, label);
      const [path] = await filePick("image");
      if (!path) return;
      q.path = path;
      q.action = "replaceImage";
      fields = imageFields;
    } else if (id === "edit") {
      q.action = "replaceText";
      q.rect = obj.rect;
      msg =
        "Original font • " +
        obj.font +
        ". Choose a local substitute. Text shrinks to fit. Clear the text to delete it.";
      v = obj;
    } else {
      q.xref = obj.xref;
      if (
        id === "fields" &&
        (await confirm("Delete field?", obj.name, "Delete"))
      )
        return modify({ ...q, action: "deleteField" }, label);
      if (id === "fields") return;
      if (obj.readOnly) throw Error("This field is read-only.");
      if (obj.type === "signature") return securityTool("sign");
      const check = ["checkbox", "radio"].includes(obj.type);
      fields = [
        [
          "value",
          obj.name,
          check
            ? "check"
            : obj.options.length
              ? obj.options
              : obj.type === "multiline"
                ? "area"
                : "text",
          check ? !!obj.value && obj.value !== "Off" : obj.value,
          obj.required && !check,
        ],
      ];
    }
  }
  if (id === "edit" || id === "addText") {
    const [a, b, c, e] = q.rect;
    fields = [
      ["text", "Text", "area", v?.text || "", id !== "edit"],
      [
        "font",
        "Font",
        fonts,
        fonts.find((f) => v?.font?.includes(f)) || "Arial",
      ],
      ["size", "Font size", "number", v?.size || 14],
      ["color", "Color", "color", v?.color || "#16233a"],
      ["align", "Alignment", ["left", "center", "right", "justify"]],
      ["lineHeight", "Line spacing", "number", 1.12],
      ...[
        "bold",
        "italic",
        "underline",
        "strike",
        "superscript",
        "subscript",
      ].map((k) => [k, k[0].toUpperCase() + k.slice(1), "check", v?.[k]]),
      ["bg", "Fill background", "check"],
      ["background", "Background", "color", "#ffffff"],
      ...["Left", "Top", "Width", "Height"].map((k, i) => [
        k,
        k + " (pt)",
        "number",
        +[a, b, c - a, e - b][i].toFixed(2),
      ]),
    ];
  } else if (id === "redact") {
    if (
      !(await confirm(
        label,
        "Remove content inside the area permanently from the saved copy? Repeated content elsewhere and metadata may remain. Review the result before sharing.",
        "Redact",
      ))
    )
      return;
  } else if (id === "signature") {
    return modify(
      {
        ...q,
        ...data,
        action: data.text ? "addText" : "insertImage",
        size: 32,
      },
      label,
    );
  } else if (id === "insertImage") {
    q.path = data.path;
    fields = imageFields;
  } else if (["initials", "date", "check", "cross"].includes(id)) {
    q.action = "addText";
    q.text =
      id === "check"
        ? "✓"
        : id === "cross"
          ? "×"
          : id === "date"
            ? new Date().toLocaleDateString()
            : "";
    q.size = id === "date" ? 14 : 22;
    if (id === "initials") fields = [text];
  } else if (id === "addField") {
    fields = [
      ["name", "Field name", "text", "", true],
      [
        "type",
        "Field type",
        [
          "text",
          "multiline",
          "checkbox",
          "dropdown",
          "list",
          "date",
          "signature",
        ],
      ],
      ["options", "Choices separated by commas"],
      ["required", "Required", "check"],
    ];
  } else if (id === "qr" || id === "link") fields = [text];
  else if (annotations.includes(id)) {
    if (id === "callout")
      q.callout = [
        [Math.max(1, rect[0] - 36), rect[3] + 16],
        [rect[0], rect[3]],
      ];
    if (["ink", "polygon"].includes(id)) q.points = points;
    if (["line", "arrow"].includes(id))
      q.rect = [...points[0], ...points.at(-1)];
    fields = [
      id === "stamp"
        ? [
            "text",
            "Stamp",
            ["Approved", "Draft", "Confidential", "Final", "Expired"],
          ]
        : [
            "text",
            "Comment",
            "area",
            "",
            ["note", "freeText", "callout"].includes(id),
          ],
      author,
      ["color", "Color", "color", id === "highlight" ? "#ffde39" : "#165ad6"],
      opacity,
    ];
    if (["rectangle", "circle", "line", "arrow", "ink", "polygon"].includes(id))
      fields.push(["width", "Thickness", "number", 1.5]);
  }
  if (fields.length) {
    v = await form(label, fields, msg);
    if (!v) return;
    if (id === "addField") v.options = v.options.split(",");
    if (id === "addText" || id === "edit") {
      if (!v.bg) delete v.background;
      v.target = [v.Left, v.Top, v.Left + v.Width, v.Top + v.Height];
      if (id === "addText") q.rect = v.target;
    }
    Object.assign(q, v);
  }
  return modify(q, label);
}
