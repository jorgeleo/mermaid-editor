# Implementation Plan: Sub-diagrams and Block Diagrams

- Feature document: [sub-diagrams-and-block-diagrams.md](sub-diagrams-and-block-diagrams.md)
- Status: Implementing
- Review: Approved on 2026-11-29
- Created: 2026-11-29

## Scope note (why this batch)

The [Baseline Editor](baseline-editor.md) shipped the shared editor foundation plus the 6 structured Part 1 types. This feature extends that foundation in three ways:

1. **Block diagram as a 7th interactive type** — `block` moves from the read-only deferred list to the interactive Part 1 set (same treatment: palette, canvas overlay, properties, `locate`). Purpose: layout diagrams (architecture/system layouts).
2. **Sub-diagram references in every supported diagram** — a new shared contract ([ADR-0004](../decisions/ADR-0004-sub-diagram-references-are-canonical-text.md), Accepted): a comment line `%% sub-diagram: "<name>"` in the canonical mermaid text, recognized and round-tripped by every adapter, with a draggable "Sub-diagram" palette item and a square symbol on the canvas for each reference.
3. **The workflow around it** — a top toolbar (`New` / `Save` / `Import` / `Export` / `Library`), a right-hand palette + properties sidebar, and the library as a modal. Export produces one markdown document (parent block + recursively linked sub-diagram sections, copy to clipboard); import parses an `.md` file (heading + ` ```mermaid ` fence per diagram) into 1 library diagram per name, with overwrite confirmation.

The 26 remaining deferred types stay read-only. No new runtime dependencies.

## Test setup

- Test command: `npx vitest run` — single file: `npx vitest run src/adapters/block.test.js`
- Full-suite command: `npm test`
- Baseline before implementation: **328 tests passing in 21 files (2026-11-29)** — every one of those must keep passing.
- Environment: vitest + happy-dom, dev-only, never shipped ([ADR-0003](../decisions/ADR-0003-dev-only-test-tooling.md), Accepted). Dev prerequisite: Node.js ≥ 20.

## Test scenarios

Every scenario below has at least one unit test.

| Scenario | Type | Test | Task |
|---|---|---|---|
| `block` in the selector as interactive (7 total); other types unchanged | Happy | properties: type list; types: catalog | 2 |
| Block parses header (`block-beta`/`block`), columns, blocks with shapes and spans, `space`, sections (`block:ID … end`), plain `a --> b` edges | Happy | block: parse | 2 |
| Block round-trips unrecognized lines byte-for-byte (style lines, arrow shapes, sub-diagram comments, anything else) | Edge | block: pass-through | 2 |
| Block add block (generated `B{n}` id, uniquify), edit/rename block label, remove block (removes its incident edges), add section (nested group with one new block) | Happy/Edge | block: ops | 2 |
| Block palette (block / section / sub-diagram chips) + properties panel (block label, section id) + `locate` | Happy | block: ops | 2 |
| Sub-diagram references are parsed, listed, round-tripped byte-for-byte by every adapter (empty name tolerated) | Happy/Edge | line: sub-diagram | 1 |
| Every interactive adapter offers the "Sub-diagram" palette chip; drop appends the reference line | Happy | per-adapter palette + apply | 1, 2, 3 |
| Symbol strip renders one square per reference; removing the line removes the symbol | Happy/Edge | canvas: symbols | 3 |
| Click on the symbol prompts for a missing name (cancel = no-op); the name is written into the text | Happy/Failure | main: symbol flow | 3 |
| Drop a Sub-diagram chip → reference line + symbol appear in the canvas | Happy | main: drop | 3 |
| Inner view opens a named sub-diagram (full editor); back returns to the parent | Happy | main: inner view | 4 |
| Missing name → offer to create → a new empty diagram of the same type opens; the sub-diagram autosaves as its own draft | Happy/Edge | main: inner view | 4 |
| Toolbar exposes New/Save/Import/Export/Library; `New` resets to an empty diagram; `Save` runs the save-with-overwrite-confirm flow | Happy/Failure | shell: toolbar; main: New/Save | 5 |
| Sidebar layout (palette + properties in the right-hand bar); library modal open/close | Happy | shell: layout; main: modal | 5 |
| Export: parent block + linked recursive sub-diagram sections; anchors resolve to the same file | Happy | markdown: export | 6 |
| Export with a missing sub-diagram: still exports; the link is marked as missing | Failure | markdown: export | 6 |
| Export with a transitive self-reference: no infinite recursion; cycle surfaced as a warning | Edge | markdown: export | 6 |
| Import: 1 diagram per heading + mermaid fence | Happy | markdown: import | 7 |
| Import: existing name → confirm before overwrite | Edge | markdown: import | 7 |
| Import: fence without a heading → skipped with a warning; heading without a fence → skipped with a warning | Edge | markdown: import | 7 |
| Import: malformed fence → the diagram is imported as unsaved text (existing validation behavior shows the banner) | Failure | markdown: import | 7 |
| Full suite green; plan Completed | — | `npm test` | 8 |

## Tasks

| # | Task | Tests | Status |
|---|---|---|---|
| 1 | Sub-diagram reference line — shared contract + all-adapter palette chips | line: sub-diagram; per-adapter palette | Implementing |
| 2 | Block diagram adapter | block: parse; block: ops; types: catalog | Planned |
| 3 | Sub-diagram symbol — canvas strip + prompt flow | canvas: symbols; main: symbol flow | Planned |
| 4 | Inner view navigation | main: inner view | Planned |
| 5 | Toolbar + right-hand sidebar + library modal | shell: toolbar/layout; main: New/Save/modal | Planned |
| 6 | Export (markdown) | markdown: export; main: export | Planned |
| 7 | Import (markdown) | markdown: import; main: import | Planned |
| 8 | Verification + docs | npm test (full suite) | Planned |

### Task 1: Sub-diagram reference line — shared contract + all-adapter palette chips

- Status: Implementing
- Tests: `src/adapters/line.test.js` (extend); per-adapter `palette` tests (`src/adapters/*.test.js`)
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action | Unit test(s) | Verification command | Expected |
|---|---|---|---|---|
| 1.1 | Write failing tests: `parseLines` recognizes `%% sub-diagram: "Name"` as a `subDiagram` entry (name trimmed, indent preserved); `listSubDiagramReferences(text)` returns `[{ name, index }]` in source order, empty/whitespace names tolerated; the line round-trips byte-for-byte; helpers `appendSubDiagramReference`, `removeSubDiagramReference(entries, name)`, `setSubDiagramName(entries, oldName, newName)` — update in place, remove is a no-op for a missing name | line: sub-diagram | `npx vitest run src/adapters/line.test.js` | FAIL (red) |
| 1.2 | Implement the above in `src/adapters/line.js` (recognition in `parseLines`, the list/append/remove/set-name helpers, `joinLines`/`renderLine` handling so existing raw comment lines behave unchanged) | line: sub-diagram | `npx vitest run src/adapters/line.test.js` | PASS (green) |
| 1.3 | Write failing tests: each of the 6 existing adapters' `palette()` includes `{ op: "addOperation", kind: "subDiagram", label: "Sub-diagram" }` as the last chip | per-adapter: palette | `npx vitest run src/adapters/flowchart.test.js src/adapters/sequence.test.js src/adapters/class.test.js src/adapters/state.test.js src/adapters/er.test.js src/adapters/gitgraph.test.js` | FAIL (red) |
| 1.4 | Add the chip to the 6 adapters' `palette()` | per-adapter: palette | same as above | PASS (green) |

### Task 2: Block diagram adapter

- Status: Planned
- Tests: `src/adapters/block.test.js` (new), `src/model/types.test.js` (extend), `src/adapters/index.js` (registry test in `block.test.js`)
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action | Unit test(s) | Verification command | Expected |
|---|---|---|---|---|
| 2.1 | Write failing tests — parse: `block-beta`/`block` headers (canonical render `block-beta`), `columns N` (recognized), blocks with shapes (`["Label"]`, `("Label")`, `(("Label"))`, `{"Label"}` …), `id:N` column spans, `space` pass-through, sections (`block:ID` … `end`), plain `a --> b` edges, `style` lines and unrecognized lines pass through byte-for-byte; `elements` = blocks + sections in source order with stable ids (blocks by their `id`; sections by their `block:` id) | block: parse | `npx vitest run src/adapters/block.test.js` | FAIL (red) |
| 2.2 | Implement the parser + canonical renderer in `src/adapters/block.js` (stateful `parse`/`apply` over section regions, like the state adapter) | block: parse | `npx vitest run src/adapters/block.test.js` | PASS (green) |
| 2.3 | Write failing tests — ops: add block (generated `B{n}` id, uniquified), edit/rename block (label), remove block (block line + incident plain edges), add section (nested group with one new block, generated id + uniquify), remove section (the whole region), palette (block / section / sub-diagram chips), properties (block → ID + Label; section → ID), `locate` | block: ops | `npx vitest run src/adapters/block.test.js` | FAIL (red) |
| 2.4 | Implement ops + palette + properties + `locate`; register the adapter in `src/adapters/index.js`; flip `block` in `src/model/types.js` to `interactive: true` (with `stub: "block-beta\n"`) | block: ops | `npx vitest run src/adapters/block.test.js src/model/types.test.js` | PASS (green) |
| 2.5 | Write failing tests — the registry confirms `block` registers interactively and the selector lists it; extend the type-catalog tests | types: catalog | `npx vitest run src/model/types.test.js` | PASS (green) — if already green, keep a regression test |

### Task 3: Sub-diagram symbol — canvas strip + prompt flow

- Status: Planned
- Tests: `src/views/canvas.test.js` (extend), `src/main.test.js` (extend)
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action | Unit test(s) | Verification command | Expected |
|---|---|---|---|---|
| 3.1 | Write failing tests — the canvas renders a symbol strip with one square per `%% sub-diagram:` reference (title "Sub-diagram", name as visible text when set, generated square per reference), updates on re-render, hides when references are removed | canvas: symbols | `npx vitest run src/views/canvas.test.js` | FAIL (red) |
| 3.2 | Implement the symbol strip in `src/views/canvas.js` (a `.canvas__symbols` strip fed by `listSubDiagramReferences(parse(text))`; click → injected `onSymbolClick(name)`; removed when the reference is removed) | canvas: symbols | `npx vitest run src/views/canvas.test.js` | PASS (green) |
| 3.3 | Write failing tests — the drop wiring: `addOperation kind: "subDiagram"` appends the reference line; a symbol appears; clicking a named symbol dispatches the navigation op; the name prompt (injected `prompt`) writes the name into the line in place; cancel = no-op; the symbol shows the new name | main: symbol flow | `npx vitest run src/main.test.js` | FAIL (red) |
| 3.4 | Implement the drop + prompt wiring in `src/main.js` (`prompt` dependency injected, alongside the existing `confirm`) | main: symbol flow | `npx vitest run src/main.test.js` | PASS (green) |

### Task 4: Inner view navigation

- Status: Planned
- Tests: `src/main.test.js` (extend)
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action | Unit test(s) | Verification command | Expected |
|---|---|---|---|---|
| 4.1 | Write failing tests — clicking a named symbol loads the named sub-diagram into the workspace (text + name), a back-to-parent control appears, edits persist (the sub-diagram draft saves), and the back control restores the parent (text + name); a missing name prompts and offers to create a new empty diagram of the same type (saved on first save); the back control is hidden when no parent is open | main: inner view | `npx vitest run src/main.test.js` | FAIL (red) |
| 4.2 | Implement the navigation stack + back control in `src/main.js` and the shell's back button | main: inner view | `npx vitest run src/main.test.js` | PASS (green) |

### Task 5: Toolbar + right-hand sidebar + library modal

- Status: Planned
- Tests: `src/shell.test.js` (extend), `src/main.test.js` (extend), `src/views/library.test.js` (extend)
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action | Unit test(s) | Verification command | Expected |
|---|---|---|---|---|
| 5.1 | Write failing tests — the shell renders a top toolbar (`New` / `Save` / `Import` / `Export` / `Library`) and the right-hand sidebar (palette + properties in one aside); the library is no longer a persistent aside; canvas/text tabs remain below the toolbar | shell: layout | `npx vitest run src/shell.test.js` | FAIL (red) |
| 5.2 | Implement the toolbar + sidebar in `src/shell.js` and the layout in `src/styles.css`; mount the library inside a modal in `src/main.js` (library view created once, inside the modal) | shell: layout | `npx vitest run src/shell.test.js` | PASS (green) |
| 5.3 | Write failing tests — the `New` flow (fresh empty diagram of the current type, navigation stack cleared, draft reset); the `Save` flow (name prompt defaults to the current name, saves to the library, overwrite asks for confirmation); the library modal open/close | main: New/Save; main: modal | `npx vitest run src/main.test.js` | FAIL (red) |
| 5.4 | Implement the `New`/`Save`/`Library` wiring in `src/main.js` | main: New/Save; main: modal | `npx vitest run src/main.test.js` | PASS (green) |

### Task 6: Export (markdown)

- Status: Planned
- Tests: `src/model/markdown.test.js` (new), `src/main.test.js` (extend)
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action | Unit test(s) | Verification command | Expected |
|---|---|---|---|---|
| 6.1 | Write failing tests — `buildExportMarkdown({ name, text, lookup, visited })`: the parent's mermaid block is included (with its reference lines intact); each direct reference gets its own `## Sub-diagram: <name>` section with a link under the parent; sections recurse (a sub-diagram's own references get their own sections); the markdown links use the GitHub-style anchor slug (`#sub-diagram-<slug>`); a missing sub-diagram → the link is marked missing and the export continues; a transitive cycle → no infinite recursion and a cycle warning | markdown: export | `npx vitest run src/model/markdown.test.js` | FAIL (red) |
| 6.2 | Implement `src/model/markdown.js` in `src/model/markdown.js` (pure, no DOM, no clock) | markdown: export | `npx vitest run src/model/markdown.test.js` | PASS (green) |
| 6.3 | Write failing tests — the toolbar `Export` wiring: the markdown is built from the current document + the library, shown in the export modal, and copied to the clipboard (via an injected clipboard API; the modal shows the text) | main: export | `npx vitest run src/main.test.js` | FAIL (red) |
| 6.4 | Implement the export wiring in `src/main.js` (export modal + clipboard; no file download) | main: export | `npx vitest run src/main.test.js` | PASS (green) |

### Task 7: Import (markdown)

- Status: Planned
- Tests: `src/model/markdown.test.js` (extend), `src/main.test.js` (extend)
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action | Unit test(s) | Verification command | Expected |
|---|---|---|---|---|
| 7.1 | Write failing tests — `parseImportMarkdown(markdown)`: 1 diagram per heading + fence (name from the heading, trimmed; heading levels 1–6); a fence with no heading → skipped with a warning; a heading with no fence → skipped with a warning; empty/unreadable input → a warning; malformed mermaid in a fence → the diagram is returned with the text intact (the app's existing validation behavior shows the banner) | markdown: import | `npx vitest run src/model/markdown.test.js` | FAIL (red) |
| 7.2 | Implement `parseImportMarkdown` in `src/model/markdown.js` | markdown: import | `npx vitest run src/model/markdown.test.js` | PASS (green) |
| 7.3 | Write failing tests — the toolbar `Import` wiring: file picker → read → parse → each diagram is saved to the library (existing name → confirm overwrite, decline → skipped); a summary status line reports `N imported, M skipped`; malformed text is saved and the banner shows on load | main: import | `npx vitest run src/main.test.js` | FAIL (red) |
| 7.4 | Implement the import wiring in `src/main.js` (file picker, parse, save-with-confirm) | main: import | `npx vitest run src/main.test.js` | PASS (green) |

### Task 8: Verification + docs

- Status: Planned
- Tests: `npm test` (full suite, 21 files + 328 tests baseline)
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action | Unit test(s) | Verification command | Expected |
|---|---|---|---|---|
| 8.1 | Run the full suite; if anything was broken, fix the regression or get approval before proceeding | npm test | `npm test` | PASS (green) — all tests pass |
| 8.2 | Set the feature document status to Approved (date), flip ADR-0004 to Accepted (date), update the PROJECT.md scope note from "draft" to the implemented state, and record the final suite result + date in this plan | — | — | docs current |

## Definition of done

- [ ] Every task is Completed (its tests pass).
- [ ] Full suite passes: `npm test` (all 328+ pre-existing tests keep passing — no regressions).
- [ ] Every scenario in the table above has a passing test.
- [ ] Feature document status is Approved; ADR-0004 is Accepted; PROJECT/ARCHITECTURE live docs reflect the implemented state.
- [ ] Manual acceptance sweep (Chrome, Firefox, Safari) completed against the feature document's acceptance criteria.

Completed: Not yet

## Approval note

Recorded on approval: feature document status set to Approved, ADR-0004 promoted to Accepted (both 2026-11-29). Task statuses switch from Planned → Implementing → Completed as the work proceeds.
