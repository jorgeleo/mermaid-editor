import { describe, it, expect, beforeEach } from "vitest";
import { createCanvasView } from "./canvas.js";

// ── fakes ────────────────────────────────────────────────────────────────

// Fake of the mermaid integration (same surface the canvas uses).
function fakeIntegration() {
  let lastGood = null;
  return {
    lastGood: () => lastGood,
    async render(text, container) {
      if (String(text).includes("BROKEN")) {
        if (lastGood) container.innerHTML = lastGood;
        return { ok: false, error: "invalid" };
      }
      const head = String(text).split("\n")[0];
      lastGood = `<svg data-text="${head}" xmlns="http://www.w3.org/2000/svg"></svg>`;
      container.innerHTML = lastGood;
      return { ok: true };
    },
    reset(container) {
      container.innerHTML = "";
      lastGood = null;
    },
  };
}

// Fake adapter: elements are "box X" lines; locate returns a node with
// deterministic geometry (happy-dom rects are all-zero, so the fake carries
// its own coordinates relative to the viewport, matching a 0-based host).
function fakeAdapter() {
  return {
    type: "flowchart",
    parseLine: (line) => {
      const m = line.match(/^box (\S+)$/);
      return m ? { kind: "box", id: m[1] } : null;
    },
    renderLine: (entry) => (entry.kind === "box" ? `box ${entry.id}` : entry.raw),
    palette: () => [],
    properties: () => [],
    parse(text) {
      const elements = [...String(text).matchAll(/^box (\S+)$/gm)].map((m) => ({
        id: m[1],
        kind: "box",
      }));
      return { elements };
    },
    apply: (text) => text,
    locate(svg, id) {
      // geometry is a pure function of the element id so tests can predict it
      const n = id.length;
      const x = id.charCodeAt(0) * 3;
      return {
        getBoundingClientRect: () => ({
          x,
          y: 10,
          width: 20 * n,
          height: 8,
          left: x,
          top: 10,
          right: x + 20 * n,
          bottom: 18,
        }),
      };
    },
  };
}

let host;
let integration;
let adapter;
let view;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  integration = fakeIntegration();
  adapter = fakeAdapter();
});

function makeView(options = {}) {
  view = createCanvasView({
    host,
    integration,
    adapter,
    ...options,
  });
  return view;
}

// ── tests ────────────────────────────────────────────────────────────────

describe("canvas: render", () => {
  it("renders the integration SVG into the canvas host", async () => {
    makeView();
    const result = await view.render("box A");
    expect(result.ok).toBe(true);
    const svg = host.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg.getAttribute("data-text")).toBe("box A");
  });

  it("reports validation failures from the integration", async () => {
    makeView();
    const result = await view.render("BROKEN");
    expect(result.ok).toBe(false);
    expect(result.error).toBe("invalid");
  });
});

describe("canvas: bind / rebind", () => {
  it("binds one overlay box per located element", async () => {
    makeView();
    await view.render("box A\nbox B");
    const boxes = view.overlay.getBoxes();
    expect(boxes.sort()).toEqual(["A", "B"]);
  });

  it("positions boxes from the located node's bounding box", async () => {
    makeView();
    await view.render("box A");
    const box = host.querySelector(".canvas-box");
    expect(box).not.toBeNull();
    // locate("A"): x = "A".charCodeAt(0) * 3 = 195, width = 20 * 1 = 20, y = 10, h = 8
    expect(box.style.left).toBe("195px");
    expect(box.style.top).toBe("10px");
    expect(box.style.width).toBe("20px");
    expect(box.style.height).toBe("8px");
  });

  it("re-binds after every re-render", async () => {
    makeView();
    await view.render("box A\nbox B");
    expect(view.overlay.getBoxes().sort()).toEqual(["A", "B"]);
    await view.render("box A\nbox B\nbox C");
    expect(view.overlay.getBoxes().sort()).toEqual(["A", "B", "C"]);
  });

  it("skips elements the adapter cannot locate", async () => {
    const partial = { ...adapter, locate: (svg, id) => (id === "A" ? adapter.locate(svg, id) : null) };
    makeView({ adapter: partial });
    await view.render("box A\nbox B");
    expect(view.overlay.getBoxes()).toEqual(["A"]);
  });
});

describe("canvas: last-good retention", () => {
  it("keeps the last good boxes when the new text is invalid", async () => {
    makeView();
    await view.render("box A\nbox B");
    const result = await view.render("BROKEN");
    expect(result.ok).toBe(false);
    expect(view.overlay.getBoxes().sort()).toEqual(["A", "B"]);
    expect(host.querySelector("svg")).not.toBeNull(); // integration kept it
  });
});

describe("canvas: selection", () => {
  it("clicking a box selects the element and notifies the callback", async () => {
    const seen = [];
    makeView({ onSelect: (element) => seen.push(element) });
    await view.render("box A\nbox B");
    host.querySelector('[data-id="B"]').dispatchEvent(new Event("click"));
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ id: "B", kind: "box" });
    expect(host.querySelector('[data-id="B"]').classList.contains("selected")).toBe(true);
  });

  it("clearSelection removes the highlight and notifies with null", async () => {
    const seen = [];
    makeView({ onSelect: (element) => seen.push(element) });
    await view.render("box A\nbox B");
    host.querySelector('[data-id="A"]').dispatchEvent(new Event("click"));
    view.clearSelection();
    expect(seen.at(-1)).toBeNull();
    expect(host.querySelector('[data-id="A"]').classList.contains("selected")).toBe(false);
  });

  it("re-render re-applies the highlight to a surviving selection", async () => {
    const seen = [];
    makeView({ onSelect: (element) => seen.push(element) });
    await view.render("box A\nbox B");
    host.querySelector('[data-id="A"]').dispatchEvent(new Event("click"));
    await view.render("box A\nbox B\nbox C");
    expect(host.querySelector('[data-id="A"]').classList.contains("selected")).toBe(true);
  });

  it("a selection that no longer exists is cleared on re-render", async () => {
    const seen = [];
    makeView({ onSelect: (element) => seen.push(element) });
    await view.render("box A\nbox B");
    host.querySelector('[data-id="B"]').dispatchEvent(new Event("click"));
    await view.render("box A"); // B gone
    expect(seen.at(-1)).toBeNull();
    expect(host.querySelector(".canvas-box.selected")).toBeNull();
  });
});

describe("canvas: setAdapter (type switches)", () => {
  it("clears the overlay when the adapter becomes null (read-only type)", async () => {
    makeView();
    await view.render("box A\nbox B");
    expect(view.overlay.getBoxes()).toHaveLength(2);
    view.setAdapter(null);
    expect(view.overlay.getBoxes()).toHaveLength(0);
  });

  it("re-binds with the new adapter's model after a swap", async () => {
    const other = {
      ...adapter,
      parse(text) {
        const elements = [...String(text).matchAll(/^widget (\S+)$/gm)].map((m) => ({
          id: m[1],
          kind: "widget",
        }));
        return { elements };
      },
      locate(svg, id) {
        return { getBoundingClientRect: () => ({ x: 1, y: 2, width: 10, height: 5, left: 1, top: 2, right: 11, bottom: 7 }) };
      },
    };
    makeView();
    await view.render("box A");
    view.setAdapter(other);
    await view.render("widget A"); // text in the new type's syntax
    expect(view.overlay.getBoxes()).toEqual(["A"]);
    expect(host.querySelector('[data-id="A"]').classList.contains("canvas-box")).toBe(true);
  });
});

// ── symbol strip (task 3.1) ──────────────────────────────────────────────

describe("canvas: symbol strip", () => {
  it("is hidden before any render", () => {
    makeView();
    expect(host.querySelector(".canvas__symbols").classList.contains("hidden")).toBe(true);
  });

  it("renders one square per reference, titled Sub-diagram", async () => {
    makeView();
    await view.render('flowchart TD\n%% sub-diagram: "child"\n%% sub-diagram: "grandchild"');
    const symbols = host.querySelectorAll(".canvas__symbol");
    expect(symbols).toHaveLength(2);
    expect([...symbols].map((s) => s.title)).toEqual(["Sub-diagram", "Sub-diagram"]);
    expect([...symbols].map((s) => s.textContent)).toEqual(["child", "grandchild"]);
  });

  it("renders an empty square per reference with no name", async () => {
    makeView();
    await view.render('flowchart TD\n%% sub-diagram: ""');
    const symbol = host.querySelector(".canvas__symbol");
    expect(symbol).not.toBeNull();
    expect(symbol.title).toBe("Sub-diagram");
    expect(symbol.textContent.trim()).toBe("");
  });

  it("updates the strip on re-render", async () => {
    makeView();
    await view.render('flowchart TD\n%% sub-diagram: "a"');
    expect(host.querySelectorAll(".canvas__symbol")).toHaveLength(1);
    await view.render('flowchart TD\n%% sub-diagram: "b"\n%% sub-diagram: ""');
    expect(host.querySelectorAll(".canvas__symbol")).toHaveLength(2);
    expect(host.querySelector(".canvas__symbol").textContent).toBe("b");
  });

  it("hides the strip when all references are removed", async () => {
    makeView();
    await view.render('flowchart TD\n%% sub-diagram: "a"');
    expect(host.querySelector(".canvas__symbols").classList.contains("hidden")).toBe(false);
    await view.render("flowchart TD");
    expect(host.querySelector(".canvas__symbols").classList.contains("hidden")).toBe(true);
    expect(host.querySelectorAll(".canvas__symbol")).toHaveLength(0);
  });

  it("keeps the last good strip when the reload fails", async () => {
    makeView();
    await view.render('flowchart TD\n%% sub-diagram: "a"');
    await view.render("BROKEN");
    expect(host.querySelectorAll(".canvas__symbol")).toHaveLength(1);
  });

  it("clicking a symbol calls onSymbolClick with the name", async () => {
    const seen = [];
    makeView({ onSymbolClick: (name) => seen.push(name) });
    await view.render('flowchart TD\n%% sub-diagram: "child"');
    host.querySelector(".canvas__symbol").dispatchEvent(new Event("click"));
    expect(seen).toEqual(["child"]);
  });
});
