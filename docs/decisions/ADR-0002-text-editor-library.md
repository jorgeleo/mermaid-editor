# ADR-0002: The text tab uses an editor library (exception to the zero-dependency rule)

- Status: Accepted
- Date: 2026-11-25

## Context

The [Baseline Editor](../features/baseline-editor.md) text tab needs a comfortable editing experience for mermaid source: syntax highlighting, line orientation, smooth multi-line editing — better than a bare textarea. The project's engineering standard was zero runtime dependencies (mermaid only) to keep the no-build, open-`index.html` simplicity. On 2026-11-25 the developer chose an editor library for the text tab. The no-build constraint means the library must work from a CDN as a classic script or native ESM, with no bundler.

## Decision

The text tab uses a code editor library as the second allowed runtime dependency, loaded from a pinned CDN version (with the same vendoring fallback as mermaid). Confirmed choice: **CodeMirror 5.65.21** — a single script plus CSS that works from a plain `<script>` tag, mature and themable. *(Accepted 2026-11-25. Correction to the original rationale: there is no official CM5 mermaid mode, so the text tab uses a small in-repo mermaid stream mode — plain JavaScript, no additional dependency. CM6 remains the swap path if the editor's maintenance mode becomes a problem.)*

The editor lives inside the text view; the text view is the only place it is touched, and it reports the text (and validity) to the document model — the [ADR-0001](ADR-0001-mermaid-text-is-canonical.md) contract is unchanged.

## Consequences

- Benefits:
  - Syntax highlighting and a comfortable editing experience for potentially long mermaid source.
  - Script-tag (or native ESM) integration keeps "open `index.html`, no build" true.
- Costs and risks:
  - A second CDN dependency widens the supply-chain surface; mitigate by pinning the version and keeping the vendoring fallback.
  - One more wrapper API surface to maintain inside the text view.
- Follow-up work:
  - Pin 5.65.21 in `index.html`; the text view isolates the choice, so swapping to CM6 later stays cheap.

## Alternatives considered

- **Plain textarea:** simplest and dependency-free; rejected on the developer's choice — highlighting is a meaningful part of the editing experience.
- **Hand-rolled highlighting:** zero dependencies but ongoing maintenance for little practical gain over the editor library; rejected.
- **Monaco (the VS Code editor):** full-featured but heavy and typically needs a build or an AMD loader — poor fit for the zero-build constraint; rejected.
- **CodeMirror 6:** modern and actively developed, usable from a CDN via native ESM; a viable swap if preferred over CM5 at acceptance.

## Related documents

- [ADR-0001](ADR-0001-mermaid-text-is-canonical.md) — text canonical; the editor is a view over the model
- [Engineering](../ENGINEERING.md) — updated dependency rule
- [Baseline Editor](../features/baseline-editor.md) — the feature consuming it
