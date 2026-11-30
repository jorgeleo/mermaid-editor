import { describe, it, expect } from "vitest";
import { splitLines, parseLines, renderLine, joinLines, roundTrip } from "./line.js";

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

// Imported at the bottom to keep the fakes above reading as the "adapter side".
import { insertAfter, removeEntries } from "./line.js";

describe("line core: sub-diagram references", () => {
  it("recognizes `%% sub-diagram: \"Name\"` as a subDiagram entry with the trimmed name", () => {
    const entries = parseLines('%% sub-diagram: "My Diagram"', fakeParseLine);
    expect(entries[0].kind).toBe("subDiagram");
    expect(entries[0].name).toBe("My Diagram");
    expect(entries[0].raw).toBe('%% sub-diagram: "My Diagram"');
  });

  it("trims whitespace inside the quotes", () => {
    const entries = parseLines('%% sub-diagram: "  Spaced  "', fakeParseLine);
    expect(entries[0].kind).toBe("subDiagram");
    expect(entries[0].name).toBe("Spaced");
    // the raw line is preserved byte-for-byte
    expect(entries[0].raw).toBe('%% sub-diagram: "  Spaced  "');
  });

  it("preserves the indent of an indented reference line", () => {
    const entries = parseLines('  %% sub-diagram: "Indented"', fakeParseLine);
    expect(entries[0]).toMatchObject({ kind: "subDiagram", name: "Indented", indent: 2 });
  });

  it("tolerates an empty or whitespace-only name", () => {
    const entries = parseLines('%% sub-diagram: ""\n%% sub-diagram: "   "', fakeParseLine);
    expect(entries[0]).toMatchObject({ kind: "subDiagram", name: "" });
    expect(entries[1]).toMatchObject({ kind: "subDiagram", name: "" });
  });

  it("leaves ordinary comments untouched", () => {
    const entries = parseLines('%% note\n%% sub-diagram: notastring\n%% sub-diagram: "a" trailing', fakeParseLine);
    expect(entries.map((e) => e.kind)).toEqual(["comment", "comment", "comment"]);
  });

  it("lists references in source order with their line index", () => {
    expect(listSubDiagramReferences('%% sub-diagram: "Alpha"\nitem A\n%% sub-diagram: "Beta"\n')).toEqual([
      { name: "Alpha", index: 0 },
      { name: "Beta", index: 2 },
    ]);
    expect(listSubDiagramReferences("")).toEqual([]);
    expect(listSubDiagramReferences("item A\n%% note\n")).toEqual([]);
  });

  it("round-trips the reference line byte-for-byte", () => {
    const text = 'flowchart TD\n  A --> B\n\n%% sub-diagram: "Alpha"\n%% sub-diagram: "Beta"\n';
    expect(roundTrip(text, fakeParseLine, fakeRenderLine)).toBe(text);
  });

  it("appends a reference line at the end", () => {
    const entries = parseLines("item A", fakeParseLine);
    const out = appendSubDiagramReference(entries, "Alpha");
    expect(joinLines(out, fakeRenderLine)).toBe('item A\n%% sub-diagram: "Alpha"');
  });

  it("removes every entry with the given name; a missing name is a no-op", () => {
    const entries = parseLines('%% sub-diagram: "Alpha"\nitem A\n%% sub-diagram: "Alpha"\n%% sub-diagram: "Beta"', fakeParseLine);
    const out = removeSubDiagramReference(entries, "Alpha");
    expect(out.map((e) => e.kind)).toEqual(["item", "subDiagram"]);
    expect(out[1].name).toBe("Beta");
    const unchanged = removeSubDiagramReference(entries, "Gamma");
    expect(unchanged).toHaveLength(4);
    expect(joinLines(unchanged, fakeRenderLine)).toBe(joinLines(entries, fakeRenderLine));
  });

  it("renames a reference in place (preserving indent), leaving others alone", () => {
    const entries = parseLines('  %% sub-diagram: "Old"\n%% sub-diagram: "Other"', fakeParseLine);
    const out = setSubDiagramName(entries, "Old", "New");
    expect(out[0]).toMatchObject({ kind: "subDiagram", name: "New", indent: 2 });
    expect(out[0].raw).toBe('  %% sub-diagram: "New"');
    expect(out[1]).toMatchObject({ kind: "subDiagram", name: "Other" });
    // renaming to the same name is a no-op
    const unchanged = setSubDiagramName(entries, "Old", "Old");
    expect(joinLines(unchanged, fakeRenderLine)).toBe(joinLines(entries, fakeRenderLine));
    // a missing name is a no-op
    const noMatch = setSubDiagramName(entries, "Missing", "New");
    expect(joinLines(noMatch, fakeRenderLine)).toBe(joinLines(entries, fakeRenderLine));
  });

  it("rejects a name that cannot be represented in the line", () => {
    expect(() => appendSubDiagramReference([], 'bad"name')).toThrow();
    expect(() => setSubDiagramName([], "a", 'bad"name')).toThrow();
  });

  it("renames exactly one reference line when an index is given", () => {
    const entries = parseLines('%% sub-diagram: ""\n%% sub-diagram: ""', fakeParseLine);
    const out = setSubDiagramName(entries, "", "child", 1);
    expect(out[0].name).toBe("");
    expect(out[1].name).toBe("child");
    expect(out[1].raw).toBe('%% sub-diagram: "child"');
    // a non-matching index is a no-op
    const untouched = setSubDiagramName(entries, "", "child", 99);
    expect(joinLines(untouched, fakeRenderLine)).toBe(joinLines(entries, fakeRenderLine));
  });
});

import { listSubDiagramReferences, appendSubDiagramReference, removeSubDiagramReference, setSubDiagramName } from "./line.js";
