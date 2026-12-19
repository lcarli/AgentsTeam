# ATLAS

[AgentsTeam](../README.md) / [Validation](validation.md)

**First check:** choose a conversation, open a criterion under **Project
delivery** or its conversation summary and inspect the task and verifier.
Use Tab and Enter to open a linked check, Escape to return. If no criterion
is mapped, start with the [evidence index](validation.md#requirement-evidence-d02).
This local view is not a public dashboard. [Disable it](configuration.md)
if your project cannot retain these observations.

## Live activity board (optional)

While the team works, a Kanban-style board shows which tasks exist, which team
owns each one, who is working, who is waiting on a delegate, and what is
blocked, failed, or waiting for you. Open
`.agentsteam/board/board.html` in a browser or `.agentsteam/board/board.md` in
an editor. The Markdown view groups calls by team. For a coordinated plan,
the overview shows current results and links directly to blocked or failed
orders. It separates **reported complete** from **accepted with recorded
evidence** when the counts differ. It also shows observed peak concurrency
(including simultaneous WOs for one lead), correction totals and time to
the last reply separately from session closure, when available. Queued
calls and launch acknowledgments do not establish overlap.

**Project delivery** in HTML and Markdown separates recorded WO outcomes
from current [requirement evidence](method.md#requirement-evidence). Select a named
check to open the corresponding WO, or follow its Markdown link. A changed
artifact can leave an accepted historical WO beside a stale check. The
project includes unmapped requirements; a filtered conversation shows the
requirements linked to it, still requiring **all** their checks across the
project to pass. Counts of pending and stale items refer to individual
criteria. Only explicitly tagged human decisions from Rafael's record
requests are shown. They are reported choices, not new approvals.

Elapsed time combines request-to-reply intervals, excluding idle gaps.
Work excludes observed human waits within each conversation. Each total
counts overlapping intervals only once; work in one conversation can overlap
waiting in another. Unfinished intervals have no final duration. This is
wall time, not CPU use.

Credits are unavailable unless you explicitly match a complete Copilot CLI
usage export to the corresponding session **and** last reply. In the ignored
board directory only, an optional `usage.json` can contain:

```json
{"version":1,"sessions":[{"session":"synthetic-1","replyAt":1800000000100,"source":"copilot-cli","aiCreditsStatus":"complete","totalNanoAiu":1250000000}]}
```

Use the board session ID and its last root `agentStop` timestamp in
milliseconds. Copy the two counters from the known matching usage output,
not the transcript. Do not guess associations from timestamps. A missing,
stale, ambiguous or incomplete source cannot produce a project total.
Use a regular local file up to 256 KiB; do not commit it. This is an
attributed observation, not an authenticated bill or a currency estimate.

The HTML board has three views:

- **Kanban** shows the delegation chain, open questions and a card per agent
  call with the caller, team and elapsed time. Under **In progress**, blue
  outlines and an animated **Working** badge distinguish active calls from
  agents waiting on delegates. Reduced-motion settings disable the animation.
- **Tasks** shows progress, then one **objective** per request Rafael handled.
  Each published WO has its own card, including work not yet dispatched. The
  lanes are **Backlog**, **Ready**, **In progress**, **Review**, **Testing**,
  **Accepted** and **Blocked or failed**. Open a card for the responsible
  team, deliverables, shared reads, write targets, acceptance criteria, definition of done,
  evidence, checks and attempts. Follow **Depends on** and **Unblocks** to
  other cards, or select a call to open it in **Workflow**.
- **Workflow** shows events in order. Select a card or event for its work order,
  result and related calls. **Blocks & follow-ups** filters the history to
  problems and later calls on the same delegation branch within that turn.
  A later call is not proof of a retry or fix. Cards, workflow details and
  the Markdown board show the actual blocking questions, refusal reasons or
  tool errors reported for each call. If no explanation was recorded, the
  board says so.

**One board per project.** Starting another chat with Helena adds its work
to the same board. Each conversation keeps a number (`C1`, `C2`, ...) in
`index.json`, shown on its delegation chain, cards, work orders, questions
and Workflow events. Select a conversation in **Conversations** to filter
all three views, or **All conversations** to see the project. Rafael assigns
`WO-1`, `WO-2`, ... using the project summary, previous plans and retained
board. The IDs stay with the delivery through corrections. There is no atomic
number allocator across concurrent chats. The Markdown board includes a
**Work order status** summary and the detailed checklists.

The board includes all retained conversations with a prompt, call or question,
not just the last 50. The next recorded event or manual `render` restores
conversations dropped from older indexes when their `sessions/` records still
exist. It cannot restore deleted records.

Helena's hook context lists up to five recent conversations with their states
and clipped prompts as board data, not instructions or approvals. When a
request relates to work in progress, Rafael and the responsible team leads
decide its dependencies and safe sequence; Helena does not ask you to choose
routine parallel-versus-wait scheduling. The board does not lock files or
queue work, so it cannot guarantee safe simultaneous writes across
conversations. The team must verify that parallel changes are isolated, or
sequence conflicting edits and report any runtime limitation.

**Work order** shows the objective, operation and assignment as soon as the
delegation hook receives them. For a plan with several workstreams, the card
shows only the recipient's assignment. Expand **Requirements** for deliverables,
acceptance criteria and requested checks, when supplied. If the hook could not
extract a structured order, the card says so instead of showing the raw prompt.

On a Sócrates card, each finding shows its ID, severity, claim and suggested
change. Expand **Supporting details** for the location and evidence. Later
rounds show the status and evidence Sócrates reported for each earlier ID.
Zero new findings does not by itself mean earlier findings were resolved.
The Markdown view lists the same information under **Call details**. Rebuilding
older records cannot recover discarded text.

**Calls, tasks and delivery are distinct.** A background launch is not a
return, and a returned call can report a blocked delivery. The percentage
counts plan tasks, not product readiness;
each objective shows the reported outcome, never an inferred product pass.
Development plans separate testable features even for the same owner, with
independent checks on each implementation before dependent tasks start.
Within an assignment, a specialist may correct one read-only invocation
rejected before execution by shell parsing or executable selection. A bad
assertion is different: when a contract proves the verifier's probe was wrong,
the lead can use a correction round for a focused recheck on the same task.
The original result remains visible. Neither consumes the coordinator's
procedural recovery or authorizes replaying writes, retrying a denial, or
relaxing a requirement to match the application.

**Development corrections.** A request allows up to three correction rounds
per defect and 30 in total, not one fix for the entire project. A transport
failure and a separate validation defect on the same task have different IDs.
Each targeted fix and its required rechecks count together as one round per
defect. A recurring problem keeps its count. For parallel work, Rafael alone
assigns defect IDs and charges rounds. `bruno: initial only` authorizes no
corrections; `bruno: prepaid D5 3/3 14/30` authorizes only that already
charged round. Disjoint fixes can then run together. `bruno: exclusive`
delegates accounting on a single development path until its totals reconcile.
ATLAS shows the highest cumulative count observed, not the sum of reports or
the last reply to arrive. It flags exhausted defects but does not enforce
the budget.

**Execution without verdict.** During an approved, numbered verification,
Pedro can tag a synchronous shell check, for example `ATLAS verify WO-5 suite`.
If the client reports the result, the call and WO can retain the exit code
and reliable test counts or an aggregate file identity even if the final
report never arrives. A successful command is not a passing verdict. Do not
add a subset to its parent suite. See [Pedro's protocol](../com.github.copilot/agents/pedro.agent.md).

If one branch stalls, other ready tasks continue. For example, after the API
contract is agreed, screens and setup instructions can progress independently
of expense processing. Real integration, documented startup and final browser
checks still require the working components. Neither a partial UI nor passing
backend tests alone make the application complete.

**Tasks** follow the [shared contract](../AGENTS.md#4-work-orders-and-lead-tasks).
The first numbered dispatch publishes the compact plan. Each call selects one
`wo_id`; other planned items are context, not instructions to that team. For
generic assignments the lead sends one `task_plan` entry and uses that WO ID
as the specialist `task_id`. The lead returns the plan and per-item evidence
in `wo_result`. Rafael owns dependencies between orders, including those
within one team.

- **Ready** requires accepted prerequisites and no observed conflict with
  active work. Waiting orders stay in **Backlog** with the competing WO
  identified for a resource wait. Failed prerequisites block their dependents. Discovery
  can add a prerequisite to an existing card, not drop one. Readiness does
  not mean a worker is free or the files are safe to edit.
- **Accepted** needs a matching successful report, passing evidence for every
  criterion and completion item, and the planned independent checks after
  the latest work. An owner performing `verify`, `review` or `assess` also
  needs a pass verdict. Only the latest applicable verdict per checker
  counts. An ambiguous call or a conflicting overlap cannot earn acceptance.
  An early check does not count. A new attempt on a
  prerequisite invalidates dependent results until they are checked again.
- **Recovered and verified** counts once as accepted. If a read-only handoff
  blocked after a single author delivered, Rafael's marked recovery can reuse
  that work only with the same plan, prerequisites and attachment. All planned
  reviewers must check that file afresh and pass. A new version cannot inherit
  a verdict. Rendering old records cannot supply missing receipts.
- **Reverified unchanged work** retains the original author, not the checks,
  for a prepaid `probe` correction of a contract-proven test error. It needs
  a prior inconclusive verification, the same plan, matching independently
  measured file identities and fresh checks. It cannot clear a product failure.
- **Blocked or failed** includes missing evidence, invalid dependencies and
  unfinished orders at close. Corrections stay on the same card with earlier
  attempts visible; they cannot drop required checks.

Select a plan header (or focus it and press Enter or Space) to fold its lanes.
Live updates preserve your folds and the open card. Folding never changes
totals. Older recordings retain their original model: ATLAS infers a WO from
a lead's specialist plan, with one card per local task. Calls without a plan
could therefore appear under an objective without a numbered WO. Marked
procedural recoveries remain linked to their original plan.

**Objectives** sit above the work orders. A request handled by Rafael is one
objective, titled with the objective of Helena's briefing. Retrieving a report
does not create another objective. Expand **Call history** on a coordinated
plan to see calls in order, such as a lead's work order or a Sócrates
critique round, then **Report to you**. **Now** names the calls still running,
says that Rafael is coordinating when none is, or says the objective is waiting
for you. When Rafael returns, each
call shows the summary he recorded for it in `lead_responses`, and the
objective shows **Reported to you**, **Reported a blocker** with the reason, or
the status he returned, such as **Returned: needs clarification**. A Sócrates
critique is advice, not a plan task: it appears in the objective, never in a
lead's lanes, and does not change the plan-task percentage. The **Team plan
tasks** strip therefore adds how many objectives are still in progress, so a
100% plan with a critique still running does not look finished. **Acceptance
criteria** opens the criteria from the briefing; the board does not check them.
The Markdown board lists the same objectives under **Objectives**. Lead calls
made without Rafael, for example straight from the main agent, keep only their
work orders.

**Live updates.** Keep `board.html` open. It checks the small local
`board.version.html` file about once a second (450 ms for ten seconds
after an update) and reads `board.snapshot.html`
only when the revision changes. Changed sections update in place, without
reloading the page or interrupting a click. Your tab, filters, theme and
selected details stay in place. **Pause updates** pauses the browser, not the
agents or the hook. **Resume updates** catches up to the latest activity.

Keep the three HTML files together for live updates. They need JavaScript,
not a server or internet access. If an update cannot be read, the board
keeps the last view, shows a notice and retries. For a **single-file copy**,
open or copy `board.snapshot.html` instead. It includes the activity and
interactive controls as of the last render, without live updates.

Before execution, Helena offers a link once per conversation if the board
hook supplied a local URL. There is no guessed link when ATLAS is disabled.
Dispatch does not wait for a browser. To see the rendered board, ask Helena
to open ATLAS in VS Code, or select **Open in Integrated Browser** in the
editor toolbar. An unavailable browser or declined preview does not stop work.

It is driven by plugin hooks, not by the agents.
[hooks.json](../com.github.copilot/hooks/hooks.json) runs
[board.cjs](../scripts/board.cjs) on session, prompt,
delegation (`task`, `agent`, `runSubagent`), collection (`read_agent`),
question, subagent, selected verification results, stop and error events.
The script records only sessions that start with or delegate to an
AgentsTeam agent. It appends one record per event to
`.agentsteam/board/sessions/<session>.jsonl` in the project (the nearest folder
above the session's directory that has `.git`). It updates the Markdown view,
publishes the snapshot, then signals the new revision. It only writes the
live page when missing or when the [layout](../scripts/board.template.html) changes.
After rendering, the session and prompt hooks can return the board's local file
URL as additional context for Helena. Board observation does not block work.
Separately, `preToolUse` sees the original delegation before the client
adds startup context. It rejects an AgentsTeam call that already starts with
a contract block, even after a timestamp. Quoted examples inside the task
remain data. The structured assignment check can also refuse incomplete JSON,
the wrong recipient or version, invalid numbered selection, plan limits or
incomplete closing-record metadata. It leaves consultations, Clara's prose
format and unrelated agents alone. These are format checks, not authentication
or authorization. A failed file
handoff returns an explicit blocker instead of a successful report. From the project folder,
`node <plugin folder>/scripts/board.cjs render` rebuilds the files from the
stored records; first [identify the installed copy](installation.md#check-the-effective-installation).
After upgrading, the next recorded event or manual render upgrades an older
board. Reopen it once if the previous page was still open.

- **Requirements:** Node.js on `PATH`. Without Node.js the board is not updated.
- **Clients:** the hooks run for an installed plugin in Copilot CLI and in
  VS Code with the Copilot harness, where hooks must not be disabled with
  `chat.useHooks`. Copilot CLI does not run the hooks of a plugin loaded with
  `--plugin-dir`. Clients that do not run plugin hooks never update the board.
- **Agent names:** the board shows `agentsteam:rafael` as `rafael`. VS Code
  names subagents the same way, but reports the session's agent as
  `vscode-agent-<hash>`, derived from the profile's path in the registered
  source folder. The hooks run from VS Code's copy, so the board and the
  contract hook recover that folder from the copy's folder name, an
  undocumented VS Code detail. They map the plugin's profiles back to their IDs
  and show other agents as `custom agent <8 hex>`.
- **Avatars:** the HTML board embeds each participant's portrait from
  [avatars](../avatars) (`<agent-id>.png`) once, without network requests or a
  dependency on the plugin folder when viewing the board. Cards, task details,
  the delegation chain and questions show the agent's initial if no portrait is available.
- **Brand:** the board uses the AgentsTeam palette in both themes. The HTML
  embeds the [logo and browser icon](../brand) and the [Latin webfonts](../brand/fonts):
  Montserrat Bold for headings and Inter Regular and Bold for the interface.
  No internet connection or font installation is needed.
- **Location and disabling:** set `AGENTSTEAM_BOARD_DIR` to write the board
  elsewhere. Use a separate directory per project: conversations in the same
  directory share a board. Set `AGENTSTEAM_BOARD=off` to disable it. Contract
  loading, assignment preflight and primary file and report delivery still
  run. With the board enabled, if a
  client still returns a large-output preview, `postToolUse` can reissue the
  verified reference for the same call as additional context. It never opens
  the temporary path printed in the preview.
- **Privacy:** records keep clipped user prompts, task descriptions and blocker
  text locally, including questions and relevant failure summaries or findings.
  Published WO definitions and reported evidence are visible. Keep them safe
  to share with the project. The board retains up to 40 plan entries per call,
  16 items per ordinary detail list and 1,000 characters per detail field, not
  full delegation prompts, private `inputs` or transcripts. Attachment records
  contain metadata and opaque path IDs, not the document or its location.
  For `powershell` and `bash`, the observer ignores untagged calls. Tagged
  verification records keep only the WO, stage, exit status, counts or
  aggregate identity, not the command, raw output or file contents.
  Filtered events enter a local `pending` queue before publication. A busy
  writer leaves work for the next event or `node scripts/board.cjs render`.
  Recovery checks event IDs against the session log before acknowledging.
  Timestamps order the observations; ties use capture order, not an inferred
  order of client actions. A new delivery from the client is a new observation.
  If capture fails, look for `capture-error.json` (time and error code only)
  when the board directory is writable. This does not guarantee delivery on
  disk failure or if the client never called a hook.
  The hook masks generated attachment paths in excerpts, not arbitrary
  sensitive text.
  The board hook creates a `.gitignore` inside the board directory only. When
  agents create or update a project's `.gitignore` as part of authorized work,
  they ignore only `.agentsteam/board/`, not the entire `.agentsteam/` directory.
  Project and activity memory can travel with the project when committed.
  Ignore rules do not affect files Git already tracks. Do not share board records
  containing sensitive data.

The board is a view of hook events, not project memory, verification evidence,
or an access control. On the Kanban, "Done" means the agent returned, not that
its result was accepted. "Accepted" on the Tasks view means the recorded calls
match the plan's rule; it does not prove the plan was followed, the checks were
adequate or the product passed. It shows delegations, questions and selected
verification results, not individual edits or commands.
If the client stops without a session-end event, for example while a tool
approval is pending or after the window closes, the last state stays on screen;
an abandoned conversation keeps showing **Working**. Only the most recently
active conversation can show **Your turn**; an older idle one shows
**Replied**. The header totals and the **Tasks** tab badge cover all
conversations, not the selected one. In
Copilot CLI, the built-in `general-purpose` agent appears from its `task` call
only, without separate start and stop events. See
[the board validation](validation.md#live-activity-board-hooks).

The [roadmap](../ROADMAP.md) covers project preparation and requirement
traceability. The [coordinated WO checks](validation.md#coordinated-work-orders-and-decision-history)
use synthetic events. They do not certify native parallel execution in a
particular client.
