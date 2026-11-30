# Sub-diagrams and Block Diagrams

- Status: Approved (2026-11-29) — Implemented (2026-11-29)
- Owner: —

## Goal

Give the baseline editor two related capabilities and the workflow around them:

1. **Block diagrams as an interactive type** (useful for defining layouts). The pinned mermaid 12.3.0 already ships `block` in its 32-type list; this feature promotes it from render-only to the same interactive treatment as flowchart, sequence, class, state, and ER. Git Graph was initially interactive and is now read-only.
2. **Sub-diagrams in every supported diagram.** A parent diagram can contain a named sub-diagram — represented by a square "Sub-diagram" symbol — and the user can navigate into the sub-diagram to view and edit it, then write the whole thing out as a single markdown file (parent plus every embedded sub-diagram, linked together) and bring it back in.

Intended outcome: a user opens the app, picks the diagram type, builds a diagram by dragging and property editing, embeds named sub-diagrams inside it, and exports/imports the result as markdown — all without leaving the page.

## Behavior and scope

In scope:

- **Block diagram as an interactive type** (promoted in the same document as the sub-diagram feature). Its palette lists all 12 shapes supported by the adapter, plus Section and Sub-diagram items, each with an icon and 5 px spacing. `add`, `rename/edit`, and `remove` for blocks plus `add` for sections is the proposed Part-1-like scope. The exact per-type mapping (what a block, a section, and a sub-block are expressed as in the mermaid text) is defined in the implementation plan. *(Confirmed: interactive Part-1-like; the exact ops list is defined in the plan — default: add/rename/remove blocks + add sections.)*
- **Sub-diagram support in every supported diagram** — the six interactive types: flowchart, sequence, class, state, ER, and Block. Sub-diagrams are named diagrams; the parent references them via a comment line in the mermaid text (`%% sub-diagram: "<name>"` — [ADR-0004](../decisions/ADR-0004-sub-diagram-references-are-canonical-text.md), Accepted). *(Confirmed.)*
- **The Sub-diagram symbol** — every supported diagram gets a draggable "Sub-diagram" palette item; dropping it adds the reference line to the text and a square symbol (titled "Sub-diagram") to the canvas. Clicking the symbol prompts for the name of the sub-diagram; the name is looked up; if it does not exist, the user is offered the chance to create it. *(Confirmed.)*
- **Displaying the sub-diagram** — once a symbol has a name, clicking it in the canvas opens the sub-diagram in an inner view: the same editor with the sub-diagram loaded (its own palette, properties, canvas, text), with a back-to-parent affordance. *(Confirmed — full editor + back.)*
- **Export** — one markdown document per current/open diagram: the parent's mermaid block plus, recursively, every descendant sub-diagram's block, each linked to its own section via a markdown heading anchor (e.g. `## Sub-diagram: <name>`) in the same file. Child sections include a hidden HTML comment with the exact library name so importing the export preserves parent references. The export is shown in a modal and can be copied to the clipboard (no file download). *(Confirmed: single document with per-sub-diagram links, copy-only.)*
- **Import** — an `.md` file with one or more diagrams; each diagram is a heading followed by a ` ```mermaid ` fence; the heading is the diagram's name, unless the section includes the hidden name comment written by this app's exporter. Each parsed diagram becomes a named library entry (1 diagram per name). Existing names require confirmation before overwrite (same rule as save). *(Confirmed.)*
- **Product header and top toolbar** — the header reads `Mermaid Sketcher - <diagram name>`. The toolbar holds the interactive diagram type selector plus `New`, `Save`, `Import`, `Export`, and `Library` controls. `New` starts a fresh empty diagram of the current type; `Save` saves the current diagram to the library. The library is a modal launched from the toolbar. *(Updated 2026-11-29.)*
- **Right-hand sidebar** — the palette and the properties panel move to a right-hand side bar; the main editing area (canvas / text tab) lives on the left. *(Confirmed.)*
- **Block diagram scope change** — the `block` type moves from render-only to interactive. The selector contains only the six interactive types; all other types, including Git Graph, stay read-only and render when loaded from text.
- **Toolbar dropdowns** — type and direction controls have no visible labels. The direction dropdown is always visible and disabled when the current type does not support direction; Git Graph retains direction support while remaining read-only.

Out of scope:

- Interactive editing of the 26 read-only types, including Git Graph.
- Repositioning of elements — still out of scope (mermaid owns layout).
- Undo/redo — still open at project level.
- Image export (PNG/SVG) — still open at project level.
- Multiple diagrams open simultaneously in the same tab — one diagram at a time (library is storage, not a workspace); sub-diagrams are navigated to through the inner view.
- Renaming a sub-diagram from the parent's reference — the reference line in the parent is the link; the inner-view editor owns the sub-diagram's content. *(Confirmed 2026-11-29 — no rename propagation: a rename in the inner view leaves the parent's reference line untouched; the parent's export marks the dangling reference missing. See Open questions.)*
- The legacy library UI outside the modal/flow (it is replaced by the toolbar-driven flow).

Rules, workflow, and important edge cases:

- The sub-diagram reference is a mermaid comment line, never a standalone statement — it renders as nothing and round-trips through every adapter and every export path. *(Confirmed — this resolves the Conflict discussed in drafting; see [ADR-0004](../decisions/ADR-0004-sub-diagram-references-are-canonical-text.md).)*
- The text tab remains the canonical source of truth ([ADR-0001](../decisions/ADR-0001-mermaid-text-is-canonical.md)): dropping the "Sub-diagram" symbol adds the reference line to the text; deleting the line removes the symbol; editing the line in the text tab updates the symbol.
- Navigating into a sub-diagram keeps the parent as a navigation state, not a separate document — back returns to it. The parent's draft keeps the reference line; the sub-diagram itself is autosaved as its own draft when edited in the inner view.
- A sub-diagram whose name resolves to nothing in the library: the click opens the name prompt; the offer to create is `new empty diagram of the same type as the parent`, saved to the library on first save.
- A self-referential diagram (a diagram that (transitively) embeds itself) — export and rendering treat the cycle by visited-set, never by infinite recursion; the cycle is surfaced as a warning, not silently exported. *(Proposed.)*
- Import: a fence with no heading is skipped with a warning; a fence with malformed mermaid is imported as unsaved draft text with the same validation behavior the text tab shows.
- Export with a sub-diagram missing from the library: the parent's block still exports; the missing link is surfaced (warning in the file, e.g. a note under the link) instead of blocking the export. *(Proposed.)*
- Export presentation: the markdown is shown in a modal and copied to the clipboard (no file name, no download). *(Confirmed 2026-11-29.)*
- Overwrite on import and save: the same confirm flow (confirmation before overwriting an existing name).
- Adding/removing the Sub-diagram symbol never removes the diagram content. Removing the symbol (via a delete gesture or by removing the line in the text tab) removes the reference line.

## Acceptance criteria

- [x] The type selector contains the six interactive types (flowchart, sequence, class, state, ER, Block); it omits the 26 read-only types, which can still render when loaded from text.
- [x] A block diagram can be built in the editor: its 12 shape palette items add the selected shape to the render and text; rename/edit a block updates the text and render live; remove a block removes it from both; add a section creates a section; all of it holds for Block (and, unchanged, for the other five interactive types).
- [x] Every supported diagram type offers the "Sub-diagram" palette item; dropping it adds `%% sub-diagram: "<name>"` to the text and a square "Sub-diagram" symbol to the canvas.
- [x] Clicking the symbol prompts for the name (per [ADR-0004](../decisions/ADR-0004-sub-diagram-references-are-canonical-text.md), the name is in the text); a missing name offers to create a new sub-diagram of the same type; the symbol can be removed.
- [x] Clicking a named symbol opens the sub-diagram in an inner view (full editor) with a back-to-parent control; edits persist and the draft round-trips.
- [x] The reference line round-trips byte-for-byte through every adapter (commit/branch-style tests per adapter, plus the export/import path).
- [x] Export produces a single markdown document (parent block + linked sub-diagram sections, recursive), shown in a modal and copyable to the clipboard, and the links resolve to the sub-diagram sections in the same file.
- [x] Import parses an `.md` file of 1+ diagrams (heading + mermaid fence per diagram) into 1 library diagram per name; exported child names round-trip so parent references still resolve; existing names require confirmation before overwrite.
- [x] The header reads `Mermaid Sketcher - <diagram name>` and updates as diagrams are loaded, saved, or navigated; the top toolbar holds the type selector and `New`, `Save`, `Import`, `Export`, and `Library` controls.
- [x] The toolbar type and direction dropdowns have no visible labels; direction is always displayed and disabled when the selected diagram type has no direction support.
- [x] The palette and properties panel live in a right-hand sidebar spanning the tab header and editing area; the tab buttons touch the canvas/text panel without a divider.
- [x] Exporting a diagram whose sub-diagram is missing from the library still completes and marks the missing link.
- [x] An invalid/missing sub-diagram reference does not leave the canvas blank (it is a comment; the diagram still renders).

## Constraints

- Plain JavaScript, no build, no framework; runtime dependencies stay exactly mermaid 12.3.0 + CodeMirror 5.65.21 from CDN ([ADR-0002](../decisions/ADR-0002-text-editor-library.md), Accepted); any further dependency requires an ADR first.
- Mermaid text is the canonical representation of the diagram ([ADR-0001](../decisions/ADR-0001-mermaid-text-is-canonical.md), Accepted); sub-diagram references are canonical text too ([ADR-0004](../decisions/ADR-0004-sub-diagram-references-are-canonical-text.md), Accepted).
- The document model owns the text; views never serialize or mutate text directly (see [Architecture](../ARCHITECTURE.md)). The sub-diagram reference line is recognized by every adapter through the shared line core, not per-type branching.
- One rendering path through the mermaid integration (the canvas is always the projection of the model text); empty text clears the canvas, while nonempty invalid text keeps the last good diagram and shows the error banner.
- Client-side only; no network use beyond the pinned libraries; no telemetry. Modern evergreen browsers.
- Dev-only test tooling (Vitest + happy-dom + Playwright, [ADR-0003](../decisions/ADR-0003-dev-only-test-tooling.md), Accepted) — never shipped.
- Mermaid pinned at 12.3.0 — the `block` type is part of the 32-type list (the same list as the deferred types) and is the only type being promoted in this feature.

## Verification and delivery

- Checks: unit suite (`npm test`) for the block-diagram adapter, the sub-diagram reference line, the export/import flow, and the shell/sidebar/toolbar changes; manual browser verification of the acceptance criteria (Chrome, Firefox, Safari) per the [Engineering](../ENGINEERING.md) verification table.
- Data/configuration migration: none required — existing library diagrams are unaffected; the comment line is new and optional.
- Rollout: static files to the hosting target (unchanged — target open at project level). Rollback: republish the previous static files.
- Open questions: per-type ops mapping for block diagrams (defined in the plan). Resolved 2026-11-29: no rename propagation from the inner view to the parent's reference line; the library modal replaces the bottom-right library panel entirely (a Toolbar button launches it); export is copy-to-clipboard only (no file name, no download); nested sub-diagrams are presented as flat recursive `## Sub-diagram: <name>` sections with a cycle warning — not one file per nesting level. The manual browser acceptance sweep (Chrome, Firefox, Safari) remains pending.

## Implementation plan

[sub-diagrams-and-block-diagrams.plan.md](sub-diagrams-and-block-diagrams.plan.md)
