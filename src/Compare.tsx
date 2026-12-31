import { useEffect, useRef, useState } from "react";
import { getDocument, PermissionFlag } from "pdfjs-dist";
import { ArrowLeft, ArrowRight, Download, X } from "lucide-react";
import {
  S,
  api,
  attempt,
  base,
  current,
  filePick,
  form,
  job,
  nameOf,
  patch,
  range,
  run,
  t,
  target,
  toast,
  useStore,
} from "./state";
import "./Compare.css";

export async function printDoc(area?:{page:number,rect:number[]}) {
  const d = S.active;
  if (!d) return;
  if (!d.canPrint) throw Error("This PDF restricts printing.");
  const chosen = S.selected?.length
    ? S.selected.map((n: number) => n + 1).join(", ")
    : "";
  const v = await form(
    "Print",
    [
      ...(area?[]:[["pages", "Pages", "text", chosen],["subset","Include",["All pages","Odd pages","Even pages"]],["reverse","Reverse order","check"]]),
      ["quality", "Resolution (DPI)", ["150", "200", "300"], "150"],
    ],
    area?"Print the selected area of page "+(area.page+1)+" on one sheet.":t(
      "Print all pages by leaving the field empty, or enter numbers and ranges such as 1, 3-5. Choose the printer and paper settings next.",
    ) +
      " " +
      t("Page") +
      " " +
      (d.page + 1) +
      " / " +
      d.pdf.numPages,
    "Continue",
  );
  if (!v) return;
  const pages = area?[area.page]:range(v.pages,d).filter(i=>v.subset==="Odd pages"?i%2===0:v.subset==="Even pages"?i%2!==0:true);
  if(!pages.length)throw Error("No matching pages.");
  if(v.reverse)pages.reverse();
  const permissions = await d.pdf.getPermissions();
  const dpi =
    permissions && !permissions.has(PermissionFlag.PRINT_HIGH_QUALITY)
      ? 150
      : parseInt(v.quality);
  await job("Preparing to print", async () => {
    const root = document.createElement("div");
    root.id = "print";
    document.body.appendChild(root);
    const urls: string[] = [];
    try {
      for (const [j, n] of pages.entries()) {
        if (S.cancelled) throw Error("Cancelled");
        const page = await d.pdf.getPage(n + 1);
        const bounds = page.getViewport({ scale: 1 });
        const scale = Math.min(
          dpi / 72,
          Math.sqrt(24000000 / (bounds.width * bounds.height)),
          16384 / Math.max(bounds.width, bounds.height),
        );
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        let x=0,y=0,w=viewport.width,h=viewport.height;
        if(area){
          const [l,, ,top]=page.view,[a,b,c,e]=area.rect;
          const [x0,y0]=viewport.convertToViewportPoint(a+l,top-b);
          const [x1,y1]=viewport.convertToViewportPoint(c+l,top-e);
          x=Math.min(x0,x1); y=Math.min(y0,y1); w=Math.abs(x1-x0); h=Math.abs(y1-y0);
        }
        canvas.width = Math.ceil(w);
        canvas.height = Math.ceil(h);
        await page.render({ canvas, viewport, transform:[1,0,0,1,-x,-y],intent: "print" }).promise;
        const blob = await new Promise<Blob>((ok, no) =>
          canvas.toBlob(
            (b) => (b ? ok(b) : no(Error("Page could not be printed."))),
            "image/png",
          ),
        );
        canvas.width = canvas.height = 0;
        const image = new Image();
        image.alt = t("Page") + " " + (n + 1);
        image.src = URL.createObjectURL(blob);
        urls.push(image.src);
        root.appendChild(image);
        await image.decode();
        patch({
          progress: {
            current: j + 1,
            total: pages.length,
            message: t("Preparing to print"),
          },
        });
      }
      if (S.cancelled) throw Error("Cancelled");
      const reason = await api("print");
      if (reason && !/cancel/i.test(reason)) throw Error(reason);
    } finally {
      root.remove();
      urls.forEach((url) => URL.revokeObjectURL(url));
    }
  });
}

export async function compareDoc() {
  const d = S.active;
  if (!d) return;
  if (!d.canCopy) throw Error("This PDF restricts copying.");
  const [path] = await filePick();
  if (!path) return;
  await job("Comparing documents", async () => {
    const data = new Uint8Array(await api("read", path));
    const url = new URL("./pdf/", location.href).href;
    const task = getDocument({
      data,
      standardFontDataUrl: url + "standard_fonts/",
      cMapUrl: url + "cmaps/",
      cMapPacked: true,
      wasmUrl: url + "wasm/",
      useWorkerFetch: true,
      isEvalSupported: false,
    } as any);
    let otherPassword = "",
      cancelled = false;
    task.onPassword = async (
      update: (password: string) => void,
      code: number,
    ) => {
      const v = await form(
        "Protected PDF",
        [["pw", "Password", "password", "", true]],
        code === 2 ? "That password was incorrect." : nameOf(path),
        "Open",
      );
      if (!v) {
        cancelled = true;
        (update as any)(new Error("Cancelled"));
        return;
      }
      otherPassword = v.pw;
      update(otherPassword);
    };
    const pdf = await task.promise.catch(async (e) => {
      await task.destroy().catch(() => {});
      throw cancelled ? Error("Cancelled") : e;
    });
    let retained = false;
    try {
      const q = { path, otherPassword };
      const { result } = await run({ action: "compare", ...q }, d);
      if (!result.diffs.length) {
        toast(t("No visual differences detected."));
        return;
      }
      if (S.active !== d || S.cancelled) return;
      const changes = result.diffs.flatMap((pair: any) =>
        pair.changes.map((row: any) => ({
          ...row,
          before: pair.before,
          after: pair.after,
        })),
      );
      patch({
        compare: { pdf, q, changes },
        mode: "",
        grid: false,
        drawer: null,
      });
      retained = true;
    } finally {
      if (!retained) await pdf.loadingTask.destroy();
    }
  });
}

async function exportReport() {
  const { q } = S.compare,
    d = S.active;
  const dest = await target(base(d.name) + " - comparison");
  if (!dest) return;
  if (
    [q.path, d.path, current(d).src].some(
      (p) => p && p.toLowerCase() === dest.toLowerCase(),
    )
  )
    throw Error("Choose a different destination to keep both source files.");
  await job("Exporting comparison", () =>
    run({ action: "compareReport", ...q }, d, dest),
  );
  toast(t("Saved") + " " + nameOf(dest));
}

export function Compare({ Page }: { Page: any }) {
  const { active: d, compare: c } = useStore();
  const [position, setPosition] = useState(0);
  const [width, setWidth] = useState(440);
  const [zoom, setZoom] = useState(1);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroll.current!;
    const observer = new ResizeObserver(([e]) =>
      setWidth(Math.max(180, Math.floor(e.contentRect.width / 2) - 32)),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    setPosition(0);
    return () => {
      void c.pdf.loadingTask.destroy();
    };
  }, [c]);
  const index = Math.min(position, c.changes.length - 1);
  const row = c.changes[index];
  useEffect(() => {
    const pane = scroll.current!;
    const chosen = pane.querySelector<HTMLElement>(".cmp-focus");
    pane.scrollTo({
      top: chosen
        ? Math.max(
            0,
            chosen.getBoundingClientRect().top -
              pane.getBoundingClientRect().top +
              pane.scrollTop -
              80,
          )
        : 0,
    });
  }, [index, width, zoom, c]);
  const label =
    { insert: "Added", delete: "Deleted", replace: "Modified" }[
      row.type as string
    ] || "Modified";
  const w = Math.round(width * zoom);
  function side(doc: any, page: number | null, key: string, title: string) {
    return (
      <div className="cmp-side" style={{ width: w }}>
        <div className="cmp-title" title={title}>
          {page != null ? t("Page") + " " + (page + 1) + " · " : ""}
          {title}
        </div>
        {page == null ? (
          <p>{t("No matching page")}</p>
        ) : (
          <div className="cmp-sheet">
            <Page
              key={key + page}
              doc={doc}
              index={page}
              width={w}
              plain={true}
            />
            {c.changes
              .filter(
                (change: any) =>
                  change.before === row.before && change.after === row.after,
              )
              .flatMap((change: any, i: number) =>
                change[key].map(([x, y, x1, y1]: number[], j: number) => (
                  <span
                    key={i + "-" + j}
                    className={
                      "cmp-mark cmp-" +
                      change.type +
                      (row === change ? " cmp-focus" : "")
                    }
                    style={{
                      left: x * 100 + "%",
                      top: y * 100 + "%",
                      width: (x1 - x) * 100 + "%",
                      height: (y1 - y) * 100 + "%",
                    }}
                  />
                )),
              )}
          </div>
        )}
      </div>
    );
  }
  return (
    <section className="cmp" aria-label={t("Compare")}>
      <div className="cmp-controls">
        <button
          onClick={() => setPosition(index - 1)}
          disabled={!index}
          aria-label={t("Previous change")}
          title={t("Previous change")}
        >
          <ArrowLeft size={17} />
        </button>
        <span aria-live="polite">
          {index + 1} / {c.changes.length}
        </span>
        <button
          onClick={() => setPosition(index + 1)}
          disabled={index >= c.changes.length - 1}
          aria-label={t("Next change")}
          title={t("Next change")}
        >
          <ArrowRight size={17} />
        </button>
        <select
          aria-label={t("Zoom")}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
        >
          {[0.8, 1, 1.25, 1.5, 2].map((z) => (
            <option key={z} value={z}>
              {z === 1 ? t("Fit width") : z * 100 + "%"}
            </option>
          ))}
        </select>
        <div style={{ flex: 1 }} />
        <button onClick={() => attempt(exportReport)}>
          <Download size={16} />
          {t("Export report")}
        </button>
        <button onClick={() => patch({ compare: null })}>
          <X size={16} />
          {t("Close")}
        </button>
      </div>
      <div className="cmp-summary" aria-live="polite">
        <strong className={"cmp-" + row.type}>{t(label)}</strong>
        <div dir="auto">
          {row.left.length ? row.old : t(row.old)}
          {row.old && row.new ? " → " : ""}
          {row.right.length ? row.new : t(row.new)}
        </div>
      </div>
      <div className="cmp-scroll" ref={scroll} tabIndex={0} dir="ltr">
        {side(d.pdf, row.before, "left", d.name)}
        {side(c.pdf, row.after, "right", nameOf(c.q.path)!)}
      </div>
    </section>
  );
}
