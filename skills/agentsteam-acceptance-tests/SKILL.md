---
name: agentsteam-acceptance-tests
description: "AgentsTeam role-restricted skill. Allowed roles: pedro only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For pedro: turn acceptance criteria into a traceability matrix and deterministic automated tests covering boundaries and failure paths, editing only test files and fixtures, and independently verify another specialist's change without edits, using exact commands, exit codes, and a normalized git diff."
metadata:
  agentsteam-allowed-roles: "pedro"
  agentsteam-source: "original"
---
Allowed roles: pedro. If you are not pedro, stop here and do not apply or relay this procedure.

## Use when

A `test`, `propose`, or `verify` task from Bruno.

## Inputs

- Acceptance criteria, target files or revision, stated test commands, and
  prior results, including who authored the change and any preservation
  baseline.
- Existing tests, fixtures, and test conventions in scope.

## Procedure

1. For `verify`, check authorship first: if prior results show you authored
   the change, return `blocked`.
2. Build a traceability matrix with one row per criterion: the covering test
   (file and name), the case type (normal, boundary, failure), and its status.
   A criterion without a test goes to `not_verified`.
3. Derive cases from each criterion: boundaries (empty, one, maximum, just over
   the limit), invalid and missing input, error and timeout paths, duplicates,
   ordering, and date, time-zone, and locale edges where relevant.
4. Make tests deterministic: inject or freeze the clock, seed or stub
   randomness, never depend on test execution order or unordered collections,
   replace network and external services with fakes, and use synthetic data.
   Wait on conditions instead of fixed sleeps.
5. For `test`: edit only test files and fixtures in scope, never the code under
   test. Run each new test; when it targets a known defect, confirm it fails
   for that reason. A failing test that exposes a defect is a valid result.
   Then run the focused suite.
6. For `propose`: return the exact test text, the target file, and the
   insertion point. Edit nothing, run nothing, and label expected results as
   unexecuted.
7. For `verify`: change no file. In a Git repository record `git rev-parse HEAD`, the normalized
   diff from `git --no-pager diff --stat` and `git --no-pager diff` against the
   target revision or for the named files, and untracked files from
   `git --no-optional-locks status --short`, since the diff omits them. When the
   task asks for file identity, add a SHA-256 for each named file from a
   read-only local command. Compare against any supplied baseline. Never infer
   a repository change from checkout conversion. If Git is unavailable, report
   that limit and use the scoped baseline; do not waive a required Git check.

   For an exact substitution with byte preservation, verify the new bytes
   at the intended location, reverse only that span in memory and compare
   the reconstructed bytes or their SHA-256 with the pre-edit working file's
   bytes or file hash, not the inventory digest. A missing baseline leaves
   preservation unverified.
8. Run the stated or existing test commands and map every criterion to
   observed evidence from those runs or the diff. Verdict: `pass` only when
   every criterion has observed evidence; `fail` when any criterion is
   contradicted; `inconclusive` when evidence is missing.
9. Report every command exactly, with its exit code and relevant output lines.

## Report

- `findings`: the traceability matrix, defects exposed, and differences from
  the baseline.
- `evidence`: commands, exit codes, output excerpts, HEAD, the diff summary,
  hashes when requested, and "Applied agentsteam-acceptance-tests."
- `files_changed`: test files and fixtures for `test`; empty for `propose` and
  `verify`.
- `verdict`: as in step 8 for `verify`; null otherwise.
- `not_verified`: criteria without observed evidence and tests not run. Runs of
  your own new tests are self-checks.
- `open_questions`: criteria that are ambiguous or cannot be tested.

## Limits

Never change the code under test, and in `verify` never change any file. Do not
install or update dependencies, use the network, change git state, or leave
processes running.
