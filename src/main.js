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
}) {
  const shell = createShell(root);
  // "Load" / "New" fill the same Document instance, so the wiring below
  // (which closed over `document`) stays valid for the life of the app.
  const document = initialDocument ?? persistence.restoreDraft() ?? new Document();

  const integration = new MermaidIntegration(mermaid);

  const canvasHost = root.querySelector('[data-role="canvas-host"]');
  const textHost = root.querySelector('[data-role="text-host"]');
  const textBanner = root.querySelector('[data-tab-panel="text"] [data-role="error-banner"]');
  const palettePanel = root.querySelector('[data-panel="palette"]');
  const propertiesPanel = root.querySelector('[data-panel="properties"]');
  const libraryPanel = root.querySelector('[data-panel="library"]');

  let currentType = document.type;

  const text = createTextView({ CodeMirror, host: textHost, banner: textBanner, model: document });
  const canvas = createCanvasView({
    host: canvasHost,
    integration,
    adapter: getAdapter(currentType),
    onSelect: handleSelect,
  });
  const palette = createPalette({ host: palettePanel, items: [] });
  const properties = createPropertiesView({
    host: propertiesPanel,
    currentType,
    confirm,
    onTypeChange: handleTypeChange,
    onFieldChange: handleFieldChange,
  });
  const library = createLibraryView({
    host: libraryPanel,
    persistence,
    getDocument: () => document,
    onLoaded: (loaded) => {
      document.setText(loaded.text);
      if (loaded.name) document.setName(loaded.name);
    },
    onNew: () => {
      document.setName("");
      document.setText("");
    },
    confirm,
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
      properties.setDiagram({ type: currentType }); // revert the selector
      text.showBanner(error.message);
    }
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
    if (type !== currentType) {
      currentType = type;
      properties.setDiagram({ type });
    }
    const caps = capabilities(type);
    const adapter = getAdapter(type);
    canvas.setAdapter(adapter);
    palette.setItems(caps.interactive && adapter ? adapter.palette() : []);
    canvas.overlay.onDispatch(caps.interactive ? routeOp : inertDispatch);
    if (!caps.interactive) {
      properties.setSelection(null, null);
    }

    const result = await canvas.render(document.text);
    if (token !== syncToken) return; // a newer change superseded this render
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
