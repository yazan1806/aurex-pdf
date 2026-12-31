import React, { useEffect, useRef, useState, useLayoutEffect } from "react";
import { TextLayer } from "pdfjs-dist";
import {ObjectOverlay,ObjectPanel} from './Objects'
import {
  PanelsTopLeft,
  Files,
  Bookmark,
  Paperclip,
  Layers,
  MessageSquare,
  Search,
  X,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  ChevronUp,
  ChevronDown,
  Maximize,
  MoveHorizontal,
  PanelLeft,
  File,
  Rows2,
  Columns2,
  BookOpen,
  RotateCw,
  Check,
} from "lucide-react";
import {
  S,
  t,
  api,
  patch,
  toast,
  refresh,
  go,
  all,
  attempt,
  form,
  modify,
  reason,
  query,
  confirm,
  position,
} from "./state";
import { tools } from "./tools";
import { action, place, selectPanel, zoom } from "./actions";
import { Compare } from "./Compare";
import {Rulers,searchPage,exportAttachment,language} from "./reading"

function useWidth(ref) {
  const [size, set] = useState([800, 700]);
  useLayoutEffect(() => {
    const obs = new ResizeObserver(([e]) =>
      set([e.contentRect.width, e.contentRect.height]),
    );
    obs.observe(ref.current);
    return () => obs.disconnect();
  }, []);
  return size;
}
function coords(vp, rect) {
  const [x, y] = vp.convertToViewportPoint(rect[0], rect[1]),
    [a, b] = vp.convertToViewportPoint(rect[2], rect[3]);
  return {
    left: Math.min(x, a),
    top: Math.min(y, b),
    width: Math.abs(x - a),
    height: Math.abs(y - b),
  };
}
// Use one observer per scrolling surface. Distant pages retain only their
// layout slot so navigation can jump straight to any page without mounting
// thousands of canvas, text-layer and annotation components.
const pageWindows = new WeakMap<Element, {
  observer: IntersectionObserver;
  callbacks: Map<Element, (visible: boolean) => void>;
}>();
const pageMeasurements = new WeakMap<object, Map<string, number[]>>();

function watchPageSlot(slot: Element, callback: (visible: boolean) => void) {
  const root = slot.closest(".viewport,.thumbs");
  if (!root) return () => {};
  let window = pageWindows.get(root);
  if (!window) {
    const callbacks = new Map<Element, (visible: boolean) => void>();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries)
        callbacks.get(entry.target)?.(entry.isIntersecting);
    }, {root, rootMargin: "600px 0px"});
    window = {observer, callbacks};
    pageWindows.set(root, window);
  }
  const {observer, callbacks} = window;
  callbacks.set(slot, callback);
  observer.observe(slot);
  return () => {
    observer.unobserve(slot);
    callbacks.delete(slot);
    if (!callbacks.size) {
      observer.disconnect();
      pageWindows.delete(root);
    }
  };
}

function VirtualPage(props: any) {
  const {doc, index, width, scale, rotation = 0} = props;
  const slot = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(index === S.active.page);
  const [, measured] = useState(0);
  const large = doc.numPages > 64;
  useEffect(() => {
    if (large && slot.current) return watchPageSlot(slot.current, setNear);
  }, [large, doc]);
  if (!large) return <Page {...props}/>;
  let cache = pageMeasurements.get(doc);
  if (!cache) pageMeasurements.set(doc, cache = new Map());
  const key = index + ":" + rotation;
  const [w,h] = cache.get(key) || (rotation % 180 ? [S.active.h,S.active.w] : [S.active.w,S.active.h]);
  const dimensions = width ? [width, width * h / w] : [w * scale, h * scale];
  return <div ref={slot} className="page-slot" data-page={index}
    style={{width:dimensions[0],height:dimensions[1]}}>
    {near && <Page {...props} estimate={dimensions} onMeasure={(a,b) => {
      const previous = cache.get(key);
      if (previous?.[0] === a && previous?.[1] === b) return;
      cache.set(key,[a,b]);
      measured(n => n + 1);
    }}/>}
  </div>;
}
export function Page({
  doc,
  index,
  width = 0,
  plain = false,
  scale = 0,
  rotation = 0,
  thumb = false,
  estimate,
  onMeasure,
}: any) {
  const ref = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    text = useRef<HTMLDivElement>(null);
  const [visible, show] = useState(false),
    [size, set] = useState<any>(),
    [links, link] = useState([]),
    [error, fail] = useState("");
  const d = S.active,
    mode = !plain && S.mode;
  const [box, setBox] = useState(null),
    drag = useRef<any>(null);
  const hasHits = !plain && S.hitPages?.has(index) && S.results.length;
  useEffect(() => {
    const obs = new IntersectionObserver(([e]) => show(e.isIntersecting), {
      rootMargin: thumb ? "220px" : "650px 0px",
    });
    obs.observe(ref.current);
    return () => obs.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) {
      if (canvas.current) {
        canvas.current.width = 0;
        canvas.current.removeAttribute("data-rendered");
      }
      return;
    }
    let cancel = false,
      task: any,
      layer: any;
    const c = canvas.current,
      el = text.current;
    async function render() {
      const p = await doc.getPage(index + 1);
      if (cancel) return;
      const rot = (p.rotate + rotation) % 360,
        one = p.getViewport({ scale: 1, rotation: rot });
      const factor = scale || width / one.width;
      const vp = p.getViewport({ scale: factor, rotation: rot });
      onMeasure?.(one.width, one.height);
      set({ w: vp.width, h: vp.height, vp, p });
      if (!plain) {
        d.sizes ??= {};
        d.sizes[index] = [one.width, one.height];
        if (index === d.page) refresh();
      }
      const ratio = Math.min(
        devicePixelRatio * (thumb ? 1 : 1.28),
        Math.sqrt(15000000 / (vp.width * vp.height)),
        12000 / Math.max(vp.width, vp.height),
      );
      c.width = Math.ceil(vp.width * ratio);
      c.height = Math.ceil(vp.height * ratio);
      c.removeAttribute("data-rendered");
      task = p.render({
        canvas: c,
        viewport: vp,
        transform: [ratio, 0, 0, ratio, 0, 0],
        ...(d?.layers&&doc===d.pdf?{optionalContentConfigPromise:Promise.resolve(d.layers)}:{}),
      });
      await task.promise;
      if (cancel) return;
      c.dataset.rendered = "true";
      if (plain) return;
      el.replaceChildren();
      el.style.setProperty("--total-scale-factor", String(factor));
      layer = new TextLayer({
        textContentSource: p.streamTextContent(),
        container: el,
        viewport: vp,
      });
      await layer.render();
      if (cancel) return;
      d.languages??={};
      const lang=language(el.textContent.slice(0,3200));
      if(lang&&d.languages[index]!==lang){d.languages[index]=lang;if(index===d.page)refresh()}
      const anno = await p.getAnnotations();
      if (!cancel) link(anno.filter((a) => a.url || a.dest || a.fieldName));
    }
    render().catch((e) => {
      if (!cancel) fail(reason(e));
    });
    return () => {
      cancel = true;
      task?.cancel();
      layer?.cancel();
      el?.replaceChildren();
    };
  }, [doc, index, width, visible, scale, rotation,d?.layerVersion]);
  useEffect(() => {
    if (plain || !text.current) return;
    const highlight = () => {
      const el = text.current;
      if (!el) return;
      const layer = el.nextElementSibling as HTMLElement;
      layer.replaceChildren();
      if (!hasHits) return;
      const parent = el.getBoundingClientRect();
      const spans=[...el.querySelectorAll("span")].filter(s=>s.firstChild?.nodeType===Node.TEXT_NODE&&s.textContent.trim());
      for (const result of S.results.filter(r=>r.page===index)) {
        const hit=result.hit;
        for (const {span:i,start,end} of result.segments) {
          const span=spans[i];
          if(!span||end>span.firstChild.textContent.length)continue;
          const range = new Range();
          range.setStart(span.firstChild, start);
          range.setEnd(span.firstChild, end);
          const r = range.getBoundingClientRect(),
            mark = document.createElement("i");
          Object.assign(mark.style, {
            left: r.left - parent.left + "px",
            top: r.top - parent.top + "px",
            width: r.width + "px",
            height: r.height + "px",
          });
          if (
            S.results[S.match]?.page === index &&
            S.results[S.match]?.hit === hit
          )
            mark.className = "found";
          layer.append(mark);
        }
      }
      if (S.seekHit && layer.querySelector(".found")) {
        S.seekHit = false;
        requestAnimationFrame(() =>
          layer.querySelector(".found")?.scrollIntoView({ block: "center" }),
        );
      }
    };
    highlight();
    const obs = new MutationObserver(highlight);
    obs.observe(text.current, { childList: true });
    return () => obs.disconnect();
  }, [S.results, S.match, visible, scale, rotation]);
  const [w, h] = rotation % 180 ? [d.h, d.w] : [d.w, d.h];
  function point(e) {
    const r = ref.current.getBoundingClientRect();
    const u = e.clientX - r.left,
      v = e.clientY - r.top;
    const [x, y] = size.vp.convertToPdfPoint(u, v);
    const [x0, y0, x1, y1] = size.p.view;
    return {
      u,
      v,
      pt: [
        Math.max(0, Math.min(x1 - x0, x - x0)),
        Math.max(0, Math.min(y1 - y0, y1 - y)),
      ],
    };
  }
  function start(e) {
    if (!mode || mode === "objects" || !size || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { u, v, pt } = point(e);
    drag.current = {
      u,
      v,
      points: [pt],
      pixels: [[u, v]],
      x: e.clientX,
      y: e.clientY,
    };
  }
  function move(e) {
    const f = drag.current;
    if (!f || !mode) return;
    if (mode === "hand") {
      ref.current
        .closest(".viewport")
        .scrollBy(f.x - e.clientX, f.y - e.clientY);
      f.x = e.clientX;
      f.y = e.clientY;
      return;
    }
    const { u, v, pt } = point(e);
    f.points.push(pt);
    f.pixels.push([u, v]);
    setBox({
      left: Math.min(f.u, u),
      top: Math.min(f.v, v),
      width: Math.abs(f.u - u),
      height: Math.abs(f.v - v),
    });
  }
  function finish(e) {
    const f = drag.current;
    drag.current = null;
    setBox(null);
    if (!f || !mode || mode === "hand") return;
    let [x, y] = f.points[0],
      [a, b] = point(e).pt;
    if (Math.abs(x - a) < 2 && Math.abs(y - b) < 2) {
      if (
        [
          "crop",
          "redact",
          "highlight",
          "strike",
          "underline",
          "squiggly",
        ].includes(mode)
      )
        return toast("Drag to select an area.");
      a =
        x +
        (mode === "note"
          ? 16
          : mode === "check" || mode === "cross"
            ? 27
            : 165);
      b = y + (mode === "signature" || mode === "insertImage" ? 68 : 31);
    }
    d.page = index;
    d.navigationPage = index;
    attempt(() =>
      place(
        index,
        [Math.min(x, a), Math.min(y, b), Math.max(x, a), Math.max(y, b)],
        f.points,
      ),
    );
  }
  return (
    <div
      ref={ref}
      className={
        "sheet " + (mode ? "drawing " : "") + (mode === "hand" ? "pan" : "")
      }
      style={{
        width: width || size?.w || estimate?.[0] || w * scale,
        height: size?.h || estimate?.[1] || ((width || w * scale) * h) / w,
      }}
      data-page={index}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={() => {
        drag.current = null;
        setBox(null);
      }}
    >
      <canvas ref={canvas} aria-label={t("Page") + " " + (index + 1)} />
      {S.rulers && mode!=="objects" && size && !plain && visible && <Rulers size={size}/>}
      {mode==='objects' && size && visible && <ObjectOverlay index={index} size={size}/>}
      {error && <div role="alert">{error}</div>}
      {!plain && (
        <>
          <div
            className={"textLayer " + (!d.canCopy ? "restricted" : "")}
            ref={text}
          />
          <div className="marks" aria-hidden />
          {size &&
            !mode &&
            links.map((a: any, i) => (
              <button
                key={i}
                className={"pdf-link " + (a.fieldName ? "field" : "")}
                title={a.fieldName || a.url || "Go to link"}
                aria-label={a.fieldName || a.url || "Go to link"}
                style={coords(size.vp, a.rect)}
                onClick={() =>
                  attempt(async () => {
                    if (a.fieldName) {
                      const [x, y] = a.rect;
                      return place(
                        index,
                        [],
                        [[x - size.p.view[0] + 1, size.p.view[3] - y - 1]],
                        "fill",
                      );
                    }
                    if (a.url) return api("link", a.url);
                    const dest =
                      typeof a.dest === "string"
                        ? await doc.getDestination(a.dest)
                        : a.dest;
                    if (dest)
                      go(
                        typeof dest[0] === "number"
                          ? dest[0]
                          : await doc.getPageIndex(dest[0]),
                      );
                  })
                }
              />
            ))}
          {box &&
            (["ink", "polygon"].includes(mode) ? (
              <svg className="stroke">
                <polyline
                  points={drag.current.pixels.join(" ")}
                  stroke="#195cdc"
                  fill="none"
                  strokeWidth="2"
                />
              </svg>
            ) : (
              <div className="box" style={box} />
            ))}
        </>
      )}
    </div>
  );
}
function Find() {
  const [query, set] = useState(S.search || ""),
    [loading, load] = useState(false),
    ref = useRef(0);
  useEffect(
    () => () => {
      ref.current++;
    },
    [],
  );
  async function search() {
    const token = ++ref.current,
      results = [],
      d = S.active;
    patch({
      search: query,
      results: [],
      match: 0,
      hitPages: new Set(),
      seekHit: true,
    });
    if (!query.trim()) return;
    load(true);
    try {
      for (let i = 0; i < d.pdf.numPages; i++) {
        const c = await (await d.pdf.getPage(i + 1)).getTextContent();
        if (token !== ref.current) return;
        let hit = 0;
          for (const match of searchPage(c.items,query)) {
            S.hitPages.add(i);
            results.push({
              page: i,
              hit: hit++,
              ...match,
            });
            if (results.length === 1) go(i);
          }
        if (i % 20 === 0) patch({ results: results.slice() });
      }
      patch({ results });
    } finally {
      if (token === ref.current) load(false);
    }
  }
  const jump = (i) => {
    const n = (i + S.results.length) % S.results.length;
    S.match = n;
    S.seekHit = true;
    go(S.results[n].page);
  };
  return (
    <div className="finder">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          attempt(search);
        }}
      >
        <input
          id="search"
          aria-label="Search document"
          placeholder={t("Find")}
          value={query}
          onChange={(e) => set(e.target.value)}
        />
        <button title={t("Find")}>
          <Search />
        </button>
      </form>
      {["case", "word"].map((k) => (
        <label key={k}>
          <input
            type="checkbox"
            checked={!!S[k]}
            onChange={(e) => patch({ [k]: e.target.checked })}
          />
          {t(k === "case" ? "Match case" : "Whole word")}
        </label>
      ))}
      <div className="line">
        <small role="status" aria-live="polite">
          {loading
            ? "Searching…"
            : (S.results.length ? S.match + 1 + " / " : "") + S.results.length}
        </small>
        {S.results.length > 0 && (
          <>
            <button title="Previous result" onClick={() => jump(S.match - 1)}>
              <ChevronUp />
            </button>
            <button title="Next result" onClick={() => jump(S.match + 1)}>
              <ChevronDown />
            </button>
          </>
        )}
      </div>
      {S.results.map((r, i) => (
        <button
          key={i}
          className={S.match === i ? "chosen" : ""}
          onClick={() => jump(i)}
        >
          <b>
            {t("Page")} {r.page + 1}
          </b>
          {r.snippet}
        </button>
      ))}
    </div>
  );
}
const panels: any = {
  Pages: Files,
  Bookmarks: Bookmark,
  Attachments: Paperclip,
  Layers,
  Comments: MessageSquare,
  Search,
};
function Sidebar() {
  const d = S.active,
    data = S.sideData,
    [filter, set] = useState(""),
    [status,selectStatus]=useState("All comments"),
    [sort, order] = useState(false);
  async function comment(a) {
    go(a.page);
    const v = await form(
      "Comment",
      [
        ["op", "Action", ["Edit", "Reply", a.resolved ? "Reopen" : "Resolve", "Delete"]],
        ["text", "Message", "area", a.content],
      ],
      a.title + " • " + a.creationDate,
    );
    if (!v) return;
    const action = {
      Edit: "editComment",
      Reply: "note",
      Resolve: "resolve",
      Reopen: "reopenComment",
      Delete: "deleteComment",
    }[v.op];
    if (
      v.op === "Delete" &&
      !(await confirm("Delete comment?", a.content, "Delete"))
    )
      return;
    if (v.op === "Reply" && v.text === a.content) {
      const reply = await form("Reply", [["text", "Message", "area", "", true]], "", "Reply");
      if (!reply) return;
      v.text = reply.text;
    }
    await modify({ ...a, action, text: v.text, replyTo: a.xref }, v.op);
    await selectPanel("Comments");
  }
  const { panel } = S;
  return (
    <>
      <nav className="rail">
        {Object.entries(panels).map(([k, Icon]: any) => (
          <button
            title={t(k)}
            aria-label={t(k)}
            key={k}
            className={panel === k ? "chosen" : ""}
            onClick={() => attempt(() => selectPanel(panel === k ? "" : k))}
          >
            <Icon />
          </button>
        ))}
      </nav>
      {panel && (
        <aside className="sidebar">
          <header>
            <b>{t(panel)}</b>
            <button title={t("Close")} onClick={() => patch({ panel: "" })}>
              <X />
            </button>
          </header>
          {panel === "Search" ? (
            <Find />
          ) : panel === "Pages" ? (
            <div className="thumbs">
              {all().map((i) => (
                <button
                  key={i}
                  data-page={i}
                  aria-label={t("Page") + " " + (i + 1)}
                  aria-current={i === d.page ? "page" : undefined}
                  onClick={() => go(i)}
                  className={i === d.page ? "current" : ""}
                >
                  <VirtualPage doc={d.pdf} index={i} width={110} plain thumb />
                  {i + 1}
                </button>
              ))}
            </div>
          ) : (
            <div className="panel-list">
              {panel === "Bookmarks" && (
                <>
                  <button onClick={() => action("bookmark")}>
                    + {t("Bookmark")}
                  </button>
                  {data?.toc?.map(([l, x, p], i) => (
                    <button
                      style={{ paddingInlineStart: l * 8 }}
                      key={i}
                      onClick={() => go(p - 1)}
                    >
                      {x}
                    </button>
                  ))}
                </>
              )}
              {panel === "Comments" && Array.isArray(data) && (
                <>
                  <input
                    aria-label={t("Filter comments")}
                    placeholder={t("Search")}
                    value={filter}
                    onChange={(e) => set(e.target.value)}
                  />
                  <select aria-label={t("Status")} value={status} onChange={e=>selectStatus(e.target.value)}>
                    {["All comments","Open comments","Resolved"].map(x=><option value={x} key={x}>{t(x)}</option>)}
                  </select>
                  <button onClick={() => order(!sort)}>
                    {t(sort ? "By author" : "By page")} ↕
                  </button>
                  {[...data]
                    .filter(a=>status==="All comments"||a.resolved===(status==="Resolved"))
                    .filter((a) =>
                      (a.type + a.title + a.content)
                        .toLowerCase()
                        .includes(filter.toLowerCase()),
                    )
                    .sort((a, b) =>
                      sort ? a.title.localeCompare(b.title) : a.page - b.page,
                    )
                    .map((a) => (
                      <button
                        key={a.xref}
                        onClick={() => attempt(() => comment(a))}
                      >
                        {a.replyTo?"↳ ":""}{a.resolved ? "✓ " : ""}
                        {a.page + 1} · {a.title} · {a.type}
                        <br />
                        {a.content}
                      </button>
                    ))}
                </>
              )}
              {panel === "Attachments" &&
                data?.attachments?.map((a) => <button key={a} title={t("Export attachment")} onClick={()=>attempt(()=>exportAttachment(a))}>{a} ↓ ZIP</button>)}
              {panel === "Layers" &&
                Object.entries(data?.layers || {}).map(([id,a]:any) => (
                  <button key={id} aria-pressed={a.visible} onClick={()=>{
                    d.layers.setVisibility(id,!a.visible);
                    d.layerVersion=(d.layerVersion||0)+1;refresh()
                  }}>{a.name} · {t(a.visible ? "On" : "Off")}</button>
                ))}
              {data &&
                !(
                  data.length ||
                  (data.toc?.length && panel === "Bookmarks") ||
                  (data.attachments?.length && panel === "Attachments") ||
                  (Object.keys(data.layers || {}).length && panel === "Layers")
                ) && <small>{t("No results")}</small>}
            </div>
          )}
        </aside>
      )}
    </>
  );
}
function Grid() {
  const d = S.active,
    [width, set] = useState(164),
    drag = useRef<number[]>([]);
  async function reorder(group:number[],at:number){
    if(!group.length)return;
    const keep=all().filter(n=>!group.includes(n));
    const start=Math.min(Math.max(0,at),keep.length);
    keep.splice(start,0,...group);
    if(keep.every((n,i)=>n===i))return;
    if(await modify({action:"order",pages:keep},"Reorder")){
      patch({selected:group.map((_,i)=>start+i)});go(start)
    }
  }
  function choose(i, e) {
    const indices = e.shiftKey
      ? all().slice(Math.min(i, d.page), Math.max(i, d.page) + 1)
      : e.ctrlKey
        ? S.selected.includes(i)
          ? S.selected.filter((j) => j !== i)
          : [...S.selected, i]
        : [i];
    d.page = i;
    patch({ selected: indices.sort((a, b) => a - b) });
  }
  return (
    <section className="organizer">
      <header>
        <strong>{t("Organize pages")}</strong>
        {S.selected.length} {t("selected")}
        <button className="outline" disabled={!S.selected.length} onClick={()=>attempt(async()=>{
          const v=await form("Move pages",[["at","First position","number",1,true]],"Selected pages will stay together.","Move");
          if(v){if(!Number.isInteger(v.at)||v.at<1||v.at>d.pdf.numPages-S.selected.length+1)throw Error("Invalid first position.");await reorder(S.selected,v.at-1)}
        })}>{t("Move pages")}</button>
        {S.docs.length>1&&<button className="outline" onClick={()=>action("transfer")}>{t("Copy to tab")}</button>}
        <input
          aria-label="Thumbnail width"
          type="range"
          min={90}
          max={320}
          value={width}
          onChange={(e) => set(+e.target.value)}
        />
        <button
          className="outline"
          onClick={() => {
            patch({ grid: false, selected: [] });
            go(d.page);
          }}
        >
          {t("Done")}
        </button>
      </header>
      <div
        className="viewport cards"
        style={{
          gridTemplateColumns:
            "repeat(auto-fill,minmax(" + (width + 28) + "px,1fr))",
        }}
      >
        {all().map((i) => (
          <button
            key={i}
            draggable
            data-page={i}
            onDragStart={(e) => {
              drag.current = S.selected.includes(i)?S.selected:[i];
              e.dataTransfer.setData("application/x-aurex-pages", JSON.stringify({id:d.id,pages:drag.current}));
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              if (e.dataTransfer.files.length) return;
              e.preventDefault();
              if (!e.dataTransfer.types.includes("application/x-aurex-pages")||drag.current.includes(i))return;
              e.stopPropagation();
              attempt(()=>reorder(drag.current,i));
            }}
            className={S.selected.includes(i) ? "current" : ""}
            onClick={(e) => choose(i, e)}
            onDoubleClick={() => {
              patch({ grid: false });
              go(i);
            }}
          >
            <VirtualPage doc={d.pdf} index={i} width={width} plain thumb />
            {i + 1}
          </button>
        ))}
      </div>
    </section>
  );
}
function Viewer() {
  const d = S.active,
    view = useRef<HTMLDivElement>(null),
    [w, h] = useWidth(view);
  const two = ["Book", "Two pages"].includes(d.view),
    single = d.view === "Single";
  const [pw, ph] = d.rotation % 180 ? [d.h, d.w] : [d.w, d.h];
  const fitW = (w - (two ? 64 : 48)) / (two ? 2 : 1) / pw,
    fitH = (h - 36) / ph;
  const scale = Math.max(
    0.1333,
    d.fit === "Fit width"
      ? fitW
      : d.fit === "Fit height"
        ? fitH
        : d.fit === "Fit page"
          ? Math.min(fitH, fitW)
          : (d.zoom * 4) / 3,
  );
  useLayoutEffect(() => {
    d.zoom = scale * 0.75;
    go(d.page);
  }, [scale, two, single]);
  useEffect(() => {
    const el = view.current;
    const visible = new Set<HTMLElement>();
    let frame = 0;
    const selectVisible = () => {
      frame = 0;
      if (single || S.active !== d || d.navigationPage != null) return;
      const bounds = el.getBoundingClientRect();
      const focus = bounds.top + el.clientHeight * 0.25;
      let candidate: number | undefined;
      let best = Infinity;
      const atEnd = el.scrollHeight > el.clientHeight &&
        el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
      for (const sheet of visible) {
        const rect = sheet.getBoundingClientRect();
        if (rect.bottom <= bounds.top || rect.top >= bounds.bottom) continue;
        const index = Number(sheet.dataset.page);
        const point = atEnd ? bounds.bottom - 16 : focus;
        const distance = Math.max(rect.top - point, point - rect.bottom, 0);
        if (distance < best || (distance === best && index === d.page)) {
          best = distance;
          candidate = index;
        }
      }
      if (candidate == null || candidate === d.page) return;
      d.page = candidate;
      refresh();
      document
        .querySelector<HTMLElement>('.thumbs button[data-page="' + candidate + '"]')
        ?.scrollIntoView({ block: "nearest" });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(selectVisible);
    };
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const sheet = entry.target as HTMLElement;
          if (entry.isIntersecting) visible.add(sheet);
          else visible.delete(sheet);
        }
        schedule();
      },
      { root: el },
    );
    el.querySelectorAll(".stack > .sheet,.stack > .page-slot").forEach((x) => obs.observe(x));
    el.addEventListener("scroll", schedule);
    return () => {
      obs.disconnect();
      el.removeEventListener("scroll", schedule);
      cancelAnimationFrame(frame);
    };
  }, [single, two, d.pdf, w, h]);
  return (
    <div
      className="viewport"
      ref={view}
      tabIndex={0}
      dir="ltr"
      onCopy={(e) => {
        if (!d.canCopy) e.preventDefault();
      }}
      onWheel={(e) => {
        if (e.ctrlKey) zoom(d.zoom * (e.deltaY > 0 ? 0.92 : 1.08));
        else d.navigationPage = undefined;
      }}
      onPointerDownCapture={(e) => {
        const sheet = (e.target as HTMLElement).closest<HTMLElement>(".sheet");
        if (!sheet || S.mode === "hand" || e.pointerType === "touch") {
          d.navigationPage = undefined;
        } else {
          const index = Number(sheet.dataset.page);
          d.navigationPage = index;
          if (d.page !== index) {
            d.page = index;
            refresh();
          }
        }
      }}
      onKeyDown={(e) => {
        if ([" ", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key))
          d.navigationPage = undefined;
      }}
    >
      <div className={"stack " + (two ? "spread" : "")}>
        {d.view === "Book" && <div />}
        {(single ? [d.page] : all()).map((i) => (
          <VirtualPage
            key={i}
            doc={d.pdf}
            index={i}
            scale={scale}
            rotation={d.rotation}
          />
        ))}
      </div>
    </div>
  );
}
function Status() {
  const d = S.active;
  const [w, h] = d.sizes?.[d.page] || [d.w, d.h];
  const number = (title, val, fn) => (
    <input
      key={title + val}
      title={title}
      aria-label={title}
      defaultValue={val}
      onFocus={(e) => e.target.select()}
      onBlur={(e) => fn(parseFloat(e.target.value))}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
  return (
    <footer className="status">
      <button
        title="Previous page"
        disabled={!d.page}
        onClick={() => go(d.page - 1)}
      >
        <ChevronLeft />
      </button>
      {number(t("Page"), d.page + 1, (n) => go(Math.floor(n) - 1))} /{" "}
      {d.pdf.numPages}
      <button
        title="Next page"
        disabled={d.page + 1 === d.pdf.numPages}
        onClick={() => go(d.page + 1)}
      >
        <ChevronRight />
      </button>
      <span className="dims">
        {Math.round((w * 25.4) / 72)} × {Math.round((h * 25.4) / 72)} mm
        {d.languages?.[d.page]&&" · "+d.languages[d.page].toUpperCase()}
      </span>
      <div className="spacer" />
      {["single", "scroll", "two", "book", "fit", "wide", "out"].map((k) => {
        const [label, I] = tools[k];
        return (
          <button
            key={k}
            className={d.view === label || d.fit === label ? "chosen" : ""}
            title={t(label)}
            onClick={() => action(k)}
          >
            <I />
          </button>
        );
      })}
      <input
        aria-label="Zoom"
        type="range"
        min={-1}
        max={Math.log10(64)}
        step=".01"
        value={Math.log10(d.zoom)}
        onChange={(e) => zoom(10 ** +e.target.value)}
      />
      <button title="Zoom in" onClick={() => action("in")}>
        <Plus />
      </button>
      {number("Zoom percentage", Math.round(d.zoom * 100) + "%", (n) =>
        zoom((n || 100) / 100),
      )}
    </footer>
  );
}
export function Reader() {
  const mode = S.mode;
  return (
    <>
      <main className="reader">
        {S.compare ? (
          <Compare Page={Page} />
        ) : S.grid ? (
          <Grid />
        ) : (
          <>
            <Sidebar />
            <Viewer />
            {mode==='objects' ? <ObjectPanel/> : mode && mode !== "hand" && (
              <aside className="context">
                <header>
                  <strong>{t(tools[mode][0])}</strong>
                  <button
                    title="Cancel tool"
                    onClick={() => patch({ mode: "" })}
                  >
                    <X />
                  </button>
                </header>
                <p>
                  {t(
                    ["edit", "fields", "image", "fill", "eraser"].includes(mode)
                      ? "Click the object on the page to edit it."
                      : "Drag a box on the page to set its position and size.",
                  )}
                </p>
                <button className="outline" onClick={()=>action("positionTool")}>{t("Set position")}</button>
                <small>Ctrl + Enter · {t("Press Escape to cancel.")}</small>
              </aside>
            )}
          </>
        )}
      </main>
      {!S.compare && <Status />}
    </>
  );
}
