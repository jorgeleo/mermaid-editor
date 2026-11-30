# Markdown Library Import and Export

- Status: Implemented (2026-11-30)
- Owner: —

## Goal

Move Mermaid diagrams between the editor's local library and Markdown documents while preserving recursive node links.

## Behavior

- **Export** opens a modal showing Markdown for the active diagram. Each node Link resolves against the named library, and linked diagrams are included in their own sections recursively.
- A linked diagram is emitted once even when multiple nodes refer to it. Cycles do not recurse forever. Missing library targets and cycles are listed as export warnings; their link comments remain in the Mermaid source.
- **Import** opens with an empty paste editor. The user can paste any Markdown; only Mermaid fenced code blocks under a Markdown heading are imported, and all other text and code fences are ignored.
- Exported sections carry hidden name metadata so imported library names continue to match node Link values even when their visible section headings use the `Sub-diagram:` prefix.
- If an imported name already exists in the library, the app asks before replacing it. Declined or failed saves are counted as skipped. Import does not replace the currently open diagram.
- Imported Mermaid text is saved as supplied. The normal editor validation path reports Mermaid syntax errors when that diagram is later opened.

## Source and verification

- Pure format conversion: `src/model/markdown.js` and `src/model/markdown.test.js`.
- Paste/export dialog: `src/views/markdown-dialog.js` and `src/views/markdown-dialog.test.js`.
- Toolbar and persistence wiring: `src/main.js` and `src/main.test.js`.
- Browser coverage: `test/e2e/editor.spec.js`.
