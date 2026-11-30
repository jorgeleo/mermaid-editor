# Block Diagrams

- Status: Implemented (2026-11-29)
- Owner: —

## Goal

Make Mermaid's `block` diagram syntax editable through the same canvas, text, and properties workflow as the other interactive diagram types.

## Behavior and scope

- Block is one of the six interactive diagram types: flowchart, sequence, class, state, ER, and Block.
- The Block palette offers the adapter's 12 supported shapes and a Section item.
- Users can add, edit, and remove blocks, and add sections. Supported Mermaid lines that the editor does not manipulate pass through the adapter unchanged.
- Nested sections and compact lines with multiple sibling blocks are editable; each block remains a separate canvas item and property target.
- Canvas edits update canonical Mermaid text, and text edits render back to the canvas through the shared document model.
- The properties panel follows the baseline label/input table design. See [Baseline Editor](baseline-editor.md).

Out of scope: arbitrary block positioning, interactive editing of the other read-only diagram types, and linked-diagram navigation. Node links can be included in recursive Markdown export; see [Markdown Library Import and Export](markdown-import-export.md). The historical implementation plan and [ADR-0004](../decisions/ADR-0004-sub-diagram-references-are-canonical-text.md) cover the retired navigation workflow.

## Verification

- Block adapter behavior: `src/adapters/block.test.js`.
- Nested layout browser acceptance: `test/e2e/editor.spec.js`.
- Browser acceptance: [Engineering Guide](../ENGINEERING.md).
- Implementation details: [Baseline Editor plan](baseline-editor.plan.md).
