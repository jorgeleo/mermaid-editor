// Block adapter (task 2).
//
// Block diagrams are line-structured, so this adapter builds on the shared
// line core: `parseLine` recognizes headers, columns, blocks with shapes and
// spans, plain `a --> b` edges, and section openers and closers. A second pass
// expands compact lines with multiple block statements. Other syntax — `space`
// lines, styles, block arrows, comments, and anything else — round-trips as
// `raw` and survives every operation byte-for-byte.
//
// Rendered-SVG contract (verified against the mermaid 12.3.0 source):
//   blocks    → <g class="node default …" id="{diagramId}-{blockId}">
//   sections  → <g class="node default composite …" id="{diagramId}-{sectionId}">
// `locate` matches blocks and sections by their exact id attribute (with
// the diagram-id prefix); real-browser verification is task 19.

import {
  parseLines,
  joinLines,
  hasTrailingNewline,
  attachDiagramLinks,
  removeDiagramLink,
  renameDiagramLink,
  setDiagramLink,
} from "./line.js";

// Shape brackets, most specific opener first so `(((` wins over `((`.
// The shape vocabulary matches the flowchart adapter so the two stay
// consistent; anything else passes through as raw.
const BRACKETS = [
  ["(((", ")))", "doublecircle"],
  ["((", "))", "circle"],
  ["[[", "]]", "subroutine"],
  ["([", "])", "stadium"],
  ["[(", ")]", "cylinder"],
  ["[/", "/]", "parallelogram"],
  ["[\\", "\\]", "trapezoid"],
  ["(", ")", "rounded"],
  ["[", "]", "rect"],
  [">", "]", "flag"],
  ["{{", "}}", "hexagon"],
  ["{", "}", "diamond"],
];
const PALETTE_SHAPES = [
  ["rect", "Rectangle"],
  ["rounded", "Rounded rectangle"],
  ["stadium", "Stadium"],
  ["circle", "Circle"],
  ["doublecircle", "Double circle"],
  ["diamond", "Diamond"],
  ["hexagon", "Hexagon"],
  ["parallelogram", "Parallelogram"],
  ["trapezoid", "Trapezoid"],
  ["subroutine", "Subroutine"],
  ["cylinder", "Cylinder"],
  ["flag", "Flag"],
];

// An id: identifier characters, optionally dotted. The same conservative
// subset as the other adapters keeps everything else raw.
const ID_RE = /^[A-Za-z0-9_][\w.-]*$/;

// The header keyword(s).
const HEADER_RE = /^(block-beta|block)\s*$/;

// `columns N` or `columns auto`.
const COLUMNS_RE = /^columns\s+(auto|\d+)\s*$/;

const BLOCK_SEQUENCE_RESERVED = new Set([
  "accDescr",
  "accTitle",
  "block",
  "block-beta",
  "class",
  "classDef",
  "click",
  "columns",
  "direction",
  "end",
  "linkStyle",
  "space",
  "style",
  "title",
]);

// A section opener: `block:ID` or `block:ID:N` (id may not be a keyword).
const BLOCK_START_RE = /^block:([A-Za-z0-9_][\w.-]*)(?::(\d+))?\s*$/;

// The section closer.
const BLOCK_END_RE = /^end\s*$/;

// A plain edge: `a --> b`.
const EDGE_RE = /^([A-Za-z0-9_][\w.-]*)\s*-->\s*([A-Za-z0-9_][\w.-]*)\s*$/;

// Build an escaped regex for a literal string.
function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Whether a shape-bracket pair is an opener we recognize.
 */
function findBracket(rest) {
  for (const [open, close, shape] of BRACKETS) {
    if (!rest.startsWith(open)) continue;
    const end = rest.indexOf(close, open.length);
    if (end === -1) continue;
    return { open, close, shape, end };
  }
  return null;
}

/**
 * Adapter line parser. Returns entry fields, or `null` for a line it does
 * not recognize (carried through as raw by the line core).
 * @param {string} trimmed the trimmed line
 * @returns {object | null}
 */
function parseLine(trimmed) {
  const line = String(trimmed);

  if (HEADER_RE.test(line)) return { kind: "header" };

  const columns = line.match(COLUMNS_RE);
  if (columns) return { kind: "columns", columns: columns[1] };

  const blockStart = line.match(BLOCK_START_RE);
  if (blockStart) {
    return {
      kind: "blockStart",
      id: blockStart[1],
      span: blockStart[2] ? parseInt(blockStart[2], 10) : null,
    };
  }

  if (BLOCK_END_RE.test(line)) return { kind: "blockEnd" };

  const edge = line.match(EDGE_RE);
  if (edge) {
    return { kind: "edge", from: edge[1], to: edge[2] };
  }

  // A space line is layout syntax, not a block: keep it raw.
  if (/^space(?::\d+)?\s*$/.test(line)) return null;

  const idMatch = line.match(/^([A-Za-z0-9_][\w.-]*)(.*)$/);
  if (!idMatch) return null;
  const id = idMatch[1];
  let rest = idMatch[2];

  // Span: `:N` at the very end (after the shape, if any).
  const spanMatch = rest.match(/^(.*?)(?::)(\d+)$/);
  let span = null;
  if (spanMatch) {
    span = parseInt(spanMatch[2], 10);
    rest = spanMatch[1];
  }

  // Shape with label: `["Label"]`, `("Label")`, `(("Label"))`, `{"Label"}`…
  // The grammar always quotes the label (double quotes), so anything with
  // a non-double-quoted inner string is not a line this adapter owns.
  const bracket = findBracket(rest);
  if (bracket) {
    const inner = rest.slice(bracket.open.length, bracket.end).trim();
    const quoted = inner.match(/^"(.*)"$/);
    if (!quoted) return null;
    const label = quoted[1];
    rest = rest.slice(bracket.end + bracket.close.length);
    if (rest.trim() !== "") return null;
    return { kind: "block", id, shape: bracket.shape, label, span };
  }

  if (rest.trim() !== "") return null;
  return { kind: "block", id, shape: null, label: null, span };
}

/**
 * Split a compact line containing multiple block statements. Only complete
 * block tokens are accepted; other raw Mermaid syntax stays pass-through.
 */
function parseBlockSequence(line) {
  const statements = [];
  let offset = 0;

  while (offset < line.length) {
    while (/\s/.test(line[offset] ?? "")) offset += 1;
    if (offset >= line.length) break;

    const start = offset;
    const idMatch = line.slice(offset).match(/^([A-Za-z0-9_][\w.-]*)/);
    if (!idMatch || BLOCK_SEQUENCE_RESERVED.has(idMatch[1])) return null;
    const id = idMatch[1];
    offset += id.length;

    const bracket = findBracket(line.slice(offset));
    if (bracket) {
      const inner = line.slice(offset + bracket.open.length, offset + bracket.end).trim();
      if (!/^".*"$/.test(inner)) return null;
      offset += bracket.end + bracket.close.length;
    }

    const spanMatch = line.slice(offset).match(/^:(\d+)/);
    if (spanMatch) offset += spanMatch[0].length;

    const token = line.slice(start, offset);
    const fields = parseLine(token);
    if (!fields || fields.kind !== "block") return null;
    statements.push({ token, fields });

    if (offset < line.length && !/\s/.test(line[offset])) return null;
  }

  return statements.length > 1 ? statements : null;
}

/** Parse source lines, expanding compact sibling block statements. */
function parseEntries(text) {
  return parseLines(text, parseLine).flatMap((entry) => {
    if (entry.kind !== "raw") return [entry];
    const statements = parseBlockSequence(entry.trimmed);
    if (!statements) return [entry];
    const pad = " ".repeat(entry.indent);
    return statements.map(({ token, fields }) => ({
      ...entry,
      raw: `${pad}${token}`,
      trimmed: token,
      ...fields,
    }));
  });
}

/**
 * Serialize one entry. Pass-through kinds use the original raw text.
 * @param {object} entry
 * @returns {string}
 */
function render(entry) {
  const pad = entry.raw.slice(0, entry.indent ?? 0);
  switch (entry.kind) {
    case "header":
      return `${pad}block-beta`;
    case "columns":
      return `${pad}columns ${entry.columns}`;
    case "block": {
      const span = entry.span != null ? `:${entry.span}` : "";
      if (entry.shape == null) return `${pad}${entry.id}${span}`;
      const pair = BRACKETS.find(([, , shape]) => shape === entry.shape);
      if (!pair) return entry.raw;
      const label = entry.label ?? "";
      return `${pad}${entry.id}${pair[0]}"${label}"${pair[1]}${span}`;
    }
    case "blockStart": {
      const span = entry.span != null ? `:${entry.span}` : "";
      return `${pad}block:${entry.id}${span}`;
    }
    case "blockEnd":
      return `${pad}end`;
    case "edge":
      return `${pad}${entry.from} --> ${entry.to}`;
    default:
      return entry.raw;
  }
}

/**
 * Stateful second pass: stamps each entry with the id of the enclosing
 * section (`inSection`), and tracks section regions.
 * @param {Array<object>} entries
 * @returns {{entries: Array<object>, regions: Array<{id: string, start: number, end: number | null}>}}
 */
function resolveEntries(entries) {
  const regions = [];
  const stack = [];
  const openRegions = [];
  const out = entries.map((entry, index) => {
    const next = { ...entry };
    if (entry.kind === "blockStart") {
      next.inSection = stack.length > 0 ? stack[stack.length - 1] : null;
      stack.push(entry.id);
      const region = { id: entry.id, start: index, end: null };
      regions.push(region);
      openRegions.push(region);
    } else if (entry.kind === "blockEnd") {
      // Each `end` closes the most recently opened section, even after a
      // nested section has already been closed.
      const region = openRegions.pop();
      if (region) {
        region.end = index;
        stack.pop();
      }
      next.inSection = stack.length > 0 ? stack[stack.length - 1] : null;
    } else {
      next.inSection = stack.length > 0 ? stack[stack.length - 1] : null;
    }
    next.index = index;
    return next;
  });
  return { entries: out, regions };
}

/** Parse a block diagram into its elements for overlay binding. */
function parse(text) {
  const { entries } = resolveEntries(parseEntries(text));

  const headerEntry = entries.find((entry) => entry.kind === "header");
  const columnsEntry = entries.find((entry) => entry.kind === "columns");

  const elements = [];
  const blocksById = new Map();
  const sectionsById = new Map();

  for (const entry of entries) {
    if (entry.kind === "block" && !blocksById.has(entry.id)) {
      const block = {
        id: entry.id,
        kind: "block",
        label: entry.label ?? null,
        shape: entry.shape ?? null,
        span: entry.span ?? null,
        line: entry.index,
        inSection: entry.inSection ?? null,
      };
      blocksById.set(entry.id, block);
      elements.push(block);
    } else if (entry.kind === "blockStart" && !sectionsById.has(entry.id)) {
      const section = {
        id: entry.id,
        kind: "section",
        span: entry.span ?? null,
        line: entry.index,
        inSection: entry.inSection ?? null,
      };
      sectionsById.set(entry.id, section);
      elements.push(section);
    }
  }

  // Source order by line.
  elements.sort((a, b) => a.line - b.line);

  attachDiagramLinks(elements, entries);
  return {
    header: headerEntry ? "block-beta" : null,
    columns: columnsEntry?.columns ?? null,
    blocks: [...blocksById.values()],
    sections: [...sectionsById.values()],
    edges: entries
      .filter((entry) => entry.kind === "edge")
      .map((entry) => ({
        id: `${entry.from}-${entry.to}`,
        kind: "edge",
        from: entry.from,
        to: entry.to,
        line: entry.index,
      })),
    elements,
  };
}

/** Build a synthesized line entry from a full line of content. */
function synthEntry(content, fields) {
  const pad = content.match(/^\s*/)?.[0] ?? "";
  return {
    index: -1,
    raw: content,
    trimmed: content.trim(),
    indent: pad.length,
    blank: false,
    ...fields,
  };
}

/** Every id used by the diagram — blocks and sections (first declaration wins). */
function usedNames(entries) {
  const taken = new Set();
  for (const entry of entries) {
    if (entry.kind === "block") taken.add(entry.id);
    else if (entry.kind === "blockStart") taken.add(entry.id);
  }
  return taken;
}

/** Next free `B{n}` block id. */
function nextBlockId(entries) {
  const taken = usedNames(entries);
  let n = 1;
  while (taken.has(`B${n}`)) n += 1;
  return `B${n}`;
}

/** Next free `SEC{n}` section id. */
function nextSectionId(entries) {
  const taken = usedNames(entries);
  let n = 1;
  while (taken.has(`SEC${n}`)) n += 1;
  return `SEC${n}`;
}

/** Suffix a duplicate id until free (`B1` → `B12` …). */
function uniquify(id, entries) {
  const taken = usedNames(entries);
  if (!taken.has(id)) return id;
  let n = 2;
  while (taken.has(`${id}${n}`)) n += 1;
  return `${id}${n}`;
}

/**
 * Apply an editor operation, returning the new diagram text.
 * The line core guarantees every line the adapter does not rewrite
 * survives byte-for-byte.
 * @param {string} text current diagram text
 * @param {object} op `{ op, ...fields }` from a canvas gesture or property edit
 * @returns {string} the new text (the original, unchanged, when the op is a no-op)
 */
function apply(text, op) {
  if (op.op === "setProperty" && op.key === "Link") {
    return setDiagramLink(text, parseLine, render, op.id, op.value);
  }
  const { entries: rawEntries, regions } = resolveEntries(parseEntries(text));
  const entries = rawEntries;
  let next = [...entries];
  let changed = false;

  switch (op.op) {
    case "addOperation": {
      const { kind } = op;

      if (kind === "block") {
        const id = op.id != null && String(op.id).trim() !== ""
          ? uniquify(String(op.id).trim(), entries)
          : nextBlockId(entries);
        const label = op.label != null && String(op.label).trim() !== ""
          ? String(op.label).trim()
          : null;
        const requestedShape = op.shape ?? (label ? "rect" : null);
        let shapePair = BRACKETS.find(([, , shape]) => shape === requestedShape);
        if (!shapePair && label) shapePair = BRACKETS.find(([, , shape]) => shape === "rect");
        const shape = shapePair?.[2] ?? null;
        const nodeLabel = shape ? label ?? id : null;
        const span = op.span != null && String(op.span).trim() !== ""
          ? parseInt(String(op.span), 10)
          : null;
        const content = shapePair
          ? `  ${id}${shapePair[0]}"${nodeLabel}"${shapePair[1]}${span != null ? `:${span}` : ""}`
          : `  ${id}${span != null ? `:${span}` : ""}`;
        next = [
          ...next,
          synthEntry(content, { kind: "block", id, shape, label: nodeLabel, span }),
        ];
        changed = true;
        break;
      }

      if (kind === "section") {
        const id = op.id != null && String(op.id).trim() !== ""
          ? uniquify(String(op.id).trim(), entries)
          : nextSectionId(entries);
        const innerId = nextBlockId(entries);
        const label = op.label != null && String(op.label).trim() !== ""
          ? String(op.label).trim()
          : null;
        next = [
          ...next,
          synthEntry(`  block:${id}`, { kind: "blockStart", id, span: null }),
          synthEntry(
            label ? `    ${innerId}["${label}"]` : `    ${innerId}`,
            { kind: "block", id: innerId, shape: label ? "rect" : null, label, span: null },
          ),
          synthEntry("  end", { kind: "blockEnd" }),
        ];
        changed = true;
        break;
      }

          throw new Error(`block adapter: unknown addOperation kind "${kind}"`);
    }

    case "remove": {
      const id = op.id != null ? String(op.id).trim() : null;
      if (!id) break;

      const region = regions.find((r) => r.id === id);
      if (region) {
        // Remove the whole region (opener through closer — or the end of
        // the text when the section is unclosed).
        const before = next.length;
        const end = region.end != null ? region.end : next.length - 1;
        next = next.filter(
          (entry) => entry.index < region.start || entry.index > end,
        );
        // Also drop plain edges naming the removed section.
        next = next.filter(
          (entry) =>
            !(entry.kind === "edge" && (entry.from === id || entry.to === id)),
        );
        next = removeDiagramLink(next, id);
        if (next.length !== before) changed = true;
        break;
      }

      const before = next.length;
      next = next.filter((entry) => {
        if (entry.kind === "block" && entry.id === id) return false;
        if (entry.kind === "edge" && (entry.from === id || entry.to === id)) return false;
        return true;
      });
      next = removeDiagramLink(next, id);
      if (next.length !== before) changed = true;
      break;
    }

    case "setProperty": {
      const { id, key } = op;
      const value = op.value != null ? String(op.value) : "";
      if (!id || !key) break;

      const region = regions.find((r) => r.id === id);
      if (region) {
        // Section rename: rewrite the opener line (preserving span) and
        // every plain edge naming the section.
        if (key !== "id") break;
        const newId = value.trim();
        if (!newId || newId === id) break;
        next = next.map((entry) => {
          if (entry.kind === "blockStart" && entry.id === id) {
            const span = entry.span != null ? `:${entry.span}` : "";
            const raw = `  block:${newId}${span}`;
            return { ...entry, id: newId, raw, trimmed: raw.trim(), indent: 2 };
          }
          if (entry.kind === "edge" && (entry.from === id || entry.to === id)) {
            const from = entry.from === id ? newId : entry.from;
            const to = entry.to === id ? newId : entry.to;
            const raw = `  ${from} --> ${to}`;
            return { ...entry, from, to, raw, trimmed: raw.trim(), indent: 2 };
          }
          return entry;
        });
        next = renameDiagramLink(next, id, newId);
        changed = true;
        break;
      }

      const target = entries.find((entry) => entry.kind === "block" && entry.id === id);
      if (!target) break;

      if (key === "id") {
        const newId = value.trim();
        if (!newId || newId === id) break;
        next = next.map((entry) => {
          if (entry.kind === "block" && entry.id === id) {
            const pad = "  ";
            const shape = entry.shape;
            const label = entry.label;
            const span = entry.span != null ? `:${entry.span}` : "";
            let raw;
            if (shape == null) {
              raw = `${pad}${newId}${span}`;
            } else {
              const pair = BRACKETS.find(([, , shape2]) => shape2 === shape);
              if (!pair) return entry;
              raw = `${pad}${newId}${pair[0]}"${label ?? ""}"${pair[1]}${span}`;
            }
            return { ...entry, id: newId, raw, trimmed: raw.trim(), indent: 2 };
          }
          if (entry.kind === "edge") {
            if (entry.from === id || entry.to === id) {
              const from = entry.from === id ? newId : entry.from;
              const to = entry.to === id ? newId : entry.to;
              const raw = `  ${from} --> ${to}`;
              return { ...entry, from, to, raw, trimmed: raw.trim(), indent: 2 };
            }
          }
          return entry;
        });
        next = renameDiagramLink(next, id, newId);
        changed = true;
        break;
      }

      if (key === "label") {
        const newLabel = value.trim() === "" ? null : value;
        next = next.map((entry) => {
          if (entry.kind !== "block" || entry.id !== id) return entry;
          const shape = entry.shape ?? "rect";
          const span = entry.span != null ? `:${entry.span}` : "";
          const pair = BRACKETS.find(([, , shape2]) => shape2 === shape);
          if (!pair) return entry;
          const pad = "  ";
          if (newLabel == null) {
            // Bare block (no shape): strip the shape, keep the id.
            const raw = `${pad}${entry.id}${span}`;
            return { ...entry, shape: null, label: null, raw, trimmed: raw.trim(), indent: 2 };
          }
          const raw = `${pad}${entry.id}${pair[0]}"${newLabel}"${pair[1]}${span}`;
          return { ...entry, shape, label: newLabel, raw, trimmed: raw.trim(), indent: 2 };
        });
        changed = true;
        break;
      }

      break;
    }

    default:
      throw new Error(`block adapter: unknown op "${op.op}"`);
  }

  if (!changed) return text;
  const joined = joinLines(next, render);
  return hasTrailingNewline(text) ? joined + "\n" : joined;
}

/** Palette items offered for block diagrams. */
function palette() {
  return [
    ...PALETTE_SHAPES.map(([shape, label]) => ({
      op: "addOperation",
      kind: "block",
      label,
      icon: shape,
      args: { shape, label: "Block" },
    })),
    { op: "addOperation", kind: "section", label: "Section" },
  ];
}

/**
 * Property schema for a selected element.
 * @param {{ id: string, kind: "block" | "section" } | null} element
 * @returns {Array<{ key: string, label: string, kind: string }>}
 */
function properties(element) {
  if (!element) return [];
  if (element.kind === "section") {
    return [
      { key: "id", label: "Text", kind: "text" },
      { key: "Link", label: "Link", kind: "text" },
    ];
  }
  if (element.kind === "block") {
    return [
      { key: "id", label: "ID", kind: "text" },
      { key: "label", label: "Text", kind: "text", value: element.label ?? element.id },
      { key: "Link", label: "Link", kind: "text" },
    ];
  }
  return [];
}

/**
 * Find the rendered DOM element for an element id.
 * @param {SVGElement} svg the rendered diagram svg
 * @param {string} id a block id or a section id
 * @returns {SVGElement | null}
 */
function locate(svg, id) {
  if (!svg || typeof id !== "string") return null;
  const diagramId = svg.id ? `${escapeRegExp(svg.id)}-` : "";
  const pattern = new RegExp(`^${diagramId}${escapeRegExp(id)}$`);
  for (const g of svg.querySelectorAll("g")) {
    if (pattern.test(g.getAttribute("id") ?? "")) return g;
  }
  return null;
}

export const blockAdapter = {
  type: "block",
  parseLine,
  renderLine: render,
  parse,
  apply,
  palette,
  properties,
  locate,
};
