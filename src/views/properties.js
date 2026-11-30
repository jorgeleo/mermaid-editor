// Properties view: the toolbar's diagram-type and direction selectors plus
// the selected element's editable properties.
//
// Type selector: only the 6 interactive v12 types are offered. A read-only
// diagram loaded from text remains visible and is identified as read-only;
// it can still be changed to an interactive type after confirmation.
//
// Element properties: when the canvas reports a selection, the current
// adapter's schema is rendered as a two-column table. Multi-row values open a
// small row editor; edits are reported as `{ id, key, value }` for the sync
// layer to map to adapter operations. No selection → a hint, no fields.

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
 *   onFieldChange?: ({id: string, key: string, value: string | string[]} | null) => void,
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

  const rowsDialog = document.createElement("div");
  rowsDialog.className = "modal hidden property-rows";
  rowsDialog.dataset.role = "rows-dialog";
  rowsDialog.setAttribute("aria-hidden", "true");

  const rowsPanel = document.createElement("section");
  rowsPanel.className = "modal__panel property-rows__panel";
  rowsPanel.setAttribute("role", "dialog");
  rowsPanel.setAttribute("aria-modal", "true");

  const rowsTitle = document.createElement("h2");
  rowsTitle.id = "property-rows-title";
  const closeRowsButton = document.createElement("button");
  closeRowsButton.type = "button";
  closeRowsButton.className = "modal__close";
  closeRowsButton.dataset.role = "close-rows";
  closeRowsButton.textContent = "Close";
  const rowsHeader = document.createElement("header");
  rowsHeader.className = "modal__header";
  rowsHeader.append(rowsTitle, closeRowsButton);

  const rowsTable = document.createElement("table");
  rowsTable.className = "property-rows__table";
  rowsTable.dataset.role = "rows-table";
  const rowsHead = document.createElement("thead");
  const rowsHeadLine = document.createElement("tr");
  const rowsLabelHead = document.createElement("th");
  rowsLabelHead.scope = "col";
  const rowsActionHead = document.createElement("th");
  rowsActionHead.scope = "col";
  rowsActionHead.textContent = "Actions";
  rowsHeadLine.append(rowsLabelHead, rowsActionHead);
  rowsHead.append(rowsHeadLine);
  const rowsBody = document.createElement("tbody");
  rowsTable.append(rowsHead, rowsBody);

  const addRowButton = document.createElement("button");
  addRowButton.type = "button";
  addRowButton.className = "property-rows__add";
  addRowButton.dataset.role = "add-row";
  const rowsModalBody = document.createElement("div");
  rowsModalBody.className = "modal__body property-rows__body";
  rowsModalBody.append(rowsTable, addRowButton);

  const rowsFooter = document.createElement("footer");
  rowsFooter.className = "property-rows__footer";
  const cancelRowsButton = document.createElement("button");
  cancelRowsButton.type = "button";
  cancelRowsButton.className = "modal__close";
  cancelRowsButton.dataset.role = "cancel-rows";
  cancelRowsButton.textContent = "Cancel";
  const saveRowsButton = document.createElement("button");
  saveRowsButton.type = "button";
  saveRowsButton.className = "toolbar-button";
  saveRowsButton.dataset.role = "save-rows";
  saveRowsButton.textContent = "Save";
  rowsFooter.append(cancelRowsButton, saveRowsButton);
  rowsPanel.append(rowsHeader, rowsModalBody, rowsFooter);
  const rowsBackdrop = document.createElement("div");
  rowsBackdrop.className = "modal__backdrop";
  rowsDialog.append(rowsBackdrop, rowsPanel);

  if (typeHost === host) root.append(typeRow, typeStatus, directionRow);
  else typeHost.append(typeRow, typeStatus, directionRow);
  root.append(hint, fields, rowsDialog);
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
  let activeRowsEditor = null;
  let activeEditButton = null;

  function hideRowsDialog(restoreFocus = false) {
    rowsDialog.classList.add("hidden");
    rowsDialog.setAttribute("aria-hidden", "true");
    rowsBody.replaceChildren();
    activeRowsEditor = null;
    const focusTarget = activeEditButton;
    activeEditButton = null;
    if (restoreFocus && focusTarget?.isConnected) focusTarget.focus();
  }

  function appendRowsEditorRow(value, rowLabel, index, field) {
    const row = document.createElement("tr");
    if (field.columns?.length) {
      const rowValues = typeof value === "string"
        ? field.parseRow?.(value) ?? {}
        : value ?? {};
      for (const column of field.columns) {
        const cell = document.createElement("td");
        const control = column.kind === "select"
          ? document.createElement("select")
          : document.createElement("input");
        if (control.tagName === "INPUT") control.type = "text";
        for (const option of column.options ?? []) {
          const optionValue = typeof option === "object" && option !== null
            ? option.value
            : option;
          const optionLabel = typeof option === "object" && option !== null
            ? option.label
            : String(option) || "—";
          const optionElement = document.createElement("option");
          optionElement.value = String(optionValue ?? "");
          optionElement.textContent = String(optionLabel ?? optionValue ?? "—");
          control.append(optionElement);
        }
        control.value = String(rowValues[column.key] ?? column.default ?? "");
        control.dataset.role = "row-column";
        control.dataset.column = column.key;
        control.setAttribute("aria-label", column.label + " " + (index + 1));
        cell.append(control);
        row.append(cell);
      }
    } else {
      const valueCell = document.createElement("td");
      const input = document.createElement("input");
      input.type = "text";
      input.value = value;
      input.dataset.role = "row-value";
      input.setAttribute("aria-label", rowLabel + " " + (index + 1));
      valueCell.append(input);
      row.append(valueCell);
    }

    const actionCell = document.createElement("td");
    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "property-rows__delete";
    deleteButton.dataset.role = "delete-row";
    deleteButton.setAttribute("aria-label", `Delete ${rowLabel.toLowerCase()} ${index + 1}`);
    deleteButton.textContent = "Delete";
    deleteButton.addEventListener("click", () => {
      row.remove();
      [...rowsBody.querySelectorAll("tr")].forEach((remainingRow, rowIndex) => {
        remainingRow.querySelectorAll('[data-role="row-value"], [data-role="row-column"]')
          .forEach((input) => {
            const column = field.columns?.find((candidate) => candidate.key === input.dataset.column);
            input.setAttribute(
              "aria-label",
              (column?.label ?? rowLabel) + " " + (rowIndex + 1)
            );
          });
        remainingRow.querySelector('[data-role="delete-row"]')
          ?.setAttribute("aria-label", "Delete " + rowLabel.toLowerCase() + " " + (rowIndex + 1));
      });
    });
    actionCell.append(deleteButton);
    row.append(actionCell);
    rowsBody.append(row);
    return row.querySelector('[data-role="row-value"], [data-role="row-column"]');
  }

  function openRowsEditor(button, field, rawValue) {
    const rowLabel = field.rowLabel ?? field.label.replace(/s$/, "");
    const rawValues = Array.isArray(rawValue)
      ? rawValue
      : rawValue == null || String(rawValue) === ""
        ? []
        : String(rawValue).split("\n");
    const values = field.columns?.length
      ? rawValues.map((value) => typeof value === "string" ? field.parseRow?.(value) ?? {} : value)
      : rawValues.map((value) => String(value ?? ""));
    activeRowsEditor = { id: element.id, key: field.key, rowLabel };
    activeEditButton = button;
    rowsTitle.textContent = field.label;
    rowsPanel.setAttribute("aria-labelledby", rowsTitle.id);
    rowsLabelHead.textContent = rowLabel;
    rowsLabelHead.hidden = Boolean(field.columns?.length);
    rowsHeadLine.querySelectorAll(".property-rows__column-head").forEach((head) => head.remove());
    for (const column of field.columns ?? []) {
      const head = document.createElement("th");
      head.scope = "col";
      head.className = "property-rows__column-head";
      head.textContent = column.label;
      rowsHeadLine.insertBefore(head, rowsActionHead);
    }
    rowsTable.classList.toggle("property-rows__table--columns", Boolean(field.columns?.length));
    addRowButton.textContent = `Add ${rowLabel.toLowerCase()}`;
    rowsBody.replaceChildren();
    values.forEach((value, index) => appendRowsEditorRow(value, rowLabel, index, field));
    rowsDialog.classList.remove("hidden");
    rowsDialog.setAttribute("aria-hidden", "false");
    (rowsBody.querySelector('[data-role="row-column"]') ??
      rowsBody.querySelector('[data-role="row-value"]') ??
      addRowButton).focus();
  }

  function updateRowsEditButton(button, field, values) {
    const rowCount = values.length;
    const rowCountLabel = rowCount === 1 ? "1 row" : `${rowCount} rows`;
    button.textContent = rowCount ? `Edit (${rowCountLabel})` : "Edit rows";
    button.setAttribute("aria-label", `Edit ${field.label}${rowCount ? ` (${rowCountLabel})` : ""}`);
  }

  addRowButton.addEventListener("click", () => {
    if (!activeRowsEditor) return;
    const field = schema.find((candidate) => candidate.key === activeRowsEditor.key);
    const input = appendRowsEditorRow(
      field?.columns?.length ? {} : "",
      activeRowsEditor.rowLabel,
      rowsBody.children.length,
      field ?? {}
    );
    input.focus();
  });
  const cancelRowsEdit = () => hideRowsDialog(true);
  closeRowsButton.addEventListener("click", cancelRowsEdit);
  cancelRowsButton.addEventListener("click", cancelRowsEdit);
  rowsBackdrop.addEventListener("click", cancelRowsEdit);
  rowsPanel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") cancelRowsEdit();
  });
  saveRowsButton.addEventListener("click", () => {
    if (!activeRowsEditor) return;
    const { id, key } = activeRowsEditor;
    const field = schema.find((candidate) => candidate.key === key);
    const value = field?.columns?.length
      ? [...rowsBody.querySelectorAll("tr")]
        .map((row) => {
          const rowValue = Object.fromEntries(
            [...row.querySelectorAll('[data-role="row-column"]')]
              .map((input) => [input.dataset.column, input.value.trim()])
          );
          return field.formatRow?.(rowValue) ?? rowValue;
        })
        .filter((rowValue) => typeof rowValue === "string"
          ? rowValue.trim()
          : Object.values(rowValue).some(Boolean))
      : [...rowsBody.querySelectorAll('[data-role="row-value"]')]
        .map((input) => input.value.trim())
        .filter(Boolean);
    const editButton = activeEditButton;
    if (element?.id === id) element[key] = value;
    hideRowsDialog(true);
    if (field && editButton) updateRowsEditButton(editButton, field, value);
    onFieldChange?.({ id, key, value });
  });

  /**
   * Show the properties for the selected element (or none).
   * @param {{id: string, [key: string]: any} | null} next the selected element
   * @param {Array<object> | null} nextSchema property fields for that element
   */
  function setSelection(next, nextSchema) {
    if (activeRowsEditor) hideRowsDialog(false);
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

    const table = document.createElement("table");
    table.className = "props-table";
    table.dataset.role = "props-table";
    const caption = document.createElement("caption");
    caption.className = "visually-hidden";
    caption.textContent = "Element properties";
    const header = document.createElement("thead");
    const headerRow = document.createElement("tr");
    const propertyHead = document.createElement("th");
    propertyHead.scope = "col";
    propertyHead.textContent = "Property";
    const valueHead = document.createElement("th");
    valueHead.scope = "col";
    valueHead.textContent = "Value";
    headerRow.append(propertyHead, valueHead);
    header.append(headerRow);
    const body = document.createElement("tbody");
    table.append(caption, header, body);

    for (const field of schema) {
      const row = document.createElement("tr");
      const labelCell = document.createElement("th");
      labelCell.scope = "row";
      const valueCell = document.createElement("td");
      const controlId = `property-${field.key}`;
      labelCell.textContent = field.label;

      const rawValue = Object.hasOwn(field, "value") ? field.value : element[field.key];
      const initial =
        rawValue != null ? (Array.isArray(rawValue) ? rawValue.join("\n") : String(rawValue)) : "";

      let control;
      let suggestions = null;
      if (field.kind === "rows") {
        control = document.createElement("button");
        control.type = "button";
        control.className = "props-table__edit";
        control.dataset.role = "multirow-edit";
        const rows = Array.isArray(rawValue)
          ? rawValue.map((value) => String(value ?? "")).filter((value) => value.trim())
          : initial ? initial.split("\n").filter((value) => value.trim()) : [];
        updateRowsEditButton(control, field, rows);
        control.addEventListener("click", () => openRowsEditor(control, field, element?.[field.key]));
      } else if (field.kind === "select") {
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
        if (field.kind === "text" && field.options?.length) {
          suggestions = document.createElement("datalist");
          suggestions.id = controlId + "-options";
          for (const option of field.options) {
            const optionElement = document.createElement("option");
            optionElement.value = String(option);
            suggestions.append(optionElement);
          }
          control.setAttribute("list", suggestions.id);
        }
      }
      control.dataset.key = field.key;
      control.id = controlId;
      if (field.kind !== "rows") {
        labelCell.replaceChildren();
        const label = document.createElement("label");
        label.htmlFor = controlId;
        label.textContent = field.label;
        labelCell.append(label);
        control.addEventListener("change", () => {
          const id = element?.id;
          if (element) element[field.key] = control.value;
          if (id != null) {
            onFieldChange?.({ id, key: field.key, value: control.value });
          }
        });
      }
      valueCell.append(control);
      if (suggestions) valueCell.append(suggestions);
      row.append(labelCell, valueCell);
      body.append(row);
    }
    fields.append(table);
  }

  /** Update the selector after the model's type has actually changed. */
  function setDiagram({ type, direction = null }) {
    diagramType = types.some((entry) => entry.id === type) ? type : String(type ?? "");
    diagramDirection = direction;
    updateTypeDisplay();
  }

  return { root, select, directionSelect, setSelection, setDiagram };
}
