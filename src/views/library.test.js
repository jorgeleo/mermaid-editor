import { describe, it, expect, beforeEach, vi } from "vitest";
import { createLibraryView } from "./library.js";
import { Document } from "../model/document.js";

// A faithful-enough fake of the persistence module.
function fakePersistence() {
  const named = {
    One: { text: "flowchart TD\n  A", savedAt: 100 },
    Two: { text: "pie\n  A 1", savedAt: 200 },
  };
  return {
    named,
    list() {
      return Object.entries(named)
        .map(([name, entry]) => ({ name, savedAt: entry.savedAt }))
        .sort((a, b) => b.savedAt - a.savedAt);
    },
    load(name) {
      const key = String(name).trim();
      if (!named[key]) return null;
      const doc = new Document({ name: key });
      doc.setText(named[key].text);
      return doc;
    },
    save({ name, document, overwrite = false }) {
      const key = String(name).trim();
      if (key === "") throw new Error("A diagram name is required");
      if (named[key] && !overwrite) throw new Error(`A diagram named "${key}" already exists`);
      named[key] = { text: document.text, savedAt: Date.now() };
      if (currentDoc.name !== key) document.setName(key);
    },
    rename(from, to) {
      const oldKey = String(from).trim();
      const newKey = String(to).trim();
      if (newKey === "") throw new Error("A diagram name is required");
      if (!named[oldKey]) throw new Error(`No diagram named "${oldKey}"`);
      if (named[newKey]) throw new Error(`A diagram named "${newKey}" already exists`);
      named[newKey] = named[oldKey];
      delete named[oldKey];
    },
    delete(name) {
      const key = String(name).trim();
      if (!named[key]) throw new Error(`No diagram named "${key}"`);
      delete named[key];
    },
  };
}

let host;
let persistence;
let currentDoc;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  persistence = fakePersistence();
  currentDoc = new Document({ name: "Two" });
  currentDoc.setText("pie\n  A 1");
});

function makeView(overrides = {}) {
  return createLibraryView({
    host,
    persistence,
    getDocument: () => currentDoc,
    onLoaded: vi.fn(),
    onNew: vi.fn(),
    confirm: vi.fn(() => true),
    ...overrides,
  });
}

function rows() {
  return [...host.querySelectorAll("[data-role='library-row']")];
}

function rowAction(name, action) {
  const row = rows().find((r) => r.dataset.name === name);
  return row.querySelector(`[data-action="${action}"]`);
}

// ── listing ──────────────────────────────────────────────────────────────

describe("library: listing", () => {
  it("lists saved diagrams, most recent first", () => {
    makeView();
    expect(rows().map((r) => r.dataset.name)).toEqual(["Two", "One"]);
  });
});

// ── save ─────────────────────────────────────────────────────────────────

describe("library: save", () => {
  it("prefills the name field with the document's name", () => {
    makeView();
    expect(host.querySelector('[data-role="library-name"]').value).toBe("Two");
  });

  it("saves the document under a new name and refreshes the list", () => {
    makeView();
    host.querySelector('[data-role="library-name"]').value = "Three";
    host.querySelector('[data-role="library-save"]').dispatchEvent(new Event("click"));
    expect(persistence.named["Three"]).toBeDefined();
    expect(currentDoc.name).toBe("Three");
    expect(rows().map((r) => r.dataset.name)).toContain("Three");
  });

  it("asks for confirmation when the name already exists, then overwrites", () => {
    const confirm = vi.fn(() => false);
    makeView({ confirm });
    const nameInput = host.querySelector('[data-role="library-name"]');
    nameInput.value = "One"; // exists
    host.querySelector('[data-role="library-save"]').dispatchEvent(new Event("click"));
    expect(confirm).toHaveBeenCalledTimes(1);
    // declined → not overwritten
    expect(persistence.named["One"].text).not.toBe(currentDoc.text);
    expect(host.querySelector('[data-role="library-status"]').textContent).toMatch(/not saved/i);
    confirm.mockReturnValue(true);
    host.querySelector('[data-role="library-save"]').dispatchEvent(new Event("click"));
    expect(persistence.named["One"].text).toBe(currentDoc.text);
  });

  it("shows the error when the name is empty", () => {
    makeView();
    const nameInput = host.querySelector('[data-role="library-name"]');
    nameInput.value = "   ";
    host.querySelector('[data-role="library-save"]').dispatchEvent(new Event("click"));
    expect(host.querySelector('[data-role="library-status"]').textContent.length).toBeGreaterThan(0);
  });

  it("shows the error when persistence itself fails (storage unavailable)", () => {
    const failing = { ...persistence, save: () => {
      throw new Error("Could not save: local storage is unavailable");
    } };
    makeView({ persistence: failing });
    const nameInput = host.querySelector('[data-role="library-name"]');
    nameInput.value = "Three";
    host.querySelector('[data-role="library-save"]').dispatchEvent(new Event("click"));
    expect(host.querySelector('[data-role="library-status"]').textContent).toMatch(/storage/i);
  });
});

// ── load / new ───────────────────────────────────────────────────────────

describe("library: load and new", () => {
  it("loading a row hands its document to the callback", () => {
    const onLoaded = vi.fn();
    makeView({ onLoaded });
    rowAction("One", "load").dispatchEvent(new Event("click"));
    expect(onLoaded).toHaveBeenCalledTimes(1);
    const loaded = onLoaded.mock.calls[0][0];
    expect(loaded.text).toBe("flowchart TD\n  A");
    expect(loaded.name).toBe("One");
  });

  it("'new' calls the new-document callback and clears the name field", () => {
    const onNew = vi.fn();
    makeView({ onNew });
    host.querySelector('[data-role="library-new"]').dispatchEvent(new Event("click"));
    expect(onNew).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[data-role="library-name"]').value).toBe("");
  });
});

// ── rename / delete ──────────────────────────────────────────────────────

describe("library: rename and delete", () => {
  it("rename: confirm renames the entry and refreshes the list", () => {
    makeView();
    rowAction("One", "rename").dispatchEvent(new Event("click"));
    const input = host.querySelector('[data-role="library-rename-input"]');
    expect(input).not.toBeNull();
    expect(input.value).toBe("One");
    input.value = "Uno";
    input.dispatchEvent(new Event("change"));
    expect(persistence.named["Uno"]).toBeDefined();
    expect(persistence.named["One"]).toBeUndefined();
    expect(rows().map((r) => r.dataset.name)).toContain("Uno");
  });

  it("rename: notifies the owner after the library entry is renamed", () => {
    const onRenamed = vi.fn();
    makeView({ onRenamed });
    rowAction("One", "rename").dispatchEvent(new Event("click"));
    const input = host.querySelector('[data-role="library-rename-input"]');
    input.value = "Uno";
    input.dispatchEvent(new Event("change"));
    expect(onRenamed).toHaveBeenCalledWith("One", "Uno");
  });

  it("rename: a conflicting target is reported, not applied", () => {
    makeView();
    rowAction("One", "rename").dispatchEvent(new Event("click"));
    const input = host.querySelector('[data-role="library-rename-input"]');
    input.value = "Two"; // exists
    input.dispatchEvent(new Event("change"));
    expect(persistence.named["One"]).toBeDefined();
    expect(host.querySelector('[data-role="library-status"]').textContent.length).toBeGreaterThan(0);
  });

  it("delete asks for confirmation and removes the entry", () => {
    makeView();
    rowAction("One", "delete").dispatchEvent(new Event("click"));
    expect(persistence.named["One"]).toBeUndefined();
    expect(rows().map((r) => r.dataset.name)).toEqual(["Two"]);
  });

  it("delete without confirmation keeps the entry", () => {
    const confirm = vi.fn(() => false);
    makeView({ confirm });
    rowAction("One", "delete").dispatchEvent(new Event("click"));
    expect(persistence.named["One"]).toBeDefined();
  });
});
