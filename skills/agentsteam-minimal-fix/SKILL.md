---
name: agentsteam-minimal-fix
description: "AgentsTeam role-restricted skill. Allowed roles: caio only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For caio: fix only the reviewed issues listed in a fix task by reproducing each one, pinning it with a focused failing test when tests are in scope, applying the smallest change without refactors, and reporting the exact diff scope."
metadata:
  agentsteam-allowed-roles: "caio"
  agentsteam-source: "original"
---
Allowed roles: caio. If you are not caio, stop here and do not apply or relay this procedure.

## Use when

A `fix` task from Bruno lists issues that a review or verification already
identified, with the affected files and criteria.

## Inputs

- Each listed issue with its source finding (report, file, line, severity).
- Target files and the test scope from the task.
- The focused test command, or the project's existing one for the affected
  area.

## Procedure

1. Restate each listed issue in one sentence: expected behavior, actual
   behavior, file, and line. If an issue is ambiguous or cannot be tied to a
   location, do not touch it; return a blocking question.
2. Reproduce it locally with the focused existing test or a local command that
   exercises the path. Record the exact command, exit code, and failing output.
   If it does not reproduce, say so; fix it only when the defect is evident from
   the code at the cited line, and label that fix as unconfirmed by
   reproduction.
3. When tests are in scope, identify an existing test that fails because of
   the issue, or add the smallest focused test that would fail without the fix.
   Run it and confirm it fails for the stated reason, not because of setup.
4. Make the smallest change that resolves the issue inside the target files.
   No refactors, renames, formatting sweeps, dependency changes, or unrelated
   cleanup, even when nearby code looks wrong; record such observations as
   findings instead.
5. If the fix needs a design decision, a public contract change, or edits
   outside the target files, do not attempt it; mark that issue blocked with
   the reason.
6. Reread every changed file. Rerun the focused test, now expected to pass, and
   the existing tests closest to the changed code to catch collateral breakage.
   Record each command and exit code.
7. Build the diff scope from your reread: for each changed file, the line
   ranges touched, the lines added and removed, and the listed issue each hunk
   serves. Every hunk must map to a listed issue; undo any edit that does not.

## Report

- `files_changed`: exact paths.
- `work_performed`: one entry per issue with status fixed, fixed but not
  reproduced, or blocked.
- `evidence`: per issue, the reproduction command and failing output, the test
  added or identified, the passing rerun, exit codes, the diff scope, and
  "Applied agentsteam-minimal-fix."
- `findings`: unrelated problems you noticed but did not touch.
- `not_verified`: checks not run and why. Your reruns are self-checks;
  independent verification is for Bruno to assign.
- `open_questions`: design decisions or scope changes needed for blocked
  issues.

## Limits

Edit only the target files and, when tests are in scope, focused tests. Use
`execute` only for local builds and tests of the assigned work. Do not install
or update dependencies, use the network, change git state, or leave processes
running. Never weaken or delete a test to make it pass; report the conflict.
