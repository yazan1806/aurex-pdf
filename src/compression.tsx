import React, { useEffect, useRef, useState } from "react";
import { S, current, form, pretty, save, t, undo } from "./state";

async function thumbnail(doc, page: number) {
  const p = await doc.getPage(page + 1);
  const b = p.getViewport({ scale: 1 }),
    v = p.getViewport({ scale: Math.min(1600 / b.width, 1800 / b.height) });
  const canvas = document.createElement("canvas");
  canvas.width = v.width;
  canvas.height = v.height;
  await p.render({ canvas, viewport: v }).promise;
  return canvas.toDataURL();
}
export async function beforeCompression(d) {
  return { size: d.size, image: await thumbnail(d.pdf, d.page), page: d.page };
}
function CompareImages({ a, b }) {
  const [scale, zoom] = useState(100),
    panes = useRef<Array<HTMLDivElement>>([]);
  return (
    <div>
      <label className="line" style={{ margin: "13px 0" }}>
        {t("Zoom")}{" "}
        <input
          type="range"
          min="100"
          max="450"
          value={scale}
          onChange={(e) => zoom(+e.target.value)}
        />
        {scale}%
      </label>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        {[a, b].map((src, i) => (
          <div key={i} style={{ minWidth: 0 }}>
            <strong>{t(i ? "Compressed" : "Original")}</strong>
            <div
              ref={(el) => {
                panes.current[i] = el;
              }}
              onScroll={(e) => {
                const el = panes.current[1 - i];
                if (el) {
                  el.scrollLeft = e.currentTarget.scrollLeft;
                  el.scrollTop = e.currentTarget.scrollTop;
                }
              }}
              style={{
                border: "1px solid var(--line)",
                overflow: "auto",
                height: "42vh",
                marginTop: 8,
                background: "var(--bg)",
              }}
            >
              <img
                alt={i ? "Compressed page" : "Original page"}
                src={src}
                style={{ width: scale + "%", display: "block" }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
export async function reviewCompression(d, before) {
  const after = await thumbnail(d.pdf, before.page);
  const change = 100 * (1 - d.size / before.size);
  const msg =
    pretty(before.size) +
    " → " +
    pretty(d.size) +
    "  ·  " +
    Math.abs(change).toFixed(1) +
    "% " +
    (change < 0 ? "larger" : "smaller") +
    "  ·  " +
    t("Page") +
    " " +
    (before.page + 1);
  const result = await form("Compression result", [], msg, "Save a copy", {
    wide: true,
    extra: <CompareImages a={before.image} b={after} />,
  });
  if (result) {
    if (await save(true)) return;
  }
  await undo(-1);
}
