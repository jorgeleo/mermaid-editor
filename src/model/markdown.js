// Markdown export builder (Task 6).
//
// Pure: no DOM, no clock, no persistence. Builds the export markdown for a
// diagram — the parent's mermaid block (reference lines intact), a link list
// under the parent, and one `## Sub-diagram: <name>` section per direct
// sub-diagram reference, recursively. Missing references mark their link as
// missing and keep the export going; cycles are reported, never recursed into.

import { listSubDiagramReferences } from "../adapters/line.js";

/** GitHub-style anchor slug for a sub-diagram heading/link. */
function slugify(name) {
  return String(name)
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-")
    .replace(/-+$/g, "");
}

/**
 * Parse an import markdown document into diagrams.
 *
 * The import format is one diagram per heading (`#`–`######`, name from the
 * heading, trimmed) followed by a ```mermaid fence; the fence contents are
 * the diagram text. Exported sub-diagram sections include a hidden HTML
 * comment carrying the original library name, since their visible heading is
 * prefixed with "Sub-diagram:". A fence with no heading is skipped with a
 * warning; a heading with no fence is skipped with a warning; empty input is
 * skipped with a warning. The parser does not validate mermaid — malformed
 * text is returned with the text intact (the app's existing validation shows
 * the banner on load).
 *
 * @param {string} markdown
 * @returns {{ diagrams: Array<{ name: string, text: string }>, warnings: string[] }}
 */
export function parseImportMarkdown(markdown) {
  const input = String(markdown ?? "");
  if (input.trim() === "") {
    return { diagrams: [], warnings: ["empty input — nothing to import"] };
  }

  const lines = input.split(/\r?\n/);
  const diagrams = [];
  const warnings = [];
  let current = null; // { name, text: string[], hasFence: boolean }
  let insideFence = false;

  const flush = () => {
    if (!current) return;
    const { name, text, hasFence } = current;
    if (hasFence) {
      // Trim trailing blank lines so an unclosed fence behaves like a closed one.
      diagrams.push({ name, text: text.join("\n").replace(/\n+$/, "") });
    } else {
      warnings.push(`diagram "${name}" has no fence — skipped`);
    }
    current = null;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (insideFence) {
      if (trimmed.startsWith("```")) {
        insideFence = false;
        continue;
      }
      if (current) current.text.push(line); // no heading → skipped silently
      continue;
    }

    const heading = trimmed.match(/^(#{1,6})\s+(.+?)\s*$/);
    if (heading) {
      flush();
      current = { name: heading[2].trim(), text: [], hasFence: false };
      continue;
    }

    const exportedName = trimmed.match(/^<!--\s*mermaid-editor-name:\s*([^]*?)\s*-->$/);
    if (current && exportedName) {
      try {
        current.name = decodeURIComponent(exportedName[1]);
      } catch {
        // Ignore malformed metadata and keep the visible heading as the name.
      }
      continue;
    }

    if (trimmed.startsWith("```")) {
      if (current) {
        current.hasFence = true;
        insideFence = true;
      } else {
        warnings.push("fence with no heading — skipped");
        insideFence = true;
      }
      continue;
    }
    // prose / blank lines between sections — ignored
  }

  flush();
  return { diagrams, warnings };
}

/**
 * Build the export markdown for a diagram and its (transitive) sub-diagrams.
 *
 * @param {{
 *   name: string,
 *   text: string,
 *   lookup: (name: string) => { text: string } | null,
 *   visited?: string[],
 * }} options
 *   `lookup` resolves a sub-diagram name to `{ text }` (or null when missing).
 *   `visited` names the ancestor diagrams along the current chain, used for
 *   cycle detection; it is extended by the recursion internally.
 * @returns {{ markdown: string, warnings: string[] }}
 */
export function buildExportMarkdown({ name, text, lookup, visited = [] }) {
  const warnings = [];
  const emitted = new Set(); // sections already emitted — dedup (diamond-safe)

  function render(diagramName, diagramText, chain, heading, isSubDiagram = false) {
    const lines = [];
    lines.push(heading);
    if (isSubDiagram) {
      // Preserve the exact library key independently of the human-facing
      // "Sub-diagram: ..." heading so importing our export restores links.
      lines.push(`<!-- mermaid-editor-name: ${encodeURIComponent(diagramName)} -->`);
    }
    lines.push("");
    lines.push("```mermaid");
    lines.push(String(diagramText).trimEnd());
    lines.push("```");
    lines.push("");

    const references = listSubDiagramReferences(diagramText).map((r) => String(r.name ?? "").trim());
    if (references.length === 0) return lines;

    lines.push("Sub-diagrams:");
    const nested = [];
    for (const refName of references) {
      const slug = slugify(refName);
      if (!refName) {
        warnings.push(`unnamed sub-diagram reference in "${diagramName}" — skipped`);
        lines.push("- _(unnamed reference — skipped)_");
        continue;
      }
      if (chain.includes(refName)) {
        warnings.push(`cycle detected: ${[...chain, refName].map((n) => `"${n}"`).join(" → ")}`);
        lines.push(`- [${refName}](#sub-diagram-${slug}) ⚠️ already in this export (cycle)`);
        continue;
      }
      if (emitted.has(refName)) {
        lines.push(`- [${refName}](#sub-diagram-${slug})`);
        continue;
      }
      const sub = lookup(refName);
      if (!sub) {
        warnings.push(`missing sub-diagram "${refName}" — link marked missing`);
        lines.push(`- [${refName}](#sub-diagram-${slug}) ⚠️ missing from the library`);
        continue;
      }
      emitted.add(refName);
      lines.push(`- [${refName}](#sub-diagram-${slug})`);
      nested.push(
        ...render(refName, sub.text ?? "", [...chain, refName], `## Sub-diagram: ${refName}`, true)
      );
    }
    if (nested.length > 0) {
      lines.push("");
      lines.push(...nested);
    }
    return lines;
  }

  const markdown = render(name, String(text), [...visited, name], `# ${name}`).join("\n").trimEnd() + "\n";
  return { markdown, warnings };
}
