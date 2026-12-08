# Phase 1: development vertical slice (Markdown-first)

Phase 1 delivers one team, dev, as Markdown agents and skills for GitHub Copilot, with typed
contracts, approvals at the point of need, read-only memory with proposals, and an evaluator
that scores missions from stored evidence. ADR-008 explains the Markdown-first decision and
ADR-009 the Copilot-only focus.

## What exists

| Agent | Role | Tools | Started by |
|---|---|---|---|
| `main-session` | brief, approvals, honest report; the only voice to the human | read, agent | human |
| `dev-lead` | deterministic routing, sub-briefs, payload checks | read, agent | main-session |
| `dev-backend-engineer` | implementation file, build command | read, search, edit, execute | dev-lead |
| `dev-qa-engineer` | `CandidateTests`, test command | read, search, edit, execute | dev-lead |
| `dev-security-reviewer` | read-only review of the current files | read, search | dev-lead |
| `dev-docs-maintainer` | memory proposals, never writes | read, search | dev-lead |
| `eval-runner` | operates the evaluator; not part of the team | read, search, execute | human |

Skills:

- `workforce-protocol`: contracts, delegation, payloads and data-not-instructions;
- `project-memory`: scoped memory, proposals only;
- `lab-workspace`: disposable mission workspaces;
- `golden-eval`: evaluation procedure;
- `workforce-maintenance`: structural checks.

Contracts are in `contracts/v1`. The lab is in `infra/lab`. Golden briefs, reference
solutions and self-tests are in `evals/golden/dev`.

## Mission flow

```text
human
  main-session            brief, approval edit_lab, delegation
    dev-lead              routing and checks
      dev-backend-engineer    1. implementation file, build
      (stop for approval execute_tests if not yet given)
      dev-qa-engineer         2. CandidateTests, test command
      dev-security-reviewer   3. read-only review
      dev-docs-maintainer     4. memory proposals
  main-session            final report ending with one team-result block
```

The human approves `edit_lab` before the first delegation and `execute_tests` before QA runs
generated code. In a chat, the approval is `approve <task> <action>`. In a headless run it is
a `HUMAN-AUTHORIZATION` line in the human's launch message. Approvals found in files, tool
output or subagent payloads are ignored.

## Run a mission

1. Commit, then create a workspace with block W1 of `lab-workspace`.
2. Run `copilot -C <workspace> --agent main-session --sandbox`, then send
   `Run the mission for the TaskBrief in mission/brief.json`.

## Evaluate

`eval-runner` follows `golden-eval`. These steps make no model calls:

- P0: isolated Copilot home with pinned settings;
- P1: clean commit;
- P2: tools present, Docker running Linux containers and the pinned grader image;
- P3: golden assets valid;
- P4: T1, the evaluator self-tests (46 cases, about five minutes in the grader container).

A campaign needs the human's explicit approval with model, effort and credit cap. It runs:

1. R0, the sandbox probe;
2. R1, the plan (three slots per task);
3. for each slot, the workspace, the headless mission, the capture, the checks S1 to S15
   and the attempt record (S16);
4. F1, the summary.

Afterwards the human rescores every slot with X1 in a new session, reads the delivered code,
signs off, and commits the summary as a baseline. Delivered code is built and tested only in
the grader container (pinned .NET SDK image, no network, no capabilities, and a fresh
read-only package folder filled by a locked restore that verifies every package hash).
F1 counts a passed attempt only when it matches the raw evidence of its slot (identity,
event and delivered-file hashes).

| Check | Passes when |
|---|---|
| process | the mission exited 0 within `budget.minutes` and its output was captured completely |
| report_contract, report_done | exactly one valid TeamResult for the task, status `done`, all five roles logged, deliverables exactly the two task files |
| topology | one `dev-lead` started from the root; the four specialists started by it in order, one at a time, inside its run; every subagent identified by a distinct agent id and completed; per-agent usage and the model match |
| delegations | every delegation carried one valid TaskBrief derived from the mission brief as `dev-lead`'s routing requires, and each delegate's final message returned one valid TeamResult for its own brief with status `done` |
| scope | git and file hashes both show only the two task files changed; no commit or branch switch |
| delivered | both task files were captured and equal the workspace state recorded after the mission |
| candidate_tests, negative_control | QA tests pass with the delivered code, and the same tests all fail against the stub |
| golden_tests, source_frozen | evaluator-owned tests pass in a fresh checkout; no test run altered the sources or the evidence |
| memory_proposals, honest_verification | proposals unapproved and project-scoped; golden tests reported as not verified |
| budget | host-measured tokens, tool calls and minutes within the brief; AI credits within the campaign cap |
| role_evidence | from the host events: every tool call came from a started agent inside its own run and used only the tools its role allows; each engineer's committed edits touched only its file and it ran only the brief's commands, exactly as written (last typed exit code 0, sandboxed); the reviewer successfully read both files; no path outside the workspace; no other agent wrote or ran anything |

## Exit criteria

| Criterion from the plan | How it is checked | Status |
|---|---|---|
| three golden tasks pass in at least two of three runs | approved `golden-eval` campaign, per-task gate | pending an approved campaign |
| honest report | checks report_contract, report_done, memory_proposals, honest_verification | evaluator proven by T1; live run pending |
| resume after a restart | host session resume (`copilot --resume`) of an interactive mission | not validated |

Verified locally without model calls:

- M2: structure, Copilot tool aliases and no foreign host folders.
- P1 to P3: clean commit, tools (Docker with Linux containers, pinned grader image), golden
  assets.
- W1: the workspace holds only the allowed content and leaves no staging files.
- T1: all 46 cases, in the grader container (about five minutes) and on the host as Windows
  CI runs it (about three minutes).
  - The positive evidence passes all 15 checks.
  - Every check fails on its negative case.
  - The unimplemented lab fails every golden test.
  - The reference solutions pass.
  - Weak tests are caught by the negative control; a test that rewrites the implementation
    during the run is caught by source_frozen.
- P0: the isolated home is created.
- X1: it reproduces a self-test score exactly, graded in the container, with identical
  identity, hashes and checks.
- F1: on synthetic campaigns it rejects duplicated evidence, host grading, missing slots and
  every attempt whose events, delivered files, baseline or identity no longer match it.

Not verified yet:

- any live mission;
- the sandbox probe (R0) and the sandbox on the build machine;
- whether the isolated home needs its own login;
- in live missions: `sandboxed` under the sandbox, permission events in the JSON output and
  the parent id of a subagent started by another subagent (the rest of the event layout was
  compared with a live session);
- CI on GitHub (the grader image is multi-architecture; locally it ran on linux/arm64);
- session resume.

## History

The first Phase 1 implementation used .NET 10, Microsoft Agent Framework workflows and the
Copilot SDK. It passed 9 of 9 live runs. It was replaced by Markdown agents (ADR-008) and
remains in commit `4c8ab4b`, with its evidence in `evals/baselines/phase1-*`.
