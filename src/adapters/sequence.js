// Sequence adapter (task 14).
//
// Sequence diagrams are line-structured (each line is one statement), so the
// adapter builds on the shared line core. The interesting part is the
// rendered-SVG contract, verified against the mermaid 12.3.0 build source:
//
//   participant label box → <g data-et="participant" data-id="{id}">
//   life-line             → <line data-et="life-line" data-id="{id}">
//   message / signal      → <line data-et="message" data-id="i{N}" data-from data-to>
//   note                  → <g data-et="note" data-id="i{N}">
//
// where {N} is the message's position in the diagram's flat record list —
// i.e. the number of *statement* lines (messages, notes, activate, blocks,
// autonumber) before it. `parse` counts records exactly the way the mermaid
// db does, so the ids it assigns are the ids the real renderer stamps.

import {
  parseLines,
  joinLines,
  hasTrailingNewline,
  insertAfter,
  appendSubDiagramReference,
  setSubDiagramName,
} from "./line.js";

// Arrow tokens, longest first. A bare `-` is accepted only as a standalone
// token (a plain dashed link); glued, it would eat into hyphenated actor ids.
const ARROWS = [
  "<<->>",
  "-->>",
  "->>",
  "<<-->",
  "-->",
  "->",
  "--x",
  "-x",
  "--)",
  "-)",
  "--//",
  "-//",
  "--|/",
  "-|/",
  "--|\\",
  "-|\\",
  "--\\\\",
  "-\\\\",
  "/\\|--",
  "\\\\|--",
  "\\|-",
  "/\\|-",
  "--",
  "-",
];
const ARROW_SET = new Set(ARROWS);
// A valid endpoint must not start with an arrow-lead character.
const ARROW_LEAD = /^[-><-=]/;

/**
 * Split a message's head (`from <arrow> to`) into parts.
 * Handles the arrow as its own token, glued to one side, or glued to both.
 * @param {string} head
 * @returns {{ from: string, arrow: string, to: string } | null}
 */
function splitMessage(head) {
  const tokens = String(head).trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 2 || tokens.length > 3) return null;

  const cleanEndpoint = (token) => {
    // A trailing + (auto-activate) or - (auto-deactivate) is a flag, not name.
    const m = token.match(/^(.*?)[+-]?$/);
    const flag = /[+-]$/.test(token) && token.length > 1 ? token.slice(-1) : null;
    return { name: m[0], flag };
  };

  if (tokens.length === 3) {
    const [from, mid, to] = tokens;
    if (!ARROW_SET.has(mid)) return null;
    const toClean = cleanEndpoint(to);
    if (ARROW_LEAD.test(toClean.name) || ARROW_LEAD.test(from)) return null;
    return { from, arrow: mid, to: toClean.name, activateTo: toClean.flag };
  }

  if (tokens.length === 2) {
    // Arrow glued to the right side of the first token, or the left of the second.
    for (const arrow of ARROWS) {
      if (tokens[0].length > arrow.length && tokens[0].endsWith(arrow)) {
        const from = tokens[0].slice(0, -arrow.length);
        const to = cleanEndpoint(tokens[1]);
        if (from && !ARROW_LEAD.test(from) && to.name && !ARROW_LEAD.test(to.name)) {
          return { from, arrow, to: to.name, activateTo: to.flag };
        }
      }
    }
    for (const arrow of ARROWS) {
      if (tokens[1].length > arrow.length && tokens[1].startsWith(arrow)) {
        const to = cleanEndpoint(tokens[1].slice(arrow.length));
        if (tokens[0] && !ARROW_LEAD.test(tokens[0]) && to.name && !ARROW_LEAD.test(to.name)) {
          return { from: tokens[0], arrow, to: to.name, activateTo: to.flag };
        }
      }
    }
    return null;
  }

  // One token: from + arrow + to glued together. Scan left to right and take
  // the first arrow whose endpoint halves are both valid actor tokens.
  const token = tokens[0];
  for (const arrow of ARROWS) {
    if (arrow === "-") continue; // bare dash glued would break hyphenated ids
    let index = token.indexOf(arrow);
    while (index !== -1) {
      const from = token.slice(0, index);
      const after = token.slice(index + arrow.length);
      if (from && after && !ARROW_LEAD.test(from) && !ARROW_LEAD.test(after)) {
        const to = cleanEndpoint(after);
        if (to.name && !ARROW_LEAD.test(to.name)) {
          return { from, arrow, to: to.name, activateTo: to.flag };
        }
      }
      index = token.indexOf(arrow, index + 1);
    }
  }
  return null;
}

/**
 * Adapter line parser. Returns entry fields, or `null` for a line it does
 * not recognize (carried through as raw by the line core).
 * @param {string} trimmed
 * @returns {object | null}
 */
function parseLine(trimmed) {
  const line = String(trimmed);

  const header = line.match(/^sequenceDiagram(?::\s*([^;#\n]*))?\s*(?:#.*)?$/);
  if (header) {
    return { kind: "header", title: header[1]?.trim() || null };
  }

  const participant = line.match(
    /^(participant|actor)\s+([^\s;:]+)(?:\s+as\s+([^\n;#]+?))?\s*(?:#.*)?$/
  );
  if (participant) {
    return {
      kind: "participant",
      decl: participant[1],
      id: participant[2],
      label: participant[3]?.trim() || null,
    };
  }

  const createDestroy = line.match(/^(create|destroy)\s+([^\s;:]+)\s*(?:#.*)?$/);
  if (createDestroy) {
    return { kind: createDestroy[1], id: createDestroy[2] };
  }

  const activate = line.match(/^(activate|deactivate)\s+([^\s;:]+)\s*(?:#.*)?$/);
  if (activate) {
    return { kind: activate[1], id: activate[2] };
  }

  const note = line.match(
    /^note\s+(left of|right of|over)\s+([^\n:;#]+?)\s*:\s*([^;#\n]*?)\s*(?:#.*)?$/i
  );
  if (note) {
    return { kind: "note", placement: note[1], actorsRaw: note[2].trim(), text: note[3].trim() };
  }

  const autonumber = line.match(/^autonumber\b\s*([^;#\n]*)$/i);
  if (autonumber) {
    return { kind: "autonumber", args: autonumber[1].trim() || null };
  }

  const blockStart = line.match(/^(loop|alt|opt|rect|critical|break|par\s+over|par)\b\s*([^\n;#]*)$/i);
  if (blockStart) {
    return { kind: "block-start", keyword: blockStart[1], label: blockStart[2].trim() || null };
  }

  if (/^end\b\s*(?:#.*)?$/i.test(line)) {
    return { kind: "block-end", keyword: "end" };
  }

  const blockElse = line.match(/^(else|and|option)\b\s*([^\n;#]*)$/i);
  if (blockElse) {
    return { kind: "block-else", keyword: blockElse[1], label: blockElse[2].trim() || null };
  }

  if (/^box\b/.test(line)) {
    const parts = line.split(/\s+/);
    return { kind: "box-start", name: parts.slice(1).join(" ") || null };
  }

  // Message: an optional `: label` (no `;` inside — that splits statements).
  const messageMatch = line.match(/^([^:;#]+?)(?::\s*([^;#\n]*?))?\s*(?:#.*)?$/);
  if (messageMatch) {
    const parts = splitMessage(messageMatch[1]);
    if (parts) {
      return {
        kind: "message",
        ...parts,
        text: messageMatch[2]?.trim() || null,
      };
    }
  }
  return null;
}

/** Canonical serialization of a recognized entry. */
function render(entry) {
  const pad = entry.raw.slice(0, entry.indent);
  switch (entry.kind) {
    case "header":
      return `${pad}sequenceDiagram${entry.title ? `: ${entry.title}` : ""}`;
    case "participant":
      return `${pad}${entry.decl} ${entry.id}${entry.label && entry.label !== entry.id ? ` as ${entry.label}` : ""}`;
    case "create":
    case "destroy":
    case "activate":
    case "deactivate":
      return `${pad}${entry.kind} ${entry.id}`;
    case "note":
      return `${pad}note ${entry.placement} ${entry.actorsRaw}${entry.text ? `: ${entry.text}` : ""}`;
    case "autonumber":
      return `${pad}autonumber${entry.args ? ` ${entry.args}` : ""}`;
    case "block-start":
      return `${pad}${entry.keyword}${entry.label ? ` ${entry.label}` : ""}`;
    case "block-end":
      return `${pad}end`;
    case "block-else":
      return `${pad}${entry.keyword}${entry.label ? ` ${entry.label}` : ""}`;
    case "box-start":
      return `${pad}box${entry.name ? ` ${entry.name}` : ""}`;
    case "message": {
      const activateTo = entry.activateTo ?? null;
      const activateFrom = entry.activateFrom ?? null;
      return `${pad}${entry.from}${activateFrom ?? ""} ${entry.arrow} ${entry.to}${activateTo ?? ""}${entry.text ? `: ${entry.text}` : ""}`;
    }
    default:
      return entry.raw;
  }
}

/**
 * Count how many records a (raw) line contributes to mermaid's flat message
 * list. `;` separates statements; `#` starts a comment.
 * @param {string} line
 * @returns {number}
 */
function countRecords(line) {
  const stripped = String(line).replace(/#.*$/, "");
  let total = 0;
  for (const segment of stripped.split(";")) {
    const seg = segment.trim();
    if (!seg) continue;
    if (
      /^(sequenceDiagram|participant|actor|create|destroy|box|title|link|links|properties|details|accTitle|accDescr)\b/i.test(
        seg
      )
    ) {
      continue; // declarations & annotations: no message record
    }
    if (
      /^(note|activate|deactivate|autonumber|loop|alt|opt|rect|par|critical|break|end|else|and|option)\b/i.test(
        seg
      )
    ) {
      total++;
      continue;
    }
    if (splitMessage(seg)) total++;
  }
  return total;
}

/** Kinds that always contribute exactly one record. */
const RECORD_KINDS = new Set([
  "message",
  "note",
  "activate",
  "deactivate",
  "block-start",
  "block-end",
  "block-else",
  "autonumber",
]);

/**
 * Assign each message/note entry its positional element id (`i{N}`), matching
 * the `data-id` the real renderer stamps. Returns new entry objects.
 * @param {Array<object>} entries
 * @returns {Array<object>}
 */
function assignIds(entries) {
  let counter = 0;
  return entries.map((entry) => {
    const recordCount =
      entry.kind === "raw" || entry.kind === "blank" || entry.kind === "comment"
        ? countRecords(entry.raw)
        : RECORD_KINDS.has(entry.kind)
          ? 1
          : 0;
    counter += recordCount;
    if (recordCount > 0 && (entry.kind === "message" || entry.kind === "note")) {
      return { ...entry, eid: `i${counter - recordCount}` };
    }
    return entry;
  });
}

/**
 * Parse a sequence diagram into its elements for overlay binding.
 * @param {string} text
 * @returns {{
 *   header: string, title: string | null,
 *   participants: object[], messages: object[], notes: object[], elements: object[],
 * }}
 */
function parse(text) {
  const entries = assignIds(parseLines(text, parseLine));
  const headerEntry = entries.find((entry) => entry.kind === "header");

  const participants = new Map();
  for (const entry of entries) {
    if (entry.kind === "participant" && !participants.has(entry.id)) {
      participants.set(entry.id, {
        id: entry.id,
        kind: "participant",
        label: entry.label ?? entry.id,
        declared: true,
        line: entry.index,
      });
    }
  }
  // Implicit actors: referenced by messages/notes but never declared,
  // in order of first reference.
  const referenceOrder = [];
  for (const entry of entries) {
    const refs =
      entry.kind === "message"
        ? [entry.from, entry.to]
        : entry.kind === "note"
          ? entry.actorsRaw.split(/[, ]+/).filter(Boolean)
          : entry.kind === "activate" || entry.kind === "deactivate"
            ? [entry.id]
            : [];
    for (const ref of refs) {
      if (!participants.has(ref) && !referenceOrder.includes(ref)) referenceOrder.push(ref);
    }
  }
  for (const id of referenceOrder) {
    participants.set(id, { id, kind: "participant", label: id, declared: false, line: null });
  }

  const messages = entries
    .filter((entry) => entry.kind === "message")
    .map((entry) => ({
      id: entry.eid,
      kind: "message",
      from: entry.from,
      to: entry.to,
      arrow: entry.arrow,
      text: entry.text ?? null,
      line: entry.index,
    }));
  const notes = entries
    .filter((entry) => entry.kind === "note")
    .map((entry) => ({
      id: entry.eid,
      kind: "note",
      anchor: entry.actorsRaw.split(/[, ]+/).filter(Boolean)[0] ?? null,
      placement: entry.placement,
      text: entry.text ?? null,
      line: entry.index,
    }));

  return {
    header: "sequenceDiagram",
    title: headerEntry?.title ?? null,
    participants: [...participants.values()],
    messages,
    notes,
    elements: [...participants.values(), ...messages, ...notes],
  };
}

/** All actor ids mentioned anywhere in the diagram. */
function allActorIds(entries) {
  const ids = new Set();
  for (const entry of entries) {
    if (entry.kind === "participant" || entry.kind === "create" || entry.kind === "destroy" ||
        entry.kind === "activate" || entry.kind === "deactivate") {
      ids.add(entry.id);
    }
    if (entry.kind === "message") {
      ids.add(entry.from);
      ids.add(entry.to);
    }
    if (entry.kind === "note") {
      for (const ref of entry.actorsRaw.split(/[, ]+/).filter(Boolean)) ids.add(ref);
    }
  }
  return ids;
}

function uniquifyId(id, entries) {
  const taken = allActorIds(entries);
  if (!taken.has(id)) return id;
  let n = 2;
  while (taken.has(`${id}${n}`)) n++;
  return `${id}${n}`;
}

function generateParticipantId(entries) {
  const taken = allActorIds(entries);
  let n = 1;
  while (taken.has(`P${n}`)) n++;
  return `P${n}`;
}

/** Synthesized line entry for added statements. */
function synthEntry(index, content, fields) {
  const pad = "  ";
  const raw = `${pad}${content}`;
  return { index, raw, trimmed: content, indent: pad.length, blank: false, ...fields };
}

function serialize(entries, text) {
  const joined = joinLines(entries, render);
  return hasTrailingNewline(text) ? joined + "\n" : joined;
}

/**
 * Apply an editor operation, returning the new diagram text.
 * @param {string} text current diagram text
 * @param {object} op `{ op, ...fields }` from a canvas gesture or property edit
 * @returns {string} new text (the original when the op is a no-op)
 */
function apply(text, op) {
  const entries = assignIds(parseLines(text, parseLine));
  let next = entries;
  let changed = false;

  switch (op.op) {
    case "addParticipant": {
      const id = uniquifyId(op.id ?? generateParticipantId(entries), entries);
      const label = op.label ?? id;
      next = [
        ...entries,
        synthEntry(
          entries.length,
          `participant ${id}${label !== id ? ` as ${label}` : ""}`,
          { kind: "participant", decl: "participant", id, label }
        ),
      ];
      changed = true;
      break;
    }

    case "addMessage":
    case "connect": {
      let from = op.from;
      let to = op.to;
      const textValue = op.text ?? null;
      if (!from || !to) {
        // Palette drop: derive from the declared participants.
        const declared = entries.filter((e) => e.kind === "participant").map((e) => e.id);
        if (declared.length < 2) break; // nothing sensible to connect
        from = from ?? declared.at(-1);
        to = to ?? declared[0];
      }
      const arrow = op.arrow ?? "->>";
      const exists = entries.some(
        (e) =>
          e.kind === "message" &&
          e.from === from &&
          e.to === to &&
          e.arrow === arrow &&
          (e.text ?? null) === textValue
      );
      if (exists) break; // no-op
      next = [
        ...entries,
        synthEntry(
          entries.length,
          `${from} ${arrow} ${to}${textValue ? `: ${textValue}` : ""}`,
          { kind: "message", from, to, arrow, text: textValue }
        ),
      ];
      changed = true;
      break;
    }

    case "addNote": {
      const declared = entries.filter((e) => e.kind === "participant").map((e) => e.id);
      const anchor = op.actor ?? declared.at(-1);
      if (!anchor) break; // no participant to anchor the note to
      const noteText = op.text ?? "Note";
      next = [
        ...entries,
        synthEntry(
          entries.length,
          `note over ${anchor}: ${noteText}`,
          { kind: "note", placement: "over", actorsRaw: anchor, text: noteText }
        ),
      ];
      changed = true;
      break;
    }

    case "remove": {
      const id = op.id;
      if (!id) break;
      const positional = /^i\d+$/.test(id);
      const survivors = new Set(
        entries.filter((e) => e.kind === "participant" && e.id !== id).map((e) => e.id)
      );
      let matched = false;
      next = entries.flatMap((entry) => {
        if (positional) {
          if (entry.kind === "message" || entry.kind === "note") {
            if (entry.eid === id) {
              matched = true;
              return null;
            }
            return entry;
          }
          return entry;
        }
        // Removing a participant: its declaration, its messages, and notes
        // re-anchor to a surviving participant (or drop when none remain).
        if (entry.kind === "participant" && entry.id === id) {
          matched = true;
          return null;
        }
        if (entry.kind === "message" && (entry.from === id || entry.to === id)) {
          matched = true;
          return null;
        }
        if (entry.kind === "note") {
          const anchors = entry.actorsRaw.split(/[, ]+/).filter(Boolean);
          if (anchors.includes(id)) {
            matched = true;
            const kept = anchors.filter((a) => a !== id);
            const reAnchor = kept[0] ?? [...survivors][0];
            if (!reAnchor) return null;
            return {
              ...entry,
              actorsRaw: (kept.length ? kept : [reAnchor]).join(", "),
            };
          }
        }
        return entry;
      }).filter((entry) => entry !== null);
      if (matched) changed = true;
      break;
    }

    case "setMessageText":
    case "setArrow": {
      next = entries.map((entry) => {
        if (entry.kind !== "message" || entry.eid !== op.id) return entry;
        changed = true;
        if (op.op === "setMessageText") return { ...entry, text: op.text ?? null };
        return { ...entry, arrow: op.arrow };
      });
      break;
    }

    case "setNoteText": {
      next = entries.map((entry) => {
        if (entry.kind !== "note" || entry.eid !== op.id) return entry;
        changed = true;
        return { ...entry, text: op.text ?? null };
      });
      break;
    }

    case "setParticipantLabel": {
      next = entries.map((entry) => {
        if (entry.kind !== "participant" || entry.id !== op.id) return entry;
        changed = true;
        return { ...entry, label: op.label || null };
      });
      break;
    }

    case "setProperty": {
      const kind = isPositionalId(op.id)
        ? entries.find((e) => e.eid === op.id)?.kind
        : entries.some((e) => e.kind === "participant" && e.id === op.id)
          ? "participant"
          : null;
      if (op.key === "arrow" && kind === "message") {
        return apply(text, { ...op, op: "setArrow", arrow: op.value });
      }
      if (op.key === "text") {
        if (kind === "message") return apply(text, { ...op, op: "setMessageText", text: op.value });
        if (kind === "note") return apply(text, { ...op, op: "setNoteText", text: op.value });
      }
      if (op.key === "label" && kind === "participant") {
        return apply(text, { ...op, op: "setParticipantLabel", label: op.value });
      }
      break;
    }

    case "addOperation": {

      if (op.kind !== "subDiagram") throw new Error(`sequence adapter: unknown addOperation kind "${op.kind}"`);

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
      throw new Error(`sequence adapter: unknown op "${op.op}"`);
  }

  if (!changed) return text;
  return serialize(next, text);
}

function isPositionalId(id) {
  return typeof id === "string" && /^i\d+$/.test(id);
}

/** Palette items offered on the left rail for sequence diagrams. */
function palette() {
  return [
    { op: "addParticipant", label: "Participant" },
    { op: "addMessage", label: "Message" },
    { op: "addNote", label: "Note" },
    { op: "addOperation", kind: "subDiagram", label: "Sub-diagram" },
  ];
}

/**
 * Property schema for a selected element.
 * @param {{ id: string, kind: "participant" | "message" | "note" } | null} element
 */
function properties(element) {
  if (!element) return [];
  if (element.kind === "message") {
    return [
      { key: "text", label: "Message", kind: "text" },
      {
        key: "arrow",
        label: "Arrow",
        kind: "select",
        options: ["->", "-->", "->>", "-->>", "--x", "-x", "--)", "-)"],
      },
    ];
  }
  if (element.kind === "note") {
    return [{ key: "text", label: "Text", kind: "text" }];
  }
  return [{ key: "label", label: "Label", kind: "text" }];
}

/**
 * Find the rendered DOM element for an element id.
 * @param {SVGElement} svg the rendered diagram svg
 * @param {string} id an actor id, or a positional `i{N}` id
 * @returns {SVGElement | null}
 */
function locate(svg, id) {
  if (!svg || typeof id !== "string") return null;
  const matches = [...svg.querySelectorAll("[data-id]")].filter(
    (el) => el.getAttribute("data-id") === id
  );
  if (matches.length === 0) return null;
  if (/^i\d+$/.test(id)) {
    return matches[0]; // message line or note group
  }
  return (
    matches.find((el) => el.getAttribute("data-et") === "participant") ??
    matches.find((el) => el.tagName === "g") ??
    matches[0]
  );
}

export const sequenceAdapter = {
  type: "sequence",
  parseLine,
  renderLine: render,
  parse,
  apply,
  palette,
  properties,
  locate,
};
