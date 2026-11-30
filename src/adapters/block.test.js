import { describe, it, expect, beforeEach } from "vitest";
import { blockAdapter } from "./block.js";
import { roundTrip } from "./line.js";
import { registerAdapter, capabilities, clearRegistry } from "./registry.js";

const a = blockAdapter;

// ── parse ────────────────────────────────────────────────────────────────

describe("block: parse", () => {
  const SAMPLE = `block-beta
  columns 3
  user(("User")):3
  space:3
  ui["Web UI"]
  api["API"]
  db[("Database")]

  user --> ui
  ui --> api
  api --> db
`;

  it("reads the header (block-beta and block) and canonicalizes to block-beta", () => {
    expect(a.parse("block-beta\n  A").header).toBe("block-beta");
    expect(a.parse("block\n  A").header).toBe("block-beta");
  });

  it("parses the columns line (numeric and auto)", () => {
    expect(a.parse("block-beta\n  columns 3\n  A").columns).toBe("3");
    expect(a.parse("block-beta\n  columns auto\n  A").columns).toBe("auto");
  });

  it("parses blocks with shapes and labels", () => {
    const { blocks } = a.parse(SAMPLE);
    const byId = Object.fromEntries(blocks.map((b) => [b.id, b]));
    expect(byId.user).toMatchObject({ shape: "circle", label: "User", span: 3 });
    expect(byId.ui).toMatchObject({ shape: "rect", label: "Web UI", span: null });
    expect(byId.api).toMatchObject({ shape: "rect", label: "API" });
    expect(byId.db).toMatchObject({ shape: "cylinder", label: "Database" });
  });

  it("parses blocks with an explicit span only", () => {
    const { blocks } = a.parse("block-beta\n  a:2\n  b\n");
    expect(blocks[0]).toMatchObject({ id: "a", span: 2 });
    expect(blocks[0].shape).toBeNull();
    expect(blocks[1].id).toBe("b");
  });

  it("parses plain edges between declared blocks", () => {
    const { edges } = a.parse(SAMPLE);
    expect(edges.map((e) => [e.from, e.to])).toEqual([
      ["user", "ui"],
      ["ui", "api"],
      ["api", "db"],
    ]);
  });

  it("parses sections with their blocks in source order (blocks before sections)", () => {
    const text = `block-beta
  columns 2
  a["A"]

  block:services:2
    columns 2
    api["API"]
    workers["Workers"]
  end

  b["B"]
  a --> api
`;
    const parsed = a.parse(text);
    const sections = parsed.sections.map((s) => s.id);
    expect(sections).toEqual(["services"]);
    const elements = parsed.elements.map((e) => e.id);
    expect(elements).toContain("services");
    expect(elements).toContain("api");
    expect(elements).toContain("workers");
    expect(elements).toContain("b");
  });

  it("parses and edits multiple block statements on one line", () => {
    const text = `block-beta
  columns 3
  write["Write"] build["Build"]
`;
    expect(roundTrip(text, a.parseLine, a.renderLine)).toBe(text);
    expect(a.parse(text).blocks.map((block) => block.id)).toEqual(["write", "build"]);

    const edited = a.apply(text, {
      op: "setProperty",
      kind: "block",
      id: "build",
      key: "label",
      value: "Build tools",
    });
    expect(edited).toBe(`block-beta
  columns 3
  write["Write"]
  build["Build tools"]
`);
  });

  it("round-trips unrecognized lines byte-for-byte (style, block arrows, comments)", () => {
    const text = `block-beta
  columns 2
  a["A"]
  blockArrowId6<["  "]>(down)

  style a fill:#eef,stroke:#333
  %% sub-diagram: "Alpha"
`;
    expect(roundTrip(text, a.parseLine, a.renderLine)).toBe(text);
  });

  it("keeps space lines as pass-through raw entries", () => {
    const text = `block-beta
  columns 3
  a["A"]
  space:2
`;
    expect(roundTrip(text, a.parseLine, a.renderLine)).toBe(text);
  });

  it("parses labeled/shaped blocks with spans inside sections", () => {
    const text = `block-beta
  block:group:2
    columns 2
    a["App"]
    b[("Postgres")]:2
  end
`;
    const { sections, blocks } = a.parse(text);
    expect(sections[0]).toMatchObject({ id: "group", span: 2 });
    expect(blocks.map((b) => b.id)).toEqual(["a", "b"]);
    expect(blocks[0]).toMatchObject({ shape: "rect", label: "App", span: null, inSection: "group" });
    expect(blocks[1]).toMatchObject({ shape: "cylinder", label: "Postgres", span: 2, inSection: "group" });
  });

  it("tracks nested sections and compact sibling blocks", () => {
    const text = `block-beta
  columns 1
  block:app
    columns 1
    block:screen
      columns 2
      Header["Header / actions"]:2
      Sidebar["Navigation"] Main["Main content"]
    end
    Footer["Footer"]
  end
  Outside["Outside"]
`;
    const parsed = a.parse(text);
    const elements = Object.fromEntries(parsed.elements.map((element) => [element.id, element]));

    expect(elements.app).toMatchObject({ kind: "section", inSection: null });
    expect(elements.screen).toMatchObject({ kind: "section", inSection: "app" });
    expect(elements.Header).toMatchObject({ kind: "block", inSection: "screen", span: 2 });
    expect(elements.Sidebar).toMatchObject({ kind: "block", inSection: "screen", label: "Navigation" });
    expect(elements.Main).toMatchObject({ kind: "block", inSection: "screen", label: "Main content" });
    expect(elements.Footer).toMatchObject({ kind: "block", inSection: "app" });
    expect(elements.Outside).toMatchObject({ kind: "block", inSection: null });
  });
});

// ── ops ──────────────────────────────────────────────────────────────────

describe("block: ops", () => {
  it("adds a block with a generated id", () => {
    const next = a.apply("block-beta\n  columns 2\n  a[\"A\"]\n", {
      op: "addOperation",
      kind: "block",
    });
    expect(next).toBe('block-beta\n  columns 2\n  a["A"]\n  B1\n');
  });

  it("adds a section with a nested block (generated ids, uniquified)", () => {
    const next = a.apply("block-beta\n  columns 2\n  a[\"A\"]\n", {
      op: "addOperation",
      kind: "section",
    });
    expect(next).toContain("block:SEC1");
    expect(next).toContain("end");
    expect(next).toContain("B1");
  });

  it("edits a block's label, keeping its shape", () => {
    const next = a.apply("block-beta\n  a[\"Old\"]\n", {
      op: "setProperty",
      kind: "block",
      id: "a",
      key: "label",
      value: "New",
    });
    expect(next).toBe('block-beta\n  a["New"]\n');
  });

  it("renames a block (rewrites the line id, keeping shape and span)", () => {
    const next = a.apply("block-beta\n  a[\"A\"]:2\n", {
      op: "setProperty",
      kind: "block",
      id: "a",
      key: "id",
      value: "renamed",
    });
    expect(next).toBe('block-beta\n  renamed["A"]:2\n');
  });

  it("rewrites the incident plain edges when a block is renamed", () => {
    const next = a.apply(
      "block-beta\n  a[\"A\"]\n  b[\"B\"]\n  a --> b\n  c --> a\n",
      { op: "setProperty", kind: "block", id: "a", key: "id", value: "x" },
    );
    expect(next).toBe('block-beta\n  x["A"]\n  b["B"]\n  x --> b\n  c --> x\n');
  });

  it("removes a block line and its incident plain edges", () => {
    const next = a.apply("block-beta\n  a[\"A\"]\n  b[\"B\"]\n  a --> b\n", {
      op: "remove",
      kind: "block",
      id: "a",
    });
    expect(next).toBe("block-beta\n  b[\"B\"]\n");
  });

  it("removes a section region (opener through closer)", () => {
    const next = a.apply(
      "block-beta\n  a[\"A\"]\n\n  block:services:2\n    columns 2\n    api[\"API\"]\n  end\n\n  b[\"B\"]\n",
      { op: "remove", kind: "section", id: "services" },
    );
    expect(next).toBe('block-beta\n  a["A"]\n\n\n  b["B"]\n');
  });

  it("removes only the selected outer section including nested sections", () => {
    const text = `block-beta
  block:app
    block:screen
      Header["Header"]
      Sidebar["Navigation"] Main["Main content"]
    end
    Footer["Footer"]
  end
  Outside["Outside"]
`;

    const next = a.apply(text, { op: "remove", kind: "section", id: "app" });

    expect(next).toBe('block-beta\n  Outside["Outside"]\n');
  });

  it("removes a section's plain edges naming it", () => {
    const next = a.apply(
      "block-beta\n  block:services:2\n    columns 2\n    api[\"API\"]\n  end\n  services --> api\n",
      { op: "remove", kind: "section", id: "services" },
    );
    expect(next).toBe("block-beta\n");
  });

  it("renames a section (rewrites the opener line, keeping span)", () => {
    const next = a.apply("block-beta\n  block:services:2\n    columns 2\n    api[\"API\"]\n  end\n", {
      op: "setProperty",
      kind: "section",
      id: "services",
      key: "id",
      value: "renamed",
    });
    expect(next).toBe('block-beta\n  block:renamed:2\n    columns 2\n    api["API"]\n  end\n');
  });

  it("rewrites the incident plain edges when a section is renamed", () => {
    const next = a.apply(
      "block-beta\n  block:services:2\n    columns 2\n    api[\"API\"]\n  end\n  services --> api\n",
      { op: "setProperty", kind: "section", id: "services", key: "id", value: "renamed" },
    );
    expect(next).toBe(
      'block-beta\n  block:renamed:2\n    columns 2\n    api["API"]\n  end\n  renamed --> api\n',
    );
  });

  it("offers every supported block shape and a section", () => {
    const items = a.palette();
    expect(items.filter((i) => i.kind === "block").map((i) => i.args.shape)).toEqual([
      "rect",
      "rounded",
      "stadium",
      "circle",
      "doublecircle",
      "diamond",
      "hexagon",
      "parallelogram",
      "trapezoid",
      "subroutine",
      "cylinder",
      "flag",
    ]);
    expect(items.at(-1).kind).toBe("section");
  });

  it("gives blocks and sections their text and Link fields", () => {
    expect(a.properties({ id: "a", kind: "block" }).map((f) => f.key)).toEqual([
      "id",
      "label",
      "Link",
    ]);
    expect(a.properties({ id: "s", kind: "section" }).map((f) => f.key)).toEqual(["id", "Link"]);
    expect(a.properties(null)).toEqual([]);
  });

  it("locates a block and a section by id via the DOM id attribute", () => {
    const svg = new DOMParser()
      .parseFromString(
        `<svg id="mermaid-7" xmlns="http://www.w3.org/2000/svg">
          <g id="mermaid-7-a"></g>
          <g id="mermaid-7-services"></g>
          <g id="mermaid-7-api"></g>
        </svg>`,
        "image/svg+xml",
      )
      .documentElement;
    expect(a.locate(svg, "a")?.getAttribute("id")).toBe("mermaid-7-a");
    expect(a.locate(svg, "services")?.getAttribute("id")).toBe("mermaid-7-services");
    expect(a.locate(svg, "nope")).toBeNull();
  });
});

// ── registry / type catalog (task 2.5) ─────────────────────────────────────

describe("block: registry", () => {
  beforeEach(() => clearRegistry());

  it("is interactive in the registry once registered", () => {
    registerAdapter(a);
    const caps = capabilities("block");
    expect(caps.interactive).toBe(true);
    expect(caps.adapter).toBe(a);
    expect(caps.palette).toHaveLength(13);
  });

  it("leaves deferred catalog types read-only", () => {
    registerAdapter(a);
    for (const type of ["gantt", "pie", "radar"]) {
      const caps = capabilities(type);
      expect(caps.interactive, type).toBe(false);
      expect(caps.readOnly, type).toBe(true);
      expect(caps.palette, type).toEqual([]);
    }
  });

});
