// Flowchart adapter (task 13) — the first of the six Part 1 adapters.
//
// Flowcharts are line-structured, so this adapter builds on the shared line
// core: `parseLine` recognizes the lines it manipulates (header direction,
// node declarations, edge statements) and everything else round-trips as
// `raw` — subgraphs, click handlers, classDef, style, and any future
// syntax survive every operation byte-for-byte.
//
// Rendered-SVG contract (verified against the mermaid 12.3.0 build source):
//   nodes  → <g id="{svgId}-flowchart-{id}-{n}">
//   edges  → <path id="{diagramId}-L_{from}_{to}-{n}">   (getEdgeId, prefix "L")
// `locate` uses exactly that contract; real-browser verification is task 19.

import {
  parseLines,
  joinLines,
  hasTrailingNewline,
  insertAfter,
  appendSubDiagramReference,
  setSubDiagramName,
} from "./line.js";

// Bracket syntax, most specific opener first so `((` wins over `(`.
const BRACKETS = [
  ["((", "))", "circle"],
  ["[[", "]]", "subroutine"],
  ["([", "])", "stadium"],
  ["[/", "/]", "parallelogram"],
  ["[\\", "\\]", "trapezoid"],
  ["(", ")", "rounded"],
  ["[", "]", "rect"],
  [">", "]", "flag"],
  ["{", "}", "diamond"],
];

// Mermaid 12.3's expanded flowchart shape vocabulary (the short names in
// Mermaid's syntax reference). Older bracket shapes remain accepted too.
const FLOWCHART_SHAPES = [
  ["bang", "Bang"],
  ["browser", "Browser"],
  ["bucket", "Bucket"],
  ["notch-rect", "Card"],
  ["cloud", "Cloud"],
  ["hourglass", "Collate"],
  ["bolt", "Communication link"],
  ["brace", "Comment"],
  ["brace-r", "Comment right"],
  ["braces", "Comment with braces"],
  ["console", "Console"],
  ["lean-r", "Input / output"],
  ["lean-l", "Reverse input / output"],
  ["datastore", "Data store"],
  ["cyl", "Database"],
  ["diam", "Decision"],
  ["delay", "Delay"],
  ["h-cyl", "Direct access storage"],
  ["lin-cyl", "Disk storage"],
  ["curv-trap", "Display"],
  ["div-rect", "Divided process"],
  ["doc", "Document"],
  ["rounded", "Event"],
  ["tri", "Extract"],
  ["folder", "Folder"],
  ["fork", "Fork / join"],
  ["win-pane", "Internal storage"],
  ["f-circ", "Junction"],
  ["lin-doc", "Lined document"],
  ["lin-rect", "Lined process"],
  ["notch-pent", "Loop limit"],
  ["flip-tri", "Manual file"],
  ["sl-rect", "Manual input"],
  ["trap-t", "Manual operation"],
  ["docs", "Multiple documents"],
  ["st-rect", "Multiple processes"],
  ["odd", "Odd shape"],
  ["flag", "Paper tape"],
  ["person", "Person"],
  ["hex", "Prepare conditional"],
  ["trap-b", "Priority action"],
  ["rect", "Process"],
  ["circle", "Start"],
  ["sm-circ", "Small start"],
  ["dbl-circ", "Stop"],
  ["fr-circ", "Framed stop"],
  ["bow-rect", "Stored data"],
  ["fr-rect", "Subprocess"],
  ["cross-circ", "Summary"],
  ["tag-doc", "Tagged document"],
  ["tag-rect", "Tagged process"],
  ["stadium", "Terminal point"],
  ["text", "Text block"],
];
const SHAPES = Object.fromEntries([
  ...BRACKETS.map(([, , shape]) => [shape, shape]),
  ...FLOWCHART_SHAPES.map(([shape]) => [shape, shape]),
]);

// Link tokens, longest first so `-.->` wins over `-`.
const ARROWS = [
  "-.->.",
  "-.->",
  "-->",
  "---",
  "--x",
  "--o",
  "->>",
  "->",
  "==>",
  "==",
  "-",
];

const ID_RE = /^[A-Za-z0-9_-]+/;

/** Escape a string for use inside a RegExp. */
function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Parse the leading endpoint of a line: `id` plus optional shape brackets.
 * @param {string} line trimmed line, endpoint first
 * @returns {{ id: string, shape: string | null, label: string | null, rest: string } | null}
 */
function parseEndpoint(line) {
  const idMatch = String(line).match(ID_RE);
  if (!idMatch) return null;
  const id = idMatch[0];
  let rest = line.slice(id.length);
  for (const [open, close, shape] of BRACKETS) {
    if (!rest.startsWith(open)) continue;
    const end = rest.indexOf(close, open.length);
    if (end === -1) continue;
    const label = rest.slice(open.length, end);
    rest = rest.slice(end + close.length);
    return { id, shape, label, rest };
  }
  return { id, shape: null, label: null, rest };
}

/**
 * Adapter line parser: header direction, edge statements, node declarations.
 * Returns `null` for anything else (the line core carries it through as raw).
 * @param {string} trimmed the trimmed line
 * @returns {object | null}
 */
function parseLine(trimmed) {
  const line = String(trimmed);

  const header = line.match(/^(flowchart|graph)\s+(\S+)(.*)$/);
  if (header) {
    return { kind: "header", keyword: header[1], rest: header[2] + (header[3] ?? "") };
  }

  const expandedNode = line.match(
    /^([A-Za-z0-9_-]+)@\{\s*shape\s*:\s*([a-z][\w-]*)(?:\s*,\s*label\s*:\s*("(?:\\.|[^"\\])*"))?\s*\}$/
  );
  if (expandedNode && SHAPES[expandedNode[2]]) {
    let label = null;
    if (expandedNode[3]) {
      try {
        label = JSON.parse(expandedNode[3]);
      } catch {
        return null;
      }
    }
    return {
      kind: "node",
      id: expandedNode[1],
      shape: expandedNode[2],
      label,
      syntax: "expanded",
    };
  }

  const from = parseEndpoint(line);
  if (from) {
    const after = from.rest.trim();
    for (const arrow of ARROWS) {
      if (!after.startsWith(arrow)) continue;
      let rest = after.slice(arrow.length);
      let label = null;
      const labelMatch = rest.match(/^\s*\|([^|]*)\|/);
      if (labelMatch) {
        label = labelMatch[1];
        rest = rest.slice(labelMatch[0].length);
      }
      const to = parseEndpoint(rest.trimStart());
      if (!to || to.rest.trim() !== "") continue;
      return {
        kind: "edge",
        from: { ...from },
        to: { ...to },
        arrow,
        label,
      };
    }
    if (after === "") {
      return { kind: "node", id: from.id, shape: from.shape, label: from.label };
    }
  }
  return null;
}

/** Serialize one recognized entry (the line core handles raw/blank/comment). */
function renderEndpoint({ id, shape, label }) {
  if (!shape || label == null) return id;
  const pair = BRACKETS.find(([, , s]) => s === shape) ?? ["[", "]", "rect"];
  return `${id}${pair[0]}${label}${pair[1]}`;
}

function renderExpandedEndpoint({ id, shape, label }) {
  const shapeName = SHAPES[shape] ? shape : "rect";
  return `${id}@{ shape: ${shapeName}, label: ${JSON.stringify(label ?? id)} }`;
}

function renderNode(entry) {
  if (
    entry.syntax === "expanded" ||
    (entry.shape && !BRACKETS.some(([, , shape]) => shape === entry.shape))
  ) {
    return renderExpandedEndpoint(entry);
  }
  return renderEndpoint(entry);
}

function renderEdgeLabel(arrow, label) {
  return label ? `${arrow}|${label}|` : arrow;
}

function render(entry) {
  const pad = entry.raw.slice(0, entry.indent);
  switch (entry.kind) {
    case "header":
      return `${pad}${entry.keyword} ${entry.rest}`;
    case "node":
      return `${pad}${renderNode(entry)}`;
    case "edge":
      return `${pad}${renderEndpoint(entry.from)} ${renderEdgeLabel(entry.arrow, entry.label)} ${renderEndpoint(entry.to)}`;
    default:
      return entry.raw;
  }
}

/** Stable element id for an edge: `${from}--${to}`. */
function edgeIdOf(entry) {
  return `${entry.from.id}--${entry.to.id}`;
}

/** Split an element id into an edge's endpoints, or `null` for a node id. */
function splitEdgeId(id) {
  const cut = String(id).lastIndexOf("--");
  if (cut <= 0) return null;
  return { from: id.slice(0, cut), to: id.slice(cut + 2) };
}

/**
 * Parse a flowchart document into its elements for overlay binding.
 * @param {string} text
 * @returns {{ direction: string | null, nodes: object[], edges: object[], elements: object[] }}
 */
function parse(text) {
  const entries = parseLines(text, parseLine);
  const header = entries.find((entry) => entry.kind === "header");
  const direction = header ? header.rest.split(/\s+/)[0] ?? null : null;

  const nodes = new Map();
  const edges = new Map();
  const elements = [];

  const upsertNode = (endpoint, index) => {
    const existing = nodes.get(endpoint.id);
    if (existing) {
      // Explicit declarations override endpoint references; among references,
      // the first non-null shape and label win.
      const explicit = endpoint.kind === "node";
      if (endpoint.shape && (explicit || existing.shape === null)) existing.shape = endpoint.shape;
      if (endpoint.label != null && (explicit || existing.label === null)) existing.label = endpoint.label;
      if (endpoint.syntax) existing.syntax = endpoint.syntax;
      if (explicit) existing.declared = true;
      return;
    }
    const node = {
      id: endpoint.id,
      kind: "node",
      shape: endpoint.shape ?? null,
      label: endpoint.label ?? null,
      syntax: endpoint.syntax ?? null,
      declared: endpoint.kind === "node",
      line: index,
    };
    nodes.set(endpoint.id, node);
    elements.push(node);
  };

  for (const entry of entries) {
    if (entry.kind === "edge") {
      upsertNode(entry.from, entry.index);
      upsertNode(entry.to, entry.index);
      const id = edgeIdOf(entry);
      const existing = edges.get(id);
      if (existing) {
        if (existing.label === null && entry.label) existing.label = entry.label;
      } else {
        const edge = {
          id,
          kind: "edge",
          from: entry.from.id,
          to: entry.to.id,
          arrow: entry.arrow,
          label: entry.label ?? null,
          line: entry.index,
        };
        edges.set(id, edge);
        elements.push(edge);
      }
    } else if (entry.kind === "node") {
      upsertNode(entry, entry.index);
    }
  }

  return { direction, nodes: [...nodes.values()], edges: [...edges.values()], elements };
}

/** Build a synthesized line entry (for added nodes/edges). */
function synthEntry(index, content, fields) {
  const pad = "  ";
  const raw = `${pad}${content}`;
  return { index, raw, trimmed: content, indent: pad.length, blank: false, ...fields };
}

/** Next free `N{n}` id. */
function generateNodeId(entries) {
  const taken = new Set(
    parseEntries(entries).map((entry) => entry.id)
  );
  let n = 1;
  while (taken.has(`N${n}`)) n++;
  return `N${n}`;
}

function parseEntries(entries) {
  const ids = new Map();
  for (const entry of entries) {
    if (entry.kind === "node") ids.set(entry.id, entry);
    if (entry.kind === "edge") {
      for (const endpoint of [entry.from, entry.to]) {
        if (!ids.has(endpoint.id)) ids.set(endpoint.id, endpoint);
      }
    }
  }
  return [...ids.values()];
}

/** Suffix a duplicate id (`A` → `A2` → `A3` …) until it is free. */
function uniquifyId(id, entries) {
  const taken = new Set(parseEntries(entries).map((entry) => entry.id));
  if (!taken.has(id)) return id;
  let n = 2;
  while (taken.has(`${id}${n}`)) n++;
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
  const entries = parseLines(text, parseLine);
  let next = [...entries];
  let changed = false;

  switch (op.op) {
    case "addNode": {
      if (String(text ?? "").trim() === "") {
        next = [{
          index: 0,
          raw: "flowchart TD",
          trimmed: "flowchart TD",
          indent: 0,
          blank: false,
          kind: "header",
          keyword: "flowchart",
          rest: "TD",
        }];
      }
      let id = op.id ?? generateNodeId(entries);
      id = uniquifyId(id, entries);
      const shape = op.shape ?? null;
      const label = op.label ?? null;
      const syntax = op.syntax === "expanded" || (
        shape && !BRACKETS.some(([, , supported]) => supported === shape)
      ) ? "expanded" : null;
      const node = { id, shape, label, syntax };
      next = insertAfter(
        next,
        next.length - 1,
        synthEntry(next.length, renderNode(node), {
          kind: "node",
          id,
          shape,
          label,
          syntax,
        })
      );
      changed = true;
      break;
    }

    case "addEdge":
    case "connect": {
      const { from, to } = op;
      const label = op.label ?? null;
      if (!from || !to || from === to) break;
      const exists = next.some(
        (entry) =>
          entry.kind === "edge" &&
          entry.from.id === from &&
          entry.to.id === to &&
          (entry.label ?? null) === label
      );
      if (exists) break; // no-op
      next = insertAfter(
        next,
        next.length - 1,
        synthEntry(
          next.length,
          `${from} ${renderEdgeLabel("-->", label)} ${to}`,
          { kind: "edge", from: { id: from, shape: null, label: null }, to: { id: to, shape: null, label: null }, arrow: "-->", label }
        )
      );
      changed = true;
      break;
    }

    case "remove":
    case "deleteNode":
    case "deleteEdge": {
      const id = op.id;
      if (!id) break;
      const isEdge =
        op.op === "deleteEdge" ||
        next.some(
          (entry) => entry.kind === "edge" && edgeIdOf(entry) === id
        );
      next = next.flatMap((entry) => {
        if (entry.kind === "edge") {
          const matches =
            isEdge
              ? edgeIdOf(entry) === id
              : entry.from.id === id || entry.to.id === id;
          if (!matches) return entry;
          if (isEdge) {
            // Keep endpoint declarations; drop the statement otherwise.
            const declared = [entry.from, entry.to].filter(
              (endpoint) => endpoint.shape || endpoint.label != null
            );
            if (declared.length === 0) {
              changed = true;
              return null;
            }
            changed = true;
            return declared.map((endpoint) => ({
              ...entry,
              kind: "node",
              id: endpoint.id,
              shape: endpoint.shape ?? null,
              label: endpoint.label ?? null,
            }));
          }
          // Removing a node: keep the other endpoint if it was declared
          // on this line; drop the line when it was just a reference.
          for (const endpoint of [entry.from, entry.to]) {
            if (endpoint.id !== id) {
              if (endpoint.shape || endpoint.label != null) {
                changed = true;
                return {
                  ...entry,
                  kind: "node",
                  id: endpoint.id,
                  shape: endpoint.shape ?? null,
                  label: endpoint.label ?? null,
                };
              }
            }
          }
          changed = true;
          return null;
        }
        if (entry.kind === "node" && entry.id === id) {
          changed = true;
          return null;
        }
        return entry;
      }).filter(Boolean);
      break;
    }

    case "setLabel": {
      const id = op.id;
      const label = op.label ?? "";
      if (!id) break;
      const edgeTarget = splitEdgeId(id);
      const isEdge =
        edgeTarget &&
        next.some(
          (entry) =>
            entry.kind === "edge" &&
            entry.from.id === edgeTarget.from &&
            entry.to.id === edgeTarget.to
        );
      next = next.map((entry) => {
        if (entry.kind === "edge") {
          if (isEdge && entry.from.id === edgeTarget.from && entry.to.id === edgeTarget.to) {
            changed = true;
            return { ...entry, label };
          }
          // A node label: rewrite every declaration of that id.
          const hit = entry.from.id === id || entry.to.id === id;
          if (!hit) return entry;
          changed = true;
          return {
            ...entry,
            from:
              entry.from.id === id ? { ...entry.from, label } : entry.from,
            to: entry.to.id === id ? { ...entry.to, label } : entry.to,
          };
        }
        if (entry.kind === "node" && entry.id === id) {
          changed = true;
          return { ...entry, label };
        }
        return entry;
      });
      break;
    }

    case "setArrow": {
      const target = splitEdgeId(op.id);
      const arrow = String(op.arrow ?? "");
      if (!target || !ARROWS.includes(arrow)) break;
      next = next.map((entry) => {
        if (
          entry.kind !== "edge" ||
          entry.from.id !== target.from ||
          entry.to.id !== target.to
        ) return entry;
        changed = true;
        return { ...entry, arrow };
      });
      break;
    }

    case "setShape": {
      const id = op.id;
      const shape = op.shape ?? "rect";
      if (!id || !SHAPES[shape]) break;
      const usesExpandedSyntax = !BRACKETS.some(([, , supported]) => supported === shape);
      const hasDeclaration = next.some((entry) => entry.kind === "node" && entry.id === id);
      const declarationLabel = next.find((entry) => entry.kind === "node" && entry.id === id)?.label;
      const endpointLabel = next
        .filter((entry) => entry.kind === "edge")
        .flatMap((entry) => [entry.from, entry.to])
        .find((candidate) => candidate.id === id)?.label;
      const label = declarationLabel ?? endpointLabel ?? id;

      if (usesExpandedSyntax && !hasDeclaration) {
        const node = { id, shape, label, syntax: "expanded" };
        next = next.map((entry) => {
          if (entry.kind !== "edge") return entry;
          return {
            ...entry,
            from: entry.from.id === id ? { ...entry.from, shape: null, label: null } : entry.from,
            to: entry.to.id === id ? { ...entry.to, shape: null, label: null } : entry.to,
          };
        });
        next.push(synthEntry(next.length, renderNode(node), {
          kind: "node",
          id,
          shape,
          label,
          syntax: "expanded",
        }));
        changed = true;
        break;
      }

      next = next.map((entry) => {
        if (entry.kind === "node" && entry.id === id) {
          changed = true;
          return {
            ...entry,
            shape,
            ...(usesExpandedSyntax ? { syntax: "expanded", label: entry.label ?? label } : {}),
          };
        }
        if (entry.kind === "edge") {
          const hit = entry.from.id === id || entry.to.id === id;
          if (!hit) return entry;
          changed = true;
          return {
            ...entry,
            from: entry.from.id === id
              ? { ...entry.from, shape: usesExpandedSyntax ? null : shape, label: usesExpandedSyntax ? null : entry.from.label }
              : entry.from,
            to: entry.to.id === id
              ? { ...entry.to, shape: usesExpandedSyntax ? null : shape, label: usesExpandedSyntax ? null : entry.to.label }
              : entry.to,
          };
        }
        return entry;
      });
      break;
    }

    case "setDirection": {
      const direction = op.direction;
      if (!direction) break;
      next = next.map((entry) => {
        if (entry.kind !== "header") return entry;
        const parts = entry.rest.split(/\s+/);
        const suffix = parts.slice(1).join(" ");
        changed = true;
        return { ...entry, rest: suffix ? `${direction} ${suffix}` : direction };
      });
      break;
    }

    case "setProperty": {
      if (op.key === "label") return apply(text, { ...op, op: "setLabel", label: op.value });
      if (op.key === "arrow") return apply(text, { ...op, op: "setArrow", arrow: op.value });
      if (op.key === "shape") return apply(text, { ...op, op: "setShape", shape: op.value });
      if (op.key === "direction") return apply(text, { ...op, op: "setDirection", direction: op.value });
      break;
    }

    case "addOperation": {

      if (op.kind !== "subDiagram") throw new Error(`flowchart adapter: unknown addOperation kind "${op.kind}"`);

      const name = op.name != null && String(op.name).trim() !== "" ? String(op.name).trim() : "";

      next = appendSubDiagramReference(next, name);

      changed = true;

      break;

    }

    case "setSubDiagramName": {
      // Rewrite the reference in place: the clicked line when the caller
      // passes an index, otherwise every line with the old name.
      const nextRefs = setSubDiagramName(next, op.name, op.newName, op.index ?? null);
      if (nextRefs.some((entry, i) => entry !== next[i])) {
        next = nextRefs;
        changed = true;
      }
      break;
    }


    default:
      throw new Error(`flowchart adapter: unknown op "${op.op}"`);
  }

  if (!changed) return text;
  const joined = joinLines(next, render);
  return hasTrailingNewline(text) ? joined + "\n" : joined;
}

/** Palette items offered on the left rail for flowcharts. */
function palette() {
  return [
    ...FLOWCHART_SHAPES.map(([shape, label]) => ({
      op: "addNode",
      label,
      icon: shape,
      args: { shape, label: "Node", syntax: "expanded" },
    })),
    { op: "addOperation", kind: "subDiagram", label: "Sub-diagram" },
  ];
}

/**
 * Property schema for a selected element.
 * @param {{ id: string, kind: "node" | "edge" } | null} element
 * @returns {Array<{ key: string, label: string, kind: "text" | "select", options?: string[] }>}
 */
function properties(element) {
  if (!element) return [];
  if (element.kind === "edge") {
    return [
      { key: "label", label: "Label", kind: "text" },
      { key: "arrow", label: "Arrow", kind: "select", options: [...ARROWS] },
    ];
  }
  return [
    { key: "label", label: "Label", kind: "text" },
    {
      key: "shape",
      label: "Shape",
      kind: "select",
      options: Object.keys(SHAPES),
    },
  ];
}

/**
 * Find the rendered DOM element for an element id.
 * @param {SVGElement} svg the rendered diagram svg
 * @param {string} id a node id, or an edge id (`from--to`)
 * @returns {SVGElement | null}
 */
function locate(svg, id) {
  if (!svg) return null;
  const edgeTarget = splitEdgeId(id);
  if (edgeTarget) {
    const diagramId = svg.id ? `${escapeRegExp(svg.id)}-` : "";
    const pattern = new RegExp(
      `^${diagramId}L_${escapeRegExp(edgeTarget.from)}_${escapeRegExp(edgeTarget.to)}_\\d+$`
    );
    for (const path of svg.querySelectorAll("path")) {
      if (pattern.test(path.getAttribute("id") ?? "")) return path;
    }
    return null;
  }
  const diagramId = svg.id ? `${escapeRegExp(svg.id)}-` : "";
  const pattern = new RegExp(`^${diagramId}flowchart-${escapeRegExp(id)}-\\d+$`);
  for (const g of svg.querySelectorAll("g")) {
    if (pattern.test(g.getAttribute("id") ?? "")) return g;
  }
  return null;
}

export const flowchartAdapter = {
  type: "flowchart",
  parseLine,
  renderLine: render,
  parse,
  apply,
  palette,
  properties,
  locate,
};
