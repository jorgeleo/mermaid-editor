// ER (entity-relationship) adapter (task 17).
//
// ER diagrams are line-structured: each line declares one entity (optionally
// opening a braced attribute block) or one relationship. The adapter builds
// on the shared line core and tracks block state in `parse`/`apply` to group
// attribute lines into their entity. Everything it does not recognize
// (classDef, class, style, subgraph, accTitle, accDescr, `#` lines,
// single-line braced entities, quoted names, `..` relationships, role-less
// relationships, `;` — none of which the ER lexer supports as written —)
// round-trips byte-for-byte as `raw`.
//
// Rendered-SVG contract (verified against the mermaid 12.3.0 build source
// and its live parser):
//   entities      → <g id="{diagramId}-entity-{name}-{n}">   (ErDB stamps
//                   the db id `entity-{name}-{n}`; `render()` prefixes the
//                   diagram id onto domId)
//   relationships → <path id="{diagramId}-id_entity-{A}-{n}_entity-{B}-{n}_{c}"
//                   data-et="edge" data-id="id_entity-{A}-{n}_entity-{B}-{n}_{c}">
//                   (getEdgeId with prefix "id")
// `locate` matches by those patterns with the trailing counters as wildcards
// (first match wins, like the class adapter); real-browser verification is
// task 19.
//
// Syntax facts verified against the real 12.3.0 parser:
//   - a relationship is exactly `A <card> -- <card> B : role` — the role is
//     required, and only `--` parses (`..` fails in this build);
//   - cardinalities: the seven crow's-foot symbols (`o}` does not exist in
//     the lexer) plus the text forms (`one`, `many`, `zero or more`, …) and
//     `1`, `1+`, `0+` (a bare `0` fails);
//   - `;` is NOT a statement separator in ER (the lexer never emits SEMI);
//   - reserved keywords (`class`, `style`, …) and cardinality words cannot
//     be entity names.

import {
  parseLines,
  joinLines,
  hasTrailingNewline,
  attachDiagramLinks,
  removeDiagramLink,
  renameDiagramLink,
  setDiagramLink,
} from "./line.js";

// An entity name: identifier characters, optionally dotted. The real lexer
// accepts more (unicode, punctuation), but this safe subset keeps everything
// else raw.
const NAME = "[A-Za-z_][\\w.]*";

// Cardinality forms, longest first so the regex alternation prefers them.
// Crow's-foot symbols: `||` (only one), `|o`/`o|` (zero or one),
// `}|`/`|{` (one or more), `}o`/`o{` (zero or more) — `o}` has no lexer rule.
export const CARDINALITIES = [
  "||",
  "|o",
  "o|",
  "}o",
  "o{",
  "}|" ,
  "|{",
  "one",
  "only one",
  "many",
  "many(0)",
  "many(1)",
  "zero or one",
  "zero or more",
  "zero or many",
  "one or zero",
  "one or more",
  "one or many",
  "1",
  "1+",
  "0+",
];

/** Escape a string for use inside a RegExp. */
function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Regex alternation for one cardinality, with the same boundary guards the
 * real lexer uses: word forms need a trailing boundary, `1` must not be part
 * of a longer number, symbols are unguarded (they cannot clash with names).
 */
function cardinalityAlt() {
  return CARDINALITIES.map((card) => {
    const escaped = escapeRegExp(card);
    if (/^[a-z]/.test(card)) return `${escaped}(?![\\w(])`;
    if (/^\d/.test(card) && card === "1") return `1(?=\\D|$)`;
    if (/^\d/.test(card)) return escaped; // `1+`, `0+`
    return escaped;
  }).join("|");
}

const CARD = cardinalityAlt();

// `A <card> -- <card> B : role` — `--` is the only relType that parses.
const RELATIONSHIP_RE = new RegExp(
  `^(${NAME})\\s*(${CARD})\\s*--\\s*(${CARD})\\s*(${NAME})\\s*:\\s*([^:#]+?)\\s*$`
);

// An entity declaration: bare, or opening a braced attribute block.
const ENTITY_RE = new RegExp(`^(${NAME})(\\s*\\{)?\\s*$`);

// The keywords the real ER lexer treats specially, plus the cardinality
// words that would be lexed as cardinality tokens instead of names.
const RESERVED_ENTITY = /^(class|style|classDef|subgraph|end|direction|one|many)$/i;

/**
 * Adapter line parser. Returns entry fields, or `null` for a line it does
 * not recognize (carried through as raw by the line core).
 * @param {string} trimmed the trimmed line
 * @returns {object | null}
 */
function parseLine(trimmed) {
  const line = String(trimmed);

  if (/^erDiagram\s*$/i.test(line)) {
    return { kind: "header", header: line };
  }

  const direction = line.match(/^direction\s+(TB|BT|LR|RL)\s*$/i);
  if (direction) {
    return { kind: "direction", direction: direction[1].toUpperCase() };
  }

  const relationship = line.match(RELATIONSHIP_RE);
  if (relationship && !RESERVED_ENTITY.test(relationship[1]) && !RESERVED_ENTITY.test(relationship[4])) {
    return {
      kind: "relationship",
      from: relationship[1],
      cardA: relationship[2],
      cardB: relationship[3],
      to: relationship[4],
      label: relationship[5].trim(),
    };
  }

  if (/^\}\s*$/.test(line)) {
    return { kind: "entityEnd" };
  }

  const entity = line.match(ENTITY_RE);
  if (entity && !RESERVED_ENTITY.test(entity[1])) {
    return {
      kind: "entity",
      id: entity[1],
      block: Boolean(entity[2]),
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
    case "entity":
      return `${pad}${entry.id}${entry.block ? " {" : ""}`;
    case "entityEnd":
      return `${pad}}`;
    case "relationship":
      return `${pad}${entry.from} ${entry.cardA}--${entry.cardB} ${entry.to}${entry.label ? ` : ${entry.label}` : ""}`;
    default:
      return entry.raw;
  }
}

/** Stable element id for a relationship: `${from}--${to}`. */
function relationshipId(entry) {
  return `${entry.from}--${entry.to}`;
}

/** Split a relationship id into its endpoints, or `null` for an entity id. */
function splitRelationshipId(id) {
  const cut = String(id).lastIndexOf("--");
  if (cut <= 0) return null;
  return { from: id.slice(0, cut), to: id.slice(cut + 2) };
}

/** Every entity id mentioned in the diagram (declared or referenced). */
function allEntityIds(entries) {
  const ids = new Set();
  for (const entry of entries) {
    if (entry.kind === "entity") ids.add(entry.id);
    else if (entry.kind === "relationship") {
      ids.add(entry.from);
      ids.add(entry.to);
    }
  }
  return ids;
}

/** Next free `E{n}` id. */
function generateEntityId(entries) {
  const taken = allEntityIds(entries);
  let n = 1;
  while (taken.has(`E${n}`)) n++;
  return `E${n}`;
}

/** Suffix a duplicate id (`E1` → `E12` → `E13` …) until it is free. */
function uniquifyId(id, entries) {
  const taken = allEntityIds(entries);
  if (!taken.has(id)) return id;
  let n = 2;
  while (taken.has(`${id}${n}`)) n++;
  return `${id}${n}`;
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

/**
 * Parse an ER diagram into its elements for overlay binding.
 * @param {string} text
 * @returns {{
 *   header: string | null, direction: string | null,
 *   entities: object[], relationships: object[], elements: object[],
 * }}
 */
function parse(text) {
  const entries = parseLines(text, parseLine);
  const headerEntry = entries.find((entry) => entry.kind === "header");
  const directionEntry = entries.find((entry) => entry.kind === "direction");

  const entityMap = new Map();
  const relationships = [];
  const elements = [];
  let openEntityId = null;

  const upsertEntity = (id, entry) => {
    const existing = entityMap.get(id);
    if (existing) return existing;
    const entity = {
      id,
      kind: "entity",
      label: id,
      attributes: [],
      block: Boolean(entry?.block),
      declared: entry?.kind === "entity" || undefined,
      line: entry?.index ?? null,
    };
    entityMap.set(id, entity);
    elements.push(entity);
    return entity;
  };

  for (const entry of entries) {
    // Inside an open attribute block only `}` is structural; the ER block
    // lexer state treats everything else as attribute material.
    if (openEntityId) {
      if (entry.kind === "entityEnd") {
        openEntityId = null;
        continue;
      }
      const attr = entry.raw.trim();
      if (attr) upsertEntity(openEntityId, null).attributes.push(attr);
      continue;
    }

    switch (entry.kind) {
      case "entity":
        upsertEntity(entry.id, entry);
        openEntityId = entry.block ? entry.id : null;
        break;
      case "relationship": {
        const rel = {
          id: relationshipId(entry),
          kind: "relationship",
          from: entry.from,
          to: entry.to,
          cardA: entry.cardA,
          cardB: entry.cardB,
          label: entry.label,
          line: entry.index,
        };
        upsertEntity(entry.from, entry);
        upsertEntity(entry.to, entry);
        relationships.push(rel);
        elements.push(rel);
        break;
      }
      default:
        break;
    }
  }

  attachDiagramLinks(elements, entries);
  return {
    header: headerEntry?.header ?? null,
    direction: directionEntry?.direction ?? null,
    entities: [...entityMap.values()],
    relationships,
    elements,
  };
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
  const entries = parseLines(text, parseLine);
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

    case "addEntity": {
      const id = uniquifyId(op.id ?? generateEntityId(entries), entries);
      const attributes = op.attributes ?? [];
      const pad = "  ";
      const memPad = "    ";
      const additions = attributes.length
        ? [
            synthEntry(`${pad}${id} {`, { kind: "entity", id, block: true }),
            ...attributes.map((attr) => synthEntry(`${memPad}${attr}`, { kind: "raw", raw: `${memPad}${attr}` })),
            synthEntry(`${pad}}`, { kind: "entityEnd" }),
          ]
        : [synthEntry(`${pad}${id}`, { kind: "entity", id, block: false })];
      next = [...next, ...additions];
      changed = true;
      break;
    }

    case "addRelationship":
    case "connect": {
      const { from, to } = op;
      if (!from || !to || from === to) break;
      const cardA = op.cardA ?? "||";
      const cardB = op.cardB ?? "||";
      // The ER parser requires a role; default to something editable.
      const label = op.label ?? "role";
      const exists = next.some(
        (entry) =>
          entry.kind === "relationship" &&
          entry.from === from &&
          entry.to === to &&
          entry.cardA === cardA &&
          entry.cardB === cardB &&
          entry.label === label
      );
      if (exists) break; // no-op
      next = [
        ...next,
        synthEntry(`${"  "}${from} ${cardA}--${cardB} ${to}: ${label}`, {
          kind: "relationship",
          from,
          cardA,
          cardB,
          to,
          label,
        }),
      ];
      changed = true;
      break;
    }

    case "remove": {
      const id = op.id;
      if (!id) break;

      const relTarget = splitRelationshipId(id);
      if (relTarget) {
        const before = next.length;
        next = next.filter(
          (entry) =>
            !(
              entry.kind === "relationship" &&
              entry.from === relTarget.from &&
              entry.to === relTarget.to
            )
        );
        if (next.length !== before) changed = true;
        break;
      }

      // Removing an entity: drop its declaration (+ attribute block) and
      // every relationship that references it.
      let inBlock = false;
      next = next
        .flatMap((entry) => {
          if (inBlock) {
            if (entry.kind === "entityEnd") {
              inBlock = false;
              return null;
            }
            return null; // an attribute line of the removed entity
          }
          if (entry.kind === "entity" && entry.id === id) {
            if (entry.block) inBlock = true;
            return null;
          }
          if (
            entry.kind === "relationship" &&
            (entry.from === id || entry.to === id)
          ) {
            return null;
          }
          return entry;
        })
        .filter((entry) => entry !== null);
      next = removeDiagramLink(next, id);
      changed = true;
      break;
    }

    case "setCardinality":
    case "setProperty": {
      const { id, key, value } = op;
      if (!id) break;

      const relTarget = splitRelationshipId(id);
      if (relTarget) {
        const relKey = op.op === "setCardinality" ? (op.side === "b" ? "cardB" : "cardA") : key;
        if (relKey === "cardA" || relKey === "cardB" || relKey === "label") {
          next = next.map((entry) => {
            if (entry.kind !== "relationship") return entry;
            if (entry.from !== relTarget.from || entry.to !== relTarget.to) return entry;
            changed = true;
            if (relKey === "label") return { ...entry, label: value ? value : null };
            return { ...entry, [relKey]: value };
          });
        }
        break;
      }

      if (key === "id") {
        const newId = String(value ?? "").trim();
        const taken = allEntityIds(next);
        if (
          !newId ||
          !new RegExp("^" + NAME + "$").test(newId) ||
          RESERVED_ENTITY.test(newId) ||
          !taken.has(id) ||
          (newId !== id && taken.has(newId))
        ) {
          break;
        }
        if (newId === id) break;
        next = next.map((entry) => {
          if (entry.kind === "entity" && entry.id === id) {
            return { ...entry, id: newId };
          }
          if (entry.kind === "relationship" && (entry.from === id || entry.to === id)) {
            return {
              ...entry,
              from: entry.from === id ? newId : entry.from,
              to: entry.to === id ? newId : entry.to,
            };
          }
          return entry;
        });
        next = renameDiagramLink(next, id, newId);
        changed = true;
        break;
      }

      if (key === "attributes") {
        const attributes = (Array.isArray(value) ? value : String(value ?? "").split("\n"))
          .map((line) => String(line))
          .map((line) => line.trim())
          .filter(Boolean);
        return apply(text, { op: "setAttributes", id, attributes });
      }
      break;
    }

    case "setAttributes": {
      const id = op.id;
      const attributes = op.attributes ?? [];
      if (!id) break;
      const idx = next.findIndex((entry) => entry.kind === "entity" && entry.id === id);
      if (idx === -1) break;

      const entityEntry = next[idx];
      const pad = entityEntry.raw.slice(0, entityEntry.indent) || "  ";
      const memPad = `${pad}  `;

      let afterStart = idx + 1;
      if (entityEntry.block) {
        let j = idx + 1;
        while (j < next.length && next[j].kind !== "entityEnd") j++;
        afterStart = j < next.length ? j + 1 : next.length;
      }

      if (attributes.length === 0) {
        if (!entityEntry.block) break;
        next = [
          ...next.slice(0, idx),
          synthEntry(`${pad}${id}`, { kind: "entity", id, block: false }),
          ...next.slice(afterStart),
        ];
        changed = true;
        break;
      }

      next = [
        ...next.slice(0, idx),
        synthEntry(`${pad}${id} {`, { kind: "entity", id, block: true }),
        ...attributes.map((attr) => synthEntry(`${memPad}${attr}`, { kind: "raw", raw: `${memPad}${attr}` })),
        synthEntry(`${pad}}`, { kind: "entityEnd" }),
        ...next.slice(afterStart),
      ];
      changed = true;
      break;
    }

    default:
      throw new Error(`er adapter: unknown op "${op.op}"`);
  }

  if (!changed) return text;
  const joined = joinLines(next, render);
  return hasTrailingNewline(text) ? joined + "\n" : joined;
}

/** Palette items offered on the left rail for ER diagrams. */
function palette() {
  return [
    { op: "addEntity", label: "Entity" },
    { op: "addRelationship", label: "Relationship" },
  ];
}

/** Split an ER attribute into the Mermaid type, name, key, and comment columns. */
function parseAttributeRow(value) {
  const tokens = String(value ?? "").match(/"(?:\\.|[^"\\])*"|\S+/g) ?? [];
  const row = {
    type: tokens[0] ?? "",
    name: tokens[1] ?? "",
    key: "",
    comment: "",
  };
  let commentIndex = 2;
  if (/^(PK|FK|UK)$/i.test(tokens[commentIndex] ?? "")) {
    row.key = tokens[commentIndex].toUpperCase();
    commentIndex++;
  }
  const commentToken = tokens.slice(commentIndex).join(" ");
  if (commentToken.startsWith('"') && commentToken.endsWith('"')) {
    try {
      row.comment = JSON.parse(commentToken);
    } catch {
      row.comment = commentToken.slice(1, -1);
    }
  } else {
    row.comment = commentToken;
  }
  return row;
}

/** Serialize the structured attribute columns as one valid Mermaid attribute line. */
function formatAttributeRow(row) {
  const type = String(row.type ?? "").trim();
  const name = String(row.name ?? "").trim();
  if (!type || !name) return "";
  const parts = [type, name];
  const key = String(row.key ?? "").toUpperCase();
  if (["PK", "FK", "UK"].includes(key)) parts.push(key);
  const comment = String(row.comment ?? "").trim();
  if (comment) parts.push(JSON.stringify(comment));
  return parts.join(" ");
}

/**
 * Property schema for a selected element.
 * @param {{ id: string, kind: "entity" | "relationship" } | null} element
 * @returns {Array<{ key: string, label: string, kind: string, options?: string[] }>}
 */
function properties(element) {
  if (!element) return [];
  if (element.kind === "relationship") {
    return [
      { key: "label", label: "Label", kind: "text" },
      { key: "cardA", label: "Cardinality (left)", kind: "select", options: [...CARDINALITIES] },
      { key: "cardB", label: "Cardinality (right)", kind: "select", options: [...CARDINALITIES] },
    ];
  }
  return [
    { key: "id", label: "Text", kind: "text" },
    {
      key: "attributes",
      label: "Attributes",
      kind: "rows",
      rowLabel: "Attribute",
      columns: [
        { key: "type", label: "Type" },
        { key: "name", label: "Name" },
        { key: "key", label: "Key", kind: "select", options: ["", "PK", "FK", "UK"] },
        { key: "comment", label: "Comment" },
      ],
      parseRow: parseAttributeRow,
      formatRow: formatAttributeRow,
    },
    { key: "Link", label: "Link", kind: "text" },
  ];
}

/**
 * Find the rendered DOM element for an element id.
 * @param {SVGElement} svg the rendered diagram svg
 * @param {string} id an entity name, or a relationship id (`from--to`)
 * @returns {SVGElement | null}
 */
function locate(svg, id) {
  if (!svg || typeof id !== "string") return null;
  const diagramId = svg.id ? escapeRegExp(svg.id) : "";
  const prefix = diagramId ? `${diagramId}-` : "";

  const relTarget = splitRelationshipId(id);
  if (relTarget) {
    const pattern = new RegExp(
      `^(?:${prefix})?id_entity-${escapeRegExp(relTarget.from)}-\\d+_entity-${escapeRegExp(relTarget.to)}-\\d+_\\d+$`
    );
    for (const path of svg.querySelectorAll("path")) {
      const dataId = path.getAttribute("data-id");
      if (dataId && pattern.test(dataId)) return path;
      if (!dataId && pattern.test(path.getAttribute("id") ?? "")) return path;
    }
    return null;
  }

  const pattern = new RegExp(`^(?:${prefix})?entity-${escapeRegExp(id)}-\\d+$`);
  for (const g of svg.querySelectorAll("g")) {
    if (pattern.test(g.getAttribute("id") ?? "")) return g;
  }
  return null;
}

export const erAdapter = {
  type: "er",
  parseLine,
  renderLine: render,
  parse,
  apply,
  palette,
  properties,
  locate,
};
