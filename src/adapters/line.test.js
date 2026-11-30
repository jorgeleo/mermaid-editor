import { describe, it, expect } from "vitest";
import {
  splitLines,
  parseLines,
  renderLine,
  joinLines,
  roundTrip,
  insertAfter,
  removeEntries,
  listDiagramLinks,
} from "./line.js";

// A minimal fake of a per-type line parser (what each adapter provides).
const fakeParseLine = (line) => {
  const m = line.match(/^item (\S+)(?:\s\((.+)\))?$/);
  if (m) return { kind: "item", id: m[1], label: m[2] ?? null };
  return null; // unrecognized → pass-through
};
const fakeRenderLine = (entry) =>
  entry.kind === "item"
    ? `item ${entry.id}${entry.label ? ` (${entry.label})` : ""}`
    : entry.raw;

describe("line core: splitLines", () => {
  it("splits text into indexed lines with indent and trim", () => {
    const lines = splitLines("a\n  b\nc\n");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toMatchObject({ index: 1, indent: 2, trimmed: "b" });
    expect(lines[2]).toMatchObject({ index: 2, indent: 0, trimmed: "c" });
  });

  it("marks blank lines", () => {
    const lines = splitLines("a\n\n  \nb");
    expect(lines[1]).toMatchObject({ blank: true });
    expect(lines[2]).toMatchObject({ blank: true });
  });

  it("drops the trailing newline artifact (no phantom line)", () => {
    expect(splitLines("a\n")).toHaveLength(1);
    expect(splitLines("")).toHaveLength(0);
  });
});

describe("line core: parseLines", () => {
  it("runs the adapter parser on each line", () => {
    const entries = parseLines("item A\nitem B (hi)", fakeParseLine);
    expect(entries.map((e) => e.kind)).toEqual(["item", "item"]);
    expect(entries[1]).toMatchObject({ id: "B", label: "hi" });
  });

  it("passes unrecognized lines through as raw", () => {
    const entries = parseLines("item A\nsubgraph X\nend", fakeParseLine);
    expect(entries[1].kind).toBe("raw");
    expect(entries[1].raw).toBe("subgraph X");
  });

  it("keeps blank and %% comment lines as pass-through", () => {
    const entries = parseLines("item A\n\n%% note\nitem B", fakeParseLine);
    expect(entries[1].kind).toBe("blank");
    expect(entries[2].kind).toBe("comment");
  });

  it("preserves original indentation for pass-through lines", () => {
    const entries = parseLines("  %% indented note", fakeParseLine);
    expect(entries[0]).toMatchObject({ kind: "comment", indent: 2 });
    expect(renderLine(entries[0], fakeRenderLine)).toBe("  %% indented note");
  });
});

describe("line core: joinLines / roundTrip", () => {
  it("round-trips unrecognized text byte-for-byte", () => {
    const text = "flowchart TD\n  A --> B %% link\n\nsubgraph G\n  X\nend";
    expect(roundTrip(text, fakeParseLine, fakeRenderLine)).toBe(text);
  });

  it("serializes recognized lines with the adapter renderer", () => {
    const entries = parseLines("item A", fakeParseLine);
    entries[0].label = "renamed";
    expect(joinLines(entries, fakeRenderLine)).toBe("item A (renamed)");
  });

  it("keeps a single trailing newline when the source had one", () => {
    const text = "item A\n";
    expect(roundTrip(text, fakeParseLine, fakeRenderLine)).toBe(text);
  });
});

describe("line core: apply operations", () => {
  it("inserts an entry after a given entry", () => {
    const entries = parseLines("item A\nitem B", fakeParseLine);
    const out = insertAfter(entries, 0, { kind: "item", id: "C", label: null, indent: 0 });
    expect(joinLines(out, fakeRenderLine)).toBe("item A\nitem C\nitem B");
  });

  it("removes entries matching a predicate", () => {
    const entries = parseLines("item A\nitem B\nitem C", fakeParseLine);
    const out = removeEntries(entries, (e) => e.kind === "item" && e.id === "B");
    expect(joinLines(out, fakeRenderLine)).toBe("item A\nitem C");
  });
});

describe("line core: comments", () => {
  it("treats old sub-diagram references as ordinary comments", () => {
    const text = '%% sub-diagram: "Name"';
    const entries = parseLines(text, fakeParseLine);
    expect(entries[0].kind).toBe("comment");
    expect(joinLines(entries, fakeRenderLine)).toBe(text);
  });

  it("lists valid editor-owned diagram links from comments in source order", () => {
    const text = `flowchart TD
%% mermaid-sketcher-link: {"id":"A","name":"Child"}
%% mermaid-sketcher-link: {broken json}
%% mermaid-sketcher-link: {"id":"B","name":"Grandchild"}
`;
    expect(listDiagramLinks(text)).toEqual([
      { id: "A", name: "Child" },
      { id: "B", name: "Grandchild" },
    ]);
  });
});
