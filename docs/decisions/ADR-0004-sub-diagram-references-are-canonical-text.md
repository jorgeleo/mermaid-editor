# ADR-0004: Sub-diagram references are canonical text comments

- Status: Superseded (2026-11-30)
- Date: 2026-11-29

## Context

This decision records the original design for embedding named sub-diagrams inside diagrams. That functionality was removed on 2026-11-30 while a different design is developed. This ADR is retained as history; it is not an active contract.

Storing the reference in editor state alone would mean it cannot be copied from the text tab, would not survive export, and would duplicate the link in two places. A dedicated non-comment line (e.g. `sub-diagram: "Name"`) is also rejected: it is not a valid mermaid statement for these diagram types, so the parent diagram would never parse and render.

## Original decision (retired)

A sub-diagram reference is stored in the canonical mermaid text as a mermaid comment line:

```
%% sub-diagram: "<name>"
```

*(Accepted 2026-11-29; superseded 2026-11-30.)*

The original implementation treated this as a special editor comment. The current editor treats it as an ordinary Mermaid comment and assigns it no navigation or data-model behavior. A future redesign may choose a different representation.

The original rationale was:

- the text tab remains the canonical source of truth (ADR-0001) and the parent diagram still renders;
- every registered adapter recognizes and round-trips the line (a new shared contract, not per-type branching);
- the reference survives save / load / draft-restore, and is exported with the diagram.

*The references of one parent to its sub-diagrams are co-located in the parent's text, next to the diagram content it describes.*

## Consequences

- Benefits: the text tab, export, and library all see the same link; no second representation to keep in sync.
- Costs and risks: every adapter must recognize the comment line (a shared contract — kept in the line core, not per-adapter copies). The line is invisible in the render, so it is addressed via an overlay symbol (see the feature document), not by canvas geometry.
- Supersession: `%% sub-diagram:` navigation remains retired. Markdown import/export was reintroduced using node Link comments instead; see [Markdown Library Import and Export](../features/markdown-import-export.md) and the historical [implementation plan](../features/sub-diagrams-and-block-diagrams.plan.md).

## Alternatives considered

- **UI-only editor metadata:** rejected — loses the link in the text tab and in exports.
- **Dedicated non-comment line (`sub-diagram: "Name"`):** rejected — invalid mermaid for these types; the parent would never render.
- **A line the adapters strip at render time:** rejected — breaks the single rendering path and the canonical-text contract; the text would show lines mermaid cannot parse.

## Related documents

- [Baseline Editor](../features/baseline-editor.md) — Part 1 scope (6 interactive types); this ADR extends it to +Block.
- [Block Diagrams](../features/block-diagrams.md) — the active block-diagram feature, without sub-diagram behavior.
- [Architecture](../ARCHITECTURE.md) — contracts section.
- [ADR-0001](ADR-0001-mermaid-text-is-canonical.md) — text is canonical.
