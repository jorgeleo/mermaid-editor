---
name: draft-feature
description: Interview a developer about the characteristics of a new feature and create its feature document from the .templates folder. Recognizes decisions in the conversation that are architectural, technical, or change the AI-readable context, keeps the project's live documents (never the templates) updated and consistent, and asks about requirements that contradict what the documents already establish. Use when scoping, specifying, or documenting a new feature.
---

# Draft a Feature Document

Discuss a new feature with the developer and produce a filled-in feature document from the project's templates. As the conversation reveals durable decisions, keep the project's live documents updated and consistent — the `.templates` folder is read-only source material, never something to update.

## Workflow

### 1. Inspect the project before asking

- Read AI_CONTEXT.md as the entry point, then only the documents relevant to this feature: docs/PROJECT.md, docs/ARCHITECTURE.md, docs/ENGINEERING.md, and the existing ADRs in docs/decisions/.
- If the core documents are missing, use the bootstrap-project-docs skill to establish them first (or offer to).
- Identify where the project keeps feature documents; the default is docs/features/. Follow the established location if the project already stores feature briefs elsewhere.
- Check that the templates exist in the `.templates` folder at the project root: `.templates/docs/FEATURE-TEMPLATE.md`, and `.templates/docs/decisions/ADR-TEMPLATE.md` if an ADR may be needed. If a template is missing, say so and proceed with the sections described in the project's existing documents.
- Note the established facts that already constrain this feature: domain rules, component boundaries, contracts, engineering standards, and prior ADRs. These are the baseline for contradiction checks in step 3.

### 2. Interview the developer in short rounds

Ask at most three focused questions per round; combine related points and allow free-form answers. Skip topics that do not apply. Work through the feature document's sections:

1. **Goal**: what user problem, for whom, and the intended outcome.
2. **Behavior and scope**: in scope, out of scope, main workflows, important rules, and edge cases.
3. **Acceptance criteria**: observable, testable conditions.
4. **Constraints**: relevant architecture, data/API, security/privacy, performance, accessibility, and compatibility requirements.
5. **Verification and delivery**: checks, data/configuration migration, rollout, monitoring, and rollback.

Classify every answer as Confirmed (stated by the developer), Assumption (reasonable inference still needing confirmation), or Open (no reliable answer). Do not invent behavior, criteria, or constraints; carry unknowns into the document as clearly marked items.

### 3. Ask about contradictions as they arise

After each answer, compare it against the facts captured in step 1. If a stated requirement conflicts with an established fact — a domain rule in PROJECT.md, a boundary, contract, or cross-cutting decision in ARCHITECTURE.md, an engineering standard in ENGINEERING.md, or a decision in an ADR — stop and ask before continuing:

- Name the conflict explicitly: state the feature requirement and quote the document section or ADR it collides with.
- Offer the paths forward: adjust the feature to fit the established decision; change the established decision (in which case the affected documents are updated as durable changes in step 5, including superseding any ADR); or defer it as an open question.
- Do not resolve the conflict silently in either direction, and do not write a conflicting requirement into the feature document as confirmed.

### 4. Create the feature document

- Create the document from `.templates/docs/FEATURE-TEMPLATE.md` at `docs/features/<kebab-case-slug>.md` (or the project's established feature location).
- Fill every `{{PLACEHOLDER}}` and section with the discussed content. Never leave placeholder syntax behind; use clearly marked Open, Assumption, or Proposed items for unknowns.
- Keep `Status: Draft` until the developer approves the feature; fill in Owner only if provided.
- Keep the feature document self-contained for the work item: behavior, criteria, and feature constraints belong here. Durable project-level decisions belong in the source-of-truth documents; link to them from the feature document instead of copying them.

### 5. Apply the decisions to the live documents

Keep a running list of durable decisions surfaced during the conversation. Once the feature discussion is settled, update the project's live documents in the same change — never files in `.templates`:

| Decision type | Example | Where it goes |
|---|---|---|
| Product / scope | new domain rule, user-facing behavior, scope change | docs/PROJECT.md |
| Architectural | new component or boundary, data ownership, new API or integration, security/trust boundary | docs/ARCHITECTURE.md; plus an ADR when it shapes multiple features or is costly to reverse |
| Technical / engineering | stack choice, coding or design rule, verification procedure, build/release/operations practice | docs/ENGINEERING.md |
| AI context | a new document that must be discoverable, a changed source of truth, a new working rule | AI_CONTEXT.md |

- For an architectural decision that shapes multiple features or is costly to reverse, create an ADR from `.templates/docs/decisions/ADR-TEMPLATE.md` at `docs/decisions/ADR-<NUMBER>-<title>.md` using the next available number. Link it from the Decision records section of ARCHITECTURE.md and reference it from the feature document. Mark it Proposed until the developer accepts it.
- Never edit, rename, or delete a file inside `.templates`. New files inherit their structure from the templates; all project-specific content goes into the live documents.
- Update each live document in place: add or amend the specific section, preserve existing content, and keep each fact in exactly one document — link instead of duplicating.
- When a decision replaces an earlier ADR, mark the old ADR Superseded and link the replacement; do not erase its history.
- Change AI_CONTEXT.md only when the source-of-truth map or the working rules actually change. It stays a short index, never a copy of the feature.

### 6. Review and hand off

Before finishing:

- No placeholder syntax or unmarked assumptions remain in the feature document.
- Every contradiction found was resolved by the developer or listed as an open question.
- Every durable decision is reflected in exactly one live document and linked from the feature document where relevant.
- Relative links (ADRs, project docs) point to files that exist.
- Summarize: the feature document created, the decisions captured and where each went, the documents updated, and any open questions or unresolved contradictions.
- If the developer wants to move toward implementation, offer the plan-implementation skill to turn the feature document into a TDD-based implementation plan.
