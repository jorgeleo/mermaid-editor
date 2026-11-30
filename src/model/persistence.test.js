import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { Persistence } from "./persistence.js";
import { Document } from "./document.js";
import { InMemoryStorage } from "../../test/setup/storage-shim.js";

let storage;
let warnings;
let persistence;

function makeDocument(name, text) {
  const doc = new Document({ name });
  doc.setText(text);
  return doc;
}

beforeEach(() => {
  storage = makeStorage();
  warnings = [];
  persistence = new Persistence({ storage, warn: (message) => warnings.push(message), debounceMs: 10 });
});

afterEach(() => {
  vi.useRealTimers();
});

// A minimal Storage-duck backed by a Map (the happy-dom window has none by default).
function makeStorage() {
  const data = new Map();
  return {
    get length() { return data.size; },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(String(k), String(v)),
    removeItem: (k) => data.delete(k),
    clear: () => data.clear(),
    _data: data,
  };
}

describe("persistence: named library", () => {
  it("saves a named diagram and lists it", () => {
    persistence.save({ name: "First", document: makeDocument("First", "flowchart TD\n  A --> B") });
    expect(persistence.list().map((entry) => entry.name)).toContain("First");
  });

  it("loads a saved diagram back into a document", () => {
    persistence.save({ name: "First", document: makeDocument("First", "sequenceDiagram\n  A->>B: x") });
    const doc = persistence.load("First");
    expect(doc.name).toBe("First");
    expect(doc.text).toBe("sequenceDiagram\n  A->>B: x");
  });

  it("renames a saved diagram", () => {
    persistence.save({ name: "Old", document: makeDocument("Old", "pie\n  a") });
    persistence.rename("Old", "New");
    expect(persistence.list().map((entry) => entry.name)).toEqual(["New"]);
    expect(persistence.load("New").text).toBe("pie\n  a");
  });

  it("deletes a saved diagram", () => {
    persistence.save({ name: "Old", document: makeDocument("Old", "pie\n  a") });
    persistence.delete("Old");
    expect(persistence.list()).toHaveLength(0);
    expect(persistence.load("Old")).toBeNull();
  });

  it("survives a fresh instance (a page refresh)", () => {
    persistence.save({ name: "Kept", document: makeDocument("Kept", "gantt\n  title T") });
    const reopened = new Persistence({ storage, warn: () => {} });
    expect(reopened.load("Kept").text).toBe("gantt\n  title T");
  });

  it("requires an explicit overwrite when the name already exists", () => {
    persistence.save({ name: "Dup", document: makeDocument("Dup", "a") });
    expect(() => persistence.save({ name: "Dup", document: makeDocument("Dup", "b") })).toThrowError(/already exists/);
    persistence.save({ name: "Dup", document: makeDocument("Dup", "b"), overwrite: true });
    expect(persistence.load("Dup").text).toBe("b");
    expect(persistence.list()).toHaveLength(1);
  });

  it("rejects saving under an empty name", () => {
    expect(() => persistence.save({ name: "  ", document: makeDocument("x", "a") })).toThrowError(/name/);
  });

  it("throws on rename/delete of missing or clashing names", () => {
    expect(() => persistence.rename("Ghost", "X")).toThrowError(/No diagram/);
    expect(() => persistence.delete("Ghost")).toThrowError(/No diagram/);
    persistence.save({ name: "A", document: makeDocument("A", "a") });
    persistence.save({ name: "B", document: makeDocument("B", "b") });
    expect(() => persistence.rename("A", "B")).toThrowError(/already exists/);
  });
});

describe("persistence: autosaved draft", () => {
  it("debounces rapid saves into one store write, then restores on reopen", () => {
    vi.useFakeTimers();
    const doc = makeDocument("WIP", "flowchart TD\n  A");
    doc.setText("flowchart TD\n  A --> B");

    persistence.saveDraft(doc);
    persistence.saveDraft(doc); // second call collapses into the first timer
    persistence.saveDraft(doc);
    vi.advanceTimersByTime(5_000);

    expect(storage.getItem("mermaid-editor/v1")).not.toBeNull(); // exactly one write
    const reopened = new Persistence({ storage, warn: () => {} });
    const restored = reopened.restoreDraft();
    expect(restored.name).toBe("WIP");
    expect(restored.text).toBe("flowchart TD\n  A --> B");
  });

  it("flushDraft writes the pending draft immediately", () => {
    vi.useFakeTimers();
    persistence.saveDraft(makeDocument("WIP", "pie\n  x"));
    expect(storage.getItem("mermaid-editor/v1")).toBeNull(); // still debounced
    persistence.flushDraft();
    expect(storage.getItem("mermaid-editor/v1")).not.toBeNull();
  });

  it("returns null when no draft was ever saved", () => {
    expect(persistence.restoreDraft()).toBeNull();
  });

  it("clearDraft clears the pending debounced draft and persists the cleared store", () => {
    vi.useFakeTimers();
    persistence.saveDraft(makeDocument("WIP", "pie\n  x"));
    expect(storage.getItem("mermaid-editor/v1")).toBeNull(); // still debounced
    persistence.clearDraft();
    const raw = JSON.parse(storage.getItem("mermaid-editor/v1"));
    expect(raw.draft).toBeNull();
    vi.advanceTimersByTime(5_000); // the pending write never fires
    expect(JSON.parse(storage.getItem("mermaid-editor/v1")).draft).toBeNull();
  });
});

describe("persistence: storage failures", () => {
  it("falls back to in-memory and warns when the storage quota is exceeded", () => {
    const small = new InMemoryStorage(40);
    const failing = new Persistence({ storage: small, warn: (m) => warnings.push(m), debounceMs: 0 });
    expect(() => failing.save({ name: "Big", document: makeDocument("Big", "x".repeat(50)) })).toThrowError(
      /could not save/i
    );

    expect(warnings.some((w) => /storage failed/i.test(w))).toBe(true);
    // The session keeps working: the entry is still visible in memory.
    expect(failing.list().map((e) => e.name)).toContain("Big");
    expect(failing.load("Big").text).toBe("x".repeat(50));
  });

  it("discards a corrupted store and warns", () => {
    storage.setItem("mermaid-editor/v1", "{ not json");
    const fresh = new Persistence({ storage, warn: (m) => warnings.push(m) });
    expect(warnings.some((w) => /corrupted/i.test(w))).toBe(true);
    expect(fresh.list()).toHaveLength(0);
  });

  it("discards a store with an unsupported version and warns", () => {
    storage.setItem("mermaid-editor/v1", JSON.stringify({ version: 99, named: { a: { text: "x", savedAt: 1 } } }));
    const fresh = new Persistence({ storage, warn: (m) => warnings.push(m) });
    expect(warnings.some((w) => /version/i.test(w))).toBe(true);
    expect(fresh.list()).toHaveLength(0);
  });

  it("keeps working when the storage object itself is missing", () => {
    const noStorage = new Persistence({ storage: null, warn: (m) => warnings.push(m) });
    expect(() => noStorage.save({ name: "S", document: makeDocument("S", "pie\n  a") })).toThrowError(
      /could not save/i
    );
    expect(warnings.length).toBeGreaterThan(0);
    expect(noStorage.list().map((e) => e.name)).toContain("S");
  });
});
