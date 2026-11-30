// Properties view: the toolbar's diagram-type and direction selectors plus
// the selected element's editable properties.
//
// Type selector: only the 6 interactive v12 types are offered. A read-only
// diagram loaded from text remains visible and is identified as read-only;
// it can still be changed to an interactive type after confirmation.
//
// Element properties: when the canvas reports a selection, one control per
// schema field (from the current adapter's `properties()`) is rendered and
// edits are reported as `{ id, key, value }` — the sync layer maps those to
// adapter operations. No selection → a hint, no fields.

import { TYPES } from "../model/types.js";

/**
 * @param {{
 *   host: HTMLElement,
 *   typeHost?: HTMLElement,
 *   types?: Array<object>,
 *   currentType: string,
 *   confirm?: (message: string) => boolean,
 *   onTypeChange?: (type: string) => void,
 *   onDirectionChange?: (direction: string) => void,
 *   onFieldChange?: ({id: string, key: string, value: string} | null) => void,
 * }} options
 */
export function createPropertiesView({
  host,
  typeHost = host,
  types = TYPES,
  currentType,
  confirm = (message) => window.confirm(message),
  onTypeChange,
  onDirectionChange,
  onFieldChange,
}) {
  const root = document.createElement("div");
  root.className = "properties";

  // ── type selector ────────────────────────────────────────────────────

  const selectableTypes = types.filter((entry) => entry.interactive);

  const typeRow = document.createElement("div");
  typeRow.className = "prop-row";
  const select = document.createElement("select");
  select.dataset.role = "type-selector";
  select.setAttribute("aria-label", "Diagram type");
  select.title = "Diagram type";
  for (const entry of selectableTypes) {
    const option = document.createElement("option");
    option.value = entry.id;
    option.textContent = entry.label;
    select.append(option);
  }
  typeRow.append(select);

  const directionRow = document.createElement("div");
  directionRow.className = "prop-row direction-row";
  directionRow.dataset.role = "direction-row";
  const directionSelect = document.createElement("select");
  directionSelect.dataset.role = "direction-selector";
  directionSelect.setAttribute("aria-label", "Diagram direction");
  directionSelect.title = "Diagram direction";
  directionRow.append(directionSelect);

  const typeStatus = document.createElement("p");
  typeStatus.dataset.role = "current-type-status";
  typeStatus.className = "props-hint hidden";

  const hint = document.createElement("p");
  hint.dataset.role = "props-hint";
  hint.className = "props-hint";
  hint.textContent = "Select an element on the canvas to edit its properties";

  const fields = document.createElement("div");
  fields.dataset.role = "props-fields";
  fields.className = "props-fields";

  if (typeHost === host) root.append(typeRow, typeStatus, directionRow);
  else typeHost.append(typeRow, typeStatus, directionRow);
  root.append(hint, fields);
  host.append(root);

  /** @type {string} the type the diagram currently is */
  let diagramType = types.some((entry) => entry.id === currentType)
    ? currentType
    : selectableTypes[0]?.id ?? "";
  let diagramDirection = null;

  function updateDirectionDisplay() {
    const entry = types.find((candidate) => candidate.id === diagramType);
    const directions = entry?.directions ?? [];
    directionSelect.replaceChildren();
    const choices = directions.length ? directions : [""];
    for (const direction of choices) {
      const option = document.createElement("option");
      option.value = direction;
      option.textContent = direction ? ({
        TB: "Top to bottom",
        BT: "Bottom to top",
        LR: "Left to right",
        RL: "Right to left",
      }[direction] ?? direction) : "Not available";
      directionSelect.append(option);
    }
    directionSelect.disabled = directions.length === 0;
    if (directions.length === 0) {
      directionSelect.value = "";
      return;
    }

    const rawDirection = String(diagramDirection ?? "").toUpperCase();
    const normalized = entry.directionAliases?.[rawDirection] ?? rawDirection;
    directionSelect.value = directions.includes(normalized)
      ? normalized
      : entry.defaultDirection ?? directions[0];
  }

  function updateTypeDisplay() {
    const entry = types.find((candidate) => candidate.id === diagramType);
    const canEdit = selectableTypes.some((candidate) => candidate.id === diagramType);
    select.value = canEdit ? diagramType : "";
    typeStatus.textContent = entry
      ? `${entry.label} is read-only. Choose an interactive type to start a new diagram.`
      : `Current diagram type (${diagramType || "unknown"}) is not editable.`;
    typeStatus.classList.toggle("hidden", canEdit);
    updateDirectionDisplay();
  }

  updateTypeDisplay();

  select.addEventListener("change", () => {
    const next = select.value;
    if (!selectableTypes.some((entry) => entry.id === next)) {
      updateTypeDisplay();
      return;
    }
    if (next === diagramType) return;
    const label = selectableTypes.find((entry) => entry.id === next)?.label ?? next;
    if (!confirm(`Switch to ${label}? The current diagram will be replaced by an empty ${label.toLowerCase()} diagram.`)) {
      updateTypeDisplay(); // revert
      return;
    }
    diagramType = next;
    setSelection(null, null); // the old selection does not survive a type change
    updateTypeDisplay();
    onTypeChange?.(next);
  });

  directionSelect.addEventListener("change", () => {
    onDirectionChange?.(directionSelect.value);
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
  function setDiagram({ type, direction = null }) {
    diagramType = types.some((entry) => entry.id === type) ? type : String(type ?? "");
    diagramDirection = direction;
    updateTypeDisplay();
  }

  return { root, select, directionSelect, setSelection, setDiagram };
}
