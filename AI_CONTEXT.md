# AI Context

Mermaid Sketcher: a drag-and-drop editor for mermaid diagrams. Plain JavaScript, browser-only, no backend, no build step. Read only the documents relevant to the current task; do not load the full documentation set by default.

## Sources of truth

- Product behavior, users, scope, and domain rules: [Project](docs/PROJECT.md)
- System boundaries and current design: [Architecture](docs/ARCHITECTURE.md)
- Long-lived architectural choices: [Decision records](docs/decisions/)
- Coding, verification, and delivery practices: [Engineering](docs/ENGINEERING.md)
- Feature documents (behavior and acceptance criteria): [docs/features/](docs/features/) from the [feature template](docs/FEATURE-TEMPLATE.md)

## Working rules

- Inspect relevant code and tests before making changes.
- Treat a documented assumption or proposal as unconfirmed. Surface material open questions rather than silently deciding them.
- If instructions, docs, and implementation conflict, describe the conflict and ask when it changes intended behavior or architecture.
- Update the relevant source-of-truth document in the same change when a durable project fact changes. Avoid duplicating detailed requirements here.
- Do not claim a command or test passed unless it was actually run.

## Adapters

- OpenCode: [AGENTS.md](AGENTS.md) points back to this file.
