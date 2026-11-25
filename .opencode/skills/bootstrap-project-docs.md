---
name: bootstrap-project-docs
description: Interview a developer and create or refresh concise, durable project documentation for a new or existing software repository. Reads documentation templates from the .templates folder at the project root and creates the project's files from them. Use when starting a project, establishing AI-readable project context, documenting product scope, architecture, engineering standards, or creating feature and decision record templates. Works with any coding assistant or repository workflow.
---

# Bootstrap Project Docs

Create or refresh a small, accurate documentation set that helps people and coding assistants work consistently through the project lifecycle. Keep the skill independent of any particular AI product, IDE, repository host, shell, or workflow.

## Workflow

### 1. Inspect before asking or editing

- Use the available file and repository capabilities; do not require a particular tool or command.
- For an existing repository, inspect its current instructions, README, docs, representative source/configuration, tests, and deployment files as relevant.
- Treat source code and configuration as evidence of current implementation, not proof that a design decision was intentional.
- Preserve existing conventions and user changes. Do not overwrite or delete useful documents. Update them in place or link to them instead of creating competing sources of truth.
- Note whether a `.templates` folder exists at the project root; it is the source of the project documentation files (step 4).
- For a new or nearly empty repository, move to the interview.

### 2. Separate facts from decisions

Classify relevant information as:
- **Confirmed**: directly stated by the developer or unambiguously present in the repository.
- **Assumption**: a reasonable inference that still needs confirmation.
- **Open**: a material question with no reliable answer.

Ask about material assumptions before presenting them as project decisions. Do not invent product requirements, architecture, quality targets, security/compliance commitments, commands, or release procedures.

### 3. Interview in short rounds

Ask only for information that cannot be found in the repository or inferred safely. Ask at most three focused questions per round; combine related points and allow free-form answers. Skip topics that do not apply. For a new project, cover:

1. **Purpose and scope**: What does it do, who uses it, what problem does it solve, and what is initially in or out of scope?
2. **Behavior and domain**: What are the main workflows, important rules, edge cases, and user-facing constraints?
3. **Known constraints**: Which platform, technologies, data, integrations, security/privacy, performance, compatibility, hosting, testing, and release decisions are already made? Which remain open?

For an existing project, ask targeted questions only where the repository does not answer a decision that the docs need. If the developer requests a quick scaffold, generate it with unanswered material items marked Open instead of pausing for answers.

### 4. Create or update the project documents

Find the template files in the `.templates` folder at the project root. The folder defines the documentation layout: each template is created in the project at the same relative path, adapting headings and paths to the repository. Create this baseline when it is missing and useful:

- README.md: purpose, verified getting-started steps, and links to project docs.
- AI_CONTEXT.md: a tool-neutral entry point and routing map. Keep it short; it should point to relevant context, not copy it.
- AGENTS.md: a minimal agent-instruction adapter pointing to AI_CONTEXT.md; create it only when the repository supports such a file or the developer wants one (see step 5).
- docs/PROJECT.md: users, problem, outcomes, scope, domain language/rules, and product-level constraints.
- docs/ARCHITECTURE.md: current system shape, boundaries, contracts/data flow, and links to durable decisions.
- docs/ENGINEERING.md: observed stack and verified commands, coding/design rules, verification expectations, and build/release/operations guidance.
- docs/decisions/ADR-TEMPLATE.md: a reusable format for consequential architecture decisions.
- docs/FEATURE-TEMPLATE.md: a reusable brief for feature work.

When creating files from `.templates`:

- Mirror the folder structure into the project (e.g. `.templates/docs/PROJECT.md` becomes `docs/PROJECT.md`), including any other files the folder contains. Never copy the `.templates` folder itself into the project.
- Replace every `{{PLACEHOLDER}}` with project-specific information. Never leave placeholder syntax behind; where a value is unknown, leave a clearly marked Open question, Assumption, or Proposed note instead.
- If a target file already exists, update it in place: preserve the project's current content and conventions, and fill in only what is missing or outdated relative to the template.
- If `.templates` is missing or incomplete, create the missing baseline files directly from the descriptions above so the skill still completes, and tell the user what was created.

Adapt to existing project paths when practical. Do not create duplicate documents just to match this list. Do not create an ADR for every choice; create one only for a consequential decision that affects multiple changes or is costly to reverse. Keep individual feature briefs with the issue or work item when that is the project's normal workflow; do not create a repository-wide backlog unless requested.

Do not fill sections with generic boilerplate. Omit irrelevant headings. For material unknowns, use an Open questions section; label provisional ideas Assumption or Proposed. Distinguish intended behavior from current implementation.

### 5. Keep the skill harness-independent

- Make AI_CONTEXT.md the canonical, tool-neutral index for AI-readable project context.
- If the repository already has a supported agent-instruction file, preserve it and add a concise pointer to AI_CONTEXT.md where appropriate.
- If the developer names a coding assistant or asks for automatic loading, create only the minimal adapter that assistant supports, for example by adapting the AGENTS.md template from `.templates` to that assistant. Keep the project guidance in the canonical docs; do not duplicate it across tool-specific files.
- Do not claim that every assistant automatically loads AI_CONTEXT.md. Explain that a tool-specific adapter or explicit instruction may be needed to make it available.

### 6. Review and hand off

Before finishing:
- Check that facts are not duplicated inconsistently across docs and that relative links point to the right files.
- Check that placeholders, assumptions, proposed decisions, and open questions are clearly marked.
- Ensure setup/test/release commands are supported by repository evidence; do not say they were run unless they were run.
- Do not run project tests solely to write documentation unless requested.
- Summarize files created or updated, decisions captured, and material open questions. State any assumptions plainly.

## Maintain the docs over time

Update documentation in the same change when product behavior, a durable architectural decision, an engineering standard, or a delivery procedure changes. Keep ARCHITECTURE.md as the current system view. Record lasting choices in individual ADRs; mark replaced ADRs Superseded and link the replacement instead of erasing their history. Keep feature briefs scoped to their work item. Treat AI_CONTEXT.md as a navigation and workflow contract, not a second copy of the full project spec.

## Template navigation

Templates live in the `.templates` folder at the project root. Project files are created at the same relative paths:

- README.md: .templates/README.md
- AI_CONTEXT.md: .templates/AI_CONTEXT.md
- AGENTS.md: .templates/AGENTS.md (optional adapter; see step 5)
- docs/PROJECT.md: .templates/docs/PROJECT.md
- docs/ARCHITECTURE.md: .templates/docs/ARCHITECTURE.md
- docs/ENGINEERING.md: .templates/docs/ENGINEERING.md
- docs/decisions/ADR-TEMPLATE.md: .templates/docs/decisions/ADR-TEMPLATE.md
- docs/FEATURE-TEMPLATE.md: .templates/docs/FEATURE-TEMPLATE.md
