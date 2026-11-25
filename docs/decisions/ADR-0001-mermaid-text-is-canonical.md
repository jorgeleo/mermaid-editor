# ADR-0001: Mermaid text is the canonical representation of the diagram

- Status: Accepted
- Date: 2026-11-25

## Context

The editor keeps two views in sync: a visual canvas and an editable mermaid source text. Syncing requires a single canonical in-page representation that both views derive from. Constraints: all mermaid diagram types are in scope; the text must always remain valid, portable mermaid (the representation users copy into their docs); no backend; no additional runtime dependencies.

## Decision

The mermaid source text is the canonical representation. The in-page document model owns the text (plus the active diagram type and the persistence payload version). The canvas is a *projection* of the text: valid text → mermaid render → interaction overlay. Canvas operations are applied by the per-type adapters *to the text* (regenerating/updating it), rather than mutating a separate diagram structure that would later have to be serialized back.

*Accepted 2026-11-25 — confirmed together with the Baseline Editor feature scope.*

## Consequences

- Benefits:
  - The text tab is always the exact, portable mermaid users want — no serialization drift, no "almost-mermaid" model.
  - One rendering path (mermaid from text) keeps the canvas and the text tab consistent by construction.
  - Persistence is trivial: store the text.
- Costs and risks:
  - Type adapters need structured access to the *parsed* text to apply canvas operations (text → structure → modified text). mermaid exposes no stable public AST, so each type needs its own parsing strategy — the main engineering risk of the "all types" scope.
  - Hand-rolled text transformations must produce canonical, valid mermaid for every edit.
- Follow-up work:
  - Define the per-type strategy: hand-rolled per-type text parser, introspection of mermaid internals, or a hybrid (decide per type, in scope order).

## Alternatives considered

- **A proprietary structured model as canonical (text as a derived view):** Excalidraw-style editors work this way. Rejected (proposed): serializing a proprietary model back into canonical syntax for *all* mermaid types is at least as hard as parsing, and the text — the ecosystem's format — becomes the thing we can never round-trip exactly.
- **No canonical form (each view keeps its own copy, reconciled on change):** Rejected: two sources of truth guarantee drift between the tabs; contradicts the always-synced requirement.

## Related documents

- [Project](../PROJECT.md) — scope (all types) and the bidirectional sync requirement
- [Architecture](../ARCHITECTURE.md) — document model and data-flow design
