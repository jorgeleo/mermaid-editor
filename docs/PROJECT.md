# Project

## Purpose

Mermaid Editor is a browser-based, drag-and-drop editor for [mermaid](https://mermaid.js.org/) diagrams. Users build diagrams visually — choosing a diagram type, dragging elements onto a canvas, and editing their properties — while the equivalent mermaid source text is kept in sync in a companion tab. It solves the problem that mermaid is painful to write by hand: visual editing for people who think in diagrams, while the text remains the copyable, pasteable, version-control-friendly representation.

The editor runs entirely client-side in plain JavaScript. There is no backend.

## Outcomes and scope

- Desired outcomes:
  - Diagrams can be created and edited purely by drag-and-drop and property editing.
  - The mermaid source text always matches the visual diagram, live, in both directions.
  - Work in progress survives page refreshes (browser autosave).
  - Diagrams can be saved with a name and reloaded from the user's browser (a personal library).
- Current scope:
  - The canvas renders all mermaid diagram types. Interactive canvas editing ships for the 7 structured types — flowchart, sequence, class, state, ER, GitGraph, Block (the baseline, Part 1 + Block); the remaining 25 types render read-only on the canvas and their editing is deferred. *(Implemented 2026-11-29 — [Sub-diagrams and Block Diagrams](features/sub-diagrams-and-block-diagrams.md) — promotes `block` to an interactive type (7 total), adds sub-diagram references in every supported diagram, export/import as markdown, a top toolbar (New/Save/Import/Export/Library) and a right-hand palette/properties sidebar with the library as a modal.)*
  - The diagram type is a property of the diagram (editable in the visual view) and determines which elements can be dragged into the canvas. The selector lists only the 7 interactive types; read-only types still render when loaded from Mermaid text.
  - Two tabs: the visual canvas and the editable mermaid text.
  - Browser-only, zero npm dependencies, no build step; Mermaid and CodeMirror are loaded from pinned CDN versions.
- Explicit non-goals:
  - No backend, no accounts, no multi-user collaboration.
  - No desktop/mobile apps; browser only.

## Users and workflows

Primary users: developers, technical writers, and anyone maintaining mermaid diagrams in documentation, wiki pages, or pull requests.

Main workflows:

1. **New diagram** — choose a diagram type → the palette populates with the elements valid for that type → drag elements onto the canvas → connect and label them → fine-tune in the properties panel.
2. **Edit text** — switch to the text tab, edit the mermaid source → the canvas re-renders live.
3. **Invalid text** — an error banner appears in the text tab; the canvas keeps the last valid diagram; sync resumes once the text is valid again.
4. **Save / load** — save the diagram with a name into the local library (localStorage); load, rename, and delete diagrams from it.
5. **Returning** — the last-open diagram is restored from its autosave draft; work in progress is never lost on refresh.
6. **Hand-off** — copy the mermaid text from the text tab into the user's own documentation. (Image export not decided — see open questions.)

## Domain language and rules

| Term or rule | Meaning |
|---|---|
| Diagram type | A mermaid diagram kind (flowchart, sequence, …). A property of the diagram that selects the palette of draggable elements. |
| Canvas | The visual editing surface: the rendered diagram plus the layer that makes elements selectable, movable, connectable, and removable. |
| Palette | The set of elements (node kinds, edges, groups, …) that can be dragged in for the active diagram type. |
| Element | A single object on the canvas (node, edge, actor, message, task, …) with editable properties. |
| Mermaid text | The mermaid source in the text tab — the canonical, portable representation of the diagram. |
| Sync | Bidirectional live update: canvas edits regenerate the text; text edits re-render the canvas. |
| Last good diagram | The most recently parsed successfully diagram; what the canvas shows while the text tab is invalid. |
| Named diagram | A diagram saved with a name in the user's local library (localStorage). |
| Draft | The currently open diagram, autosaved to the browser so a refresh never loses work. |
| Sub-diagram | A named diagram that a parent diagram embeds via a comment reference line (`%% sub-diagram: "<name>"`) in its mermaid text; the user navigates into it to view and edit it, back to the parent at any time. *(Implemented — see [Sub-diagrams and Block Diagrams](features/sub-diagrams-and-block-diagrams.md).)* |
| Type change | Mermaid declares the type in the text, so changing the type invalidates the content. The editor confirms, then starts an empty diagram of the new type. |

Invariant: the canvas never blanks or shows a broken state because of an invalid edit — it always shows the last good diagram until valid content (text or canvas operation) arrives again.

## Product-level constraints

- **Client-side only:** no user data ever leaves the browser; diagrams (the named library and the autosave draft) persist only in the user's own browser (localStorage).
- **Two external dependencies, no packages, no build:** mermaid and the text editor library, both loaded from pinned CDN versions (vendoring into the repo as fallback). No npm packages, no build step. *(Updated 2026-11-25 with the text editor — [ADR-0002](decisions/ADR-0002-text-editor-library.md).)*
- **Compatibility:** modern evergreen browsers only. *(Assumption — no legacy browser target stated.)*
- **Persistence format:** the autosave payload is a private browser-storage format; its shape may evolve but must be versioned. *(Assumption — see [Architecture](ARCHITECTURE.md).)*

## Open questions

- **The 25 deferred types** (pie, gantt, mindmap, C4, swimlanes, sankey, xy, kanban, packet, architecture, radar, timeline, userjourney, quadrant, requirement, usecase, treemap, venn, ishikawa, wardley, cynefin, treeview, eventmodeling, agentflow, zenuml): what counts as a draggable/editable *element* for each is not yet specified. Each needs a per-type mapping before a feature for it can be planned; they render read-only on the canvas until then. The 6 Part 1 types are defined in the [Baseline Editor](features/baseline-editor.md) plan; `block` (the 7th) is defined in the [Sub-diagrams and Block Diagrams](features/sub-diagrams-and-block-diagrams.md) plan.
- **Undo/redo:** assumed expected in a drag-and-drop editor, but the scope (per-operation? depth? shortcuts?) is not defined.
- **Image export:** should exporting the rendered diagram as PNG/SVG be in scope?
- **Performance target:** no concrete target for very large diagrams (element counts, re-render behavior) yet.
- **Distribution:** the static app can be hosted anywhere; the target (GitHub Pages vs. self-hosted vs. local-only) is undecided.
