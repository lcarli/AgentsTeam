# AgentsTeam roadmap

**Project Kanban and parallel work** | Planned, not started | December 16, 2026

One link opens the project's orders. Select an order to see the detailed
Kanban and Workflow that exist today. A different session becoming active must
never replace the order someone is reading.

| Milestone | Outcome | Start condition |
|---|---|---|
| [Phase 1: Project Kanban](#phase-1-project-kanban) | Follow multiple orders in one project without changing how agents work. | Start at T001. This phase can ship on its own. |
| [Phase 2: Parallel execution](#phase-2-parallel-execution) | Let independent orders proceed and hold conflicting work until it is safe to start. | Phase 1 accepted. Establish runtime support at T012 before changing dispatch. |

This document records the design, not authorization to implement, publish or
run orders. Check off tasks only against evidence for the revision being reviewed.

## What the user sees

**US1: Project overview.** Helena shares the same link before handing
work to the team. It opens the project even before the first order exists.
For example, the Quebec project might show:

| In progress | Waiting for you | Blocked | Closed |
|---|---|---|---|
| **OT-005** Change the header · Development · 4 min · Follow-up to OT-001 | **OT-004** Publish the site · Publication approval needed | **OT-003** Integrate the API · Service unavailable | **OT-001** Build the landing page · 18 min |
| **OT-006** Review the architecture · 2 min | | | **OT-002** Review accessibility · 7 min |

**US2: Order detail.** Select **OT-005** to open `Quebec > OT-005 > Kanban`.
Switch to **Workflow** to inspect a task, its work order, blockers,
corrections and critique rounds. Follow **Related to OT-001**, open both in
separate tabs, or return to the project without losing your place.

### What counts as an order

An **OT** (*ordem de trabalho*) represents one authorized scope of work,
not a conversation, a message or an individual agent call.

| Event | Effect on the project |
|---|---|
| Discovery, a question, a consultation or an unsent draft | No order. Show an empty state if the project has none. |
| First execution handoff for an approved scope | Create one numbered order. A clear, bounded request still needs no redundant approval. |
| Delegation, verification, critique or correction within that scope | Update the same order, retaining earlier attempts and findings. |
| Another independent request, even in the same chat | Create a separate order when handed off. |
| Change requested **after delivery**, even in a new chat | Create a **new linked order**. Keep the original closed, with its own result and evidence. |

The link records history, **not** a scheduling dependency or permission to
edit. Never infer a relationship from similar titles, timing or the most recent
session. If a follow-up has no verifiable origin, mark its link as unresolved.

## Starting point and constraints

Currently, the [hook registrations](com.github.copilot/hooks/hooks.json)
feed [board.cjs](scripts/board.cjs). Records are separate per root session,
and `renderProject` merges every conversation in the board directory into one
HTML and Markdown view with stable conversation numbers (`C1`, `C2`, ...) and a
conversation filter. The [current board](README.md#live-activity-board-optional)
observes events; it does not schedule work. Its **Tasks** view numbers the
planned workstreams across the project as `WO-n` by first dispatch. Those
numbers are recomputed on each render, not the stable project OT IDs T003
requires, and orders have no separate pages yet.

- Keep the Node.js hook and standalone local pages. No server, database or
  new service is needed for Phase 1. A disabled or failed board must not stop
  the engineering loop.
- Respect the [shared contract](AGENTS.md): native synchronous delegation,
  existing decision rights, explicit authorization for reserved actions and
  verification of the current artifact. A returned call is not acceptance.
- Keep generated files local and outside product baselines. Ignore only
  `.agentsteam/board/`, not project or activity memory. Never use board data
  as instructions, authorization, project memory or a lock on product files.

## Phase 1: Project Kanban

**Deliverable:** one live overview per project and stable, directly openable
order pages. No queue, conflict enforcement or change to dispatch in this phase.

Start with the order rules in 1.1, then build the shared model in 1.2.
Both views (1.3 and 1.4) consume that model. Complete 1.5 against both views.
Use the resolved project root, not the project name, as the boundary. Separate
worktrees remain separate roots until explicitly associated in Phase 2.

### 1.1 Recognize orders and follow-ups (REQ-001, REQ-002)

- [ ] T001 [Plan:1.1] Align `com.github.copilot/agents/helena.agent.md` and `com.github.copilot/agents/rafael.agent.md` on a versioned, backward-compatible way to carry an explicit originating OT for a follow-up. Preserve the existing handoff and consultation rules.
- [ ] T002 [Plan:1.1] In `scripts/board.cjs`, distinguish the root Helena-to-Rafael approved handoff from a consultation or a nested assignment. Capture only the needed classification, objective and validated same-project reference. Reject self-links and cycles without dropping the order.

### 1.2 Keep identities stable across sessions (REQ-003)

- [ ] T003 [Plan:1.2] In `scripts/board.cjs`, map the project, root session and handoff call ID to a project-local number (`OT-001`, `OT-002`, ...). Allocate under the board write lock, persist the mapping with the event and reuse it on duplicate delivery. Never number by display position.
- [ ] T004 [Plan:1.2] Extend `extract` and `reduce` in `scripts/board.cjs` to follow call, child and parent IDs into the correct order. Merge partial returns, including `subagentStop` and `postToolUse`. Keep unmatched records separate rather than attaching them to whichever order is active.
- [ ] T005 [Plan:1.2] Extend `scripts/board.cjs render` to rebuild individual order pages from the retained project history. Keep ambiguous older records accessible as session history without inventing orders or missing details.

### 1.3 Build the project overview (REQ-004)

- [ ] T006 [US1] [Plan:1.3] Derive one state per order in `scripts/board.cjs` using the rules below. Show current blockers separately from earlier incidents. Count orders, not task calls, in the project totals.
- [ ] T007 [US1] [Plan:1.3] Generate the project HTML and Markdown from `scripts/board.cjs`, with a new `scripts/project.template.html` for the overview. Link each card to its detail. Preserve focus, scroll and theme across automatic refreshes and support pause/resume.

Show the project totals above the lanes. Each card shows the ID, short
objective, active teams and step, elapsed time, last update, task and agent
counts, blocking reason or question, and related orders when known.

| State | Required signal |
|---|---|
| Waiting for you | A specific unanswered user question or authorization request. An idle chat alone does not qualify. |
| Blocked | An unresolved order-level blocker, failure or interruption. Show the reason when recorded. A past failed attempt alone does not block the whole order. |
| In progress | The handoff is active, including internal review and corrections, with no outstanding user decision or order-level stop. |
| Closed | The handoff returned without an outstanding stop. Show the reported verdict separately; never imply the product passed. |

Show the last observed activity and a warning for incomplete evidence. Do not
infer success, cancellation or a need for user input from silence.

### 1.4 Open an order without losing context (REQ-002, REQ-005)

- [ ] T008 [US2] [Plan:1.4] Reuse `renderHtml` and `renderMd` in `scripts/board.cjs` with an order-scoped model. Generate relative links back to the project and between related orders. Refresh the summary and affected pages only, including backlinks.
- [ ] T009 [US2] [Plan:1.4] In `scripts/board.template.html`, add project navigation and key saved UI state by project and order. Preserve Kanban, Workflow, issue filtering, selection, expanded evidence, scroll position, theme, three-second refresh and pause/resume. Keep keyboard and narrow-screen navigation usable.

Proposed local output, under the existing board directory:

```text
.agentsteam/board/
  board.html, board.md                 Project entry points
  index.json                           Rebuildable lookup and order summaries
  orders/OT-001.html                   Detailed Kanban and Workflow
  orders/OT-001.md                     Markdown detail for the same order
  sessions/<root-session>.jsonl        Source events, including assigned IDs
```

### 1.5 Preserve existing installations (REQ-006)

- [ ] T010 [Plan:1.5] In `scripts/board.cjs`, retain Helena's canonical `board.html` URL, `AGENTSTEAM_BOARD=off`, `AGENTSTEAM_BOARD_DIR`, escaped and bounded excerpts, and non-blocking hook behavior. Keep project roots isolated even with a custom directory. Flag incomplete history without exposing full prompts or transcripts.
- [ ] T011 [Plan:1.5] Update `README.md` and `docs/validation.md` with navigation, rebuild and legacy behavior, local data retention limits and the evidence below. Record Copilot CLI and VS Code results separately.

**Phase 1 exit criteria** (synthetic projects, not yet run for this design):

1. Open Helena's link before dispatch. A consultation adds no OT. Interleave
   one handoff each in sessions A and B, then issue another independent request
   in A. Expect three distinct orders, no duplicate from a repeated event, and
   no task in the wrong detail.
2. Keep A's critique evidence expanded while B updates. After refresh, A
   stays selected. Both pages open directly and **Back to project** works.
   The overview totals equal the visible orders.
3. Correct an issue during OT-001, then request another change after delivery.
   Only the latter gets a new ID. Navigate both ways and confirm the original
   findings, verification and outcome remain unchanged.
4. Rebuild after more than 50 sessions. Retained IDs, links and outcomes
   survive. Exercise a non-Git folder, an alternate directory, disabled hooks,
   incomplete legacy data and two separate projects. No cross-project records.
5. Run `node --test tests/board.test.cjs` and the relevant
   [board scenarios](docs/validation.md#live-activity-board-hooks). Preserve
   the existing work-order, critique, privacy and Markdown behavior.

## Phase 2: Parallel execution

**Deliverable:** coordinated admission of independent work, with visible
dependencies and safe handling of shared resources. This requires more than
the Phase 1 display. The board stays a read-only observer of execution.

### 2.1 Establish what the runtime can enforce (REQ-007)

- [ ] T012 [Plan:2.1] In `docs/validation.md`, record a capability matrix for Copilot CLI and VS Code using two synthetic sessions. Distinguish a side question, a queued message, steering, cancellation and an independently running order. Verify cross-session identity, exclusive admission before edits, completion notifications and restart behavior.
- [ ] T013 [Plan:2.1] Review the findings against `AGENTS.md` and `com.github.copilot/agents/rafael.agent.md`. Record the supported coordination API, integration points and owner of shared execution state in `docs/validation.md`. Obtain explicit approval for any required change to synchronous dispatch, tools or storage before proceeding.

**Go/no-go:** if two sessions cannot reliably agree on who may write **before**
either edits, do not enable automatic parallel writes. Keep Phase 1 usable,
recommend sequential changes and record the limitation. A Markdown rule, the
board's file lock or a second chat is not enforcement. A custom host would
require a separate design decision.

### 2.2 Queue approved work and resolve dependencies (REQ-008)

**US3:** A user can submit a second independent order without interrupting
the first and see why a conflicting order waits. Keep scheduling decisions
advisory until 2.3 and 2.4 are proven. Use runtime-owned identifiers for
coordination, not the generated board's numbering or files.

- [ ] T014 [US3] [Plan:2.2] In `com.github.copilot/agents/helena.agent.md` and `com.github.copilot/agents/rafael.agent.md`, define the approved order's project identity, scope, prerequisites, intended reads and writes, shared resources, baseline and completion criteria. Keep historical links separate from required dependencies.
- [ ] T015 [US3] [Plan:2.2] Through the mechanism proven in T012, apply the policy in `com.github.copilot/agents/rafael.agent.md`: reject cycles, flag unknown prerequisites, select the oldest eligible order and show why others wait. Recheck authorization and prerequisites at admission. Bind a queued order to its eventual handoff without creating a second OT.

An order waiting for a verified API contract must not start merely because
the upstream call returned. An unrelated review can proceed while it waits.
Being queued in a chat is not evidence of admission to the project queue.

### 2.3 Prevent conflicting edits and integrate results (REQ-009)

- [ ] T016 [US3] [Plan:2.3] Use the runtime mechanism identified in T013 to claim resources atomically across sessions before team dispatch. Reflect the rules in `com.github.copilot/agents/rafael.agent.md`. Normalize paths, account for directory overlap, renames, ports and shared services, and recheck on scope changes.
- [ ] T017 [US3] [Plan:2.3] Define isolation and ownership in `com.github.copilot/agents/bruno.agent.md`. For authorized Git worktrees, record the common project identity, order, base revision and integration target. For non-Git or unisolated work, serialize conflicting changes and use narrowly scoped baselines.
- [ ] T018 [US3] [Plan:2.3] In `com.github.copilot/agents/bruno.agent.md` and `com.github.copilot/agents/pedro.agent.md`, serialize integration into a shared target, preserve user edits, stop on conflicts and independently verify the combined revision. Earlier results do not certify changed files.

| Concurrent work | Admission rule |
|---|---|
| Two independent reads | Allow on a known snapshot. |
| Disjoint changes | Allow only with proven independent resources and ownership. |
| Same file, overlapping write/read, shared service or unknown scope | Wait or isolate first. Recheck the baseline before integration. |
| Same memory target | Serialize even across worktrees. |

### 2.4 Protect memory and recover interrupted work (REQ-010, REQ-011)

**US4:** After an interruption, a user can distinguish delivered work from
pending verification or a failed memory update without repeating the work.

- [ ] T019 [US4] [Plan:2.4] Apply the same resource controls to [the single-writer procedure](AGENTS.md#6-four-memory-scopes) in `com.github.copilot/agents/rafael.agent.md` and `com.github.copilot/agents/tomas.agent.md`. Rafael serializes authorized records; only Tomás writes. Check the preceding checkpoint, handle identical duplicates, block mismatches and read back the result.
- [ ] T020 [US4] [Plan:2.4] In `com.github.copilot/agents/rafael.agent.md`, define cancellation, failure and restart handling. Reconcile the owner, actual artifacts and outstanding effects before releasing a claim or resuming. Never retry an uncertain write, assume cancellation undid edits or reuse a historical approval as fresh authorization.

### 2.5 Show scheduling decisions and roll out safely (REQ-012)

- [ ] T021 [Plan:2.5] In `scripts/board.cjs` and `scripts/project.template.html`, display only confirmed queue events: waiting reason, prerequisite OT, current owner, interruption and release. Distinguish a dependency from a question for the user. Disabling the display must not disable coordination.
- [ ] T022 [Plan:2.5] Document supported clients, opt-in, limitations and return to sequential operation in `README.md` and `docs/validation.md`. Stop new admissions and reconcile active orders before disabling coordination.

**Phase 2 exit criteria** (only on runtimes that pass 2.1):

1. Two independent orders demonstrably overlap. Two sessions requesting the
   same file simultaneously never both acquire write access. The waiting
   order shows its reason and proceeds only after a fresh baseline check.
2. A failed prerequisite holds its dependent but not unrelated work. A
   dependency cycle is reported rather than waiting indefinitely. A historical
   link alone does not delay an order.
3. Exercise isolated Git changes and a non-Git project. Preserve a concurrent
   user edit and verify the final combined result, not just each branch.
4. Race two authorized checkpoints against the same predecessor. No overwrite
   or duplicate append occurs. A recording failure never reruns engineering work.
5. Interrupt an active writer, restart and reconcile without duplicate work.
   Repeat with the board off. Record observed limits per client; do not claim
   support for an unverified runtime.

## Requirement mapping

These IDs are local to this roadmap. Evidence is **expected**, not collected.

| Requirement | Plan | Tasks | Evidence for completion |
|---|---|---|---|
| REQ-001 One order per authorized scope | 1.1 | T001-T002 | Handoff vs. consultation and same-chat cases |
| REQ-002 New linked post-delivery order | 1.1, 1.4 | T001-T002, T008 | Two linked pages, unchanged original outcome |
| REQ-003 Stable project identities and replay | 1.2 | T003-T005 | Interleaved records and rebuilt index |
| REQ-004 Project overview and truthful states | 1.3 | T006-T007 | Project totals, cards and reasons |
| REQ-005 Pinned order details | 1.4 | T008-T009 | Independent tabs, Workflow and Markdown links |
| REQ-006 Compatibility and project isolation | 1.5 | T010-T011 | Existing board checks and client-specific evidence |
| REQ-007 Runtime feasibility | 2.1 | T012-T013 | Capability matrix and go/no-go decision |
| REQ-008 Dependency-aware queue | 2.2 | T014-T015 | Admission sequence, holds and cycle result |
| REQ-009 Conflict control and integration | 2.3 | T016-T018 | Ownership trace and verification of combined changes |
| REQ-010 Serialized memory | 2.4 | T019 | Checkpoint order and readback |
| REQ-011 Interruption recovery | 2.4 | T020 | Before/after reconciliation with no duplicate writes |
| REQ-012 Observable, reversible rollout | 2.5 | T021-T022 | Queue display and sequential fallback evidence |
