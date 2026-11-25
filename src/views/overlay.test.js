import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createOverlay } from "./overlay.js";

// The overlay is tested directly with a dispatch spy in place of the sync
// layer (task 12 provides the real one).

let container;
let dispatch;
let overlay;

function setup() {
  container = document.createElement("div");
  container.className = "canvas__overlay";
  document.body.append(container);
  dispatch = vi.fn();
  overlay = createOverlay(container);
  overlay.onDispatch(dispatch);
  overlay.setBoxes([
    { id: "A", kind: "box", x: 0, y: 0, w: 50, h: 20 },
    { id: "B", kind: "box", x: 100, y: 0, w: 50, h: 20 },
  ]);
  return { container, dispatch, overlay };
}

afterEach(() => {
  container.remove();
});

function dropEvent(payload) {
  const event = new Event("drop", { bubbles: true, cancelable: true });
  event.dataTransfer = {
    getData: (type) =>
      type === "application/x-mermaid-op" ? JSON.stringify(payload) : "",
  };
  return event;
}

// ── drop: palette item → canvas ──────────────────────────────────────────

describe("overlay: drop", () => {
  it("allows drops by preventing the default on dragover", () => {
    const { container } = setup();
    const over = new Event("dragover", { cancelable: true });
    container.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
  });

  it("dispatches the palette item's op on drop", () => {
    const { container, dispatch } = setup();
    container.dispatchEvent(dropEvent({ op: "addNode" }));
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({ op: "addNode" });
  });

  it("ignores drops that carry no payload", () => {
    const { container, dispatch } = setup();
    const event = new Event("drop", { bubbles: true, cancelable: true });
    event.dataTransfer = { getData: () => "" };
    container.dispatchEvent(event);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("ignores malformed payloads", () => {
    const { container, dispatch } = setup();
    const event = new Event("drop", { bubbles: true, cancelable: true });
    event.dataTransfer = {
      getData: () => "{not json",
    };
    container.dispatchEvent(event);
    expect(dispatch).not.toHaveBeenCalled();
  });
});

// ── connect: drag from node A onto node B ────────────────────────────────

describe("overlay: connect", () => {
  it("dispatches connect when dragging from one box and releasing on another", () => {
    const { dispatch, overlay } = setup();
    overlay.boxFor("A").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    overlay.boxFor("B").dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    expect(dispatch).toHaveBeenCalledWith({ op: "connect", from: "A", to: "B" });
  });

  it("does not dispatch when releasing outside any box", () => {
    const { container, dispatch, overlay } = setup();
    overlay.boxFor("A").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    container.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("does not dispatch a self-connect", () => {
    const { dispatch, overlay } = setup();
    const a = overlay.boxFor("A");
    a.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    a.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("marks the source box while a connect drag is in flight", () => {
    const { overlay } = setup();
    const a = overlay.boxFor("A");
    a.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(a.classList.contains("connecting")).toBe(true);
    const b = overlay.boxFor("B");
    b.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    expect(a.classList.contains("connecting")).toBe(false);
  });
});

// ── delete: affordance + explicit request ────────────────────────────────

describe("overlay: delete", () => {
  it("shows a delete affordance on the selected box only", () => {
    const { overlay } = setup();
    expect(overlay.boxFor("A").querySelector(".canvas-box__delete")).toBeNull();
    overlay.highlight("A");
    expect(overlay.boxFor("A").querySelector(".canvas-box__delete")).not.toBeNull();
    expect(overlay.boxFor("B").querySelector(".canvas-box__delete")).toBeNull();
  });

  it("the affordance dispatches remove for the selected element", () => {
    const { dispatch, overlay } = setup();
    overlay.highlight("A");
    overlay
      .boxFor("A")
      .querySelector(".canvas-box__delete")
      .dispatchEvent(new Event("click", { bubbles: true }));
    expect(dispatch).toHaveBeenCalledWith({ op: "remove", id: "A" });
  });

  it("the affordance click does not re-trigger selection", () => {
    const { dispatch, overlay } = setup();
    overlay.highlight("B");
    overlay
      .boxFor("B")
      .querySelector(".canvas-box__delete")
      .dispatchEvent(new Event("click", { bubbles: true }));
    // only the remove op, no second "select" side effect
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it("requestDeleteSelected() dispatches remove for the current selection", () => {
    const { dispatch, overlay } = setup();
    overlay.requestDeleteSelected(); // nothing selected yet
    expect(dispatch).not.toHaveBeenCalled();
    overlay.highlight("B");
    overlay.requestDeleteSelected();
    expect(dispatch).toHaveBeenCalledWith({ op: "remove", id: "B" });
  });
});
