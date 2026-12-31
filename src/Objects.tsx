import React, { useRef, useState } from "react";
import {
  AlignHorizontalJustifyStart,
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignVerticalJustifyStart,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignHorizontalDistributeCenter,
  AlignVerticalDistributeCenter,
  X,
  Ruler,
  Magnet,
  CopyPlus,
  Trash2,
  Group,
  Ungroup,
  ArrowUpToLine,
  ArrowDownToLine,
  Check,
  RotateCcw,
  TextCursorInput,
  Lock,
  LockOpen,
} from "lucide-react";
import {
  S,
  query,
  patch,
  form,
  confirm,
  attempt,
  go,
  modify,
  info,
  t,
  refresh,
  toast,
  current,
} from "./state";
import "./objects.css";

type Rect = [number, number, number, number];
type Item = {
  id: number;
  rect: Rect;
  kind: string;
  text?: string;
  size?: number;
  font?: string;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  rtl?: boolean;
  group: number;
  stack: boolean;
};
type Change = {
  id: number;
  rect?: Rect;
  style?: any;
  group?: number;
  duplicate?: boolean;
  delete?: boolean;
  stack?: string;
};
type Model = {
  items: Item[];
  source: string;
  page: number;
  width: number;
  height: number;
  selection: number[];
  edits: Record<number, Change>;
  snap: boolean;
  rulers: boolean;
  lock: boolean;
  guide: number[];
};
const model = (): Model => S.objectModel;
const change = (data: Partial<Model>) => {
  Object.assign(model(), data);
  refresh();
};
const getRect = (item: Item): Rect => model().edits[item.id]?.rect || item.rect;
const group = (item: Item) => model().edits[item.id]?.group ?? item.group;
const selected = () =>
  model().items.filter((item) => model().selection.includes(item.id));
const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(v, hi));
function union(rects: Rect[]): Rect {
  return [
    Math.min(...rects.map((r) => r[0])),
    Math.min(...rects.map((r) => r[1])),
    Math.max(...rects.map((r) => r[2])),
    Math.max(...rects.map((r) => r[3])),
  ];
}
const fmt = (v: number) => Number(v.toFixed(2));
function setEdits(
  items: Item[],
  fn: (item: Item, index: number) => Partial<Change>,
) {
  const edits = { ...model().edits };
  items.forEach((item, index) => {
    edits[item.id] = { id: item.id, ...edits[item.id], ...fn(item, index) };
  });
  change({ edits });
}
function select(item: Item, append: boolean) {
  const m = model();
  const ids = group(item)
    ? m.items.filter((x) => group(x) === group(item)).map((o) => o.id)
    : [item.id];
  const on = m.selection.includes(item.id);
  change({
    selection: !append
      ? ids
      : on
        ? m.selection.filter((id) => !ids.includes(id))
        : [...new Set([...m.selection, ...ids])],
  });
}
export async function openObjects() {
  const d = S.active;
  if (!d) return;
  const page = d.page,
    source = current(d).src;
  const out = await query("inspectObjects", { page }, d);
  if (d !== S.active || current(d).src !== source) return;
  if (!out.items.length)
    return info("Edit objects", "No supported graphics or text on this page.");
  patch({
    mode: "objects",
    tab: "Edit",
    compare: null,
    grid: false,
    objectModel: {
      ...out,
      page,
      source,
      edits: {},
      selection: [],
      snap: true,
      rulers: true,
      lock: false,
      guide: [],
    },
  });
  go(page);
}
function anchors(r: Rect, axis: number) {
  return [r[axis], (r[axis] + r[axis + 2]) / 2, r[axis + 2]];
}
function snap(r: Rect, axis: number, edge: number) {
  const m = model();
  const others = m.items.filter((o) => !m.selection.includes(o.id));
  const pts = [
    0,
    (axis ? m.height : m.width) / 2,
    axis ? m.height : m.width,
    ...others.flatMap((o) => anchors(getRect(o), axis)),
  ];
  let delta = Infinity,
    guide = NaN;
  for (const value of edge === -1 ? anchors(r, axis) : [r[edge]])
    for (const target of pts) {
      if (Math.abs(target - value) < Math.abs(delta)) {
        guide = target;
        delta = target - value;
      }
    }
  if (!Number.isFinite(delta) || Math.abs(delta) > 3) return [0, NaN];
  return [delta, guide];
}
function transform(
  items: Item[],
  rects: Rect[],
  dx: number,
  dy: number,
  handle: string,
  snapping: boolean,
) {
  const m = model();
  const box = union(rects);
  const w = box[2] - box[0],
    h = box[3] - box[1];
  const r = box.slice() as Rect;
  const x: number = handle.includes("w") ? 0 : handle.includes("e") ? 2 : -1;
  const y: number = handle.includes("n") ? 1 : handle.includes("s") ? 3 : -1;
  if (handle) {
    if (x >= 0) r[x] += dx;
    if (y >= 0) r[y] += dy;
  } else {
    r[0] += dx;
    r[1] += dy;
    r[2] += dx;
    r[3] += dy;
  }
  m.guide = [NaN, NaN];
  if (snapping && m.snap) {
    for (const [axis, edge] of [
      [0, x],
      [1, y],
    ]) {
      if (handle && edge < 0) continue;
      const [distance, guide] = snap(r, axis, edge);
      m.guide[axis] = guide;
      if (edge < 0) {
        r[axis] += distance;
        r[axis + 2] += distance;
      } else r[edge] += distance;
    }
  }
  if (!handle) {
    r[0] = clamp(r[0], 0, m.width - w);
    r[1] = clamp(r[1], 0, m.height - h);
    r[2] = r[0] + w;
    r[3] = r[1] + h;
  } else {
    if (x === 0) r[0] = clamp(r[0], 0, r[2] - 1);
    if (x === 2) r[2] = clamp(r[2], r[0] + 1, m.width);
    if (y === 1) r[1] = clamp(r[1], 0, r[3] - 1);
    if (y === 3) r[3] = clamp(r[3], r[1] + 1, m.height);
    if (m.lock && x >= 0 && y >= 0) {
      const s = Math.min((r[2] - r[0]) / w, (r[3] - r[1]) / h);
      r[x] = r[2 - x] + (x === 0 ? -1 : 1) * w * s;
      r[y] = r[4 - y] + (y === 1 ? -1 : 1) * h * s;
    }
  }
  mapBox(items, rects, box, r);
}
function mapBox(items: Item[], rects: Rect[], from: Rect, to: Rect) {
  setEdits(items, (_, i) => ({
    rect: rects[i].map((p, j) => {
      const a = j % 2;
      return (
        to[a] + ((p - from[a]) * (to[a + 2] - to[a])) / (from[a + 2] - from[a])
      );
    }) as Rect,
  }));
}
function align(axis: number, which: number) {
  const items = selected().sort((a, b) => getRect(a)[axis] - getRect(b)[axis]);
  const outer = union(items.map(getRect));
  const target = anchors(outer, axis)[which];
  const sizes = items.map((o) => getRect(o)[axis + 2] - getRect(o)[axis]);
  const gap =
    (outer[axis + 2] - outer[axis] - sizes.reduce((a, b) => a + b, 0)) /
    (items.length - 1);
  let pos = outer[axis];
  setEdits(items, (item, i) => {
    const rect = getRect(item).slice() as Rect;
    const delta =
      which === 3 ? pos - rect[axis] : target - anchors(rect, axis)[which];
    rect[axis] += delta;
    rect[axis + 2] += delta;
    pos += sizes[i] + gap;
    return { rect };
  });
}
async function reflow(o: Item) {
  const prev = model().edits[o.id]?.style;
  const fonts = [
    "Arial",
    "Times New Roman",
    "Courier New",
    "Segoe UI",
    "Calibri",
    "Georgia",
    "Segoe Script",
    "Segoe Print",
    "Helvetica",
    "Times",
    "Courier",
  ];
  const font =
    fonts.find((f) =>
      o.font?.replaceAll(" ", "").includes(f.replaceAll(" ", "")),
    ) || (o.font?.includes("NimbusRoman") ? "Times" : o.font?.includes("NimbusSans") ? "Helvetica" : o.font?.includes("NimbusMono") ? "Courier" : fonts[0]);
  const v = await form(
    "Edit paragraph",
    [
      [
        "text",
        "Text",
        "area",
        prev?.text ?? o.text?.replace(/ *\n */g, " "),
        true,
      ],
      ["font", "Font", fonts, prev?.font || font],
      ["size", "Font size", "number", prev?.size ?? o.size, true],
      ["lineHeight", "Line spacing", "number", prev?.lineHeight ?? 1.15, true],
      ["spacing", "Character spacing (pt)", "number", prev?.spacing ?? 0],
      [
        "paragraphGap",
        "Paragraph spacing (pt)",
        "number",
        prev?.paragraphGap ?? 0,
      ],
      [
        "align",
        "Alignment",
        ["left", "center", "right", "justify"],
        prev?.align || (o.rtl?"right":"left"),
      ],
      ["direction","Text direction",["auto","ltr","rtl"],prev?.direction||"auto"],
      ["color", "Color", "color", prev?.color || o.color],
      [
        "background",
        "Background color",
        "color",
        prev?.background || "#fff3b5",
      ],
      ["fill", "Fill background", "check", !!prev?.background],
      ...["bold", "italic", "underline", "strike","superscript","subscript"].map((k) => [
        k,
        k[0].toUpperCase() + k.slice(1),
        "check",
        prev?.[k] ?? o[k],
      ]),
    ],
    "Original font • " +
      o.font +
      ". Choose a matching font or local substitute. Text can shrink to fit. Check extracted text before applying. For complex scripts and raised or lowered text, choose a Windows font and zero character spacing.",
    "Apply",
    { wide: true },
  );
  if (v)
    setEdits([o], () => ({
      style: { ...v, background: v.fill ? v.background : undefined },
      stack: undefined,
      delete: false,
    }));
}
async function commit() {
  const m = model(),
    changes = Object.values(m.edits);
  if (!changes.length) return;
  if (current()?.src !== m.source)
    throw Error("The document has changed. Select the objects again.");
  if (
    changes.some((c) => c.delete) &&
    !(await confirm(
      "Delete",
      "Remove the selected objects? This does not redact sensitive information.",
      "Delete",
    ))
  )
    return;
  S.active.page = m.page;
  const output = await modify(
    { action: "applyObjects", page: m.page, changes },
    "Edit objects",
  );
  if (output) {
    patch({ objectModel: null });
    if (output.result.minScale < 0.995)
      toast(
        "Paragraph resized to " +
          Math.round(output.result.minScale * 100) +
          "% to fit.",
      );
  }
}
function keyboard(e: React.KeyboardEvent) {
  if ((e.target as HTMLElement).matches("input,textarea,select")) return;
  const items = selected();
  if (e.ctrlKey && e.key === "Enter") {
    e.preventDefault();
    e.stopPropagation();
    attempt(commit);
    return;
  }
  if (!items.length) return;
  if (e.key === "Delete") {
    e.preventDefault();
    e.stopPropagation();
    setEdits(items, () => ({ delete: true }));
    return;
  }
  if (!e.key.startsWith("Arrow")) return;
  e.preventDefault();
  e.stopPropagation();
  const amount = e.shiftKey ? 10 : 1;
  transform(
    items,
    items.map(getRect),
    e.key === "ArrowLeft" ? -amount : e.key === "ArrowRight" ? amount : 0,
    e.key === "ArrowUp" ? -amount : e.key === "ArrowDown" ? amount : 0,
    "",
    false,
  );
}

export function ObjectOverlay({ index, size }: any) {
  const drag = useRef<any>(null);
  const m = model();
  if (!m || m.page !== index) return null;
  const [x0, , , y1] = size.p.view,
    vp = size.vp;
  function point(x, y) {
    return vp.convertToViewportPoint(x + x0, y1 - y);
  }
  function box(r: Rect) {
    const [x, y] = point(r[0], r[1]),
      [a, b] = point(r[2], r[3]);
    return {
      left: Math.min(x, a),
      top: Math.min(y, b),
      width: Math.max(3, Math.abs(a - x)),
      height: Math.max(3, Math.abs(b - y)),
    };
  }
  function start(e, item: Item | null, handle = "") {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (item && (e.shiftKey || e.ctrlKey)) {
      select(item, true);
      return;
    }
    if (item && !m.selection.includes(item.id)) select(item, false);
    e.currentTarget.focus({ preventScroll: true });
    const items = selected();
    if (!items.length) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      handle,
      items,
      x: e.clientX,
      y: e.clientY,
      rects: items.map(getRect),
    };
  }
  function move(e) {
    const f = drag.current;
    if (!f) return;
    e.stopPropagation();
    if (!f.moved && Math.hypot(e.clientX - f.x, e.clientY - f.y) < 2) return;
    f.moved = true;
    const [x, y] = vp.convertToPdfPoint(e.clientX, e.clientY),
      [a, b] = vp.convertToPdfPoint(f.x, f.y);
    transform(f.items, f.rects, x - a, b - y, f.handle, !e.altKey);
  }
  function end(e) {
    e.stopPropagation();
    drag.current = null;
    change({ guide: [] });
  }
  const items = selected();
  const area = items.length ? union(items.map(getRect)) : null;
  const scale = vp.width / (vp.rotation % 180 ? m.height : m.width);
  const step =
    scale > 2 ? 25 : scale > 1 ? 50 : Math.ceil(60 / scale / 100) * 100;
  const rotated = vp.rotation % 180;
  return (
    <div
      className="obj-overlay"
      onKeyDown={keyboard}
      onPointerDown={(e) => {
        e.stopPropagation();
        change({ selection: [] });
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      {m.rulers && (
        <>
          {[0, 1].map((axis) => (
            <div
              key={axis}
              className={axis ? "obj-scale y" : "obj-scale x"}
              style={{
                backgroundSize: axis
                  ? "100% " + (step * scale) / 5 + "px"
                  : (step * scale) / 5 + "px 100%",
              }}
            >
              {Array.from(
                {
                  length:
                    Math.floor((axis ? vp.height : vp.width) / scale / step) +
                    1,
                },
                (_, i) => (
                  <span
                    key={i}
                    style={
                      axis
                        ? { top: i * step * scale }
                        : { left: i * step * scale }
                    }
                  >
                    {i * step}
                  </span>
                ),
              )}
            </div>
          ))}
        </>
      )}
      {m.items.map((item) => {
        const active = m.selection.includes(item.id),
          ed = m.edits[item.id],
          label =
            t(item.kind) +
            " " +
            (item.id + 1) +
            (item.text ? " · " + item.text.slice(0, 40) : "");
        return (
          <button
            key={item.id}
            className={
              "obj-box" +
              (active ? " active" : "") +
              (ed ? " changed" : "") +
              (ed?.delete ? " removed" : "")
            }
            style={{ ...box(getRect(item)), zIndex: 1 }}
            aria-label={label}
            title={label}
            aria-pressed={active}
            onPointerDown={(e) => start(e, item)}
            onClick={(e) => {
              if (!e.detail) select(item, e.ctrlKey || e.shiftKey);
            }}
            onDoubleClick={() =>
              item.kind === "Text" && attempt(() => reflow(item))
            }
          />
        );
      })}
      {area && (
        <div className="obj-selection" style={box(area)}>
          {["nw", "n", "ne", "e", "se", "s", "sw", "w"]
            .filter(
              (h) =>
                (!m.lock && Math.min(box(area).width, box(area).height) > 34) ||
                h.length === 2,
            )
            .map((h) => {
              const [x, y] = point(
                h.includes("w")
                  ? area[0]
                  : h.includes("e")
                    ? area[2]
                    : (area[0] + area[2]) / 2,
                h.includes("n")
                  ? area[1]
                  : h.includes("s")
                    ? area[3]
                    : (area[1] + area[3]) / 2,
              );
              const { left, top, width, height } = box(area);
              const dirs = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
              const direction = dirs[(dirs.indexOf(h) + vp.rotation / 45) % 8];
              return (
                <div
                  className="obj-handle"
                  data-handle={h}
                  key={h}
                  style={{
                    left: x - left + (width < 20 ? (x > left ? 5 : -5) : 0),
                    top: y - top + (height < 20 ? (y > top ? 5 : -5) : 0),
                    cursor: direction + "-resize",
                  }}
                  onPointerDown={(e) => start(e, null, h)}
                />
              );
            })}
        </div>
      )}
      {m.guide.map((v, axis) => {
        if (!Number.isFinite(v)) return null;
        const [x, y] = point(axis ? 0 : v, axis ? v : 0);
        return (
          <div
            key={axis}
            className="obj-guide"
            style={
              Boolean(axis) !== Boolean(rotated)
                ? { left: 0, right: 0, top: y, height: 1 }
                : { top: 0, bottom: 0, left: x, width: 1 }
            }
          />
        );
      })}
    </div>
  );
}

function Coordinate({ label, value, commitValue }) {
  const [edit, set] = useState(null);
  return (
    <label>
      {t(label)}
      <input
        type="number"
        step="any"
        value={edit ?? fmt(value)}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={() => {
          if (edit !== null && edit !== "" && Number.isFinite(+edit))
            commitValue(+edit);
          set(null);
        }}
      />
    </label>
  );
}
export function ObjectPanel() {
  const m = model();
  if (!m) return null;
  const items = selected(),
    one = items.length === 1 ? items[0] : null;
  const area = items.length ? union(items.map(getRect)) : null;
  const changes = Object.keys(m.edits).length;
  const command = (name, Icon, fn, disabled = false, active = false) => (
    <button
      key={name}
      title={t(name)}
      aria-label={t(name)}
      disabled={disabled}
      className={active ? "chosen" : ""}
      onClick={() => attempt(fn)}
    >
      <Icon />
    </button>
  );
  const toggle = (key: string) => change({ [key]: !m[key] });
  const canOrder =
    one?.stack && !m.edits[one.id]?.style && !m.edits[one.id]?.delete;
  const preview = one && m.edits[one.id]?.style;
  async function cancel() {
    if (
      !changes ||
      (await confirm(
        "Discard changes",
        "Discard the pending object edits?",
        "Discard",
      ))
    )
      patch({ mode: "", objectModel: null });
  }
  function update(n, value) {
    const r = area.slice() as Rect;
    if (n < 2) {
      r[n + 2] += value - r[n];
      r[n] = value;
    } else if (value > 0) {
      if (m.lock) {
        const other = n === 2 ? 3 : 2;
        r[other] =
          r[other - 2] +
          (value * (area[other] - area[other - 2])) / (area[n] - area[n - 2]);
      }
      r[n] = r[n - 2] + value;
    }
    if (r[0] < 0 || r[1] < 0 || r[2] > m.width + 0.01 || r[3] > m.height + 0.01)
      return toast("Keep the selection inside the page.");
    mapBox(items, items.map(getRect), area, r);
  }
  function duplicate() {
    const dx = clamp(12, -area[0], m.width - area[2]),
      dy = clamp(12, -area[1], m.height - area[3]);
    setEdits(items, (o) => ({
      duplicate: true,
      delete: false,
      group: 0,
      rect: getRect(o).map((v, i) => v + (i % 2 ? dy : dx)) as Rect,
    }));
  }
  return (
    <aside className="obj-panel" onKeyDown={keyboard}>
      <header>
        <strong>{t("Edit objects")}</strong>
        <button title={t("Cancel")} onClick={() => attempt(cancel)}>
          <X />
        </button>
      </header>
      <section>
        <div className="obj-actions">
          {command("Rulers", Ruler, () => toggle("rulers"), false, m.rulers)}
          {command(
            "Snap to guides",
            Magnet,
            () => toggle("snap"),
            false,
            m.snap,
          )}
          {command(
            "Keep aspect ratio",
            m.lock ? Lock : LockOpen,
            () => toggle("lock"),
            false,
            m.lock,
          )}
        </div>
        <small>
          {t("Page")} {m.page + 1} · {m.items.length} {t("objects")}
        </small>
        {S.active.page !== m.page && (
          <div className="obj-actions">
            <button onClick={() => go(m.page)}>{t("Back")}</button>
            <button disabled={!!changes} onClick={() => attempt(openObjects)}>
              {t("Current page")}
            </button>
          </div>
        )}
        <select
          aria-label={t("Select object")}
          value={one?.id ?? ""}
          onChange={(e) => {
            const o = m.items.find((x) => x.id === +e.target.value);
            if (o) select(o, false);
          }}
        >
          <option value="" disabled>
            {items.length
              ? items.length + " " + t("selected")
              : t("Select object")}
          </option>
          {m.items.map((o) => (
            <option key={o.id} value={o.id}>
              {t(o.kind)} {o.id + 1} {o.text?.slice(0, 30)}
            </option>
          ))}
        </select>
        {area ? (
          <>
            <div className="obj-fields">
              {["Left", "Top", "Width", "Height"].map((k, i) => (
                <Coordinate
                  label={k}
                  key={k}
                  value={i < 2 ? area[i] : area[i] - area[i - 2]}
                  commitValue={(v) => update(i, v)}
                />
              ))}
            </div>
            {one?.kind === "Text" && (
              <button
                className="outline"
                onClick={() => attempt(() => reflow(one))}
              >
                <TextCursorInput />
                {t("Edit paragraph")}
              </button>
            )}
            {preview && !m.edits[one.id].delete && (
              <output className="obj-preview" dir="auto">
                {preview.text}
              </output>
            )}
            <div className="obj-actions">
              {command(
                "Duplicate",
                CopyPlus,
                duplicate,
                items.some((o) => m.edits[o.id]?.duplicate),
              )}
              {command("Delete", Trash2, () =>
                setEdits(items, () => ({ delete: true, stack: undefined })),
              )}
              {command(
                "Group",
                Group,
                () => {
                  const groupId = Math.max(...m.items.map(group), 0) + 1;
                  setEdits(items, () => ({ group: groupId }));
                },
                items.length < 2,
              )}
              {command(
                "Ungroup",
                Ungroup,
                () => setEdits(items, () => ({ group: 0 })),
                !items.some(group),
              )}
              {command(
                "Bring to front",
                ArrowUpToLine,
                () => setEdits(items, () => ({ stack: "front" })),
                !canOrder,
              )}
              {command(
                "Send to back",
                ArrowDownToLine,
                () => setEdits(items, () => ({ stack: "back" })),
                !canOrder,
              )}
            </div>
            {items.length > 1 && (
              <div className="obj-actions obj-align">
                {[
                  [
                    AlignHorizontalJustifyStart,
                    AlignHorizontalJustifyCenter,
                    AlignHorizontalJustifyEnd,
                    AlignHorizontalDistributeCenter,
                  ],
                  [
                    AlignVerticalJustifyStart,
                    AlignVerticalJustifyCenter,
                    AlignVerticalJustifyEnd,
                    AlignVerticalDistributeCenter,
                  ],
                ].flatMap((icons, a) =>
                  icons.map((Icon, i) =>
                    command(
                      [
                        [
                          "Align left",
                          "Center horizontally",
                          "Align right",
                          "Distribute horizontally",
                        ],
                        [
                          "Align top",
                          "Center vertically",
                          "Align bottom",
                          "Distribute vertically",
                        ],
                      ][a][i],
                      Icon,
                      () => align(a, i),
                      i === 3 && items.length < 3,
                    ),
                  ),
                )}
              </div>
            )}
          </>
        ) : null}
        <small>
          {t(
            "Select with Ctrl or Shift. Drag a frame or use the arrow keys. Sizes are in points. Apply to write changes.",
          )}
        </small>
      </section>
      <footer>
        <button
          title={t("Reset")}
          disabled={!changes}
          onClick={() => change({ edits: {}, selection: [] })}
        >
          <RotateCcw />
        </button>
        <button
          className="primary"
          disabled={!changes}
          onClick={() => attempt(commit)}
        >
          <Check />
          {t("Apply")} {changes || ""}
        </button>
      </footer>
    </aside>
  );
}
