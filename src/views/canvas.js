// Canvas view: the rendered-SVG host plus the element overlay.
//
// The view is type-agnostic: it takes the mermaid integration (rendering)
// and the current type's adapter (element model + geometry) and does the
// generic canvas job:
//   1. render nonempty text through the integration, or clear for blank text;
//   2. after every successful render, re-bind overlay boxes from
//      `adapter.parse` + `adapter.locate` (the last-good rule lives in the
//      integration — on failure the canvas and overlay are simply untouched);
//   3. route box clicks to selection + the `onSelect` callback.
//
// Interaction gestures (drop / connect / delete, task 9) are wired onto the
// same overlay by the sync layer, not here.

import { createOverlay } from "./overlay.js";
import { listSubDiagramReferences } from "../adapters/line.js";

const CONNECTOR_KINDS = new Set(["edge", "relationship", "transition", "message"]);

/**
 * @param {{
 *   host: HTMLElement,
 *   integration: import("../integration/mermaid.js").MermaidIntegration,
 *   adapter: object,
 *   onSelect?: (element: {id: string, kind?: string} | null) => void,
 *   onSymbolClick?: (name: string, index?: number) => void,
 *   overlay?: ReturnType<typeof createOverlay>,
 * }} options
 */
export function createCanvasView({
  host,
  integration,
  adapter: adapterOption,
  onSelect,
  onSymbolClick,
  overlay,
}) {
  const canvas = document.createElement("div");
  canvas.className = "canvas";
  const svgHost = document.createElement("div");
  svgHost.className = "canvas__svg";
  const overlayHost = document.createElement("div");
  overlayHost.className = "canvas__overlay";
  const symbolsHost = document.createElement("div");
  symbolsHost.className = "canvas__symbols hidden";
  canvas.append(svgHost, overlayHost, symbolsHost);
  host.append(canvas);

  const overlayApi = overlay ?? createOverlay(overlayHost, { dropTarget: host });

  /** @type {object | null} swapped on diagram-type changes via setAdapter */
  let adapter = adapterOption;
  /** @type {string | null} */
  let selectedId = null;
  let lastText = "";

  overlayApi.onBoxClick((id) => select(id));

  /**
   * Render `text` and re-bind the overlay, or clear both for blank text. On a
   * failed nonempty render the overlay keeps its last good boxes (the
   * integration kept the last good SVG).
   * @param {string} text
   * @returns {Promise<{ok: boolean, error?: string, stale?: boolean}>}
   */
  async function render(text) {
    const source = String(text ?? "");
    if (source.trim() === "") {
      integration.reset?.(svgHost);
      svgHost.replaceChildren();
      lastText = source;
      selectedId = null;
      overlayApi.setBoxes([]);
      overlayApi.highlight(null);
      bindSymbols("");
      onSelect?.(null);
      return { ok: true };
    }

    const result = await integration.render(text, svgHost);
    if (result.ok) {
      lastText = text;
      bind(text);
    }
    return result;
  }

  /** Re-bind the sub-diagram symbol strip for the given text. */
  function bindSymbols(text) {
    const refs = listSubDiagramReferences(text);
    symbolsHost.replaceChildren();
    for (const ref of refs) {
      const symbol = document.createElement("button");
      symbol.type = "button";
      symbol.className = "canvas__symbol";
      symbol.title = "Sub-diagram";
      symbol.dataset.name = ref.name;
      symbol.textContent = ref.name;
      symbol.addEventListener("click", () => onSymbolClick?.(ref.name, ref.index));
      symbolsHost.append(symbol);
    }
    symbolsHost.classList.toggle("hidden", refs.length === 0);
  }

  /** Re-bind overlay boxes from the adapter for the given text. */
  function bind(text) {
    if (!adapter) {
      bindSymbols("");
      overlayApi.setBoxes([]);
      return;
    }
    bindSymbols(text);
    const svg = svgHost.querySelector("svg");
    if (!svg) {
      overlayApi.setBoxes([]);
      return;
    }
    const canvasRect = canvas.getBoundingClientRect();
    const elements = adapter.parse(text).elements ?? [];
    const orderedElements = [
      ...elements.filter((element) => CONNECTOR_KINDS.has(element.kind)),
      ...elements.filter((element) => !CONNECTOR_KINDS.has(element.kind)),
    ];
    const boxes = [];
    for (const element of orderedElements) {
      const node = adapter.locate(svg, element.id);
      if (!node) continue;
      const rect = node.getBoundingClientRect();
      if (!rect) continue;
      const isConnector = CONNECTOR_KINDS.has(element.kind);
      if (!isConnector && (rect.width <= 0 || rect.height <= 0)) continue;
      const padX = isConnector ? Math.max(6, (14 - rect.width) / 2) : 0;
      const padY = isConnector ? Math.max(6, (14 - rect.height) / 2) : 0;
      boxes.push({
        id: element.id,
        kind: element.kind,
        x: rect.x - canvasRect.x - padX,
        y: rect.y - canvasRect.y - padY,
        w: rect.width + 2 * padX,
        h: rect.height + 2 * padY,
      });
    }
    overlayApi.setBoxes(boxes);
    reapplySelection(boxes);
  }

  /** Keep the highlight in sync with a re-bound set of boxes. */
  function reapplySelection(boxes) {
    if (selectedId === null) return;
    if (boxes.some((box) => box.id === selectedId)) {
      overlayApi.highlight(selectedId);
    } else {
      // The selected element no longer exists: clear it.
      selectedId = null;
      overlayApi.highlight(null);
      onSelect?.(null);
    }
  }

  /**
   * Swap in the adapter for a new diagram type (or `null` for a read-only
   * type). Re-binds the overlay with the current text when possible.
   * @param {object | null} next
   */
  function setAdapter(next) {
    adapter = next ?? null;
    if (!adapter) {
      selectedId = null;
      overlayApi.setBoxes([]);
      overlayApi.highlight(null);
      bindSymbols(""); // deferred / read-only: no sub-diagram strip
      return;
    }
    if (lastText !== "") bind(lastText);
  }

  /** Select an element (by id) and notify the listener. */
  function select(id) {
    selectedId = id;
    overlayApi.highlight(id);
    const element = adapter
      ? adapter.parse(lastText).elements.find((entry) => entry.id === id)
      : null;
    onSelect?.(element ? { ...element } : { id });
  }

  function clearSelection() {
    if (selectedId === null) return;
    selectedId = null;
    overlayApi.highlight(null);
    onSelect?.(null);
  }

  /** Re-measure hitboxes after the canvas tab becomes visible. */
  function refresh() {
    bind(lastText);
  }

  return {
    canvas,
    svgHost,
    overlayHost,
    overlay: overlayApi,
    render,
    bind,
    refresh,
    setAdapter,
    select,
    clearSelection,
    getSelected: () => selectedId,
  };
}
