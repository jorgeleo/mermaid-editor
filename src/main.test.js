import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { bootstrap, createApp } from "./main.js";
import { Document } from "./model/document.js";
import { registerAdapter, clearRegistry } from "./adapters/registry.js";

// ── fakes ────────────────────────────────────────────────────────────────

function fakeMermaidLib() {
  const lib = {
    initialize() {},
    renderCalls: [],
    async parse(text, { suppressErrors } = {}) {
      if (!String(text).trim() || String(text).includes("BROKEN")) {
        if (suppressErrors) return false;
        throw new Error("Parse error on line 1: syntax error");
      }
      return { diagramType: "flowchart-v2", config: {} };
    },
    async render(id, text) {
      lib.renderCalls.push([id, String(text)]);
      if (String(text).includes("BROKEN")) throw new Error("cannot render");
      const head = String(text).split("\n")[0];
      return { svg: `<svg data-head="${head}" xmlns="http://www.w3.org/2000/svg"></svg>` };
    },
  };
  return lib;
}

// A faithful-enough fake of the CodeMirror 5 surface (mirrors text.test.js).
function fakeCodeMirror() {
  function makeEditor(options = {}) {
    return {
      _value: options.value ?? "",
      _cursor: { line: 0, ch: 0 },
      _listeners: {},
      changeEvents: 0,
      getValue() {
        return this._value;
      },
      setValue(value) {
        this._value = String(value);
        this._cursor = { line: 0, ch: 0 };
      },
      getCursor() {
        return { ...this._cursor };
      },
      setCursor(position) {
        this._cursor = { ...position };
      },
      on(event, callback) {
        (this._listeners[event] ??= []).push(callback);
      },
      // test-only: simulates typing by the user
      simulateInput(value) {
        this._value = String(value);
        this.changeEvents++;
        for (const callback of this._listeners["change"] ?? []) callback({});
      },
    };
  }
  return {
    defineMode() {},
    fromTextArea(textarea, options = {}) {
      return makeEditor(options);
    },
  };
}

function fakePersistence({ draft = null, named = {} } = {}) {
  return {
    list: () => Object.keys(named).map((name) => ({ name, savedAt: 1 })),
    load: (name) => {
      const entry = named[String(name).trim()];
      if (!entry) return null;
      const doc = new Document({ name: String(name).trim() });
      doc.setText(entry.text ?? "");
      return doc;
    },
    save: vi.fn(),
    rename: vi.fn(),
    delete: vi.fn(),
    saveDraft: vi.fn(),
    clearDraft: vi.fn(),
    flushDraft: vi.fn(),
    restoreDraft() {
      if (!draft) return null;
      const doc = new Document({ name: draft.name });
      doc.setText(draft.text);
      return doc;
    },
  };
}

// Minimal stand-in for the flowchart adapter (the real one lands in task 13).
// Elements are "box X" lines; connect adds "A --> B" lines; remove deletes lines.
function fakeFlowchartAdapter() {
  return {
    type: "flowchart",
    parseLine(line) {
      const m = line.match(/^box (\S+)$/);
      return m ? { kind: "node", id: m[1] } : null;
    },
    renderLine(entry) {
      return entry.kind === "node" ? `box ${entry.id}` : entry.raw;
    },
    palette() {
      return [{ op: "addNode", label: "Node" }];
    },
    properties() {
      return [{ key: "label", label: "Label", kind: "text" }];
    },
    parse(text) {
      return {
        elements: [...String(text).matchAll(/^box (\S+)$/gm)].map((m) => ({
          id: m[1],
          kind: "node",
        })),
      };
    },
    apply(text, op) {
      switch (op.op) {
        case "addNode":
          return `${text.trimEnd()}\nbox ${op.id ?? "N"}`;
        case "connect":
          return `${text.trimEnd()}\n${op.from} --> ${op.to}`;
        case "remove":
          return String(text)
            .split("\n")
            .filter((line) => !line.includes(op.id))
            .join("\n");
        case "setProperty":
          return text;
        case "addOperation": {
          if (op.kind !== "subDiagram") throw new Error(`unknown addOperation kind "${op.kind}"`);
          const name = (op.name ?? "").trim();
          return `${String(text).trimEnd()}\n%% sub-diagram: "${name}"`;
        }
        case "setSubDiagramName": {
          const oldName = String(op.name ?? "");
          const newName = String(op.newName ?? "");
          if (newName.includes('"')) {
            throw new Error("sub-diagram reference name cannot contain a double quote");
          }
          return String(text)
            .split("\n")
            .map((line, index) => {
              const trimmed = line.trim();
              const m = trimmed.match(/^%%\s*sub-diagram\s*:\s*"([^"]*)"\s*$/);
              if (!m) return line;
              if (op.index != null && index !== Number(op.index)) return line;
              if (m[1].trim() !== oldName) return line;
              const indent = line.slice(0, line.length - line.trimStart().length);
              return `${indent}%% sub-diagram: "${newName}"`;
            })
            .join("\n");
        }
        default:
          throw new Error(`unknown op ${op.op}`);
      }
    },
    locate(svg, id) {
      return {
        getBoundingClientRect: () => ({
          x: 10,
          y: 10,
          width: 30,
          height: 10,
          left: 10,
          top: 10,
          right: 40,
          bottom: 20,
        }),
      };
    },
  };
}

// ── bootstrap (CDN wiring) ───────────────────────────────────────────────

let root;

beforeEach(() => {
  root = document.createElement("div");
  root.id = "app";
  document.body.appendChild(root);
});

afterEach(() => {
  vi.useRealTimers();
  clearRegistry();
  root.remove();
});

describe("bootstrap library loading", () => {
  it("shows a visible error notice when the mermaid CDN fails and does not crash", async () => {
    const failure = new Error("could not load mermaid from the CDN");
    const result = await bootstrap({
      root,
      loadMermaid: () => Promise.reject(failure),
      getCodeMirror: () => ({ fake: true }),
    });
    expect(result).toBeNull();
    const notice = root.querySelector("[data-role='error-notice']");
    expect(notice).not.toBeNull();
    expect(notice.classList.contains("hidden")).toBe(false);
    expect(notice.textContent).toContain("could not load mermaid");
  });

  it("shows a visible error notice when CodeMirror is missing and does not crash", async () => {
    const result = await bootstrap({
      root,
      loadMermaid: () => Promise.resolve(fakeMermaidLib()),
      getCodeMirror: () => {
        throw new Error("CodeMirror did not load");
      },
    });
    expect(result).toBeNull();
    const notice = root.querySelector("[data-role='error-notice']");
    expect(notice).not.toBeNull();
    expect(notice.textContent).toContain("CodeMirror");
  });

  it("mounts the full app when both libraries load", async () => {
    const result = await bootstrap({
      root,
      loadMermaid: () => Promise.resolve(fakeMermaidLib()),
      getCodeMirror: () => fakeCodeMirror(),
    });
    expect(result).not.toBeNull();
    expect(result.shell).toBeTypeOf("object");
    expect(result.app).toBeTypeOf("object");
    expect(root.querySelector("[data-role='error-notice']")).toBeNull();
    expect(root.querySelectorAll("button[data-tab]")).toHaveLength(2);
    const typeSelector = root.querySelector('[data-role="type-selector"]');
    expect(typeSelector).not.toBeNull();
    expect(root.querySelector('[data-role="toolbar"]').contains(typeSelector)).toBe(true);
    expect(root.querySelector('[data-panel="properties"]').contains(typeSelector)).toBe(false);
    expect(root.querySelector('[data-role="app-title"]').textContent).toBe("Mermaid Sketcher - Untitled");
    expect(root.querySelector('[data-role="library-list"]')).not.toBeNull();
  });
});

// ── the app: sync loops ──────────────────────────────────────────────────

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function makeApp(overrides = {}) {
  clearRegistry();
  registerAdapter(fakeFlowchartAdapter());
  const mermaid = fakeMermaidLib();
  const app = createApp({
    root,
    mermaid,
    CodeMirror: fakeCodeMirror(),
    persistence: overrides.persistence ?? fakePersistence(),
    confirm: vi.fn(() => true),
    prompt: vi.fn(() => null),
    ...overrides,
  });
  app.mermaid = mermaid;
  return app;
}

describe("app: initial state", () => {
  it("renders the current document and shows it in the text editor on start", async () => {
    const app = makeApp({ document: new Document({ text: "flowchart TD\nbox A\nbox B" }) });
    await app.ready;
    expect(root.querySelector(".canvas-host svg")?.getAttribute("data-head")).toBe("flowchart TD");
    expect(app.text.editor.getValue()).toBe("flowchart TD\nbox A\nbox B");
    expect(app.canvas.overlay.getBoxes().sort()).toEqual(["A", "B"]);
  });
});

describe("app: text → canvas loop", () => {
  it("a text edit re-renders the canvas", async () => {
    vi.useFakeTimers();
    const app = makeApp();
    await app.ready;
    app.text.editor.simulateInput("box A\nbox B");
    await vi.runAllTimersAsync();
    expect(app.mermaid.renderCalls.at(-1)[1]).toBe("box A\nbox B");
    expect(root.querySelector(".canvas-host svg")).not.toBeNull();
  });

  it("invalid text shows the banner, keeps the last good canvas, and resumes when valid", async () => {
    vi.useFakeTimers();
    const app = makeApp({ document: new Document({ text: "flowchart TD\nbox A\nbox B" }) });
    await app.ready;
    const banner = root.querySelector('[data-tab-panel="text"] [data-role="error-banner"]');

    app.text.editor.simulateInput("flowchart TD\nBROKEN box");
    await vi.runAllTimersAsync();
    expect(banner.classList.contains("hidden")).toBe(false);
    expect(banner.textContent.length).toBeGreaterThan(0);
    expect(app.canvas.overlay.getBoxes().sort()).toEqual(["A", "B"]); // untouched

    app.text.editor.simulateInput("flowchart TD\nbox A\nbox B\nbox C");
    await vi.runAllTimersAsync();
    expect(banner.classList.contains("hidden")).toBe(true);
    expect(app.canvas.overlay.getBoxes().sort()).toEqual(["A", "B", "C"]);
  });
});

describe("app: canvas → text loop", () => {
  it("a connect gesture updates the text through the model", async () => {
    const app = makeApp({ document: new Document({ text: "flowchart TD\nbox A\nbox B" }) });
    await app.ready;
    app.canvas.overlay.boxFor("A").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    app.canvas.overlay.boxFor("B").dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    expect(app.text.editor.getValue()).toContain("A --> B");
    expect(app.document.text).toContain("A --> B");
  });

  it("dropping a palette item updates the text through the model", async () => {
    const app = makeApp();
    await app.ready;
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    drop.dataTransfer = {
      getData: (type) =>
        type === "application/x-mermaid-op" ? JSON.stringify({ op: "addNode" }) : "",
    };
    app.canvas.overlayHost.dispatchEvent(drop);
    await flush();
    expect(app.text.editor.getValue()).toContain("box N");
  });

  it("the Delete key removes the selected element through the model", async () => {
    const app = makeApp({ document: new Document({ text: "flowchart TD\nbox A\nbox B" }) });
    await app.ready;
    app.canvas.overlay.boxFor("A").dispatchEvent(new Event("click"));
    app.canvas.canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    await flush();
    expect(app.text.editor.getValue()).not.toContain("box A");
    expect(app.text.editor.getValue()).toContain("box B");
  });

  it("a property field change routes through the model", async () => {
    const app = makeApp({ document: new Document({ text: "flowchart TD\nbox A" }) });
    await app.ready;
    app.canvas.overlay.boxFor("A").dispatchEvent(new Event("click"));
    const input = root.querySelector('input[data-key="label"]');
    expect(input).not.toBeNull();
    input.value = "Renamed";
    input.dispatchEvent(new Event("change"));
    await flush();
    // The fake adapter's setProperty is a no-op on text, but the field must
    // round-trip through the model without error.
    expect(app.document.text).toBe("flowchart TD\nbox A");
  });
});

describe("app: type switch", () => {
  it("a confirmed switch replaces the document with the new type's stub and re-renders", async () => {
    const app = makeApp();
    await app.ready;
    const select = root.querySelector('[data-role="type-selector"]');
    select.value = "sequence";
    select.dispatchEvent(new Event("change"));
    expect(app.document.text).toBe("sequenceDiagram\n");
    expect(app.text.editor.getValue()).toBe("sequenceDiagram\n");
    await flush();
    expect(app.mermaid.renderCalls.at(-1)[1]).toBe("sequenceDiagram\n");
    // Sequence has no adapter registered yet → read-only canvas, no boxes.
    expect(app.canvas.overlay.getBoxes()).toHaveLength(0);
  });

  it("a declined switch keeps the document unchanged", async () => {
    const app = makeApp({ document: new Document({ text: "flowchart TD\nbox A" }), confirm: vi.fn(() => false) });
    await app.ready;
    const select = root.querySelector('[data-role="type-selector"]');
    select.value = "sequence";
    select.dispatchEvent(new Event("change"));
    expect(app.document.text).toBe("flowchart TD\nbox A");
    expect(app.text.editor.getValue()).toBe("flowchart TD\nbox A");
  });
});

describe("app: read-only deferred types", () => {
  it("a deferred type in the text renders on the canvas but exposes no palette, boxes, or gestures", async () => {
    vi.useFakeTimers();
    const app = makeApp();
    await app.ready;
    app.text.editor.simulateInput("pie\n  A 1");
    await vi.runAllTimersAsync();
    // rendered by mermaid, but:
    expect(root.querySelector(".canvas-host svg")).not.toBeNull();
    expect(root.querySelectorAll(".palette-item")).toHaveLength(0); // palette emptied
    expect(app.canvas.overlay.getBoxes()).toHaveLength(0); // no overlay boxes
    // gestures are inert: dispatching a connect does nothing
    app.canvas.overlay.setBoxes([
      { id: "X", x: 0, y: 0, w: 10, h: 10 },
      { id: "Y", x: 20, y: 0, w: 10, h: 10 },
    ]);
    app.canvas.overlay.boxFor("X").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    app.canvas.overlay.boxFor("Y").dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    expect(app.document.text).toBe("pie\n  A 1"); // unchanged
  });
});

describe("app: draft restore + autosave", () => {
  it("restores a saved draft on init when no document is given", async () => {
    const persistence = fakePersistence({ draft: { name: "Work", text: "box A" } });
    const app = createApp({
      root,
      mermaid: fakeMermaidLib(),
      CodeMirror: fakeCodeMirror(),
      persistence,
      confirm: vi.fn(() => true),
    });
    await app.ready;
    expect(app.document.text).toBe("box A");
    expect(app.document.name).toBe("Work");
  });

  it("autosaves the draft on document changes", async () => {
    vi.useFakeTimers();
    const persistence = fakePersistence();
    const app = createApp({
      root,
      mermaid: fakeMermaidLib(),
      CodeMirror: fakeCodeMirror(),
      persistence,
      document: new Document({ text: "box A" }),
      confirm: vi.fn(() => true),
    });
    await app.ready;
    const callsBefore = persistence.saveDraft.mock.calls.length;
    app.text.editor.simulateInput("box A\nbox B");
    await vi.runAllTimersAsync();
    expect(persistence.saveDraft.mock.calls.length).toBeGreaterThan(callsBefore);
  });
});

// ── the app: sub-diagram symbol flow (task 3.3) ────────────────────────────

describe("app: sub-diagram symbol flow", () => {
  it("dropping the Sub-diagram chip appends the reference line and a symbol appears", async () => {
    const app = makeApp({ document: new Document({ text: "flowchart TD\nbox A" }) });
    await app.ready;
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    drop.dataTransfer = {
      getData: (type) =>
        type === "application/x-mermaid-op"
          ? JSON.stringify({ op: "addOperation", kind: "subDiagram" })
          : "",
    };
    app.canvas.overlayHost.dispatchEvent(drop);
    await flush();
    expect(app.document.text).toContain('%% sub-diagram: ""');
    const symbol = root.querySelector(".canvas__symbol");
    expect(symbol).not.toBeNull();
    expect(symbol.title).toBe("Sub-diagram");
  });

  it("clicking a named symbol dispatches the navigation op", async () => {
    const app = makeApp({ document: new Document({ text: 'flowchart TD\nbox A\n%% sub-diagram: "child"' }) });
    await app.ready;
    const seen = [];
    app.onNavigateSubDiagram = (name) => seen.push(name);
    root.querySelector('.canvas__symbol[data-name="child"]').dispatchEvent(new Event("click"));
    await flush();
    expect(seen).toEqual(["child"]);
  });

  it("clicking an unnamed symbol prompts and writes the name into the line in place", async () => {
    const app = makeApp({
      document: new Document({ text: 'flowchart TD\nbox A\n%% sub-diagram: ""' }),
      prompt: vi.fn(() => "child"),
    });
    await app.ready;
    root.querySelector('.canvas__symbol[data-name=""]').dispatchEvent(new Event("click"));
    await flush();
    expect(app.document.text).toBe('flowchart TD\nbox A\n%% sub-diagram: "child"');
    expect(root.querySelector(".canvas__symbol").textContent).toBe("child");
    expect(app.document.text.match(/%% sub-diagram/g)).toHaveLength(1);
  });

  it("prompt cancel is a no-op", async () => {
    const app = makeApp({
      document: new Document({ text: 'flowchart TD\nbox A\n%% sub-diagram: ""' }),
      prompt: vi.fn(() => null),
    });
    await app.ready;
    root.querySelector('.canvas__symbol[data-name=""]').dispatchEvent(new Event("click"));
    await flush();
    expect(app.document.text).toBe('flowchart TD\nbox A\n%% sub-diagram: ""');
    expect(root.querySelector(".canvas__symbol").textContent).toBe("");
  });

  it("an empty prompt submission is a no-op", async () => {
    const app = makeApp({
      document: new Document({ text: 'flowchart TD\nbox A\n%% sub-diagram: ""' }),
      prompt: vi.fn(() => "   "),
    });
    await app.ready;
    root.querySelector('.canvas__symbol[data-name=""]').dispatchEvent(new Event("click"));
    await flush();
    expect(app.document.text).toBe('flowchart TD\nbox A\n%% sub-diagram: ""');
  });

  it("writes the new name into the clicked reference line, not sibling lines", async () => {
    const app = makeApp({
      document: new Document({ text: 'flowchart TD\n%% sub-diagram: ""\n%% sub-diagram: ""' }),
      prompt: vi.fn(() => "child"),
    });
    await app.ready;
    const symbols = root.querySelectorAll(".canvas__symbol");
    expect(symbols).toHaveLength(2);
    symbols[1].dispatchEvent(new Event("click"));
    await flush();
    expect(app.document.text).toBe('flowchart TD\n%% sub-diagram: ""\n%% sub-diagram: "child"');
  });
});

// ── the app: inner view navigation (task 4.1) ─────────────────────────────

describe("app: inner view navigation", () => {
  const parentText = 'flowchart TD\nbox A\n%% sub-diagram: "child"\n';
  const childText = 'flowchart TD\nbox B\n';

  function makeParentApp(overrides = {}) {
    return makeApp({
      document: new Document({ name: "parent", text: parentText }),
      persistence: fakePersistence({
        named: { child: { text: childText }, grandchild: { text: "flowchart TD\nbox C\n" } },
      }),
      ...overrides,
    });
  }

  it("clicking a named symbol loads the named sub-diagram into the workspace (text + name)", async () => {
    const app = makeParentApp();
    await app.ready;
    root.querySelector('.canvas__symbol[data-name="child"]').dispatchEvent(new Event("click"));
    expect(app.document.text).toBe(childText);
    expect(app.document.name).toBe("child");
  });

  it("shows the back-to-parent control once a parent is open", async () => {
    const app = makeParentApp();
    await app.ready;
    const button = root.querySelector('[data-role="back-button"]');
    expect(button.classList.contains("hidden")).toBe(true); // initially hidden
    root.querySelector('.canvas__symbol[data-name="child"]').dispatchEvent(new Event("click"));
    await flush();
    expect(root.querySelector('[data-role="back-button"]').classList.contains("hidden")).toBe(false);
  });

  it("persists edits to the sub-diagram draft while inside the inner view", async () => {
    vi.useFakeTimers();
    const persistence = fakePersistence({ named: { child: { text: childText } } });
    const app = makeParentApp({ persistence });
    await app.ready;
    await vi.runAllTimersAsync();
    root.querySelector('.canvas__symbol[data-name="child"]').dispatchEvent(new Event("click"));
    await vi.runAllTimersAsync();
    const callsBefore = persistence.saveDraft.mock.calls.length;
    app.text.editor.simulateInput(childText + "box D\n");
    await vi.runAllTimersAsync();
    expect(persistence.saveDraft.mock.calls.length).toBeGreaterThan(callsBefore);
    expect(persistence.saveDraft.mock.calls.at(-1)[0].text).toBe(childText + "box D\n");
  });

  it("back control restores the parent (text + name) and hides itself", async () => {
    const app = makeParentApp();
    await app.ready;
    root.querySelector('.canvas__symbol[data-name="child"]').dispatchEvent(new Event("click"));
    await flush();
    const button = root.querySelector('[data-role="back-button"]');
    expect(button.classList.contains("hidden")).toBe(false);
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(app.document.text).toBe(parentText);
    expect(app.document.name).toBe("parent");
    expect(root.querySelector('[data-role="back-button"]').classList.contains("hidden")).toBe(true);
  });

  it("supports nested navigation (parent → child → grandchild, back restores each level)", async () => {
    const app = makeParentApp({
      document: new Document({
        name: "parent",
        text: 'flowchart TD\n%% sub-diagram: "child"\n',
      }),
      persistence: fakePersistence({
        named: {
          child: { text: 'flowchart TD\n%% sub-diagram: "grandchild"\n' },
          grandchild: { text: "flowchart TD\nbox C\n" },
        },
      }),
    });
    await app.ready;
    root.querySelector('.canvas__symbol[data-name="child"]').dispatchEvent(new Event("click"));
    await flush();
    expect(app.document.name).toBe("child");
    expect(root.querySelector('[data-role="app-title"]').textContent).toBe("Mermaid Sketcher - child");
    root.querySelector('.canvas__symbol[data-name="grandchild"]').dispatchEvent(new Event("click"));
    await flush();
    expect(app.document.name).toBe("grandchild");
    expect(app.document.text).toBe("flowchart TD\nbox C\n");
    root.querySelector('[data-role="back-button"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(app.document.name).toBe("child");
    // second back restores the parent
    root.querySelector('[data-role="back-button"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(app.document.name).toBe("parent");
    expect(app.document.text).toBe('flowchart TD\n%% sub-diagram: "child"\n');
    expect(root.querySelector('[data-role="app-title"]').textContent).toBe("Mermaid Sketcher - parent");
  });

  it("a missing name prompts and creates an empty diagram of the same type, keeping the parent reachable", async () => {
    const app = makeParentApp({
      document: new Document({ name: "parent", text: 'flowchart TD\nbox A\n%% sub-diagram: "missing"\n' }),
      confirm: vi.fn(() => true),
    });
    await app.ready;
    root.querySelector('.canvas__symbol[data-name="missing"]').dispatchEvent(new Event("click"));
    await flush();
    expect(app.document.name).toBe("missing");
    expect(app.document.text).toBe("flowchart TD\n"); // empty stub of the same type
    // the parent stays reachable: back restores it
    root.querySelector('[data-role="back-button"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(app.document.text).toBe('flowchart TD\nbox A\n%% sub-diagram: "missing"\n');
    expect(app.document.name).toBe("parent");
  });

  it("a declined create leaves the parent untouched", async () => {
    const app = makeParentApp({
      document: new Document({ name: "parent", text: 'flowchart TD\nbox A\n%% sub-diagram: "missing"\n' }),
      confirm: vi.fn(() => false),
    });
    await app.ready;
    root.querySelector('.canvas__symbol[data-name="missing"]').dispatchEvent(new Event("click"));
    await flush();
    expect(app.document.text).toBe('flowchart TD\nbox A\n%% sub-diagram: "missing"\n');
    expect(app.document.name).toBe("parent");
    expect(root.querySelector('[data-role="back-button"]').classList.contains("hidden")).toBe(true);
  });
});


// ── the app: toolbar New / Save + library modal (task 5.3) ────────────────

describe("app: toolbar New flow", () => {
  function makeNestedApp(overrides = {}) {
    const persistence = fakePersistence({
      named: { a: { text: 'flowchart TD\n%% sub-diagram: "b"\n' }, b: { text: 'flowchart TD\nbox B\n' } },
    });
    const app = makeApp({
      document: new Document({ name: "parent", text: 'flowchart TD\n%% sub-diagram: "a"\n' }),
      persistence,
      ...overrides,
    });
    return app;
  }

  it("New starts a fresh empty diagram of the current type, clears the navigation stack and resets the draft", async () => {
    const persistence = fakePersistence({
      named: { a: { text: 'flowchart TD\n%% sub-diagram: "b"\n' }, b: { text: 'flowchart TD\nbox B\n' } },
    });
    const app = makeApp({
      document: new Document({ name: "parent", text: 'flowchart TD\n%% sub-diagram: "a"\n' }),
      persistence,
    });
    await app.ready;
    // navigate parent → a → b so the stack is non-empty
    root.querySelector('.canvas__symbol[data-name="a"]').dispatchEvent(new Event("click"));
    await flush();
    expect(app.document.name).toBe("a");
    root.querySelector('.canvas__symbol[data-name="b"]').dispatchEvent(new Event("click"));
    await flush();
    expect(app.document.name).toBe("b");
    // plain guard: the fresh stub is typed like the current type
    root.querySelector("button[data-action='new']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(app.document.name).toBe("Untitled");
    expect(app.document.text).toBe("flowchart TD\n");
    expect(root.querySelector('[data-role="back-button"]').classList.contains("hidden")).toBe(true);
    expect(persistence.clearDraft).toHaveBeenCalledOnce();
  });

  it("New starts an empty diagram even when the stack is empty", async () => {
    const persistence = fakePersistence();
    const app = makeApp({
      document: new Document({ name: "parent", text: "flowchart TD\nbox A\n" }),
      persistence,
    });
    await app.ready;
    root.querySelector("button[data-action='new']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(app.document.name).toBe("Untitled");
    expect(app.document.text).toBe("flowchart TD\n");
    expect(persistence.clearDraft).toHaveBeenCalledOnce();
  });
});

describe("app: toolbar Save flow", () => {
  it("Save prompts for the name (defaulting to the current name) and saves to the library", async () => {
    const persistence = fakePersistence();
    const prompt = vi.fn(() => "renamed");
    const app = makeApp({
      document: new Document({ name: "parent", text: "flowchart TD\nbox A\n" }),
      persistence,
      prompt,
    });
    await app.ready;
    root.querySelector("button[data-action='save']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(prompt).toHaveBeenCalledOnce();
    const [message, defaultName] = prompt.mock.calls[0];
    expect(defaultName).toBe("parent");
    expect(persistence.save).toHaveBeenCalledWith({
      name: "renamed",
      document: app.document,
    });
    expect(app.document.name).toBe("renamed");
    expect(root.querySelector('[data-role="app-title"]').textContent).toBe("Mermaid Sketcher - renamed");
  });

  it("Save asks for overwrite confirmation when the name is taken", async () => {
    const persistence = fakePersistence();
    persistence.save.mockImplementation(({ name, overwrite = false }) => {
      if (overwrite) return;
      throw new Error(`A diagram named "${name}" already exists`);
    });
    const confirm = vi.fn(() => true);
    const prompt = vi.fn(() => "taken-name");
    const app = makeApp({
      document: new Document({ name: "parent", text: "flowchart TD\nbox A\n" }),
      persistence,
      confirm,
      prompt,
    });
    await app.ready;
    root.querySelector("button[data-action='save']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(confirm).toHaveBeenCalledOnce();
    expect(persistence.save).toHaveBeenCalledTimes(2);
    expect(persistence.save.mock.calls[1][0]).toEqual({
      name: "taken-name",
      document: app.document,
      overwrite: true,
    });
  });

  it("Save leaves the document unchanged when the overwrite is declined", async () => {
    const persistence = fakePersistence();
    persistence.save.mockImplementation(() => { throw new Error('A diagram named "taken-name" already exists'); });
    const confirm = vi.fn(() => false);
    const prompt = vi.fn(() => "taken-name");
    const app = makeApp({
      document: new Document({ name: "parent", text: "flowchart TD\nbox A\n" }),
      persistence,
      confirm,
      prompt,
    });
    await app.ready;
    root.querySelector("button[data-action='save']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(confirm).toHaveBeenCalledOnce();
    expect(persistence.save).toHaveBeenCalledOnce();
    expect(app.document.name).toBe("parent");
  });

  it("Save is a no-op when the prompt is cancelled or empty", async () => {
    for (const answer of [null, "   "]) {
      const persistence = fakePersistence();
      const app = makeApp({
        document: new Document({ name: "parent", text: "flowchart TD\nbox A\n" }),
        persistence,
        prompt: vi.fn(() => answer),
      });
      await app.ready;
      root.querySelector("button[data-action='save']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await flush();
      expect(persistence.save).not.toHaveBeenCalled();
    }
  });
});

describe("app: library modal", () => {
  it("Library opens the modal, the close button closes it", async () => {
    const app = makeApp({ document: new Document({ name: "parent", text: "flowchart TD\nbox A\n" }) });
    await app.ready;
    const modal = root.querySelector('[data-role="modal"]');
    expect(modal.classList.contains("hidden")).toBe(true);
    root.querySelector("button[data-action='library']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(modal.classList.contains("hidden")).toBe(false);
    root.querySelector('[data-role="modal-close"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(modal.classList.contains("hidden")).toBe(true);
  });

  it("clicking the backdrop closes the modal", async () => {
    const app = makeApp({ document: new Document({ name: "parent", text: "flowchart TD\nbox A\n" }) });
    await app.ready;
    root.querySelector("button[data-action='library']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(root.querySelector('[data-role="modal"]').classList.contains("hidden")).toBe(false);
    root.querySelector('[data-role="modal-backdrop"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(root.querySelector('[data-role="modal"]').classList.contains("hidden")).toBe(true);
  });

  it("the library view is mounted inside the modal", async () => {
    const app = makeApp({ document: new Document({ name: "parent", text: "flowchart TD\nbox A\n" }) });
    await app.ready;
    expect(root.querySelector('[data-role="modal-body"] [data-role="library-list"]')).not.toBeNull();
  });

  it("renaming the active library diagram updates the header", async () => {
    const app = makeApp({
      document: new Document({ name: "parent", text: "flowchart TD\nbox A\n" }),
      persistence: fakePersistence({ named: { parent: { text: "flowchart TD\nbox A\n" } } }),
    });
    await app.ready;
    root.querySelector("button[data-action='library']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    root.querySelector('[data-role="library-row"][data-name="parent"] [data-action="rename"]')
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const input = root.querySelector('[data-role="library-rename-input"]');
    input.value = "renamed parent";
    input.dispatchEvent(new Event("change"));
    await flush();
    expect(app.document.name).toBe("renamed parent");
    expect(root.querySelector('[data-role="app-title"]').textContent).toBe("Mermaid Sketcher - renamed parent");
  });
});

// ── the app: toolbar Export wiring (task 6.3) ─────────────────────────────

describe("app: toolbar Export wiring", () => {
  function makeExportApp(overrides = {}) {
    const persistence = fakePersistence({
      named: { child: { text: 'flowchart TD\nbox C\n' } },
    });
    const clipboard = { writeText: vi.fn(async () => {}) };
    const app = makeApp({
      document: new Document({ name: "parent", text: 'flowchart TD\n%% sub-diagram: "child"\n' }),
      persistence,
      clipboard,
      ...overrides,
    });
    return { app, clipboard, persistence };
  }

  it("Export enables the button, builds the markdown from the current document + library, and shows it in the modal", async () => {
    const { app } = makeExportApp();
    await app.ready;
    expect(root.querySelector("button[data-action='export']").disabled).toBe(false);
    root.querySelector("button[data-action='export']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    const modal = root.querySelector('[data-role="export-modal"]');
    expect(modal.classList.contains("hidden")).toBe(false);
    const text = root.querySelector('[data-role="export-text"]');
    expect(text.textContent).toContain("# parent");
    expect(text.textContent).toContain("## Sub-diagram: child");
    expect(text.textContent).toContain("- [child](#sub-diagram-child)");
  });

  it("Export shows warnings for a missing sub-diagram but still completes", async () => {
    const persistence = fakePersistence({ named: {} }); // "child" missing
    const app = makeApp({
      document: new Document({ name: "parent", text: 'flowchart TD\n%% sub-diagram: "child"\n' }),
      persistence,
    });
    await app.ready;
    root.querySelector("button[data-action='export']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    const warnings = root.querySelector('[data-role="export-warnings"]');
    expect(warnings.textContent).toContain("missing");
    expect(root.querySelector('[data-role="export-text"]').textContent).toContain("- [child](#sub-diagram-child)");
  });

  it("Copy button copies the markdown to the injected clipboard", async () => {
    const { app, clipboard } = makeExportApp();
    await app.ready;
    root.querySelector("button[data-action='export']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    root.querySelector('[data-role="export-copy"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(clipboard.writeText).toHaveBeenCalledOnce();
    const markdown = clipboard.writeText.mock.calls[0][0];
    expect(markdown).toContain("# parent");
    expect(markdown).toContain("## Sub-diagram: child");
  });

  it("the close button and the backdrop hide the export modal", async () => {
    const { app } = makeExportApp();
    await app.ready;
    root.querySelector("button[data-action='export']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(root.querySelector('[data-role="export-modal"]').classList.contains("hidden")).toBe(false);
    root.querySelector('[data-role="export-modal-close"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(root.querySelector('[data-role="export-modal"]').classList.contains("hidden")).toBe(true);
    // reopen, then close via the backdrop
    root.querySelector("button[data-action='export']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    root.querySelector('[data-role="export-modal-backdrop"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(root.querySelector('[data-role="export-modal"]').classList.contains("hidden")).toBe(true);
  });

  it("Export does not include the sub-diagram block when its reference line is removed", async () => {
    const persistence = fakePersistence({ named: { child: { text: 'flowchart TD\nbox C\n' } } });
    const app = makeApp({
      document: new Document({ name: "parent", text: 'flowchart TD\nbox C\n' }),
      persistence,
    });
    await app.ready;
    root.querySelector("button[data-action='export']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    const text = root.querySelector('[data-role="export-text"]');
    expect(text.textContent).toContain("# parent");
    expect(text.textContent).not.toContain("## Sub-diagram: child");
  });
});

// ── the app: toolbar Import wiring (task 7.3) ────────────────────────────

describe("app: toolbar Import wiring", () => {
  function makeImportApp(overrides = {}) {
    const persistence = fakePersistence();
    const importFile = vi.fn(async () => ({
      name: "import.md",
      text: "# Child\n\n```mermaid\nflowchart TD\nbox C\n```\n\n# Parent\n\n```mermaid\nflowchart TD\nbox P\n```\n",
    }));
    const app = makeApp({
      document: new Document({ name: "parent", text: "flowchart TD\nbox A\n" }),
      persistence,
      importFile,
      confirm: vi.fn(() => true),
      ...overrides,
    });
    return { app, importFile, persistence };
  }

  it("Import enables the button, reads the file, parses and saves one library diagram per heading", async () => {
    const { app, persistence, importFile } = makeImportApp();
    await app.ready;
    expect(root.querySelector("button[data-action='import']").disabled).toBe(false);
    root.querySelector("button[data-action='import']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    await flush();
    expect(importFile).toHaveBeenCalledOnce();
    expect(persistence.save).toHaveBeenCalledTimes(2);
    const names = persistence.save.mock.calls.map((c) => c[0].name);
    expect(names).toContain("Child");
    expect(names).toContain("Parent");
  });

  it("reports a summary line with imported and skipped counts", async () => {
    const { app, persistence } = makeImportApp();
    await app.ready;
    root.querySelector("button[data-action='import']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    await flush();
    const status = root.querySelector('[data-role="library-status"]');
    expect(status.textContent).toContain("2 imported");
    expect(status.textContent).toContain("0 skipped");
  });

  it("asks for overwrite confirmation on a taken name; decline → skipped, confirm → overwrite", async () => {
    const persistence = fakePersistence();
    persistence.save.mockImplementation(({ name, overwrite = false }) => {
      if (overwrite) return;
      throw new Error(`A diagram named "${name}" already exists`);
    });
    const confirm = vi.fn(() => true);
    const { app } = makeImportApp({ persistence, confirm });
    await app.ready;
    root.querySelector("button[data-action='import']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    await flush();
    expect(confirm).toHaveBeenCalledTimes(2); // both diagrams exist
    expect(persistence.save).toHaveBeenCalledTimes(4); // failed attempt + overwrite each
    const status = root.querySelector('[data-role="library-status"]');
    expect(status.textContent).toContain("2 imported");
    expect(status.textContent).toContain("0 skipped");
  });

  it("a declined overwrite skips the diagram and reports it", async () => {
    const persistence = fakePersistence();
    persistence.save.mockImplementation(() => { throw new Error('A diagram named "Child" already exists'); });
    const confirm = vi.fn(() => false);
    const { app } = makeImportApp({ persistence, confirm });
    await app.ready;
    root.querySelector("button[data-action='import']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    await flush();
    expect(confirm).toHaveBeenCalledTimes(2); // Child (taken) and Parent (taken — our save mock always throws)
    const status = root.querySelector('[data-role="library-status"]');
    expect(status.textContent).toContain("0 imported");
    expect(status.textContent).toContain("2 skipped");
  });

  it("a malformed fence is still saved to the library with the text intact", async () => {
    const persistence = fakePersistence();
    const imported = vi.fn(async () => ({
      name: "malformed.md",
      text: "# Malformed\n\n```mermaid\nnot a real diagram\n```\n",
    }));
    const app = makeApp({
      document: new Document({ name: "parent", text: "flowchart TD\nbox A\n" }),
      persistence,
      importFile: imported,
      confirm: vi.fn(() => true),
    });
    await app.ready;
    root.querySelector("button[data-action='import']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    await flush();
    expect(persistence.save).toHaveBeenCalledOnce();
    expect(persistence.save.mock.calls[0][0].document.text).toBe("not a real diagram");
  });

  it("a missing case: an empty file shows a warning in the summary", async () => {
    const importFile = vi.fn(async () => ({ name: "empty.md", text: "" }));
    const app = makeApp({
      document: new Document({ name: "parent", text: "flowchart TD\nbox A\n" }),
      importFile,
    });
    await app.ready;
    root.querySelector("button[data-action='import']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    await flush();
    const status = root.querySelector('[data-role="library-status"]');
    expect(status.textContent).toMatch(/empty/i);
  });

  it("the library modal opens after import showing the summary", async () => {
    const { app } = makeImportApp();
    await app.ready;
    root.querySelector("button[data-action='import']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    await flush();
    const modal = root.querySelector('[data-role="modal"]');
    expect(modal.classList.contains("hidden")).toBe(false);
  });
});
