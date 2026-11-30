# Architecture

## Status

Implemented (2026-11-29). The repository contains the working shell, model, persistence, Mermaid integration, views, and six interactive adapters (flowchart, sequence, class, state, ER, Block). Git Graph remains detectable and renderable but is read-only on the canvas; it retains direction support. The other 25 catalogued types render read-only via the registry's interactivity rule. The decisions marked *Accepted* below are confirmed; automatic overlay tracking during SVG resizes remains open.

Block diagrams are interactive alongside the five baseline types (see [Block Diagrams](features/block-diagrams.md)). The toolbar provides New/Clear/Save/Import/Export/Library actions; the library and Markdown dialogs use a modal. The type selector offers six editable types. Unlabeled type and direction dropdowns sit in the toolbar; direction remains visible and is disabled when the selected type has no direction support. Markdown export includes the selected diagram and recursively linked library diagrams. Markdown import adds headed Mermaid code blocks to the library; linked navigation remains out of scope, and legacy `%% sub-diagram:` lines are ordinary Mermaid comments.

## System overview

A single-page browser application in plain JavaScript: no framework, no build step, no backend. The external dependencies are mermaid 12.3.0 and CodeMirror 5.65.21, both loaded from pinned CDN versions (vendoring into the repo is the fallback — [ADR-0002](decisions/ADR-0002-text-editor-library.md), Accepted). Development uses dev-only test tooling that is never shipped ([ADR-0003](decisions/ADR-0003-dev-only-test-tooling.md)). Diagram state lives in the page: the currently open diagram is autosaved as a draft, and users save named diagrams into a local library (localStorage). The app deploys as static files; the hosting target is not yet chosen.

## Components and boundaries

| Component | Responsibility | Depends on |
|---|---|---|
| Document model | Single in-page source of truth: the mermaid source text, the active diagram type, and the persistence payload version. Owns all text mutations. | — |
| Mermaid integration | Validates text (`mermaid.parse`) and renders valid text to SVG (`mermaid.render`). The only place the mermaid library is touched. | Document model |
| Text view | Displays and edits the mermaid source; surfaces parse errors in a one-line banner below the properties panel; sends edits to the model. | Document model |
| Canvas view | Renders the current diagram (mermaid SVG); its full surface receives palette drops, while an interaction overlay handles element selection, connecting, and removing (no repositioning in v1). | Mermaid integration, document model |
| Palette | Shows every addable element supported by the active adapter as an icon card; provides drag sources. Flowchart and Block expose their supported node shapes individually. | Document model (diagram type), type adapters |
| Properties panel | Edits the selected element's properties. | Document model |
| Persistence | Manages the localStorage library of named diagrams and the autosaved draft of the open diagram; versioned payload shape. | Document model |
| Markdown conversion | Exports a diagram and its recursively linked library targets; imports headed Mermaid fences and ignores other Markdown content. | Diagram Link comments, persistence |
| Type adapters | One module per diagram type: maps the parsed/rendered diagram to canvas elements and applies canvas operations by producing valid mermaid text. Unrecognized lines pass through according to each adapter's text contract. | Document model, mermaid integration |
| Header + toolbar + modal views | Shows `Mermaid Sketcher - <diagram name>`, offers unlabeled type and direction dropdowns plus New/Clear/Save/Import/Export/Library controls, and hosts the library and Markdown dialogs. The direction dropdown is disabled for types without direction support. | Document model, persistence, adapters, Markdown conversion |

## Data flow and contracts

Two symmetric loops, both routed through the document model:

- **Canvas → text:** a canvas operation (drop, connect, edit, remove, change type — no repositioning in v1) → the type adapter for the active type applies it by regenerating/updating the mermaid text → the model updates the text → the text tab updates → the canvas re-renders from the new text.
- **Text → canvas:** a text edit → the model updates the text → blank text clears the canvas and overlay; nonempty text is validated → if invalid: error banner below the properties panel, canvas keeps the last good diagram; if valid: the canvas re-renders and the overlay rebinds elements.

Contracts:

- The document model is the only owner of the mermaid text. Views read it and send it operations; views never serialize or mutate text directly.
- Non-empty node Link properties are stored as %% mermaid-sketcher-link: {"id":"...","name":"..."} comments. Empty Link properties produce no comment; adapters attach the name to the matching node when parsing, and Mermaid ignores the comment when rendering.
- Markdown import only saves Mermaid fenced blocks with a nearby section heading; prose and non-Mermaid fences are ignored. A name conflict requires explicit overwrite confirmation.
- Markdown export preserves node Link comments and recursively emits linked library diagrams in named sections. Missing targets and cycles are surfaced in the export dialog without stopping the export.
- Legacy lines such as `%% sub-diagram: "<name>"` are ordinary Mermaid comments. They have no editor navigation or data-model behavior.
- No view renders a diagram from its own state — the canvas always renders the model's current text through the mermaid integration. One rendering path keeps the two tabs consistent by construction.
- Canvas zoom and pan transform the rendered diagram and element overlay together as view state; they do not modify Mermaid text or Mermaid-computed node layout.
- Persistence stores the model payload (mermaid text + type + version) as the autosave draft, plus the named library of such payloads — never a second representation of the diagram.

## Cross-cutting decisions

- **Security and trust boundaries:** no server and no network use beyond loading the two external libraries (mermaid, text editor); the trust boundary is the CDN-served libraries (supply chain) — vendoring is the mitigation. No telemetry or analytics of any kind.
- **Reliability and failure handling:** nonempty invalid text never blanks the canvas (last good diagram persists); empty text clears it; localStorage quota/availability failures degrade to in-memory-only with a warning.
- **Performance and scale:** full re-render per change is the baseline design; no performance target for large diagrams yet (open).
- **Compatibility and migration:** no server-side data, so no migrations; the localStorage payload carries a version number for forward compatibility.

## Decision records

- [ADR-0001: Mermaid text is the canonical representation of the diagram](decisions/ADR-0001-mermaid-text-is-canonical.md) — Accepted
- [ADR-0002: The text tab uses an editor library](decisions/ADR-0002-text-editor-library.md) — Accepted (CodeMirror 5.65.21)
- [ADR-0003: Dev-only test tooling](decisions/ADR-0003-dev-only-test-tooling.md) — Accepted
- [ADR-0004: Sub-diagram references are canonical text comments](decisions/ADR-0004-sub-diagram-references-are-canonical-text.md) — Superseded (2026-11-30)
- The template for further decisions is in [decisions/ADR-TEMPLATE.md](decisions/ADR-TEMPLATE.md).

## Open architecture questions

- **Structured access to parsed diagrams:** mermaid exposes no stable public AST. Resolved for the six interactive types: hand-rolled line-oriented parsers that pass unrecognized lines through unchanged (see the [Baseline Editor plan](features/baseline-editor.plan.md)). Still open for the 26 read-only types (hand-rolled parser, introspection of mermaid internals, or a hybrid — decide per type when their feature is planned).
- **Node positions and layout:** mermaid computes node positions itself, so a dragged node position generally has no equivalent in mermaid text. Decide what "move" means per type: a structural operation (e.g., reordering within a direction), a visual-only transform that never touches the text, or unsupported. The baseline (v1) ships without repositioning ([Baseline Editor](features/baseline-editor.md)); the decision remains for a later version.
- **Per-type element model:** what a draggable "element" is differs widely (flowchart: nodes/edges; gantt: dated tasks; pie: labeled percentages). The six interactive types are defined in the [Baseline Editor plan](features/baseline-editor.plan.md) and [Block Diagrams](features/block-diagrams.md); the 26 read-only types each need an explicit definition before their feature can be planned.
- **Mermaid version pinning:** resolved — pinned at 12.3.0 (latest stable; v13 is alpha, ESM/bundler-only and incompatible with the no-build CDN approach). Keep the pin current within the v12 line; a major upgrade is a decision requiring its own review.
- **Overlay geometry:** hit boxes now map rendered SVG element bounds into the canvas coordinate space and rebind after renders and tab switches. Automatic tracking during responsive SVG resizes remains open.
