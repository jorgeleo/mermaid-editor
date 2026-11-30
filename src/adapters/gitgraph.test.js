import { describe, it, expect, beforeEach } from "vitest";
import { gitgraphAdapter } from "./gitgraph.js";
import { roundTrip } from "./line.js";
import { registerAdapter, clearRegistry, capabilities } from "./registry.js";

const a = gitgraphAdapter;

// ── parse ────────────────────────────────────────────────────────────────

describe("gitgraph: parse", () => {
  it("reads the header and a bare commit", () => {
    const parsed = a.parse("gitGraph\n  commit\n");
    expect(parsed.header).toBe("gitGraph");
    expect(parsed.commits).toHaveLength(1);
    expect(parsed.commits[0].kind).toBe("commit");
  });

  it("parses a commit's id, message, type, and repeated tags", () => {
    const { commits } = a.parse(
      `gitGraph
  commit id: "A" msg: "hello" type: REVERSE tag: "v1" tag: "v2"
`
    );
    expect(commits[0]).toMatchObject({
      id: "A",
      message: "hello",
      type: "REVERSE",
      tags: ["v1", "v2"],
    });
  });

  it("parses a bare quoted commit message (no msg: keyword)", () => {
    const { commits } = a.parse('gitGraph\n  commit "A"\n');
    expect(commits[0].message).toBe("A");
    expect(commits[0].id).toBeNull();
  });

  it("parses branches, checkouts, merges, and cherry-picks", () => {
    const parsed = a.parse(
      `gitGraph
  commit
  branch develop order: 2
  checkout develop
  commit
  checkout main
  merge develop id: "M1" type: REVERSE
  cherry-pick id: "A" parent: "B" tag: "cp"
`
    );
    expect(parsed.branches[0]).toMatchObject({ id: "develop", order: 2 });
  });

  it("treats switch as an alias for checkout", () => {
    const parsed = a.parse("gitGraph\n  branch dev\n  switch dev\n");
    expect(parsed.branches[0].id).toBe("dev");
  });

  it("accepts quoted branch names with spaces and reference-style names", () => {
    const parsed = a.parse('gitGraph\n  branch "my branch"\n  branch feature/login\n');
    expect(parsed.branches.map((b) => b.id)).toEqual(["my branch", "feature/login"]);
  });

  it("generates stable ids for commits without an explicit id", () => {
    const { commits } = a.parse("gitGraph\n  commit\n  commit id: \"B\"\n  commit\n");
    expect(commits.map((c) => c.id)).toEqual(["C1", "B", "C3"]);
  });

  it("uniquifies generated ids against explicit ids and branch names", () => {
    const { commits } = a.parse('gitGraph\n  commit id: "C1"\n  commit\n  branch C2\n');
    expect(commits.map((c) => c.id)).toEqual(["C1", "C3"]);
  });

  it("exposes commits and branches as canvas elements in document order", () => {
    const { elements } = a.parse(
      `gitGraph
  commit id: "A"
  branch dev
  commit id: "B"
`
    );
    expect(elements.map((e) => e.id)).toEqual(["A", "B", "dev"]);
    expect(elements.find((e) => e.id === "dev").kind).toBe("branch");
  });
});

// ── pass-through / canonical form ────────────────────────────────────────

describe("gitgraph: pass-through", () => {
  it("round-trips lines the 12.3 parser rejects byte-for-byte (comma forms, direction line, bare id, reset, single %, title with colon, lone LR)", () => {
    const text = `gitGraph
  title: My Title
  accTitle: t
  %% a comment
  % single percent
  LR
  direction LR
  commit id: A, tag: v1
  commit A
  reset A
`;
    expect(roundTrip(text, a.parseLine, a.renderLine)).toBe(text);
  });

  it("normalizes recognized lines to the canonical form (property order, msg: keyword, checkout spelling, keyword quoting)", () => {
    const text = `gitGraph
  commit tag: "v1" id: "A"
  commit "x"
  switch dev
  branch "commit"
`;
    expect(roundTrip(text, a.parseLine, a.renderLine)).toBe(
      `gitGraph
  commit id: "A" tag: "v1"
  commit msg: "x"
  checkout dev
  branch "commit"
`
    );
  });

  it("keeps the header canonical (drops a redundant colon)", () => {
    expect(roundTrip("gitGraph:\n  commit\n", a.parseLine, a.renderLine)).toBe(
      "gitGraph\n  commit\n"
    );
  });

  it("round-trips the header direction form (the only place 12.3.0 accepts a direction)", () => {
    const text = "gitGraph TB:\n  commit\n";
    expect(roundTrip(text, a.parseLine, a.renderLine)).toBe(text);
    expect(a.parse(text).direction).toBe("TB");
  });
});

// ── operations ───────────────────────────────────────────────────────────

describe("gitgraph: addOperation", () => {
  it("adds a commit with a generated id and its properties", () => {
    const out = a.apply("gitGraph\n", {
      op: "addOperation",
      kind: "commit",
      message: "hello",
      type: "REVERSE",
      tags: ["v1", "v2"],
    });
    expect(out).toBe('gitGraph\n  commit id: "C1" msg: "hello" type: REVERSE tag: "v1" tag: "v2"\n');
  });

  it("respects an explicit commit id and uniquifies it", () => {
    const text = 'gitGraph\n  commit id: "C1"\n';
    expect(a.apply(text, { op: "addOperation", kind: "commit", id: "C1" })).toBe(
      'gitGraph\n  commit id: "C1"\n  commit id: "C12"\n'
    );
  });

  it("adds a branch, with a generated name when none is given", () => {
    const out = a.apply("gitGraph\n  branch dev\n", { op: "addOperation", kind: "branch" });
    expect(out).toBe("gitGraph\n  branch dev\n  branch branch1\n");
  });

  it("adds checkouts, merges, and cherry-picks", () => {
    const base = "gitGraph\n  commit id: \"A\"\n  branch dev\n";
    expect(
      a.apply(base, { op: "addOperation", kind: "checkout", branch: "dev" })
    ).toBe(base + "  checkout dev\n");
    expect(
      a.apply(base, { op: "addOperation", kind: "merge", branch: "dev", id: "M1", type: "REVERSE" })
    ).toBe(base + '  merge dev id: "M1" type: REVERSE\n');
    expect(
      a.apply(base, { op: "addOperation", kind: "cherryPick", id: "A", parent: "B", tags: ["cp"] })
    ).toBe(base + '  cherry-pick id: "A" parent: "B" tag: "cp"\n');
  });

  it("no-ops a checkout without a branch", () => {
    const text = "gitGraph\n  commit\n";
    expect(a.apply(text, { op: "addOperation", kind: "checkout" })).toBe(text);
  });

  it("exposes no connect operation (palette subset; apply rejects connect)", () => {
    expect(a.palette().some((item) => item.op === "connect")).toBe(false);
    expect(() => a.apply("gitGraph\n", { op: "connect", from: "A", to: "B" })).toThrow();
  });
});

describe("gitgraph: remove", () => {
  it("remove on a commit drops its line and cherry-picks that reference it", () => {
    const text = `gitGraph
  commit id: "A"
  branch dev
  checkout dev
  commit id: "B"
  checkout main
  cherry-pick id: "B" parent: "A" tag: "cp"
`;
    expect(a.apply(text, { op: "remove", id: "B" })).toBe(
      `gitGraph
  commit id: "A"
  branch dev
  checkout dev
  checkout main
`
    );
    expect(a.apply(text, { op: "remove", id: "A" })).toBe(
      `gitGraph
  branch dev
  checkout dev
  commit id: "B"
  checkout main
`
    );
  });

  it("remove on a branch drops the branch line and the checkouts and merges that name it", () => {
    const text = `gitGraph
  commit id: "A"
  branch dev
  checkout dev
  commit id: "B"
  checkout main
  merge dev id: "M1"
`;
    expect(a.apply(text, { op: "remove", id: "dev" })).toBe(
      `gitGraph
  commit id: "A"
  commit id: "B"
`
    );
  });

  it("remove on an unknown id leaves the text unchanged", () => {
    const text = "gitGraph\n  commit id: \"A\"\n";
    expect(a.apply(text, { op: "remove", id: "nope" })).toBe(text);
  });
});

describe("gitgraph: setProperty", () => {
  it("sets and clears a commit's message, type, and tags", () => {
    let text = 'gitGraph\n  commit id: "A"\n';
    text = a.apply(text, { op: "setProperty", id: "A", key: "message", value: "hi" });
    expect(text).toBe('gitGraph\n  commit id: "A" msg: "hi"\n');
    text = a.apply(text, { op: "setProperty", id: "A", key: "type", value: "REVERSE" });
    expect(text).toBe('gitGraph\n  commit id: "A" msg: "hi" type: REVERSE\n');
    text = a.apply(text, { op: "setProperty", id: "A", key: "tags", value: "v1, v2" });
    expect(text).toBe('gitGraph\n  commit id: "A" msg: "hi" type: REVERSE tag: "v1" tag: "v2"\n');
    text = a.apply(text, { op: "setProperty", id: "A", key: "message", value: "" });
    text = a.apply(text, { op: "setProperty", id: "A", key: "tags", value: "" });
    expect(text).toBe('gitGraph\n  commit id: "A" type: REVERSE\n');
  });

  it("renames a commit and rewrites cherry-pick references", () => {
    const text = `gitGraph
  commit id: "A"
  cherry-pick id: "A" parent: "B"
`;
    expect(a.apply(text, { op: "setProperty", id: "A", key: "id", value: "Z" })).toBe(
      `gitGraph
  commit id: "Z"
  cherry-pick id: "Z" parent: "B"
`
    );
  });

  it("renames a branch and rewrites the checkouts and merges that name it", () => {
    const text = `gitGraph
  branch dev
  checkout dev
  merge dev
`;
    expect(a.apply(text, { op: "setProperty", id: "dev", key: "name", value: "feature" })).toBe(
      `gitGraph
  branch feature
  checkout feature
  merge feature
`
    );
  });

  it("sets and clears a branch order", () => {
    let text = "gitGraph\n  branch dev\n";
    text = a.apply(text, { op: "setProperty", id: "dev", key: "order", value: "2" });
    expect(text).toBe("gitGraph\n  branch dev order: 2\n");
    expect(a.apply(text, { op: "setProperty", id: "dev", key: "order", value: "" })).toBe(
      "gitGraph\n  branch dev\n"
    );
  });

  it("leaves the text unchanged for an unknown id and throws on an unknown op", () => {
    const text = 'gitGraph\n  commit id: "A"\n';
    expect(a.apply(text, { op: "setProperty", id: "nope", key: "message", value: "x" })).toBe(text);
    expect(() => a.apply(text, { op: "frobnicate" })).toThrow();
  });
});

// ── palette / properties / locate ────────────────────────────────────────

describe("gitgraph: palette and properties", () => {
  it("offers one palette item per operation kind (no connect)", () => {
    expect(a.palette()).toEqual([
      { op: "addOperation", kind: "commit", label: "Commit" },
      { op: "addOperation", kind: "branch", label: "Branch" },
      { op: "addOperation", kind: "checkout", label: "Checkout" },
      { op: "addOperation", kind: "merge", label: "Merge" },
      { op: "addOperation", kind: "cherryPick", label: "Cherry-pick" },
      { op: "addOperation", kind: "subDiagram", label: "Sub-diagram" },
    ]);
  });

  it("gives commits an id, message, type select, and tags", () => {
    const props = a.properties({ id: "A", kind: "commit" });
    expect(props.map((f) => f.key)).toEqual(["id", "message", "type", "tags"]);
    const type = props.find((f) => f.key === "type");
    expect(type.kind).toBe("select");
    expect(type.options).toEqual(["NORMAL", "REVERSE", "HIGHLIGHT"]);
  });

  it("gives branches a name and an order", () => {
    expect(a.properties({ id: "dev", kind: "branch" })).toEqual([
      { key: "name", label: "Name", kind: "text" },
      { key: "order", label: "Order", kind: "text" },
    ]);
  });

  it("returns no fields for no selection", () => {
    expect(a.properties(null)).toEqual([]);
  });
});

describe("gitgraph: locate", () => {
  // Mirrors the verified 12.3.0 renderer: commit bullets are
  // `<circle class="commit {id} commit{n}">` inside `g.commit-bullets`
  // (no id attribute is stamped); branch labels are
  // `<g class="branchLabel"><g class="label …"><text>{name}</text></g></g>`.
  function makeSvg() {
    return new DOMParser()
      .parseFromString(
        `<svg id="mermaid-1" xmlns="http://www.w3.org/2000/svg">
          <g class="commit-bullets">
            <circle cx="10" cy="10" r="10" class="commit C1 commit0"></circle>
            <circle cx="60" cy="10" r="10" class="commit C11 commit0"></circle>
            <circle cx="110" cy="10" r="10" class="commit C2 commit1"></circle>
          </g>
          <g class="commit-labels"></g>
          <g>
            <line class="branch branch0"></line>
            <g class="branchLabel"><g class="label branch-label0"><text>main</text></g></g>
            <line class="branch branch1"></line>
            <g class="branchLabel"><g class="label branch-label1"><text>dev</text></g></g>
          </g>
        </svg>`,
        "image/svg+xml"
      )
      .documentElement;
  }

  it("locates a commit by its id (an exact class token)", () => {
    const svg = makeSvg();
    const node = a.locate(svg, "C2");
    expect(node?.getAttribute("class")).toContain("C2");
  });

  it("does not match partial class tokens", () => {
    const svg = makeSvg();
    expect(a.locate(svg, "C1")?.getAttribute("class")).toContain("commit0");
    expect(a.locate(svg, "C12")).toBeNull(); // no commit C12; C11 must not match
  });

  it("locates a branch by its label text", () => {
    const svg = makeSvg();
    expect(a.locate(svg, "dev")?.getAttribute("class")).toContain("branchLabel");
  });

  it("returns null for unknown ids", () => {
    const svg = makeSvg();
    expect(a.locate(svg, "nope")).toBeNull();
    expect(a.locate(svg, "C999")).toBeNull();
  });
});

// ── registry integration (task 18.4) ─────────────────────────────────────

describe("gitgraph: registry", () => {
  beforeEach(() => clearRegistry());

  it("remains registered for read-only GitGraph diagrams", () => {
    registerAdapter(a);
    const caps = capabilities("gitgraph");
    expect(caps.interactive).toBe(false);
    expect(caps.readOnly).toBe(true);
    expect(caps.adapter).toBe(a);
    expect(caps.palette).toEqual([]);
  });

  it("leaves deferred catalog types read-only", () => {
    registerAdapter(a);
    for (const type of ["pie", "gantt", "mindmap", "sankey"]) {
      const caps = capabilities(type);
      expect(caps.interactive, type).toBe(false);
      expect(caps.readOnly, type).toBe(true);
      expect(caps.palette, type).toEqual([]);
    }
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
    const next = a.apply('gitGraph\n  commit\n', { op: "addOperation", kind: "subDiagram" });
    expect(next).toBe('gitGraph\n  commit\n%% sub-diagram: ""\n');
  });

  it("appends a named reference line on addOperation kind: subDiagram", () => {
    const next = a.apply('gitGraph\n  commit\n', { op: "addOperation", kind: "subDiagram", name: "Alpha" });
    expect(next).toBe('gitGraph\n  commit\n%% sub-diagram: "Alpha"\n');
  });

  it("rewrites the reference line in place with setSubDiagramName", () => {
    const next = a.apply("gitGraph\n  commit\n%% sub-diagram: \"\"\n", {
      op: "setSubDiagramName",
      name: "",
      newName: "Beta",
    });
    expect(next).toBe("gitGraph\n  commit\n%% sub-diagram: \"Beta\"\n");
  });
});
