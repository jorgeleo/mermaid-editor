# Implementation Plan: Baseline Editor (Part 1)

- Feature document: [baseline-editor.md](baseline-editor.md)
- Status: Implementing
- Review: Approved on 2026-11-25
- Created: 2026-11-25

## Scope note (why "Part 1")

The feature's original "all types" scope spans mermaid v12.3's **32** diagram types. On 2026-11-25 the developer scoped the implementation to **Part 1**: the shared editor foundation plus the **6 structured types — flowchart, sequence, class, state, ER, GitGraph**. The remaining 26 types (pie, gantt, mindmap, C4, block, swimlanes, sankey, xy, kanban, packet, architecture, radar, timeline, userjourney, quadrant, requirement, usecase, treemap, venn, ishikawa, wardley, cynefin, treeview, eventmodeling, agentflow, zenuml) **render read-only on the canvas**; their interactive editing is a deferred future feature. The feature document was updated to match.

Current scope refinement (2026-11-29): Block is interactive and Git Graph is read-only. The six editable types are flowchart, sequence, class, state, ER, and Block; Git Graph remains detectable/renderable and supports direction changes. This current scope supersedes the original Part 1 list above.

## Test setup

- Test command: `npx vitest run` — single file: `npx vitest run src/model/document.test.js`
- Full-suite command: `npm test`
- Baseline before implementation: no code and no tests exist (new project); task 1 creates the infrastructure. "No regressions" means the whole suite is green at the end.
- Environment: vitest + happy-dom, dev-only, never shipped ([ADR-0003](../decisions/ADR-0003-dev-only-test-tooling.md)). Tests are colocated `src/**/*.test.js`. Both external libraries are reached only through `src/libs/mermaid.js` and `src/libs/codemirror.js` shims, which unit tests mock — no CDN access from tests.
- Manual verification: open `index.html` in Chrome / Firefox / Safari (internet required for the two CDN libraries).

## Test scenarios

| Scenario                                                                   | Type          | Test                                | Task   |
| -------------------------------------------------------------------------- | ------------- | ----------------------------------- | ------ |
| Shell mounts tabs, palette, properties, and library panels                 | Happy         | shell: mounts all panels            | 2      |
| A CDN library fails to load → visible error notice, no crash               | Failure       | shell: missing shim shows notice    | 2      |
| Model stores text and round-trips it through the versioned payload         | Happy         | document: stores + round-trips      | 3      |
| Type is detected from the text's first line (each Part 1 type)             | Happy         | document: detects type              | 3      |
| Unknown/deferred type in text → `unknown`, read-only canvas                | Edge          | document: unknown type              | 3      |
| Type change without confirmation is rejected                               | Failure       | document: rejects unconfirmed       | 3      |
| Validation of valid / invalid text via the mermaid integration             | Happy/Failure | mermaid: validate ok/err            | 5      |
| Valid render → SVG; invalid → canvas keeps the last good SVG               | Happy/Failure | mermaid + canvas: last-good         | 5, 8   |
| Library save / load / rename / delete                                      | Happy         | persistence: CRUD                   | 4      |
| Saving over an existing name requires the overwrite flag                   | Edge          | persistence: overwrite              | 4      |
| Quota/full storage failure → in-memory fallback + warning                  | Failure       | persistence: quota                  | 4      |
| Corrupt or version-mismatched payload → discard + warning                  | Edge          | persistence: corrupt                | 4      |
| Refresh restores the autosaved draft                                       | Happy         | persistence: restore; main: restore | 4, 12  |
| Text view syncs its value with the model in both directions                | Happy         | text: value sync                    | 6      |
| Invalid text → error banner; valid again → banner hidden                   | Failure       | text: banner                        | 6      |
| Mermaid stream mode highlights keywords, arrows, strings, comments         | Happy         | text: highlighting                  | 6      |
| Adapter registry exposes methods, palette, and properties per type         | Happy         | registry: per type                  | 7      |
| Line core round-trips unrecognized lines unchanged (pass-through)          | Edge          | line: pass-through                  | 7      |
| Canvas binds elements from the rendered SVG and re-binds after re-render   | Happy         | canvas: bind/rebind                 | 8      |
| Clicking an element selects it and updates the properties panel            | Happy         | canvas: select                      | 8      |
| Dropping a palette item dispatches the add operation                       | Happy         | overlay: drop                       | 9      |
| Dragging from node A onto node B dispatches connect                        | Happy         | overlay: connect                    | 9      |
| Delete affordance dispatches the remove operation                          | Happy         | overlay: delete                     | 9      |
| Type selector offers only the 6 interactive types; read-only types remain detectable and render-only when loaded from text | Edge | properties: type list | 10 (updated 2026-11-29) |
| Type change → confirm → empty new diagram of the new type                  | Happy         | properties + main: type switch      | 10, 12 |
| Library UI: save (with name, overwrite confirm), load, new, rename, delete | Happy         | library: flows                      | 11     |
| Text edit re-renders the canvas (text → canvas sync)                       | Happy         | main: text→canvas                   | 12     |
| Invalid text → banner + last good canvas; valid again → sync resumes       | Failure       | main: invalid loop                  | 12     |
| Canvas operation updates the text (canvas → text sync)                     | Happy         | main: canvas→text                   | 12     |
| Flowchart: parses nodes with shapes, edges with labels, direction          | Happy         | flowchart: parse                    | 13     |
| Flowchart: subgraph/click/classDef lines survive round-trip (pass-through) | Edge          | flowchart: pass-through             | 13     |
| Flowchart: palette lists all 53 expanded shapes; dropping one adds a node; duplicate id gets a unique suffix | Happy/Edge | flowchart: palette + addNode | 13 |
| Flowchart: connect creates a labeled edge                                  | Happy         | flowchart: addEdge                  | 13     |
| Flowchart: deleting a node also removes its incident edges                 | Edge          | flowchart: deleteNode               | 13     |
| Flowchart: delete edge; set label / shape / direction                      | Happy         | flowchart: ops                      | 13     |
| Sequence: parses participants, messages, notes                             | Happy         | sequence: parse                     | 14     |
| Sequence: add participant / add message (arrow + kind)                     | Happy         | sequence: add                       | 14     |
| Sequence: deleting a participant removes its messages                      | Edge          | sequence: delete                    | 14     |
| Class: parses classes and relationships; add class / relationship          | Happy         | class: parse + add                  | 15     |
| Class: deleting a class removes its relationships; set members             | Edge          | class: delete/set                   | 15     |
| State: parses states (incl. `[*)` and labeled transitions                  | Happy         | state: parse                        | 16     |
| State: add state / transition; set label; delete state cleans transitions  | Happy/Edge    | state: ops                          | 16     |
| ER: parses entities and relationships with cardinality                     | Happy         | er: parse                           | 17     |
| ER: add entity / relationship; set cardinality; delete entity cleans rels  | Happy/Edge    | er: ops                             | 17     |
| GitGraph: parses operations; add/delete of all 5 kinds; no connect exposed | Happy/Edge    | gitgraph: ops                       | 18     |
| A deferred type in the text renders on the canvas read-only                | Edge          | main: read-only                     | 12, 18 |

## Tasks

| #   | Task                                         | Tests                                   | Status       |
| --- | -------------------------------------------- | --------------------------------------- | ------------ |
| 1   | Test infrastructure (ADR-0003)               | setup: sanity, dom, storage             | Completed    |
| 2   | App shell + CDN wiring                       | shell: panels, load failure             | Completed    |
| 3   | Document model                               | document: store, detect, type change    | Completed    |
| 4   | Persistence (library + draft)                | persistence: CRUD, draft, failures      | Completed    |
| 5   | Mermaid integration (validate/render)        | mermaid: validate, render, last-good    | Completed    |
| 6   | Text view (CodeMirror + mermaid mode)        | text: sync, banner, highlighting        | Completed    |
| 7   | Adapter framework (line core + registry)     | line: pass-through; registry: per type  | Completed    |
| 8   | Canvas view + overlay (render, bind, select) | canvas: render, bind, select, last-good | Completed    |
| 9   | Canvas interactions (drop, connect, delete)  | overlay: drop, connect, delete          | Completed    |
| 10  | Properties panel + type selector             | properties: list, type change, props    | Completed    |
| 11  | Library UI                                   | library: save/load/new/rename/delete    | Implementing |
| 12  | Sync wiring (main)                           | main: both loops, restore, read-only    | Completed    |
| 13  | Flowchart adapter                            | flowchart: parse, ops                   | Completed    |
| 14  | Sequence adapter                             | sequence: parse, ops                    | Completed    |
| 15  | Class adapter                                | class: parse, ops                       | Completed    |
| 16  | State adapter                                | state: parse, ops                       | Completed    |
| 17  | ER adapter                                   | er: parse, ops                          | Completed    |
| 18  | GitGraph adapter + read-only deferred types  | gitgraph: ops; main: read-only          | Completed    |
| 19  | Manual acceptance sweep (real browsers)      | manual checklist (feature doc)          | Planned      |

### Task 1: Test infrastructure (ADR-0003)

- Status: Completed
- Tests: `test/setup/sanity.test.js`
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                                                                                                                  | Unit test(s)              | Verification command | Expected                                  |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | -------------------- | ----------------------------------------- |
| 1.1  | Write failing sanity tests (module loads, `document` exists, `localStorage` works)                                                                                                                                      | setup: sanity/dom/storage | `npx vitest run`     | FAIL (red — no runner)                    |
| 1.2  | Add `package.json` (private, type:module, `test` scripts, devDeps: vitest + happy-dom), `vitest.config.js` (environment: happy-dom, include `src/**/*.test.js` + `test/**`), `.gitignore` (node_modules); `npm install` | —                         | `npm test`           | FAIL (red — tests still fail: no DOM env) |
| 1.3  | Configure happy-dom environment                                                                                                                                                                                         | setup: dom, storage       | `npm test`           | PASS (green)                              |
| 1.4  | Verify node prerequisite note (Node ≥ 20) in ENGINEERING.md                                                                                                                                                             | —                         | `npm test`           | PASS (green)                              |

### Task 2: App shell + CDN wiring

- Status: Completed
- Tests: `src/shell.test.js`
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                                                                                                                       | Unit test(s)         | Verification command               | Expected                   |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ---------------------------------- | -------------------------- |
| 2.1  | Write failing tests: shell mounts the two tabs, palette, properties, and library panels                                                                                                                                      | shell: mounts panels | `npx vitest run src/shell.test.js` | FAIL (red)                 |
| 2.2  | Implement `index.html` (layout, CSS link, pinned CDN tags: mermaid 12.3.0 `dist/mermaid.min.js` browser build, CodeMirror 5.65.21), `src/libs/mermaid.js` + `src/libs/codemirror.js` shims, `src/shell.js`, `src/styles.css` | shell: mounts panels | `npx vitest run src/shell.test.js` | PASS (green)               |
| 2.3  | Write failing tests: a missing shim (simulated CDN failure) shows a visible error notice and the app does not crash                                                                                                          | shell: missing shim  | `npx vitest run src/shell.test.js` | FAIL (red)                 |
| 2.4  | Implement graceful library-load failure handling in `main.js` bootstrap                                                                                                                                                      | shell: missing shim  | `npx vitest run src/shell.test.js` | PASS (green)               |
| 2.5  | Manual: open `index.html` — shell renders with empty tabs and panels                                                                                                                                                         | —                    | browser                            | both tabs + panels visible |

### Task 3: Document model

- Status: Completed
- Tests: `src/model/document.test.js`
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                                                                                                    | Unit test(s)                                        | Verification command                        | Expected     |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------- | ------------ |
| 3.1  | Write failing tests: stores/returns text; versioned payload round-trip (version: 1)                                                                                                                       | document: stores + round-trips                      | `npx vitest run src/model/document.test.js` | FAIL (red)   |
| 3.2  | Implement `src/model/document.js` (text, type, name, payload get/set)                                                                                                                                     | document: stores + round-trips                      | `npx vitest run src/model/document.test.js` | PASS (green) |
| 3.3  | Write failing tests: type detected from first line (flowchart/graph, sequence, class, state, er, gitgraph); unknown → `unknown`; unconfirmed type change rejected; confirmed type change replaces content | document: detect type; unknown; rejects unconfirmed | `npx vitest run src/model/document.test.js` | FAIL (red)   |
| 3.4  | Implement detection + `changeType({confirmed})`                                                                                                                                                           | document: detect/unknown/change                     | `npx vitest run src/model/document.test.js` | PASS (green) |
| 3.5  | Refactor: keep mutation surface minimal (setText, changeType, payload); model stays the only text owner                                                                                                   | all document tests                                  | `npm test`                                  | PASS (green) |

### Task 4: Persistence (library + draft)

- Status: Completed
- Tests: `src/model/persistence.test.js`
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                             | Unit test(s)                  | Verification command                           | Expected     |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | ---------------------------------------------- | ------------ |
| 4.1  | Write failing tests: save/load/rename/delete of named entries                                                                      | persistence: CRUD             | `npx vitest run src/model/persistence.test.js` | FAIL (red)   |
| 4.2  | Implement `src/model/persistence.js` (payload: `{version:1, named:{}, draft}`; key `mermaid-editor/v1`)                            | persistence: CRUD             | `npx vitest run src/model/persistence.test.js` | PASS (green) |
| 4.3  | Write failing tests: overwrite requires flag; draft autosave (debounced) + restore on init                                         | persistence: overwrite; draft | `npx vitest run src/model/persistence.test.js` | FAIL (red)   |
| 4.4  | Implement overwrite flag + draft autosave/restore                                                                                  | persistence: overwrite; draft | `npx vitest run src/model/persistence.test.js` | PASS (green) |
| 4.5  | Write failing tests: quota error → in-memory fallback + warning callback; corrupt payload and version mismatch → discard + warning | persistence: quota; corrupt   | `npx vitest run src/model/persistence.test.js` | FAIL (red)   |
| 4.6  | Implement failure handling (try/catch around storage, in-memory mirror)                                                            | persistence: quota; corrupt   | `npx vitest run src/model/persistence.test.js` | PASS (green) |

### Task 5: Mermaid integration (validate / render)

- Status: Completed
- Tests: `src/integration/mermaid.test.js` (fake mermaid via mocked `src/libs/mermaid.js`)
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                                                | Unit test(s)                        | Verification command                             | Expected     |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------ | ------------ |
| 5.1  | Write failing tests: `validate(text)` → ok / error; `render(text, el)` injects SVG; invalid text rejects and keeps the last good SVG                  | mermaid: validate ok/err; last-good | `npx vitest run src/integration/mermaid.test.js` | FAIL (red)   |
| 5.2  | Implement `src/integration/mermaid.js` (wraps `mermaid.parse` / `mermaid.render` from the shim; `initialize({ startOnLoad:false })`; last-good cache) | mermaid: validate; last-good        | `npx vitest run src/integration/mermaid.test.js` | PASS (green) |
| 5.3  | Manual: real mermaid renders a sample flowchart + a sample sequence in the shell                                                                      | —                                   | browser                                          | both render  |

### Task 6: Text view (CodeMirror + mermaid mode)

- Status: Completed
- Tests: `src/views/text.test.js` (fake CodeMirror via mocked `src/libs/codemirror.js`)
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                 | Unit test(s)       | Verification command                    | Expected     |
| ---- | ------------------------------------------------------------------------------------------------------ | ------------------ | --------------------------------------- | ------------ |
| 6.1  | Write failing tests: value set/get with the model; external set preserves cursor when text is a prefix | text: value sync   | `npx vitest run src/views/text.test.js` | FAIL (red)   |
| 6.2  | Implement `src/views/text.js` (CodeMirror 5 instance, `fromTextArea` API, debounced change → model)    | text: value sync   | `npx vitest run src/views/text.test.js` | PASS (green) |
| 6.3  | Write failing tests: invalid → error banner with message; valid again → banner hidden                  | text: banner       | `npx vitest run src/views/text.test.js` | FAIL (red)   |
| 6.4  | Implement banner binding to validation results                                                         | text: banner       | `npx vitest run src/views/text.test.js` | PASS (green) |
| 6.5  | Write failing tests: in-repo mermaid stream mode highlights type keywords, arrows, strings, comments   | text: highlighting | `npx vitest run src/views/text.test.js` | FAIL (red)   |
| 6.6  | Implement `src/views/mermaid-mode.js` (CM5 stream mode) and register it with the editor                | text: highlighting | `npx vitest run src/views/text.test.js` | PASS (green) |

### Task 7: Adapter framework (line core + registry)

- Status: Completed
  - Line core: `src/adapters/line.js` (splitLines/parseLines/renderLine/joinLines/roundTrip/insertAfter/removeEntries) — byte-for-byte round-trip for unrecognized lines.
  - Registry: `src/adapters/registry.js` — interactivity rule: registered adapter AND Part 1 catalog entry; deferred/unknown types always read-only (plan 7.3, 18.4).
- Tests: `src/adapters/line.test.js`, `src/adapters/registry.test.js`
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                                     | Unit test(s)       | Verification command                           | Expected     |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------ | ---------------------------------------------- | ------------ |
| 7.1  | Write failing tests: line core round-trips unrecognized lines unchanged (pass-through); split/join helpers                                 | line: pass-through | `npx vitest run src/adapters/line.test.js`     | FAIL (red)   |
| 7.2  | Implement `src/adapters/line.js` (line-oriented parse/serialize with pass-through entries)                                                 | line: pass-through | `npx vitest run src/adapters/line.test.js`     | PASS (green) |
| 7.3  | Write failing tests: registry returns adapter + palette items + property schema per type; unknown type → read-only (no palette)            | registry: per type | `npx vitest run src/adapters/registry.test.js` | FAIL (red)   |
| 7.4  | Implement `src/adapters/registry.js` (adapter interface: `parse(text)`, `apply(text, op)`, `palette()`, `properties()`, `locate(svg, id)`) | registry: per type | `npx vitest run src/adapters/registry.test.js` | PASS (green) |
| 7.5  | Refactor: no type-specific branching outside adapter modules (coding rule)                                                                 | all adapter tests  | `npm test`                                     | PASS (green) |

### Task 8: Canvas view + overlay (render, bind, select)

- Status: Completed
  - `src/views/canvas.js` (SVG host + overlay boxes from `adapter.locate`, rebind, selection) + `src/views/overlay.js` (box lifecycle).
- Tests: `src/views/canvas.test.js` (fake mermaid + fake adapter geometry)
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                                      | Unit test(s)                | Verification command                      | Expected     |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ----------------------------------------- | ------------ |
| 8.1  | Write failing tests: renders integration SVG into the canvas; binds element hit-boxes from `adapter.locate`; re-binds after every re-render | canvas: render; bind/rebind | `npx vitest run src/views/canvas.test.js` | FAIL (red)   |
| 8.2  | Implement `src/views/canvas.js` (SVG host + overlay layer positioned from rendered node bounding boxes)                                     | canvas: render; bind/rebind | `npx vitest run src/views/canvas.test.js` | PASS (green) |
| 8.3  | Write failing tests: invalid text → overlay keeps the last good SVG; click selects an element and notifies the properties panel             | canvas: last-good; select   | `npx vitest run src/views/canvas.test.js` | FAIL (red)   |
| 8.4  | Implement last-good retention + selection                                                                                                   | canvas: last-good; select   | `npx vitest run src/views/canvas.test.js` | PASS (green) |

### Task 9: Canvas interactions (drop, connect, delete)

- Status: Completed
  - `src/views/overlay.js` gained drop (dataTransfer op), connect (press/release on boxes), delete (affordance + `requestDeleteSelected`); `src/views/palette.js` adds the drag side.
- Tests: `src/views/overlay.test.js`
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                        | Unit test(s)           | Verification command                       | Expected     |
| ---- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------ | ------------ |
| 9.1  | Write failing tests: dropping a palette item dispatches the adapter's add op; drag from node A onto node B dispatches connect | overlay: drop; connect | `npx vitest run src/views/overlay.test.js` | FAIL (red)   |
| 9.2  | Implement drop + connect gestures (HTML5 drag from palette; SVG-target hit-testing for connect)                               | overlay: drop; connect | `npx vitest run src/views/overlay.test.js` | PASS (green) |
| 9.3  | Write failing tests: delete affordance dispatches the remove op for the selected element                                      | overlay: delete        | `npx vitest run src/views/overlay.test.js` | FAIL (red)   |
| 9.4  | Implement delete (selection delete key + affordance)                                                                          | overlay: delete        | `npx vitest run src/views/overlay.test.js` | PASS (green) |

### Task 10: Properties panel + type selector

- Status: Completed
- Tests: `src/views/properties.test.js`
- Property layout (confirmed 2026-11-30): selected-element properties use a two-column label/input table; multi-row values use a popup table with add/delete row actions and save/cancel controls.
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                                                   | Unit test(s)                   | Verification command                          | Expected     |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | --------------------------------------------- | ------------ |
| 10.1 | Original implementation listed all 32 v12 types, with 6 Part 1 types enabled and 26 disabled; updated 2026-11-29 so the selector offers only interactive types | properties: type list | `npx vitest run src/views/properties.test.js` | PASS (green) |
| 10.2 | Implement type selector + the v12 type catalog constant                                                                                                  | properties: type list          | `npx vitest run src/views/properties.test.js` | PASS (green) |
| 10.3 | Write failing tests: type change → confirm dialog → `model.changeType`; no selection → diagram-level props; selection → element props per adapter schema | properties: type change; props | `npx vitest run src/views/properties.test.js` | FAIL (red)   |
| 10.4 | Implement confirm flow + per-type property binding                                                                                                       | properties: type change; props | `npx vitest run src/views/properties.test.js` | PASS (green) |

### Task 11: Library UI

- Status: Completed — unit tests green (12/12) and `src/views/library.js`
  is implemented and wired into the shell; the manual browser step (11.3)
  remains open and is covered by the task 19 sweep.
- Tests: `src/views/library.test.js`
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                                                       | Unit test(s)   | Verification command                       | Expected            |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- | ------------------------------------------ | ------------------- |
| 11.1 | Write failing tests: lists named diagrams; "new" creates an empty draft; save dialog (name field, overwrite confirm); load sets the document; rename; delete | library: flows | `npx vitest run src/views/library.test.js` | FAIL (red)          |
| 11.2 | Implement `src/views/library.js` against the persistence module                                                                                              | library: flows | `npx vitest run src/views/library.test.js` | PASS (green)        |
| 11.3 | Manual: save, refresh, load, rename, delete in the browser                                                                                                   | —              | browser                                    | library round-trips |

### Task 12: Sync wiring (main)

- Status: Completed
  - `createApp` in `src/main.js`: model→(render+banner+draft) and gesture/property→model loops, type-switch flow, read-only deferred types, draft restore, pagehide flush.
- Tests: `src/main.test.js` (fakes for mermaid, CodeMirror, and a minimal adapter)
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                                                        | Unit test(s)                   | Verification command              | Expected     |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | --------------------------------- | ------------ |
| 12.1 | Write failing tests: text edit → model → validate → canvas re-render; canvas op → adapter → model → text view                                                 | main: text→canvas; canvas→text | `npx vitest run src/main.test.js` | FAIL (red)   |
| 12.2 | Implement the two sync loops in `src/main.js`                                                                                                                 | main: both loops               | `npx vitest run src/main.test.js` | PASS (green) |
| 12.3 | Write failing tests: invalid text → banner + last good canvas, sync resumes when valid; restore draft on init; autosave on change                             | main: invalid loop; restore    | `npx vitest run src/main.test.js` | FAIL (red)   |
| 12.4 | Implement invalid-state handling + init restore/autosave wiring                                                                                               | main: invalid loop; restore    | `npx vitest run src/main.test.js` | PASS (green) |
| 12.5 | Write failing tests: switching type in the selector → confirm → empty new diagram; deferred type in text → read-only canvas (no palette, no overlay gestures) | main: type switch; read-only   | `npx vitest run src/main.test.js` | FAIL (red)   |
| 12.6 | Implement type-switch flow + read-only mode for deferred types                                                                                                | main: type switch; read-only   | `npx vitest run src/main.test.js` | PASS (green) |

### Task 13: Flowchart adapter

- Status: Completed
  - `src/adapters/flowchart.js`: line-based parse (header direction, node declarations with 9 shape syntaxes, edge statements with 11 link tokens + labels), byte-for-byte pass-through for everything else, ops addNode/addEdge/connect/remove/setLabel/setShape/setDirection/setProperty, palette + property schema, and `locate` against the verified 12.3.0 DOM contract (`{diagramId}-flowchart-{id}-{n}` node groups, `{diagramId}-L_{from}_{to}_{n}` edge paths). Registered app-side in `src/adapters/index.js` (imported by main).
- Tests: `src/adapters/flowchart.test.js`
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                                                             | Unit test(s)            | Verification command                            | Expected     |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------- | ----------------------------------------------- | ------------ |
| 13.1 | Write failing tests: parses node declarations with shapes, edges with labels, and the direction line                                                               | flowchart: parse        | `npx vitest run src/adapters/flowchart.test.js` | FAIL (red)   |
| 13.2 | Implement flowchart line parser (nodes, edges, direction)                                                                                                          | flowchart: parse        | `npx vitest run src/adapters/flowchart.test.js` | PASS (green) |
| 13.3 | Write failing tests: subgraph blocks, click handlers, classDef lines survive a round-trip unchanged                                                                | flowchart: pass-through | `npx vitest run src/adapters/flowchart.test.js` | FAIL (red)   |
| 13.4 | Implement pass-through handling for non-manipulable lines                                                                                                          | flowchart: pass-through | `npx vitest run src/adapters/flowchart.test.js` | PASS (green) |
| 13.5 | Write failing tests: addNode (unique suffix on duplicate id), addEdge (labeled), deleteNode (removes incident edges), deleteEdge, setLabel, setShape, setDirection | flowchart: ops          | `npx vitest run src/adapters/flowchart.test.js` | FAIL (red)   |
| 13.6 | Implement operations + palette items + property schema + `locate` (node/edge geometry from the rendered SVG)                                                       | flowchart: ops          | `npx vitest run src/adapters/flowchart.test.js` | PASS (green) |

### Task 14: Sequence adapter

- Status: Completed
  - `src/adapters/sequence.js`: line-based parse (participants with `as` aliases, implicit actors, messages with 20+ arrow forms, notes, activate, autonumber, loop/alt/opt/rect/par/break/critical blocks, box), byte-for-byte pass-through for the rest, ops addParticipant/addMessage/addNote/connect/remove/setMessageText/setArrow/setNoteText/setParticipantLabel/setProperty. Message/note element ids are positional `i{N}` — counted exactly like the 12.3.0 db's flat record list — matching the rendered `data-id`; `locate` prefers the `g[data-et="participant"]` label box over the life-line. Registered in `src/adapters/index.js`.
- Tests: `src/adapters/sequence.test.js`
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                                             | Unit test(s)          | Verification command                           | Expected     |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ---------------------------------------------- | ------------ |
| 14.1 | Write failing tests: parses `participant` lines, implicit actors, messages (`A ->> B: text`), and notes                                            | sequence: parse       | `npx vitest run src/adapters/sequence.test.js` | FAIL (red)   |
| 14.2 | Implement sequence line parser                                                                                                                     | sequence: parse       | `npx vitest run src/adapters/sequence.test.js` | PASS (green) |
| 14.3 | Write failing tests: addParticipant, addMessage (arrow kind + solid/dotted), deleteParticipant removes its messages, deleteMessage, setMessageText | sequence: add; delete | `npx vitest run src/adapters/sequence.test.js` | FAIL (red)   |
| 14.4 | Implement operations + palette + properties + `locate` (actor/message geometry)                                                                    | sequence: ops         | `npx vitest run src/adapters/sequence.test.js` | PASS (green) |

### Task 15: Class adapter

- Status: Completed
  - `src/adapters/class.js`: line-based parse with braced member blocks (stateful in `parse`/`apply`), all 11 relationship arrow forms, stereotypes, implicit classes, byte-for-byte pass-through for classDef/style/note/etc., ops addClass/addRelationship/connect/remove/setMembers/setProperty, palette + property schema (members use the multi-column popup editor for kind, visibility, attribute type, name, parameters, return type, and classifier), and `locate` against the verified 12.3.0 DOM contract (`{diagramId}-classId-{name}-{n}` node groups, `{diagramId}-id_{from}_{to}_{n}` relationship paths). Arrow set and label forms verified against the real 12.3.0 parser. Registered app-side in `src/adapters/index.js`.
- Tests: `src/adapters/class.test.js`
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                                 | Unit test(s)                   | Verification command                        | Expected     |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------- | ------------ |
| 15.1 | Write failing tests: parses class declarations (with member blocks) and relationships (all kind arrows)                                | class: parse                   | `npx vitest run src/adapters/class.test.js` | FAIL (red)   |
| 15.2 | Implement class line parser                                                                                                            | class: parse                   | `npx vitest run src/adapters/class.test.js` | PASS (green) |
| 15.3 | Write failing tests: addClass, addRelationship (kind + label), deleteClass removes its relationships, setMembers (one member per line) | class: parse + add; delete/set | `npx vitest run src/adapters/class.test.js` | FAIL (red)   |
| 15.4 | Implement operations + palette + properties + `locate`                                                                                 | class: ops                     | `npx vitest run src/adapters/class.test.js` | PASS (green) |

### Task 16: State adapter

- Status: Completed
  - `src/adapters/state.js`: line-based parse (states incl. described and composite `state C { … }` blocks, `[*]` endpoints resolved to `root_start`/`root_end` or `{parent}_start|_end` like the real db's docTranslator, transitions in the two accepted arrow forms `-->`/`-->>` with labels, notes, direction), byte-for-byte pass-through for fork/join/choice, `--` dividers, classDef, style, click, accTitle, etc. Transition element ids are positional `edge{N}` from the shared counter that advances per transition **and** per note (verified live against the 12.3.0 parser+db; `;`-segments in raw lines count too); states carry their resolved names. Ops addState (generated `S{n}` + uniquify), addTransition/connect (no-op when identical exists), remove (state → declaration + block + touching transitions; transition → just its line), setTransitionLabel/setProperty (label, arrow, description). Palette + properties (label + arrow select / description). `locate`: states via `^{diagramId}-state-{id}-\d+$` group scan, transitions via `edge{N}` `data-id` with a path-id fallback. Registered app-side in `src/adapters/index.js`.
- Tests: `src/adapters/state.test.js` (30 tests)
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                            | Unit test(s) | Verification command                        | Expected     |
| ---- | ----------------------------------------------------------------------------------------------------------------- | ------------ | ------------------------------------------- | ------------ |
| 16.1 | Write failing tests: parses `state` declarations (incl. `[*]` start/end) and transitions with labels              | state: parse | `npx vitest run src/adapters/state.test.js` | FAIL (red)   |
| 16.2 | Implement state line parser                                                                                       | state: parse | `npx vitest run src/adapters/state.test.js` | PASS (green) |
| 16.3 | Write failing tests: addState, addTransition (labeled), setTransitionLabel, deleteState cleans up its transitions | state: ops   | `npx vitest run src/adapters/state.test.js` | FAIL (red)   |
| 16.4 | Implement operations + palette + properties + `locate`                                                            | state: ops   | `npx vitest run src/adapters/state.test.js` | PASS (green) |

### Task 17: ER adapter

- Status: Completed
  - `src/adapters/er.js`: line-based parse (entities — bare name or braced attribute block — plus relationships in the only form the 12.3.0 ER lexer accepts, `A <card> -- <card> B : role`, with all seven existing crow's-foot symbols and the text/numeric cardinality forms; the role is required by the parser), byte-for-byte pass-through for everything else (classDef, class, style, subgraph, accTitle/accDescr, `#` lines, single-line braced entities, quoted names, `..` relationships, role-less relationships — and `;` is **not** a separator in ER, so `;`-lines stay plain raw; verified live against the real 12.3.0 parser). Element ids: entities by name; relationships `from--to` (text order). Ops addEntity (generated `E{n}` + uniquify, optional attribute block), addRelationship/connect (defaults `||--||` + role; no-op when identical exists), remove (entity → declaration + block + touching relationships; relationship → its line), setCardinality/setProperty (left/right cardinality, label), setProperty `attributes` → rebuild the entity block. Palette + properties (label + two cardinality selects / attributes use the multi-row popup editor). `locate`: entities via `^{diagramId}-entity-{name}-\d+$` group scan, relationships via `data-id` `id_entity-{A}-\d+_entity-{B}-\d+_\d+` with a path-id fallback (contract verified against the build source: ErDB stamps `entity-{name}-{n}` and getEdgeId uses the db ids). Registered app-side in `src/adapters/index.js`.
- Tests: `src/adapters/er.test.js`
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                        | Unit test(s) | Verification command                     | Expected     |
| ---- | ----------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------- | ------------ |
| 17.1 | Write failing tests: parses `x { type name }` entities and relationships with cardinality + labels                            | er: parse    | `npx vitest run src/adapters/er.test.js` | FAIL (red)   |
| 17.2 | Implement ER line parser                                                                                                      | er: parse    | `npx vitest run src/adapters/er.test.js` | PASS (green) |
| 17.3 | Write failing tests: addEntity, addRelationship (cardinality + label), setCardinality, deleteEntity removes its relationships | er: ops      | `npx vitest run src/adapters/er.test.js` | FAIL (red)   |
| 17.4 | Implement operations + palette + properties + `locate`                                                                        | er: ops      | `npx vitest run src/adapters/er.test.js` | PASS (green) |

### Task 18: GitGraph adapter + read-only deferred types

- Status: Completed
  - `src/adapters/gitgraph.js`: line-based parse (header `gitGraph` with `TB:`/`LR:` direction, commits with quoted `id:`/`msg:`/bare-or-quoted `type:`/repeated quoted `tag:`, unquoted-or-quoted `branch <name> [order: N]`, `checkout`/`switch`, `merge <branch> [id: "X"] [type: T]`, `cherry-pick id: "X" [parent: "Y"] [tag: "T"]…`; everything else round-trips byte-for-byte), ops addOperation (generated commit ids `C{n}` / branch names `branch{n}` with uniquify, `switch` normalized to `checkout`), remove (commit → its line + cherry-picks referencing it; branch → the branch line, every checkout line, and merges naming it), setProperty (commit id rename rewrites cherry-pick refs; message/type/tags; branch name rename rewrites checkouts/merges; order set/clear), palette (5 items: commit/branch/checkout/merge/cherry-pick) + property schema, and `locate` (commits by exact class token, branches by branchLabel text). Registered in `src/adapters/index.js`; the deferred types stay read-only via the registry's interactivity rule (registry + main tests stay green). Palette serialization carries the `kind` option through `src/views/palette.js`.
- Tests: `src/adapters/gitgraph.test.js` (37 passed) + `npm test` (21 files, 328 tests, all green — 2026-11-29)
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                      | Unit test(s)                   | Verification command                           | Expected     |
| ---- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ---------------------------------------------- | ------------ |
| 18.1 | Write failing tests: parses the 5 operation kinds (commit, branch, checkout, merge, tag)                                    | gitgraph: parse                | `npx vitest run src/adapters/gitgraph.test.js` | FAIL (red)   |
| 18.2 | Implement gitgraph line parser                                                                                              | gitgraph: parse                | `npx vitest run src/adapters/gitgraph.test.js` | PASS (green) |
| 18.3 | Write failing tests: addOperation for each kind, deleteOperation, and that no connect operation is exposed (palette subset) | gitgraph: ops                  | `npx vitest run src/adapters/gitgraph.test.js` | FAIL (red)   |
| 18.4 | Implement operations + palette + `locate`; confirm deferred types register as read-only in the registry                     | gitgraph: ops; main: read-only | `npm test`                                     | PASS (green) |

### Task 19: Manual acceptance sweep (real browsers)

- Status: Planned
- Tests: the feature document's acceptance criteria (manual checklist)
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action                                                                                                                                  | Unit test(s) | Verification command  | Expected              |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------ | --------------------- | --------------------- |
| 19.1 | Chrome: run every feature acceptance criterion for all 6 Part 1 types; deferred type renders read-only                                  | —            | manual, per criterion | each criterion passes |
| 19.2 | Firefox: repeat the sweep                                                                                                               | —            | manual                | each criterion passes |
| 19.3 | Safari: repeat the sweep                                                                                                                | —            | manual                | each criterion passes |
| 19.4 | Run the full unit suite one last time; record result in the plan; update the ENGINEERING.md "Verified?" column for the rows now covered | —            | `npm test`            | PASS (green)          |

**Recorded 2026-11-29 (unit-suite part of 19.4 — the manual 19.1–19.3 sweeps stay open):** `npm test` → **21 files, 328 tests, all green**; the ENGINEERING.md "Verified?" column was updated to match.

## Definition of done

- [ ] Every task is Completed (its tests pass) — task 11's manual step (11.3) and task 19 are not done yet.
- [x] Full suite passes: `npm test` — 21 files, 328 tests, all green (2026-11-29).
- [x] No regressions: the baseline was empty — the whole suite is green.
- [x] Every scenario in the table above has a passing test.
- [ ] Manual acceptance sweep (task 19) completed in Chrome, Firefox, and Safari — not done yet.
- [x] Durable decisions recorded in the live documents (never in .templates): ADR-0002 accepted, ADR-0003, ENGINEERING (dev tooling + Verified? column updated 2026-11-29), PROJECT + ARCHITECTURE (Part 1 scope, pins).

Completed: Not yet (task 11 manual step + task 19 pending)
