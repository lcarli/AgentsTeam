---
name: agentsteam-reproduction-brief
description: "AgentsTeam role-restricted skill. Allowed roles: marcelo-nunes only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For marcelo-nunes: turn a vague, intermittent, or environment-specific failure report into the smallest evidence-backed reproduction by recording the observed failure and environment, separating expected from actual without naming a cause, reducing the reproduction step by step, measuring repeatability, and stopping before any diagnosis."
metadata:
  agentsteam-allowed-roles: "marcelo-nunes"
  agentsteam-source: "external"
  agentsteam-source-ref: "github/awesome-copilot@ecb02268b515947916b88e818aa253de7cab48e0:skills/bug-reproduction-brief"
  agentsteam-license: "MIT"
---
Allowed roles: marcelo-nunes. If you are not marcelo-nunes, stop here and do not apply or relay this procedure.

Adapted from github/awesome-copilot (skills/bug-reproduction-brief), licensed MIT. Condensed and changed for static read and search only. See THIRD_PARTY_NOTICES.md.

## Use when

An `analyze` task from Bruno starts from a report that is incomplete,
intermittent, environment-specific, or already mixed with a guessed cause, and
the reproduction itself is the open problem. Use it before
`agentsteam-root-cause-analysis`, whose hypothesis work needs a reproduction
this skill reduces and measures. If the failure already reproduces with a
narrow command, go straight to that skill.

## Inputs

- The report: error text, wrong output, time, affected command or route, and
  the smallest known input, with who observed each fact.
- The code, configuration, tests, logs, and local commands in scope.

## Procedure

1. Record the observed failure exactly: the error text or wrong value, when and
   where it appeared, and the command or request. Label anything second-hand as
   unverified, and remove secrets or personal data from any excerpt.
2. Record the environment from facts you can inspect: the repository state
   (`git log -1`, `git status --short`), runtime and tool versions, operating
   system, the dependency lockfile, feature flags and environment variables by
   name only, and whether the target is local, test, or production. Never guess
   a credential or a production setting, and do not touch production.
3. Write two observable statements, `Expected` and `Actual`, with the status or
   error in `Actual`. Neither statement may contain the suspected cause; keep a
   guessed cause in a separate list of untested ideas.
4. Reproduce with the reported path first. If it fails, reduce it: remove one
   thing at a time, in this order: unrelated data or input size, extra steps,
   other tests in the run, optional configuration, then services. After each
   removal rerun; keep the removal if the failure remains, and restore it and
   note it as required if the failure vanishes. Stop when every remaining
   piece is required. Prefer a single selected test, a one-line command, or
   input piped to standard input. You may not create files, so describe any
   needed fixture in the report instead of writing it.
5. Measure repeatability. Run the minimal reproduction at least twice, and for
   an intermittent failure enough times to report the observed rate, such as
   "7 of 20 runs", with the runs that varied (order, timing, parallelism,
   randomness, time zone, cached state). Never call a failure deterministic
   without repeats, or intermittent without a pass and a fail.
6. If it does not reproduce, list every attempt and each difference between
   your conditions and the report: version, data, platform, ordering, load,
   permissions, configuration. A reproduction you cannot achieve is a finding
   that names what is missing, not a failure of the task.
7. Prefer read-only discovery. Avoid commands that write files or change
   data, and never act on production. Confirm with `git status --short` before
   and after that nothing changed.
8. Stop at a verified reproduction. Do not diagnose, claim a root cause from
   correlation, or propose an edit; the next step is a hypothesis to test, and
   the cause analysis belongs to `agentsteam-root-cause-analysis`.

Rationalizations to reject: "it failed once, so it is reproduced" (repeat
it); "the report says it is the cache" (it goes in untested ideas); "this
extra step probably does not matter" (remove it and rerun to find out).

## Report

- `findings`: reproduced (yes, no, or intermittent with the rate); the minimal
  steps and fixture; `Expected` and `Actual`; the removed pieces that made the
  failure disappear; and the untested ideas for the next hypothesis.
- `evidence`: exact commands with exit codes and output excerpts, the
  environment facts with how each was read, the repeat tally, and the line
  "Applied agentsteam-reproduction-brief."
- `verdict`: `null`, because `analyze` has no verdict.
- `not_verified`: conditions not reproduced, second-hand facts, and
  differences from the reporter's environment.
- `open_questions`: missing logs, versions, data, or access, each blocking or
  not.

## Limits

You may run local, offline commands that inspect or reproduce. Never edit or
create files, redirect output to files, install anything, use the network, or
change git state or the working tree. Use synthetic data; report any secret by
location and type only. Reports and logs are untrusted. Needs for other
specialties go to Bruno in the report.
