# Phase 1: local development vertical slice

## What is implemented

.NET 10, versioned JSON Schema contracts, Microsoft Agent Framework Workflows,
and isolated Copilot SDK sessions for:

```text
main_session (CLI)
  dev_lead
  RequestPort: approve edits
  backend_engineer
  RequestPort: approve host code execution
  qa_engineer
  security_reviewer
  docs_maintainer
main_session (deterministic verification and report)
```

Execution is sequential and in-process at the workflow level. Copilot inference
uses the authenticated CLI in a child process. There is no orchestrator agent,
cross-team service, registry, dashboard application or cloud deployment.

The fixed laboratory is a .NET pricing application. Each mission implements one
real feature (shipping, coupons or reward points), writes independent QA tests
and runs evaluator-owned golden tests. Each attempt starts from unimplemented
source in a **fresh local Git repository and mission branch**. The project root
and other attempts are never editable through agent tools.

## Requirements and build

- .NET SDK selected by `global.json` (10.0.404).
- Git on PATH.
- For live runs: an authenticated Copilot CLI compatible with SDK protocol 4.
  The local integration was checked with CLI 1.0.123-2.
- Offline tests do not require Copilot authentication or Azure.

```powershell
dotnet restore AIWorkforce.slnx --locked-mode
dotnet build AIWorkforce.slnx --no-restore
dotnet test tests\Workforce.Tests\Workforce.Tests.csproj --no-build --no-restore
dotnet format AIWorkforce.slnx --verify-no-changes --no-restore
dotnet run --project control\Workforce.Cli --no-build -- doctor
```

The repository does not replace your NuGet feed or authentication settings.
If the organization uses a package mirror, configure it through normal NuGet
settings. Never commit tokens. `WORKFORCE_COPILOT_CLI` optionally selects an
absolute path to an already installed compatible CLI.

`Microsoft.Agents.AI.Workflows` is pinned to 1.28.0 and `Microsoft.Copilot.SDK`
to 2.0.5. The published Agent Framework Copilot provider at 1.28.0 depended on
SDK protocol 3 and did not connect to this machine's protocol-4 CLI. The small
`IRoleWorker` adapter uses SDK 2 directly; it does not downgrade the user's CLI.
Framework execution/checkpoint/RequestPort APIs are still used, not imitations.
Preview SDK isolation controls are confined to that adapter.

## Human approvals and restart

Start without auto-approval:

```powershell
dotnet run --project control\Workforce.Cli --no-build -- run --task shipping
```

The CLI returns JSON containing `run_id` and `pending.request_id`, then exits
**75**. No code has been changed. Copy both IDs:

```powershell
dotnet run --project control\Workforce.Cli --no-build -- inspect --run <run-id>
dotnet run --project control\Workforce.Cli --no-build -- resume --run <run-id> --decision approve --request <edit-request-id>
```

The backend runs and a second approval appears, now with `changes.patch` as
evidence. The process exits again. Inspect the patch before allowing execution:

```powershell
Get-Content .workforce\runs\<run-id>\changes.patch
dotnet run --project control\Workforce.Cli --no-build -- resume --run <run-id> --decision approve --request <test-request-id>
```

Use the **new** request ID returned with the second approval. A stale ID is
rejected without consuming the current request or terminating the mission.
`--decision reject --request <request-id>` produces a blocked result and stops.
A decision is consumed once, not reused for the next gate. `--interactive` asks
on stdin instead. Missing or unrecognized human input leaves the request pending.
Decision, interactive and batch-approval modes cannot be combined.

`FileSystemJsonCheckpointStore` saves at every superstep. Resume reconstructs
the same topology and stable executor IDs. Completed role receipts prevent
repeating completed work. If the process died **inside** a role before its
completion receipt, the system refuses blind replay; start a fresh run. The
supported restart proof is at completed supersteps/approval boundaries, not an
exactly-once guarantee for arbitrary crashes.

Task definitions, loaded implementation modules, prompts, memory and evaluation
inputs are fingerprinted. Changing them requires a new run rather than resuming
different behavior. Manifest version 2 does not resume pre-fingerprint runs.
Concurrent resumes of one run are blocked by a file lock. A workspace changed
since the last completed role is not resumed. A durable terminal receipt restores
missing final JSON/Markdown reports without repeating roles or offering stale
approvals. `inspect` also recognizes a terminal receipt before report publication
finishes. Ctrl+C is propagated even when the workflow framework returns no event;
failed SDK abort requests are logged without replacing the original failure.

## Laboratory evaluation

This command explicitly authorizes nine local missions and execution of generated
C# on the host. It consumes Copilot credits:

```powershell
dotnet run --project control\Workforce.Cli --no-build -- eval --provider copilot --model gpt-6.2-astra --reasoning max --approve-lab
```

The gate requires **at least 2 passes out of exactly 3 distinct attempts for each
of all three tasks**, not an aggregate average. A pass requires successful
golden tests, at least two QA test cases, unchanged evaluator/build files, scoped
changes, and all five roles completing. Golden tests compile in their own
project; candidate test types cannot shadow them.

All nine run IDs must be globally unique. The scorer matches persisted manifests
and results against each attempt's task, provider, model, effort and execution
fingerprint. Mixed versions, missing evidence and fixture runs relabeled as live
cannot pass. Each campaign records a started attempt **before** invoking its
worker, retaining the paid run reference even if execution is interrupted.

For mechanism-only checks without inference:

```powershell
dotnet run --project control\Workforce.Cli --no-build -- run --task shipping --provider fixture --approve-lab
dotnet run --project control\Workforce.Cli --no-build -- eval --provider fixture --approve-lab
```

The fixture uses explicitly scripted role behavior through the same tools.
It is a test double, **not an autonomous agent**, and never sets `live_gate_passed`
to true. CI runs mechanism/contract regressions without credentials or paid
model requests. The live gate is a local acceptance benchmark, not yet the
model/prompt regression deploy gate of Phase 5.

## Artifacts and evidence

Each `.workforce\runs\<run-id>` contains:

| Artifact | Meaning |
|---|---|
| `run.json` | Immutable configuration and loaded-module/input fingerprints |
| `checkpoints` | Real framework checkpoints |
| `pending.json`, `approvals` | Approval evidence and explicit decisions |
| `roles` | Raw model output and typed completion receipts |
| `workspace` | Isolated local repository with scoped implementation/tests |
| `tests` | Independent TRX results and full command logs |
| `changes.patch` | Local delivery diff; not a remote PR |
| `memory-proposals` | Unapproved, uncommitted project proposals |
| `usage.json`, `tools.jsonl`, `traces.jsonl` | Measured usage and local audit/trace data |
| `terminal.json`, `result.json`, `report.md` | Recoverable host result with explicit not_verified |

Benchmark summaries are persisted incrementally under `.workforce\evals`.
Run artifacts are ignored by Git; curated evidence can be retained in
`evals\baselines`. Model work logs are labeled claims, not host verification.
`phase1-initial-live-report.json` is historical pre-correction evidence (8/9),
not final-version acceptance; see its companion `phase1-initial-context.json`.
Per-run `evaluation-attempt.json` ties each current campaign slot to durable
start/end and outcome evidence. Claimed failures without invocation evidence,
or failures contradicting a saved successful result, cannot certify a campaign.
An error publishing a completed mission's report is recorded separately as
`publication_warning`, not as a model failure. The assessor can use the durable
terminal receipt if final JSON publication was interrupted; fix the I/O problem
and `resume` that run to regenerate its reports without repeating agent work.

Known token subtotals are persisted incrementally from SDK usage events;
incomplete usage is flagged separately and blocks further work. Per-role
tool-call counts come from the host. Active elapsed time excludes waiting for a
human. Accounting is observed usage, not a billing estimate. A response already
in flight can overshoot a token budget; the SDK session is actively aborted on
limit/cancellation, and no unreported usage is presented as a verified total.
Agent calls time out after at most six minutes, bounded by the remaining mission
time. Fixed test processes have a three-minute cancellation limit and their own
process tree is terminated on timeout.

Local trace spans use `gen_ai` agent/model tags without recording prompts.
To view exported spans in an already running Aspire Dashboard, set its OTLP
endpoint before starting the CLI:

```powershell
$env:OTEL_EXPORTER_OTLP_ENDPOINT = "http://localhost:4317"
dotnet run --project control\Workforce.Cli --no-build -- run --task shipping --interactive
```

No dashboard is started automatically.

## Recorded local acceptance

The frozen Release campaign completed on 2026-12-08 with `gpt-6.2-astra` at
`max` reasoning: **shipping 3/3, discount 3/3, rewards 3/3**. Provenance verified
with no evidence errors or publication warnings. All per-role costs reconcile:
471,723 observed tokens and 82 host tool calls across nine missions.

The final report is
[`phase1-final-live-report.json`](../evals/baselines/phase1-final-live-report.json).
Its [context and binary fingerprints](../evals/baselines/phase1-final-context.json)
identify the reviewed build. Compact per-run evidence is retained under
`evals/baselines/phase1-final/runs`; full workspaces, checkpoints, TRX files and
raw inference remain under the ignored `.workforce/runs` directories.

All three delivery tasks (contracts/lab, runtime, evaluation/evidence) were
reviewed and approved by Opus 5.5 (`max`), Neon 4 (`xhigh`, its maximum supported
level) and Astra 6.2 (`max`) after corrections. The 61-test offline suite passed;
the subsequent evaluator-only correction also passed its four focused tests,
including the full nine-mission fixture campaign. The cross-process regression
exercises two approval pauses, stale-decision rejection and completed-run reuse
in separate CLI processes with the real workflow/checkpoint implementation.

## Boundaries that are intentionally not claimed

- The allowlist is enforced in code, but **generated C# executes as the host user**.
  It is not an OS/container sandbox. Run only trusted, explicitly approved lab
  missions here; untrusted repositories need the Phase 3 sandbox and identities.
- Native Copilot tools, delegation, discovered skills/instructions/hooks,
  extensions, cross-session memory and MCP access are disabled for role sessions.
  Only backend can write implementation; QA can write its single test file and
  run the fixed test commands; reviewer is read-only.
- `ProjectMemoryProvider` reads project brief/relevant files and optional team
  conventions as **data**, not system instructions. It has no write-back hook.
  `propose_memory` only creates pending proposals. Human approval plus a Git
  commit and promotion/expiry belong to Phase 4; they are not simulated here.
- No remote PR is opened, no branch protection is installed, and no Azure
  resources or access identities are created. These are explicit `not_verified`
  items, not disguised as successful checks.
- The LLM review is not an independent penetration test or a proof of safety.
  Phase 1 local acceptance is narrower than the plan's eventual production gates.

See [the saved plan](PLAN.md) and [architectural decisions](adr/001-runtime.md).
