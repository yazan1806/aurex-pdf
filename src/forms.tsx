import { useState, useRef, useEffect } from "react";
import { ArrowDown, ArrowUp, Pencil, Trash2 } from "lucide-react";
import { S, t, form, confirm, go, info, modify, query, toast } from "./state";
import { sign, securityTool } from "./security";

type Box = number[];
interface Field {
  xref: number;
  page: number;
  type: string;
  name: string;
  label?: string;
  required?: boolean;
  readOnly?: boolean;
  rect: Box;
  rule?: string;
  minimum?: number;
  maximum?: number;
  maxLength?: number;
  caption?: string;
  destination?: number;
  value?: string;
  options?: string[];
  choice?: string;
  error?: string;
}

const kinds = {
  text: "Text",
  multiline: "Multiline text",
  checkbox: "Checkbox",
  radio: "Radio group",
  dropdown: "Dropdown",
  list: "List box",
  date: "Date",
  signature: "Signature",
  button: "Page button",
};
const rules = {
  none: "Any text",
  email: "Email address",
  date: "Date (YYYY-MM-DD)",
  integer: "Whole number",
  number: "Decimal number",
  phone: "Phone number",
  postal: "Postal code",
  letters: "Letters",
  digits: "Digits",
};

const row = {
  display: "flex",
  gap: 10,
  alignItems: "center",
  paddingBlock: 10,
  borderBottom: "1px solid var(--line)",
};
const subdued = { color: "var(--muted)", fontSize: 13 };
const name = (f: Field) => (f.choice ? f.name + " · " + f.choice : f.name);

function Designer({ field, draft }: { field: Field; draft: any }) {
  const [kind, setKind] = useState(field.type);
  const [rule, setRule] = useState(field.rule || "none");
  const existing = !!field.xref;
  const text = kind === "text" || kind === "multiline";
  const choices = ["list", "radio", "dropdown"].includes(kind);
  const [x, y, right, bottom] = field.rect;
  const input = (
    key: string,
    label: string,
    type = "text",
    value: any = field[key],
    required = false,
    min?: number,
  ) => (
    <label key={key}>
      {t(label)}
      <input
        type={type}
        required={required}
        min={min}
        max={key === "destination" ? S.active.pdf.numPages : undefined}
        step={["maxLength", "destination"].includes(key) ? 1 : "any"}
        dir="auto"
        defaultValue={value ?? ""}
        onChange={(e) =>
          (draft[key] =
            type === "number" && e.target.value !== ""
              ? e.target.valueAsNumber
              : e.target.value)
        }
      />
    </label>
  );
  return (
    <div className="fields">
      {input("name", "Field name", "text", field.name, true)}
      <label>
        {t("Field type")}
        <select
          value={kind}
          disabled={existing}
          onChange={(e) => setKind((draft.type = e.target.value))}
        >
          {Object.entries(kinds).map(([v, label]) => (
            <option key={v} value={v}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      {input("label", "Accessible label")}
      {text && (
        <label>
          {t("Input validation")}
          <select
            value={rule}
            onChange={(e) => setRule((draft.rule = e.target.value))}
          >
            {Object.entries(rules).map(([v, label]) => (
              <option key={v} value={v}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
      )}
      {text && ["integer", "number"].includes(rule) && (
        <>
          {input("minimum", "Minimum", "number")}
          {input("maximum", "Maximum", "number")}
        </>
      )}
      {text &&
        input(
          "maxLength",
          "Character limit (0 for none)",
          "number",
          field.maxLength || 0,
          false,
          0,
        )}
      {kind === "button" && (
        <>
          {input("caption", "Button caption")}
          {input(
            "destination",
            "Destination page",
            "number",
            field.destination ?? field.page + 1,
            true,
            1,
          )}
        </>
      )}
      {choices && !existing && (
        <label className="span">
          {t("Choices separated by commas")}
          <input
            required
            onChange={(e) => (draft.options = e.target.value.split(","))}
            dir="auto"
          />
        </label>
      )}
      {kind === "radio" && (
        <div className="span" style={subdued}>
          {t(
            existing
              ? "Changes apply to the entire group."
              : "Options stack vertically inside the box. Give each option a short, distinct label.",
          )}
        </div>
      )}
      {existing && kind !== "radio" && (
        <>
          <strong className="span">{t("Position and size in points")}</strong>
          {input("x", "Left", "number", x, true, 0)}
          {input("y", "Top", "number", y, true, 0)}
          {input("width", "Width", "number", right - x, true, 0.1)}
          {input("height", "Height", "number", bottom - y, true, 0.1)}
        </>
      )}
      {kind !== "button" && (
        <label className="check">
          <input
            type="checkbox"
            defaultChecked={field.required}
            onChange={(e) => (draft.required = e.target.checked)}
          />
          {t("Required")}
        </label>
      )}
      <label className="check">
        <input
          type="checkbox"
          defaultChecked={field.readOnly}
          onChange={(e) => (draft.readOnly = e.target.checked)}
        />
        {t("Read only")}
      </label>
      {(text || kind === "date") && (
        <div className="span" style={subdued}>
          {t(
            "Aurex checks input rules locally. Other readers may only enforce the character limit and required flag.",
          )}
        </div>
      )}
      {existing && (
        <button
          type="button"
          className="outline span"
          onClick={() => S.modal.finish({ remove: true })}
        >
          <Trash2 />
          {t(kind === "radio" ? "Delete radio group" : "Delete field")}
        </button>
      )}
    </div>
  );
}

async function design(f: Field) {
  const edit = !!f.xref;
  const [x, y, r, b] = f.rect;
  const draft: any = {
    ...f,
    x,
    y,
    width: r - x,
    height: b - y,
    destination: f.destination ?? f.page + 1,
  };
  const label = edit ? "Edit field" : "New field";
  const result = await form(label, [], "", edit ? "Apply" : "Create field", {
    extra: <Designer field={f} draft={draft} />,
  });
  if (!result) return;
  if (result.remove) {
    if (
      await confirm(
        f.type === "radio" ? "Delete radio group?" : "Delete field?",
        f.name,
        "Delete",
      )
    )
      return modify(
        { action: "formDelete", page: f.page, xref: f.xref },
        "Delete field",
      );
    return;
  }
  draft.rect = [
    draft.x,
    draft.y,
    draft.x + draft.width,
    draft.y + draft.height,
  ];
  if (draft.type === "button") draft.required = false;
  return modify({ ...draft, action: edit ? "formEdit" : "formCreate" }, label);
}

async function fill(f: Field) {
  if (f.readOnly) throw Error(t("This field is read-only."));
  if (f.type === "button") {
    if (!f.destination)
      throw Error(t("Only local page buttons can be used here."));
    return go(f.destination - 1);
  }
  if (f.type === "signature")
    return f.value ? securityTool("verify") : sign(f.name);
  let type: any = f.type === "multiline" ? "area" : "text";
  let value: any = f.value;
  const hints = [
    f.label,
    f.rule && f.rule !== "none" ? t(rules[f.rule]) : "",
    f.required ? t("Required") : "",
  ];
  if (f.minimum != null) hints.push(t("Minimum") + " " + f.minimum);
  if (f.maximum != null) hints.push(t("Maximum") + " " + f.maximum);
  if (f.maxLength) hints.push(t("Character limit") + " " + f.maxLength);
  if (f.type === "checkbox") {
    type = "check";
    value = !!f.value && f.value !== "Off";
  } else if (f.type === "radio") {
    const { fields } = await query("formList");
    type = [
      ...new Set(
        fields
          .filter((i: Field) => i.name === f.name && i.choice)
          .map((i: Field) => i.choice),
      ),
    ];
    if (!f.required) type.unshift("Off");
    value = f.choice;
  } else if (f.options?.length) type = ["", ...f.options.filter(Boolean)];
  const v = await form(
    "Fill form",
    [["value", f.name, type, value, f.required]],
    hints.filter(Boolean).join(" · "),
  );
  if (v)
    return modify(
      { action: "formFill", page: f.page, xref: f.xref, value: v.value },
      "Fill form",
    );
}

export async function placeField(
  id: string,
  page: number,
  rect: Box,
  [x, y]: number[],
) {
  if (id === "addField")
    return design({ page, rect, xref: 0, type: "text", name: "" });
  const { fields } = await query("formList", { pages: [page] });
  const f = fields.find(
    ({ rect: [l, t, r, b] }) => x >= l && x <= r && y >= t && y <= b,
  );
  if (!f) return toast("Click inside a form field.");
  return id === "fill" ? fill(f) : design(f);
}

function DetectionPreview({
  fields,
  selected,
  toggle,
}: {
  fields: Field[];
  selected: Set<Field>;
  toggle: (f: Field) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<any>();
  const [failed, fail] = useState(false);
  const doc = S.active.pdf,
    index = fields[0].page;
  useEffect(() => {
    let task: any,
      cancelled = false;
    async function render() {
      const page = await doc.getPage(index + 1);
      if (cancelled) return;
      const size = page.getViewport({ scale: 1 });
      const vp = page.getViewport({
        scale: Math.min(380 / size.width, 490 / size.height),
      });
      const canvas = ref.current;
      canvas.width = Math.ceil(vp.width * 2);
      canvas.height = Math.ceil(vp.height * 2);
      task = page.render({
        canvas,
        viewport: vp,
        transform: [2, 0, 0, 2, 0, 0],
      });
      await task.promise;
      if (!cancelled) setView({ page, vp });
    }
    render().catch(() => {
      if (!cancelled) fail(true);
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, index]);
  if (failed) return <span>{t("Preview unavailable")}</span>;
  return (
    <div
      style={{
        maxWidth: "100%",
        width: view?.vp.width,
        position: "relative",
        background: "white",
        border: "1px solid var(--line)",
        boxShadow: "var(--shadow)",
      }}
    >
      <canvas
        aria-label={t("Page preview")}
        ref={ref}
        style={{ display: "block", width: "100%" }}
      />
      {view &&
        fields.map((f, i) => {
          const { page, vp } = view;
          const [x, y, r, b] = f.rect;
          const [left, top] = vp.convertToViewportPoint(
            page.view[0] + x,
            page.view[3] - y,
          );
          const [right, bottom] = vp.convertToViewportPoint(
            page.view[0] + r,
            page.view[3] - b,
          );
          const active = selected.has(f);
          return (
            <button
              key={f.name}
              type="button"
              aria-pressed={active}
              aria-label={t("Field") + " " + (i + 1) + " " + f.name}
              onClick={() => toggle(f)}
              style={{
                position: "absolute",
                left: (100 * Math.min(left, right)) / vp.width + "%",
                top: (100 * Math.min(top, bottom)) / vp.height + "%",
                width: (100 * Math.abs(right - left)) / vp.width + "%",
                height: (100 * Math.abs(bottom - top)) / vp.height + "%",
                minHeight: 0,
                padding: 0,
                borderRadius: 2,
                background: active ? "#0d5fe936" : "transparent",
                border: active ? "1px solid #115bd6" : "1px dashed #53627d",
              }}
            >
              <span
                style={{
                  position: "absolute",
                  insetInlineStart: 0,
                  top: 0,
                  fontSize: 10,
                  paddingInline: 3,
                  borderRadius: 2,
                  color: "white",
                  background: active ? "#1253bf" : "#53627d",
                }}
              >
                {i + 1}
              </span>
            </button>
          );
        })}
    </div>
  );
}

function FieldList({
  fields,
  mode,
  draft,
}: {
  fields: Field[];
  mode: string;
  draft: any;
}) {
  const [rows, setRows] = useState(fields);
  const [search, setSearch] = useState("");
  const order = mode === "fieldOrder",
    detect = mode === "detectFields";
  const [selected, setSelected] = useState(new Set(fields));
  function select(set: Set<Field>) {
    setSelected(set);
    draft.candidates = fields.filter((f) => set.has(f));
  }
  function toggle(f: Field) {
    const next = new Set(selected);
    selected.has(f) ? next.delete(f) : next.add(f);
    select(next);
  }
  function move(i: number, step: number) {
    const changed = [...rows];
    changed.splice(i + step, 0, ...changed.splice(i, 1));
    setRows(changed);
    draft.order = changed.map((f) => f.xref);
  }
  return (
    <div
      style={
        detect
          ? {
              display: "grid",
              gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)",
              gap: 22,
              alignItems: "start",
              paddingTop: 15,
            }
          : undefined
      }
    >
      {detect && (
        <DetectionPreview fields={fields} selected={selected} toggle={toggle} />
      )}
      <div
        style={
          detect
            ? { overflowY: "auto", maxHeight: "min(490px,50vh)" }
            : undefined
        }
      >
        {!order && !detect && (
          <input
            type="search"
            style={{ width: "100%" }}
            aria-label={t("Search fields")}
            placeholder={t("Search fields")}
            onChange={(e) => setSearch(e.target.value.toLowerCase())}
          />
        )}
        {detect && (
          <div style={row}>
            <button
              type="button"
              className="outline"
              onClick={() =>
                select(new Set(selected.size === fields.length ? [] : fields))
              }
            >
              {t(
                selected.size === fields.length
                  ? "Clear selection"
                  : "Select all",
              )}
            </button>
            <span aria-live="polite">
              {selected.size} / {fields.length}
            </span>
          </div>
        )}
        {rows
          .filter((f) =>
            [name(f), f.label || "", kinds[f.type]].some((s) =>
              s.toLowerCase().includes(search),
            ),
          )
          .map((f, i) => {
            const title = (
              <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                <strong dir="auto">{name(f)}</strong>
                <div style={subdued}>
                  {t("Page")} {f.page + 1} · {t(kinds[f.type])}
                  {f.required && " · " + t("Required")}
                  {f.readOnly && " · " + t("Read only")}
                  {f.error && " · " + t(f.error)}
                </div>
              </span>
            );
            if (detect)
              return (
                <label key={f.name} style={row}>
                  <input
                    type="checkbox"
                    checked={selected.has(f)}
                    onChange={() => toggle(f)}
                  />
                  <span style={subdued}>{i + 1}</span>
                  {title}
                </label>
              );
            return (
              <div key={f.xref} style={row}>
                {order && <span style={subdued}>{i + 1}</span>}
                {title}
                {order ? (
                  <>
                    <button
                      type="button"
                      disabled={!i}
                      aria-label={t("Move up") + " " + name(f)}
                      onClick={() => move(i, -1)}
                    >
                      <ArrowUp />
                    </button>
                    <button
                      type="button"
                      disabled={i === rows.length - 1}
                      aria-label={t("Move down") + " " + name(f)}
                      onClick={() => move(i, 1)}
                    >
                      <ArrowDown />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={f.readOnly}
                      onClick={() => S.modal.finish({ f, fill: true })}
                    >
                      {t(f.type === "button" ? "Go to" : "Fill form")}
                    </button>
                    <button
                      type="button"
                      className="outline"
                      onClick={() => S.modal.finish({ f })}
                    >
                      <Pencil />
                      {t("Edit")}
                    </button>
                  </>
                )}
              </div>
            );
          })}
      </div>
    </div>
  );
}

export async function formTool(id: string) {
  if (id === "calculateFields") {
    const {fields} = await query("formList");
    const textFields: Field[] = fields.filter(f => ["text", "multiline"].includes(f.type));
    const available = [...new Set(textFields.map(f => f.name))];
    const targets = [...new Set(textFields.filter(f => !f.readOnly).map(f => f.name))];
    if (available.length < 3 || !targets.length)
      return info("Calculate fields", "Choose two numeric input fields and a separate writable result field.");
    const operations = {"Add":"add", "Subtract":"subtract", "Multiply":"multiply", "Divide":"divide"};
    const v = await form("Calculate fields", [
      ["left", "First operand", available],
      ["operation", "Operation", Object.keys(operations)],
      ["right", "Second operand", available, available[1]],
      ["target", "Result field", targets, targets.at(-1)],
      ["automatic", "Recalculate when fields change", "check", false],
    ], "Calculate using the current field values and save the result to the chosen field. Automatic recalculation works in Aurex.", "Calculate");
    if (v) return modify({...v, action:"formCalculate", operation:operations[v.operation]}, "Calculate fields");
    return;
  }
  const page = S.active.page;
  if (id === "detectFields") {
    const { candidates } = await query("formDetect", { pages: [page] });
    if (!candidates.length)
      return info(
        "Detect fields",
        "No empty boxes or lines found on this page.",
      );
    const draft = { candidates };
    const v = await form(
      "Detect fields",
      [],
      "Review the suggested fields for this page before creating them.",
      "Create fields",
      {
        wide: true,
        extra: <FieldList fields={candidates} mode={id} draft={draft} />,
      },
    );
    if (!v || !draft.candidates.length) return;
    return modify(
      { action: "formAuto", candidates: draft.candidates },
      "Detect fields",
    );
  }
  if (id === "fieldOrder") {
    const { fields } = await query("formList", { pages: [page] });
    if (fields.length < 2)
      return info("Tab order", "This page needs at least two fields.");
    const draft = { order: fields.map((f) => f.xref) };
    if (
      await form("Tab order", [], t("Page") + " " + (page + 1), "Apply", {
        extra: <FieldList fields={fields} mode={id} draft={draft} />,
      })
    )
      return modify(
        { action: "formOrder", page, order: draft.order },
        "Tab order",
      );
    return;
  }
  const check = id === "checkFields";
  const data = await query(check ? "formCheck" : "formList");
  const fields: Field[] = check ? data.issues : data.fields;
  const title = check ? "Check fields" : "Manage fields";
  if (!fields.length)
    return info(
      title,
      data.count
        ? t("No validation errors found.") + " (" + data.count + ")"
        : "This document has no fields.",
    );
  const v = await form(
    title,
    [],
    check ? fields.length + " / " + data.count : "",
    "Close",
    {
      info: true,
      wide: true,
      extra: <FieldList fields={fields} mode={id} draft={{}} />,
    },
  );
  if (!v?.f) return;
  go(v.f.page);
  return v.fill ? fill(v.f) : design(v.f);
}
