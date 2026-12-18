# Method and memory

[AgentsTeam](../README.md) / [Validation](validation.md)

[Work orders](#one-work-order-per-outcome) · [Evidence](#requirement-evidence) ·
[Handoffs](#file-handoffs) · [Critique](#independent-critique) ·
[Memory](#3-memory-and-documentation) · [Four-minute CRM demo](demo.md)

## 2. From an idea to a deliverable

The team follows the **RPI - Research, Plan, Implement** cycle. The depth of each stage depends on the uncertainty, impact, and effort of the change.

| Stage | How the team works | Expected outcome |
|---|---|---|
| **Research** | Helena talks to the user; Rafael may ask Olívia for discovery or Alexandre for an existing-project map. Leads investigate through their specialists. | Evidence, hypotheses, and questions that could change the decision. |
| **Plan** | Rafael organizes owners, dependencies, risks, criteria, and domain-appropriate checks. Leads select specialists. Helena obtains direction-changing user decisions. | A proportional approved scope and definition of done. |
| **Implement and verify** | Specialists deliver; separate qualified agents verify when required. Leads report evidence and limitations. Rafael integrates results and closes the handoff with one Tomás record. | Deliverables, domain verdicts, evidence, and explicit pending work; persistence reported separately. |

Research may span several conversations. If evidence contradicts a hypothesis, the team returns to investigation within its correction limits. Project and activity checkpoints support a new conversation, but must be reconciled with current artifacts before execution resumes.

**Ready to start** does not mean more paperwork. For a label fix, name the
one permitted change and a check in its work order. For a feature, reuse the
project's specifications, standards and tests. Identify users, decisions,
sources, assumptions, scope and exclusions, including quality constraints
such as keyboard access. Resolve material uncertainty and assign observable
checks before starting the affected work. See the [readiness rule](../AGENTS.md#one-work-order-per-outcome).

### Who participates in each request?

| Mode | Example | Participants |
|---|---|---|
| One team | Fix an agent instruction | Rafael sends the objective to the AI/data lead. Sofia selects the specialty, delegates implementation, and arranges independent validation before reporting. |
| Multiple teams | Add enterprise login to an application | Rafael divides work between Bruno (application integration), Victor (identity and security), and Marina (infrastructure, if needed); coordinates dependencies; and integrates results. |
| Full project | Create a CRM or modernize a legacy system | Rafael organizes incremental deliverables and communicates with the relevant leads, not every specialist. |

**Rafael delegates to leads; leads delegate to specialist agents.** Support-only work may end at Olívia, Alexandre, or Tomás; not every request involves a technical team. Tomás records each handoff once when it closes, not every message between agents.

### One work order per outcome

Rafael creates one **work order (WO)** for each small result that can be
demonstrated, accepted or blocked independently. Each gets a project number,
one responsible contact, a deliverable, acceptance criteria, a definition of
done, required evidence, shared reads, exclusive resources and prerequisite
WO numbers. A lead who receives several separable outcomes returns a proposed
split before making changes. A fix, a review or a rerun of a check stays on
the original card, not a new unit of progress.

For example, given an agreed monthly report format and synthetic data:

| WO | Responsible | Result | Requires |
|---|---|---|---|
| WO-1 | Bruno | Shared report fields, requests and errors | Nothing |
| WO-2 | Sofia | Independently checked reference totals | Nothing |
| WO-3 | Victor | Review of the supplied visibility rules | Nothing |
| WO-4 | Bruno | Select rows for the requested month | WO-1 |
| WO-5 | Bruno | Format supplied report rows as CSV | WO-1 |
| WO-6 | Bruno | Month selector and export action against a fixture | WO-1 |
| WO-7 | Bruno | Connect the components and verify real exports, totals and visibility | WO-2, WO-3, WO-4, WO-5, WO-6 |

Once WO-1 passes, **WO-4, WO-5 and WO-6 can all start together**, even if
WO-2 and WO-3 are still running. For WO-6, **acceptance** means changing
the month changes the outgoing request. **Done** also requires an independent
browser check on the current screen with the observed values for both months.
That check does not prove the integrated export works. If WO-5 fails, WO-7
waits; WO-4 and WO-6 can still finish.

- `depends_on` names results the WO consumes. `reads` and `writes` cover
  both implementation and checks. Sharing a read-only contract is fine;
  writing a file or directory while another WO reads or writes it is not.
  Give tests separate fixtures, output directories and ports. If isolation
  is uncertain, wait for the conflicting resource and recheck the inputs.
  A temporary wait is not a permanent dependency.
- Rafael launches all compatible work as separate native background calls,
  **including calls to the same lead**. He matches results by handle, WO and
  attempt, then rechecks readiness after each return, not after a whole
  batch. When capacity is limited he prioritizes work that unblocks the
  most orders. Without background collection he groups independent
  synchronous calls where supported and records limitations in `dispatch_note`.
  Independent read-only checks can run together, but a review that needs
  the verifier's diff must wait for it.

ATLAS displays the plan and observed calls; it does not schedule them. See the
[contract](../AGENTS.md#4-work-orders-and-lead-tasks) and
[validation and limits](validation.md#parallel-work-orders-and-report-delivery).

### Requirement evidence

Keep a small fix on its existing WO. For a feature spanning revisions,
identify each criterion (for example `REQ-01/AC-01@1 Exclude today`), keep
the source, attempt, artifact identity, test ID and verdict together and
recheck dependents after a change. `REQ-01/AC-01@2 Include today` gets a
**new** WO; the original WO remains historical. See the [optional evidence
index and replay](validation.md#requirement-evidence-d02). A recorded
completion, observed command and current acceptance answer different questions.

### File handoffs

An existing project file travels by authorized path and revision, with its byte
count and SHA-256 when available. A long document produced by a read-only
specialist can instead travel as a **session attachment**. For example, André
can start a design with `## WO-2/v1 Network design`, then supply the document
and end with the compact, fenced JSON report. Marina can forward the original
to Vanessa without opening it herself or asking André to repeat the work.

For marked `analyze`, `design` and `propose` replies using the generic report,
the [stop hook](https://docs.github.com/en/copilot/reference/hooks-reference)
sees the complete response before the client may shorten it. It saves the
exact UTF-8 bytes, including the report and line endings, and returns a
`modifiedResponse` with the WO, revision, author, size, SHA-256 and absolute
path. If the compact JSON exceeds 12 KiB, it stays in the file rather than
being cut off. That budget is a plugin choice, not a client limit.

The reviewer receives the path in `target_files`, reads through the end and
lists it in `files_read`. Isabela uses `evidence_files` and `evidence` instead.
The hook rechecks the file on the reviewer's return. A matching digest confirms
the bytes **at that time**, not that the reviewer read every line or approved
the content. A preview, a missing confirmation or a failed integrity check
cannot substitute for the original and a required review. See the
[handoff rules](../AGENTS.md#2-dispatch-evidence-and-bounded-recovery) and
[validation limits](validation.md#verified-file-handoffs).

Attachments live under `<COPILOT_HOME>/session-state/<root session>/files/agentsteam/<working-directory hash>/`
(`COPILOT_HOME` defaults to `~/.copilot`). The client must run the hooks,
provide that session layout and permit the relevant file access. Sharing a
reference grants no permissions. These files follow the session's lifetime,
not project memory. Only send material safe to store there. Use a separately
authorized project file for a lasting deliverable.

**Reports are not product attachments.** For replies over 12 KiB from
Rafael, numbered team leads, Tomás (`journal` or `record`) and specialists
reporting `verify`, `review` or `assess`, the hook can return a compact
`agentsteam.report-ref.v1` receipt. It identifies the complete session file
by author, size and SHA-256, preserves the reported outcome and flags omitted
fields. A reader who needs the diff, exact approval text or other evidence
must use the original. A required report attachment also needs an integrity
confirmation. Neither its receipt nor a preview proves authorship of the
product or replaces a verdict. If Helena needs missing details, she requests
a read-only `Report recovery.` consultation, not a replay of the work.

### Independent critique

After a handoff produces or changes a deliverable, Rafael can ask **Sócrates** to challenge it before the result goes back to the user. Sócrates is an independent contact of Rafael, like Olívia and Alexandre, and is meant to run on a **different model** from the working agents. His profile ([socrates.agent.md](../com.github.copilot/agents/socrates.agent.md)) sets `model: ["gemini-4-neon", "gemini-4-hydrogen"]` with `model-policy: required`; to use another model family, change `model:` there to an ID your client accepts.

- **Loop.** One round is one call. Sócrates reads the delivered artifacts and returns findings (`blocker`, `major`, `minor`, `suggestion`), each with evidence and a suggested change. Rafael decides every finding: he applies accepted ones through the responsible lead, who re-verifies, and he states why he declined the others. The next round lists how each earlier finding was handled. **At most three rounds** run per handoff, and corrections happen only between rounds, so the last critique covers the final artifact. Stop early when there are no blocking findings and no subsequent changes.
- **Advice, not verification.** Sócrates is read-only and never edits. His review does not replace Pedro, Eduardo, Isabela, or any verifier the plan requires. Rafael resolves findings within the approved boundaries or reports them as outstanding; Helena involves the user only when resolution requires new scope or a reserved human decision. An unresolved `blocker` is never reported as accepted.
- **When.** On by default for approved handoffs that produced or changed a deliverable; skipped for consultations, blocked work, memory-only handoffs, and when the briefing asks for no critique. If Sócrates is unavailable or his model cannot be used, Rafael reports the critique as not performed. He never substitutes the built-in `rubber-duck` agent, a lead, or his own review.
- **Limits.** In single runs on a test VM, the pin held in Copilot CLI 1.0.127 and VS Code 1.150.0: the session events show Sócrates starting on `gemini-4-neon` (`taskModelSource=custom_agent_definition`, `modelSelectionSource=configured_required`) while the working agents inherited the session model. When the pinned model was unavailable, the call failed with an error listing the available models and nothing replaced it. Agents cannot reliably name their own model, so independence is judged from the `subagent.started` events in the session log, not by asking him; in every run Rafael and Helena still reported different-model execution as "not confirmed", even though the events showed it. Check the events in your own client, and make sure your account offers the pinned model, before relying on it. See [the critic validation](validation.md#independent-critic-validation-socrates).

### Example A · Create a CRM from scratch

1. **Research.** Helena asks, "How do you notice that a customer has not received a follow-up?" The user explains that each salesperson maintains a spreadsheet. Rafael can obtain first-deliverable alternatives from Olívia; Helena confirms the priority with the user.
2. **Plan.** Rafael sends the first deliverable to Bruno: record the customer, owner, and next contact date. Bruno selects backend and frontend capabilities and assigns tests to Pedro, who will not implement the change. The acceptance criterion is that an overdue follow-up appears on the responsible salesperson's list and disappears when completed.
3. **Implement.** Bruno delegates implementation to Gabriel or another qualified specialist. Pedro checks the criteria and runs tests independently; Eduardo reviews when required. Bruno returns evidence to Rafael, who integrates the deliverable. Helena presents the verified scenarios and limitations to the user.

### Example B · Fix an agent in an existing project

> "My support agent guesses an order status when it cannot get a lookup result. Show me a proposed instruction change, but do not edit the file yet."

Scenarios 7 and 8 of the [validation record](validation.md#7-propose-an-order-support-instruction-change-without-editing) reproduce this example with a synthetic order-support profile created in a test copy. It intentionally contains that defect and has no real order-system tool.

1. **Propose.** Helena obtains approval for a read-only proposal, then routes it through Rafael to Sofia. Sofia assigns Clara to read only the named profile and return the exact original and proposed text. The profile remains unchanged.
2. **Approve.** Helena says the AI team needs approval, shows the target and exact proposed change, and asks one focused question without narrating the delegation route. If the user approves it, Helena creates a new internal briefing containing the target file, original text, proposed replacement, and that approval. Approval to prepare a proposal is not approval to edit.
3. **Apply.** Rafael dispatches the newly approved change to Sofia, who passes the exact proposal to Clara. Clara rereads the file, applies only the approved replacement if the original still matches, then rereads it and returns the result. A changed or mismatched target blocks the edit.
4. **Verify.** Sofia assigns Isabela to read the baseline and resulting artifact in a separate task, compare the exact approved replacement, and check that out-of-scope content is unchanged. Isabela returns a separate verdict for each candidate; she does not edit or claim runtime tests.
5. **Report.** Sofia and Rafael return both the application result and Isabela's independent evidence through Helena. Clara's post-edit readback is not a substitute for Isabela's review. The user can inspect the resulting diff.

For an existing project, Rafael may ask Alexandre for an initial map, then send the workstream to the relevant team lead. The lead selects who traces the code path and returns conclusions with evidence files and questions still requiring confirmation.

### Communication flow · One example, not a full-team call

This flow shows the two approvals and separate verification in Example B. The first handoff authorizes a read-only proposal; a second handoff carries the user's approval of the exact change. Only Sofia's team participates. It demonstrates routing and instruction-following, not an enforced security boundary. Rafael's independent-critique stage, which runs after step 16 by default (see above), is omitted from the diagram.

<!-- mermaid-checked: quoted labels, closed subgraph, unique node IDs -->
```mermaid
flowchart TD
    wfUser["User"]
    wfHelena["Helena - interface"]
    wfRafael["Rafael - Engineering loop"]
    subgraph wfAITeam["AI and data team"]
        wfSofia["Sofia - Team lead"]
        wfClara["Clara - Specialist"]
        wfIsabela["Isabela - Independent evaluator"]
    end

    wfUser -->|"1. Request proposal only"| wfHelena
    wfHelena -->|"2. Approved read-only briefing"| wfRafael
    wfRafael -->|"3. Proposal work order"| wfSofia
    wfSofia -->|"4. Read-only proposal task"| wfClara
    wfClara -->|"5. Exact proposed change"| wfSofia
    wfSofia -->|"6. Proposal report"| wfRafael
    wfRafael -->|"7. Proposal for user review"| wfHelena
    wfHelena -->|"8. Show exact proposal"| wfUser
    wfUser -->|"9. Approve exact proposal"| wfHelena
    wfHelena -->|"10. New approved briefing"| wfRafael
    wfRafael -->|"11. Apply work order and exact text"| wfSofia
    wfSofia -->|"12. Approved replacement task"| wfClara
    wfClara -->|"13. Applied change and readback"| wfSofia
    wfSofia -->|"14. Independent verification task"| wfIsabela
    wfIsabela -->|"15. Candidate verdicts and evidence"| wfSofia
    wfSofia -->|"16. Integrated report"| wfRafael
    wfRafael -->|"17. Integrated outcome"| wfHelena
    wfHelena -->|"18. Result and diff"| wfUser
```

- **If another team becomes a dependency:** Sofia returns the blocker to Rafael; he contacts the corresponding lead rather than Sofia calling that team's specialists.
- **If a user decision is needed:** the request travels through Sofia → Rafael → Helena, and the decision returns along the same route.
- **Absent participants are not mandatory:** Olívia, Alexandre, Tomás, and other teams join only when the request requires them. Tomás records the handoff once when it closes, not every transition.

## 3. Memory and documentation

The four scopes are **individual agent, team, project, and activity**. The
authoritative policy is [shared contract section 6](../AGENTS.md#6-four-memory-scopes).
Recording is the default. A new conversation gets the saved project summary
when the hook runs; it does not need the previous conversation's transcript.

| Scope | File | Contents |
|---|---|---|
| Project | `.agentsteam/memory/project.md` | Current view, about 8 KB: summary, stack, how to run and test, done/verified/pending work, highest issued WO number, active decisions, next action and activity index. Rewritten at close. |
| Project (decisions) | `.agentsteam/memory/decisions.md` | Append-only choices, rationale, affected behavior, sources and links to WOs and superseded decisions. |
| Activity | `.agentsteam/memory/activities/<activity-id>.md` | Interim journals and closing checkpoints: WO definitions and dependencies, specialist plans, artifacts, checks and verifiers, decision IDs, blockers and next action. |
| Team, in this project | `.agentsteam/memory/teams/<team>.md` | Short notes for one team, each with its source. |
| Agent, in this project | `.agentsteam/memory/agents/<agent-id>.md` | Short notes for one agent, each with its source. |
| Team and agent, across projects | `~/.agentsteam/memory/teams/<team>.md`, `~/.agentsteam/memory/agents/<agent-id>.md` | Generic lessons the user approved, shared by every project. |

Cross-project proposals wait in `.agentsteam/memory/proposals.md`. Activity IDs
are `YYYYMMDD-<slug>`, and checkpoint IDs are `<activity-id>.<n>`. No actual
memories are shipped in this distribution.

**When memory is written.** Rafael sends Tomás the plan before starting a
multi-WO handoff. A `journal` preserves that plan, then progress and confirmed
decisions at handoffs, before dependent changes. It is not a pass or a closing
checkpoint. After all work returns, one final `record` closes the handoff,
including read-only, blocked and failed work. A confirmed decision alone can
be recorded without authorizing an edit. A consultation or an unconfirmed
suggestion is not a decision. The user can opt out for one request; Helena
sets `"memory": "skip"` for both interim and closing writes.

To keep the closing request small, Rafael can cite confirmed journal sections
and decision IDs and send only what changed. Tomás resolves those references,
writes the full checkpoint and reads it back. His `journal` and `record`
replies identify the saved section, decisions, applicable summary marker and
any gaps, rather than repeating the entire text. Exact-text requirements for
approved edits and cross-project promotion are unchanged.

**Why a choice was made.** Even a small UI decision gets an ID such as
`DEC-20261217-report-1`. For example, *place Export beside Month so people can
see which period they are exporting*. Tomás records the date, deciding role
or human, source, screen or file, WO, rationale and known trade-offs. If the
reason was not recorded, he says so. Moving the button later adds an entry
that supersedes the earlier ID without erasing the original reason.

**Who writes.** Tomás is the sole writer. Every other role returns
`memory_proposals` in its report: items with a scope (`project`, `team`,
`agent` or `global`), content and evidence. Leads relay their specialists'
items, and Rafael passes them with the results to Tomás. At close, Tomás appends
remaining decisions and the checkpoint, rewrites `project.md`, updates the team and agent notes,
and adds `global` items to `proposals.md`. He reads back each file and stops
at the first failure without retrying. If he refuses a malformed record before
writing anything, Rafael may send one corrected record. A recording failure is
reported separately from engineering work already completed; it never justifies
repeating that work.

**Cross-project lessons.** A `global` proposal stays pending until the user
approves the exact line, destination and validity. Helena mentions pending
proposals at most once per conversation. Only Tomás's `promote` appends an
approved revision or revocation to the memory home. The [line format](../com.github.copilot/agents/tomas.agent.md#how-to-promote-lessons)
uses opaque source, evidence and approval IDs; keep their mapping local.
Never transfer project names, paths, customer data or secrets.

The hook validates each entire history (regular UTF-8 file, at most 64 KiB)
before selecting the latest revision per lesson. Only approved, in-date
entries reach that team or agent, newest first within 8 KiB. Expiry is
exclusive at UTC midnight. Revocation removes a lesson from **future** reads,
not existing chats. A malformed, oversized or legacy file yields a notice
instead of partial lessons. Preserve legacy notes privately; have the
maintainer archive the old file and submit sanitized lessons for fresh
review rather than treating old prose as approved. Format checks cannot
authenticate human consent or detect every sensitive detail.

### How memory is read

The [memory.cjs](../scripts/memory.cjs) hook adds memory as data at the start of
every AgentsTeam agent's task: `project.md` for every agent, plus its team's
and its own notes, from the project and from the memory home. Helena and
Rafael also receive the ten most recent activity filenames, recent decisions,
the number of pending proposals and the memory home's path. The hook reads up
to 16 KiB of the summary, 8 KiB of each note and 4 KiB from the end of the
decision history. It flags truncation and skips a partial leading decision.
The files retain the full history.

### A new conversation

Helena answers from the saved summary. If an activity is newer, the hook
flags the possible gap and she consults Rafael about the latest journal and
checkpoint. For a question such as *Why is Export here?*, Rafael searches the
whole decision history by label, screen, file or WO, follows supersession links
and checks the cited activity. A lookup does not authorize changes. Rafael
reconciles the records with current artifacts: a checkpoint saying a test passed
does not prove it passes on changed code. Historical approval is not new
authorization. Missing or conflicting records are explicit gaps, not permission
to invent state or restart an uncertain action.

Every role has an explicit **Memory responsibilities** section. Clara's
single-target scope remains unchanged: she uses supplied and injected memory
without opening extra files.

### Enforcement and limits

The memory hook can stop Rafael once if the closing record is missing or
incomplete. For numbered work it checks for a recent write to the named activity
and summary, the expected last checkpoint and matching summary marker, and
`Decision`, `Why` and `Source` entries for each declared decision ID. An
interim journal or unrelated file change is not enough. Legacy calls without
record metadata use activity modification time. A yield while a background
call is running does not spend the reminder.

This is a reminder, not proof of persistence or of the completeness of a
decision list. The guard normally reads [ATLAS](atlas.md).
Unlike 0.24.0, with `AGENTSTEAM_BOARD=off` it uses only local session state:
opaque IDs, roles, order, time, status and expected closing markers in the
session's project-specific `files/agentsteam` directory. No prompt, response,
document or HTML is stored for this reminder. A normal session end removes
these files; if interrupted, entries expire after 24 hours and are pruned on
the next use of that session. Without suitable session storage Rafael receives
an availability warning. Errors allow the stop. `AGENTSTEAM_MEMORY=off` disables injection
and the guard; `AGENTSTEAM_MEMORY_DIR` and `AGENTSTEAM_MEMORY_HOME` move the
project memory and the memory home. Writing to the memory home may need the
user's permission, because it is outside the project.

Memory is Markdown kept by a single writer, not a transactional store. There is
no lock, lease, exactly-once execution, access control or cross-project
isolation, and two conversations recording in the same project at the same time
can conflict. Memory travels with the project when `.agentsteam/memory/` is
committed; only `.agentsteam/board/` is ignored. See
[the original memory validation](validation.md#guaranteed-project-memory)
and [decision history checks](validation.md#coordinated-work-orders-and-decision-history).
