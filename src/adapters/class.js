// Class adapter (task 15).
//
// Class diagrams are line-structured but with one twist: a class can open a
// braced member block that spans several lines. The adapter therefore builds
// on the shared line core (each line is one entry) and tracks block state in
// `parse`/`apply` to group member lines into their class. Everything the
// adapter does not recognize (classDef, style, note, link, click, …)
// round-trips byte-for-byte as `raw`.
//
// Rendered-SVG contract (verified against the mermaid 12.3.0 build source):
//   class nodes   → <g id="{svgId}-classId-{name}-{n}">   (domId = "classId-"+name+"-"+counter)
//   relationships → <path id="{diagramId}-id_{from}_{to}_{n}">  (getEdgeId, prefix "id")
// `locate` uses exactly that contract; real-browser verification is task 19.

import {
  parseLines,
  joinLines,
  hasTrailingNewline,
  attachDiagramLinks,
  removeDiagramLink,
  renameDiagramLink,
  setDiagramLink,
} from "./line.js";

// Relationship arrows, longest first so `--|>` wins over `--` in the regex.
const ARROWS = [
  "--|>",
  "<|--",
  "..|>",
  "<|..",
  "*--",
  "o--",
  "..>",
  "--o",
  "--*",
  "..",
  "--",
];

/** Escape a string for use inside a RegExp. */
function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const ARROW_ALT = ARROWS.map(escapeRegExp).join("|");

// A class name: identifier characters, optionally dotted (package.Class).
const NAME = "[A-Za-z_][\\w.]*";

// `from <arrow> to : label` — the arrow may be glued to either side.
const RELATIONSHIP_RE = new RegExp(
  `^(${NAME})\\s*(${ARROW_ALT})\\s*(${NAME})(?:\\s*:\\s*(.*?))?\\s*$`
);
const CLASS_MEMBER_RE = new RegExp(`^(${NAME})(\\s*:\\s*)(.+)$`);

// A class declaration, optionally with a stereotype and/or an opening brace.
const CLASS_RE = new RegExp(
  `^class\\s+(${NAME})(\\s*<<[^>]*>>)?(\\s*\\{)?\\s*$`
);

// A class member: a visibility sigil, or a bare method signature `name(...)`.
const MEMBER_SIGIL_RE = /^[+#:~`-]/;
const MEMBER_METHOD_RE = new RegExp(`^${NAME}\\s*\\(`);
const MEMBER_VISIBILITIES = new Set(["+", "-", "#", "~", ":"]);
const MEMBER_CLASSIFIERS = new Set(["*", "$"]);

/** Convert a Mermaid class member into the editable grid columns. */
function parseMemberRow(value) {
  let text = String(value ?? "").trim();
  let visibility = "";
  if (MEMBER_VISIBILITIES.has(text[0])) {
    visibility = text[0];
    text = text.slice(1).trimStart();
  }

  let classifier = "";
  if (MEMBER_CLASSIFIERS.has(text.at(-1))) {
    classifier = text.at(-1);
    text = text.slice(0, -1).trimEnd();
  }

  const method = text.match(/^(.+?)\((.*)\)\s*(?::\s*|\s+)?(.*)$/s);
  if (method) {
    return {
      kind: "method",
      visibility,
      type: "",
      name: method[1].trim(),
      parameters: method[2].trim(),
      returnType: method[3].trim(),
      classifier,
    };
  }

  const colon = text.indexOf(":");
  if (colon > 0) {
    return {
      kind: "attribute",
      visibility,
      type: text.slice(colon + 1).trim(),
      name: text.slice(0, colon).trim(),
      parameters: "",
      returnType: "",
      classifier,
    };
  }

  const typed = text.match(/^(.+?)\s+(\S+)$/);
  return {
    kind: "attribute",
    visibility,
    type: typed?.[1] ?? "",
    name: typed?.[2] ?? text,
    parameters: "",
    returnType: "",
    classifier,
  };
}

/** Serialize editable class member columns into Mermaid member syntax. */
function formatMemberRow(row) {
  const kind = String(row?.kind ?? "Attribute").toLowerCase();
  const visibility = MEMBER_VISIBILITIES.has(row?.visibility) ? row.visibility : "";
  const classifier = MEMBER_CLASSIFIERS.has(row?.classifier) ? row.classifier : "";
  const name = String(row?.name ?? "").trim();
  let member;

  if (kind === "method") {
    if (!name) return "";
    const parameters = String(row?.parameters ?? "").trim();
    const returnType = String(row?.returnType ?? "").trim();
    member = `${name}(${parameters})${returnType ? ` ${returnType}` : ""}`;
  } else {
    const type = String(row?.type ?? "").trim();
    if (!name && !type) return "";
    member = name && type ? `${type} ${name}` : name || type;
  }

  return `${visibility}${member}${classifier}`;
}

/**
 * Adapter line parser. Returns entry fields, or `null` for a line it does
 * not recognize (carried through as raw by the line core).
 * @param {string} trimmed the trimmed line
 * @returns {object | null}
 */
function parseLine(trimmed) {
  const line = String(trimmed);

  if (/^classDiagram(?:-v2)?\s*$/.test(line)) {
    return { kind: "header", header: line };
  }

  const direction = line.match(/^direction\s+(\S+)\s*$/);
  if (direction) {
    return { kind: "direction", direction: direction[1] };
  }

  const classDecl = line.match(CLASS_RE);
  if (classDecl) {
    return {
      kind: "class",
      id: classDecl[1],
      stereo: classDecl[2] ?? null,
      block: Boolean(classDecl[3]),
    };
  }

  if (/^\}$/.test(line)) {
    return { kind: "classEnd" };
  }

  const relationship = line.match(RELATIONSHIP_RE);
  if (relationship) {
    return {
      kind: "relationship",
      from: relationship[1],
      arrow: relationship[2],
      to: relationship[3],
      label: relationship[4] ?? null,
    };
  }

  const classMember = line.match(CLASS_MEMBER_RE);
  if (classMember) {
    return {
      kind: "classMember",
      id: classMember[1],
      separator: classMember[2],
      text: classMember[3],
    };
  }

  if (MEMBER_SIGIL_RE.test(line) || MEMBER_METHOD_RE.test(line)) {
    return { kind: "member", text: line };
  }

  return null;
}

/** Serialize one recognized entry (the line core handles raw/blank/comment). */
function render(entry) {
  const pad = entry.raw.slice(0, entry.indent);
  switch (entry.kind) {
    case "header":
      return pad + entry.header;
    case "direction":
      return `${pad}direction ${entry.direction}`;
    case "class":
      return `${pad}class ${entry.id}${entry.stereo ?? ""}${entry.block ? " {" : ""}`;
    case "classEnd":
      return `${pad}}`;
    case "relationship":
      return `${pad}${entry.from} ${entry.arrow} ${entry.to}${entry.label ? `: ${entry.label}` : ""}`;
    case "classMember":
      return `${pad}${entry.id}${entry.separator}${entry.text}`;
    case "member":
      return pad + entry.text;
    default:
      return entry.raw;
  }
}

/** Stable element id for a relationship: `${from}--${to}`. */
function relationshipId(entry) {
  return `${entry.from}--${entry.to}`;
}

/** Split a relationship id into its endpoints, or `null` for a class id. */
function splitRelationshipId(id) {
  const cut = String(id).lastIndexOf("--");
  if (cut <= 0) return null;
  return { from: id.slice(0, cut), to: id.slice(cut + 2) };
}

/** Every class id mentioned in the diagram (declared or referenced). */
function allClassIds(entries) {
  const ids = new Set();
  for (const entry of entries) {
    if (entry.kind === "class") ids.add(entry.id);
    else if (entry.kind === "classMember") ids.add(entry.id);
    else if (entry.kind === "relationship") {
      ids.add(entry.from);
      ids.add(entry.to);
    }
  }
  return ids;
}

/** Next free `C{n}` id. */
function generateClassId(entries) {
  const taken = allClassIds(entries);
  let n = 1;
  while (taken.has(`C${n}`)) n++;
  return `C${n}`;
}

/** Suffix a duplicate id (`C1` → `C12` → `C13` …) until it is free. */
function uniquifyId(id, entries) {
  const taken = allClassIds(entries);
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
 * Parse a class diagram into its elements for overlay binding.
 * @param {string} text
 * @returns {{
 *   header: string | null, direction: string | null,
 *   classes: object[], relationships: object[], elements: object[],
 * }}
 */
function parse(text) {
  const entries = parseLines(text, parseLine);
  const headerEntry = entries.find((entry) => entry.kind === "header");
  const directionEntry = entries.find((entry) => entry.kind === "direction");

  const classMap = new Map();
  const relationships = [];
  const elements = [];
  let openClassId = null;

  const upsertClass = (id, entry) => {
    const existing = classMap.get(id);
    if (existing) return existing;
    const cls = {
      id,
      kind: "class",
      label: id,
      members: [],
      stereo: entry?.stereo ?? null,
      declared: entry?.kind === "class",
      line: entry?.index ?? null,
    };
    classMap.set(id, cls);
    elements.push(cls);
    return cls;
  };

  for (const entry of entries) {
    switch (entry.kind) {
      case "class":
        upsertClass(entry.id, entry);
        openClassId = entry.block ? entry.id : null;
        break;
      case "classEnd":
        openClassId = null;
        break;
      case "member":
        if (openClassId) upsertClass(openClassId, null).members.push(entry.text);
        break;
      case "classMember":
        if (openClassId) {
          upsertClass(openClassId, null).members.push(entry.trimmed);
        } else {
          upsertClass(entry.id, entry).members.push(entry.text);
        }
        break;
      case "raw":
        // Inside a class block, Mermaid treats otherwise-unrecognized lines
        // as member declarations too (for example bare attributes and enum
        // values). Keep them available to the structured member editor.
        if (openClassId) upsertClass(openClassId, null).members.push(entry.trimmed);
        break;
      case "relationship": {
        const rel = {
          id: relationshipId(entry),
          kind: "relationship",
          from: entry.from,
          to: entry.to,
          arrow: entry.arrow,
          label: entry.label ?? null,
          line: entry.index,
        };
        relationships.push(rel);
        elements.push(rel);
        upsertClass(entry.from, entry);
        upsertClass(entry.to, entry);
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
    classes: [...classMap.values()],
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

    case "addClass": {
      const id = uniquifyId(op.id ?? generateClassId(entries), entries);
      const members = op.members ?? [];
      const pad = "  ";
      const memPad = "    ";
      const additions = [
        synthEntry(`${pad}class ${id} {`, {
          kind: "class",
          id,
          stereo: null,
          block: true,
        }),
        ...members.map((m) => synthEntry(`${memPad}${m}`, { kind: "member", text: m })),
        synthEntry(`${pad}}`, { kind: "classEnd" }),
      ];
      next = [...next, ...additions];
      changed = true;
      break;
    }

    case "addRelationship":
    case "connect": {
      const { from, to } = op;
      if (!from || !to || from === to) break;
      const arrow = op.arrow ?? "--";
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
      next = [
        ...next,
        synthEntry(`${"  "}${from} ${arrow} ${to}${label ? `: ${label}` : ""}`, {
          kind: "relationship",
          from,
          to,
          arrow,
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
          (entry) => !(entry.kind === "relationship" && relationshipId(entry) === id)
        );
        if (next.length !== before) changed = true;
        break;
      }

      // Removing a class: drop its declaration (+ member block) and every
      // relationship that references it.
      let inBlock = false;
      next = next
        .flatMap((entry) => {
          if (inBlock) {
            if (entry.kind === "classEnd") {
              inBlock = false;
              return null;
            }
            return null; // a member of the removed class
          }
          if (entry.kind === "class" && entry.id === id) {
            if (entry.block) inBlock = true;
            return null;
          }
          if (entry.kind === "relationship" && (entry.from === id || entry.to === id)) {
            return null;
          }
          if (entry.kind === "classMember" && entry.id === id) return null;
          return entry;
        })
        .filter((entry) => entry !== null);
      next = removeDiagramLink(next, id);
      changed = true;
      break;
    }

    case "setMembers": {
      const id = op.id;
      const members = op.members ?? [];
      if (!id) break;
      const idx = next.findIndex((entry) => entry.kind === "class" && entry.id === id);
      const inlineIndices = next
        .map((entry, index) => entry.kind === "classMember" && entry.id === id ? index : -1)
        .filter((index) => index >= 0);
      if (idx === -1 && inlineIndices.length === 0 && !allClassIds(next).has(id)) break;

      const classEntry = idx >= 0 ? next[idx] : null;
      if (members.length === 0 && !classEntry?.block && inlineIndices.length === 0) break;
      const insertionIndex = idx >= 0
        ? idx
        : inlineIndices.length ? inlineIndices[0] : next.length;
      const pad = classEntry
        ? classEntry.raw.slice(0, classEntry.indent) || "  "
        : next[insertionIndex]?.raw.slice(0, next[insertionIndex].indent) || "  ";
      const memPad = `${pad}  `;

      let afterStart = insertionIndex + 1;
      if (classEntry?.block) {
        let j = idx + 1;
        while (j < next.length && next[j].kind !== "classEnd") j++;
        afterStart = j < next.length ? j + 1 : next.length;
      }

      const prefix = next.slice(0, insertionIndex)
        .filter((entry) => !(entry.kind === "classMember" && entry.id === id));
      const suffix = next.slice(afterStart)
        .filter((entry) => !(entry.kind === "classMember" && entry.id === id));
      next = [
        ...prefix,
        synthEntry(`${pad}class ${id}${classEntry?.stereo ?? ""} {`, {
          kind: "class",
          id,
          stereo: classEntry?.stereo ?? null,
          block: true,
        }),
        ...members.map((m) => synthEntry(`${memPad}${m}`, { kind: "member", text: m })),
        synthEntry(`${pad}}`, { kind: "classEnd" }),
        ...suffix,
      ];
      changed = true;
      break;
    }

    case "setProperty": {
      const { id, key, value } = op;
      if (!id) break;

      if (key === "members") {
        return apply(text, {
          op: "setMembers",
          id,
          members: (Array.isArray(value) ? value : String(value ?? "").split("\n"))
            .map((line) => String(line))
            .map((line) => line.trim())
            .filter(Boolean),
        });
      }

      if (key === "id") {
        const newId = String(value ?? "").trim();
        const taken = allClassIds(next);
        if (
          !newId ||
          !new RegExp("^" + NAME + "$").test(newId) ||
          !taken.has(id) ||
          (newId !== id && taken.has(newId))
        ) {
          break;
        }
        if (newId === id) break;
        next = next.map((entry) => {
          if (entry.kind === "class" && entry.id === id) {
            return { ...entry, id: newId };
          }
          if (entry.kind === "classMember" && entry.id === id) {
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

      const relTarget = splitRelationshipId(id);
      if (relTarget && (key === "label" || key === "arrow")) {
        next = next.map((entry) => {
          if (entry.kind !== "relationship") return entry;
          if (entry.from !== relTarget.from || entry.to !== relTarget.to) return entry;
          changed = true;
          if (key === "label") return { ...entry, label: value ? value : null };
          return { ...entry, arrow: value };
        });
      }
      break;
    }

    default:
      throw new Error(`class adapter: unknown op "${op.op}"`);
  }

  if (!changed) return text;
  const joined = joinLines(next, render);
  return hasTrailingNewline(text) ? joined + "\n" : joined;
}

/** Palette items offered on the left rail for class diagrams. */
function palette() {
  return [
    { op: "addClass", label: "Class" },
    { op: "addRelationship", label: "Relationship" },
  ];
}

/**
 * Property schema for a selected element.
 * @param {{ id: string, kind: "class" | "relationship" } | null} element
 * @returns {Array<{ key: string, label: string, kind: string, options?: string[] }>}
 */
function properties(element) {
  if (!element) return [];
  if (element.kind === "relationship") {
    return [
      { key: "label", label: "Label", kind: "text" },
      { key: "arrow", label: "Arrow", kind: "select", options: [...ARROWS] },
    ];
  }
  return [
    { key: "id", label: "Text", kind: "text" },
    {
      key: "members",
      label: "Members",
      kind: "rows",
      rowLabel: "Member",
      columns: [
        {
          key: "kind",
          label: "Kind",
          kind: "select",
          default: "attribute",
          options: [
            { value: "attribute", label: "Attribute" },
            { value: "method", label: "Method" },
          ],
        },
        {
          key: "visibility",
          label: "Visibility",
          kind: "select",
          options: [
            { value: "", label: "Default" },
            { value: "+", label: "Public (+)" },
            { value: "-", label: "Private (-)" },
            { value: "#", label: "Protected (#)" },
            { value: "~", label: "Package (~)" },
            { value: ":", label: "Package (:)" },
          ],
        },
        { key: "type", label: "Type" },
        { key: "name", label: "Name" },
        { key: "parameters", label: "Parameters" },
        { key: "returnType", label: "Return Type" },
        {
          key: "classifier",
          label: "Classifier",
          kind: "select",
          options: [
            { value: "", label: "None" },
            { value: "*", label: "Abstract (*)" },
            { value: "$", label: "Static ($)" },
          ],
        },
      ],
      parseRow: parseMemberRow,
      formatRow: formatMemberRow,
    },
    { key: "Link", label: "Link", kind: "text" },
  ];
}

/**
 * Find the rendered DOM element for an element id.
 * @param {SVGElement} svg the rendered diagram svg
 * @param {string} id a class name, or a relationship id (`from--to`)
 * @returns {SVGElement | null}
 */
function locate(svg, id) {
  if (!svg) return null;

  const relTarget = splitRelationshipId(id);
  if (relTarget) {
    const diagramId = svg.id ? `${escapeRegExp(svg.id)}-` : "";
    const pattern = new RegExp(
      `^${diagramId}id_${escapeRegExp(relTarget.from)}_${escapeRegExp(relTarget.to)}_\\d+$`
    );
    for (const path of svg.querySelectorAll("path")) {
      if (pattern.test(path.getAttribute("id") ?? "")) return path;
    }
    return null;
  }

  const diagramId = svg.id ? `${escapeRegExp(svg.id)}-` : "";
  const pattern = new RegExp(`^${diagramId}classId-${escapeRegExp(id)}-\\d+$`);
  for (const g of svg.querySelectorAll("g")) {
    if (pattern.test(g.getAttribute("id") ?? "")) return g;
  }
  return null;
}

export const classAdapter = {
  type: "class",
  parseLine,
  renderLine: render,
  parse,
  apply,
  palette,
  properties,
  locate,
};
