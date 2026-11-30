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
    const banner = root.querySelector('[data-panel="sidebar"] [data-role="error-banner"]');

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

describe("app: diagram links without nested navigation", () => {
  it("keeps links in canonical text and exposes import/export actions", async () => {
    const text = 'flowchart TD\nbox A\n%% sub-diagram: "child"';
    const app = makeApp({ document: new Document({ name: "parent", text }) });
    await app.ready;

    expect([...root.querySelectorAll("button[data-action]")].map((button) => button.dataset.action))
      .toEqual(["new", "clear", "save", "import", "export", "library"]);
    expect(root.querySelector('[data-role="back-button"]')).toBeNull();
    expect(root.querySelector('[data-role="markdown-dialog"]')).not.toBeNull();
    expect(root.querySelector(".canvas__symbols")).toBeNull();
    expect(root.querySelector(".canvas__symbol")).toBeNull();
    expect(app.document.text).toBe(text);
    expect(app.onNavigateSubDiagram).toBeUndefined();
  });
});

// ── the app: toolbar New flow ─────────────────────────────────────────────

describe("app: toolbar New flow", () => {
  it("starts a fresh empty diagram of the current type and resets the draft", async () => {
    const persistence = fakePersistence();
    const app = makeApp({
      document: new Document({ name: "parent", text: "flowchart TD\nbox A\n" }),
      persistence,
    });
    await app.ready;
    root.querySelector("button[data-action='new']")
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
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

describe("app: Markdown import and export", () => {
  it("exports the active diagram and recursively linked library diagrams in the modal", async () => {
    const persistence = fakePersistence({
      named: {
        Child: { text: 'classDiagram\n  class C\n%% mermaid-sketcher-link: {"id":"C","name":"Grandchild"}' },
        Grandchild: { text: 'block-beta\n  G["Grandchild"]' },
      },
    });
    const document = new Document({
      name: "Parent",
      text: 'flowchart TD\n  A --> B\n%% mermaid-sketcher-link: {"id":"A","name":"Child"}',
    });
    const app = makeApp({ document, persistence });
    await app.ready;

    root.querySelector("button[data-action='export']").click();

    const exported = root.querySelector('[data-role="markdown-export-text"]');
    expect(root.querySelector('[data-role="modal-title"]').textContent).toBe("Export Markdown");
    expect(exported.value).toContain("# Parent");
    expect(exported.value).toContain("## Sub-diagram: Child");
    expect(exported.value).toContain("## Sub-diagram: Grandchild");
    expect(root.querySelector('[data-role="markdown-export-warnings"]').textContent).toBe("");
  });

  it("starts import empty and saves only headed Mermaid fences into the library", async () => {
    const persistence = fakePersistence();
    const app = makeApp({ persistence });
    await app.ready;
    root.querySelector("button[data-action='import']").click();

    const editor = root.querySelector('[data-role="markdown-import-text"]');
    expect(root.querySelector('[data-role="modal-title"]').textContent).toBe("Import Markdown");
    expect(editor.value).toBe("");
    editor.value = `Intro prose.

# Parent
More prose.
\`\`\`json
ignored
\`\`\`
\`\`\`mermaid
flowchart TD
  A --> B
%% mermaid-sketcher-link: {"id":"A","name":"Child"}
\`\`\`

## Sub-diagram: Child
<!-- mermaid-editor-name: Child -->
\`\`\`mermaid
classDiagram
  class C
\`\`\`
`;
    root.querySelector('[data-role="markdown-import-submit"]').click();

    expect(persistence.save).toHaveBeenCalledTimes(2);
    const saved = persistence.save.mock.calls.map(([args]) => args);
    expect(saved.map((args) => args.name)).toEqual(["Parent", "Child"]);
    expect(saved[0].document.text).toContain('"name":"Child"');
    expect(saved[1].document.text).toBe("classDiagram\n  class C");
    expect(root.querySelector('[data-role="markdown-import-status"]').textContent)
      .toContain("2 imported, 0 skipped");
  });

  it("asks before overwriting a library diagram and skips it when declined", async () => {
    const persistence = fakePersistence();
    persistence.save.mockImplementation(({ name }) => {
      if (name === "Existing") throw new Error('A diagram named "Existing" already exists');
    });
    const confirm = vi.fn(() => false);
    const app = makeApp({ persistence, confirm });
    await app.ready;
    root.querySelector("button[data-action='import']").click();
    const editor = root.querySelector('[data-role="markdown-import-text"]');
    editor.value = "# Existing\n\n```mermaid\nflowchart TD\nA\n```";
    root.querySelector('[data-role="markdown-import-submit"]').click();

    expect(confirm).toHaveBeenCalledWith('A diagram named "Existing" already exists. Overwrite it?');
    expect(persistence.save).toHaveBeenCalledTimes(1);
    expect(root.querySelector('[data-role="markdown-import-status"]').textContent)
      .toContain("0 imported, 1 skipped");
  });

  it("saves an existing diagram again only after overwrite is confirmed", async () => {
    const persistence = fakePersistence();
    persistence.save.mockImplementation(({ name, overwrite }) => {
      if (name === "Existing" && !overwrite) throw new Error('A diagram named "Existing" already exists');
    });
    const app = makeApp({ persistence, confirm: vi.fn(() => true) });
    await app.ready;
    root.querySelector("button[data-action='import']").click();
    root.querySelector('[data-role="markdown-import-text"]').value = "# Existing\n\n```mermaid\nflowchart TD\nA\n```";
    root.querySelector('[data-role="markdown-import-submit"]').click();

    expect(persistence.save).toHaveBeenCalledTimes(2);
    expect(persistence.save.mock.calls[1][0].overwrite).toBe(true);
    expect(root.querySelector('[data-role="markdown-import-status"]').textContent)
      .toContain("1 imported, 0 skipped");
  });
});
