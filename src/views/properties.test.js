import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPropertiesView } from "./properties.js";
import { TYPES } from "../model/types.js";

let host;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
});

function makeView(overrides = {}) {
  return createPropertiesView({
    host,
    types: TYPES,
    currentType: "flowchart",
    confirm: vi.fn(() => true),
    onTypeChange: vi.fn(),
    onFieldChange: vi.fn(),
    ...overrides,
  });
}

// ── type selector ────────────────────────────────────────────────────────

describe("properties: type selector", () => {
  it("lists only the 6 interactive diagram types", () => {
    makeView();
    const select = host.querySelector('[data-role="type-selector"]');
    expect(select).not.toBeNull();
    expect([...select.options].map((option) => option.value).sort()).toEqual([
      "block",
      "class",
      "er",
      "flowchart",
      "sequence",
      "state",
    ]);
  });

  it("mounts the diagram type control in the supplied toolbar slot", () => {
    const typeHost = document.createElement("div");
    makeView({ typeHost });
    expect(typeHost.querySelector('[data-role="type-selector"]')).not.toBeNull();
    expect(host.querySelector('[data-role="type-selector"]')).toBeNull();
  });

  it("offers no read-only diagram type as a disabled option", () => {
    makeView();
    const options = [...host.querySelectorAll('[data-role="type-selector"] option')];
    expect(options).toHaveLength(6);
    expect(options.every((option) => !option.disabled)).toBe(true);
  });

  it("shows the current type when it is render-only without adding it to the selector", () => {
    makeView({ currentType: "gantt" });
    const select = host.querySelector('[data-role="type-selector"]');
    const status = host.querySelector('[data-role="current-type-status"]');

    expect([...select.options].map((option) => option.value)).not.toContain("gantt");
    expect(select.value).toBe("");
    expect(status.textContent).toMatch(/Gantt.*read-only/i);
  });

  it("reflects the current diagram type", () => {
    makeView({ currentType: "er" });
    expect(host.querySelector('[data-role="type-selector"]').value).toBe("er");
  });

  it("asks for confirmation before switching and applies only when confirmed", () => {
    const onTypeChange = vi.fn();
    const confirm = vi.fn(() => false);
    const view = makeView({ onTypeChange, confirm });
    const select = host.querySelector('[data-role="type-selector"]');
    select.value = "sequence";
    select.dispatchEvent(new Event("change"));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(onTypeChange).not.toHaveBeenCalled();
    expect(select.value).toBe("flowchart"); // reverted

    confirm.mockReturnValue(true);
    select.value = "sequence";
    select.dispatchEvent(new Event("change"));
    expect(onTypeChange).toHaveBeenCalledWith("sequence");
    expect(select.value).toBe("sequence");
  });

  it("does not confirm when the selected type is unchanged", () => {
    const confirm = vi.fn();
    makeView({ confirm });
    const select = host.querySelector('[data-role="type-selector"]');
    select.value = "flowchart"; // same as current
    select.dispatchEvent(new Event("change"));
    expect(confirm).not.toHaveBeenCalled();
  });

  it("re-selects the type after a successful switch (setDiagram)", () => {
    makeView();
    const select = host.querySelector('[data-role="type-selector"]');
    select.value = "er";
    select.dispatchEvent(new Event("change"));
    expect(host.querySelector('[data-role="type-selector"]').value).toBe("er");
  });
});

// ── element properties ───────────────────────────────────────────────────

describe("properties: element fields", () => {
  const schema = [
    { key: "label", label: "Label", kind: "text" },
    { key: "shape", label: "Shape", kind: "select", options: ["box", "diamond", "circle"] },
  ];

  it("shows a hint instead of fields when nothing is selected", () => {
    makeView();
    expect(host.querySelector('[data-role="props-hint"]')).not.toBeNull();
    expect(host.querySelector('[data-role="props-fields"] input')).toBeNull();
  });

  it("renders each schema field as a label and control row in a table", () => {
    const view = makeView();
    view.setSelection({ id: "A", kind: "node" }, schema);
    const fields = host.querySelector('[data-role="props-fields"]');
    const table = fields.querySelector('[data-role="props-table"]');
    expect(table?.tagName).toBe("TABLE");
    const rows = [...table.querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.cells[0].textContent)).toEqual(["Label", "Shape"]);
    expect(rows.every((row) => row.cells.length === 2)).toBe(true);
    expect(fields.querySelectorAll("input")).toHaveLength(1);
    expect(fields.querySelectorAll("select")).toHaveLength(1);
    const textInput = fields.querySelector("input");
    expect(textInput.getAttribute("data-key")).toBe("label");
    const select = fields.querySelector("select");
    expect([...select.options].map((o) => o.value)).toEqual(["box", "diamond", "circle"]);
  });

  it("reports field changes with the element id, key, and value", () => {
    const onFieldChange = vi.fn();
    const view = makeView({ onFieldChange });
    view.setSelection({ id: "A", kind: "node" }, schema);
    const input = host.querySelector('input[data-key="label"]');
    input.value = "Renamed";
    input.dispatchEvent(new Event("change"));
    expect(onFieldChange).toHaveBeenCalledWith({ id: "A", key: "label", value: "Renamed" });
  });

  it("clears the fields when the selection is cleared", () => {
    const view = makeView();
    view.setSelection({ id: "A", kind: "node" }, schema);
    expect(host.querySelector('[data-role="props-fields"] input')).not.toBeNull();
    view.setSelection(null, null);
    expect(host.querySelector('[data-role="props-fields"] input')).toBeNull();
    expect(host.querySelector('[data-role="props-hint"]')).not.toBeNull();
  });

  it("shows the hint again when the selected element has no property schema", () => {
    const view = makeView();
    view.setSelection({ id: "A", kind: "node" }, []);
    expect(host.querySelector('[data-role="props-fields"] input')).toBeNull();
    expect(host.querySelector('[data-role="props-hint"]')).not.toBeNull();
  });

  it("edits multi-row fields in a popup with add and delete actions", () => {
    const onFieldChange = vi.fn();
    const view = makeView({ onFieldChange });
    view.setSelection(
      { id: "P", kind: "class", members: ["+a: int", "+b: string"] },
      [{ key: "members", label: "Members", kind: "rows", rowLabel: "Member" }]
    );
    const edit = host.querySelector('[data-role="multirow-edit"][data-key="members"]');
    expect(edit.textContent).toContain("2");
    edit.click();

    const dialog = host.querySelector('[data-role="rows-dialog"]');
    expect(dialog.classList.contains("hidden")).toBe(false);
    const rowInputs = () => [...dialog.querySelectorAll('[data-role="row-value"]')];
    expect(rowInputs().map((input) => input.value)).toEqual(["+a: int", "+b: string"]);
    dialog.querySelector('[data-role="add-row"]').click();
    expect(rowInputs()).toHaveLength(3);
    rowInputs()[2].value = "+c: bool";
    dialog.querySelectorAll('[data-role="delete-row"]')[1].click();
    expect(rowInputs().map((input) => input.value)).toEqual(["+a: int", "+c: bool"]);
    dialog.querySelector('[data-role="save-rows"]').click();
    expect(onFieldChange).toHaveBeenCalledWith({
      id: "P",
      key: "members",
      value: ["+a: int", "+c: bool"],
    });
    expect(dialog.classList.contains("hidden")).toBe(true);
  });
});
