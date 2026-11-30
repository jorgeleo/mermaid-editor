import { describe, it, expect } from "vitest";
import { flowchartAdapter } from "./flowchart.js";
import { roundTrip } from "./line.js";

const a = flowchartAdapter;

// ── parse ────────────────────────────────────────────────────────────────

describe("flowchart: parse", () => {
  const SAMPLE = `flowchart TD
  A[Start] --> B{Decision}
  B -->|yes| C[End]
  B -->|no| A
  D((Core)) --- E
  F -.-> G
`;

  it("reads the direction from the header line (flowchart and graph keywords)", () => {
    expect(a.parse("flowchart TD\n  A").direction).toBe("TD");
    expect(a.parse("graph LR\n  A").direction).toBe("LR");
  });

  it("parses node declarations with their shape and label", () => {
    const { nodes } = a.parse(SAMPLE);
    const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
    expect(byId.A).toMatchObject({ shape: "rect", label: "Start" });
    expect(byId.B).toMatchObject({ shape: "diamond", label: "Decision" });
    expect(byId.C).toMatchObject({ shape: "rect", label: "End" });
    expect(byId.D).toMatchObject({ shape: "circle", label: "Core" });
    expect(byId.E).toMatchObject({ shape: null }); // referenced only
  });

  it("parses edges with arrows and labels", () => {
    const { edges } = a.parse(SAMPLE);
    const byId = Object.fromEntries(edges.map((e) => [e.id, e]));
    expect(byId["A--B"]).toMatchObject({ from: "A", to: "B", label: null });
    expect(byId["B--C"]).toMatchObject({ from: "B", to: "C", label: "yes" });
    expect(byId["B--A"]).toMatchObject({ from: "B", to: "A", label: "no" });
    expect(byId["D--E"]).toBeDefined();
    expect(byId["F--G"]).toBeDefined();
  });

  it("exposes nodes and edges as canvas elements with stable ids", () => {
    const { elements } = a.parse("flowchart TD\n  A --> B");
    const ids = elements.map((e) => e.id).sort();
    expect(ids).toEqual(["A", "A--B", "B"]);
  });
});

// ── pass-through round-trip ──────────────────────────────────────────────

describe("flowchart: pass-through", () => {
  it("round-trips a full diagram byte-for-byte (subgraph, click, classDef, style, comments)", () => {
    const TEXT = `flowchart TD
  A[Start] --> B[End]
  subgraph G
    C --> D
  end
  click A callback
  classDef red fill:#f66
  style A fill:#f66
  %% a note
`;
    expect(roundTrip(TEXT, a.parseLine, a.renderLine)).toBe(TEXT);
  });
});

// ── operations ───────────────────────────────────────────────────────────

describe("flowchart: addNode", () => {
  it("starts an empty document as a flowchart when the first palette node is added", () => {
    const out = a.apply("", {
      op: "addNode",
      shape: "rect",
      label: "Node",
      syntax: "expanded",
    });
    expect(out).toBe('flowchart TD\n  N1@{ shape: rect, label: "Node" }');
  });

  it("adds a node with a generated id when none is given", () => {
    const out = a.apply("flowchart TD", { op: "addNode" });
    expect(out).toMatch(/N1/);
  });

  it("suffixes a duplicate id to keep it unique", () => {
    const out = a.apply("flowchart TD\n  A[Start]", { op: "addNode", id: "A" });
    expect(out).toContain("A[Start]");
    expect(out).toMatch(/\bA2\b/);
  });

  it("uses the label and shape from the op", () => {
    const out = a.apply("flowchart TD", { op: "addNode", id: "X", label: "Hi", shape: "diamond" });
    expect(out).toContain("X{Hi}");
  });

  it("omits the label brackets when no label is given", () => {
    const out = a.apply("flowchart TD", { op: "addNode", id: "X" });
    expect(out).toContain("X");
    expect(out).not.toContain("[]");
  });
});

describe("flowchart: addEdge / connect", () => {
  it("creates a labeled edge", () => {
    const out = a.apply("flowchart TD\n  A\n  B", { op: "addEdge", from: "A", to: "B", label: "yes" });
    expect(out).toContain("A -->|yes| B");
  });

  it("treats connect (canvas gesture) as an addEdge", () => {
    const out = a.apply("flowchart TD\n  A\n  B", { op: "connect", from: "A", to: "B" });
    expect(out).toContain("A --> B");
  });

  it("is a no-op when the same edge already exists", () => {
    const text = "flowchart TD\n  A --> B";
    expect(a.apply(text, { op: "addEdge", from: "A", to: "B" })).toBe(text);
  });
});

describe("flowchart: delete", () => {
  const TEXT = `flowchart TD
  A[Start] --> B
  B --> C
`;

  it("deleteNode removes the node and its incident edges", () => {
    const out = a.apply(TEXT, { op: "remove", id: "B" });
    expect(out).not.toContain("B");
    expect(out).toContain("A[Start]");
  });

  it("deleteNode via the remove op on a node id", () => {
    const out = a.apply(TEXT, { op: "deleteNode", id: "A" });
    expect(out).not.toContain("A");
    expect(out).toContain("B --> C");
  });

  it("deleteEdge removes only that edge", () => {
    const out = a.apply(TEXT, { op: "remove", id: "A--B" });
    expect(out).not.toContain("A --> B");
    expect(out).toContain("B --> C");
    expect(out).toContain("A[Start]");
  });
});

describe("flowchart: setLabel / setShape / setDirection", () => {
  const TEXT = `flowchart TD
  A[Start] -->|old| B
`;

  it("sets a node label, keeping its shape", () => {
    const out = a.apply(TEXT, { op: "setLabel", id: "A", label: "New" });
    expect(out).toContain("A[New] -->|old| B");
  });

  it("sets an edge label", () => {
    const out = a.apply(TEXT, { op: "setLabel", id: "A--B", label: "new" });
    expect(out).toContain("A[Start] -->|new| B");
  });

  it("clears an edge label when set to empty", () => {
    const out = a.apply(TEXT, { op: "setLabel", id: "A--B", label: "" });
    expect(out).toContain("A[Start] --> B");
  });

  it("sets a node shape", () => {
    const out = a.apply("flowchart TD\n  A[Start]", { op: "setShape", id: "A", shape: "diamond" });
    expect(out).toContain("A{Start}");
  });

  it("sets the direction on the header line", () => {
    const out = a.apply(TEXT, { op: "setDirection", direction: "LR" });
    expect(out.split("\n")[0]).toBe("flowchart LR");
  });

  it("setProperty dispatches to setLabel / setShape for nodes and edges", () => {
    expect(a.apply(TEXT, { op: "setProperty", id: "A", key: "label", value: "X" })).toContain("A[X]");
    expect(a.apply(TEXT, { op: "setProperty", id: "A--B", key: "label", value: "Y" })).toContain("-->|Y|");
    expect(a.apply("flowchart TD\n  A[x]", { op: "setProperty", id: "A", key: "shape", value: "circle" })).toContain("A((x))");
  });
});

// ── palette / properties / locate ────────────────────────────────────────

describe("flowchart: palette and properties", () => {
  it("offers each supported flowchart node shape", () => {
    const nodes = a.palette().filter((item) => item.op === "addNode");
    expect(nodes).toHaveLength(53);
    expect(nodes.every((item) => item.args.shape && item.args.syntax === "expanded" && item.icon)).toBe(true);
  });

  it("offers label + shape for nodes and label for edges", () => {
    const nodeProps = a.properties({ id: "A", kind: "node" }).map((f) => f.key);
    expect(nodeProps).toEqual(["label", "shape"]);
    const edgeProps = a.properties({ id: "A--B", kind: "edge" }).map((f) => f.key);
    expect(edgeProps).toEqual(["label", "arrow"]);
    const shapeField = a.properties({ id: "A", kind: "node" }).find((f) => f.key === "shape");
    expect(shapeField.kind).toBe("select");
    expect(shapeField.options.length).toBeGreaterThan(3);
  });
});

describe("flowchart: locate", () => {
  function makeSvg() {
    // Mirrors the real 12.3 output: nodes get `{diagramId}-flowchart-{id}-{n}`,
    // edge paths get `{diagramId}-L_{from}_{to}_{n}`.
    return new DOMParser()
      .parseFromString(
        `<svg id="mermaid-1" xmlns="http://www.w3.org/2000/svg">
          <g id="mermaid-1-flowchart-A-0" class="node default"></g>
          <g id="mermaid-1-flowchart-B-0" class="node default"></g>
          <path id="mermaid-1-L_A_B_0" class="flowchart-link"></path>
        </svg>`,
        "image/svg+xml"
      )
      .documentElement;
  }

  it("locates a node by its id", () => {
    const svg = makeSvg();
    expect(a.locate(svg, "A")?.getAttribute("id")).toBe("mermaid-1-flowchart-A-0");
  });

  it("locates an edge from its from--to id", () => {
    const svg = makeSvg();
    expect(a.locate(svg, "A--B")?.getAttribute("id")).toBe("mermaid-1-L_A_B_0");
  });

  it("returns null for unknown ids", () => {
    expect(a.locate(makeSvg(), "Z")).toBeNull();
    expect(a.locate(makeSvg(), "Z--Y")).toBeNull();
  });
});


describe("sub-diagram chip (ADR-0004)", () => {
  it("offers the Sub-diagram chip as the last palette item", () => {
    const items = a.palette();
    expect(items[items.length - 1]).toEqual({
      op: "addOperation",
      kind: "subDiagram",
      label: "Sub-diagram",
    });
  });

  it("appends an empty-name reference line on addOperation kind: subDiagram", () => {
    const next = a.apply('flowchart TD\n  A --> B\n', { op: "addOperation", kind: "subDiagram" });
    expect(next).toBe('flowchart TD\n  A --> B\n%% sub-diagram: ""\n');
  });

  it("appends a named reference line on addOperation kind: subDiagram", () => {
    const next = a.apply('flowchart TD\n  A --> B\n', { op: "addOperation", kind: "subDiagram", name: "Alpha" });
    expect(next).toBe('flowchart TD\n  A --> B\n%% sub-diagram: "Alpha"\n');
  });

  it("rewrites the reference line in place with setSubDiagramName", () => {
    const next = a.apply("flowchart TD\n  A --> B\n%% sub-diagram: \"\"\n", {
      op: "setSubDiagramName",
      name: "",
      newName: "Beta",
    });
    expect(next).toBe("flowchart TD\n  A --> B\n%% sub-diagram: \"Beta\"\n");
  });
});
