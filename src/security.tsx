import { useEffect, useRef, useState } from "react";
import {
  api,
  base,
  current,
  filePick,
  form,
  go,
  info,
  job,
  modify,
  nameOf,
  query,
  range,
  reason,
  S,
  t,
  target,
  toast,
} from "./state";

type OcrPage = { page: number; text: string; confidence: number | null; layer: string | null };
type Match = { page: number; kind: string; text: string; rect: number[] };
type Signature = {
  signer: string;
  field: string;
  intact: boolean;
  valid: boolean;
  trusted: boolean;
  unchanged: boolean;
  summary: string;
};

function PageReview({ pdf, pages }: { pdf: any; pages: OcrPage[] }) {
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [error, setError] = useState("");
  const preview = useRef<HTMLCanvasElement>(null);
  const [text, setText] = useState(pages[0].text);
  const row = pages[index];
  useEffect(() => {
    let stopped = false,
      task: any;
    const render = async () => {
      const page = await pdf.getPage(row.page + 1);
      if (stopped || !preview.current) return;
      const canvas = preview.current;
      const initial = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: Math.min(1600 / initial.width, 2000 / initial.height),
      });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      task = page.render({ canvas, viewport });
      await task.promise;
    };
    setError("");
    render().catch((e) => {
      if (!stopped) setError(reason(e));
    });
    return () => {
      stopped = true;
      task?.cancel();
    };
  }, [pdf, row.page]);

  return (
    <section>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 12,
          marginBottom: 10,
        }}
      >
        <select
          aria-label={t("Page")}
          value={index}
          onChange={(e) => {
            const i = +e.target.value;
            setIndex(i);
            setText(pages[i].text);
          }}
        >
          {pages.map((item, i) => (
            <option key={item.page} value={i}>
              {t("Page")} {item.page + 1}
            </option>
          ))}
        </select>
        <select
          aria-label={t("Zoom")}
          value={zoom}
          onChange={(e) => setZoom(+e.target.value)}
        >
          {[100, 150, 200, 300, 400].map((v) => (
            <option key={v} value={v}>
              {v}%
            </option>
          ))}
        </select>
        <span aria-live="polite">
          {row.confidence == null
            ? t("No text found")
            : t("Confidence") + " " + row.confidence + "%"}
        </span>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(min(235px, 100%),1fr))",
          gap: 12,
        }}
      >
        <div
          style={{
            overflow: "auto",
            height: "42vh",
            background: "#d9e0ea",
            borderRadius: 6,
          }}
          tabIndex={0}
        >
          {error || (
            <canvas
              key={row.page}
              ref={preview}
              aria-label={t("Page") + " " + (row.page + 1)}
              style={{
                display: "block",
                width: zoom + "%",
                maxWidth: "none",
                height: "auto",
              }}
            />
          )}
        </div>
        <textarea
          aria-label={t("Recognized text")}
          value={text}
          disabled={!row.layer}
          dir="auto"
          style={{
            resize: "none",
            height: "42vh",
            padding: 12,
            lineHeight: 1.55,
          }}
          onChange={(e) => {
            row.text = e.target.value;
            setText(e.target.value);
          }}
        />
      </div>
    </section>
  );
}

async function recognitionOptions(batch: boolean) {
  const labels: Record<string, string> = {
    English: "eng",
    Français: "fra",
    العربية: "ara",
    Nederlands: "nld",
    Deutsch: "deu",
    Español: "spa",
    Italiano: "ita",
    [t("Detect script")]: "auto",
    "English + Français": "eng+fra",
    "English + العربية": "eng+ara",
    "Français + العربية": "fra+ara",
  };
  const fields: any[] = [
    [
      "language",
      t("Language"),
      Object.keys(labels),
      Object.keys(labels)[
        ["en", "fr", "ar", "nl", "de", "es", "it"].indexOf(S.prefs.lang)
      ] || "English",
    ],
    ["codes", t("Other language codes, e.g. eng+fra+ita"), "text"],
    ["dpi", t("Resolution (dpi)"), ["150", "200", "250", "300", "400"], "250"],
    ["skipText", t("Skip pages that already contain text"), "check", true],
    ["autoRotate", t("Correct sideways pages"), "check", true],
    ["deskew", t("Straighten text for recognition"), "check", true],
    ["enhance", t("Increase contrast and reduce noise"), "check", false],
  ];
  if (!batch) fields.unshift(["pages", t("Pages"), "text", ""]);
  const options = await form(
    batch ? t("Batch OCR") : t("Recognize text"),
    fields,
    batch
      ? t(
          "Choose a folder for separate searchable copies. Check signed documents first.",
        )
      : t(
          "Leave the page range empty for all pages. The original scan stays visible.",
        ),
    batch ? t("Choose folder") : t("Recognize text"),
  );
  if (!options) return;
  const { codes, language, pages, ...settings } = options;
  return {
    action: "ocr",
    ...settings,
    lang: codes?.trim() || labels[language],
    pages: batch ? undefined : range(pages),
  };
}

async function recognize() {
  const q = await recognitionOptions(false);
  if (!q) return;
  const outcome = await modify(q, t("Recognize text"));
  if (!outcome) return;
  const { recognized, skipped, results } = outcome.result;
  const original = results.map((row: OcrPage) => row.text);
  const summary =
    t("Recognized") + " " + recognized + " · " + t("Skipped") + " " + skipped;
  if (!recognized) return info(t("No text found"), summary);
  const answer = await form(
    t("Recognized text"),
    [["exportText", "Also export a text file", "check", true]],
    summary +
      "\n" +
      t(
        "Corrections update the invisible OCR search layer. The scanned image and existing PDF text stay unchanged. Added words share nearby recognized positions.",
      ),
    t("Apply corrections"),
    {
      wide: true,
      extra: <PageReview pdf={S.active.pdf} pages={results} />,
    },
  );
  if (!answer) return;
  const corrections = results.filter((row: OcrPage, i: number) => row.layer && row.text !== original[i]);
  if (corrections.length) {
    const changed = await modify({ action: "correctOCR", corrections }, t("Apply corrections"));
    if (!changed) return;
  }
  if (!answer.exportText) return;
  const dest = await target(base(S.active.name) + " - OCR", "txt");
  if (dest) {
    await api("save", {
      dest,
      text: results.map((r: OcrPage) => r.text).join("\r\n\r\n"),
    });
    toast(t("Saved") + " " + nameOf(dest));
  }
}

async function batchRecognize() {
  const paths: string[] = await filePick("pdf", true);
  if (!paths.length) return;
  const q = await recognitionOptions(true);
  if (!q || !(await api("folder"))) return;
  const reports: string[] = [];
  await job(t("Batch OCR"), async () => {
    for (const src of paths) {
      if (S.cancelled) break;
      try {
        const { result: meta } = await api("run", {
          src,
          q: { action: "information" },
        });
        if (S.cancelled) break;
        if (meta.signed) {
          reports.push(nameOf(src) + " · " + t("Skipped signed document"));
          continue;
        }
        const dest = await target(base(src) + " - OCR", "pdf", true);
        if (S.cancelled) break;
        const { result } = await api("run", { src, dest, q });
        reports.push(
          nameOf(dest) +
            " · " +
            t("Recognized") +
            " " +
            result.recognized +
            " · " +
            t("Skipped") +
            " " +
            result.skipped,
        );
      } catch (e) {
        if (S.cancelled) break;
        reports.push(nameOf(src) + " · " + reason(e));
      }
    }
  });
  return info(
    t("Batch OCR"),
    [S.cancelled ? t("Cancelled") : "", ...reports].filter(Boolean).join("\n"),
  );
}

async function protect(action: string) {
  const details = await query("information");
  const needsOwner = details.metadata?.encryption && !(details.auth & 4);
  const fields: any[] = needsOwner
    ? [["password", t("Current owner password"), "password", "", true]]
    : [];
  let title: string, message: string;
  if (action === "protect") {
    title = t("Protect PDF");
    message = t(
      "Keep the password safe. Use a separate owner password for restrictions. Some readers may ignore them.",
    );
    fields.push(
      ["newPassword", t("New password"), "password", "", true],
      ["again", t("Confirm password"), "password", "", true],
      ["ownerPassword", t("New owner password"), "password", "", false],
      ["allowPrint", t("Allow printing"), "check", true],
      ["allowCopy", t("Allow copying"), "check", true],
      ["allowEdit", t("Allow changes"), "check", true],
    );
  } else if (action === "unprotect") {
    if (!details.metadata?.encryption)
      return info(t("Remove password"), t("This PDF is already unprotected."));
    title = t("Remove password");
    message = t("The new copy will open without a password.");
  } else {
    title = t("Sanitize PDF");
    message = t(
      "This makes an unprotected image-only copy. It removes hidden PDF objects, searchable text, forms, links, metadata and signatures. Visible details remain.",
    );
    fields.push([
      "dpi",
      t("Resolution (dpi)"),
      ["120", "180", "240", "300"],
      "180",
    ]);
  }
  const values = await form(title, fields, message, title);
  if (!values) return;
  if (action === "protect" && values.newPassword !== values.again)
    return info(title, t("Passwords do not match."));
  delete values.again;
  if (await modify({ action, ...values }, title))
    toast(t("Save a copy to keep your changes."));
}

export async function sign(field?: string) {
  const [certificate] = await filePick("cert");
  if (!certificate) return;
  const options = await form(
    t("Digitally sign"),
    [
      ["certificatePassword", t("Certificate password"), "password", ""],
      ["reason", t("Reason for signing"), "text", ""],
    ],
    nameOf(certificate) +
      "\n" +
      t(
        field ? "Sign field “" + field + "”. Further changes can invalidate the signature." : "This adds a digital signature without a visible mark. Further changes can invalidate it.",
      ),
    t("Digitally sign"),
  );
  if (!options) return;
  if (
    await modify(
      { action: "sign", certificate, field, ...options },
      t("Digitally sign"),
    )
  )
    toast(t("Save a copy to keep your changes."));
}

async function verify() {
  const { signatures } = await query("verify");
  if (!signatures.length)
    return info(t("Digital signatures"), t("No digital signatures found."));
  return form(
    t("Digital signatures"),
    [],
    t("Offline check. Online revocation status is unavailable."),
    t("Close"),
    {
      info: true,
      wide: true,
      extra: (
        <section>
          {signatures.map((s: Signature, i: number) => (
            <article
              key={i}
              style={{
                paddingBlock: 12,
                borderTop: "1px solid currentColor",
                overflowWrap: "anywhere",
              }}
            >
              <strong>{s.signer}</strong>
              <div>{s.field}</div>
              <ul>
                <li>
                  {s.valid && s.intact
                    ? t("Signed data intact")
                    : t("Signed data could not be verified")}
                </li>
                <li>
                  {s.trusted
                    ? t("Trusted certificate chain")
                    : t("Certificate trust not established")}
                </li>
                <li>
                  {s.unchanged
                    ? t("Covers this entire file")
                    : t("Current file not fully covered")}
                </li>
              </ul>
              <small>{s.summary}</small>
            </article>
          ))}
        </section>
      ),
    },
  );
}

async function sensitive() {
  const { matches }: { matches: Match[] } = await query("sensitive");
  const title = t("Sensitive information");
  const warning = t(
    "Pattern matches are suggestions. Review every page, including images and handwritten notes.",
  );
  if (!matches.length)
    return info(title, t("No matches found.") + " " + warning);
  const choices = matches.map(
    (m, i) =>
      i +
      1 +
      " · " +
      t("Page") +
      " " +
      (m.page + 1) +
      " · " +
      m.kind +
      " · " +
      m.text,
  );
  const answer = await form(
    title,
    [["match", t("Review a match"), choices, choices[0]]],
    matches.length + " · " + warning,
    t("Go to page"),
  );
  if (!answer) return;
  const selected = matches[choices.indexOf(answer.match)];
  if (!selected) return;
  go(selected.page);
  const yes = await form(
    t("Redact"),
    [],
    selected.text +
      "\n" +
      t(
        "Permanently remove this area from the new PDF? This can remove overlapping artwork and form fields.",
      ),
    t("Redact"),
  );
  if (
    yes &&
    (await modify(
      { action: "redact", page: selected.page, rect: selected.rect },
      t("Redact"),
    ))
  )
    toast(t("Save a copy to keep your changes."));
}

export async function securityTool(action: string) {
  if (action === "batchOCR") return batchRecognize();
  if (!S.active) return;
  switch (action) {
    case "ocr":
      return recognize();
    case "protect":
    case "unprotect":
    case "sanitize":
      return protect(action);
    case "sign":
      return sign();
    case "verify":
      return verify();
    case "sensitive":
      return sensitive();
    default:
      throw Error("Unsupported security action.");
  }
}
