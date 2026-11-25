# Implementation Plan: {{FEATURE_NAME}}

- Feature document: {{RELATIVE_LINK_TO_FEATURE_DOC}}
- Status: Planned
- Review: {{Pending approval | Approved on YYYY-MM-DD}}
- Created: {{YYYY-MM-DD}}

## Test setup

- Test command: {{COMMAND}}
- Full-suite command: {{COMMAND}}
- Baseline before implementation: {{All tests passing | list known failing tests}}

## Test scenarios

Every scenario below has at least one unit test, taken from the feature document's acceptance criteria, behavior, and constraints.

| Scenario | Type | Test | Task |
|---|---|---|---|
| {{scenario}} | Happy / Failure / Edge | {{test name}} | {{task #}} |

Types: **Happy** (main workflow), **Failure** (expected error or rejection behavior), **Edge** (boundary, empty/missing, duplicate, ordering or concurrency).

## Tasks

| # | Task | Tests | Status |
|---|---|---|---|
| 1 | {{task}} | {{tests}} | Planned |

Statuses: Planned → Implementing → Completed.

### Task {{N}}: {{TASK_NAME}}

- Status: Planned
- Tests: {{unit tests owned by this task}}
- Complete when: every test listed above passes and every step's verification matched its expected result.

| Step | Action | Unit test(s) | Verification command | Expected |
|---|---|---|---|---|
| {{N.1}} | Write failing test: {{behavior}} | {{test}} | {{command}} | FAIL (red) |
| {{N.2}} | Implement: {{minimal change}} | {{test}} | {{command}} | PASS (green) |
| {{N.3}} | Refactor if needed | {{tests kept green}} | {{command}} | PASS (green) |

## Definition of done

- [ ] Every task is Completed (its tests pass).
- [ ] Full suite passes: {{full-suite command}}.
- [ ] No regressions: every test that passed before implementation still passes.
- [ ] Every scenario in the table above has a passing test.
- [ ] Durable decisions recorded in the live documents (never in .templates).

Completed: {{Not yet | YYYY-MM-DD}}
