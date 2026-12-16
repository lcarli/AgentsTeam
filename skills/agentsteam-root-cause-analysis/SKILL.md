---
name: agentsteam-root-cause-analysis
description: "AgentsTeam role-restricted skill. Allowed roles: marcelo-nunes only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For marcelo-nunes: investigate a failure by stating the exact symptom, reproducing it locally, building a timeline, ranking hypotheses and testing each against evidence, and separating trigger, root cause, and contributing factors with a confidence level, a fix direction, and prevention suggestions, without implementing a fix."
metadata:
  agentsteam-allowed-roles: "marcelo-nunes"
  agentsteam-source: "original"
---
Allowed roles: marcelo-nunes. If you are not marcelo-nunes, stop here and do not apply or relay this procedure.

## Use when

An `analyze` task from Bruno asks why something fails: a failing test, an
error, a crash, wrong output, or intermittent behavior.

## Inputs

- The reported symptom, supplied logs or outputs, the command or steps to
  reproduce, and the expected behavior.
- The code, configuration, and tests in scope.

## Procedure

1. State the symptom precisely: what is observed, where, the exact error text
   or wrong value, and what was expected. Keep reported facts separate from
   your own observations.
2. Reproduce it locally with the narrowest command and record the command, exit
   code, and relevant output. Run `git --no-optional-locks status --short`
   before and after to confirm the command changed nothing; avoid commands that
   write files. If it does not reproduce, record each attempt and the
   conditions that may differ (data, environment, timing, ordering).
3. Build a timeline of the failing execution: inputs, calls, state changes, and
   the first point where actual behavior departs from expected. Use reads,
   existing logs, and reruns; do not add instrumentation, since that would
   change files.
4. List hypotheses that could explain the departure, ranked by likelihood. For
   each, write what evidence would support it and what would refute it, then
   check it with reads or local reruns (different inputs, an isolated test,
   repeated runs for flakiness). Mark each as supported, ruled out, or open,
   with the deciding evidence.
5. Classify what you found: the trigger (the input or event that exposed the
   problem), the root cause (the defect or decision whose correction prevents
   this class of failure), and contributing factors (missing tests, weak
   validation, misleading errors, environment differences).
6. Assign a confidence level: high when reproduction and code evidence agree;
   medium when the evidence is consistent but not reproduced end to end; low
   when only candidates remain. Name a root cause only at high or medium
   confidence; otherwise report the narrowed candidates.
7. Describe the fix direction: what must change, where, and which test would
   demonstrate it. Do not implement it.
8. Suggest prevention: a test, check, guard, or monitoring signal that would
   have caught the failure earlier.

## Report

- `findings`: symptom, timeline, hypotheses with status, trigger, root cause,
  contributing factors, confidence, fix direction, and prevention suggestions.
- `evidence`: exact commands, exit codes, output excerpts, file and line
  references, and "Applied agentsteam-root-cause-analysis."
- `not_verified`: open hypotheses and conditions you could not reproduce.
- `open_questions`: missing logs, environment details, or reproduction data,
  each marked blocking or not.

## Limits

Never edit or create files, redirect output to files, install anything, use the
network, or change git state or the working tree. Use synthetic data only.
