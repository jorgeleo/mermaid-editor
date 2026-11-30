import { describe, it, expect } from "vitest";
import { classAdapter } from "./class.js";
import { roundTrip } from "./line.js";

const a = classAdapter;

// ── parse ────────────────────────────────────────────────────────────────

describe("class: parse", () => {
  const SAMPLE = `classDiagram
  direction LR
  class Person {
    +String name
    -int age
    +getName(): String
  }
  Person <|-- Employee
  Employee *-- Address : lives at
  Admin o-- Task
  User -- Session
  Config ..> Core : depends
  note for Person "A person"
`;

  it("reads the header and the direction line", () => {
    expect(a.parse("classDiagram\n  direction LR").direction).toBe("LR");
    expect(a.parse("classDiagram-v2\n").header).toBe("classDiagram-v2");
  });

  it("parses a class declaration with its member block", () => {
    const { classes } = a.parse(SAMPLE);
    const person = classes.find((c) => c.id === "Person");
    expect(person).toMatchObject({
      label: "Person",
      members: ["+String name", "-int age", "+getName(): String"],
    });
  });

  it("parses relationships with their arrow kind and label", () => {
    const { relationships } = a.parse(SAMPLE);
    const byId = Object.fromEntries(relationships.map((r) => [r.id, r]));
    expect(byId["Person--Employee"]).toMatchObject({ from: "Person", to: "Employee", arrow: "<|--" });
    expect(byId["Employee--Address"]).toMatchObject({ from: "Employee", to: "Address", label: "lives at" });
    expect(byId["Admin--Task"]).toMatchObject({ arrow: "o--" });
    expect(byId["User--Session"]).toMatchObject({ arrow: "--" });
    expect(byId["Config--Core"]).toMatchObject({ arrow: "..>", label: "depends" });
  });

  it("parses implicit classes referenced only by relationships", () => {
    const { classes } = a.parse("classDiagram\n  Person <|-- Employee\n  Person *-- Address");
    const ids = classes.map((c) => c.id).sort();
    expect(ids).toEqual(["Address", "Employee", "Person"]);
    const address = classes.find((c) => c.id === "Address");
    expect(address.members).toEqual([]);
  });

  it("exposes classes and relationships as canvas elements", () => {
    const { elements } = a.parse("classDiagram\n  A <|-- B");
    const ids = elements.map((e) => e.id).sort();
    expect(ids).toEqual(["A", "A--B", "B"]);
  });
});

// ── pass-through round-trip ──────────────────────────────────────────────

describe("class: pass-through", () => {
  it("round-trips a full diagram byte-for-byte (classDef, style, note, direction)", () => {
    const TEXT = `classDiagram
  direction LR
  class Person {
    +String name
    -int age
    +getName(): String
  }
  Person <|-- Employee: extends
  classDef admin fill:#f9f,stroke:#333
  style Person fill:#f66
  note for Person "The person"
`;
    expect(roundTrip(TEXT, a.parseLine, a.renderLine)).toBe(TEXT);
  });
});

// ── operations ───────────────────────────────────────────────────────────

describe("class: addClass", () => {
  it("adds a class with a generated id when none is given", () => {
    const out = a.apply("classDiagram\n", { op: "addClass" });
    expect(out).toMatch(/class C\d+/);
  });

  it("suffixes a duplicate id to keep it unique", () => {
    const out = a.apply("classDiagram\n  class C1", { op: "addClass", id: "C1" });
    expect(out).toContain("class C1\n");
    expect(out).toMatch(/C1\d+/);
  });

  it("writes a braced member block when members are given", () => {
    const out = a.apply("classDiagram\n", {
      op: "addClass",
      id: "Person",
      members: ["+name: string"],
    });
    expect(out).toContain("class Person {");
    expect(out).toContain("+name: string");
    expect(out).toContain("}");
  });
});

describe("class: addRelationship / connect", () => {
  const TEXT = "classDiagram\n  class A\n  class B";

  it("creates a relationship with the given arrow and label", () => {
    const out = a.apply(TEXT, { op: "addRelationship", from: "A", to: "B", arrow: "<|--", label: "extends" });
    expect(out).toContain("A <|-- B: extends");
  });

  it("treats a canvas connect gesture as an association", () => {
    const out = a.apply(TEXT, { op: "connect", from: "A", to: "B" });
    expect(out).toContain("A -- B");
  });

  it("is a no-op when the identical relationship already exists", () => {
    const text = "classDiagram\n  class A\n  class B\n  A -- B";
    expect(a.apply(text, { op: "addRelationship", from: "A", to: "B" })).toBe(text);
  });
});

describe("class: remove", () => {
  const TEXT = `classDiagram
  class A {
    +m: string
  }
  class B
  A <|-- B
  C -- D
`;

  it("remove on a class drops its declaration, members, and every relationship touching it", () => {
    const out = a.apply(TEXT, { op: "remove", id: "A" });
    expect(out).not.toContain("A");
    expect(out).toContain("class B");
    expect(out).toContain("C -- D");
  });

  it("remove on a relationship id drops only that relationship line", () => {
    const out = a.apply(TEXT, { op: "remove", id: "A--B" });
    expect(out).not.toContain("<|--");
    expect(out).toContain("C -- D");
    expect(out).toContain("class A {");
  });
});

describe("class: setMembers / setProperty", () => {
  const TEXT = `classDiagram
  class P {
    +old: string
  }
  P <|-- Q
`;

  it("setMembers replaces the class's member block", () => {
    const out = a.apply(TEXT, { op: "setMembers", id: "P", members: ["+a: int", "+b: string"] });
    expect(out).toBe("classDiagram\n  class P {\n    +a: int\n    +b: string\n  }\n  P <|-- Q\n");
  });

  it("setProperty routes members (class) and label/arrow (relationship)", () => {
    expect(
      a.apply("classDiagram\n  class P {\n    +old: string\n  }", {
        op: "setProperty",
        id: "P",
        key: "members",
        value: "+x: int\n+y: int",
      })
    ).toContain("+x: int");
    expect(
      a.apply(TEXT, { op: "setProperty", id: "P--Q", key: "label", value: "extends" })
    ).toContain("P <|-- Q: extends");
    expect(
      a.apply(TEXT, { op: "setProperty", id: "P--Q", key: "arrow", value: "--" })
    ).toContain("P -- Q");
  });
});

// ── palette / properties / locate ────────────────────────────────────────

describe("class: palette and properties", () => {
  it("offers Class and Relationship palette items", () => {
    const ops = a.palette().map((item) => item.op);
    expect(ops).toEqual(expect.arrayContaining(["addClass", "addRelationship"]));
  });

  it("offers a members field for classes and label + arrow for relationships", () => {
    expect(a.properties({ id: "A", kind: "class" }).map((f) => f.key)).toEqual(["members"]);
    expect(a.properties({ id: "A--B", kind: "relationship" }).map((f) => f.key)).toEqual([
      "label",
      "arrow",
    ]);
    const arrowField = a
      .properties({ id: "A--B", kind: "relationship" })
      .find((f) => f.key === "arrow");
    expect(arrowField.kind).toBe("select");
    expect(arrowField.options.length).toBeGreaterThan(2);
  });
});

describe("class: locate", () => {
  // Mirrors the real 12.3 output: class nodes render <g id="{diagramId}-classId-{name}-{n}">,
  // relationship paths render <path id="{diagramId}-id_{from}_{to}_{n}"> (counter from 1).
  function makeSvg() {
    return new DOMParser()
      .parseFromString(
        `<svg id="mermaid-1" xmlns="http://www.w3.org/2000/svg">
          <g id="mermaid-1-classId-A-0" class="node default"></g>
          <g id="mermaid-1-classId-B-1" class="node default"></g>
          <path id="mermaid-1-id_A_B_1" class="flowchart-link"></path>
        </svg>`,
        "image/svg+xml"
      )
      .documentElement;
  }

  it("locates a class by its id", () => {
    expect(a.locate(makeSvg(), "A")?.getAttribute("id")).toBe("mermaid-1-classId-A-0");
  });

  it("locates a relationship from its from--to id", () => {
    expect(a.locate(makeSvg(), "A--B")?.getAttribute("id")).toBe("mermaid-1-id_A_B_1");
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
    const next = a.apply('classDiagram\n  A <|-- B\n', { op: "addOperation", kind: "subDiagram" });
    expect(next).toBe('classDiagram\n  A <|-- B\n%% sub-diagram: ""\n');
  });

  it("appends a named reference line on addOperation kind: subDiagram", () => {
    const next = a.apply('classDiagram\n  A <|-- B\n', { op: "addOperation", kind: "subDiagram", name: "Alpha" });
    expect(next).toBe('classDiagram\n  A <|-- B\n%% sub-diagram: "Alpha"\n');
  });

  it("rewrites the reference line in place with setSubDiagramName", () => {
    const next = a.apply("classDiagram\n  A <|-- B\n%% sub-diagram: \"\"\n", {
      op: "setSubDiagramName",
      name: "",
      newName: "Beta",
    });
    expect(next).toBe("classDiagram\n  A <|-- B\n%% sub-diagram: \"Beta\"\n");
  });
});
