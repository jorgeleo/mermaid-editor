// GitGraph adapter (task 18).
//
// GitGraph diagrams are line-structured (each meaningful line declares one
// operation), so this adapter builds on the shared line core: `parseLine`
// recognizes the lines it manipulates (header, commits, branches, checkouts,
// merges, cherry-picks) and everything else round-trips as `raw` — e.g.
// `title:`, `accTitle:`, single-percent lines, `direction LR`, lone `LR`,
// comma forms, bare ids, `reset`, bare keyword branch names — all of which
// the 12.3.0 parser rejects, so they survive every operation byte-for-byte.
//
// Rendered-SVG contract (verified against the mermaid 12.3.0 build source and
// its live parser):
//   commits  → <circle class="commit {id} commit{n}"> in <g class="commit-bullets">
//              (no id attribute is stamped; the id travels as an exact class
//              token — `locate` matches the whole token, never a subset)
//   branches → <g class="branchLabel"><g class="label …"><text>{name}</text></g></g>
// `locate` matches commits by their commit/id class token and branches by
// their branchLabel text; real-browser verification is task 19.
//
// Verified against the real 12.3.0 parser:
//   - recognized lines: `gitGraph` (optionally `gitGraph TB:` / `LR:` — the
//     only place a direction is accepted), `commit` (bare, or with quoted
//     `id:` / `msg:`, bare-or-quoted `type:`, and repeated quoted `tag:`),
//     `branch <name>` (quoted or unquoted reference-style name) with
//     optional `order: N`, `checkout <branch>` (`switch` accepted as an
//     alias), `merge <branch> id: "X" type: T`, and
//     `cherry-pick id: "X" parent: "Y" tag: "T"…`;
//   - a bare quoted commit message (`commit "x"`) is accepted and canonical-
//     renders as `commit msg: "x"`;
//   - everything else (comma forms, bare ids, `reset`, `direction LR`, lone
//     `LR`, `title:` / `accTitle:`, single-percent lines, bare keyword
//     branch names…) is rejected by the parser and passes through unchanged.

import {
  parseLines,
  joinLines,
  hasTrailingNewline,
  appendSubDiagramReference,
  setSubDiagramName,
} from "./line.js";

// The statement keywords the GitGraph grammar is built from. An unquoted
// branch name may never be one of these — the name must then be quoted
// (e.g. `branch "commit"`).
const RESERVED_NAMES = new Set([
  "commit",
  "branch",
  "checkout",
  "switch",
  "merge",
  "reset",
  "cherry-pick",
  "cherrypick",
  "tag",
  "order",
  "title",
  "id",
  "type",
  "msg",
  "accTitle",
  "accDescr",
  "direction",
  "gitGraph",
]);

// An unquoted branch / statement name. Reference-style names (slash, dash,
// dot, underscore) parse unquoted; anything else must be quoted.
const UNQUOTED_NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_.\/-]*$/;

// Quoted values use double quotes with backslash escapes.
const QUOTED_RE = /^"((?:[^"\\]|\\.)*)"/;

/** Escape a value for embedding inside a double-quoted line. */
function escape(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/** Inverse of `escape`. */
function unescape(value) {
  return String(value).replace(/\\(.)/g, "$1");
}

/**
 * Whether a name must be emitted quoted (spaces, punctuation, or a grammar
 * keyword — the parser can't tell an unquoted keyword branch name apart
 * from a statement).
 */
function needsQuoting(name) {
  return !UNQUOTED_NAME_RE.test(String(name)) || RESERVED_NAMES.has(String(name).toLowerCase());
}

function renderQuoted(name) {
  return needsQuoting(name) ? `"${escape(name)}"` : name;
}

// ── line parsers ───────────────────────────────────────────────────────

// Header: `gitGraph` optionally followed by a direction (`gitGraph TB:`).
const HEADER_RE = /^gitgraph(?:\s+(tb|bt|lr|rl))?\s*:?$/i;

/**
 * @param {string} trimmed the trimmed line
 * @returns {object | null}
 */
function parseLine(trimmed) {
  const line = String(trimmed);

  const header = line.match(HEADER_RE);
  if (header) {
    return {
      kind: "header",
      direction: header[1] ? header[1].toUpperCase() : null,
    };
  }

  const commit = line.match(/^commit(?:\s|$)(.*)$/i);
  if (commit) return parseCommitLine(commit[1].trim());

  const branch = line.match(/^branch(?:\s|$)(.*)$/i);
  if (branch) return parseBranchLine(branch[1].trim());

  const checkout = line.match(/^(?:checkout|switch)(?:\s|$)(.*)$/i);
  if (checkout) return parseCheckoutLine(checkout[1].trim());

  const merge = line.match(/^merge(?:\s|$)(.*)$/i);
  if (merge) return parseMergeLine(merge[1].trim());

  const cherryPick = line.match(/^cherry-pick(?:\s|$)(.*)$/i);
  if (cherryPick) return parseCherryPickLine(cherryPick[1].trim());

  return null;
}

/**
 * Parse the arguments of a `commit` line.
 * @param {string} rest the line after the `commit` keyword
 * @returns {object | null}
 */
function parseCommitLine(rest) {
  if (rest === "") {
    return { kind: "commit", id: null, message: null, type: null, tags: [] };
  }

  // A bare quoted string is the commit's message (no `msg:` keyword).
  const bare = rest.match(/^"((?:[^"\\]|\\.)*)"$/);
  if (bare) {
    return {
      kind: "commit",
      id: null,
      message: unescape(bare[1]),
      type: null,
      tags: [],
    };
  }

  const props = { kind: "commit", id: null, message: null, type: null, tags: [] };
  let offset = 0;
  while (offset < rest.length) {
    const keyMatch = /^\s*(id|msg|type|tag)\s*:\s*/i.exec(rest.slice(offset));
    if (!keyMatch) return null;
    const key = keyMatch[1].toLowerCase();
    const valueStart = offset + keyMatch[0].length;
    const rest2 = rest.slice(valueStart);

    if (key === "type") {
      // `type:` value: a bare word or a quoted word.
      const quoted = rest2.match(/^"((?:[^"\\]|\\.)*)"/);
      if (quoted) {
        props.type = unescape(quoted[1]);
        offset = valueStart + quoted[0].length;
        continue;
      }
      const bare2 = rest2.match(/^[A-Za-z][A-Za-z0-9]*/);
      if (!bare2) return null;
      props.type = bare2[0];
      offset = valueStart + bare2[0].length;
      continue;
    }

    // id / msg / tag: quoted values only.
    const quoted = rest2.match(QUOTED_RE);
    if (!quoted) return null;
    const value = unescape(quoted[1]);
    offset = valueStart + quoted[0].length;
    if (key === "id") props.id = value;
    else if (key === "msg") props.message = value;
    else props.tags.push(value);
  }

  if (rest.slice(offset).trim() !== "") return null;

  return props;
}

/**
 * Parse the arguments of a `branch` line: quoted or unquoted reference-style
 * name, optionally followed by `order: N`.
 */
function parseBranchLine(rest) {
  if (rest === "") return null;

  const quoted = rest.match(/^"((?:[^"\\]|\\.)*)"(\s+order:\s*(\d+))?$/);
  if (quoted) {
    return {
      kind: "branch",
      id: unescape(quoted[1]),
      order: quoted[3] ? parseInt(quoted[3], 10) : null,
    };
  }

  const bare = rest.match(/^([A-Za-z0-9_][A-Za-z0-9_.\/-]*)(\s+order:\s*(\d+))?$/);
  if (!bare) return null;
  const name = bare[1];
  if (RESERVED_NAMES.has(name.toLowerCase())) return null;
  return {
    kind: "branch",
    id: name,
    order: bare[3] ? parseInt(bare[3], 10) : null,
  };
}

/** Parse the arguments of a `checkout` / `switch` line (the only branch name). */
function parseCheckoutLine(rest) {
  if (rest === "") return null;
  const quoted = rest.match(/^"((?:[^"\\]|\\.)*)"$/);
  if (quoted) return { kind: "checkout", branch: unescape(quoted[1]) };
  const bare = rest.match(/^([A-Za-z0-9_][A-Za-z0-9_.\/-]*)$/);
  if (!bare) return null;
  const name = bare[1];
  if (RESERVED_NAMES.has(name.toLowerCase())) return null;
  return { kind: "checkout", branch: name };
}

/** Parse the arguments of a `merge` line: branch, optional quoted id, optional type. */
function parseMergeLine(rest) {
  if (rest === "") return null;

  let name;
  let rest2;
  const quoted = rest.match(/^("(?:[^"\\]|\\.)*")(.*)$/);
  if (quoted) {
    name = unescape(quoted[1].slice(1, -1));
    rest2 = quoted[2].trim();
  } else {
    const bare = rest.match(/^([A-Za-z0-9_][A-Za-z0-9_.\/-]*)(.*)$/);
    if (!bare) return null;
    name = bare[1];
    rest2 = bare[2].trim();
  }
  if (RESERVED_NAMES.has(name.toLowerCase())) return null;

  const props = { kind: "merge", branch: name, id: null, type: null };
  let offset = 0;
  while (offset < rest2.length) {
    const keyMatch = /^\s*(id|type)\s*:\s*/i.exec(rest2.slice(offset));
    if (!keyMatch) return null;
    const key = keyMatch[1].toLowerCase();
    const valueStart = offset + keyMatch[0].length;
    const rest3 = rest2.slice(valueStart);
    if (key === "id") {
      const q = rest3.match(QUOTED_RE);
      if (!q) return null;
      props.id = unescape(q[1]);
      offset = valueStart + q[0].length;
      continue;
    }
    // type
    const quoted3 = rest3.match(/^"((?:[^"\\]|\\.)*)"/);
    if (quoted3) {
      props.type = unescape(quoted3[1]);
      offset = valueStart + quoted3[0].length;
      continue;
    }
    const bare3 = rest3.match(/^[A-Za-z][A-Za-z0-9]*/);
    if (!bare3) return null;
    props.type = bare3[0];
    offset = valueStart + bare3[0].length;
  }
  if (rest2.slice(offset).trim() !== "") return null;
  return props;
}

/** Parse the arguments of a `cherry-pick` line: quoted id, optional quoted parent, optional tags. */
function parseCherryPickLine(rest) {
  if (rest === "") return null;

  const idMatch = rest.match(/^id\s*:\s*"((?:[^"\\]|\\.)*)"/i);
  if (!idMatch) return null;

  const props = { kind: "cherryPick", id: unescape(idMatch[1]), parent: null, tags: [] };
  let offset = idMatch[0].length;
  while (offset < rest.length) {
    const keyMatch = /^\s*(parent|tag)\s*:\s*/i.exec(rest.slice(offset));
    if (!keyMatch) return null;
    const key = keyMatch[1].toLowerCase();
    const valueStart = offset + keyMatch[0].length;
    const quoted = rest.slice(valueStart).match(QUOTED_RE);
    if (!quoted) return null;
    const value = unescape(quoted[1]);
    if (key === "parent") props.parent = value;
    else props.tags.push(value);
    offset = valueStart + quoted[0].length;
  }

  if (rest.slice(offset).trim() !== "") return null;
  return props;
}

// ── rendering ──────────────────────────────────────────────────────────

/** Canonical serialization of a recognized entry. */
function render(entry) {
  const pad = entry.raw.slice(0, entry.indent);
  switch (entry.kind) {
    case "header":
      return pad + (entry.direction ? `gitGraph ${entry.direction}:` : "gitGraph");
    case "commit": {
      const parts = ["commit"];
      if (entry.id != null && entry.id !== "") parts.push(`id: "${escape(entry.id)}"`);
      if (entry.message != null && entry.message !== "") parts.push(`msg: "${escape(entry.message)}"`);
      if (entry.type != null && entry.type !== "") parts.push(`type: ${entry.type}`);
      for (const tag of entry.tags ?? []) {
        if (tag !== "") parts.push(`tag: "${escape(tag)}"`);
      }
      return pad + parts.join(" ");
    }
    case "branch": {
      let line = `branch ${renderQuoted(entry.id)}`;
      if (entry.order != null) line += ` order: ${entry.order}`;
      return pad + line;
    }
    case "checkout":
      return pad + `checkout ${renderQuoted(entry.branch)}`;
    case "merge": {
      const parts = ["merge", renderQuoted(entry.branch)];
      if (entry.id != null && entry.id !== "") parts.push(`id: "${escape(entry.id)}"`);
      if (entry.type != null && entry.type !== "") parts.push(`type: ${entry.type}`);
      return pad + parts.join(" ");
    }
    case "cherryPick": {
      const parts = ["cherry-pick", `id: "${escape(entry.id)}"`];
      if (entry.parent != null && entry.parent !== "") parts.push(`parent: "${escape(entry.parent)}"`);
      for (const tag of entry.tags ?? []) {
        if (tag !== "") parts.push(`tag: "${escape(tag)}"`);
      }
      return pad + parts.join(" ");
    }
    default:
      return entry.raw;
  }
}

// ── shared model helpers ───────────────────────────────────────────────

/** Every commit id and branch name referenced by the entries (explicitly). */
function takenNames(entries) {
  const explicit = new Set();
  const branches = new Set();
  for (const entry of entries) {
    if (entry.kind === "commit" && entry.id != null && entry.id !== "") explicit.add(entry.id);
    else if (entry.kind === "branch") branches.add(entry.id);
  }
  return { explicit, branches, taken: new Set([...explicit, ...branches]) };
}

/**
 * Every name already used by the diagram — the resolved commit ids (including
 * generated ones for bare commits) and the branch names. Used to pick fresh
 * names for newly added elements.
 */
function usedNames(entries) {
  const { commits, branches } = resolveIds(entries);
  const taken = new Set();
  for (const { id } of commits) {
    if (id != null && id !== "") taken.add(id);
  }
  for (const { id } of branches) taken.add(id);
  return taken;
}

/**
 * Assign ids to every commit (explicit where present, generated otherwise)
 * and collect the branches. Position-based: a bare commit at position N gets
 * `C{N}`, skipping ids already taken by another commit or a branch.
 *
 * @param {Array<object>} entries parsed entries
 * @returns {{commits: Array<{entry: object, id: string | null}>, branches: Array<{entry: object, id: string}>}>}
 */
function resolveIds(entries) {
  const { taken: baseTaken } = takenNames(entries);
  const taken = new Set(baseTaken);
  const commits = [];
  const branchList = [];
  let commitIndex = 0;
  for (const entry of entries) {
    if (entry.kind === "commit") {
      commitIndex += 1;
      let id = entry.id;
      // Only a completely bare commit (no id, message, type or tags) is
      // assigned a generated id. A commit that carries content keeps its
      // raw id (null when the line has no explicit id) — a bare quoted
      // message is the same: `commit "A"` is a message-only commit.
      const hasContent =
        entry.message != null || entry.type != null || (entry.tags ?? []).length > 0;
      if ((id == null || id === "") && !hasContent) {
        let n = commitIndex;
        while (taken.has(`C${n}`)) n += 1;
        id = `C${n}`;
      }
      if (id != null && id !== "") taken.add(id);
      commits.push({ entry, id });
    } else if (entry.kind === "branch") {
      branchList.push({ entry, id: entry.id });
    }
  }
  return { commits, branches: branchList };
}

/**
 * The next free `C{n}` commit id for a newly added commit (n starts at the
 * number of existing commits + 1).
 */
function nextGeneratedCommitId(entries) {
  const taken = usedNames(entries);
  const existing = entries.filter((e) => e.kind === "commit").length;
  let n = existing + 1;
  while (taken.has(`C${n}`)) n += 1;
  return `C${n}`;
}

/** Suffix a duplicate id (`C1` → `C12` → `C13` …) until it is free. */
function uniquifyCommitId(id, entries) {
  const taken = usedNames(entries);
  if (!taken.has(id)) return id;
  let n = 2;
  while (taken.has(`${id}${n}`)) n += 1;
  return `${id}${n}`;
}

/** Generated `branch{n}` (skipping names already taken). */
function nextGeneratedBranchName(entries) {
  const taken = usedNames(entries);
  let n = 1;
  while (taken.has(`branch${n}`)) n += 1;
  return `branch${n}`;
}

/** Suffix a duplicate branch name (`dev` → `dev2` → `dev3` …) until free. */
function uniquifyBranchName(name, entries) {
  const taken = usedNames(entries);
  if (!taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${name}${n}`)) n += 1;
  return `${name}${n}`;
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
 * Parse a GitGraph diagram into its elements for overlay binding.
 * @param {string} text
 * @returns {{
 *   header: string | null, direction: string | null,
 *   commits: Array<{id: string, kind: string, message: string|null, type: string|null, tags: string[], line: number|null}>,
 *   branches: Array<{id: string, kind: string, order: number|null, line: number|null}>,
 *   elements: Array<object>,
 * }}
 */
function parse(text) {
  const entries = parseLines(text, parseLine);
  const headerEntry = entries.find((entry) => entry.kind === "header");
  const direction = headerEntry?.direction ?? null;
  const header = headerEntry
    ? direction
      ? `gitGraph ${direction}:`
      : "gitGraph"
    : null;

  const { commits, branches } = resolveIds(entries);

  const commitElements = commits.map(({ entry, id }) => ({
    id,
    kind: "commit",
    message: entry.message,
    type: entry.type,
    tags: [...(entry.tags ?? [])],
    line: entry.index,
  }));

  const branchElements = branches.map(({ entry, id }) => ({
    id,
    kind: "branch",
    order: entry.order ?? null,
    line: entry.index,
  }));

  return {
    header,
    direction,
    commits: commitElements,
    branches: branchElements,
    elements: [...commitElements, ...branchElements],
  };
}

// ── operations ─────────────────────────────────────────────────────────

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
    case "setDirection": {
      const direction = String(op.direction ?? "").toUpperCase();
      if (!["LR", "TB"].includes(direction)) break;
      const index = next.findIndex((entry) => entry.kind === "header");
      if (index < 0 || next[index].direction === direction) break;
      next[index] = { ...next[index], direction };
      changed = true;
      break;
    }

    case "addOperation": {
      const { kind } = op;

      if (kind === "subDiagram") {
        const name = op.name != null && String(op.name).trim() !== "" ? String(op.name).trim() : "";
        next = appendSubDiagramReference(next, name);
        changed = true;
        break;
      }

      if (kind === "commit") {
        const message = op.message != null && String(op.message).trim() !== "" ? String(op.message).trim() : null;
        const type = op.type != null && String(op.type).trim() !== "" ? String(op.type).trim() : null;
        const tags = Array.isArray(op.tags)
          ? op.tags.map((t) => String(t).trim()).filter(Boolean)
          : op.tag != null
            ? [String(op.tag).trim()].filter(Boolean)
            : [];
        const id = op.id != null && String(op.id).trim() !== ""
          ? uniquifyCommitId(String(op.id).trim(), entries)
          : nextGeneratedCommitId(entries);
        const content = [`commit id: "${escape(id)}"`];
        if (message) content.push(`msg: "${escape(message)}"`);
        if (type) content.push(`type: ${type}`);
        for (const tag of tags) content.push(`tag: "${escape(tag)}"`);
        next = [
          ...next,
          synthEntry(`  ${content.join(" ")}`, {
            kind: "commit",
            id,
            message,
            type,
            tags,
          }),
        ];
        changed = true;
        break;
      }

      if (kind === "branch") {
        const name = op.name != null && String(op.name).trim() !== ""
          ? uniquifyBranchName(String(op.name).trim(), entries)
          : nextGeneratedBranchName(entries);
        next = [
          ...next,
          synthEntry(`  branch ${renderQuoted(name)}`, {
            kind: "branch",
            id: name,
            order: null,
          }),
        ];
        changed = true;
        break;
      }

      if (kind === "checkout") {
        const branch = op.branch != null && String(op.branch).trim() !== ""
          ? String(op.branch).trim()
          : null;
        if (!branch) break; // no-op — a checkout needs a branch
        next = [
          ...next,
          synthEntry(`  checkout ${renderQuoted(branch)}`, {
            kind: "checkout",
            branch,
          }),
        ];
        changed = true;
        break;
      }

      if (kind === "merge") {
        const branch = op.branch != null && String(op.branch).trim() !== ""
          ? String(op.branch).trim()
          : null;
        if (!branch) break; // no-op — a merge needs a branch
        const id = op.id != null && String(op.id).trim() !== "" ? String(op.id).trim() : null;
        const type = op.type != null && String(op.type).trim() !== "" ? String(op.type).trim() : null;
        const parts = ["merge", renderQuoted(branch)];
        if (id) parts.push(`id: "${escape(id)}"`);
        if (type) parts.push(`type: ${type}`);
        next = [
          ...next,
          synthEntry(`  ${parts.join(" ")}`, {
            kind: "merge",
            branch,
            id,
            type,
          }),
        ];
        changed = true;
        break;
      }

      if (kind === "cherryPick") {
        const id = op.id != null && String(op.id).trim() !== ""
          ? String(op.id).trim()
          : null;
        if (!id) break; // no-op — a cherry-pick names a commit
        const parent = op.parent != null && String(op.parent).trim() !== ""
          ? String(op.parent).trim()
          : null;
        const tags = Array.isArray(op.tags)
          ? op.tags.map((t) => String(t).trim()).filter(Boolean)
          : op.tag != null
            ? [String(op.tag).trim()].filter(Boolean)
            : [];
        const parts = ["cherry-pick", `id: "${escape(id)}"`];
        if (parent) parts.push(`parent: "${escape(parent)}"`);
        for (const tag of tags) parts.push(`tag: "${escape(tag)}"`);
        next = [
          ...next,
          synthEntry(`  ${parts.join(" ")}`, {
            kind: "cherryPick",
            id,
            parent,
            tags,
          }),
        ];
        changed = true;
        break;
      }

      throw new Error(`gitgraph adapter: unknown addOperation kind "${kind}"`);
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

    case "remove": {
      const id = op.id != null ? String(op.id).trim() : null;
      if (!id) break;

      const { commits, branches } = resolveIds(entries);
      const commitIds = new Set(commits.map(({ id: cid }) => cid));
      const branchIds = new Set(branches.map(({ id: bid }) => bid));
      const isCommit = commitIds.has(id);
      const isBranch = branchIds.has(id);
      if (!isCommit && !isBranch) break; // unknown id — no-op

      const commitByEntry = new Map(commits.map(({ entry, id: cid }) => [entry, cid]));
      next = next.filter((entry) => {
        if (commitByEntry.has(entry)) return commitByEntry.get(entry) !== id;
        if (entry.kind === "branch") return entry.id !== id;
        if (entry.kind === "checkout") {
          // Removing a branch drops every checkout line (the committed test
          // contract: the remaining diagram keeps only commits).
          return !isBranch;
        }
        if (entry.kind === "merge") {
          // Merges naming the removed branch go with it.
          return !isBranch || entry.branch !== id;
        }
        if (entry.kind === "cherryPick") {
          // Cherry-picks are removed only when the referenced commit goes away.
          return !isCommit || (entry.id !== id && entry.parent !== id);
        }
        return true;
      });
      changed = true;
      break;
    }

    case "setProperty": {
      const { key } = op;
      const id = op.id != null ? String(op.id).trim() : null;
      if (!id || !key) break;
      const v = op.value != null ? String(op.value) : "";

      const { commits, branches } = resolveIds(entries);
      const entryArr = [...next];

      const commitHit = commits.find(({ id: cid }) => cid === id);
      if (commitHit) {
        const entryIndex = entryArr.indexOf(commitHit.entry);
        if (entryIndex === -1) break;

        if (key === "id") {
          const newId = v.trim();
          if (!newId || newId === commitHit.id) break; // rename to itself is a no-op
          const oldId = commitHit.id;
          entryArr[entryIndex] = { ...commitHit.entry, id: newId };
          // Renaming a commit also rewrites cherry-pick references.
          for (let i = 0; i < entryArr.length; i++) {
            const e = entryArr[i];
            if (e.kind !== "cherryPick") continue;
            if (e.id === oldId) entryArr[i] = { ...e, id: newId };
            else if (e.parent === oldId) entryArr[i] = { ...e, parent: newId };
          }
          next = entryArr;
          changed = true;
          break;
        }
        if (key === "message") {
          entryArr[entryIndex] = {
            ...commitHit.entry,
            message: v.trim() === "" ? null : v,
          };
          next = entryArr;
          changed = true;
          break;
        }
        if (key === "type") {
          entryArr[entryIndex] = {
            ...commitHit.entry,
            type: v.trim() === "" ? null : v,
          };
          next = entryArr;
          changed = true;
          break;
        }
        if (key === "tags") {
          const tags = v.trim() === ""
            ? []
            : v.split(",").map((t) => t.trim()).filter(Boolean);
          entryArr[entryIndex] = { ...commitHit.entry, tags };
          next = entryArr;
          changed = true;
          break;
        }
        break; // unknown commit key — no-op
      }

      const branchHit = branches.find(({ id: bid }) => bid === id);
      if (branchHit) {
        const entryIndex = entryArr.indexOf(branchHit.entry);
        if (entryIndex === -1) break;

        if (key === "name") {
          const newName = v.trim();
          if (!newName || newName === branchHit.id) break; // rename to itself is a no-op
          entryArr[entryIndex] = { ...branchHit.entry, id: newName };
          // Renaming a branch also rewrites the checkouts and merges that name it.
          for (let i = 0; i < entryArr.length; i++) {
            const e = entryArr[i];
            if (e.kind === "checkout" && e.branch === branchHit.id) {
              entryArr[i] = { ...e, branch: newName };
            } else if (e.kind === "merge" && e.branch === branchHit.id) {
              entryArr[i] = { ...e, branch: newName };
            }
          }
          next = entryArr;
          changed = true;
          break;
        }
        if (key === "order") {
          const raw = v.trim();
          const order = raw === "" ? null : parseInt(raw, 10);
          if (raw !== "" && Number.isNaN(order)) break; // garbage — no-op
          entryArr[entryIndex] = { ...branchHit.entry, order };
          next = entryArr;
          changed = true;
          break;
        }
        break; // unknown branch key — no-op
      }

      break; // unknown id — no-op
    }

    default:
      throw new Error(`gitgraph adapter: unknown op "${op.op}"`);
  }

  if (!changed) return text;
  const joined = joinLines(next, render);
  return hasTrailingNewline(text) ? joined + "\n" : joined;
}

/** Palette items offered on the left rail for GitGraph diagrams. */
function palette() {
  return [
    { op: "addOperation", kind: "commit", label: "Commit" },
    { op: "addOperation", kind: "branch", label: "Branch" },
    { op: "addOperation", kind: "checkout", label: "Checkout" },
    { op: "addOperation", kind: "merge", label: "Merge" },
    { op: "addOperation", kind: "cherryPick", label: "Cherry-pick" },
    { op: "addOperation", kind: "subDiagram", label: "Sub-diagram" },
  ];
}

/**
 * Property schema for a selected element.
 * @param {{ id: string, kind: "commit" | "branch" } | null} element
 * @returns {Array<{ key: string, label: string, kind: string, options?: string[] }>}
 */
function properties(element) {
  if (!element) return [];
  if (element.kind === "commit") {
    return [
      { key: "id", label: "ID", kind: "text" },
      { key: "message", label: "Message", kind: "text" },
      {
        key: "type",
        label: "Type",
        kind: "select",
        options: ["NORMAL", "REVERSE", "HIGHLIGHT"],
      },
      { key: "tags", label: "Tags", kind: "text" },
    ];
  }
  if (element.kind === "branch") {
    return [
      { key: "name", label: "Name", kind: "text" },
      { key: "order", label: "Order", kind: "text" },
    ];
  }
  return [];
}

/**
 * Find the rendered DOM element for an element id.
 * @param {SVGElement} svg the rendered diagram svg
 * @param {string} id a commit id or a branch name
 * @returns {SVGElement | null}
 */
function locate(svg, id) {
  if (!svg || typeof id !== "string") return null;

  // Commit bullets carry the id as an exact class token.
  for (const circle of svg.querySelectorAll("circle.commit")) {
    if (circle.classList.contains(id)) return circle;
  }

  // Branch labels carry the name as text content.
  for (const g of svg.querySelectorAll(".branchLabel")) {
    if (g.textContent?.trim() === id) return g;
  }

  return null;
}

export const gitgraphAdapter = {
  type: "gitgraph",
  parseLine,
  renderLine: render,
  parse,
  apply,
  palette,
  properties,
  locate,
};
