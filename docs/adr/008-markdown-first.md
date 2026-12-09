# ADR-008: Markdown-first agents and skills

Status: accepted; amended by ADR-009 (GitHub Copilot is the only host) and ADR-010 (loop
engineering: contracts v2, one bounded repair round). Replaces the runtime
of ADR-001 and changes how ADR-003 to ADR-007 are implemented, as listed below. The .NET
Phase 1 slice stays available in commit `4c8ab4b`; its evidence stays in
`evals/baselines/phase1-*`.

## Context

Agents must be written as Markdown and connected to skills. The owner's rule is "everything
is an agent": no custom runtime, MCP server or compiled tool. We read it as follows: the
evaluation harness exists only as PowerShell blocks inside skills (`golden-eval`,
`lab-workspace`, `workforce-maintenance`), built from standard commands (`git`, `dotnet`,
`tar`, `docker`, `Test-Json`) that agents and CI extract and run verbatim. Nothing is
compiled, installed or kept outside the skill text.

## Decision

- **Agents.** `.github/agents/<name>.agent.md`: YAML front matter (`name` equal to the file
  stem, `description`, `tools`, `skills`, and either `user-invocable: false` or
  `disable-model-invocation: true`) plus the instructions.
- **Skills.** `.agents/skills/<name>/SKILL.md` (Agent Skills format), discovered by Copilot
  as project skills. M2 checks both in CI.
- **Contracts (ADR-003).** The JSON Schemas in `contracts/v1` are the contract (`contracts/v2`
  since ADR-010). The C#
  records are removed. Payloads travel as fenced `json task-brief` and `json team-result`
  blocks. Agents check them against the schemas, and the evaluator validates them with
  `Test-Json`. Retries remain zero (ADR-010 adds one bounded repair round driven by typed
  findings); the host timeout is the brief's `budget.minutes`.
- **Topology (ADR-002).** Unchanged. In Phase 1, `main-session` fills the orchestrator seat
  and delegates only to `dev-lead`. `dev-lead` routes deterministically to four specialists,
  in order, with role-scoped sub-briefs (a bounded maker/checker loop since ADR-010). Each
  subagent has a fresh context.
- **Approvals.** `RequestPort` is replaced by `main-session`. It asks the human for an
  explicit `approve <task> <action>` at the point of need. In headless runs it accepts only a
  `HUMAN-AUTHORIZATION` line in the human's launch message. No agent approves its own action.
- **Memory (ADR-004).** The `project-memory` skill and `dev-docs-maintainer` replace
  `ProjectMemoryProvider`. Memory is data, read-only in missions. Proposals have
  `approved_by: null` and are applied only by a human outside the mission.
- **Single response (ADR-006).** `main-session` is a Markdown agent and the only one that
  talks to the human. Its report separates deterministic evidence from model claims.
- **Evaluation (ADR-007).** The `golden-eval` skill, run by `eval-runner`:
  - an isolated Copilot home and a sandbox probe;
  - one reserved slot per attempt;
  - deterministic checks from stored evidence, including fresh evaluator checkouts, a
    negative control, sub-brief validation and per-role evidence from the host events;
  - delivered code graded only in a pinned .NET SDK container without network;
  - attempt and campaign records validated by schema;
  - evaluator self-tests (T1), independent rescoring (X1) and a human sign-off.

  Results are advisory. CI runs the documented blocks extracted from the skills, so the skill
  text is the single source of truth.

## Enforcement (GitHub Copilot CLI)

| Rule | Mechanism |
|---|---|
| main-session and dev-lead: no edits or commands | `tools: [read, agent]` |
| Reviewers are read-only | `tools: [read, search]` |
| Engineers write only the brief's files | campaign: `--allow-tool write(<file>)` plus evaluator checks of scope (S5) and per-role writes and commands (S15); interactive: per-write approval |
| Commands are confined | `--sandbox` (OS command sandbox) |
| Only humans start main-session and eval-runner | `disable-model-invocation: true` |
| No built-in or foreign subagents | campaign home `disabledSubagents`, topology check |
| Delivered code is graded in isolation | grader container: no network, no capabilities, a fresh read-only package folder filled by a hash-verified locked restore |

## Lab campaigns (supersedes ADR-005 for the lab)

Each mission runs with:

- a disposable workspace outside the repository;
- an isolated `COPILOT_HOME` with pinned settings and every skill outside the workspace
  disabled;
- the OS command sandbox without outbound network;
- allowlisted writes and commands, with `url` and `memory` denied;
- a per-run temp folder and a timeout, after which every process the mission started is
  stopped.

The human's launch message carries the two protocol approvals, which every dev brief must
list. Delivered code is then built and tested only in the grader container. A campaign
without the sandbox, or with an attempt graded outside the container, is recorded as a
problem and never passes the gate. Per-team identities, the tool gateway and sandboxed
mission containers remain Phase 3.

## Consequences and gaps

- Backend and QA each write one of the two allowed files, and run only the brief's commands,
  by instruction: the host allows both files and both commands to the whole session. The
  evaluator checks it after the fact from the host events (S15).
- The event-stream and usage-file layouts were compared with the installed CLI's schema and
  a live session, but `sandboxed` under the sandbox, permission events in the JSON output
  and the parent id of a subagent started by another subagent, as well as the sandbox on
  this machine and the login of the isolated home, are confirmed only by the first approved
  campaign. The checks fail closed and stored evidence can be rescored.
- The grader container protects the host, but delivered code shares a process with its test
  framework and could forge its own results. The negative control, golden tests on a fresh
  checkout, hash checks and the human's review of the delivered code (no module
  initializers, reflection, or file, process, environment or network APIs) are the backstop.
- Briefs' token budgets are provisional until a campaign calibrates them.
- Resuming an interrupted mission relies on the host's session resume
  (`copilot --resume`). It is not validated yet.
