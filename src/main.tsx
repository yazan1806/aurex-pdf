import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  House,
  History,
  Star,
  FolderOpen,
  FilePlus2,
  Search,
  Settings,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  LayoutGrid,
  List,
  Files,
  FileText,
  Clock3,
  Plus,
  X,
  Check,
  ShieldCheck,
  PanelLeft,
  HelpCircle,
  PanelTop,
  BookOpen,
  SquareArrowOutUpRight,
  SlidersHorizontal,
  Command as Cmd,
  Grip,
  ArrowLeft,
  Library,
  Folder,
  Monitor,
  Accessibility,
} from "lucide-react";
import {
  bridge,
  api,
  S,
  pref,
  useStore,
  patch,
  refresh,
  t,
  toast,
  form,
  info,
  confirm,
  attempt,
  dirty,
  open,
  close,
  activate,
  go,
  sync,
  position,
  pretty,
  save,
} from "./state";
import { tools, ribbon, quick, simple, defaultKeys } from "./tools";
import { action, execute, copyPages } from "./actions";
import { Command, Modal } from "./modal";
import { Reader } from "./Reader";
import { importDoc } from "./convert";
import folder from "./folder.svg";
import "@fontsource/opendyslexic/400.css";
import "@fontsource/opendyslexic/700.css";
import "./app.css";
function Logo() {
  return (
    <svg className="logo" viewBox="0 0 42 36" aria-hidden>
      <path fill="#fff" d="M1 34 16 2h9L11 34Z" />
      <path fill="#55b5ff" d="m25 2 16 32H30L20.5 12Z" />
      <path fill="#fff" d="m16 28 4-8h14l4 8Z" />
    </svg>
  );
}
function Btn({
  id,
  icon = false,
  children = null,
  disabled = false,
  className = "",
  name = "",
}: any) {
  const [label, Icon, color] = tools[id];
  const title = t(name || label),
    key = (S.prefs.keys || defaultKeys)[id];
  return (
    <button
      aria-label={title}
      title={title + (key ? "  •  " + key : "")}
      data-tool={id}
      disabled={disabled}
      onClick={() => action(id)}
      className={className + " " + (S.mode === id ? "chosen" : "")}
    >
      <span className={"glyph " + (color || "blue")}>
        <Icon />
      </span>
      {!icon && title}
      {children}
    </button>
  );
}
function Title() {
  const d = S.active;
  return (
    <header className="titlebar" dir="ltr">
      <button
        className="brand"
        title={t("Home")}
        onClick={() => activate(null)}
      >
        <Logo />
        Aurex PDF
      </button>
      {d && (
        <div className="short">
          <Btn id="save" icon />
          <Btn id="undo" icon disabled={!d.index} />
          <Btn id="redo" icon disabled={d.index === d.history.length - 1} />
        </div>
      )}
      {d && (
        <div className="filename">
          {d.name} <small>{t(dirty(d) ? "Unsaved" : "Saved")}</small>
        </div>
      )}
      <button className="searchbox" onClick={() => patch({ command: true })}>
        <Search />
        <span>{t("Search tools and commands")}</span>
        <kbd>Ctrl K</kbd>
      </button>
      <div className="mode">
        <Monitor />
        <select
          aria-label="Workspace mode"
          value={S.prefs.mode}
          onChange={(e) => pref({ mode: e.target.value })}
        >
          {["Simple", "Standard", "Professional"].map((m) => (
            <option key={m} value={m}>
              {t(m)}
            </option>
          ))}
        </select>
        <ChevronDown />
      </div>
      <Btn id="settings" icon />
    </header>
  );
}
function Tabs() {
  if (!S.docs.length) return null;
  return (
    <div className="tabs">
      <button
        className={!S.active ? "chosen" : ""}
        title={t("Home")}
        onClick={() => activate(null)}
      >
        <House />
      </button>
      {S.docs.map((d) => (
        <div
          key={d.id}
          draggable
          onDragStart={(e) => e.dataTransfer.setData("tab", d.id)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            const payload=e.dataTransfer.getData("application/x-aurex-pages");
            if(payload){
              e.preventDefault();e.stopPropagation();
              attempt(async()=>{const {id,pages}=JSON.parse(payload);
                if(id===S.active?.id)await copyPages(S.active,d,pages)});
              return;
            }
            const item = S.docs.find(
              (x) => x.id === e.dataTransfer.getData("tab"),
            );
            if (!item) return;
            const i = S.docs.indexOf(d);
            S.docs.splice(S.docs.indexOf(item), 1);
            S.docs.splice(i, 0, item);
            refresh();
          }}
          className={S.active === d ? "active" : ""}
        >
          <button title={d.path || d.name} onClick={() => activate(d)}>
            <FileText />
            <span>{d.name}</span>
            {dirty(d) && "•"}
          </button>
          <button
            aria-label={t("Close") + " " + d.name}
            onClick={() => attempt(() => close(d))}
          >
            <X />
          </button>
        </div>
      ))}
      <Btn id="open" icon />
    </div>
  );
}
function Ribbon() {
  const d = S.active;
  if (S.prefs.mode === "Simple")
    return (
      <nav className="simplebar">
        <button onClick={() => activate(null)}>
          <ArrowLeft />
          {t("Back")}
        </button>
        {Object.keys(simple).map((k) => (
          <Btn key={k} id={k} />
        ))}
        <Btn id="undo" disabled={!d.index} />
        {S.mode && <Btn id="select" name="Cancel" />}
      </nav>
    );
  const items =
    (S.tab === "Home" && S.prefs.pins?.length
      ? S.prefs.pins.join(" ") + " | "
      : "") +
    ribbon[S.tab] +
    (S.tab === "Home" ? " | favorites" : "");
  return (
    <div className="ribbon">
      <nav>
        {Object.keys(ribbon).map((tab) => (
          <button
            key={tab}
            onClick={() =>
              patch({
                tab,
                collapsed: false,
                grid: tab === "Organize",
                mode: "",
                compare: null,
                selected: [],
              })
            }
            className={S.tab === tab ? "active" : ""}
          >
            {t(tab)}
          </button>
        ))}
        <span className="spacer" />
        <button
          title={t("Collapse ribbon")}
          onClick={() => patch({ collapsed: !S.collapsed })}
        >
          {S.collapsed ? <ChevronDown /> : <ChevronUp />}
        </button>
      </nav>
      {!S.collapsed && (
        <div className="row">
          {items
            .split(" ")
            .map((k, i) =>
              k === "|" ? <i key={i} /> : <Btn key={i} id={k} />,
            )}
        </div>
      )}
    </div>
  );
}
function HistoryList() {
  const p = S.prefs,
    list = p.recent.filter(
      (x) =>
        (S.home !== "Favorites" || x.star) &&
        (x.name + " " + x.path).toLowerCase().includes(S.filter.toLowerCase()),
    );
  const grid = p.grid;
  return (
    <div className="history">
      <header>
        <h2>{t(S.home === "Favorites" ? "Favorites" : "Recent files")}</h2>
        <span className="spacer" />
        {!!p.recent.length && (
          <>
            <label className="filter">
              <Search />
              <input
                placeholder={t("Search files")}
                aria-label={t("Search files")}
                value={S.filter}
                onChange={(e) => patch({ filter: e.target.value })}
              />
            </label>
            <button
              className="quiet"
              title={t("Clear history")}
              onClick={() =>
                attempt(async () => {
                  if (
                    await confirm(
                      "Clear history",
                      "Remove recent entries? Favorites will be kept.",
                      "Clear",
                    )
                  )
                    pref({ recent: p.recent.filter((x) => x.star) });
                })
              }
            >
              {t("Clear history")}
            </button>
          </>
        )}
        <div className="switch">
          <button
            title={t("List view")}
            className={!grid ? "chosen" : ""}
            onClick={() => pref({ grid: false })}
          >
            <List />
          </button>
          <button
            title={t("Grid view")}
            className={grid ? "chosen" : ""}
            onClick={() => pref({ grid: true })}
          >
            <LayoutGrid />
          </button>
        </div>
      </header>
      {!list.length ? (
        <div className="empty">
          <div className="emptyicon">
            <Files />
          </div>
          <b>
            {t(p.recent.length ? "No matching files" : "No recent files yet")}
          </b>
          <span>
            {t(
              p.recent.length
                ? "Try another search or open a file."
                : "Files you open will appear here for quick access.",
            )}
          </span>
        </div>
      ) : (
        <div className={grid ? "recents grid" : "recents"}>
          {list.map((r) => (
            <article key={r.path}>
              <button
                title={r.path}
                onClick={() => attempt(() => open(r.path))}
              >
                <div className="preview">
                  {r.preview ? <img src={r.preview} alt="" /> : <FileText />}
                </div>
                <div className="identity">
                  <b>{r.name}</b>
                  <small>{r.path.slice(0, -r.name.length - 1)}</small>
                </div>
                <span>
                  {r.count} {t(r.count === 1 ? "Page" : "Pages").toLowerCase()}
                </span>
                <span>{pretty(r.size)}</span>
                <span>
                  {new Date(r.date).toLocaleDateString(p.lang, {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
              </button>
              <button
                title={t(r.star ? "Remove favorite" : "Add favorite")}
                onClick={() => {
                  r.star = !r.star;
                  pref({ recent: p.recent });
                }}
              >
                <Star fill={r.star ? "#ffbf35" : "none"} />
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
function Home() {
  const home = S.home,
    p = S.prefs,
    small = p.mode === "Simple";
  const groups = {
    "Edit & review":
      "edit objects addText insertImage image findReplace highlight note signature fill addField compare assistant",
    Convert: "docx import xlsx pptx convert png zip batch history",
    Pages: "merge split organize extract rotate compress watermark numbers",
    "Protection & OCR":
      "ocr batchOCR scanDevice protect unprotect redact sanitize sensitive verify sign",
  };
  return (
    <div className="start">
      <aside className="nav">
        <nav>
          {(
            [
              ["Home", House],
              ["Recent", Clock3],
              ["Favorites", Star],
              ["All tools", Grip],
            ] as any
          ).map(([k, Icon]) => (
            <button
              key={k}
              className={home === k ? "chosen" : ""}
              onClick={() => patch({ home: k, filter: "" })}
            >
              <Icon />
              {t(k)}
            </button>
          ))}
        </nav>
        <hr />
        <Btn id="open" name="Open file" />
        <Btn id="create" />
        {!small && p.used?.length > 0 && (
          <>
            <hr />
            <small>{t("Recently used")}</small>
            {p.used.map((k) => (
              <Btn key={k} id={k} />
            ))}
          </>
        )}
        <div className="spacer" />
        <Btn id="settings" />
        <Btn id="guide" name="Help" />
        <div className="privacy">
          <ShieldCheck />
          {t("Offline & private")}
        </div>
      </aside>
      <main className="landing">
        <div className="content">
          {home === "Home" && (
            <>
              <section className="hero">
                <div>
                  <h1>{t("Welcome to Aurex PDF")}</h1>
                  <p>
                    {t(
                      "Drag and drop files here, or open a file from your computer.",
                    )}
                  </p>
                  <div className="line">
                    <Btn id="open" className="primary" />
                    <Btn id="create" className="outline" />
                  </div>
                </div>
                <img src={folder} alt="" />
              </section>
              <header>
                <h2>{t("Quick tools")}</h2>
                <button
                  className="more"
                  onClick={() => patch({ home: "All tools" })}
                >
                  {t("All tools")}
                  <ArrowRight />
                </button>
              </header>
              <div className="quick">
                {small
                  ? Object.entries(simple).map(([k, n]) => (
                      <Btn key={k} id={k} name={n} />
                    ))
                  : quick.map((k) => <Btn id={k} key={k} />)}
              </div>
            </>
          )}
          {home === "All tools" ? (
            <>
              <h1>{t(home)}</h1>
              {Object.entries(groups).map(([group, items]) => (
                <section key={group}>
                  <header>
                    <h2>{t(group)}</h2>
                  </header>
                  <div className="quick">
                    {items.split(" ").map((k) => (
                      <Btn key={k} id={k} />
                    ))}
                  </div>
                </section>
              ))}
            </>
          ) : (
            <HistoryList />
          )}
        </div>
      </main>
    </div>
  );
}
function cancel() {
  if (S.present) {
    api("full", false);
    patch({ present: false });
  } else if (S.mode || S.compare || S.grid) {
    patch({ mode: "", grid: false, selected: [], compare: null });
  } else if (S.panel === "Search") patch({ panel: "Pages" });
  else api("full", false);
  if (S.auto) {
    clearInterval(S.auto);
    patch({ auto: null });
  }
  speechSynthesis.cancel();
}
function key(e: KeyboardEvent) {
  if (S.modal || S.command || S.busy) return;
  const d = S.active;
  if (e.key === "Escape") return cancel();
  if(d&&S.mode&&S.mode!=="hand"&&S.mode!=="objects"&&e.ctrlKey&&e.key==="Enter"){e.preventDefault();return action("positionTool")}
  if (e.ctrlKey && e.key === "Tab" && S.docs.length) {
    e.preventDefault();
    return activate(S.docs[(S.docs.indexOf(d) + 1) % S.docs.length]);
  }
  const target = e.target as HTMLElement;
  const editable = target.matches("input:not([type=range]):not([type=checkbox]):not([type=radio]),textarea,[contenteditable=true]");
  if (editable && !(e.ctrlKey && ["o", "s", "k", "f"].includes(e.key.toLowerCase())))
    return;
  if (e.ctrlKey && e.key === "a" && S.grid) {
    e.preventDefault();
    return patch({
      selected: Array.from({ length: d.pdf.numPages }, (_, i) => i),
    });
  }
  if (S.mode === "objects" && e.key.startsWith("Arrow")) return;
  if (d && ["PageDown", "PageUp", "ArrowLeft", "ArrowRight"].includes(e.key) &&
      !target.closest("button,a,input,select,[role=button],[role=slider]")) {
    e.preventDefault();
    return go(d.page + (["PageDown", "ArrowRight"].includes(e.key) ? 1 : -1));
  }
  const combo =
    (e.ctrlKey ? "Ctrl+" : "") +
    (e.shiftKey && e.key !== "+" ? "Shift+" : "") +
    (e.key === "=" ? "+" : e.key.toUpperCase());
  const k = Object.keys(defaultKeys).find(
    (k) => (S.prefs.keys?.[k] || defaultKeys[k]) === combo,
  );
  if (k) {
    e.preventDefault();
    action(k);
  }
}
async function initialize() {
  const { prefs, paths, recovery } = await api("init");
  Object.assign(S.prefs, prefs);
  refresh();
  if (S.prefs.scale !== 100) api("scale", S.prefs.scale / 100);
  for (const r of recovery) {
    if (
      await confirm(
        "Recover changes?",
        r.name + "\nOpen the unsaved copy from your previous session?",
        "Recover",
      )
    )
      await attempt(() => open(undefined, r));
    else await api("recover", { file: r.file });
  }
  for (const path of paths) await attempt(() => open(path));
}
function App() {
  const { active: d, busy, progress, prefs: p } = useStore();
  useEffect(() => {
    const off = bridge.watch((data) => {
      if (data.progress) patch(data);
      if (data.close)
        attempt(async () => {
          if (S.busy || S.modal || S.command)
            return toast("Finish or cancel the current task before closing.");
          for (const doc of [...S.docs]) if (!(await close(doc))) return;
          api("shutdown");
        });
    });
    const interval = setInterval(() => {
      for (const doc of S.docs) {
        position(doc);
        if (dirty(doc)) attempt(() => sync(doc));
      }
    }, 30000);
    window.addEventListener("keydown", key);
    window.addEventListener("unhandledrejection", (e) => {
      console.error(e.reason);
      toast(String(e.reason));
    });
    attempt(initialize);
    return () => {
      off();
      clearInterval(interval);
      window.removeEventListener("keydown", key);
    };
  }, []);
  useEffect(() => {
    document.documentElement.dir = p.lang === "ar" ? "rtl" : "ltr";
    document.documentElement.lang = p.lang;
    document.documentElement.dataset.theme = p.theme;
  }, [p.lang, p.theme]);
  return (
    <div
      className={[
        "app",
        p.mode,
        p.reduce ? "reduce" : "",
        p.readable ? "readable" : "",
        S.present ? "present" : "",
      ].join(" ")}
      onDragOver={(e) => {
        e.preventDefault();
        if (e.dataTransfer.types.includes("Files") && !S.drag)
          patch({ drag: true });
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) patch({ drag: false });
      }}
      onDrop={(e) => {
        e.preventDefault();
        patch({ drag: false });
        if (!e.dataTransfer.files.length || busy || S.modal) return;
        const files = Array.from(e.dataTransfer.files);
        attempt(async () => {
          const paths = await bridge.drop(files);
          if (!paths.length) throw Error("Unsupported file type.");
          for (const f of paths.filter((f) => /\.pdf$/i.test(f))) await open(f);
          const docs = paths.filter((f) => !/\.pdf$/i.test(f));
          if (docs.length) await importDoc(docs);
        });
      }}
    >
      <Title />
      <Tabs />
      {d ? (
        <>
          <Ribbon />
          <Reader key={d.id} />
        </>
      ) : (
        <Home />
      )}
      {S.modal && <Modal key={S.modal.id} m={S.modal} />}
      {S.command && <Command />}
      {S.message && (
        <div className="toast" role="status">
          {t(S.message)}
        </div>
      )}
      {S.drag && <div className="drop">{t("Drop files to open")}</div>}
      {busy && !S.modal && (
        <div className="veil">
          <div className="working" role="status">
            <i />
            <strong>{t(progress?.message || busy)}</strong>
            {progress?.total > 0 && (
              <>
                <progress value={progress.current} max={progress.total} />
                {progress.current} / {progress.total}
              {progress.current>0 && progress.current<progress.total && performance.now()-S.started>1200 &&
                <small> ≈ {Math.ceil((performance.now()-S.started)/1000*(progress.total-progress.current)/progress.current)} s {t("remaining")}</small>}
              </>
            )}
            <button
              className="outline"
              onClick={() => {
                patch({ cancelled: true });
                api("cancel");
              }}
            >
              {t("Cancel")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
