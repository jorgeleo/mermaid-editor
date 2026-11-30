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

const CONNECTOR_KINDS = new Set(["edge", "relationship", "transition", "message"]);
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;

function createZoomButton(label, ariaLabel) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "canvas__zoom-button";
  button.textContent = label;
  button.setAttribute("aria-label", ariaLabel);
  button.title = ariaLabel;
  return button;
}

/**
 * @param {{
 *   host: HTMLElement,
 *   integration: import("../integration/mermaid.js").MermaidIntegration,
 *   adapter: object,
 *   onSelect?: (element: {id: string, kind?: string} | null) => void,
 *   overlay?: ReturnType<typeof createOverlay>,
 * }} options
 */
export function createCanvasView({
  host,
  integration,
  adapter: adapterOption,
  onSelect,
  overlay,
}) {
  const canvas = document.createElement("div");
  canvas.className = "canvas";
  const scene = document.createElement("div");
  scene.className = "canvas__scene";
  const svgHost = document.createElement("div");
  svgHost.className = "canvas__svg";
  const overlayHost = document.createElement("div");
  overlayHost.className = "canvas__overlay";
  scene.append(svgHost, overlayHost);

  const zoomControls = document.createElement("div");
  zoomControls.className = "canvas__controls";
  zoomControls.setAttribute("role", "toolbar");
  zoomControls.setAttribute("aria-label", "Diagram zoom controls");
  const zoomOut = createZoomButton("−", "Zoom out");
  const zoomLevel = document.createElement("output");
  zoomLevel.className = "canvas__zoom-level";
  zoomLevel.setAttribute("aria-live", "polite");
  const zoomIn = createZoomButton("+", "Zoom in");
  const zoomReset = createZoomButton("Reset", "Reset zoom and pan");
  zoomControls.append(zoomOut, zoomLevel, zoomIn, zoomReset);
  canvas.append(scene, zoomControls);
  host.append(canvas);

  const overlayApi = overlay ?? createOverlay(overlayHost, { dropTarget: host });

  /** @type {object | null} swapped on diagram-type changes via setAdapter */
  let adapter = adapterOption;
  /** @type {string | null} */
  let selectedId = null;
  let lastText = "";
  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let panPointerId = null;
  let panStart = null;
  let panMoved = false;
  let suppressBackgroundClick = false;

  function syncCamera() {
    scene.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
    zoomLevel.value = `${Math.round(zoom * 100)}%`;
    zoomLevel.textContent = zoomLevel.value;
  }

  function setZoom(nextZoom, clientX, clientY) {
    const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom));
    if (next === zoom) return;
    const rect = canvas.getBoundingClientRect();
    const anchorX = clientX - rect.left;
    const anchorY = clientY - rect.top;
    const worldX = (anchorX - panX) / zoom;
    const worldY = (anchorY - panY) / zoom;
    zoom = next;
    panX = anchorX - worldX * zoom;
    panY = anchorY - worldY * zoom;
    syncCamera();
  }

  function zoomAtCenter(factor) {
    const rect = canvas.getBoundingClientRect();
    setZoom(zoom * factor, rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  function resetCamera() {
    zoom = 1;
    panX = 0;
    panY = 0;
    syncCamera();
  }

  function finishPan(event) {
    if (event.pointerId !== panPointerId) return;
    const pointerId = panPointerId;
    const moved = panMoved;
    panPointerId = null;
    panStart = null;
    panMoved = false;
    canvas.classList.remove("canvas--panning");
    if (canvas.hasPointerCapture?.(pointerId)) canvas.releasePointerCapture(pointerId);
    if (moved) {
      suppressBackgroundClick = true;
      setTimeout(() => { suppressBackgroundClick = false; }, 0);
    }
  }

  syncCamera();
  zoomOut.addEventListener("click", () => zoomAtCenter(1 / 1.2));
  zoomIn.addEventListener("click", () => zoomAtCenter(1.2));
  zoomReset.addEventListener("click", resetCamera);

  canvas.addEventListener("wheel", (event) => {
    if (event.target?.closest?.(".canvas__controls")) return;
    event.preventDefault();
    setZoom(zoom * Math.exp(-event.deltaY * 0.0015), event.clientX, event.clientY);
  }, { passive: false });

  canvas.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest?.(".canvas-box, .canvas__controls")) return;
    const svg = target?.closest?.("svg");
    if (svg && target !== svg) return;
    panPointerId = event.pointerId;
    panStart = { x: event.clientX, y: event.clientY, panX, panY };
    panMoved = false;
    canvas.classList.add("canvas--panning");
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerId !== panPointerId || !panStart) return;
    const dx = event.clientX - panStart.x;
    const dy = event.clientY - panStart.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) panMoved = true;
    panX = panStart.panX + dx;
    panY = panStart.panY + dy;
    syncCamera();
  });
  canvas.addEventListener("pointerup", finishPan);
  canvas.addEventListener("pointercancel", finishPan);
  canvas.addEventListener("lostpointercapture", finishPan);

  overlayApi.onBoxClick((id) => select(id));
  host.addEventListener("click", (event) => {
    if (suppressBackgroundClick) {
      suppressBackgroundClick = false;
      return;
    }
    if (event.target?.closest?.(".canvas-box, .canvas__controls")) return;
    clearSelection();
  });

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

  /** Re-bind overlay boxes from the adapter for the given text. */
  function bind(text) {
    if (!adapter) {
      overlayApi.setBoxes([]);
      return;
    }
    const svg = svgHost.querySelector("svg");
    if (!svg) {
      overlayApi.setBoxes([]);
      return;
    }
    const sceneRect = scene.getBoundingClientRect();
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
        x: (rect.x - sceneRect.x - padX) / zoom,
        y: (rect.y - sceneRect.y - padY) / zoom,
        w: (rect.width + 2 * padX) / zoom,
        h: (rect.height + 2 * padY) / zoom,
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
    scene,
    svgHost,
    overlayHost,
    zoomControls,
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
