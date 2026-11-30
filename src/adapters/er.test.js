import { describe, it, expect } from "vitest";
import { erAdapter } from "./er.js";
import { roundTrip } from "./line.js";

const a = erAdapter;

// ── parse ────────────────────────────────────────────────────────────────

describe("er: parse", () => {
  it("reads the header and the direction line", () => {
    expect(a.parse("erDiagram\n  direction LR").direction).toBe("LR");
    expect(a.parse("erDiagram\n").header).toBe("erDiagram");
  });

  it("parses bare entities and braced attribute blocks", () => {
    const { entities } = a.parse(
      `erDiagram
  USER {
    string name
    int age PK
  }
  ORDER
`
    );
    const byId = Object.fromEntries(entities.map((e) => [e.id, e]));
    expect(byId["USER"]).toMatchObject({
      kind: "entity",
      label: "USER",
      block: true,
      attributes: ["string name", "int age PK"],
    });
    expect(byId["ORDER"]).toMatchObject({ kind: "entity", label: "ORDER", block: false });
  });

  it("parses relationships with crow's-foot cardinalities and their labels", () => {
    const { relationships } = a.parse(
      `erDiagram
  USER ||--o{ ORDER : places
  ORDER |o--|| PAYMENT : pays
`
    );
    const byId = Object.fromEntries(relationships.map((r) => [r.id, r]));
    expect(byId["USER--ORDER"]).toMatchObject({
      from: "USER",
      to: "ORDER",
      cardA: "||",
      cardB: "o{",
      label: "places",
    });
    expect(byId["ORDER--PAYMENT"]).toMatchObject({ cardA: "|o", cardB: "||" });
  });

  it("accepts the text and numeric cardinality forms", () => {
    const { relationships } = a.parse(
      `erDiagram
  A 1+--0+ B : r1
  C many--one D : r2
`
    );
    const byId = Object.fromEntries(relationships.map((r) => [r.id, r]));
    expect(byId["A--B"]).toMatchObject({ cardA: "1+", cardB: "0+" });
    expect(byId["C--D"]).toMatchObject({ cardA: "many", cardB: "one" });
  });

  it("creates implicit entities for relationship endpoints", () => {
    const { entities } = a.parse("erDiagram\n  A |o--|| B : r\n");
    expect(entities.map((e) => e.id).sort()).toEqual(["A", "B"]);
  });

  it("exposes entities and relationships as canvas elements", () => {
    const { elements } = a.parse("erDiagram\n  A ||--|| B : r\n");
    expect(elements.map((e) => e.id)).toEqual(["A", "B", "A--B"]);
    expect(elements.find((e) => e.id === "A--B").kind).toBe("relationship");
  });
});

// ── pass-through ─────────────────────────────────────────────────────────

describe("er: pass-through", () => {
  it("round-trips a full diagram byte-for-byte (classDef, subgraph, accTitle, .., ;, single-line block, alias, quoted name)", () => {
    const text = `erDiagram
  USER { string name }
  "Quoted Entity" |o..|{ B : dashed
  A |o--|{ B ; C ||--|| D
  # a comment
  classDef red fill:#f00
  class USER red
  style USER fill:#f9f
  subgraph grp
    USER as u
  end
  accTitle: my title
`;
    expect(roundTrip(text, a.parseLine, a.renderLine)).toBe(text);
  });

  it("keeps dot-dot relationships and role-less relationships raw", () => {
    const text = `erDiagram
  A |o..|{ B : r
  C }|--|| D
`;
    const { relationships } = a.parse(text);
    expect(relationships).toEqual([]);
    expect(roundTrip(text, a.parseLine, a.renderLine)).toBe(text);
  });
});

// ── operations ───────────────────────────────────────────────────────────

describe("er: addEntity", () => {
  it("adds an entity with a generated id when none is given", () => {
    const out = a.apply("erDiagram\n  USER\n", { op: "addEntity" });
    expect(out).toBe("erDiagram\n  USER\n  E1\n");
  });

  it("suffixes a duplicate id to keep it unique", () => {
    const out = a.apply("erDiagram\n  E1\n", { op: "addEntity", id: "E1" });
    expect(out).toBe("erDiagram\n  E1\n  E12\n");
  });

  it("writes an attribute block when attributes are given", () => {
    const out = a.apply("erDiagram\n", {
      op: "addEntity",
      id: "USER",
      attributes: ["string name", "int age PK"],
    });
    expect(out).toBe("erDiagram\n  USER {\n    string name\n    int age PK\n  }\n");
  });
});

describe("er: addRelationship / connect", () => {
  it("creates a relationship with the given cardinalities and label", () => {
    const out = a.apply("erDiagram\n  A\n  B\n", {
      op: "addRelationship",
      from: "A",
      to: "B",
      cardA: "|o",
      cardB: "o{",
      label: "buys",
    });
    expect(out).toBe("erDiagram\n  A\n  B\n  A |o--o{ B : buys\n");
  });

  it("defaults to ||--|| with a role when nothing is given", () => {
    const out = a.apply("erDiagram\n  A\n  B\n", { op: "connect", from: "A", to: "B" });
    expect(out).toBe("erDiagram\n  A\n  B\n  A ||--|| B : role\n");
  });

  it("is a no-op when the identical relationship already exists", () => {
    const text = "erDiagram\n  A ||--|| B : role\n";
    expect(a.apply(text, { op: "addRelationship", from: "A", to: "B" })).toBe(text);
  });
});

describe("er: remove", () => {
  it("remove on an entity drops its declaration, its block, and its touching relationships", () => {
    const text = `erDiagram
  USER {
    string name
  }
  USER ||--o{ ORDER : places
  ORDER |o--|| PAYMENT : pays
`;
    const out = a.apply(text, { op: "remove", id: "ORDER" });
    expect(out).toBe(
      `erDiagram
  USER {
    string name
  }
`
    );
  });

  it("remove on an entity cleans up relationships that reference it", () => {
    const text = `erDiagram
  A |o--|| B : r1
  B ||--o{ C : r2
`;
    const out = a.apply(text, { op: "remove", id: "B" });
    expect(out).toBe("erDiagram\n");
  });

  it("remove on a relationship id drops only that relationship line", () => {
    const text = `erDiagram
  A ||--|| B : r1
  B |o--o{ C : r2
`;
    const out = a.apply(text, { op: "remove", id: "A--B" });
    expect(out).toBe("erDiagram\n  B |o--o{ C : r2\n");
  });
});

describe("er: setCardinality / setProperty", () => {
  it("changes a cardinality via setProperty", () => {
    const text = "erDiagram\n  A ||--|| B : r\n";
    const out = a.apply(text, { op: "setProperty", id: "A--B", key: "cardA", value: "|o" });
    expect(out).toBe("erDiagram\n  A |o--|| B : r\n");
  });

  it("supports the setCardinality op with a side", () => {
    const text = "erDiagram\n  A ||--|| B : r\n";
    const out = a.apply(text, { op: "setCardinality", id: "A--B", side: "b", value: "o{" });
    expect(out).toBe("erDiagram\n  A ||--o{ B : r\n");
  });

  it("rewrites the label via setProperty", () => {
    const text = "erDiagram\n  A ||--|| B : r1\n";
    const out = a.apply(text, { op: "setProperty", id: "A--B", key: "label", value: "r2" });
    expect(out).toBe("erDiagram\n  A ||--|| B : r2\n");
  });

  it("clears the label when the value is empty", () => {
    const text = "erDiagram\n  A ||--|| B : r\n";
    const out = a.apply(text, { op: "setProperty", id: "A--B", key: "label", value: "" });
    expect(out).toBe("erDiagram\n  A ||--|| B\n");
  });

  it("rebuilds an entity attribute block via setProperty attributes", () => {
    const text = `erDiagram
  USER {
    string name
  }
  USER ||--|| ORDER : r
`;
    const out = a.apply(text, {
      op: "setProperty",
      id: "USER",
      key: "attributes",
      value: "int age PK",
    });
    expect(out).toBe("erDiagram\n  USER {\n    int age PK\n  }\n  USER ||--|| ORDER : r\n");
  });
});

// ── palette / properties / locate ────────────────────────────────────────

describe("er: palette and properties", () => {
  it("offers an Entity and a Relationship palette item", () => {
    expect(a.palette()).toEqual([
      { op: "addEntity", label: "Entity" },
      { op: "addRelationship", label: "Relationship" },
      { op: "addOperation", kind: "subDiagram", label: "Sub-diagram" },
    ]);
  });

  it("gives relationships a label text field and cardinality selects", () => {
    const props = a.properties({ id: "A--B", kind: "relationship" });
    const keys = props.map((f) => f.key);
    expect(keys).toEqual(["label", "cardA", "cardB"]);
    const cardA = props.find((f) => f.key === "cardA");
    expect(cardA.kind).toBe("select");
    expect(cardA.options).toContain("||");
    expect(cardA.options).toContain("o{");
  });

  it("gives entities an attributes textarea", () => {
    expect(a.properties({ id: "A", kind: "entity" })).toEqual([
      { key: "attributes", label: "Attributes", kind: "textarea" },
    ]);
  });

  it("returns no fields for no selection", () => {
    expect(a.properties(null)).toEqual([]);
  });
});

describe("er: locate", () => {
  // Mirrors the verified 12.3 output: entities get `{diagramId}-entity-{name}-{n}`
  // groups, relationship paths get `{diagramId}-id_entity-{A}-{n}_entity-{B}-{n}_{c}`
  // ids plus `data-id` without the diagram prefix.
  function makeSvg() {
    return new DOMParser()
      .parseFromString(
        `<svg id="mermaid-1" xmlns="http://www.w3.org/2000/svg">
          <g id="mermaid-1-entity-USER-0" class="node default"></g>
          <g id="mermaid-1-entity-ORDER-1" class="node default"></g>
          <path id="mermaid-1-id_entity-USER-0_entity-ORDER-1_0" data-et="edge" data-id="id_entity-USER-0_entity-ORDER-1_0"></path>
          <path id="mermaid-1-id_entity-ORDER-1_entity-USER-0_1" data-et="edge" data-id="id_entity-ORDER-1_entity-USER-0_1"></path>
        </svg>`,
        "image/svg+xml"
      )
      .documentElement;
  }

  it("locates an entity by its name", () => {
    const svg = makeSvg();
    expect(a.locate(svg, "ORDER")?.getAttribute("id")).toBe("mermaid-1-entity-ORDER-1");
  });

  it("locates a relationship by its endpoints", () => {
    const svg = makeSvg();
    expect(a.locate(svg, "USER--ORDER")?.getAttribute("data-id")).toBe(
      "id_entity-USER-0_entity-ORDER-1_0"
    );
  });

  it("returns null for unknown ids", () => {
    const svg = makeSvg();
    expect(a.locate(svg, "Z")).toBeNull();
    expect(a.locate(svg, "Z--ORDER")).toBeNull();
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
    const next = a.apply('erDiagram\n  A ||--|| B : r\n', { op: "addOperation", kind: "subDiagram" });
    expect(next).toBe('erDiagram\n  A ||--|| B : r\n%% sub-diagram: ""\n');
  });

  it("appends a named reference line on addOperation kind: subDiagram", () => {
    const next = a.apply('erDiagram\n  A ||--|| B : r\n', { op: "addOperation", kind: "subDiagram", name: "Alpha" });
    expect(next).toBe('erDiagram\n  A ||--|| B : r\n%% sub-diagram: "Alpha"\n');
  });

  it("rewrites the reference line in place with setSubDiagramName", () => {
    const next = a.apply("erDiagram\n  A ||--|| B : r\n%% sub-diagram: \"\"\n", {
      op: "setSubDiagramName",
      name: "",
      newName: "Beta",
    });
    expect(next).toBe("erDiagram\n  A ||--|| B : r\n%% sub-diagram: \"Beta\"\n");
  });
});
