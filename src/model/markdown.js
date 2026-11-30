// Markdown import/export for named diagrams. This module only handles the
// portable text format; persistence and dialog behavior stay in the app layer.

import { listDiagramLinks } from "../adapters/line.js";

function slugify(value) {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-")
    .replace(/-+$/g, "");
}

function markdownLabel(value) {
  return String(value).replace(/[\\`*_{}\[\]()#+.!|>]/g, "\\$&");
}

function codeFence(text) {
  const runs = String(text).match(/`+/g) ?? [];
  const size = Math.max(3, ...runs.map((run) => run.length + 1));
  return "`".repeat(size);
}

/**
 * Export one selected diagram and every linked library diagram reachable from it.
 * Shared targets are emitted once; missing links and cycles are listed in warnings.
 *
 * @param {{name: string, text: string, lookup: (name: string) => {text: string} | null, visited?: string[]}} options
 * @returns {{markdown: string, warnings: string[]}}
 */
export function buildExportMarkdown({ name, text, lookup = () => null, visited = [] }) {
  const rootName = String(name ?? "Untitled").trim() || "Untitled";
  const warnings = [];
  const emitted = new Set([rootName]);

  function render(diagramName, diagramText, chain, heading) {
    const source = String(diagramText ?? "");
    const fence = codeFence(source);
    const lines = [heading, `<!-- mermaid-editor-name: ${encodeURIComponent(diagramName)} -->`, "", `${fence}mermaid`];
    if (source !== "") lines.push(source.trimEnd());
    lines.push(fence, "");

    const references = listDiagramLinks(source).map((entry) => String(entry.name ?? "").trim());
    if (references.length === 0) return lines;

    lines.push("Linked diagrams:");
    const nested = [];
    for (const refName of references) {
      if (!refName) {
        warnings.push(`unnamed diagram link in "${diagramName}" — skipped`);
        lines.push("- _(unnamed link — skipped)_");
        continue;
      }

      const anchor = refName === rootName ? slugify(rootName) : `sub-diagram-${slugify(refName)}`;
      const label = markdownLabel(refName);
      if (chain.includes(refName)) {
        warnings.push(`cycle detected: ${[...chain, refName].map((item) => `"${item}"`).join(" → ")}`);
        lines.push(`- [${label}](#${anchor}) ⚠️ already included (cycle)`);
        continue;
      }
      if (emitted.has(refName)) {
        lines.push(`- [${label}](#${anchor})`);
        continue;
      }

      let target = null;
      try {
        target = lookup(refName);
      } catch {
        // A failed library lookup is reported the same way as a missing entry.
      }
      if (!target) {
        warnings.push(`missing linked diagram "${refName}"`);
        lines.push(`- [${label}](#${anchor}) ⚠️ missing from the library`);
        continue;
      }

      emitted.add(refName);
      lines.push(`- [${label}](#${anchor})`);
      nested.push(...render(
        refName,
        target.text ?? "",
        [...chain, refName],
        `## Sub-diagram: ${String(refName).replace(/[\r\n]+/g, " ")}`,
      ));
    }
    if (nested.length > 0) lines.push("", ...nested);
    return lines;
  }

  const markdown = render(
    rootName,
    text,
    [...visited, rootName],
    `# ${rootName.replace(/[\r\n]+/g, " ")}`,
  )
    .join("\n")
    .trimEnd() + "\n";
  return { markdown, warnings };
}

/**
 * Parse Mermaid fenced blocks from Markdown, ignoring prose and other fences.
 * A heading names each diagram; exported metadata preserves exact library keys.
 *
 * @param {string} markdown
 * @returns {{diagrams: Array<{name: string, text: string}>, warnings: string[]}}
 */
export function parseImportMarkdown(markdown) {
  const input = String(markdown ?? "");
  if (input.trim() === "") return { diagrams: [], warnings: ["empty input — nothing to import"] };

  const diagrams = [];
  const warnings = [];
  const lines = input.split(/\r?\n/);
  let sectionName = null;
  let fence = null;

  const openFence = (line) => line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
  const closeFence = (line, marker) => {
    const match = line.match(/^ {0,3}(`+|~+)\s*$/);
    return Boolean(match && match[1][0] === marker.char && match[1].length >= marker.size);
  };

  for (const line of lines) {
    if (fence) {
      if (closeFence(line, fence)) {
        if (fence.isMermaid) {
          if (fence.name) {
            diagrams.push({
              name: fence.name,
              text: fence.text.join("\n").replace(/\n+$/, ""),
            });
          }
        }
        fence = null;
        continue;
      }
      if (fence.isMermaid) fence.text.push(line);
      continue;
    }

    const heading = line.match(/^ {0,3}#{1,6}[\t ]+(.+?)[\t ]*$/);
    if (heading) {
      sectionName = heading[1].trim().replace(/[\t ]+#+[\t ]*$/, "").trim();
      continue;
    }

    const metadata = line.trim().match(/^<!--\s*mermaid-editor-name:\s*([^]*?)\s*-->$/);
    if (metadata && sectionName) {
      try {
        sectionName = decodeURIComponent(metadata[1]).trim() || sectionName;
      } catch {
        // Malformed metadata is ignored; the visible heading remains usable.
      }
      continue;
    }

    const opener = openFence(line);
    if (!opener) continue;
    const info = opener[2].trim();
    const isMermaid = /^mermaid(?:\s|$)/i.test(info);
    fence = {
      char: opener[1][0],
      size: opener[1].length,
      isMermaid,
      name: isMermaid ? sectionName : null,
      text: [],
    };
    if (isMermaid && !sectionName) warnings.push("Mermaid code fence with no heading was skipped");
  }

  if (fence?.isMermaid && fence.name) {
    diagrams.push({ name: fence.name, text: fence.text.join("\n").replace(/\n+$/, "") });
  }
  if (diagrams.length === 0 && warnings.length === 0) {
    warnings.push("no Mermaid diagrams found — nothing to import");
  }
  return { diagrams, warnings };
}
