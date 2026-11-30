import { describe, it, expect } from "vitest";
import { buildExportMarkdown } from "./markdown.js";

// ── helpers ──────────────────────────────────────────────────────────────

function lookupOf(named) {
  return (name) => {
    const entry = named[String(name).trim()];
    return entry ? { text: entry.text } : null;
  };
}

// ── parent block ─────────────────────────────────────────────────────────

describe("buildExportMarkdown: parent block", () => {
  it("includes the parent's mermaid block with its reference lines intact", () => {
    const text = 'flowchart TD\n  A --> B\n%% sub-diagram: "child"\n';
    const { markdown, warnings } = buildExportMarkdown({
      name: "parent",
      text,
      lookup: lookupOf({ child: { text: "flowchart TD\nbox C\n" } }),
    });
    expect(markdown).toContain("# parent");
    expect(markdown).toContain("```mermaid");
    expect(markdown).toContain("flowchart TD\n  A --> B\n%% sub-diagram: \"child\"");
    expect(markdown).not.toContain("```mermaid\n# parent"); // no duplicate
    expect(warnings).toEqual([]);
  });
});

// ── sections + links ─────────────────────────────────────────────────────

describe("buildExportMarkdown: sections and links", () => {
  it("emits a `## Sub-diagram: <name>` section per direct reference, with a link under the parent", () => {
    const text = 'flowchart TD\n%% sub-diagram: "child"\n';
    const { markdown } = buildExportMarkdown({
      name: "parent",
      text,
      lookup: lookupOf({ child: { text: 'flowchart TD\nbox C\n' } }),
    });
    expect(markdown).toContain("Sub-diagrams:");
    expect(markdown).toContain("- [child](#sub-diagram-child)");
    expect(markdown).toContain("## Sub-diagram: child");
    expect(markdown).toContain('```mermaid\nflowchart TD\nbox C\n```');
  });

  it("recursion: a sub-diagram's own references get their own sections", () => {
    const text = 'flowchart TD\n%% sub-diagram: "child"\n';
    const { markdown } = buildExportMarkdown({
      name: "parent",
      text,
      lookup: lookupOf({
        child: { text: 'flowchart TD\n%% sub-diagram: "grandchild"\n' },
        grandchild: { text: "flowchart TD\nbox G\n" },
      }),
    });
    expect(markdown).toContain("## Sub-diagram: child");
    expect(markdown).toContain("- [grandchild](#sub-diagram-grandchild)");
    expect(markdown).toContain("## Sub-diagram: grandchild");
    expect(markdown).toContain("box G");
  });

  it("uses the GitHub-style anchor slug for links and headings", () => {
    const text = 'flowchart TD\n%% sub-diagram: "Grand Child!"\n';
    const { markdown } = buildExportMarkdown({
      name: "parent",
      text,
      lookup: lookupOf({ "Grand Child!": { text: "flowchart TD\nbox G\n" } }),
    });
    expect(markdown).toContain("- [Grand Child!](#sub-diagram-grand-child)");
    expect(markdown).toContain("## Sub-diagram: Grand Child!");
  });

  it("deduplicates repeated references (diamond) without emitting the section twice", () => {
    const text = 'flowchart TD\n%% sub-diagram: "b"\n%% sub-diagram: "c"\n';
    const { markdown } = buildExportMarkdown({
      name: "parent",
      text,
      lookup: lookupOf({
        b: { text: 'flowchart TD\n%% sub-diagram: "c"\n' },
        c: { text: "flowchart TD\nbox C\n" },
      }),
    });
    const sections = markdown.match(/## Sub-diagram: c\b/g);
    expect(sections).toHaveLength(1);
    // both links point at the same anchor
    expect(markdown.match(/\[c\]\(#sub-diagram-c\)/g)).toHaveLength(2);
  });
});

// ── missing + cycle ──────────────────────────────────────────────────────

describe("buildExportMarkdown: missing sub-diagram", () => {
  it("marks a missing reference as missing and keeps exporting the rest", () => {
    const text = 'flowchart TD\n%% sub-diagram: "missing"\n%% sub-diagram: "child"\n';
    const { markdown, warnings } = buildExportMarkdown({
      name: "parent",
      text,
      lookup: lookupOf({ child: { text: "flowchart TD\nbox C\n" } }),
    });
    expect(markdown).toContain("- [missing](#sub-diagram-missing)");
    expect(markdown).toContain("missing");
    expect(markdown).toContain("- [child](#sub-diagram-child)");
    expect(markdown).toContain("## Sub-diagram: child");
    expect(markdown).not.toContain("## Sub-diagram: missing");
    expect(warnings.some((w) => /missing/.test(w) && /missing/.test(w))).toBe(true);
    expect(warnings.find((w) => /missing/.test(w))).toContain("missing");
  });
});

describe("buildExportMarkdown: cycle", () => {
  it("does not recurse infinitely and warns on a transitive cycle", () => {
    const text = 'flowchart TD\n%% sub-diagram: "child"\n';
    const { markdown, warnings } = buildExportMarkdown({
      name: "parent",
      text,
      lookup: lookupOf({
        child: { text: 'flowchart TD\n%% sub-diagram: "parent"\n' },
        parent: { text: text, }, // parent is not emitted again — see below
      }),
    });
    // the cycle is reported, not recursed into
    expect(warnings.some((w) => /cycle/.test(w))).toBe(true);
    // the cycle path is visible in the warning
    expect(warnings.find((w) => /cycle/.test(w))).toContain("parent");
    expect(warnings.find((w) => /cycle/.test(w))).toContain("child");
    // no infinite recursion: the document is finite and well-formed
    expect(markdown).toContain("## Sub-diagram: child");
    expect(markdown).not.toContain("## Sub-diagram: parent");
  });

  it("a self-embedding diagram is reported as a cycle", () => {
    const text = 'flowchart TD\n%% sub-diagram: "parent"\n';
    const { markdown, warnings } = buildExportMarkdown({
      name: "parent",
      text,
      lookup: lookupOf({ parent: { text } }),
    });
    expect(warnings.some((w) => /cycle/.test(w))).toBe(true);
    // exactly one section (the parent's own block) — no recursion into it
    expect(markdown.match(/## Sub-diagram: parent/g)).toBeNull();
    expect(markdown).toContain("# parent");
  });

  it("an unnamed reference is skipped with a warning", () => {
    const text = 'flowchart TD\n%% sub-diagram: ""\n';
    const { warnings } = buildExportMarkdown({
      name: "parent",
      text,
      lookup: lookupOf({}),
    });
    expect(warnings.some((w) => /unnamed/.test(w))).toBe(true);
  });
});

// ── import: parseImportMarkdown (task 7.1) ────────────────────────────────

import { describe as describeParse } from "vitest";
import { parseImportMarkdown } from "./markdown.js";

describeParse("parseImportMarkdown", () => {
  it("returns one diagram per heading + fence (name from the heading, trimmed; heading levels 1–6)", () => {
    const markdown = "# Parent One\n\n```mermaid\nflowchart TD\nA --> B\n```\n\n## Second Diagram\n\n```mermaid\nsequenceDiagram\nA->>B: hi\n```\n";
    const { diagrams, warnings } = parseImportMarkdown(markdown);
    expect(warnings).toEqual([]);
    expect(diagrams).toHaveLength(2);
    expect(diagrams[0]).toEqual({ name: "Parent One", text: "flowchart TD\nA --> B" });
    expect(diagrams[1]).toEqual({ name: "Second Diagram", text: "sequenceDiagram\nA->>B: hi" });
  });

  it("supports heading levels 1–6", () => {
    for (let level = 1; level <= 6; level++) {
      const heading = "#".repeat(level) + " Diagram " + level;
      const { diagrams } = parseImportMarkdown(`${heading}\n\n\`\`\`mermaid\nflowchart TD\n\`\`\`\n`);
      expect(diagrams).toHaveLength(1);
      expect(diagrams[0].name).toBe(`Diagram ${level}`);
    }
  });

  it("ignores prose between sections and leaves the heading-fence structure intact", () => {
    const markdown = "Intro prose — ignored.\n\n## Diagram\n\nSome prose between the heading and the fence — ignored.\n\n```mermaid\nflowchart TD\n\`\`\`\n\nTrailing prose — ignored.\n";
    const { diagrams, warnings } = parseImportMarkdown(markdown);
    expect(warnings).toEqual([]);
    expect(diagrams).toEqual([{ name: "Diagram", text: "flowchart TD" }]);
  });

  it("a fence with no heading is skipped with a warning", () => {
    const markdown = "```mermaid\nflowchart TD\nA\n```\n\n# Real\n\n```mermaid\nsequenceDiagram\nA->>B: hi\n```\n";
    const { diagrams, warnings } = parseImportMarkdown(markdown);
    expect(diagrams).toHaveLength(1);
    expect(diagrams[0].name).toBe("Real");
    expect(warnings.some((w) => /no heading/.test(w))).toBe(true);
  });

  it("a heading with no fence is skipped with a warning", () => {
    const markdown = "# Real\n\n```mermaid\nflowchart TD\n```\n\n# Missing Fence\n\nTrailing prose.\n";
    const { diagrams, warnings } = parseImportMarkdown(markdown);
    expect(diagrams).toHaveLength(1);
    expect(diagrams[0].name).toBe("Real");
    expect(warnings.some((w) => /no fence/.test(w) && /Missing Fence/.test(w))).toBe(true);
  });

  it("empty input is skipped with a warning", () => {
    for (const input of ["", "   ", "\n\n"]) {
      const { diagrams, warnings } = parseImportMarkdown(input);
      expect(diagrams).toEqual([]);
      expect(warnings.some((w) => /empty/.test(w))).toBe(true);
    }
  });

  it("malformed mermaid in a fence is returned with the text intact (the app validates)", () => {
    const markdown = "# Malformed\n\n```mermaid\nnot a real diagram at all\n```\n";
    const { diagrams, warnings } = parseImportMarkdown(markdown);
    expect(warnings).toEqual([]);
    expect(diagrams).toEqual([{ name: "Malformed", text: "not a real diagram at all" }]);
  });

  it("an unclosed fence at end of input is treated as closed (text intact)", () => {
    const markdown = "# Unclosed\n\n```mermaid\nflowchart TD\nA --> B\n";
    const { diagrams } = parseImportMarkdown(markdown);
    expect(diagrams).toEqual([{ name: "Unclosed", text: "flowchart TD\nA --> B" }]);
  });

  it("handles CRLF line endings", () => {
    const markdown = "# One\r\n\r\n```mermaid\r\nflowchart TD\r\nA\r\n```\r\n";
    const { diagrams } = parseImportMarkdown(markdown);
    expect(diagrams).toEqual([{ name: "One", text: "flowchart TD\nA" }]);
  });

  it("round-trips exported sub-diagram names so parent references resolve after import", () => {
    const parentText = 'flowchart TD\n%% sub-diagram: "Child Diagram"\n';
    const childText = "sequenceDiagram\nA->>B: hello\n";
    const { markdown } = buildExportMarkdown({
      name: "Parent",
      text: parentText,
      lookup: lookupOf({ "Child Diagram": { text: childText } }),
    });

    const { diagrams, warnings } = parseImportMarkdown(markdown);
    expect(warnings).toEqual([]);
    expect(diagrams).toEqual([
      { name: "Parent", text: parentText.trimEnd() },
      { name: "Child Diagram", text: childText.trimEnd() },
    ]);
  });
});
