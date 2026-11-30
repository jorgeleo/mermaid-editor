# Engineering Guide

## Stack and project layout

- **Language:** plain JavaScript (vanilla, browser ES modules). No TypeScript, no JSX, no frameworks, no transpilation — syntax must run as written in evergreen browsers.
- **Runtime dependencies:** mermaid 12.3.0 and CodeMirror 5.65.21 ([ADR-0002](decisions/ADR-0002-text-editor-library.md), Accepted), both loaded from pinned CDN versions (vendoring into the repo is the fallback). No npm packages in the app, no build step.
- **Dev tooling (never shipped):** `package.json` with devDependencies only — Vitest + happy-dom for unit tests and Playwright for real-browser acceptance ([ADR-0003](decisions/ADR-0003-dev-only-test-tooling.md), Accepted). `npm test` runs unit tests; `npm run test:e2e` runs Chromium browser tests; dev prerequisite: Node.js ≥ 20 plus the Playwright Chromium browser.
- **Styling:** plain CSS.
- **Layout (as implemented — Part 1 of the Baseline Editor):**

```
index.html          Entry point: Mermaid Sketcher header, toolbar, canvas/text tabs
src/styles.css      Header, tabs, canvas and full-height sidebar layout
src/main.js         Bootstrap: mermaid init, view wiring, persistence
src/libs/           Shims for the external libraries (mermaid, CodeMirror) — the only import path to them
src/model/          Document model (mermaid text, diagram type) + persistence
src/views/          Canvas, text, palette, toolbar type selector, and properties panel
src/adapters/       One module per diagram type (text ↔ canvas)
vendor/             Optionally vendored copies of the libraries
package.json        Dev only: Vitest + happy-dom + Playwright (ADR-0003) — never shipped
playwright.config.js Playwright Chromium configuration and static test server
vitest.config.js    Test configuration (happy-dom environment)
src/**/*.test.js    Unit tests (colocated with the code)
test/e2e/           Playwright browser acceptance tests
```

## Coding and design rules

- The document model is the only owner of the mermaid text; views read it and send it operations — views must never serialize or mutate text directly.
- Per-diagram-type behavior belongs in type adapters; no type-specific branching in general view code.
- All diagram rendering goes through the mermaid integration module; no view builds diagram markup itself.
- Any new runtime dependency (beyond mermaid and the text editor library), build tool, or framework requires an ADR first.
- `src/` modules must import cleanly in Node under vitest/happy-dom: no top-level side effects that require the real browser, and external libraries are reached only through the `src/libs/*` shims (which tests mock).
- The code must work by opening `index.html` — no "works in the build" exceptions.

## Verification

| Change area | Check | Command or procedure | Verified? |
|---|---|---|---|
| Whole app | Manual smoke: open the app, create a diagram via drag-and-drop, edit the text, refresh to confirm autosave | Open `index.html` (or any static server) in a modern browser | No — manual sweep pending (task 19 of the [Baseline Editor plan](features/baseline-editor.plan.md)) |
| Text ↔ canvas sync | Bidirectional editing, blank clearing, invalid-text recovery, and last-good rendering | `npm run test:e2e` plus `npm test` | Chromium paths pass; other-browser manual sweep remains pending |
| Browser acceptance | Exercise documented visible workflows in a real Chromium browser, including all six interactive types, editor sync, connectors, library, and Markdown import/export | `npm run test:e2e` | 13 Playwright cases passed in Chromium (2026-11-30); Firefox/Safari sweep pending |
| Unit tests (all areas) | Full unit suite over the `src/` modules | `npm test` | 24 files, 361 tests passed (2026-11-30) |
| Syntax / lint | None yet — a linter would be another dev-only tool; open | — | Open |

## Security and privacy practices

- No telemetry, analytics, or network calls beyond loading the two external libraries (mermaid, text editor).
- Diagram content exists only in the page and in the user's own localStorage — never uploaded, never shared.
- If the mermaid library is vendored, `vendor/` is deliberately committed and updated deliberately (supply-chain control).

## Build, release, and operations

- **Build:** none — the repo is the artifact; static files, as-is. Development: `npm install` (creates the gitignored `node_modules/`) and `npm test` (unit suite).
- **Release:** publish the static files to the hosting target — *open: target not yet chosen (GitHub Pages vs. self-hosted vs. local-only)*. No CI exists yet.
- **Operations / monitoring:** none — stateless static site; the only client state is user-controlled localStorage (versioned payload shape; handle read failures gracefully).
