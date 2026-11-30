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
 *   clipboard?: { writeText: (text: string) => Promise<void> | void },
 *   importFile?: () => Promise<{ name: string, text: string } | null>,
 * }} options
 * @returns {{
 *   shell: object,
 *   document: Document,
 *   canvas: object,
 *   text: object,
 *   palette: object,
 *   properties: object,
 *   library: object,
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
  clipboard = {
    writeText: (text) => globalThis.navigator?.clipboard?.writeText?.(text) ?? Promise.resolve(),
  },
  importFile = (ownerDocument = root.ownerDocument) =>
    new Promise((resolve) => {
      const input = ownerDocument.createElement("input");
      input.type = "file";
      input.accept = ".md,.markdown,text/markdown,text/plain";
      input.hidden = true;
      input.addEventListener("change", async () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        try {
          resolve({ name: file.name, text: await file.text() });
        } catch {
          resolve(null);
        }
      });
      // A cancelled picker resolves with null (no file); older browsers
      // without the "cancel" event resolve on the next "change"/close — the
      // caller only needs a stable promise shape.
      input.addEventListener("cancel", () => resolve(null));
      ownerDocument.body.append(input);
      input.click();
    }),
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
  // ── inner view navigation (Task 4) ─────────────────────────────────────
  // The navigation stack holds each parent's state (text + name, pushed on
  // every navigation into a sub-diagram). The back button pops it.
  const navigationStack = [];

  function syncBackButton() {
    shell.backButton.classList.toggle("hidden", navigationStack.length === 0);
  }

  /** Navigate into the named sub-diagram (text + name swap, kept as a state). */
  function realNavigateSubDiagram(name) {
    const parent = { text: document.text, name: document.name };
    const sub = persistence.load(name);
    if (sub) {
      navigationStack.push(parent);
      setDocumentName(name);
      document.setText(sub.text);
      syncBackButton();
      return;
    }
    // Missing: prompt and offer to create a new empty diagram of the same type.
    const creates =
      confirm?.(`No diagram named "${name}". Create a new empty diagram of the same type?`) ?? false;
    if (!creates) return; // declined → parent untouched
    const stub = getType(currentType)?.stub ?? "";
    navigationStack.push(parent);
    setDocumentName(name);
    document.setText(stub);
    syncBackButton();
  }

  /** Restore the parent the stack was pushed with (no-op when empty). */
  function backToParent() {
    const parent = navigationStack.pop();
    if (!parent) return;
    setDocumentName(parent.name);
    document.setText(parent.text);
    syncBackButton();
  }

  shell.backButton.addEventListener("click", backToParent);

  // The navigation op dispatched by the symbol click: the real inner-view
  // implementation by default (assign `app.onNavigateSubDiagram` to override).
  let onNavigateSubDiagram = realNavigateSubDiagram;

  const canvas = createCanvasView({
    host: canvasHost,
    integration,
    adapter: getAdapter(currentType),
    onSelect: handleSelect,
    onSymbolClick: handleSymbolClick,
  });
  shell.tabButtons.get("canvas").addEventListener("click", () => canvas.bind(document.text));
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

  // "New": a fresh empty diagram of the current type, the navigation stack
  // cleared and the autosaved draft reset (saved on the next autosave).
  function handleNew() {
    navigationStack.length = 0;
    syncBackButton();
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

  shell.toolbar.buttons.get("new").addEventListener("click", handleNew);
  shell.toolbar.buttons.get("clear").addEventListener("click", handleClear);
  shell.toolbar.buttons.get("save").addEventListener("click", handleSave);
  shell.toolbar.buttons.get("library").addEventListener("click", () => {
    library.refresh?.();
    setModal(true);
  });
  shell.modal.closeButton.addEventListener("click", () => setModal(false));
  shell.modal.backdrop.addEventListener("click", () => setModal(false));

  // ── toolbar Export (Task 6) ────────────────────────────────────────────
  // The export builds the markdown from the current document + the library,
  // shows it in the export modal, and copies it to the clipboard on demand.
  let lastExportMarkdown = "";

  function setExportModal(open) {
    shell.exportModal.root.classList.toggle("hidden", !open);
  }

  function handleExport() {
    const { markdown, warnings } = buildExportMarkdown({
      name: document.name,
      text: document.text,
      lookup: (name) => persistence.load(name),
    });
    lastExportMarkdown = markdown;
    shell.exportModal.text.textContent = markdown;
    const warningBox = shell.exportModal.warnings;
    warningBox.replaceChildren();
    for (const warning of warnings) {
      const item = root.ownerDocument.createElement("div");
      item.textContent = warning;
      warningBox.append(item);
    }
    setExportModal(true);
  }

  const exportButton = shell.toolbar.buttons.get("export");
  exportButton.disabled = false;
  exportButton.title = "Export";
  exportButton.addEventListener("click", handleExport);

  shell.exportModal.copyButton.addEventListener("click", () => {
    clipboard.writeText(lastExportMarkdown);
  });
  shell.exportModal.closeButton.addEventListener("click", () => setExportModal(false));
  shell.exportModal.backdrop.addEventListener("click", () => setExportModal(false));

  // ── toolbar Import (Task 7) ──────────────────────────────────────────────
  // File picker → read → parse → one library diagram per heading + fence.
  // An existing name asks for overwrite confirmation (declined → skipped);
  // the library modal opens with a summary line reporting the outcome.
  function setLibraryStatus(message) {
    shell.modal.status.textContent = String(message ?? "");
  }

  async function handleImport() {
    let file;
    try {
      file = await importFile();
    } catch {
      file = null;
    }
    if (!file) return; // cancel (or unreadable file) → no-op

    const { diagrams, warnings } = parseImportMarkdown(file.text ?? "");
    let imported = 0;
    let skipped = 0;
    for (const diagram of diagrams) {
      const doc = new Document({ name: diagram.name, text: diagram.text });
      try {
        persistence.save({ name: diagram.name, document: doc });
        imported++;
        continue;
      } catch (error) {
        if (!/already exists/i.test(error?.message ?? "")) {
          skipped++;
          continue; // unreadable/rejected name → skipped (the summary reports it)
        }
      }
      const overwrite = confirm?.(`A diagram named "${diagram.name}" already exists. Overwrite it?`) ?? false;
      if (!overwrite) {
        skipped++;
        continue;
      }
      try {
        persistence.save({ name: diagram.name, document: doc, overwrite: true });
        imported++;
      } catch {
        skipped++;
      }
    }

    const parts = [`${imported} imported, ${skipped} skipped`];
    if (warnings.length > 0) parts.push(warnings.join("; "));
    setLibraryStatus(parts.join(" — "));
    library.refresh?.();
    setModal(true);
  }

  const importButton = shell.toolbar.buttons.get("import");
  importButton.disabled = false;
  importButton.title = "Import";
  importButton.addEventListener("click", () => {
    void handleImport();
  });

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

  /**
   * Symbol-click handler: a named reference dispatches the navigation op; an
   * unnamed reference prompts for a name and writes it into the line in place.
   */
  function handleSymbolClick(name, index = null) {
    const trimmed = String(name ?? "").trim();
    if (trimmed === "") {
      const typed = prompt?.(`Sub-diagram name for symbol:`) ?? null;
      if (typed == null) return; // cancel → no-op
      const newName = String(typed).trim();
      if (!newName) return; // empty submission → no-op
      const adapter = getAdapter(currentType);
      if (!adapter) return;
      let next;
      try {
        next = adapter.apply(document.text, {
          op: "setSubDiagramName",
          name: "",
          newName,
          index,
        });
      } catch {
        return;
      }
      if (next !== document.text) document.setText(next);
      return;
    }
    onNavigateSubDiagram(trimmed);
  }

  function handleSelect(element) {
    const caps = capabilities(currentType);
    const adapter = getAdapter(currentType);
    const schema = element && adapter ? (adapter.properties(element) ?? []) : [];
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
    ready,
    dispose,
    get onNavigateSubDiagram() {
      return onNavigateSubDiagram;
    },
    set onNavigateSubDiagram(handler) {
      onNavigateSubDiagram = typeof handler === "function" ? handler : () => {};
    },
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
