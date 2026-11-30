import { describe, it, expect } from "vitest";
import { TYPES, detectType, getType, DEFAULT_TYPE_ID } from "./types.js";

describe("types: catalog", () => {
  it("lists the 32 documented v12.3 diagram types", () => {
    expect(TYPES).toHaveLength(32);
    const ids = new Set(TYPES.map((t) => t.id));
    expect(ids.size).toBe(32);
  });

  it("marks exactly the 6 interactive types as interactive", () => {
    const interactive = TYPES.filter((t) => t.interactive)
      .map((t) => t.id)
      .sort();
    expect(interactive).toEqual([
      "block",
      "class",
      "er",
      "flowchart",
      "sequence",
      "state",
    ]);
  });

  it("gives each Part 1 type an empty-diagram stub with its own header", () => {
    for (const t of TYPES.filter((t) => t.interactive)) {
      expect(t.stub).toMatch(new RegExp(`^${t.keywords[0]}`));
      expect(t.stub.trim().length).toBeGreaterThan(0);
    }
  });

  it("flags zenuml as not builtin in the 12.3 core", () => {
    expect(getType("zenuml").builtin).toBe(false);
  });
});

describe("types: detection from the first line", () => {
  it("detects each interactive type (including aliases)", () => {
    const cases = [
      ["flowchart TD\n  A --> B", "flowchart"],
      ["graph LR\n  A --> B", "flowchart"],
      ["sequenceDiagram\n  A->>B: hi", "sequence"],
      ["classDiagram\n  class A", "class"],
      ["classDiagram-v2\n  class A", "class"],
      ["stateDiagram-v2\n  [*] --> A", "state"],
      ["stateDiagram\n  [*] --> A", "state"],
      ["erDiagram\n  A ||--o{ B", "er"],
      ["block-beta\n  a", "block"],
      ["block\n  a", "block"],
    ];
    for (const [text, id] of cases) {
      expect(detectType(text).id, text).toBe(id);
      expect(detectType(text).interactive, text).toBe(true);
    }
  });

  it("detects deferred types as non-interactive", () => {
    const cases = [
      ["swimlane-beta\n  Lane1: a", "swimlane"],
      ["gitGraph TB:\n  commit", "gitgraph"],
      ["journey\n  title X", "journey"],
      ["gantt\n  title X", "gantt"],
      ["pie\n  title X", "pie"],
      ["quadrantChart\n  title X", "quadrant"],
      ["requirementDiagram\n  Req1 text", "requirement"],
      ["usecase-beta\n  title X", "usecase"],
      ["C4Context\n  Person a", "c4"],
      ["C4Container\n  Container a", "c4"],
      ["mindmap\n  root", "mindmap"],
      ["timeline\n  title X", "timeline"],
      ["sankey-beta\n  a b 1", "sankey"],
      ["sankey\n  a b 1", "sankey"],
      ["xychart-beta\n  title X", "xychart"],
      ["xychart\n  title X", "xychart"],
      ["packet\n  0-7: a", "packet"],
      ["kanban\n  col1", "kanban"],
      ["architecture\n  group g1", "architecture"],
      ["radar-beta\n  title X", "radar"],
      ["eventmodeling\n  entity a", "eventmodeling"],
      ["treemap-beta\n  a", "treemap"],
      ["treemap\n  a", "treemap"],
      ["venn-beta\n  A and B", "venn"],
      ["ishikawa\n  effect", "ishikawa"],
      ["wardley-beta\n  title X", "wardley"],
      ["cynefin-beta\n  title X", "cynefin"],
      ["treeView-beta\n  a", "treeview"],
      ["agentflow-beta\n  flow f", "agentflow"],
    ];
    for (const [text, id] of cases) {
      expect(detectType(text).id, text).toBe(id);
      expect(detectType(text).interactive, text).toBe(false);
    }
  });

  it("treats zenuml text as unknown (the 12.3 core no longer parses it)", () => {
    const result = detectType("zenuml\nclass A");
    expect(result.id).toBe("unknown");
    expect(result.interactive).toBe(false);
  });

  it("returns unknown for unrecognized text", () => {
    expect(detectType("totally not mermaid").id).toBe("unknown");
    expect(detectType("Flowchart TD\n  A --> B").id).toBe("unknown"); // keyword matching is case-sensitive, like mermaid
  });

  it("defaults empty or comment-only text to the default type", () => {
    expect(detectType("").id).toBe(DEFAULT_TYPE_ID);
    expect(detectType("\n   \n").id).toBe(DEFAULT_TYPE_ID);
    expect(detectType("%% just a comment").id).toBe(DEFAULT_TYPE_ID);
  });

  it("skips frontmatter and %% directives before the header line", () => {
    expect(detectType("---\ntitle: X\n---\ngantt\n  title Y").id).toBe("gantt");
    expect(
      detectType('%%{init: {"theme": "dark"}}%%\nsequenceDiagram\n  A->>B: x')
        .id,
    ).toBe("sequence");
  });
});
