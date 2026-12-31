import { useSyncExternalStore } from "react";
import { languages, strings } from "./i18n";
import * as pdf from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
pdf.GlobalWorkerOptions.workerSrc = worker;
export const bridge = (window as any).aurex;
export const api = (action: string, data?: any) => bridge.call(action, data);
export const nameOf = (p: string) => p.split(/[\\/]/).pop();
export const base = (p: string) => nameOf(p).replace(/\.[^.]+$/, "");
export const pretty = (n: number) =>
  n > 1048576
    ? (n / 1048576).toFixed(2) + " MB"
    : (n / 1024).toFixed(1) + " KB";
export const S: any = {
  docs: [],
  prefs: {
    recent: [],
    mode: "Standard",
    theme: "Light",
    lang: "en",
    scale: 100,
  },
  home: "Home",
  tab: "Home",
  panel: "Pages",
  active: null,
  busy: "",
  filter: "",
  tools: [],
  closed: [],
  results: [],
  mode: "",
  zoom: 1,
  modal: null,
  drawer: null,
};
let version = 0,
  timer: any;
const listeners = new Set<() => void>();
export function refresh() {
  version++;
  listeners.forEach((f) => f());
}
export function useStore() {
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version,
  );
  return S;
}
export function patch(data: any) {
  Object.assign(S, data);
  refresh();
}
export function pref(data: any) {
  Object.assign(S.prefs, data);
  refresh();
  return api("prefs", data);
}
export function t(str: string) {
  return (
    strings[str]?.[Object.keys(languages).indexOf(S.prefs.lang) - 1] || str
  );
}
export function toast(message: string) {
  clearTimeout(timer);
  patch({ message });
  timer = setTimeout(() => patch({ message: "" }), 4800);
}
export const reason = (e: any) =>
  String(e?.message || e).replace(
    /^Error invoking remote method .*?Error: /,
    "",
  );
export async function attempt(fn: () => any) {
  try {
    return await fn();
  } catch (e) {
    if (!reason(e).includes("Cancelled"))
      await info("Unable to complete", reason(e));
  }
}
export function form(
  title: string,
  fields: any[] = [],
  message = "",
  ok = "Apply",
  options: any = {},
): Promise<any> {
  return new Promise((resolve) =>
    patch({
      modal: {
        id: crypto.randomUUID(),
        title,
        fields,
        message,
        ok,
        ...options,
        finish: (v: any) => {
          patch({ modal: null });
          resolve(v);
        },
      },
    }),
  );
}
export const info = (title: string, message: string) =>
  form(title, [], message, "Close", { info: true });
export const confirm = (title: string, message: string, ok = "Continue") =>
  form(title, [], message, ok);
export const filePick = async (kind = "pdf", multi = false) =>
  api("pick", { kind, multi });
export const target = (name: string, ext = "pdf", batch = false) =>
  api("target", { name, ext, batch });
export const current = (d = S.active) => d?.history[d.index];
export const dirty = (d: any) => current(d) !== d.saved;
export const all = (d = S.active) =>
  Array.from({ length: d.pdf.numPages }, (_, i) => i);
export function range(text: string, d = S.active) {
  if (!text?.trim() || text.toLowerCase() === "all") return all(d);
  const indexes = new Set<number>();
  for (const part of text.split(",")) {
    const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m || +m[1] < 1 || +(m[2] || m[1]) > d.pdf.numPages || +m[2] < +m[1])
      throw Error("Use page numbers or ranges, for example 1, 3-5.");
    for (let n = +m[1]; n <= +(m[2] || m[1]); n++) indexes.add(n - 1);
  }
  return [...indexes];
}
export async function job(label: string, fn: () => Promise<any>) {
  if (S.busy) throw Error("Wait for the current task to finish.");
  patch({ busy: label, progress: null, cancelled: false, started: performance.now() });
  try {
    return await fn();
  } finally {
    patch({ busy: "", progress: null });
  }
}
export const run = (q: any, d = S.active, dest?: string) =>
  api("run", {
    src: current(d)?.src,
    dest,
    q: { page: d?.page, password: current(d)?.pw, ...q },
  });
export const query = async (action: string, options: any = {}, d = S.active) =>
  (await job("Reading document", () => run({ action, ...options }, d))).result;
export function activate(d: any, tab = "Home") {
  speechSynthesis.cancel();
  clearInterval(S.auto);
  patch({
    active: d,
    home: "Home",
    mode: "",
    panel: "Pages",
    tab,
    drawer: null,
    auto: null,
    results: [],
    grid: false,
    selected: [],
    search: "",
    filter: "",
    compare: null,
  });
  if (d) go(d.page);
}
export function go(i: number, d = S.active) {
  if (!d) return;
  const page = Math.max(0, Math.min(d.pdf.numPages - 1, i || 0));
  d.page = page;
  // At fit-page zoom the last sheet may not be able to scroll all the
  // way to the top. Keep explicit navigation authoritative until scrolling.
  d.navigationPage = page;
  refresh();
  requestAnimationFrame(() => {
    if (S.active !== d || d.navigationPage !== page || d.page !== page) return;
    for (const root of document.querySelectorAll(".viewport,.thumbs"))
      root
        .querySelector<HTMLElement>('[data-page="' + page + '"]')
        ?.scrollIntoView({
          block: root.classList.contains("thumbs") ? "nearest" : "start",
        });
  });
}
async function load(src: string, pw?: string) {
  let data = await api("read", src);
  if (!(data instanceof Uint8Array)) data = new Uint8Array(data);
  const size = data.length;
  const url = new URL("./pdf/", location.href).href;
  const task = pdf.getDocument({
    data,
    password: pw,
    standardFontDataUrl: url + "standard_fonts/",
    cMapUrl: url + "cmaps/",
    cMapPacked: true,
    wasmUrl: url + "wasm/",
    useWorkerFetch: true,
    isEvalSupported: false,
  } as any);
  let cancelled = false;
  task.onPassword = async (update, code) => {
    const v = await form(
      "Protected PDF",
      [["pw", "Password", "password", "", true]],
      code === 2
        ? "That password was incorrect."
        : "Enter the document password.",
      "Open",
    );
    if (!v) {
      cancelled = true;
      update(new Error("Cancelled"));
      return;
    }
    pw = v.pw;
    update(pw);
  };
  const doc = await task.promise.catch(async (error) => {
    await task.destroy().catch(() => {});
    throw cancelled ? Error("Cancelled") : error;
  });
  const page = await doc.getPage(1);
  const { width: w, height: h } = page.getViewport({ scale: 1 });
  const permissions = await doc.getPermissions();
  const canCopy = !permissions || permissions.has(pdf.PermissionFlag.COPY);
  const canPrint = !permissions || permissions.has(pdf.PermissionFlag.PRINT);
  return { pdf: doc, size, w, h, pw, canCopy, canPrint };
}
async function remember(d: any) {
  if (!d.path) return;
  const prev = S.prefs.recent.find((r) => r.path === d.path);
  const row = {
    ...prev,
    preview: undefined,
    path: d.path,
    name: d.name,
    size: d.size,
    count: d.pdf.numPages,
    page: d.page,
    date: Date.now(),
  };
  await pref({
    recent: [row, ...S.prefs.recent.filter((x) => x.path !== d.path)].filter(
      (r, i) => i < 60 || r.star,
    ),
  });
  if (!current(d).pw)
    try {
      const p = await d.pdf.getPage(1),
        canvas = document.createElement("canvas"),
        vp = p.getViewport({ scale: 100 / p.getViewport({ scale: 1 }).width });
      canvas.width = vp.width;
      canvas.height = vp.height;
      await p.render({ canvas, viewport: vp }).promise;
      row.preview = canvas.toDataURL("image/jpeg", 0.72);
      pref({ recent: S.prefs.recent });
    } catch {}
}
export function position(d: any) {
  const r = S.prefs.recent.find((x) => x.path === d?.path);
  if (r && r.page !== d.page) {
    r.page = d.page;
    pref({ recent: S.prefs.recent });
  }
}
export async function open(path?: string, recovery?: any) {
  if (!path && !recovery) {
    const files = await filePick("pdf", true);
    let last;
    for (const f of files) last = await open(f);
    return last;
  }
  const found = path && S.docs.find((d) => d.path === path);
  if (found) {
    activate(found);
    return found;
  }
  const src = recovery?.src || path;
  const loaded = await job("Opening document", () => load(src));
  const revision = {
    src,
    pw: loaded.pw,
    label: recovery ? "Recovered" : "Original",
  };
  const page = S.prefs.recent.find((r) => r.path === path)?.page || 0;
  const d = {
    ...loaded,
    id: crypto.randomUUID(),
    path,
    name: recovery?.name || nameOf(path),
    history: [revision],
    index: 0,
    saved: recovery ? null : revision,
    page: Math.min(page, loaded.pdf.numPages - 1),
    view: "Continuous",
    fit: "Fit width",
    zoom: 1,
    rotation: 0,
    recovery: recovery?.file,
  };
  S.docs.push(d);
  activate(d);
  remember(d);
  await sync(d);
  return d;
}
export async function sync(d: any) {
  const changed = dirty(d);
  await api("dirty", S.docs.some(dirty));
  if (changed || d.recovery) {
    const file = await api("recover", {
      file: d.recovery,
      src: changed ? current(d).src : null,
      name: d.name,
    });
    d.recovery = changed ? file : null;
  }
}
async function reload(d: any, index: number, loaded: any) {
  const old = d.pdf;
  Object.assign(d, loaded, {
    index,
    sizes: {},
    page: Math.min(d.page, loaded.pdf.numPages - 1),
    inspect: null,
    layers: null,
    layerVersion: 0,
    languages: {},
  });
  old.loadingTask.destroy();
  patch({ selected: [], results: [], mode: "", drawer: null, compare: null });
  go(d.page, d);
  await sync(d);
}
export async function undo(step: number, d = S.active) {
  const i = d.index + step,
    r = d.history[i];
  if (!r) return;
  d.copyOnly = r !== d.saved && !!r.copyOnly;
  d.signed = undefined;
  await job("Restoring version", async () =>
    reload(d, i, await load(r.src, r.pw)),
  );
}
export async function modify(q: any, label: string, d = S.active) {
  if (!d) return;
  if (d.signed === undefined)
    d.signed = (await query("information", {}, d)).signed;
  if (
    d.signed &&
    q.action !== "sign" &&
    !(await confirm(
      "Signed document",
      "Changes may invalidate existing digital signatures. Continue?",
    ))
  )
    return;
  return job(label, async () => {
    const result = await run(q, d);
    const pw =
      q.action === "protect"
        ? q.newPassword
        : ["unprotect", "sanitize"].includes(q.action)
          ? ""
          : current(d).pw;
    const loaded = await load(result.src, pw);
    if (d.index === 0 && d.history[0].label === "Original") {
      current(d).src = await api("revision", current(d).src);
      current(d).label = "Original snapshot";
    }
    const removed = d.history.splice(d.index + 1, Infinity, {
      src: result.src,
      pw,
      label,
    });
    if (q.action === "sign") d.signed = true;
    if (
      [
        "redact",
        "compress",
        "sanitize",
        "unprotect",
        "protect",
        "sign",
        "extract",
      ].includes(q.action)
    )
      d.copyOnly = true;
    d.history[d.index + 1].copyOnly = !!d.copyOnly;
    if(d.history.length>40){
      removed.push(d.history.shift());
      d.index--;
    }
    await reload(d, d.index + 1, loaded);
    if (removed.length)
      await api(
        "release",
        removed.map((r) => r.src),
      );
    return result;
  });
}
export async function save(as = false, copy = false, d = S.active) {
  let dest = d.path;
  if (!dest || as || copy || d.copyOnly)
    dest = await target(base(d.name) + (copy || d.copyOnly ? " - copy" : ""));
  if (!dest) return false;
  if (
    S.docs.some(
      (other) =>
        other !== d && other.path?.toLowerCase() === dest.toLowerCase(),
    )
  )
    throw Error("This file is open in another tab. Choose a different name.");
  if (d.copyOnly && dest.toLowerCase() === d.path?.toLowerCase())
    throw Error("Choose a different destination to keep the original safe.");
  if (dest !== current(d).src) await api("save", { src: current(d).src, dest });
  if (!copy) {
    if (d.path && dest !== d.path && current(d).src === d.path) {
      current(d).src = await api("revision", d.path);
      current(d).label = "Original snapshot";
    }
    d.saved = current(d);
    d.path = dest;
    d.name = nameOf(dest);
    d.copyOnly = false;
    await sync(d);
    remember(d);
  }
  toast("Saved " + nameOf(dest));
  return true;
}
export async function close(d: any) {
  if (dirty(d)) {
    const v = await form("Save changes?", [], d.name, "Save", {
      discard: true,
    });
    if (!v || (!v.discard && !(await save(false, false, d)))) return false;
  }
  position(d);
  d.saved = current(d);
  await sync(d);
  S.docs.splice(S.docs.indexOf(d), 1);
  if (d.path) S.closed.push(d.path);
  if (d === S.active) activate(S.docs.at(-1));
  await d.pdf.loadingTask.destroy();
  await api("release", [...d.history.map((r) => r.src), d.path]);
  refresh();
  return true;
}
