import { describe, expect, it } from "vitest";
import { buildExportMarkdown, parseImportMarkdown } from "./markdown.js";

const link = (id, name) => `%% mermaid-sketcher-link: ${JSON.stringify({ id, name })}`;

function lookupOf(named) {
  return (name) => named[name] ?? null;
}

describe("buildExportMarkdown", () => {
  it("exports the selected diagram and follows node links recursively", () => {
    const parent = `flowchart LR
  A --> B
${link("A", "Child Diagram")}
`;
    const child = `classDiagram
  class Child
${link("Child", "Grandchild")}
`;
    const grandchild = "block-beta\n  Note[\"Last\"]\n";

    const { markdown, warnings } = buildExportMarkdown({
      name: "Parent",
      text: parent,
      lookup: lookupOf({
        "Child Diagram": { text: child },
        Grandchild: { text: grandchild },
      }),
    });

    expect(markdown).toContain("# Parent");
    expect(markdown).toContain(parent.trimEnd());
    expect(markdown).toContain("## Sub-diagram: Child Diagram");
    expect(markdown).toContain(`<!-- mermaid-editor-name: ${encodeURIComponent("Child Diagram")} -->`);
    expect(markdown).toContain("## Sub-diagram: Grandchild");
    expect(markdown).toContain("Note[\"Last\"]");
    expect(warnings).toEqual([]);
  });

  it("marks missing linked diagrams and avoids duplicate sections and recursion cycles", () => {
    const parent = `flowchart TD
  A[\"A\"]
${link("A", "Shared")}
${link("B", "Missing")}
`;
    const child = `flowchart TD
  B[\"B\"]
${link("B", "Parent")}
`;
    const { markdown, warnings } = buildExportMarkdown({
      name: "Parent",
      text: parent,
      lookup: lookupOf({ Shared: { text: child } }),
    });

    expect(markdown.match(/## Sub-diagram: Shared/g)).toHaveLength(1);
    expect(markdown).toContain("Missing");
    expect(warnings.some((warning) => warning.includes("Missing"))).toBe(true);
    expect(warnings.some((warning) => warning.includes("cycle"))).toBe(true);
  });
});

describe("parseImportMarkdown", () => {
  it("imports Mermaid fences only and ignores surrounding prose and other code fences", () => {
    const markdown = `Intro text that is not imported.

# Parent
Some explanatory text.
\`\`\`js
const ignored = true;
\`\`\`
\`\`\`mermaid
flowchart TD
  A --> B
\`\`\`

## Sub-diagram: Child Diagram
<!-- mermaid-editor-name: ${encodeURIComponent("Child Diagram")} -->
\`\`\`mermaid
classDiagram
  class Child
\`\`\`

Trailing prose.
`;
    const { diagrams, warnings } = parseImportMarkdown(markdown);

    expect(diagrams).toEqual([
      { name: "Parent", text: "flowchart TD\n  A --> B" },
      { name: "Child Diagram", text: "classDiagram\n  class Child" },
    ]);
    expect(warnings).toEqual([]);
  });

  it("skips an unnamed Mermaid fence and accepts an unclosed fence", () => {
    const { diagrams, warnings } = parseImportMarkdown(
      "```mermaid\nignored\n```\n\n# Open\n\n~~~mermaid\nflowchart TD\nA",
    );
    expect(diagrams).toEqual([{ name: "Open", text: "flowchart TD\nA" }]);
    expect(warnings.some((warning) => warning.includes("no heading"))).toBe(true);
  });

  it("returns a warning when no Mermaid diagrams are present", () => {
    const { diagrams, warnings } = parseImportMarkdown("# Notes\n\nJust prose.");
    expect(diagrams).toEqual([]);
    expect(warnings).not.toEqual([]);
  });

  it("keeps hash characters inside a heading name", () => {
    const { diagrams } = parseImportMarkdown("# C#\n\n```mermaid\nflowchart TD\n```");
    expect(diagrams[0].name).toBe("C#");
  });

  it("preserves the exact linked library name after an export and import round trip", () => {
    const parentText = `flowchart TD\nA\n${link("A", "Child Diagram")}`;
    const childText = "sequenceDiagram\nA->>B: hello\n";
    const exported = buildExportMarkdown({
      name: "Parent",
      text: parentText,
      lookup: lookupOf({ "Child Diagram": { text: childText } }),
    });

    const imported = parseImportMarkdown(exported.markdown);
    expect(imported.warnings).toEqual([]);
    expect(imported.diagrams).toEqual([
      { name: "Parent", text: parentText },
      { name: "Child Diagram", text: childText.trimEnd() },
    ]);
    expect(imported.diagrams[0].text).toContain(link("A", "Child Diagram"));
  });
});
