// The line-oriented core shared by the per-type adapters.
//
// Mermaid's Part 1 diagram types are line-structured: each meaningful line
// declares or modifies exactly one element. Adapters therefore work on a
// flat list of line *entries* and the core guarantees the round-trip
// invariant:
//
//   join(parse(text)) === text   (byte-for-byte, including indentation)
//
// for every line the adapter does not recognize. Unrecognized lines are
// carried through as `raw` entries (original text, untouched), so an
// adapter only needs to understand the lines it manipulates; everything
// else (subgraphs, classDefs, click handlers, …) survives any operation.

/**
 * Split diagram text into indexed lines.
 * @param {string} text
 * @returns {Array<{index: number, raw: string, trimmed: string, indent: number, blank: boolean}>}
 */
export function splitLines(text) {
  const source = String(text ?? "");
  if (source === "") return [];
  const parts = source.split("\n");
  // A trailing newline produces a phantom empty part; it is re-added on join.
  if (parts.length > 1 && parts[parts.length - 1] === "") parts.pop();
  return parts.map((raw, index) => ({
    index,
    raw,
    trimmed: raw.trim(),
    indent: raw.length - raw.trimStart().length,
    blank: raw.trim() === "",
  }));
}

/**
 * Whether the source text ended with a newline (used to restore it on join).
 * @param {string} text
 * @returns {boolean}
 */
export function hasTrailingNewline(text) {
  const source = String(text ?? "");
  return source.endsWith("\n") && source.length > 1;
}

/**
 * Parse diagram text into entries, running the adapter's line parser on each
 * non-blank, non-comment line.
 *
 * @param {string} text the whole diagram
 * @param {(line: string) => object | null} parseLine adapter parser,
 *   receives the trimmed line and returns entry fields (`{ kind, id, ... }`)
 *   or `null` for a line it does not recognize.
 * @returns {Array<object>} entries in source order
 */
export function parseLines(text, parseLine) {
  return splitLines(text).map((line) => {
    if (line.blank) return { ...line, kind: "blank" };
    const subDiagramName = parseSubDiagramLine(line.trimmed);
    if (subDiagramName !== null) {
      return { ...line, kind: "subDiagram", name: subDiagramName };
    }
    if (line.trimmed.startsWith("%%")) return { ...line, kind: "comment" };
    const fields = parseLine(line.trimmed);
    if (fields) return { ...line, ...fields };
    return { ...line, kind: "raw" };
  });
}

/**
 * Serialize one entry. Pass-through kinds always use the original raw text.
 * @param {object} entry
 * @param {(entry: object) => string} render adapter renderer for recognized entries
 * @returns {string}
 */
export function renderLine(entry, render) {
  if (
    entry.kind === "raw" ||
    entry.kind === "blank" ||
    entry.kind === "comment" ||
    entry.kind === "subDiagram"
  ) {
    return entry.raw;
  }
  return render(entry);
}

/**
 * Join entries back into diagram text (no trailing newline).
 * @param {Array<object>} entries
 * @param {(entry: object) => string} render adapter renderer
 * @returns {string}
 */
export function joinLines(entries, render) {
  return entries.map((entry) => renderLine(entry, render)).join("\n");
}

/**
 * Full round-trip with trailing-newline preservation.
 * @param {string} text
 * @param {(line: string) => object | null} parseLine
 * @param {(entry: object) => string} render
 * @returns {string}
 */
export function roundTrip(text, parseLine, render) {
  const entries = parseLines(text, parseLine);
  const joined = joinLines(entries, render);
  return hasTrailingNewline(text) ? joined + "\n" : joined;
}

/**
 * Insert `entry` after the entry at `index` (or at the front for a negative
 * index), returning a new entry list. Used by adapter operations.
 * @param {Array<object>} entries
 * @param {number} index
 * @param {object} entry
 * @returns {Array<object>}
 */
export function insertAfter(entries, index, entry) {
  const out = [...entries];
  out.splice(index + 1, 0, entry);
  return out;
}

/**
 * Remove entries matching `predicate`, returning a new entry list.
 * @param {Array<object>} entries
 * @param {(entry: object) => boolean} predicate
 * @returns {Array<object>}
 */
export function removeEntries(entries, predicate) {
  return entries.filter((entry) => !predicate(entry));
}

// ── sub-diagram references (ADR-0004) ─────────────────────────────────────
//
// A sub-diagram reference is a canonical mermaid comment line:
//
//   %% sub-diagram: "<name>"
//
// It renders as nothing (a comment), round-trips byte-for-byte, and is the
// single source of truth for the parent→sub-diagram link in every adapter.
// Names are trimmed; a name containing a double quote cannot be
// represented in the line and is rejected.

const SUB_DIAGRAM_RE = /^%%\s*sub-diagram\s*:\s*"([^"]*)"\s*$/;

/**
 * Whether `trimmed` is a sub-diagram reference line (a `%%` comment of the
 * canonical form). Returns the trimmed name, or null.
 * @param {string} trimmed
 * @returns {string | null}
 */
function parseSubDiagramLine(trimmed) {
  const match = SUB_DIAGRAM_RE.exec(String(trimmed));
  if (!match) return null;
  return match[1].trim();
}

/** A canonical reference-line raw for a name, preserving the given indent. */
function renderSubDiagramReference(name, indent = 0) {
  const trimmed = String(name ?? "");
  if (trimmed.includes('"')) {
    throw new Error("sub-diagram reference name cannot contain a double quote");
  }
  const pad = " ".repeat(indent);
  return `${pad}%% sub-diagram: "${trimmed}"`;
}

/**
 * Every sub-diagram reference in the text, in source order.
 * @param {string} text
 * @returns {Array<{name: string, index: number}>}
 */
export function listSubDiagramReferences(text) {
  return parseLines(text, () => null)
    .filter((entry) => entry.kind === "subDiagram")
    .map((entry) => ({ name: entry.name, index: entry.index }));
}

/**
 * Append a reference line for `name` to the entry list (a new list).
 * @param {Array<object>} entries
 * @param {string} name
 * @returns {Array<object>}
 */
export function appendSubDiagramReference(entries, name) {
  const raw = renderSubDiagramReference(name, 0);
  const entry = {
    index: -1,
    raw,
    trimmed: raw.trim(),
    indent: 0,
    blank: false,
    kind: "subDiagram",
    name: String(name ?? ""),
  };
  return [...entries, entry];
}

/**
 * Remove every entry whose reference name matches `name` (a new list).
 * No-op for a missing name.
 * @param {Array<object>} entries
 * @param {string} name
 * @returns {Array<object>}
 */
export function removeSubDiagramReference(entries, name) {
  const target = String(name ?? "");
  return entries.filter(
    (entry) => !(entry.kind === "subDiagram" && entry.name === target),
  );
}

/**
 * Rewrite the name in reference line(s) whose name matches `oldName`,
 * in place (preserving the line's indent). No-op for a missing name or an
 * unchanged name. Pass `index` to target exactly one reference line (the
 * entry's `index`, i.e. its line number in the source text); without it,
 * every matching line is rewritten.
 * @param {Array<object>} entries
 * @param {string} oldName
 * @param {string} newName
 * @param {number | null} [index]
 * @returns {Array<object>}
 */
export function setSubDiagramName(entries, oldName, newName, index = null) {
  const target = String(newName ?? "");
  if (target.includes('"')) {
    throw new Error("sub-diagram reference name cannot contain a double quote");
  }
  const source = String(oldName ?? "");
  const targetIndex = index == null ? null : Number(index);
  return entries.map((entry) => {
    if (entry.kind !== "subDiagram" || entry.name !== source) return entry;
    if (targetIndex != null && entry.index !== targetIndex) return entry;
    if (entry.name === target) return entry;
    const raw = renderSubDiagramReference(target, entry.indent ?? 0);
    return { ...entry, name: target, raw, trimmed: raw.trim() };
  });
}
