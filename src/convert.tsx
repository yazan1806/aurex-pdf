import React, { useState } from "react";
import { FileCheck2, FolderOpen } from "lucide-react";
import {
  S,
  t,
  api,
  base,
  nameOf,
  pretty,
  open,
  current,
  form,
  info,
  pref,
  filePick,
  target,
  range,
  job,
  patch,
  reason,
  attempt,
} from "./state";

const formats: Record<string, string> = {
  docx: "Word (.docx)",
  xlsx: "Excel (.xlsx)",
  pptx: "PowerPoint (.pptx)",
  pdfa: "PDF/A-2b (.pdf)",
  doc: "Word 97–2003 (.doc)",
  xls: "Excel 97–2003 (.xls)",
  ppt: "PowerPoint 97–2003 (.ppt)",
  odt: "OpenDocument Text (.odt)",
  ods: "OpenDocument Spreadsheet (.ods)",
  csv: "CSV",
  png: "PNG",
  jpg: "JPEG",
  tiff: "TIFF",
  bmp: "BMP",
  webp: "WebP",
  svg: "SVG",
  html: "HTML",
  txt: "Plain text (.txt)",
  rtf: "Rich Text (.rtf)",
  md: "Markdown (.md)",
  epub: "EPUB",
  zip: "Extract images (.zip)",
};
const legacy = ["doc", "xls", "ppt"];
const raster = ["png", "jpg", "tiff", "bmp", "webp", "pdfa"];
const zipPages = ["png", "jpg", "bmp", "webp", "svg"];
const tables = ["xlsx", "xls", "ods", "csv"];
const modes: Record<string, string> = {
  editable: "Editable content",
  layout: "Preserve layout",
  text: "Text only",
};
type Options = {
  format: string;
  mode: string;
  dpi: number;
  quality: number;
  pages: string;
  ocrLang?: string;
  validate?: boolean;
  archiveMode?: string;
};
type Support = { office: boolean; validator: boolean };
const support = async (): Promise<Support> =>
  (
    await job("Checking available formats", () =>
      api("run", { q: { action: "formatSupport" } }),
    )
  ).result;
const languages = {
  auto: "Automatic",
  eng: "English",
  fra: "Français",
  ara: "العربية",
  nld: "Nederlands",
  deu: "Deutsch",
  spa: "Español",
  ita: "Italiano",
};
type Entry = { path: string; source: string; date: number; size: number };
type Input = { src: string; name: string; pw?: string; doc?: any };
const extension = (f: string, n: number) =>
  f === "pdfa" ? "pdf" : zipPages.includes(f) && n > 1 ? "zip" : f;
const isPdf = (p: string) => /\.pdf$/i.test(p);

function Settings({
  value,
  batch,
  count,
  engines,
}: {
  value: Options;
  batch: boolean;
  count: number;
  engines: Support;
}) {
  const [fmt, choose] = useState(value.format);
  const [preserve, setPreserve] = useState(false);
  const modeList = ["docx", "doc"].includes(fmt)
    ? ["editable", "layout", "text"]
    : ["pptx", "ppt", "html", "epub", "odt"].includes(fmt)
      ? ["editable", "text"]
      : [];
  const message =
    fmt === "pdfa"
      ? preserve
        ? "Keeps page text, images and vectors. Check fonts and OCR. Links, forms and signatures become inactive."
        : "Creates an image-only archive. Text search, links, forms and digital signatures will be lost."
      : tables.includes(fmt)
        ? "Extracts detected tables. Check rows and columns after conversion."
        : zipPages.includes(fmt)
          ? "Multiple pages are saved together in a ZIP file."
          : fmt === "tiff"
            ? "Each page becomes a separate frame in one TIFF file."
            : fmt === "zip"
              ? "Saves embedded raster images in a ZIP file. Vector drawings are excluded."
              : modeList.length
                ? "Text and pictures may shift. Check the result before sharing."
                : "Exports text without original styling.";
  return (
    <>
      <div className="fields">
        <label>
          {t("Output format")}
          <select
            value={fmt}
            onChange={(e) => {
              value.format = e.target.value;
              value.mode = "editable";
              value.ocrLang = "";
              value.archiveMode = "image";
              setPreserve(false);
              choose(value.format);
            }}
          >
            {Object.entries(formats)
              .filter(([k]) => engines.office || !legacy.includes(k))
              .map(([k, label]) => (
                <option key={k} value={k}>
                  {t(label)}
                </option>
              ))}
          </select>
        </label>
        {!batch && (
          <label>
            {t("Pages")} (1–{count})
            <input
              placeholder={t("All pages")}
              dir="ltr"
              onChange={(e) => (value.pages = e.target.value)}
              title="1, 3-5"
            />
          </label>
        )}
        {!!modeList.length && (
          <label>
            {t("Conversion mode")}
            <select key={fmt} onChange={(e) => (value.mode = e.target.value)}>
              {modeList.map((k) => (
                <option key={k} value={k}>
                  {t(modes[k])}
                </option>
              ))}
            </select>
          </label>
        )}
        {fmt === "pdfa" && engines.validator && (
          <label>
            {t("Archive content")}
            <select
              value={preserve ? "preserve" : "image"}
              onChange={(e) => {
                value.archiveMode = e.target.value;
                value.ocrLang = "";
                setPreserve(value.archiveMode === "preserve");
              }}
            >
              <option value="image">{t("Image only")}</option>
              <option value="preserve">
                {t("Preserve text and graphics")}
              </option>
            </select>
          </label>
        )}
        {raster.includes(fmt) && !preserve && (
          <label>
            {t("Resolution (DPI)")}
            <input
              type="number"
              min={fmt === "pdfa" ? 72 : 1}
              max={fmt === "pdfa" ? 600 : undefined}
              required
              defaultValue={value.dpi}
              onChange={(e) => (value.dpi = e.target.valueAsNumber)}
            />
          </label>
        )}
        {["webp", "jpg"].includes(fmt) && (
          <label>
            {t("Quality")} (1–100)
            <input
              type="number"
              min={1}
              max={100}
              required
              defaultValue={value.quality}
              onChange={(e) => (value.quality = e.target.valueAsNumber)}
            />
          </label>
        )}
        {(preserve || !raster.includes(fmt)) &&
          !["svg", "zip"].includes(fmt) && (
            <label>
              {t("OCR for scanned pages")}
              <select
                key={fmt}
                onChange={(e) => (value.ocrLang = e.target.value)}
              >
                <option value="">{t("Off")}</option>
                {Object.entries(languages).map(([k, name]) => (
                  <option key={k} value={k}>
                    {t(name)}
                  </option>
                ))}
              </select>
            </label>
          )}
      </div>
      <p aria-live="polite" style={{ marginTop: 16 }}>
        {t(message)}
        {fmt === "pdfa" && (
          <>
            <br />
            {t(
              engines.validator
                ? "veraPDF will check the archive before saving."
                : "No local veraPDF validator detected. The archive will be unverified.",
            )}
          </>
        )}
        {legacy.includes(fmt) && (
          <>
            {" "}
            <br />
            {t("Converted locally with LibreOffice.")}
          </>
        )}
      </p>
    </>
  );
}

async function options(format = "docx", doc?: any, num?: number) {
  const engines = await support();
  const value = {
    format:
      formats[format] && (engines.office || !legacy.includes(format))
        ? format
        : "docx",
    validate: engines.validator,
    mode: "editable",
    pages: "",
    dpi: 150,
    quality: 90,
  };
  const ok = await form(
    doc ? "Convert PDF" : "Batch convert",
    [],
    doc ? doc.name : num + " " + t("PDF files"),
    doc ? "Continue" : "Choose folder",
    {
      extra: (
        <Settings
          value={value}
          batch={!doc}
          count={doc?.pdf.numPages}
          engines={engines}
        />
      ),
    },
  );
  if (ok) return value;
}

async function perform(input: Input, dest: string, q: any) {
  const { result, size } = await api("run", {
    src: input.src,
    dest,
    q: { action: "convert", password: input.pw, ...q },
  });
  const entry: Entry = {
    path: dest,
    source: input.name,
    date: Date.now(),
    size,
  };
  await pref({
    conversions: [
      entry,
      ...(S.prefs.conversions || []).filter((r: Entry) => r.path !== dest),
    ].slice(0, 100),
  });
  return { entry, warnings: result.warnings as string[] };
}

function Entries({ entries }: { entries: Entry[] }) {
  return (
    <div style={{ maxHeight: "40vh", overflowY: "auto" }}>
      {entries.map((r) => (
        <button
          type="button"
          key={r.path}
          style={{
            width: "100%",
            display: "flex",
            gap: 12,
            justifyContent: "flex-start",
            padding: "12px 8px",
            height: "auto",
            textAlign: "start",
            whiteSpace: "normal",
          }}
          title={t("Show in folder") + " · " + r.path}
          onClick={() => attempt(() => api("reveal", r.path))}
        >
          <FileCheck2 aria-hidden style={{ flexShrink: 0 }} />
          <span style={{ flex: 1, overflowWrap: "anywhere" }}>
            <strong>{nameOf(r.path)}</strong>
            <br />
            <small>
              {r.source} · {pretty(r.size)} ·{" "}
              {new Date(r.date).toLocaleString()}
            </small>
          </span>
          <FolderOpen
            aria-label={t("Show in folder")}
            style={{ flexShrink: 0 }}
          />
        </button>
      ))}
    </div>
  );
}

async function completed({
  entry,
  warnings,
}: {
  entry: Entry;
  warnings: string[];
}) {
  const dest = entry.path;
  const yes = await form(
    "Conversion complete",
    [],
    warnings.slice(0, 3).join(" "),
    "Open file",
    { extra: <Entries entries={[entry]} /> },
  );
  if (!yes) return;
  if (isPdf(dest)) return open(dest);
  const error = await api("openResult", dest);
  if (error) await info("Unable to open file", error);
}

export async function convertDoc(format?: string) {
  const doc = S.active || (await open());
  if (!doc) return;
  const value = await options(format, doc);
  if (!value) return;
  const pages = range(value.pages, doc);
  const dest = await target(
    base(doc.name) + (value.format === "pdfa" ? " - PDF-A" : ""),
    extension(value.format, pages.length),
  );
  if (!dest) return;
  if (S.docs.some((d: any) => d.path?.toLowerCase() === dest.toLowerCase()))
    throw Error("Choose a different name from any open document.");
  const { src, pw } = current(doc);
  await completed(
    await job("Converting", () =>
      perform({ src, pw, name: doc.name }, dest, { ...value, pages }),
    ),
  );
}

export async function importDoc(paths?: string[]) {
  const files: string[] = paths || (await filePick("all", true));
  if (!files.length) return;
  for (const file of files.filter(isPdf)) await open(file);
  const inputs = files
    .filter((p) => !isPdf(p))
    .map((src) => ({ src, name: nameOf(src)! }));
  if (!inputs.length) return;
  const msg =
    "Office files and web pages are reflowed locally. Complex layouts, graphics and fonts may change.";
  const binary = inputs.some(({ src }) => /\.(doc|xls|ppt)$/i.test(src));
  const modern = inputs.some(({ src }) =>
    /\.(docx|xlsx|pptx|od[tsp])$/i.test(src),
  );
  const hasOffice = (binary || modern) && (await support()).office;
  if (binary && !hasOffice)
    return info(
      "Create PDF",
      "Install LibreOffice to open DOC, XLS or PPT files.",
    );
  const choice = await form(
    "Create PDF",
    modern && hasOffice
      ? [
          [
            "useOffice",
            "Use LibreOffice to render modern Office files",
            "check",
            true,
          ],
        ]
      : [],
    binary
      ? msg +
          " " +
          t("DOC, XLS and PPT use LibreOffice. Only open files you trust.")
      : msg,
    inputs.length > 1 ? "Choose folder" : "Continue",
  );
  if (!choice) return;
  const settings = { format: "pdf", useOffice: !!choice.useOffice };
  if (inputs.length > 1) return batch(inputs, settings);
  const dest = await target(base(inputs[0].name));
  if (!dest) return;
  if (S.docs.some((d: any) => d.path?.toLowerCase() === dest.toLowerCase()))
    throw Error("Choose a different name from any open document.");
  await completed(
    await job("Creating PDF", () => perform(inputs[0], dest, settings)),
  );
}

export async function batchConvert() {
  const paths: string[] = await filePick("pdf", true);
  if (!paths.length) return;
  const value = await options("docx", null, paths.length);
  if (!value) return;
  const inputs = paths.map((src) => ({ src, name: nameOf(src)! }));
  return batch(inputs, { ...value, pages: undefined });
}

async function batch(inputs: Input[], q: any) {
  if (!(await api("folder"))) return;
  const entries: Entry[] = [],
    errors: string[] = [];
  await job("Converting", async () => {
    for (const [i, input] of inputs.entries()) {
      if (S.cancelled) break;
      patch({
        busy:
          t("Converting") +
          " " +
          (i + 1) +
          " / " +
          inputs.length +
          " · " +
          input.name,
        progress: null,
      });
      try {
        let n = 1;
        if (zipPages.includes(q.format)) {
          const { result } = await api("run", {
            src: input.src,
            q: { action: "information" },
          });
          n = result.count;
          if (!n) throw Error("Page count unavailable.");
        }
        if (S.cancelled) break;
        const dest = await target(
          base(input.name) + (q.format === "pdfa" ? " - PDF-A" : ""),
          extension(q.format, n),
          true,
        );
        if (!dest || S.cancelled) break;
        const { entry, warnings } = await perform(input, dest, q);
        entries.push(entry);
        if (warnings.length) errors.push(input.name + " · " + warnings[0]);
      } catch (e) {
        if (S.cancelled || reason(e).includes("Cancelled")) break;
        errors.push(input.name + " · " + reason(e));
      }
    }
  });
  await form(
    S.cancelled ? "Cancelled" : "Batch results",
    [],
    entries.length + " / " + inputs.length + " " + t("files saved"),
    "Close",
    {
      info: true,
      extra: (
        <>
          <Entries entries={entries} />
          {errors.map((error, i) => (
            <p key={i}>{error}</p>
          ))}
        </>
      ),
    },
  );
}

export async function conversionHistory() {
  const entries: Entry[] = S.prefs.conversions || [];
  if (!entries.length)
    return info("Conversion history", "Your converted files will appear here.");
  const result = await form(
    "Conversion history",
    [["clear", "Clear history when closing", "check", false]],
    "Choose a file to show it in its folder.",
    "Done",
    { extra: <Entries entries={entries} /> },
  );
  if (result?.clear) await pref({ conversions: [] });
}
