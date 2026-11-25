# ADR-0003: Dev-only test tooling (a package.json with devDependencies)

- Status: Accepted
- Date: 2026-11-25

## Context

The [Baseline Editor plan](../features/baseline-editor.plan.md) is test-first (a unit test per scenario), but the project standard was "no npm packages, no `package.json`, no build" and no test infrastructure exists. Unit tests must run without a build step and must never ship: the adapters and model are pure text→text functions (node-testable), while views and persistence need a DOM.

## Decision

Allow a `package.json` containing **devDependencies only** — vitest + happy-dom — plus `vitest.config.js`. `npm install` / `npm test` are development-only steps; the published app is unchanged: two CDN libraries (mermaid 12.3.0, CodeMirror 5.65.21 — [ADR-0002](ADR-0002-text-editor-library.md)), no build, works by opening `index.html`. Development requires Node.js ≥ 20.

## Consequences

- Benefits:
  - A real TDD loop with a CI-runnable `npm test`; DOM and localStorage tests via happy-dom.
  - Adapters (the project's core logic) are pure string functions — fast, deterministic, browser-independent tests.
  - The runtime dependency and build rules are untouched.
- Costs and risks:
  - A `node_modules/` directory (gitignored) and a dev prerequisite of Node ≥ 20.
  - A third-party dev supply chain — mitigated by pinned devDependencies.
- Follow-up work:
  - A CI workflow running `npm test` once a host/CI target is chosen (open at project level).

## Alternatives considered

- **Zero-dep browser test page** (hand-rolled assertion harness in `test.html`): keeps strict zero-deps, but the harness is hand-maintained and there is no CLI/CI-friendly command; rejected on the developer's choice.
- **No automated tests** (manual browser checks only): rejected — the plan template requires unit tests and the plan's red/green discipline depends on them.
- **Full build toolchain** (bundler + framework-grade testing): rejected — violates the core no-build constraint.

## Related documents

- [ADR-0001](ADR-0001-mermaid-text-is-canonical.md), [ADR-0002](ADR-0002-text-editor-library.md)
- [Engineering](../ENGINEERING.md) — updated dev-tooling standard
- [Baseline Editor plan](../features/baseline-editor.plan.md) — task 1 implements this
