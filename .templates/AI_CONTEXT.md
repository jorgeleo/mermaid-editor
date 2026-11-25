# AI Context

Use this file as the tool-neutral entry point to project guidance. Read only the documents relevant to the current task; do not load the full documentation set by default.

## Sources of truth

- Product behavior, users, scope, and domain rules: [Project](docs/PROJECT.md)
- System boundaries and current design: [Architecture](docs/ARCHITECTURE.md)
- Long-lived architectural choices: [Decision records](docs/decisions/)
- Coding, verification, and delivery practices: [Engineering](docs/ENGINEERING.md)
- Feature-specific behavior and acceptance criteria: the task brief or [feature template](docs/features/FEATURE-TEMPLATE.md)

## Working rules

- Inspect relevant code and tests before making changes.
- Treat a documented assumption or proposal as unconfirmed. Surface material open questions rather than silently deciding them.
- If instructions, docs, and implementation conflict, describe the conflict and ask when it changes intended behavior or architecture.
- Update the relevant source-of-truth document in the same change when a durable project fact changes. Avoid duplicating detailed requirements here.
- Do not claim a command or test passed unless it was actually run.

<!-- Add a short adapter in the convention used by a chosen coding assistant if automatic loading is needed. Keep this file canonical. -->
