# Block Diagrams

- Status: Implemented (2026-11-29)
- Owner: —

## Goal

Make Mermaid's `block` diagram syntax editable through the same canvas, text, and properties workflow as the other interactive diagram types.

## Behavior and scope

- Block is one of the six interactive diagram types: flowchart, sequence, class, state, ER, and Block.
- The Block palette offers the adapter's 12 supported shapes and a Section item.
- Users can add, edit, and remove blocks, and add sections. Supported Mermaid lines that the editor does not manipulate pass through the adapter unchanged.
- Canvas edits update canonical Mermaid text, and text edits render back to the canvas through the shared document model.
- The properties panel follows the baseline label/input table design. See [Baseline Editor](baseline-editor.md).

Out of scope: arbitrary block positioning, interactive editing of the other read-only diagram types, and sub-diagram navigation. Sub-diagram functionality was removed on 2026-11-30 pending a different design; see the historical [implementation plan](sub-diagrams-and-block-diagrams.plan.md) and [ADR-0004](../decisions/ADR-0004-sub-diagram-references-are-canonical-text.md).

## Verification

- Block adapter behavior: `src/adapters/block.test.js`.
- Browser acceptance: [Engineering Guide](../ENGINEERING.md).
- Implementation details: [Baseline Editor plan](baseline-editor.plan.md).
