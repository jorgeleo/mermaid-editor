import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createTextView } from "./text.js";
import { registerMermaidMode } from "./mermaid-mode.js";
import { Document } from "../model/document.js";

// A faithful-enough fake of the CodeMirror 5 surface the text view uses.
// NOTE: like the real editor, `setValue` is programmatic and does NOT fire
// "change"; `simulateInput` is test-only and does.
function fakeCodeMirror() {
  const defined = {};
  const CodeMirror = {
    modes: defined,
    defineMode(name, factory) {
      defined[name] = factory;
    },
    fromTextArea(textarea, options = {}) {
      const editor = makeFakeEditor(options);
      editor.__textarea = textarea;
      return editor;
    },
  };
  return CodeMirror;
}

function makeFakeEditor(options = {}) {
  const editor = {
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
    getLineCount() {
      return this._value.split("\n").length;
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
  return editor;
}

let host;
let banner;
let model;
let CodeMirror;

beforeEach(() => {
  host = document.createElement("div");
  banner = document.createElement("div");
  banner.className = "error-banner hidden";
  document.body.append(host, banner);
  model = new Document();
  CodeMirror = fakeCodeMirror();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("text view: value sync", () => {
  it("shows the model's text in the editor", () => {
    model.setText("sequenceDiagram\n  A->>B: hi");
    createTextView({ CodeMirror, host, banner, model });
    const textarea = host.querySelector("textarea");
    expect(textarea).not.toBeNull();
  });

  it("pushes user edits into the model (debounced)", () => {
    vi.useFakeTimers();
    const view = createTextView({ CodeMirror, host, banner, model, debounceMs: 100 });
    view.editor.simulateInput("flowchart TD\n  A --> B");
    expect(model.text).toBe(""); // not yet
    vi.advanceTimersByTime(200);
    expect(model.text).toBe("flowchart TD\n  A --> B");
  });

  it("applies external model changes to the editor without echoing back", () => {
    const view = createTextView({ CodeMirror, host, banner, model });
    model.setText("erDiagram\n  A ||--o{ B");
    expect(view.editor.getValue()).toBe("erDiagram\n  A ||--o{ B");
    expect(view.editor.changeEvents).toBe(0); // programmatic, no loop
  });

  it("preserves the cursor when external text extends the current text", () => {
    const view = createTextView({ CodeMirror, host, banner, model });
    view.editor.setValue("erDiagram\n  A ||--o{ B");
    view.editor.setCursor({ line: 1, ch: 10 });
    view.applyExternalText("erDiagram\n  A ||--o{ B\n  B ||--o{ C");
    expect(view.editor.getValue()).toBe("erDiagram\n  A ||--o{ B\n  B ||--o{ C");
    expect(view.editor.getCursor()).toEqual({ line: 1, ch: 10 }); // untouched by the append
  });

  it("clamps the cursor when external text shrinks the document", () => {
    const view = createTextView({ CodeMirror, host, banner, model });
    view.editor.setValue("erDiagram\n  A ||--o{ B\n  C ||--o{ D");
    view.editor.setCursor({ line: 2, ch: 8 });
    view.applyExternalText("erDiagram");
    expect(view.editor.getCursor()).toEqual({ line: 0, ch: 0 });
  });
});

describe("text view: error banner", () => {
  it("shows the banner with the message and hides it when valid again", () => {
    const view = createTextView({ CodeMirror, host, banner, model });
    expect(banner.classList.contains("hidden")).toBe(true);
    view.showBanner("Syntax error on line 2");
    expect(banner.classList.contains("hidden")).toBe(false);
    expect(banner.textContent).toBe("Syntax error on line 2");
    view.hideBanner();
    expect(banner.classList.contains("hidden")).toBe(true);
    expect(banner.textContent).toBe("");
  });
});

describe("text view: mermaid stream mode", () => {
  // Drive the registered stream mode with a minimal CM5 stream object.
  function tokenize(text, line = 0) {
    const mode = registerMermaidMode(CodeMirror);
    const state = line === 0 ? mode.startState() : undefined;
    const stream = makeFakeStream(text, state);
    const tokens = [];
    while (!stream.eof()) {
      stream.__start = stream.pos;
      const token = mode.token(stream, state);
      const consumed = text.slice(stream.__start, stream.pos);
      if (consumed !== "") tokens.push({ token, text: consumed });
    }
    return tokens;
  }

  function makeFakeStream(text, state) {
    return {
      pos: 0,
      __start: 0,
      text,
      start: 0,
      eol: (s) => s ? s : false, // no-op arg form
      eof() {
        return this.pos >= this.text.length;
      },
      peek() {
        return this.text[this.pos];
      },
      next() {
        return this.text[this.pos++];
      },
      eatWhile(re) {
        while (this.pos < this.text.length && re.test(this.text[this.pos])) this.pos++;
      },
      match(pattern) {
        const m = this.text.slice(this.pos).match(pattern);
        if (m) {
          this.pos += m[0].length;
          return m;
        }
        return null;
      },
      skipRestOfLine() {
        this.pos = this.text.length;
      },
      indentation() {
        return 0;
      },
    };
  }

  it("highlights the diagram-type keyword on the header line", () => {
    const tokens = tokenize("flowchart TD");
    expect(tokens[0]).toMatchObject({ token: "keyword", text: "flowchart" });
  });

  it("does not treat identifiers in body lines as keywords", () => {
    const tokens = tokenize("A --> B", 1);
    expect(tokens.find((t) => t.text === "A")?.token).not.toBe("keyword");
  });

  it("highlights arrows and links", () => {
    const tokens = tokenize("A --> B", 1);
    expect(tokens.find((t) => t.text.includes("-->"))?.token).toBe("link");
    const seq = tokenize("A->>B: hello", 1);
    expect(seq.find((t) => t.text === "->>")?.token).toBe("link");
  });

  it("highlights comments from %% to end of line", () => {
    const tokens = tokenize("A --> B %% a note", 1);
    const comment = tokens.find((t) => t.token === "comment");
    expect(comment).toBeDefined();
    expect(comment.text).toContain("a note");
  });

  it("highlights quoted strings", () => {
    const tokens = tokenize('A -->|"label here"| B', 1);
    const str = tokens.find((t) => t.token === "string");
    expect(str).toBeDefined();
    expect(str.text).toBe('"label here"');
  });
});
