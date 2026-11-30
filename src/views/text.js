// Text view: the CodeMirror 5 editor bound to the document model.
//
// Sync contract (ADR-0001: the model owns the text):
//  - user edits in the editor (change events) are debounced into
//    `model.setText` — the text tab writes through the model;
//  - external model changes (canvas operations) are applied with
//    `applyExternalText`, which uses CodeMirror's programmatic `setValue`
//    (no change event, so no feedback loop) and preserves the cursor when
//    the document only grew.
//
// CodeMirror is reached through src/libs/codemirror.js, which tests mock.

import { registerMermaidMode } from "./mermaid-mode.js";

/**
 * @param {{
 *   CodeMirror: object,
 *   host: HTMLElement,
 *   banner: HTMLElement,
 *   model: import("../model/document.js").Document,
 *   debounceMs?: number,
 * }} options
 */
export function createTextView({ CodeMirror, host, banner, model, debounceMs = 300 }) {
  registerMermaidMode(CodeMirror);

  const textarea = document.createElement("textarea");
  textarea.className = "mermaid-source";
  host.append(textarea);

  const editor = CodeMirror.fromTextArea(textarea, {
    value: model.text,
    mode: "mermaid",
    lineNumbers: true,
    viewportMargin: Infinity,
  });

  let pending = null;
  const unsubscribe = model.subscribe((change) => {
    if (change.kind !== "text") return;
    applyExternalText(model.text);
  });

  editor.on("change", () => {
    const value = editor.getValue();
    if (value === model.text) return;
    clearTimeout(pending);
    pending = setTimeout(() => model.setText(value), debounceMs);
  });

  /** Replace the editor content from an external model change, keeping the cursor. */
  function applyExternalText(text) {
    const current = editor.getValue();
    if (text === current) return;
    const cursor = editor.getCursor();
    editor.setValue(text);
    const lines = text.split("\n");
    // A line that no longer exists is out of range: fall back to the start.
    // Otherwise keep the line and clamp the column to the new line length.
    if (cursor.line > lines.length - 1) {
      editor.setCursor({ line: 0, ch: 0 });
    } else {
      editor.setCursor({ line: cursor.line, ch: Math.min(cursor.ch, lines[cursor.line].length) });
    }
  }

  return {
    editor,
    applyExternalText,
    /** Refresh from the canonical model and recalculate editor geometry. */
    refresh() {
      applyExternalText(model.text);
      editor.refresh?.();
    },
    /** Force the editor content into the model now (e.g. before a tab switch). */
    flush() {
      clearTimeout(pending);
      pending = null;
      if (editor.getValue() !== model.text) model.setText(editor.getValue());
    },
    showBanner(message) {
      const text = String(message);
      banner.textContent = text;
      banner.title = text;
      banner.classList.remove("hidden");
    },
    hideBanner() {
      banner.textContent = "";
      banner.removeAttribute("title");
      banner.classList.add("hidden");
    },
    dispose() {
      clearTimeout(pending);
      unsubscribe();
    },
  };
}
