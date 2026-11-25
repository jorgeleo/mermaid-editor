// Properties panel: the diagram-type selector plus the selected element's
// editable properties.
//
// Type selector: all 32 v12 types are listed; the 26 deferred types are
// disabled with a "coming soon" marker. Switching types always asks for
// confirmation (the current diagram is discarded on a confirmed switch).
//
// Element properties: when the canvas reports a selection, one control per
// schema field (from the current adapter's `properties()`) is rendered and
// edits are reported as `{ id, key, value }` — the sync layer maps those to
// adapter operations. No selection → a hint, no fields.

import { TYPES } from "../model/types.js";

/**
 * @param {{
 *   host: HTMLElement,
 *   types?: Array<object>,
 *   currentType: string,
 *   confirm?: (message: string) => boolean,
 *   onTypeChange?: (type: string) => void,
 *   onFieldChange?: ({id: string, key: string, value: string} | null) => void,
 * }} options
 */
export function createPropertiesView({
  host,
  types = TYPES,
  currentType,
  confirm = (message) => window.confirm(message),
  onTypeChange,
  onFieldChange,
}) {
  const root = document.createElement("div");
  root.className = "properties";

  // ── type selector ────────────────────────────────────────────────────

  const typeRow = document.createElement("label");
  typeRow.className = "prop-row";
  typeRow.append(document.createTextNode("Diagram type"));
  const select = document.createElement("select");
  select.dataset.role = "type-selector";
  for (const entry of types) {
    const option = document.createElement("option");
    option.value = entry.id;
    option.textContent = entry.interactive ? entry.label : `${entry.label} (coming soon)`;
    option.disabled = !entry.interactive;
    select.append(option);
  }
  typeRow.append(select);

  const hint = document.createElement("p");
  hint.dataset.role = "props-hint";
  hint.className = "props-hint";
  hint.textContent = "Select an element on the canvas to edit its properties";

  const fields = document.createElement("div");
  fields.dataset.role = "props-fields";
  fields.className = "props-fields";

  root.append(typeRow, hint, fields);
  host.append(root);

  /** @type {string} the type the diagram currently is */
  let diagramType = types.some((entry) => entry.id === currentType)
    ? currentType
    : types[0].id;
  select.value = diagramType;

  select.addEventListener("change", () => {
    const next = select.value;
    if (next === diagramType) return;
    const label = types.find((entry) => entry.id === next)?.label ?? next;
    if (!confirm(`Switch to ${label}? The current diagram will be replaced by an empty ${label.toLowerCase()} diagram.`)) {
      select.value = diagramType; // revert
      return;
    }
    diagramType = next;
    setSelection(null, null); // the old selection does not survive a type change
    onTypeChange?.(next);
  });

  // ── element properties ───────────────────────────────────────────────

  /** @type {{id: string} | null} */
  let element = null;
  /** @type {Array<object>} */
  let schema = [];

  /**
   * Show the properties for the selected element (or none).
   * @param {{id: string, [key: string]: any} | null} next the selected element
   * @param {Array<object> | null} nextSchema property fields for that element
   */
  function setSelection(next, nextSchema) {
    element = next ?? null;
    schema = element ? (nextSchema ?? []) : [];
    renderFields();
  }

  function renderFields() {
    fields.replaceChildren();
    const visible = Boolean(element) && schema.length > 0;
    hint.classList.toggle("hidden", visible);
    fields.classList.toggle("hidden", !visible);
    if (!visible) return;

    for (const field of schema) {
      const row = document.createElement("label");
      row.className = "prop-row";
      row.append(Object.assign(document.createElement("span"), { textContent: field.label }));

      const rawValue = element[field.key];
      const initial =
        rawValue != null ? (Array.isArray(rawValue) ? rawValue.join("\n") : String(rawValue)) : "";

      let control;
      if (field.kind === "select") {
        control = document.createElement("select");
        for (const option of field.options ?? []) {
          const opt = document.createElement("option");
          opt.value = String(option);
          opt.textContent = String(option);
          control.append(opt);
        }
        if (rawValue != null) control.value = String(rawValue);
      } else if (field.kind === "textarea") {
        control = document.createElement("textarea");
        control.value = initial;
      } else {
        control = document.createElement("input");
        control.value = initial;
      }
      control.dataset.key = field.key;
      control.addEventListener("change", () => {
        onFieldChange?.({ id: element.id, key: field.key, value: control.value });
      });
      row.append(control);
      fields.append(row);
    }
  }

  /** Update the selector after the model's type has actually changed. */
  function setDiagram({ type }) {
    if (!types.some((entry) => entry.id === type)) return;
    diagramType = type;
    select.value = type;
  }

  return { root, select, setSelection, setDiagram };
}
