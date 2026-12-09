# ADR-010: Loop engineering for the dev team

Status: accepted. Amends ADR-008 (no retries, a fixed four-step pipeline, `contracts/v1`)
and ADR-009 (agent front-matter fields).

## Context

The owner's direction: "o foco é ter um time de agentes orquestrados, loop engineering, tudo
bem alinhado entre eles". The Phase 1 pipeline ran backend, QA, security and docs once each:
any failure ended the mission, no checker could send work back to the maker, and findings
were free text, so nobody could route them. Three reviewer models (Opus 5.5, Neon 4 and
Astra 6.2) reviewed the loop design before it was built.

## Decision

- **Contracts v2.** `contracts/v2` adds to TeamResult a `stop` object (`reason`, `action`
  for approval pauses, `detail`) whose reason must agree with `status`, and typed `findings`
  (`id`, `severity` blocking or advisory, `owner` = the role allowed to write the file,
  `file`, `line`, `problem`, `evidence`). `contracts/v1` stays only to read older evidence.
- **One bounded maker/checker loop.** dev-lead runs backend → QA → security. A QA or security
  result with stop reason `repair_needed` (at least one blocking finding) starts the only
  repair round: backend reruns if a finding is its own; QA reruns, writing if a finding is
  its own and otherwise in verify-only mode; security rechecks. Docs runs once, after a
  security `done`. A second `repair_needed` ends the mission `partial/rounds_exhausted`; a
  repair that changes nothing is `partial/no_progress`; a finding outside `scope.in` is
  `blocked/scope`. No step is ever retried as such: a new round needs new typed evidence.
- **Stop reasons have owners.** Specialists use `repair_needed` (checkers only),
  `budget_exhausted`, `denied`, `scope` and `invalid_input`; the lead adds
  `approval_required`, `rounds_exhausted` and `no_progress`; main-session adds `rejected`.
  The lead copies a specialist's stop, and main-session relays the lead's result unchanged.
- **Budgets.** Every sub-brief gets a tenth of the parent budget (`floor(P/10)` tokens and
  tool calls, `floor(P)/10` minutes): seven specialist runs at most, with a planned reserve
  for the lead. The golden briefs allow 10,000,000 tokens, 300 tool calls and 60 minutes, so
  each specialist gets 1,000,000 tokens, 30 tool calls and 6 minutes. These numbers come from
  the Copilot sessions stored on the build machine: single-turn subagent runs with up to 12
  tool starts used 111,000 tokens at the median and 328,000 at the 90th percentile, with 13
  to 20 starts 213,000 and 557,000, with 21 to 30 starts 580,000 and 1,170,000, and with 21
  to 40 starts 707,000 and 1,250,000 (input
  tokens include cached reads, about 48,000 per model call), in 108 to 150 seconds at the
  median and 318 to 454 at the 90th percentile. A QA repair with a poll for each slow
  command needs 20 to 25 tool calls. The first budgets (1,000,000, 120 and 30, a share of
  100,000, 12 and 3) would have stopped most specialists. S13 gates the mission's tokens,
  tool calls and minutes and each specialist's tool calls (its tool starts in the host
  events); a sub-brief's tokens and minutes are planning targets, recorded per specialist.
- **Alignment is checked, not assumed.** The same rules live in dev-lead, the protocol's
  section 7, the evaluator's replay of the loop (S14) and the self-test generator (M3 of
  `evals/golden/dev/selftest-generator.md`). T1 replays every loop shape and its failure
  modes from fixtures that M3 generates; CI fails when the committed fixtures differ from
  M3's output. M2 pins every agent's tools, skills and invocation flag, because S15's tool
  table and S4's topology depend on them.
- **The evaluator follows the loop.** S2 requires the report to be dev-lead's own result,
  unchanged; S4 accepts only the sequences the loop allows; S11 requires the proposals to be
  docs_maintainer's, unchanged; S14 replays the loop over the specialists' own results; S15
  requires host evidence for each claim (a backend `done` after a passing build, a QA `done`
  after a passing test run, a QA `repair_needed` after a failing one, and for a claimed
  `done`, a passing test run and a security read of both files after the last write). The
  skill's check map names the component to look at for each failed check.

## Consequences

- A mission can now recover from one round of defects, at the cost of up to seven specialist
  runs. The budgets were calibrated on other agents' sessions; the first campaign checks
  them against these agents' own use.
- The lead's gates read model-written text (`verification.verified`); S15 matches every
  executor's `verified` items one-to-one with the last runs of its commands in the host
  events, so a lead that trusts a false claim still fails the evaluation.
- No live mission has run a repair round, an approval pause or a resume yet; the self-tests
  cover them with synthetic events only.
- Agent front-matter fields outside M2's allow-list (`model`, `reasoning-effort`, `hooks`,
  per ADR-009) are adopted only together with a pin and the checks they affect: for example,
  S4 compares every model a mission used with the campaign's model.

## Review

Opus 5.5, Neon 4 and Astra 6.2 reviewed the design, then the implementation. On the
implementation, Opus and Neon approved with changes and Astra rejected it, with 28 findings
in all. The corrections:

- The `verified` items have one exact format (`<role>: <command> exited <code>`, plus test
  counts), and S14 enforces the lead's gates on them: the lead continues only past a
  passing build or test run, and a round-1 QA repair request must deliver the tests.
- S12 compares QA's claimed test counts with the evaluator's own rerun.
- The lead's `not_verified` and `open_questions` keep every specialist's items.
  main-session relays only a sound result (valid, for its task, an allowed stop,
  docs_maintainer's unapproved proposals for the project) and otherwise reports
  `blocked/invalid_input`.
- Sub-brief inputs are compared as exact sets, a round-2 objective must name every relayed
  finding, and the launch message must carry the authorization line.
- S15 knows the host's real tools (`rg`, `apply_patch` with raw-string arguments,
  `write_file`, `str_replace`, LSP renames) and counts reads of spilled tool output. It
  requires full security reads, a failing QA test run after QA's last write before a
  repair request, and a passing last test run for a `done` claim.
- S13 gates each specialist's tool calls against its share.
- T1 covers CRLF payloads, POSIX paths and forwarded timestamps.
- X1 can rescore with a corrected evaluator that descends from the campaign commit.

Rejected, with evidence:

- Ordering same-time events by phase (Neon). In 56 stored subagent runs with 4,106 tool
  events, the evaluator's order showed no violation. The proposed tie-breaker would place a
  `subagent.started` before the previous `subagent.completed` of the same millisecond and
  fail S4 falsely.
- Checking the free prose of specialist prompts (Opus): too brittle. The blocks and
  approval lines are checked exactly; the rest is a documented residual.

Residuals: work that continues after a denied tool call is not detected, because the denial
shape has not been observed; S14 does not compare the order of constraints or the
acceptance criteria.

Second round. Opus and Neon approved with changes; Astra rejected again, with one blocking
finding: a QA could report a build it never ran. 17 findings in all. The corrections:

- S15 matches each executor's `verified` items one-to-one with the last runs of its
  commands: a reported command that never ran, an extra item or an unreported run fails.
- S12 decides by revision, not by status: it compares QA's counts with the evaluator's rerun
  only when no file changed after QA's last test run. The fixtures of the failing loops now
  deliver what their last QA run tested, so their claims must match the rerun too.
- Security reads are judged by the line ranges the host returned, merged from line 1:
  chunked reads count; gaps, truncation notices and too-large notices do not; a file that a
  later round changed needs an earlier read that reached its end. The security reviewer
  reads each file whole.
- A spilled tool output may be read only by the agent whose call produced it.
- The launch prompt must equal the batch prompt exactly, and X1 reads the task manifest from
  the campaign commit.
- QA's derived inputs are deduplicated. A round-2 objective names the findings its step
  handles: its own for backend and write-mode QA, all of them for verify-only QA and
  security. After a result that passes the gates the lead must continue, since its rules
  are now exhaustive. QA omits test counts when no test ran.
- S13 counts each specialist's tool starts, because the host's `totalToolCalls` differs from
  them in 65 of 293 stored runs. A sub-brief's tokens and minutes are planning targets.
- The tool-call budget is 300 per mission and 30 per specialist (Opus), and the test filter
  has no quotes, so the command matches exactly in the brief, the shell and the report.
- In T1, views return the delivered file's lines, and forwarded lifecycle events carry no
  `occurredAt`, as on the host.

Contested and kept: 60 minutes per mission (Neon: a hung slot can burn an hour). The worst
two-round loop fits at the 90th percentile, the timeout bounds a stalled slot, and a stall
watchdog waits until a campaign shows the need.

Residuals: as in the first round, plus an earlier-round read is trusted to the host's notice
wording of CLI 1.0.123-2 (final reads are also checked against the delivered line count).

Third round. All three approved with changes: Neon (3 findings, all its earlier ones
resolved), Astra (5, after rejecting twice) and Opus (3, none blocking). The corrections:

- A command the host refuses completes without an exit code (41 of 41 refusals in stored
  sessions: `success: false`, `Command not executed.`, no `shellExecution` or `sandboxed`).
  It needs no `verified` item, and the sandbox rule exempts it only when its agent stops
  `blocked/denied`; before, such an honest stop failed S15 whatever the agent reported.
- S12 compares a same-revision claim with the evaluator's rerun as it is: counts exactly
  when the rerun produced counts, and then the same ones. A build failure gave null counts,
  which PowerShell turned into zeros, so a `0 passed, 0 failed, 0 total` claim passed, and a
  claim that left out the counts of tests that ran was never compared.
- dev-lead checks results against the status and stop-reason rules of protocol section 7,
  not the whole section: an extra `verified` item is S15's to catch, and the lead
  continues past it.
- An executor returns `done` only when the last run of every command it started has
  finished (Astra: a QA could leave its build running and omit it). Opus proposed instead
  to allow `done` and disclose the unfinished command in `not_verified`; the stricter rule
  needs no free-text disclosure the evaluator cannot check, and a QA keeps an honest `done`
  by reading the slow command to its end.
- Test counts are accepted only on the test command.
- A spilled tool output is bound to its producer only by the host's notice at the start of
  a result, naming the file under the run's temp folder: in the stored sessions every one of
  930 spill reads followed such a notice, while spill names also appear in 3,507 other
  result strings.
- A view is credited with no more lines than were requested and returned, so a source line
  that looks like a truncation notice cannot extend it.
- T1 tracks each edit's content, so earlier rounds see their own revision; two cases have
  revisions of different lengths.
- The mission token budget is 10,000,000, a share of 1,000,000 (Opus): runs with 21 to 30
  tool starts use 1,170,000 tokens at the 90th percentile, so 5,000,000 failed a two-round
  mission whose executors used the upper half of their tool-call share.

Each new rule has a self-test case (now 109), and reverting the rule makes its case fail.
Residual (Opus): an earlier-round view whose range ends exactly at that revision's last
line is not recognized as complete; the security reviewer reads each file without a range.

Confirmation round. Neon approved; Astra and Opus approved with changes:

- A `done` executor must have finished, or stopped with the host's stop tool before running
  the command again, every run it started, not only the last run of each command (Astra: a
  successful retry hid a build that was still running; a stop issued only after the retry
  does not count).
- Each QA report of the test command carries exactly the counts of the one test summary its
  run printed: VSTest's line or the terminal logger's, in the call's result or a later read
  (Astra: a round-1 QA left out counts its output showed, and only the final claim was
  compared with the rerun). In stored sessions, 914 of 1,323 `dotnet test` completions show
  such a summary in the model-visible result; when none is found, S15 does not check counts.
- In T1, views before a file's first edit show the lab's file, as a mission starts (Astra).
- The AI-credit cap is sized to the token budget (Opus). The CLI's cap is per session,
  shared with subagents, and ends the mission when reached. The price per token falls with
  session size: local sessions over 5M tokens cost 23 to 89 credits per 1M tokens at the
  median for the frontier models used here, and sessions under 250k tokens 3.3 to 5.8 times
  as much. So a mission that uses its 10,000,000 tokens costs a few hundred to about a
  thousand credits. R1 prints an estimate at the sandbox probe's rate, divided by 0.9
  because the CLI disables tools in the last 10% of the cap (Astra). The estimate usually
  overstates a mission's cost but does not bound it (Astra), so R1 refuses only a cap below
  a sixth of it (Opus); a sixth refuses no cap that the local medians show to be enough. It
  reports the probe's own spend apart from the slots' caps, or that it is unknown when the
  probe's usage was not recorded, and the probe now runs with the campaign's cap instead of
  30.

Six new cases (115 in total); each of ten reverted rules makes a case fail.

Final check. Neon approved. Opus approved, noting that a stop sent in the same batch of tool
calls as its rerun completes after the rerun starts (all calls of a batch start first: 1,256
of 1,256 batched messages in recent local sessions), so S15 rejects it while the texts
allowed it. The evaluator stays strict, because such a rerun can start while the hung run is
still alive, and the protocol, QA and backend texts now say to wait for the stop's result
first. Astra approved with changes: the probe-rate figure is an estimate, not a bound, and
when the probe's usage was not recorded R1 says its spend and the estimate are unknown
instead of "no probe ran". Both applied, and Astra and Opus approved the result.
