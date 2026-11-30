// State adapter (task 16).
//
// State diagrams are line-structured, so this adapter builds on the shared
// line core: `parseLine` recognizes the lines it manipulates (states,
// transitions, notes, composite blocks, direction) and everything else
// round-trips as `raw` — classDef, style, click, accTitle, fork/join/choice,
// and any future syntax survive every operation byte-for-byte.
//
// Rendered-SVG contract (verified against the mermaid 12.3.0 build source
// and its live parser):
//   states      → <g id="{svgId}-state-{id}-{n}">   (stateDomId; a `[*]` endpoint
//                 resolves to `root_start` / `root_end`, or `{parent}_start|end`
//                 inside a composite)
//   transitions → <path id="{diagramId}-edge{N}" data-id="edge{N}">
//                 N comes from a single shared counter: it advances per
//                 transition and per note block, so transition ids are
//                 positional (like sequence messages) rather than named.
// `locate` matches states by the domId pattern and transitions by their
// exact `edge{N}` data-id; real-browser verification is task 19.

import {
  parseLines,
  joinLines,
  hasTrailingNewline,
  appendSubDiagramReference,
  setSubDiagramName,
} from "./line.js";

const STAR = "[*]";

// A state name: identifier characters, optionally dotted. The real lexer
// accepts more, but this safe subset keeps everything else raw.
const NAME = "[A-Za-z_][\\w.]*";
// Non-capturing on purpose: callers wrap this in their own group.
const NAME_ALT = `(?:${NAME}|\\[\\*\\])`;

// The two arrow forms the 12.3 parser accepts (verified: `->>`, `--x`,
// `--o`, `--->` all fail). Longest first for the alternation.
const ARROWS = ["-->>", "-->"];

const ARROW_ALT = ARROWS.map(escapeRegExp).join("|");

// `from <arrow> to : label` — endpoints may be `[*]`, the label may not.
const RELATION_RE = new RegExp(
  `^(${NAME_ALT})\\s*(${ARROW_ALT})\\s*(${NAME_ALT})(?:\\s*:\\s*([^;#{}]+?))?\\s*$`
);

// `Note (left|right) of <state>: text`
const NOTE_RE = new RegExp(
  `^note\\s+(left of|right of)\\s+(${NAME})\\s*:\\s*([^;#]+?)\\s*$`,
  "i"
);

// Composite openers: `state C {`, `state C : title {`, `C {`, `C : title {`.
const COMPOSITE_RE = new RegExp(`^state\\s+(${NAME})\\s*(?::\\s*([^;#{}]+?))?\\s*(\\{)?\\s*$`);
const STATE_RE = new RegExp(`^(${NAME})\\s*(?::\\s*([^;#{}]+?))?\\s*(\\{)?\\s*$`);

// Statement keywords that begin other statement kinds. Guarded before the
// bare-state pattern so `accTitle: x` etc. stay raw instead of being
// misread as a state with a description.
const RESERVED_RE =
  /^(accTitle|accDescr|scale|click|classDef|style|class|default|direction|note|hide)\b/i;

/** Escape a string for use inside a RegExp. */
function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Adapter line parser. Returns entry fields, or `null` for a line it does
 * not recognize (carried through as raw by the line core).
 * @param {string} trimmed the trimmed line
 * @returns {object | null}
 */
function parseLine(trimmed) {
  const line = String(trimmed);

  if (/^stateDiagram(?:-v2)?\s*$/.test(line)) {
    return { kind: "header", header: line };
  }

  const direction = line.match(/^direction\s+(TB|BT|LR|RL)\s*$/i);
  if (direction) {
    return { kind: "direction", direction: direction[1].toUpperCase() };
  }

  const relationship = line.match(RELATION_RE);
  if (relationship) {
    return {
      kind: "relationship",
      from: relationship[1],
      arrow: relationship[2],
      to: relationship[3],
      label: relationship[4]?.trim() ?? null,
    };
  }

  if (/^\}\s*$/.test(line)) {
    return { kind: "compositeEnd" };
  }

  const note = line.match(NOTE_RE);
  if (note) {
    return {
      kind: "note",
      state: note[2],
      position: note[1].toLowerCase(),
      text: note[3].trim(),
    };
  }

  if (line === STAR) {
    return { kind: "state", id: STAR, star: true, descr: null, block: false };
  }

  const composite = line.match(COMPOSITE_RE);
  if (composite) {
    return {
      kind: "state",
      id: composite[1],
      star: false,
      descr: composite[2]?.trim() ?? null,
      block: Boolean(composite[3]),
    };
  }

  if (RESERVED_RE.test(line)) {
    return null;
  }

  const state = line.match(STATE_RE);
  if (state) {
    return {
      kind: "state",
      id: state[1],
      star: false,
      descr: state[2]?.trim() ?? null,
      block: Boolean(state[3]),
    };
  }

  return null;
}

/** Canonical serialization of a recognized entry (the line core handles raw/blank/comment). */
function render(entry) {
  const pad = entry.raw.slice(0, entry.indent);
  switch (entry.kind) {
    case "header":
      return pad + entry.header;
    case "direction":
      return `${pad}direction ${entry.direction}`;
    case "compositeEnd":
      return `${pad}}`;
    case "state":
      if (entry.star) return `${pad}${STAR}`;
      const body = `${entry.id}${entry.descr != null ? ` : ${entry.descr}` : ""}`;
      return entry.block ? `${pad}state ${body} {` : `${pad}${body}`;
    case "relationship":
      return `${pad}${entry.from} ${entry.arrow} ${entry.to}${entry.label ? `: ${entry.label}` : ""}`;
    case "note":
      return `${pad}Note ${entry.position} ${entry.state}: ${entry.text}`;
    default:
      return entry.raw;
  }
}

/**
 * How many shared-counter units an entry consumes in the real db. Only
 * transitions and notes advance the counter that feeds the `edge{N}` ids;
 * a `raw` line contributes one unit per `;`-segment that is a transition
 * or a note (mirrors the real parser, where `;` does not separate).
 * @param {object} entry
 * @returns {number}
 */
function counterUnits(entry) {
  switch (entry.kind) {
    case "relationship":
      return 1;
    case "note":
      return 1;
    case "raw": {
      let units = 0;
      for (const segment of entry.raw.split(";")) {
        const seg = segment.trim();
        if (!seg) continue;
        if (seg.match(RELATION_RE) || seg.match(NOTE_RE)) units += 1;
      }
      return units;
    }
    default:
      return 0;
  }
}

/**
 * Stateful second pass: resolves `[*]` endpoints against their enclosing
 * composite (like the real db's docTranslator) and stamps each transition
 * with its positional `edge{N}` index from the shared counter.
 * @param {Array<object>} entries
 * @returns {Array<object>} new entry objects
 */
function resolveEntries(entries) {
  const stack = [];
  let counter = 0;
  return entries.map((entry) => {
    const parent = stack.length > 0 ? stack[stack.length - 1] : "root";
    const out = { ...entry };
    if (entry.kind === "state") {
      out.resolvedId = entry.star ? `${parent}_start` : entry.id;
      if (entry.block) stack.push(out.resolvedId);
    } else if (entry.kind === "compositeEnd") {
      if (stack.length > 0) stack.pop();
    } else if (entry.kind === "relationship") {
      out.fromResolved = entry.from === STAR ? `${parent}_start` : entry.from;
      out.toResolved = entry.to === STAR ? `${parent}_end` : entry.to;
      out.edgeIndex = counter;
    }
    counter += counterUnits(entry);
    return out;
  });
}

/**
 * Parse a state diagram into its elements for overlay binding.
 * @param {string} text
 * @returns {{
 *   header: string | null, direction: string | null,
 *   states: object[], transitions: object[], elements: object[],
 * }}
 */
function parse(text) {
  const entries = resolveEntries(parseLines(text, parseLine));
  const headerEntry = entries.find((entry) => entry.kind === "header");
  const directionEntry = entries.find((entry) => entry.kind === "direction");

  const stateMap = new Map();
  const transitions = [];
  const elements = [];

  const upsertState = (id, entry, shape = null) => {
    const existing = stateMap.get(id);
    if (existing) return existing;
    const state = {
      id,
      kind: "state",
      label: entry ? (entry.star ? null : entry.descr ?? id) : shape ? null : id,
      shape: shape ?? "state",
      composite: Boolean(entry?.block),
      description: entry?.descr ?? null,
      line: entry?.index ?? null,
    };
    stateMap.set(id, state);
    elements.push(state);
    return state;
  };

  for (const entry of entries) {
    switch (entry.kind) {
      case "state":
        upsertState(entry.resolvedId, entry, entry.star ? "start" : entry.block ? "composite" : null);
        break;
      case "relationship": {
        upsertState(entry.fromResolved, null, entry.from === STAR ? "start" : null);
        upsertState(entry.toResolved, null, entry.to === STAR ? "end" : null);
        const transition = {
          id: `edge${entry.edgeIndex}`,
          kind: "transition",
          from: entry.fromResolved,
          to: entry.toResolved,
          arrow: entry.arrow,
          label: entry.label ?? null,
          line: entry.index,
        };
        transitions.push(transition);
        elements.push(transition);
        break;
      }
      default:
        break;
    }
  }

  return {
    header: headerEntry?.header ?? null,
    direction: directionEntry?.direction ?? null,
    states: [...stateMap.values()],
    transitions,
    elements,
  };
}

/** Build a synthesized line entry from a full line of content. */
function synthEntry(content, fields) {
  const pad = content.match(/^\s*/)[0];
  return {
    index: -1,
    raw: content,
    trimmed: content.trim(),
    indent: pad.length,
    blank: false,
    ...fields,
  };
}

/** Every state id mentioned in the diagram (declared or referenced). */
function allStateIds(entries) {
  const ids = new Set();
  for (const entry of entries) {
    if (entry.kind === "state" && entry.resolvedId) ids.add(entry.resolvedId);
    else if (entry.kind === "relationship") {
      ids.add(entry.fromResolved);
      ids.add(entry.toResolved);
    }
  }
  return ids;
}

/** Next free `S{n}` id. */
function generateStateId(entries) {
  const taken = allStateIds(entries);
  let n = 1;
  while (taken.has(`S${n}`)) n++;
  return `S${n}`;
}

/** Suffix a duplicate id (`S1` → `S12` → `S13` …) until it is free. */
function uniquifyStateId(id, entries) {
  const taken = allStateIds(entries);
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
  const entries = resolveEntries(parseLines(text, parseLine));
  let next = [...entries];
  let changed = false;

  switch (op.op) {
    case "setDirection": {
      const direction = String(op.direction ?? "").toUpperCase();
      if (!["TB", "BT", "LR", "RL"].includes(direction)) break;
      const index = next.findIndex((entry) => entry.kind === "direction");
      if (index >= 0) {
        if (next[index].direction === direction) break;
        next[index] = { ...next[index], direction };
      } else {
        const headerIndex = next.findIndex((entry) => entry.kind === "header");
        const insertAt = headerIndex >= 0 ? headerIndex + 1 : 0;
        next.splice(insertAt, 0, synthEntry(`  direction ${direction}`, { kind: "direction", direction }));
      }
      changed = true;
      break;
    }

    case "addState": {
      const id = uniquifyStateId(op.id ?? generateStateId(entries), entries);
      const descr = op.descr ?? null;
      const content = `  ${id}${descr != null ? ` : ${descr}` : ""}`;
      next = [...next, synthEntry(content, { kind: "state", id, star: false, descr, block: false })];
      changed = true;
      break;
    }

    case "addTransition":
    case "connect": {
      const { from, to } = op;
      if (!from || !to || from === to) break;
      const arrow = op.arrow ?? "-->";
      const label = op.label ?? null;
      const exists = next.some(
        (entry) =>
          entry.kind === "relationship" &&
          entry.from === from &&
          entry.to === to &&
          entry.arrow === arrow &&
          (entry.label ?? null) === label
      );
      if (exists) break; // no-op
      const content = `  ${from} ${arrow} ${to}${label != null ? `: ${label}` : ""}`;
      next = [
        ...next,
        synthEntry(content, { kind: "relationship", from, to, arrow, label }),
      ];
      changed = true;
      break;
    }

    case "remove": {
      const id = op.id;
      if (!id) break;

      if (/^edge\d+$/.test(id)) {
        const index = Number(id.slice("edge".length));
        const before = next.length;
        next = next.filter(
          (entry) => !(entry.kind === "relationship" && entry.edgeIndex === index)
        );
        if (next.length !== before) changed = true;
        break;
      }

      // Removing a state: drop its declaration (and its member block when
      // composite) plus every transition that references it.
      const before = next.length;
      let depth = 0;
      let removing = false;
      next = next
        .flatMap((entry) => {
          if (removing) {
            if (entry.kind === "state" && entry.block) depth += 1;
            else if (entry.kind === "compositeEnd") {
              depth -= 1;
              if (depth <= 0) removing = false;
            }
            return null;
          }
          if (entry.kind === "state" && entry.resolvedId === id && entry.block) {
            depth = 0;
            removing = true;
            return null;
          }
          if (entry.kind === "state" && entry.resolvedId === id) return null;
          if (
            entry.kind === "relationship" &&
            (entry.fromResolved === id || entry.toResolved === id)
          ) {
            return null;
          }
          return entry;
        })
        .filter((entry) => entry !== null);
      if (next.length !== before) changed = true;
      break;
    }

    case "setTransitionLabel": {
      const index = /^edge(\d+)$/.exec(op.id ?? "")?.[1];
      if (index == null) break;
      next = next.map((entry) => {
        if (entry.kind !== "relationship" || entry.edgeIndex !== Number(index)) return entry;
        changed = true;
        return { ...entry, label: op.value ? op.value : null };
      });
      break;
    }

    case "setProperty": {
      const { id, key, value } = op;
      if (!id) break;

      if (/^edge\d+$/.test(id) && (key === "label" || key === "arrow")) {
        const index = Number(id.slice("edge".length));
        next = next.map((entry) => {
          if (entry.kind !== "relationship" || entry.edgeIndex !== index) return entry;
          changed = true;
          if (key === "label") return { ...entry, label: value ? value : null };
          return { ...entry, arrow: value };
        });
        break;
      }

      if (key === "description") {
        if (!next.some((entry) => entry.kind === "state" && entry.resolvedId === id)) break;
        next = next.map((entry) => {
          if (entry.kind !== "state" || entry.resolvedId !== id) return entry;
          changed = true;
          return { ...entry, descr: value ? value : null };
        });
        break;
      }
      break;
    }

    case "addOperation": {

      if (op.kind !== "subDiagram") throw new Error(`state adapter: unknown addOperation kind "${op.kind}"`);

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
      throw new Error(`state adapter: unknown op "${op.op}"`);
  }

  if (!changed) return text;
  const joined = joinLines(next, render);
  return hasTrailingNewline(text) ? joined + "\n" : joined;
}

/** Palette items offered on the left rail for state diagrams. */
function palette() {
  return [
    { op: "addState", label: "State" },
    { op: "addTransition", label: "Transition" },
    { op: "addOperation", kind: "subDiagram", label: "Sub-diagram" },
  ];
}

/**
 * Property schema for a selected element.
 * @param {{ id: string, kind: "state" | "transition" } | null} element
 * @returns {Array<{ key: string, label: string, kind: string, options?: string[] }>}
 */
function properties(element) {
  if (!element) return [];
  if (element.kind === "transition") {
    return [
      { key: "label", label: "Label", kind: "text" },
      // Display order: the common `-->` first (ARROWS is longest-first for the regex).
      { key: "arrow", label: "Arrow", kind: "select", options: [...ARROWS].sort() },
    ];
  }
  return [{ key: "description", label: "Description", kind: "text" }];
}

/**
 * Find the rendered DOM element for an element id.
 * @param {SVGElement} svg the rendered diagram svg
 * @param {string} id a state id (incl. resolved `*_start` / `*_end`), or a transition id (`edge{N}`)
 * @returns {SVGElement | null}
 */
function locate(svg, id) {
  if (!svg || typeof id !== "string") return null;

  if (/^edge\d+$/.test(id)) {
    for (const path of svg.querySelectorAll("path")) {
      if (path.getAttribute("data-id") === id) return path;
    }
    // Fallback when the data-id attribute is absent: the path's own id.
    const diagramId = svg.id ? `${escapeRegExp(svg.id)}-` : "";
    const pattern = new RegExp(`^${diagramId}${escapeRegExp(id)}$`);
    for (const path of svg.querySelectorAll("path")) {
      if (pattern.test(path.getAttribute("id") ?? "")) return path;
    }
    return null;
  }

  const diagramId = svg.id ? `${escapeRegExp(svg.id)}-` : "";
  const pattern = new RegExp(`^${diagramId}state-${escapeRegExp(id)}-\\d+$`);
  for (const g of svg.querySelectorAll("g")) {
    if (pattern.test(g.getAttribute("id") ?? "")) return g;
  }
  return null;
}

export const stateAdapter = {
  type: "state",
  parseLine,
  renderLine: render,
  parse,
  apply,
  palette,
  properties,
  locate,
};
