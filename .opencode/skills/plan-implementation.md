---
name: plan-implementation
description: Take a feature document as input and create a TDD-based implementation plan for user review. Decomposes the feature into tasks with status tracking (Planned, Implementing, Completed); every step has its own unit tests and verification, covering all happy paths, expected failure paths, and edge cases. A task is Completed only when its unit tests pass; the plan is Completed only when ALL unit tests pass with no regressions. Use after a feature document is drafted (draft-feature) to plan its implementation.
---

# Plan a Feature Implementation

Turn a feature document into a concrete, test-first implementation plan. The plan is a review artifact: create it, present it to the user, and implement nothing until the user approves it. During execution the plan is the status source of truth, and work is marked complete only when its tests actually pass.

## Workflow

### 1. Read the feature document and project context

- The input is a feature document (e.g. `docs/features/<slug>.md`). If the user does not name one, ask which feature to plan.
- If the feature document still has unresolved Open questions or contradictions, list them and ask the user to resolve or explicitly accept them before planning. Do not silently plan around them.
- Read AI_CONTEXT.md and the documents relevant to the feature: ARCHITECTURE.md, ENGINEERING.md, and any ADRs the feature references.
- Inspect the codebase: where this feature's code will live, existing tests and their naming/conventions, and the project's test setup (runner, fixtures, commands).
- Verify the test commands before planning (for example by running the existing suite). The plan's verification steps must use commands that actually work. If the project has no test infrastructure, the first task of the plan must create it.

### 2. Derive test scenarios from the feature document

Map the feature document to test scenarios. Each of the following needs at least one unit test:

- **Happy paths**: every main workflow and in-scope behavior, and every acceptance criterion.
- **Failure paths**: invalid input, rejected requests, and every error condition the feature must handle — including the expected error behavior, not just that something fails.
- **Edge cases**: boundary values, empty or missing data, duplicates, ordering/concurrency where relevant, and anything the Constraints section requires.

List all scenarios in the plan so the user can verify coverage and flag gaps during review.

### 3. Decompose into tasks

- Order tasks by dependency, foundation first. Each task should be small enough to implement and verify in one sitting.
- Each task lists: its unit tests (named), its steps, and its completion criteria.
- Every step follows strict TDD order and has its own unit test and verification step:
  1. Write the failing test.
  2. Run it and confirm it fails for the expected reason (red).
  3. Write the minimal implementation that makes it pass.
  4. Run it and confirm it passes (green).
  5. Refactor if needed, with the tests still passing.
- Verification for every step is a concrete, runnable command or procedure with an explicit expected result (FAIL, then PASS). Never use vague verification such as "check that it works".
- Refactor and shared-code steps carry the tests they must keep passing.

### 4. Write the plan and get review

- Create the plan from `.templates/docs/PLAN-TEMPLATE.md` next to the feature document (default `docs/features/<slug>.plan.md`; follow the project's established location for plans if one exists).
- Fill every placeholder; no `{{...}}` syntax may remain in the plan.
- Present the plan to the user and ask for review: task size and ordering, test coverage against the scenarios, and verification steps. Do not begin implementation until the user explicitly approves. Record the approval (with date) in the plan.
- Never edit, rename, or delete a file inside `.templates`; the template is read-only source material.

### 5. Execute with status discipline

- Update the plan document in place as work proceeds; it is the status source of truth.
- Task statuses: Planned → Implementing → Completed.
  - **Planned**: approved, not started.
  - **Implementing**: work has started.
  - **Completed**: set only when every unit test listed for the task passes (actually run) and every verification step matched its expected result.
- A step is done only when its verification was run and matched the expected result. Never claim a test passed without running it. Never skip the red step: a test that passes before the implementation exists is either testing nothing new or testing the wrong thing — investigate before proceeding.
- If implementation forces a plan change (new step, reordering, new test), update the plan before continuing and flag the change to the user at the next checkpoint.
- If the work reveals a durable architectural or engineering decision, or a change to the AI-readable context, apply it to the live documents (ARCHITECTURE.md, ENGINEERING.md, AI_CONTEXT.md, ADRs) as the draft-feature skill prescribes — never to the templates.

### 6. Definition of done

- A task is Completed only when its own unit tests pass.
- The plan is Completed only when ALL unit tests pass:
  - Every test from every task passes.
  - The full existing suite passes: run the project's complete verification commands from ENGINEERING.md.
  - No regressions: every test that passed before implementation still passes. If a pre-existing test breaks, stop: either fix the regression, or identify it as an intentional behavior change and get the user's approval before completing the plan.
- On completion: mark the plan Completed with the date, record the final full-suite command and result, and summarize tasks completed, tests added, decisions recorded, and documents updated.
