// The canvas overlay layer: hit-boxes laid over the rendered SVG, one per
// addressable diagram element.
//
// The overlay is a plain positioned-div layer. The canvas view feeds it
// boxes (from `adapter.locate` geometry); this module owns box lifecycle,
// highlighting, selection state, and the three edit gestures:
//   - drop: a palette chip dropped on the layer dispatches its add op;
//   - connect: press on one box, release on another dispatches connect;
//   - delete: a selected box grows a delete affordance; the Delete key is
//     routed here as `requestDeleteSelected()`.
//
// All gestures route through `onDispatch` — the sync layer (task 12) maps
// the generic ops to `adapter.apply`. The overlay itself never touches a
// specific diagram type.

import { OP_MIME } from "./palette.js";

const CONNECTOR_KINDS = new Set(["edge", "relationship", "transition", "message"]);

/**
 * @param {HTMLElement} container the overlay layer element (absolutely
 *   positioned over the SVG host by the canvas view).
 * @param {{dropTarget?: HTMLElement}} [options] the full canvas surface to
 *   receive palette drops; defaults to the overlay for standalone use.
 */
export function createOverlay(container, { dropTarget = container } = {}) {
  /** @type {Map<string, HTMLDivElement>} id → box element */
  const boxes = new Map();
  /** @type {((id: string) => void) | null} */
  let clickHandler = null;
  /** @type {((op: object) => void) | null} */
  let dispatch = null;
  /** @type {string | null} */
  let selectedId = null;
  /** @type {string | null} id of the box a connect drag started from */
  let connectFrom = null;

  // ── boxes ────────────────────────────────────────────────────────────

  /**
   * Replace all boxes.
   * @param {Array<{id: string, kind?: string, x: number, y: number, w: number, h: number}>} next
   */
  function setBoxes(next) {
    container.replaceChildren();
    boxes.clear();
    for (const box of next) {
      const el = document.createElement("div");
      el.className = "canvas-box";
      el.dataset.id = box.id;
      el.dataset.kind = box.kind ?? "";
      el.style.position = "absolute";
      el.style.left = `${box.x}px`;
      el.style.top = `${box.y}px`;
      el.style.width = `${box.w}px`;
      el.style.height = `${box.h}px`;
      el.addEventListener("click", (event) => {
        event.stopPropagation();
        clickHandler?.(box.id);
      });
      el.addEventListener("mousedown", (event) => {
        if (event.button === 0 && !CONNECTOR_KINDS.has(box.kind)) startConnect(box.id);
      });
      container.append(el);
      boxes.set(box.id, el);
    }
    // Re-sync the (surviving) selection affordance, if any.
    if (selectedId !== null) highlight(selectedId);
  }

  /** @returns {string[]} the ids of the current boxes */
  function getBoxes() {
    return [...boxes.keys()];
  }

  /** @param {string} id @returns {HTMLDivElement | null} */
  function boxFor(id) {
    return boxes.get(id) ?? null;
  }

  /** Highlight one box (or none for `null`), showing its delete affordance. */
  function highlight(id) {
    selectedId = id;
    for (const [boxId, el] of boxes) {
      const selected = boxId === id;
      el.classList.toggle("selected", selected);
      let affordance = el.querySelector(".canvas-box__delete");
      if (selected && !affordance) {
        affordance = document.createElement("button");
        affordance.className = "canvas-box__delete";
        affordance.textContent = "×";
        affordance.setAttribute("aria-label", `Delete ${boxId}`);
        affordance.addEventListener("click", (event) => {
          event.stopPropagation(); // no re-select, no connect
          dispatch?.({ op: "remove", id: boxId });
        });
        el.append(affordance);
      } else if (!selected && affordance) {
        affordance.remove();
      }
    }
  }

  function clear() {
    setBoxes([]);
  }

  // ── selection routing ────────────────────────────────────────────────

  /** Route box clicks to a handler (the canvas wires selection here). */
  function onBoxClick(callback) {
    clickHandler = callback;
  }

  /** Route gesture ops (drop / connect / remove) to the sync layer. */
  function onDispatch(callback) {
    dispatch = callback;
  }

  /** The Delete-key path: remove the currently selected element, if any. */
  function requestDeleteSelected() {
    if (selectedId === null) return;
    dispatch?.({ op: "remove", id: selectedId });
  }

  // ── drop: palette chip → canvas ──────────────────────────────────────

  // The overlay only contains element hit boxes, so it may not cover blank
  // canvas space. Listen on the canvas host to accept a drop anywhere on it.
  dropTarget.addEventListener("dragover", (event) => {
    event.preventDefault();
  });
  dropTarget.addEventListener("drop", (event) => {
    event.preventDefault();
    const raw = event.dataTransfer?.getData(OP_MIME);
    if (!raw) return;
    try {
      const op = JSON.parse(raw);
      if (op && typeof op.op === "string") dispatch?.(op);
    } catch {
      // Not one of ours — ignore.
    }
  });

  // ── connect: press on box A, release on box B ────────────────────────

  function startConnect(id) {
    connectFrom = id;
    boxFor(id)?.classList.add("connecting");
  }

  function endConnect(target) {
    if (connectFrom === null) return;
    boxFor(connectFrom)?.classList.remove("connecting");
    const from = connectFrom;
    connectFrom = null;
    const box = target?.closest?.(".canvas-box");
    const to = box?.dataset.id;
    if (to && to !== from && !CONNECTOR_KINDS.has(box.dataset.kind)) {
      dispatch?.({ op: "connect", from, to });
    }
  }

  container.addEventListener("mouseup", (event) => {
    endConnect(event.target);
  });

  return {
    container,
    setBoxes,
    getBoxes,
    boxFor,
    highlight,
    clear,
    onBoxClick,
    onDispatch,
    requestDeleteSelected,
  };
}
