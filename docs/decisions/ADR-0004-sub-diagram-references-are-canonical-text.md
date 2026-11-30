# ADR-0004: Sub-diagram references are canonical text comments

- Status: Accepted
- Date: 2026-11-29

## Context

The Block Diagrams / Sub-diagram feature ([Sub-diagrams and Block Diagrams](../features/sub-diagrams-and-block-diagrams.md)) adds the ability to embed named sub-diagrams inside any supported diagram. Users edit both the parent and its sub-diagrams in the visual editor while the mermaid text remains the canonical, copyable, version-control-friendly representation (ADR-0001). The question is *where* the reference from a parent diagram to a sub-diagram lives: in the canonical text, or in UI-level editor state.

Storing the reference in editor state alone would mean it cannot be copied from the text tab, would not survive export, and would duplicate the link in two places. A dedicated non-comment line (e.g. `sub-diagram: "Name"`) is also rejected: it is not a valid mermaid statement for these diagram types, so the parent diagram would never parse and render.

## Decision

A sub-diagram reference is stored in the canonical mermaid text as a mermaid comment line:

```
%% sub-diagram: "<name>"
```

*(Proposed 2026-11-29; accepted together with the feature approval.)*

It is a plain `%%` comment — mermaid parses and renders it as nothing — so:

- the text tab remains the canonical source of truth (ADR-0001) and the parent diagram still renders;
- every registered adapter recognizes and round-trips the line (a new shared contract, not per-type branching);
- the reference survives save / load / draft-restore, and is exported with the diagram.

*The references of one parent to its sub-diagrams are co-located in the parent's text, next to the diagram content it describes.*

## Consequences

- Benefits: the text tab, export, and library all see the same link; no second representation to keep in sync.
- Costs and risks: every adapter must recognize the comment line (a shared contract — kept in the line core, not per-adapter copies). The line is invisible in the render, so it is addressed via an overlay symbol (see the feature document), not by canvas geometry.
- Follow-up work: the feature plan details the per-type mapping and the palette/overlay behavior for the symbol.

## Alternatives considered

- **UI-only editor metadata:** rejected — loses the link in the text tab and in exports.
- **Dedicated non-comment line (`sub-diagram: "Name"`):** rejected — invalid mermaid for these types; the parent would never render.
- **A line the adapters strip at render time:** rejected — breaks the single rendering path and the canonical-text contract; the text would show lines mermaid cannot parse.

## Related documents

- [Baseline Editor](../features/baseline-editor.md) — Part 1 scope (6 interactive types); this ADR extends it to +Block.
- [Sub-diagrams and Block Diagrams](../features/sub-diagrams-and-block-diagrams.md) — the feature.
- [Architecture](../ARCHITECTURE.md) — contracts section.
- [ADR-0001](ADR-0001-mermaid-text-is-canonical.md) — text is canonical.
