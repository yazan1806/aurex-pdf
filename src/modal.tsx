import React, { useEffect, useRef, useState } from "react";
import { X, Search, ChevronRight, RotateCcw } from "lucide-react";
import { S, t, api, patch, attempt } from "./state";
import { tools } from "./tools";
import { action } from "./actions";
function Signature({ set }) {
  const ref = useRef<HTMLCanvasElement>(null);
  function draw(e, down = false) {
    const c = ref.current,
      p = c.getBoundingClientRect(),
      ctx = c.getContext("2d");
    if (down) {
      c.setPointerCapture(e.pointerId);
      ctx.beginPath();
    } else if (!c.hasPointerCapture(e.pointerId)) return;
    ctx.strokeStyle = "#132944";
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.lineTo(
      ((e.clientX - p.left) * c.width) / p.width,
      ((e.clientY - p.top) * c.height) / p.height,
    );
    ctx.stroke();
  }
  function finish() {
    const c = ref.current,
      ctx = c.getContext("2d"),
      pixels = ctx.getImageData(0, 0, c.width, c.height).data;
    let x = c.width,
      y = c.height,
      r = -1,
      b = -1;
    for (let j = 0; j < c.height; j++)
      for (let i = 0; i < c.width; i++)
        if (pixels[(j * c.width + i) * 4 + 3]) {
          x = Math.min(x, i);
          y = Math.min(y, j);
          r = Math.max(r, i);
          b = Math.max(b, j);
        }
    if (r <= x || b <= y) return;
    const cropped = document.createElement("canvas");
    cropped.width = r - x + 7;
    cropped.height = b - y + 7;
    cropped.getContext("2d").drawImage(c, 3 - x, 3 - y);
    set(cropped.toDataURL());
  }
  return (
    <div>
      <canvas
        aria-label="Draw signature"
        className="signature"
        ref={ref}
        width={760}
        height={260}
        onPointerDown={(e) => draw(e, true)}
        onPointerMove={(e) => draw(e)}
        onPointerUp={finish}
      />
      <button
        type="button"
        onClick={() => {
          ref.current.getContext("2d").clearRect(0, 0, 760, 260);
          set("");
        }}
      >
        <RotateCcw />
        Clear
      </button>
    </div>
  );
}
export function Modal({ m }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = React.useId();
  const descriptionId = React.useId();
  const [v, set] = useState<any>(() =>
    Object.fromEntries(
      m.fields.map(([k, , type, val]) => [
        k,
        val ?? (type === "check" ? false : Array.isArray(type) ? type[0] : ""),
      ]),
    ),
  );
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    el.querySelector<HTMLElement>("input,textarea,select,.primary")?.focus();
    return () => el.close();
  }, []);
  const [error, warn] = useState("");
  function submit(e) {
    e.preventDefault();
    if (m.fields.some(([k, , , , r]) => r && !String(v[k]).trim()))
      return warn("Please complete the required fields.");
    m.finish(v);
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={m.message ? descriptionId : undefined}
      className={m.wide ? "wide" : ""}
      onCancel={(e) => {
        e.preventDefault();
        m.finish(null);
      }}
    >
      <form onSubmit={submit}>
        <header>
          <h2 id={titleId}>{t(m.title)}</h2>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={() => m.finish(null)}
          >
            <X />
          </button>
        </header>
        <section>
          {m.message && <p id={descriptionId}>{t(m.message)}</p>}
          {m.extra}
          <div className="fields">
            {m.fields.map(([key, label, type, initial, required], i) => {
              const change = (x: any) => set((old) => ({ ...old, [key]: x }));
              const opts = {
                value: v[key],
                required: !!required,
                onChange: (e: any) =>
                  change(
                    type === "number" && e.target.value !== ""
                      ? +e.target.value
                      : e.target.value,
                  ),
              };
              if (type === "signature")
                return (
                  <div key={key} className="span">
                    {t(label)}
                    <Signature set={change} />
                  </div>
                );
              return (
                <label
                  key={key}
                  className={
                    type === "check" ? "check" : type === "area" ? "span" : ""
                  }
                >
                  {type === "check" && (
                    <input
                      type="checkbox"
                      checked={!!v[key]}
                      onChange={(e) => change(e.target.checked)}
                    />
                  )}
                  {t(label)}
                  {Array.isArray(type) ? (
                    <select {...opts}>
                      {type.map((opt) => (
                        <option key={opt} value={opt}>
                          {t(opt)}
                        </option>
                      ))}
                    </select>
                  ) : type === "area" ? (
                    <textarea {...opts} rows={m.assistant?16:4} dir="auto" />
                  ) : (
                    type !== "check" && (
                      <input type={type || "text"} step="any" {...opts} />
                    )
                  )}
                </label>
              );
            })}
          </div>
          {error && <p role="alert">{error}</p>}
        </section>
        <footer>
          {m.discard && (
            <button type="button" onClick={() => m.finish({ discard: true })}>
              {t("Discard")}
            </button>
          )}
          {!m.info && (
            <button
              className="outline"
              type="button"
              onClick={() => m.finish(null)}
            >
              {t("Cancel")}
            </button>
          )}
          <button type="submit" className="primary">
            {t(m.ok)}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
function match(str: string) {
  const x = str.trim().toLocaleLowerCase(),
    m = x.match(
      /(?:delete|extract)\s+pages?\s+(\d+)(?:(?:\s+to\s+|\s*-\s*)(\d+))?/,
    );
  if (m)
    return [
      [
        x.includes("delete") ? "delete" : "extract",
        m[1] + (m[2] ? "-" + m[2] : ""),
      ],
    ];
  if (x.includes("rotate all")) return [["rotate", "all"]];
  const id = x.match(/word\s+(?:to|into)\s+(?:a\s+)?pdf/)
    ? "import"
    : x.match(/\bword\b/)
      ? "docx"
      : x.match(/smaller|compress/)
        ? "compress"
        : x.match(/signature|sign pdf/)
          ? "signature"
          : x.match(/merge|combine/)
            ? "merge"
            : null;
  return [
    ...new Set(
      [
        id,
        ...Object.keys(tools).filter(
          (k) =>
            t(tools[k][0]).toLowerCase().includes(x) ||
            k.toLowerCase().includes(x),
        ),
      ].filter(Boolean),
    ),
  ].map((k) => [k]);
}
export function Command() {
  const [q, set] = useState(""),
    list = match(q),
    [n, select] = useState(0);
  const titleId = React.useId();
  const run = ([k, arg]: string[]) => {
    patch({ command: false });
    action(k, arg);
  };
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      className="command"
      ref={ref}
      aria-labelledby={titleId}
      onCancel={() => patch({ command: false })}
      onKeyDown={(e) => {
        if (e.key === "Enter" && list[n]) {
          e.preventDefault();
          run(list[n]);
        }
        if (["ArrowDown", "ArrowUp"].includes(e.key)) {
          e.preventDefault();
          let i = Math.max(
            0,
            Math.min(list.length - 1, n + (e.key === "ArrowDown" ? 1 : -1)),
          );
          select(i);
          ref.current
            .querySelectorAll("section button")
            [i]?.scrollIntoView({ block: "nearest" });
        }
      }}
    >
      <header>
        <Search />
        <span id={titleId} className="sr-only">{t("Search tools and commands")}</span>
        <input
          aria-label="Search tools"
          placeholder={t("Search tools and commands")}
          value={q}
          onChange={(e) => {
            set(e.target.value);
            select(0);
          }}
        />
        <button aria-label="Close" onClick={() => patch({ command: false })}>
          <X />
        </button>
      </header>
      <section>
        {list.map(([k, arg], i) => {
          const [label, Icon] = tools[k];
          return (
            <button
              key={k}
              className={i === n ? "chosen" : ""}
              onClick={() => run([k, arg])}
            >
              <Icon />
              {t(label)} {arg}
              <ChevronRight />
            </button>
          );
        })}
        {!list.length && t("No results")}
      </section>
    </dialog>
  );
}
