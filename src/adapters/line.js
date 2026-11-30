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
    entry.kind === "comment"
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

// Editor-owned node links live in Mermaid comments so they stay in the
// canonical text and survive refreshes without changing rendered output.
const DIAGRAM_LINK_PREFIX = "%% mermaid-sketcher-link:";

/** Read an editor link comment, returning null for ordinary or malformed comments. */
function parseDiagramLinkComment(entry) {
  if (entry?.kind !== "comment" || !entry.trimmed.startsWith(DIAGRAM_LINK_PREFIX)) return null;
  try {
    const value = JSON.parse(entry.trimmed.slice(DIAGRAM_LINK_PREFIX.length).trim());
    if (typeof value?.id !== "string" || typeof value?.name !== "string") return null;
    return { id: value.id, name: value.name };
  } catch {
    return null;
  }
}

/** Attach any saved diagram links to matching parsed elements in place. */
export function attachDiagramLinks(elements, entries) {
  const links = new Map();
  for (const entry of entries) {
    const link = parseDiagramLinkComment(entry);
    if (link) links.set(link.id, link.name);
  }
  for (const element of elements) {
    if (links.has(String(element.id))) element.Link = links.get(String(element.id));
  }
  return elements;
}

/** List the editor-owned node links embedded in canonical diagram text. */
export function listDiagramLinks(text) {
  return parseLines(text, () => null)
    .map(parseDiagramLinkComment)
    .filter(Boolean);
}

/** Rename link metadata after an adapter renames a node id. */
export function renameDiagramLink(entries, oldId, newId) {
  return entries.map((entry) => {
    const link = parseDiagramLinkComment(entry);
    if (!link || link.id !== String(oldId)) return entry;
    const raw = DIAGRAM_LINK_PREFIX + " " + JSON.stringify({ id: String(newId), name: link.name });
    return { ...entry, raw, trimmed: raw.trim() };
  });
}

/** Remove link metadata when its node is removed. */
export function removeDiagramLink(entries, id) {
  const nodeId = String(id);
  return entries.filter((entry) => parseDiagramLinkComment(entry)?.id !== nodeId);
}

/**
 * Set or clear one node's saved diagram name while preserving all other text.
 * The adapter renderer is only used for recognized lines; comments pass through.
 */
export function setDiagramLink(text, parseLine, render, id, value) {
  const nodeId = String(id ?? "");
  if (!nodeId) return text;
  const entries = parseLines(text, parseLine);
  const existing = entries.filter((entry) => parseDiagramLinkComment(entry)?.id === nodeId);
  const name = String(value ?? "").trim();
  if (!name && existing.length === 0) return text;

  const next = entries.filter((entry) => parseDiagramLinkComment(entry)?.id !== nodeId);
  if (name) {
    const raw = DIAGRAM_LINK_PREFIX + " " + JSON.stringify({ id: nodeId, name });
    next.push({
      index: next.length,
      raw,
      trimmed: raw,
      indent: 0,
      blank: false,
      kind: "comment",
    });
  }

  const joined = joinLines(next, render);
  return hasTrailingNewline(text) ? joined + "\n" : joined;
}
