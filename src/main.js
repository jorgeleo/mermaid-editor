// Bootstrap + sync layer.
//
// `createApp` is the whole wiring: it builds the views on top of the shell
// and connects the two sync loops that keep text and canvas in lockstep
// (ADR-0001 — the document model is the single owner of the text):
//
//   text → canvas:  model change → validate + render + banner + draft autosave
//   canvas → text:  overlay gesture / property edit → adapter.apply → model
//
// The type-specific side (parse/apply/palette/properties/locate) is reached
// only through the adapter registry, so no type branching lives here.
//
// `bootstrap` is side-effect free at module top level so unit tests can call
// it with injected fakes; index.html starts it for the browser. When a CDN
// library fails to load, the app shows a visible notice instead of crashing
// (feature: invalid/missing resources degrade gracefully).

import { loadMermaid as loadMermaidDefault } from "./libs/mermaid.js";
import { getCodeMirror as getCodeMirrorDefault } from "./libs/codemirror.js";
import { createShell } from "./shell.js";
import { createTextView } from "./views/text.js";
import { createCanvasView } from "./views/canvas.js";
import { createPalette } from "./views/palette.js";
import { createPropertiesView } from "./views/properties.js";
import { createLibraryView } from "./views/library.js";
import { createMarkdownDialog } from "./views/markdown-dialog.js";
import { MermaidIntegration } from "./integration/mermaid.js";
import { Document } from "./model/document.js";
import { Persistence } from "./model/persistence.js";
import { getAdapter, capabilities } from "./adapters/registry.js";
import { getType } from "./model/types.js";
import { buildExportMarkdown, parseImportMarkdown } from "./model/markdown.js";
import "./adapters/index.js"; // registers the available adapters

/**
 * Build and wire the editor app.
 *
 * @param {{
 *   root: HTMLElement,
 *   mermaid: object,
 *   CodeMirror: object,
 *   persistence?: import("./model/persistence.js").Persistence,
 *   document?: import("./model/document.js").Document,
 *   confirm?: (message: string) => boolean,
 *   prompt?: (message: string, defaultValue?: string) => string | null,
 * }} options
 * @returns {{
 *   shell: object,
 *   document: Document,
 *   canvas: object,
 *   text: object,
 *   palette: object,
 *   properties: object,
 *   library: object,
 *   markdownDialog: object,
 *   ready: Promise<unknown>,
 *   dispose: () => void,
 * }}
 */
export function createApp({
  root,
  mermaid,
  CodeMirror,
  persistence = new Persistence({ warn: () => {} }),
  document: initialDocument,
  confirm = (message) => Boolean(globalThis.confirm?.(message)),
  prompt = (message, defaultValue) => {
    const value = globalThis.prompt?.(message, defaultValue);
    return value === undefined ? null : value;
  },
}) {
  const shell = createShell(root);
  // "Load" / "New" fill the same Document instance, so the wiring below
  // (which closed over `document`) stays valid for the life of the app.
  const document = initialDocument ?? persistence.restoreDraft() ?? new Document();

  function setDocumentName(name) {
    document.setName(name);
    shell.setDiagramName(document.name);
  }
  shell.setDiagramName(document.name);

  const integration = new MermaidIntegration(mermaid);

  const canvasHost = root.querySelector('[data-role="canvas-host"]');
  const textHost = root.querySelector('[data-role="text-host"]');
  const errorBanner = root.querySelector('[data-panel="sidebar"] [data-role="error-banner"]');
  const palettePanel = root.querySelector('[data-panel="palette"]');
  const propertiesPanel = root.querySelector('[data-panel="properties"]');
  const modalBody = root.querySelector('[data-role="modal-body"]');

  let currentType = document.type;

  const text = createTextView({ CodeMirror, host: textHost, banner: errorBanner, model: document });
  for (const [tab, button] of shell.tabButtons) {
    button.addEventListener("click", () => {
      text.flush();
      if (tab === "text") text.refresh();
    });
  }
  const canvas = createCanvasView({
    host: canvasHost,
    integration,
    adapter: getAdapter(currentType),
    onSelect: handleSelect,
  });
  shell.tabButtons.get("canvas").addEventListener("click", () => canvas.refresh());
  const palette = createPalette({ host: palettePanel, items: [] });
  const properties = createPropertiesView({
    host: propertiesPanel,
    typeHost: shell.toolbar.typeHost,
    currentType,
    confirm,
    onTypeChange: handleTypeChange,
    onDirectionChange: handleDirectionChange,
    onFieldChange: handleFieldChange,
  });
  // ── toolbar + library modal (Task 5) ───────────────────────────────────

  function setModal(open) {
    shell.modal.root.classList.toggle("hidden", !open);
  }

  // "New": a fresh empty diagram of the current type and reset draft.
  function handleNew() {
    persistence.clearDraft?.();
    setDocumentName("Untitled");
    document.setText(getType(currentType)?.stub ?? "");
  }

  // Clear the current interactive diagram while keeping its type and name.
  // A valid type stub is required so the model → canvas sync can render it.
  function handleClear() {
    text.flush();
    const stub = getType(document.type)?.stub;
    if (typeof stub !== "string") return;
    document.setText(stub);
  }

  // "Save": prompt for the name (defaulting to the current name) and save to
  // the library; an existing name asks for overwrite confirmation.
  function handleSave() {
    const currentName = String(document.name ?? "").trim();
    const name = String(prompt?.("Save diagram as:", currentName) ?? "").trim();
    if (!name) return; // cancel or empty submission → no-op
    try {
      persistence.save({ name, document });
      setDocumentName(name);
      persistence.saveDraft?.(document);
      library.refresh?.();
      return;
    } catch (error) {
      if (!/already exists/i.test(error.message)) {
        shell.showError(error.message);
        return;
      }
      const overwrite = confirm?.(`A diagram named "${name}" already exists. Overwrite it?`) ?? false;
      if (!overwrite) return; // declined → parent untouched
      try {
        persistence.save({ name, document, overwrite: true });
        setDocumentName(name);
        persistence.saveDraft?.(document);
        library.refresh?.();
      } catch (error2) {
        shell.showError(error2.message);
      }
    }
  }

  const library = createLibraryView({
    host: modalBody,
    persistence,
    getDocument: () => document,
    onLoaded: (loaded) => {
      document.setText(loaded.text);
      if (loaded.name) setDocumentName(loaded.name);
    },
    onRenamed: (from, to) => {
      if (document.name !== from) return;
      setDocumentName(to);
      persistence.saveDraft?.(document);
    },
    onNew: () => handleNew(),
    confirm,
  });
  library.root.classList.add("hidden");

  function handleImport(markdown) {
    const { diagrams, warnings } = parseImportMarkdown(markdown);
    let imported = 0;
    let skipped = 0;
    const statusWarnings = [...warnings];

    for (const diagram of diagrams) {
      const importedDocument = new Document({ name: diagram.name, text: diagram.text });
      try {
        persistence.save({ name: diagram.name, document: importedDocument });
        imported += 1;
        continue;
      } catch (error) {
        if (!/already exists/i.test(error?.message ?? "")) {
          skipped += 1;
          statusWarnings.push(`could not import "${diagram.name}"`);
          continue;
        }
      }

      const overwrite = confirm?.(`A diagram named "${diagram.name}" already exists. Overwrite it?`) ?? false;
      if (!overwrite) {
        skipped += 1;
        continue;
      }
      try {
        persistence.save({ name: diagram.name, document: importedDocument, overwrite: true });
        imported += 1;
      } catch (error) {
        skipped += 1;
        statusWarnings.push(`could not overwrite "${diagram.name}"`);
      }
    }

    const summary = [`${imported} imported, ${skipped} skipped`, ...statusWarnings].join(" — ");
    markdownDialog.setImportStatus(summary);
    library.refresh?.();
  }

  const markdownDialog = createMarkdownDialog({ host: modalBody, onImport: handleImport });

  shell.toolbar.buttons.get("new").addEventListener("click", handleNew);
  shell.toolbar.buttons.get("clear").addEventListener("click", handleClear);
  shell.toolbar.buttons.get("save").addEventListener("click", handleSave);
  shell.toolbar.buttons.get("library").addEventListener("click", () => {
    markdownDialog.hide();
    library.root.classList.remove("hidden");
    shell.modal.setTitle("Library");
    library.refresh?.();
    setModal(true);
  });
  shell.toolbar.buttons.get("import").addEventListener("click", () => {
    library.root.classList.add("hidden");
    shell.modal.setTitle("Import Markdown");
    markdownDialog.showImport();
    setModal(true);
  });
  shell.toolbar.buttons.get("export").addEventListener("click", () => {
    text.flush();
    const { markdown, warnings } = buildExportMarkdown({
      name: document.name,
      text: document.text,
      lookup: (name) => persistence.load(name),
    });
    library.root.classList.add("hidden");
    shell.modal.setTitle("Export Markdown");
    markdownDialog.showExport(markdown, warnings);
    setModal(true);
  });
  shell.modal.closeButton.addEventListener("click", () => setModal(false));
  shell.modal.backdrop.addEventListener("click", () => setModal(false));

  // The Delete key removes the selected element (only when the canvas has
  // focus, so typing in the text tab is never affected).
  canvas.canvas.tabIndex = 0;
  canvas.canvas.addEventListener("keydown", (event) => {
    if (event.key !== "Delete" && event.key !== "Backspace") return;
    if (!capabilities(currentType).interactive) return;
    event.preventDefault();
    canvas.overlay.requestDeleteSelected();
  });

  // Canvas gestures route through the current adapter into the model.
  // The sync loop (re)registers the appropriate handler on every change,
  // because a read-only type must have an inert dispatcher.
  function routeOp(op) {
    if (!capabilities(currentType).interactive) return; // read-only type
    const adapter = getAdapter(currentType);
    if (!adapter) return;
    let next;
    try {
      next = adapter.apply(document.text, op);
    } catch {
      return; // the adapter rejected the op — leave the text alone
    }
    if (next !== document.text) document.setText(next);
  }
  const inertDispatch = () => {};
  canvas.overlay.onDispatch(routeOp);

  function handleSelect(element) {
    const caps = capabilities(currentType);
    const adapter = getAdapter(currentType);
    const schema = element && adapter ? (adapter.properties(element) ?? []) : [];
    const linkField = schema.find((field) => field.key === "Link");
    if (linkField) {
      linkField.options = (persistence.list?.() ?? [])
        .map((entry) => String(entry.name ?? ""))
        .filter((name) => name && name !== document.name);
    }
    properties.setSelection(element, schema);
    if (element && caps.interactive) canvas.canvas.focus();
  }

  function handleTypeChange(type) {
    try {
      document.changeType({ type, confirmed: true }); // the view already asked
    } catch (error) {
      const adapter = getAdapter(currentType);
      properties.setDiagram({
        type: currentType,
        direction: adapter?.parse(document.text).direction ?? null,
      }); // revert the selector
      text.showBanner(error.message);
    }
  }

  function handleDirectionChange(direction) {
    const type = document.type;
    const directions = getType(type).directions ?? [];
    if (!directions.includes(direction)) return;
    const adapter = getAdapter(type);
    if (!adapter) return;
    let next;
    try {
      next = adapter.apply(document.text, { op: "setDirection", direction });
    } catch {
      return;
    }
    if (next !== document.text) document.setText(next);
  }

  function handleFieldChange({ id, key, value }) {
    const adapter = getAdapter(currentType);
    if (!adapter) return;
    let next;
    try {
      next = adapter.apply(document.text, { op: "setProperty", id, key, value });
    } catch {
      return;
    }
    if (next !== document.text) document.setText(next);
  }

  // ── model → everything else (the single sync entry point) ─────────────

  /** @type {number} guards against stale renders racing a newer change */
  let syncToken = 0;

  async function syncFromModel() {
    const token = ++syncToken;
    const type = document.type;
    if (type !== currentType) currentType = type;
    const caps = capabilities(type);
    const adapter = getAdapter(type);
    const direction = adapter && getType(type).directions?.length
      ? adapter.parse(document.text).direction
      : null;
    properties.setDiagram({ type, direction });
    shell.toolbar.buttons.get("clear").disabled = !caps.interactive;
    canvas.setAdapter(caps.interactive ? adapter : null);
    palette.setItems(caps.interactive && adapter ? adapter.palette() : []);
    canvas.overlay.onDispatch(caps.interactive ? routeOp : inertDispatch);
    if (!caps.interactive) {
      properties.setSelection(null, null);
    }

    const result = await canvas.render(document.text);
    if (token !== syncToken || result.stale) return; // a newer change superseded this render
    if (result.ok) text.hideBanner();
    else text.showBanner(result.error);
    persistence.saveDraft(document);
  }

  document.subscribe((change) => {
    if (change.kind !== "text") return;
    void syncFromModel();
  });

  const ready = syncFromModel();
  ready.catch(() => {}); // the initial sync resolving is not an app failure

  function onPageHide() {
    persistence.flushDraft?.();
  }
  globalThis.addEventListener?.("pagehide", onPageHide);

  function dispose() {
    globalThis.removeEventListener?.("pagehide", onPageHide);
    text.dispose();
  }

  return {
    shell,
    document,
    integration,
    canvas,
    text,
    palette,
    properties,
    library,
    markdownDialog,
    ready,
    dispose,
  };
}

/**
 * Browser entry point: load the CDN libraries, restore the draft, start the app.
 *
 * @param {{
 *   loadMermaid?: () => Promise<object>,
 *   getCodeMirror?: () => object,
 *   root?: HTMLElement,
 *   confirm?: (message: string) => boolean,
 *   persistence?: import("./model/persistence.js").Persistence,
 * }} [options]
 * @returns {Promise<object | null>} the app, or null (a visible notice is shown).
 */
export async function bootstrap({
  loadMermaid = loadMermaidDefault,
  getCodeMirror = getCodeMirrorDefault,
  root = document.getElementById("app"),
  confirm = (message) => Boolean(globalThis.confirm?.(message)),
  persistence,
} = {}) {
  const shell = createShell(root);

  let mermaid;
  let CodeMirror;
  try {
    mermaid = await loadMermaid();
    mermaid.initialize({ startOnLoad: false });
    CodeMirror = getCodeMirror();
  } catch (error) {
    shell.showError(
      `Could not start the editor: ${error.message}. The app loads mermaid and CodeMirror from a CDN — check your internet connection and reload.`
    );
    return null;
  }

  const storage = persistence ?? new Persistence({ warn: (message) => shell.showError(message) });
  const app = createApp({
    root,
    mermaid,
    CodeMirror,
    persistence: storage,
    confirm,
  });

  return { shell, mermaid, CodeMirror, persistence: storage, app };
}
