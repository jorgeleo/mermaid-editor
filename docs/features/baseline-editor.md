# Baseline Editor

- Status: Approved (2026-11-25)
- Owner: —

## Goal

Let users create and edit mermaid diagrams entirely in the browser: a visual canvas (drag-and-drop) plus an editable, highlighted text tab, always in sync, with a named local library of diagrams and an autosaved draft.

This feature **is** the product baseline described in [Project](../PROJECT.md). The current interactive set is **six structured diagram types — flowchart, sequence, class, state, ER, and Block**. Git Graph was initially part of the six Part 1 types, then moved to read-only in the 2026-11-29 refinement; it remains detectable and renderable from Mermaid text and supports direction changes. The canvas renders the Mermaid types recognized by the pinned v12.3 library; the other 26 catalogued types remain **read-only on the canvas**. Their interactive editing is deferred. Everything after this (undo/redo, image export, performance work, repositioning, the deferred types) builds on the foundation.

Intended outcome: a new user opens the app, picks a diagram type, builds a diagram by dragging and property editing — or by typing in the text tab — saves it with a name, and copies the resulting mermaid, all without leaving the page.

## Behavior and scope

In scope:

- Two tabs — visual canvas and mermaid text — kept in sync in both directions, per [Architecture](../ARCHITECTURE.md).
- Interactive editing (palette, properties, overlay) is available for flowchart, sequence, class, state, ER, and Block. The other 26 catalogued types render read-only when loaded from Mermaid text. *(Pin confirmed: 12.3.0 — v13 is alpha and ESM/bundler-only, incompatible with the no-build CDN approach; rejected.)*
- The right-hand palette lists every addable element supported by the active adapter. Flowchart exposes all 53 expanded Mermaid shapes and Block exposes all 12 shapes supported by its adapter, each as its own draggable item. Every item has a matching icon and palette items are spaced 5 px apart. See the [Mermaid flowchart shape reference](https://mermaid.js.org/syntax/flowchart.html).
- The diagram type is a user-editable property in the top toolbar and determines the palette of draggable elements. The unlabeled selector lists only the six interactive types; read-only types are omitted.
- An unlabeled direction dropdown is always visible in the top toolbar. It is enabled when the current type supports direction and disabled otherwise; its choices and current value match the diagram's Mermaid syntax. Git Graph supports direction even though its canvas editing is read-only.
- Canvas interactions for the six interactive types: add from palette, select, connect, delete. No repositioning — mermaid owns layout. *(Confirmed; what "move" means remains an open question for later versions.)*
- Canvas viewport supports zoom controls and wheel zoom, plus drag-to-pan starting from empty space. Zoom and pan affect the rendered view and selection overlay together; they do not change Mermaid text or node layout.
- Properties panel: selecting nodes and connectors exposes their editable properties, including connector type where supported. Every node-like element (flowchart node, sequence participant, class, state, ER entity, and Block block or section) has a Text property for its displayed text and a Link property for another diagram's name. Saved library names are offered as Link suggestions; an empty Link produces no Mermaid comment. Non-empty Link values persist in a mermaid-sketcher-link comment keyed by the node id. Element properties appear in a two-column table with one property per row: its label first and its input second. Multi-row values open a resizable popup with add and delete row actions. The popup opens wide enough for its table to fit without horizontal scrolling. ER attributes use Type, Name, Key, and Comment columns. Class members use Kind, Visibility, Type, Name, Parameters, Return Type, and Classifier columns for Mermaid attributes and operations ([class diagram syntax](https://mermaid.js.org/syntax/classDiagram.html)). Clicking an empty area of the canvas clears the current selection. *(Property layout confirmed 2026-11-30; property set remains per type.)*
- Text tab: CodeMirror 5.65.21 with syntax highlighting, loaded from a CDN without a build; highlighting via a small in-repo mermaid stream mode. The editor fills the available height of its tab panel. *(Confirmed — [ADR-0002](../decisions/ADR-0002-text-editor-library.md), Accepted.)*
- Empty or whitespace-only text clears the rendered diagram and element overlay. Nonempty invalid text shows a one-line error banner below the properties panel while keeping the last good diagram; sync resumes when the text is valid again. *(Confirmed — project invariant.)*
- localStorage: a named library (save, load, new, rename, delete) plus autosave of the currently open diagram as a draft, so a refresh never loses work. *(Confirmed.)*
- Versioned persistence payload; storage failure degrades to in-memory plus a warning. *(Confirmed — project constraint.)*
- The app works by opening `index.html` with both external libraries from a CDN; no backend, no telemetry.

Out of scope (baseline):

- **Interactive canvas editing of the 26 read-only types** (Git Graph, pie, gantt, mindmap, C4, swimlanes, sankey, xy, kanban, packet, architecture, radar, timeline, userjourney, quadrant, requirement, usecase, treemap, venn, ishikawa, wardley, cynefin, treeview, eventmodeling, agentflow, zenuml) — a future feature; they render read-only on the canvas when loaded from text.
- Undo/redo (open at project level).
- Image export (PNG/SVG) (open at project level).
- Node repositioning (per-type decision, open — the baseline ships without it).
- Multiple documents open simultaneously — one diagram at a time; the library is storage, not a workspace. *(Assumption.)*
- Collaboration/accounts (permanent non-goals).

Rules, workflows, and important edge cases:

- **Sync** — canvas operations are applied *to the mermaid text* via the type adapter; text edits re-render the canvas. Both loops route through the document model, which owns the text ([ADR-0001](../decisions/ADR-0001-mermaid-text-is-canonical.md), Accepted).
- **Type change** — switching the diagram type confirms discarding the content, then starts an empty diagram of the new type (unsaved until the user saves it). *(Confirmed.)*
- **Clear** — the toolbar clears the active interactive diagram to its valid type stub while keeping its name; it is disabled for read-only diagram types.
- **Deleting an element removes its edges/relationships** — the per-type mapping defines exactly what is removed.
- **First launch** — no saved diagrams: an empty "Untitled" draft plus a "New diagram" affordance in the library UI. No sample content. *(Assumption.)*
- **Refresh** — restores the last-open diagram (autosaved draft); the library lists named diagrams for loading.
- **Storage unavailable / quota exceeded** — warn; continue in memory; named saves fail with a visible error.
- **Saving over an existing name** — confirm before overwriting. *(Proposed.)*
- **Per-type interaction mapping** — the confirmed interaction set (add/select/connect/delete) is a general model; each interactive type may expose a per-type subset. Defined per type in the implementation plan.
- **Read-only mode** — a read-only type present in the text renders on the canvas but exposes no palette, no overlay gestures, and no element properties; the text tab remains fully editable. A read-only type may still expose the direction dropdown when its Mermaid syntax supports direction.

## Acceptance criteria

- [ ] Opening the app renders both tabs and an empty, ready-to-edit new diagram.
- [ ] Clear resets an interactive diagram to its valid empty stub and updates the text and canvas together.
- [ ] The direction dropdown remains visible; it updates Mermaid text and rendered layout for types that support direction and is disabled for types that do not.
- [x] The right-hand palette lists every addable element supported by the active type, with a matching icon and 5 px spacing between draggable items. Flowchart lists all 53 expanded Mermaid shapes; Block lists all 12 supported shapes.
- [ ] Dragging an element from the palette onto the canvas makes it appear in the rendered diagram and in the text — for every Part 1 type.
- [ ] Selecting an element shows its properties in a two-column label/input table; editing a property updates the text and render live. Multi-row properties open a popup that supports adding, deleting, and saving rows.
- [ ] Selecting a connector exposes its arrow or relationship properties where the diagram type supports them.
- [ ] Zoom controls and wheel zoom scale the diagram and its selection overlay together; dragging an empty canvas area pans the view without changing Mermaid text.
- [ ] Dragging to connect two elements creates an edge/relationship in both views, where the type has relationships.
- [ ] Deleting an element removes it and its connections in both views.
- [ ] Editing the text — including retyping the diagram — re-renders the canvas live.
- [ ] Erasing all text clears the canvas and element overlay.
- [ ] Typing invalid mermaid shows an error banner below the properties panel; the canvas keeps the last good diagram; fixing the text resumes sync.
- [ ] Switching the diagram type asks for confirmation, then starts an empty diagram of the new type.
- [ ] Saving with a name stores the diagram in the library; loading, renaming, and deleting all work; the library survives a refresh.
- [ ] Refreshing mid-edit restores the in-progress diagram (autosaved draft) — no work lost.
- [ ] A deferred type in the text renders on the canvas read-only (no palette, no overlay gestures).
- [ ] Every item above holds for all six interactive types; the rendering items hold for all 32 catalogued types.

## Constraints

- Plain JavaScript, no build, no transpilation. Runtime dependencies are mermaid 12.3.0 plus CodeMirror 5.65.21, both from pinned CDN versions ([ADR-0002](../decisions/ADR-0002-text-editor-library.md), Accepted); any further dependency requires an ADR.
- Mermaid text is the canonical representation; the canvas is a projection of it; the document model owns the text ([ADR-0001](../decisions/ADR-0001-mermaid-text-is-canonical.md), Accepted).
- Component boundaries and contracts per [Architecture](../ARCHITECTURE.md): single rendering path through the mermaid integration; per-type adapters; no type-specific branching in general view code.
- Mermaid version pinned at 12.3.0 (determines the 32-type list, the parse/render API, and the CDN URL). *(Resolved 2026-11-25.)*
- Client-side only: no network use beyond loading the two libraries; no telemetry.
- Modern evergreen browsers only.
- Dev-only test tooling is allowed (vitest + happy-dom, [ADR-0003](../decisions/ADR-0003-dev-only-test-tooling.md)) — never shipped; the app itself has no dependencies and no build.

## Verification and delivery

- Checks: unit suite (`npm test`, dev-only) plus manual browser verification of the acceptance criteria across Chrome, Firefox, and Safari (per the [Engineering](../ENGINEERING.md) verification table).
- Data/configuration migration: first version of the localStorage payload — no migration needed; include a version field for future changes.
- Rollout: static files to the hosting target — *open at project level (target not yet chosen)*.
- Monitoring/rollback: none — stateless static site; rollback = republishing the previous static files; user content lives in their own browser and is unaffected.
- Open questions: per-type property sets for the six interactive types (defined in the plan — confirm per type); the deferred-types feature (26 types); repositioning semantics (later version); distribution target.

## Implementation plan

- [baseline-editor.plan.md](baseline-editor.plan.md)
