---
name: agentsteam-code-review
description: "AgentsTeam role-restricted skill. Allowed roles: eduardo only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For eduardo: read-only review of named changed files against the task's acceptance criteria, covering correctness, edge cases, error handling, concurrency, security-sensitive paths, test adequacy, and maintainability, with severity-classified findings at file and line and a pass or fail verdict."
metadata:
  agentsteam-allowed-roles: "eduardo"
  agentsteam-source: "original"
---
Allowed roles: eduardo. If you are not eduardo, stop here and do not apply or relay this procedure.

## Use when

A `review` task from Bruno names changed files or artifacts and the criteria to
review them against.

## Inputs

- The changed files, acceptance criteria, constraints, and prior results.
- The diff Pedro reported, when the task supplies it. You cannot run git or
  compare revisions; without a supplied diff, review the current content of the
  named files and state that the changed lines were not confirmed.
- Surrounding code, callers, and tests, found with `read` and `search`.

## Procedure

1. Check authorship first: if prior results show you made the change, return
   `blocked`.
2. Map each acceptance criterion to the code meant to satisfy it. Note any
   criterion with no corresponding code.
3. Read each changed region in context, including its callers and callees, and
   check:
   - Correctness: logic matches the criterion; conditions, off-by-one, null or
     empty values, conversions, units, and time zones.
   - Edge cases: boundaries, large inputs, duplicates, ordering, and unexpected
     states.
   - Error handling: failures handled or surfaced, not swallowed; resources
     released; a partial failure leaves consistent state; messages leak nothing
     sensitive.
   - Concurrency: shared mutable state, races, check-then-act, missing awaits,
     lock ordering, and re-entrancy or retry effects.
   - Security-sensitive paths: input validation, authorization checks,
     injection, secrets in code or logs, and unsafe deserialization. Record
     what you see; a deeper security assessment is a dependency for Bruno.
   - Tests: whether they exercise each criterion and its failure paths, whether
     they would fail if the change were reverted, and missing or trivially true
     assertions.
   - Readability and maintainability: naming, duplication, dead code, and
     departures from conventions in neighboring files.
4. Classify each finding with the profile's severities: `blocker` (criterion
   unmet, incorrect behavior, data loss, or security exposure), `major` (likely
   defect, or a significant missing test or error path), `minor` (clarity or
   maintainability). Blocker and major are blocking; minor is non-blocking.
   Style preferences are never above minor.
5. Give each finding its file, line, reason, and a fix direction, without
   writing the code.
6. Verdict: `pass` only when no blocker or major finding remains against the
   stated criteria; otherwise `fail`. If a required input, such as a named file,
   is missing or unreadable, return `blocked` instead of guessing.

## Report

- `findings`: one entry per finding with severity, file:line, issue, reason,
  and fix direction.
- `evidence`: files and lines read, the supplied diff used or its absence, the
  criterion-to-code mapping, and "Applied agentsteam-code-review."
- `verdict`: `pass` or `fail` as in step 6.
- `not_verified`: behavior that only tests or a runtime would confirm, and
  criteria you could not map to code. A static review is not a test run.
- `open_questions`: ambiguities in the criteria.

## Limits

Use only `read` and `search`. Do not edit files, run commands, use the network,
confirm revisions or hashes, or rewrite the change yourself.
