import { describe, it, expect } from "vitest";
import { stateAdapter } from "./state.js";
import { roundTrip } from "./line.js";

const a = stateAdapter;

// ── parse ────────────────────────────────────────────────────────────────

describe("state: parse", () => {
  it("reads the header and the direction line", () => {
    expect(a.parse("stateDiagram\n  direction LR").direction).toBe("LR");
    expect(a.parse("stateDiagram-v2\n").header).toBe("stateDiagram-v2");
  });

  it("parses state declarations (plain, described, composite)", () => {
    const { states } = a.parse(
      `stateDiagram-v2
  A
  B : waiting
  state C {
    C1
  }
`
    );
    const byId = Object.fromEntries(states.map((s) => [s.id, s]));
    expect(byId["A"]).toMatchObject({ kind: "state", label: "A" });
    expect(byId["B"]).toMatchObject({ kind: "state", label: "waiting" });
    expect(byId["C"]).toMatchObject({ kind: "state", composite: true });
    expect(byId["C1"].line).toBe(4);
  });

  it("resolves [*] endpoints to root_start / root_end and nests them in composites", () => {
    const { states } = a.parse(
      `stateDiagram-v2
  [*] --> A
  A --> [*]
  state C {
    [*] --> C1
  }
`
    );
    const ids = states.map((s) => s.id);
    expect(ids).toContain("root_start");
    expect(ids).toContain("root_end");
    expect(ids).toContain("C_start");
    expect(states.find((s) => s.id === "root_start").shape).toBe("start");
    expect(states.find((s) => s.id === "root_end").shape).toBe("end");
  });

  it("parses transitions with both accepted arrows and their labels", () => {
    const { transitions } = a.parse(
      `stateDiagram-v2
  A --> B: go
  B -->> C
  C --> D
`
    );
    const byId = Object.fromEntries(transitions.map((t) => [t.id, t]));
    expect(byId["edge0"]).toMatchObject({ from: "A", to: "B", arrow: "-->", label: "go" });
    expect(byId["edge1"]).toMatchObject({ from: "B", to: "C", arrow: "-->>" });
    expect(byId["edge2"]).toMatchObject({ from: "C", to: "D" });
  });

  it("numbers transitions positionally, with notes consuming the shared counter", () => {
    // Mirrors the verified 12.3.0 db: a note block bumps the shared counter,
    // so the next transition's edge number jumps past it (edge2 is unused).
    const { transitions } = a.parse(
      `stateDiagram-v2
  [*] --> A
  A --> B: go
  Note right of A: a note
  B --> C
  C --> B
`
    );
    expect(transitions.map((t) => t.id)).toEqual(["edge0", "edge1", "edge3", "edge4"]);
  });

  it("creates implicit states for transition endpoints", () => {
    const { states } = a.parse("stateDiagram-v2\n  A --> B\n  B --> C");
    expect(states.map((s) => s.id).sort()).toEqual(["A", "B", "C"]);
  });

  it("exposes states and transitions as canvas elements", () => {
    const { elements } = a.parse("stateDiagram-v2\n  A --> B\n");
    expect(elements.map((e) => e.id).sort()).toEqual(["A", "B", "edge0"]);
    expect(elements.find((e) => e.id === "edge0").kind).toBe("transition");
  });
});

// ── pass-through ─────────────────────────────────────────────────────────

describe("state: pass-through", () => {
  it("round-trips a full diagram byte-for-byte (descr, fork, click, classDef, style, accTitle)", () => {
    const text = `stateDiagram-v2
  [*] --> A: begin
  A --> B
  A : c1
  <<fork>>
  click A "https://x.com" "tip"
  classDef red fill:red
  style A fill:#f9f
  accTitle: my title
`;
    expect(roundTrip(text, a.parseLine, a.renderLine)).toBe(text);
  });

  it("keeps ; -separated lines raw but still counts their statements for edge numbers", () => {
    const { transitions } = a.parse(
      `stateDiagram-v2
  A --> B ; B --> C
  C --> D
`
    );
    // The first line is unrecognized (raw) but its two relations each consume
    // one edge number, so the next recognized transition is edge2.
    expect(transitions.map((t) => t.id)).toEqual(["edge2"]);
  });
});

// ── operations ───────────────────────────────────────────────────────────

describe("state: addState", () => {
  it("adds a state with a generated id when none is given", () => {
    const out = a.apply("stateDiagram-v2\n  A --> B\n", { op: "addState" });
    expect(out).toBe("stateDiagram-v2\n  A --> B\n  S1\n");
  });

  it("suffixes a duplicate id to keep it unique", () => {
    const out = a.apply("stateDiagram-v2\n  S1 --> A\n", { op: "addState", id: "S1" });
    expect(out).toBe("stateDiagram-v2\n  S1 --> A\n  S12\n");
  });

  it("writes a description when given", () => {
    const out = a.apply("stateDiagram-v2\n", { op: "addState", id: "S1", descr: "waiting" });
    expect(out).toBe("stateDiagram-v2\n  S1 : waiting\n");
  });
});

describe("state: addTransition / connect", () => {
  it("creates a labeled transition with the given arrow", () => {
    const out = a.apply("stateDiagram-v2\n  A\n  B\n", {
      op: "addTransition",
      from: "A",
      to: "B",
      label: "go",
      arrow: "-->>",
    });
    expect(out).toBe("stateDiagram-v2\n  A\n  B\n  A -->> B: go\n");
  });

  it("treats a canvas connect gesture as a transition", () => {
    const out = a.apply("stateDiagram-v2\n  A\n  B\n", { op: "connect", from: "A", to: "B" });
    expect(out).toBe("stateDiagram-v2\n  A\n  B\n  A --> B\n");
  });

  it("is a no-op when the identical transition already exists", () => {
    const text = "stateDiagram-v2\n  A --> B: go\n";
    expect(a.apply(text, { op: "addTransition", from: "A", to: "B", label: "go" })).toBe(text);
  });
});

describe("state: remove", () => {
  it("remove on a state drops its declaration, its block, and its touching transitions", () => {
    const text = `stateDiagram-v2
  A --> B: go
  state C {
    C1 --> C2
  }
  C --> D
`;
    const out = a.apply(text, { op: "remove", id: "C" });
    expect(out).toBe("stateDiagram-v2\n  A --> B: go\n");
  });

  it("remove on a state cleans up transitions that reference it", () => {
    const text = `stateDiagram-v2
  A --> B
  B --> C
`;
    const out = a.apply(text, { op: "remove", id: "B" });
    expect(out).toBe("stateDiagram-v2\n");
  });

  it("remove on a transition id drops only that transition line", () => {
    const text = `stateDiagram-v2
  A --> B: go
  B --> C
`;
    const out = a.apply(text, { op: "remove", id: "edge0" });
    expect(out).toBe("stateDiagram-v2\n  B --> C\n");
  });
});

describe("state: setTransitionLabel / setProperty", () => {
  it("setTransitionLabel rewrites the transition label", () => {
    const text = `stateDiagram-v2
  [*] --> A: begin
  A --> B
`;
    const out = a.apply(text, { op: "setTransitionLabel", id: "edge0", value: "start" });
    expect(out).toBe("stateDiagram-v2\n  [*] --> A: start\n  A --> B\n");
  });

  it("clears the label when the value is empty", () => {
    const text = "stateDiagram-v2\n  A --> B: go\n";
    const out = a.apply(text, { op: "setProperty", id: "edge0", key: "label", value: "" });
    expect(out).toBe("stateDiagram-v2\n  A --> B\n");
  });

  it("changes the arrow via setProperty", () => {
    const text = "stateDiagram-v2\n  A --> B\n";
    const out = a.apply(text, { op: "setProperty", id: "edge0", key: "arrow", value: "-->>" });
    expect(out).toBe("stateDiagram-v2\n  A -->> B\n");
  });

  it("sets a state description via setProperty", () => {
    const text = "stateDiagram-v2\n  A\n  A --> B\n";
    const out = a.apply(text, { op: "setProperty", id: "A", key: "description", value: "the start" });
    expect(out).toBe("stateDiagram-v2\n  A : the start\n  A --> B\n");
  });
});

// ── palette / properties / locate ────────────────────────────────────────

describe("state: palette and properties", () => {
  it("offers a State and a Transition palette item", () => {
    expect(a.palette()).toEqual([
      { op: "addState", label: "State" },
      { op: "addTransition", label: "Transition" },
      { op: "addOperation", kind: "subDiagram", label: "Sub-diagram" },
    ]);
  });

  it("gives transitions a label text field and an arrow select", () => {
    expect(a.properties({ id: "edge0", kind: "transition" })).toEqual([
      { key: "label", label: "Label", kind: "text" },
      { key: "arrow", label: "Arrow", kind: "select", options: ["-->", "-->>"] },
    ]);
  });

  it("gives states a description text field", () => {
    expect(a.properties({ id: "A", kind: "state" })).toEqual([
      { key: "description", label: "Description", kind: "text" },
    ]);
  });

  it("returns no fields for no selection", () => {
    expect(a.properties(null)).toEqual([]);
  });
});

describe("state: locate", () => {
  // Mirrors the verified 12.3 output: states get `{diagramId}-state-{id}-{n}` groups,
  // transition paths get `{diagramId}-edge{N}` ids plus `data-id`.
  function makeSvg() {
    return new DOMParser()
      .parseFromString(
        `<svg id="mermaid-1" xmlns="http://www.w3.org/2000/svg">
          <g id="mermaid-1-state-root_start-0" class="statediagram-state"></g>
          <g id="mermaid-1-state-A-2" class="statediagram-state"></g>
          <g id="mermaid-1-state-B-4" class="statediagram-state"></g>
          <path id="mermaid-1-edge0" data-et="edge" data-id="edge0"></path>
          <path id="mermaid-1-edge1" data-et="edge" data-id="edge1"></path>
          <path id="mermaid-1-A----note-3" data-et="edge" data-id="A----note-3"></path>
        </svg>`,
        "image/svg+xml"
      )
      .documentElement;
  }

  it("locates a state by its id", () => {
    const svg = makeSvg();
    expect(a.locate(svg, "A")?.getAttribute("id")).toBe("mermaid-1-state-A-2");
  });

  it("locates the [*] states by their resolved ids", () => {
    const svg = makeSvg();
    expect(a.locate(svg, "root_start")?.getAttribute("id")).toBe("mermaid-1-state-root_start-0");
  });

  it("locates a transition by its positional edge id", () => {
    const svg = makeSvg();
    expect(a.locate(svg, "edge1")?.getAttribute("id")).toBe("mermaid-1-edge1");
  });

  it("returns null for unknown ids", () => {
    const svg = makeSvg();
    expect(a.locate(svg, "Z")).toBeNull();
    expect(a.locate(svg, "edge9")).toBeNull();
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
    const next = a.apply('stateDiagram-v2\n  A --> B\n', { op: "addOperation", kind: "subDiagram" });
    expect(next).toBe('stateDiagram-v2\n  A --> B\n%% sub-diagram: ""\n');
  });

  it("appends a named reference line on addOperation kind: subDiagram", () => {
    const next = a.apply('stateDiagram-v2\n  A --> B\n', { op: "addOperation", kind: "subDiagram", name: "Alpha" });
    expect(next).toBe('stateDiagram-v2\n  A --> B\n%% sub-diagram: "Alpha"\n');
  });

  it("rewrites the reference line in place with setSubDiagramName", () => {
    const next = a.apply("stateDiagram-v2\n  A --> B\n%% sub-diagram: \"\"\n", {
      op: "setSubDiagramName",
      name: "",
      newName: "Beta",
    });
    expect(next).toBe("stateDiagram-v2\n  A --> B\n%% sub-diagram: \"Beta\"\n");
  });
});
