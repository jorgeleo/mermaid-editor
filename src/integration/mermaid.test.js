import { describe, it, expect, beforeEach } from "vitest";
import { MermaidIntegration } from "./mermaid.js";

// NOTE (test environment): happy-dom's tokenizer mangles a literal `-->`
// inside SVG text (it is treated as a comment-ender even in foreign content),
// which real browsers do not do. Fakes below therefore use single-`>` arrows
// (`A->>B`), which happy-dom parses faithfully. The app code itself uses the
// standard `innerHTML = svg` pattern, correct in real browsers.

// A faithful-enough fake of the mermaid 12 public API used by the integration.
function fakeMermaid() {
  return {
    initialize() {},
    async parse(text, { suppressErrors } = {}) {
      if (!String(text).trim() || String(text).includes("BROKEN")) {
        if (suppressErrors) return false;
        throw new Error("Parse error on line 1: syntax error");
      }
      return { diagramType: "flowchart-v2", config: {} };
    },
    async render(id, text) {
      if (String(text).includes("BROKEN")) throw new Error("cannot render");
      const head = String(text).split("\n")[0];
      return {
        svg: `<svg data-rendered="${head}" xmlns="http://www.w3.org/2000/svg"><text>${text}</text></svg>`,
        diagramType: "flowchart-v2",
      };
    },
  };
}

let integration;
let container;

beforeEach(() => {
  integration = new MermaidIntegration(fakeMermaid());
  container = document.createElement("div");
  document.body.appendChild(container);
});

describe("mermaid integration: validate", () => {
  it("reports valid text with its diagram type", async () => {
    const result = await integration.validate("sequenceDiagram\n  A->>B: hi");
    expect(result.ok).toBe(true);
    expect(result.diagramType).toBe("flowchart-v2");
  });

  it("reports invalid text with an error message", async () => {
    const result = await integration.validate("BROKEN diagram");
    expect(result.ok).toBe(false);
    expect(result.error).toBeTypeOf("string");
    expect(result.error.length).toBeGreaterThan(0);
  });

  it("reports empty text as not renderable", async () => {
    const result = await integration.validate("   \n ");
    expect(result.ok).toBe(false);
  });
});

describe("mermaid integration: render", () => {
  it("injects the rendered SVG into the container", async () => {
    const result = await integration.render("sequenceDiagram\n  A->>B: hi", container);
    expect(result.ok).toBe(true);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg.getAttribute("data-rendered")).toBe("sequenceDiagram");
    expect(svg.textContent).toContain("A->>B: hi");
  });

  it("keeps the last good SVG when the new text is invalid", async () => {
    await integration.render("sequenceDiagram\n  A->>B: one", container);
    const result = await integration.render("BROKEN", container);
    expect(result.ok).toBe(false);
    expect(container.querySelector("svg")?.getAttribute("data-rendered")).toBe("sequenceDiagram");
    expect(container.querySelector("svg")?.textContent).toContain("one");
  });

  it("replaces the canvas when the text is valid again", async () => {
    await integration.render("sequenceDiagram\n  A->>B: one", container);
    await integration.render("BROKEN", container);
    const result = await integration.render("sequenceDiagram\n  A->>B: two", container);
    expect(result.ok).toBe(true);
    const svg = container.querySelector("svg");
    expect(svg?.textContent).toContain("two");
    expect(svg?.textContent).not.toContain("one");
    expect(container.querySelectorAll("svg")).toHaveLength(1);
  });

  it("leaves the container untouched on a first-ever invalid render", async () => {
    container.innerHTML = "<p>placeholder</p>";
    const result = await integration.render("BROKEN", container);
    expect(result.ok).toBe(false);
    expect(container.querySelector("p")?.textContent).toBe("placeholder");
  });

  it("reset() clears the canvas and forgets the last good SVG", async () => {
    await integration.render("sequenceDiagram\n  A->>B: one", container);
    integration.reset(container);
    expect(container.innerHTML).toBe("");
    const result = await integration.render("BROKEN", container);
    expect(result.ok).toBe(false);
    expect(container.innerHTML).toBe(""); // nothing to keep
  });
});
