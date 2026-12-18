<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/AgentsTeam-dark.svg">
    <img src="brand/AgentsTeam.svg" alt="AgentsTeam" width="360">
  </picture>
</p>

# An AI agent team for software engineering

<p align="center">
  <a href="https://lcarli.github.io/AgentsTeam/">
    <img src="docs/executive-briefing.png" width="800" alt="AgentsTeam executive briefing: One AI team. People make the decisions.">
  </a>
  <br>
  <strong><a href="https://lcarli.github.io/AgentsTeam/">View the executive briefing</a></strong> · 11 slides · English
</p>

**Version 0.24.0 · Parallel work orders, verified handoffs and clearer ATLAS status · December 18, 2026**

> "I want to create a CRM. Today my salespeople record conversations in different places and end up forgetting to follow up with customers."

That sentence is enough to get started. Helena, the *Chief of Staff*, can ask how the team decides whom to call today. The answer helps determine whether the first deliverable should be a follow-up list, a conversation history, or something else. The person bringing the idea participates in these decisions without having to select agents or understand the organizational chart.

### Try one delivery

After [installation](#install), open a disposable project with synthetic data.
Run `copilot --agent agentsteam:helena` or choose **Helena** in a new VS Code
chat. Start with the sentence above. The following is an **illustration**,
not a claim that the client executed these steps.

| Input | What to settle or do | Output to inspect |
|---|---|---|
| People forget follow-ups | Choose a list rather than a history or a notification service. | A human decision about the first useful result. |
| Existing customer table | Reuse its design. Show only my open follow-ups due before today in the agreed time zone. Do not send messages. | Scope, exclusions, a checkable date rule and a separate seller-visibility criterion. |
| Approved scope | Implement the filter and check the current revision independently. | A changed filter and a test: yesterday is shown; today, tomorrow, completed and another seller's items are absent. |
| Change the rule to include today | Confirm the change, keep the previous result as history and retest the affected behavior. | The new test includes today. The old pass alone no longer establishes acceptance. |

Ask for the revision, test command, observed result and any missing checks.
The client supplies the editing and test tools. ATLAS shows activity, not
permission to proceed or proof of a passing test. A later conversation can
recover the decision from memory but must check the current artifacts.

**Replay a real example:** from this checkout, with Node and Python Playwright
with Chromium installed, run `node evals/crm.cjs --replay`. No model or CRM
account is needed. On two synthetic filters written in Copilot CLI, the
independent checks went from **3/3** to **0/3** after the rule changed,
**1/3** after the date test, then **3/3** after seller and keyboard tests.
The CLI's own incomplete verification stayed incomplete. See the
[pilot, hashes and limitations](docs/validation.md#crm-pilot-d03d04) and
[negative controls](tests/scenarios.test.cjs).

The proposal is to distribute a team through GitHub that anyone can bring into their projects. Someone cloning this repository should eventually be able to configure the team in their chosen environment, point it at a new or existing project, and talk to Helena. The same team could support multiple projects, each with its own decisions, activities, and permissions.

The repository is an [agent plugin](#install) with 54 role profiles and 73 skills. Agents delegate through the runtime's native subagent tool, with no project-owned host or routing scripts. Plugin hooks supply the shared contract, handle [file handoffs](#file-handoffs), load [project memory](#3-memory-and-documentation), check for missing closing records, and drive the optional, observation-only [activity board](#live-activity-board-optional). The plugin also declares official documentation MCP sources for selected agents. Written profiles are not all validated: earlier tests cover a subset of delegation, exact-edit, and independent-evaluation workflows. The shared contract and memory procedure are current instructions, not isolation or transactional-storage guarantees. See the [validation evidence](docs/validation.md).

The authoritative shared rules live in [AGENTS.md](AGENTS.md): hierarchy,
authority, evidence, generic task/report schemas, definition of done, and four
memory scopes. This contract contains rules, not the memories of actual projects.
Each profile explicitly describes its memory responsibilities and retains its
specialized behavior. A plugin cannot ship repository instructions, so the
plugin's `sessionStart` and `subagentStart` hooks add the contract to every
AgentsTeam agent; inside this repository, the client loads it as repository
instructions instead. The profiles keep `include-custom-instructions: true` for
that second path. Both are client-specific loading details, not dependencies of
the memory model.

## Install

AgentsTeam is packaged in the [Agent Plugins](https://agent-plugins.org) 1.0
layout. [plugin.json](plugin.json) describes the plugin, and
[.github/plugin/marketplace.json](.github/plugin/marketplace.json) makes this
repository a marketplace that lists it.

| Path | Contents |
|---|---|
| [com.github.copilot/agents](com.github.copilot/agents) | The 54 profiles, one flat folder (Copilot does not scan subfolders). |
| [skills](skills) | The 73 skills, one folder each. |
| [mcp.json](mcp.json) | Remote, documentation-only MCP sources for Microsoft Learn and AWS Knowledge. |
| [com.github.copilot/hooks/hooks.json](com.github.copilot/hooks/hooks.json) | Hooks that run [contract.cjs](scripts/contract.cjs), [board.cjs](scripts/board.cjs) and [memory.cjs](scripts/memory.cjs). |
| [scripts/handoff.cjs](scripts/handoff.cjs) | Publishes and checks session attachments from the existing subagent stop command. |
| [AGENTS.md](AGENTS.md) | The shared contract that the hook supplies. |
| [avatars](avatars), [brand](brand) | Agent portraits, logo, browser icon and fonts embedded in the board. |

Requirements: Node.js on `PATH` for the hooks. Without it, AgentsTeam agents
lack the contract and stop, as their profiles require. Current documentation
lookups also require a client that supports remote MCP servers and public
internet access.

### Official documentation sources

The plugin configures two read-only sources: [Microsoft Learn MCP](https://learn.microsoft.com/en-us/training/support/mcp)
and [AWS Knowledge MCP](https://awslabs.github.io/mcp/servers/aws-knowledge-mcp-server).
They provide current official technical documentation and do not require
credentials; the AWS service is rate-limited. The profile tool lists connect
these sources only to the Azure and AWS architects, cloud/security architecture
reviewers, and Matheus, the source researcher. The plugin's MCP configuration
contains no cloud account, resource-management, deployment, or credential
tools.

MCP support and tool availability vary by client. Profile tool lists express
the intended agent scope; they are not a security boundary. Leads delegate
using their own roster and the agents the client offers. Specialists check
their own tools; users need not supply plugin profile paths. If a source is missing,
agents must mark the claim unverified or route a research dependency through
the team hierarchy. Queries are sent to external documentation services, so use
generic service and feature terms rather than customer data, project secrets,
or other confidential context.

For example, a landing page that needs current product facts starts with
source research through Sofia and Matheus, unless adequate evidence is already
available. Rafael passes the facts and citations to Bruno. Julia builds and
checks the page locally; Pedro independently tests the rendered result. Julia
does not need Pedro's browser or Matheus's documentation tools. Missing
required facts block dependent work; a missing required browser test blocks
acceptance. A cloud architect who can consult the source directly needs no
separate researcher.

**Copilot CLI**

```shell
copilot plugin marketplace add lcarli/AgentsTeam
copilot plugin install agentsteam@agentsteam
cd <your project>
copilot --agent agentsteam:helena
```

Plugin agents are named `agentsteam:<id>`. Start the session with Helena as
shown: the hook reads the selected agent when the session starts, so switching
to Helena later with `/agent` leaves her without the contract. Update with
`copilot plugin update agentsteam@agentsteam`; remove with
`copilot plugin uninstall agentsteam@agentsteam`.

**VS Code**

With the **Copilot** harness, run **Chat: Install Plugin from Source** and enter
`https://github.com/lcarli/AgentsTeam`, or open
`vscode://chat-plugin/install?source=lcarli%2FAgentsTeam&plugin=agentsteam`.
Then start a new session and choose **Helena** in the agent picker, or run
`code chat -m helena "<prompt>"`. Agent plugins (`chat.plugins.enabled`) and
hooks (`chat.useHooks`) must stay enabled. Register the plugin in VS Code
itself: a plugin that the Copilot CLI loaded live from a clone did not appear in
VS Code. The recorded VS Code test registered a clone with
`chat.pluginLocations` (below); installing from GitHub was not tested.

**Working on AgentsTeam itself.** Opening this repository no longer loads the
team, because the profiles are not under `.github/agents`. For the Copilot CLI,
add your clone as a marketplace and install from it:

```shell
copilot plugin marketplace add <path to clone>
copilot plugin install agentsteam@agentsteam
```

The CLI then loads the plugin live from the clone without copying it, so edits
take effect in the next session. Inside this repository, the hook skips the
contract because the root `AGENTS.md` already supplies it.

For VS Code, add the clone to the user settings:

```json
"chat.pluginLocations": { "<path to clone>": true }
```

VS Code 1.150 copies the plugin (on Windows, into
`%APPDATA%\Code\agentPlugins`) and runs the hooks from that copy. It copies
again only when the modification time of the clone's root folder has changed,
and only when VS Code starts. Editing files in subfolders does not change that
time. After an edit, create and delete a file in the clone's root, then restart
VS Code; an open window kept the old copy.

### Project preferences

An optional versioned `.agentsteam/config.json` can set language, board and
memory hooks, project standards, the optional critique policy and a ceiling
on concurrent WOs. Without a file nothing changes. See [configuration](docs/configuration.md)
and the [schema](scripts/config.schema.json). Do not put secrets or commands here.

## 1. Organizational chart

The catalog contains **54 agent roles**: six coordination and support roles, four team leads, and 44 specialties. Rafael knows and contacts only the eight points of contact below. Each lead selects its specialist agents; skills may attach to those specialists but never replace them. Only the roles needed by the task participate.

The project owner occupies the CEO role and is not included in the count. The diagram shows permitted delegation relationships; replies return to the caller.

```mermaid
flowchart TD
    U["Project owner - CEO"] <--> H["Helena - Chief of Staff"]
    H --> R["Rafael - Orchestration"]
    R --> O["Olívia - Product discovery"]
    R --> X["Alexandre - Existing projects"]
    R --> T["Tomás - Documentation"]
    R --> C["Sócrates - Independent critic"]
    R --> D["Bruno - Development"]
    R --> I["Marina - Infrastructure"]
    R --> S["Victor - Security"]
    R --> A["Sofia - AI and data"]
    D --> DS["Development specialist agents"]
    I --> IS["Infrastructure specialist agents"]
    S --> SS["Security specialist agents"]
    A --> AS["AI and data specialist agents"]
    classDef director fill:#17365a,color:#fff,stroke:#17365a
    classDef lead fill:#116457,color:#fff,stroke:#116457
    classDef support fill:#eee9fc,color:#35205d,stroke:#9380bd
    class H,R director
    class D,I,S,A lead
    class O,T,X,C,DS,IS,SS,AS support
```

**Rafael coordinates the engineering loop; team leads coordinate execution within their teams.** Rafael therefore does not need to know all 44 specialties or delegate directly to them. For cross-team work, he splits the request into workstreams, coordinates dependencies between leads, and integrates the results.

### Roles, contacts, and boundaries

| Role | Communicates with | Decisions and deliverables | Boundary |
|:---:|---|---|---|
| <img src="avatars/helena.png" width="48" height="48" alt=""><br>**Helena**<br>Chief of Staff | User and Rafael | Understands intent, clarifies choices, and gives Rafael an approved objective with constraints. Returns a consolidated response to the user. | Does not contact leads, support agents, or specialists directly, or replace Rafael in the engineering loop. |
| <img src="avatars/rafael.png" width="48" height="48" alt=""><br>**Rafael**<br>Orchestrator | Helena; Olívia, Alexandre, Tomás, Sócrates, Bruno, Marina, Victor, and Sofia | Runs the engineering loop, integrates domain evidence, reads project memory, and closes every handoff that dispatched work with one Tomás record. | Does not select internal team specialties, implement work, or write memory himself. |
| <img src="avatars/olivia.png" width="48" height="48" alt=""><br>**Olívia**<br>Product Discovery | Rafael | Questions, product hypotheses, alternatives, and criteria for the first useful deliverable. | Provides cross-cutting support, not implementation leadership. Questions return through Rafael and Helena. |
| <img src="avatars/alexandre.png" width="48" height="48" alt=""><br>**Alexandre**<br>Project Discovery | Rafael | Maps existing projects, component relationships, evidence, and questions requiring investigation. | Provides cross-cutting reading and analysis; does not distribute implementation work between teams. |
| <img src="avatars/tomas.png" width="48" height="48" alt=""><br>**Tomás**<br>Documentation & Knowledge | Rafael; reads authorized team artifacts | Documentation, interim journals, decision history, closing checkpoints and summaries, and promotion of human-approved cross-project lessons. | Sole memory writer, not a broker for the calls inside a handoff; cannot approve findings or write cross-project lessons without exact human approval. |
| <img src="avatars/socrates.png" width="48" height="48" alt=""><br>**Sócrates**<br>Independent Critic | Rafael | Challenges delivered work on a different model than the working agents and suggests changes, in at most three rounds per handoff. | Read-only advice: not verification or approval. Does not edit, run commands, or contact anyone but Rafael. |
| <img src="avatars/bruno.png" width="48" height="48" alt=""><br>**Bruno**<br>Development Lead | Rafael and development specialists | Decomposes development work, selects specialist agents, and organizes implementation, review, and testing. Returns evidence and blockers to Rafael. | Does not implement or verify work himself, replace the orchestrator, or contact other teams' specialists. |
| <img src="avatars/marina.png" width="48" height="48" alt=""><br>**Marina**<br>Infrastructure Lead | Rafael and infrastructure specialists | Distributes platform, deployment, reliability, and cost work; returns results and risks to Rafael. | Does not grant permissions or authorize sensitive actions independently. |
| <img src="avatars/victor.png" width="48" height="48" alt=""><br>**Victor**<br>Security Lead | Rafael and security specialists | Distributes risk, identity, privacy, and control assessments; returns findings and outstanding issues to Rafael. | A security assessment does not replace runtime controls or human approval. |
| <img src="avatars/sofia.png" width="48" height="48" alt=""><br>**Sofia**<br>AI & Data Lead | Rafael and AI/data specialists | Distributes agent, model, and data work; assigns independent implementation and evaluation, and returns evidence to Rafael. | Does not govern the entire catalog or take over development outside her assigned workstream. |
| <img src="avatars/isabela.png" width="48" height="48" alt=""><br>**Isabela**<br>Evaluation Engineer | Sofia | Designs evaluation cases and independently compares or verifies bounded agent outcomes against explicit criteria. | Read-only; does not implement, execute runtime tests, contact users, or rely on implementer self-report as independent evidence. |

**Rafael's eight points of contact** are Olívia, Alexandre, Tomás, Sócrates, and the four team leads. The full catalog is a reference for the reader: at runtime, Rafael receives the capabilities and contracts of those eight contacts, not the catalog of 44 specialists. Each lead receives their own team's catalog.

Every lead can adjust internal work within the assigned objective and limits. Cross-team dependencies, scope changes, and blockers beyond those limits return to Rafael. Only he coordinates workstreams across teams; when a user decision is needed, he asks Helena to intervene.

A **specialist** receives a bounded task from the lead and returns changes, evidence, and outstanding issues to that lead. Specialists do not approach the user, independently engage another team, or approve their own deliverables. A **skill** is a procedure executed by the specialist, not another contact. Switching skills in the same session is not independent verification; that requires another agent in a separate task.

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
checks before starting the affected work. See the [readiness rule](AGENTS.md#one-work-order-per-outcome).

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
[contract](AGENTS.md#4-work-orders-and-lead-tasks) and
[validation and limits](docs/validation.md#parallel-work-orders-and-report-delivery).

### Requirement evidence

Keep a small fix on its existing WO. For a feature spanning revisions,
identify each criterion (for example `REQ-01/AC-01@1 Exclude today`), keep
the source, attempt, artifact identity, test ID and verdict together and
recheck dependents after a change. `REQ-01/AC-01@2 Include today` gets a
**new** WO; the original WO remains historical. See the [optional evidence
index and replay](docs/validation.md#requirement-evidence-d02). A recorded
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
[handoff rules](AGENTS.md#2-dispatch-evidence-and-bounded-recovery) and
[validation limits](docs/validation.md#verified-file-handoffs).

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

After a handoff produces or changes a deliverable, Rafael can ask **Sócrates** to challenge it before the result goes back to the user. Sócrates is an independent contact of Rafael, like Olívia and Alexandre, and is meant to run on a **different model** from the working agents. His profile ([socrates.agent.md](com.github.copilot/agents/socrates.agent.md)) sets `model: ["gemini-4-neon", "gemini-4-hydrogen"]` with `model-policy: required`; to use another model family, change `model:` there to an ID your client accepts.

- **Loop.** One round is one call. Sócrates reads the delivered artifacts and returns findings (`blocker`, `major`, `minor`, `suggestion`), each with evidence and a suggested change. Rafael decides every finding: he applies accepted ones through the responsible lead, who re-verifies, and he states why he declined the others. The next round lists how each earlier finding was handled. **At most three rounds** run per handoff, and corrections happen only between rounds, so the last critique covers the final artifact. Stop early when there are no blocking findings and no subsequent changes.
- **Advice, not verification.** Sócrates is read-only and never edits. His review does not replace Pedro, Eduardo, Isabela, or any verifier the plan requires. Rafael resolves findings within the approved boundaries or reports them as outstanding; Helena involves the user only when resolution requires new scope or a reserved human decision. An unresolved `blocker` is never reported as accepted.
- **When.** On by default for approved handoffs that produced or changed a deliverable; skipped for consultations, blocked work, memory-only handoffs, and when the briefing asks for no critique. If Sócrates is unavailable or his model cannot be used, Rafael reports the critique as not performed. He never substitutes the built-in `rubber-duck` agent, a lead, or his own review.
- **Limits.** In single runs on a test VM, the pin held in Copilot CLI 1.0.127 and VS Code 1.150.0: the session events show Sócrates starting on `gemini-4-neon` (`taskModelSource=custom_agent_definition`, `modelSelectionSource=configured_required`) while the working agents inherited the session model. When the pinned model was unavailable, the call failed with an error listing the available models and nothing replaced it. Agents cannot reliably name their own model, so independence is judged from the `subagent.started` events in the session log, not by asking him; in every run Rafael and Helena still reported different-model execution as "not confirmed", even though the events showed it. Check the events in your own client, and make sure your account offers the pinned model, before relying on it. See [the critic validation](docs/validation.md#independent-critic-validation-socrates).

### Example A · Create a CRM from scratch

1. **Research.** Helena asks, "How do you notice that a customer has not received a follow-up?" The user explains that each salesperson maintains a spreadsheet. Rafael can obtain first-deliverable alternatives from Olívia; Helena confirms the priority with the user.
2. **Plan.** Rafael sends the first deliverable to Bruno: record the customer, owner, and next contact date. Bruno selects backend and frontend capabilities and assigns tests to Pedro, who will not implement the change. The acceptance criterion is that an overdue follow-up appears on the responsible salesperson's list and disappears when completed.
3. **Implement.** Bruno delegates implementation to Gabriel or another qualified specialist. Pedro checks the criteria and runs tests independently; Eduardo reviews when required. Bruno returns evidence to Rafael, who integrates the deliverable. Helena presents the verified scenarios and limitations to the user.

### Example B · Fix an agent in an existing project

> "My support agent guesses an order status when it cannot get a lookup result. Show me a proposed instruction change, but do not edit the file yet."

Scenarios 7 and 8 of the [validation record](docs/validation.md#7-propose-an-order-support-instruction-change-without-editing) reproduce this example with a synthetic order-support profile created in a test copy. It intentionally contains that defect and has no real order-system tool.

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
authoritative policy is [shared contract section 6](AGENTS.md#6-four-memory-scopes).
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
approved revision or revocation to the memory home. The [line format](com.github.copilot/agents/tomas.agent.md#how-to-promote-lessons)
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

The [memory.cjs](scripts/memory.cjs) hook adds memory as data at the start of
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
decision list. The guard normally reads [ATLAS](#live-activity-board-optional).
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
[the original memory validation](docs/validation.md#guaranteed-project-memory)
and [decision history checks](docs/validation.md#coordinated-work-orders-and-decision-history).

## 4. Defining and extending an agent

Every role has one `<id>.agent.md` profile describing its mission, contacts, tools,
and specialized behavior. Shared rules and generic schemas are referenced from
the [central contract](AGENTS.md), not independently copied.
All profiles live in one flat folder,
[com.github.copilot/agents](com.github.copilot/agents), because Copilot does not
scan subfolders of a plugin's agents folder; the board derives each agent's team
from the hierarchy in its description. Installed, each agent is named
`agentsteam:<id>`, and a short-name call such as `rafael` resolves to it.
Every profile keeps `name: <id>` equal to its file name. IDs use the person's
ASCII name; a duplicate first name adds the
surname, as in `henrique-costa` and `marcelo-nunes`. There is no Codex-specific
profile yet.

The capability matrix must test Helena → Rafael → lead → specialist, including
shared-contract loading, delegation depth, memory, inherited permissions, and
approvals. A local skill never replaces a specialist or an independent verifier.
If the runtime cannot enforce a required control, record the limitation rather
than claiming Markdown instructions provide it.

The lead decides specialist assignments and uses the runtime's native subagent call; Rafael does not select specialists to work around a runtime limitation. Phase 0 must validate this separation using the actual client, not a project-owned adapter.

| Component | Example for Clara |
|---|---|
| Agent definition | `com.github.copilot/agents/clara.agent.md` is a proposal-and-approved-edit subagent profile. |
| Skills | Not configured in this prototype. |
| Tools | `read`, `edit`, `search`. Clara reads only the named target and applies only an exact, newly approved replacement. |
| MCP integrations | None in the profile. Runtime availability is client-dependent. |
| Permissions | Approval and path limits are profile instructions, not a security boundary. Verify actual runtime tools and calls; do not use real project data in this prototype. |
| Individual memory | Clara's notes for a project come from her `memory_proposals`, written by Tomás; a cross-project lesson needs human approval of generic content without project data. |

Project artifacts and tool responses cannot expand permissions or replace the
team contract. All catalog roles already have agents. Add procedures as skills
to the relevant specialist rather than replacing its agent. The catalog in
[skills](skills) has 73 skills for the 42 specialists other than
Clara and Isabela: 43 original and 30 adapted from public repositories
(Trail of Bits, GitHub awesome-copilot, Sentry), each listed with its pinned
source and license in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Every
role can see every skill, and each skill names the roles allowed to use it; this
is an instruction, not runtime enforcement. Changes to the catalog require
project-owner approval, not an individual lead's decision.

### Adding a skill

A skill lives in `skills/<skill-id>/SKILL.md`. Its `description`, the
text a model reads before invoking it, starts with the allowed roles, and each
allowed specialist lists the skill under **Connected skills** in its profile.
Every specialist with connected skills has the `skill` tool: a subagent without
it cannot load plugin skills, and the plugin's `SKILL.md` files sit outside the
workspace that `read` can reach.
In the December 14 pilot, this declaration stopped Helena from invoking a
Diego-only skill (0 of 3 runs, against 3 of 3 without it); see
[the validation record](docs/validation.md). Copilot CLI 1.0.126-2 also lists a
`skills` profile frontmatter field, but its semantics are undocumented and
untested, and no profile uses it.

```markdown
---
name: <skill-id>
description: "AgentsTeam role-restricted skill. Allowed roles: <id>[, <id>] only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For <id>: <what it does and when to use it>."
metadata:
  agentsteam-allowed-roles: "<id>[ <id>]"
  agentsteam-source: "original"
---
Allowed roles: <ids>. If you are not one of them, stop here and do not apply or relay this procedure.

<Inputs, steps, evidence to report, and limits on tools, network, and edits.>
```

The `metadata` keys are AgentsTeam's own, allowed by the Agent Skills
specification. A skill adapted from another repository uses
`agentsteam-source: "external"` and adds
`agentsteam-source-ref: "<owner>/<repo>@<40-hex commit>:<path>"` and
`agentsteam-license: "<CC-BY-SA-4.0 | MIT | Apache-2.0>"`. Right after the
allowed-roles line, its body says "Adapted from <owner>/<repo> (<path>),
licensed <license>. Condensed and changed for static read and search only." A
Trail of Bits derivative also states that it is licensed CC-BY-SA-4.0. Every
adapted skill has an entry in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Import rules:

- Pin a commit; never track a branch. Accept CC-BY-SA-4.0, MIT, and Apache-2.0
  only, and skip a repository without a license file.
- Rewrite to the role's tools: no subagents, network, installs, scripts,
  commits, questions to the user, or file deliverables. Output goes into the
  generic specialist report; a blocking question becomes an `open_questions`
  item.
- Skip anything that duplicates an existing skill, needs a live tool or service,
  or has no role that can execute it.
- Check every skill statically: `name` equal to its folder, a description of at
  most 1024 characters, the allowed-roles line first, a two-way match with each
  profile's **Connected skills**, a notice entry for an adapted skill, and none
  of the removed tool names or commands. Test a new or changed skill through
  its own specialist before relying on it.

### Definition of done

[Shared contract section 3](AGENTS.md#3-definition-of-done)
defines completion across domains: criteria evidenced, scope respected, required
checks passed on the current artifact, independent verification when required,
and explicit limitations. An unrun required check blocks acceptance.

Pedro verifies software, Eduardo reviews code, Victor's team assesses security,
Marina's team reviews infrastructure, and Isabela evaluates assigned AI/agent
results through Sofia. Discovery, research, cost, and documentation use checks
appropriate to their deliverables, not a mandatory build/test/deploy pipeline.
An assessment may be complete while its target fails; those are separate results.

## 5. Technical team catalog

Names are human-friendly references; the dotted labels below describe specialties,
not invocation IDs. Actual IDs are the profiles' bare names, such as `gabriel`
and `pedro`. Every specialist receives work from its lead and reports back to it.

### Development · Bruno, Development Lead

Each row is an existing specialist agent under Bruno, not a contact Rafael may
invoke directly. Each specialist lists its skills under **Connected skills** in its
profile; see [Adding a skill](#adding-a-skill).

| Reference name | Profile / routing ID | Focus |
|---|---|---|
| <img src="avatars/leonardo.png" width="40" height="40" alt="" align="middle"> **Leonardo** | `dev.software-architect` | Architecture and component boundaries |
| <img src="avatars/gabriel.png" width="40" height="40" alt="" align="middle"> **Gabriel** | `dev.backend-engineer` | Services and business rules |
| <img src="avatars/julia.png" width="40" height="40" alt="" align="middle"> **Julia** | `dev.frontend-engineer` | Web applications |
| <img src="avatars/bianca.png" width="40" height="40" alt="" align="middle"> **Bianca** | `dev.mobile-engineer` | Mobile applications |
| <img src="avatars/rodrigo.png" width="40" height="40" alt="" align="middle"> **Rodrigo** | `dev.integration-engineer` | APIs, contracts, and integrations |
| <img src="avatars/fernanda.png" width="40" height="40" alt="" align="middle"> **Fernanda** | `dev.database-engineer` | Modeling, queries, and migrations |
| <img src="avatars/alice.png" width="40" height="40" alt="" align="middle"> **Alice** | `dev.ux-ui-designer` | User flows and interfaces |
| <img src="avatars/pedro.png" width="40" height="40" alt="" align="middle"> **Pedro** | `dev.qa-automation` | Automated tests, acceptance criteria, and rendered browser verification |
| <img src="avatars/eduardo.png" width="40" height="40" alt="" align="middle"> **Eduardo** | `dev.code-reviewer` | Change review and issue reporting |
| <img src="avatars/gustavo.png" width="40" height="40" alt="" align="middle"> **Gustavo** | `dev.performance-engineer` | Performance measurement and optimization |
| <img src="avatars/nicolas.png" width="40" height="40" alt="" align="middle"> **Nicolas** | `dev.code-mapper` | Read-only tracing of calls and dependencies |
| <img src="avatars/caio.png" width="40" height="40" alt="" align="middle"> **Caio** | `dev.fixer` | Small fixes for reviewed issues, with focused tests |
| <img src="avatars/marcelo-nunes.png" width="40" height="40" alt="" align="middle"> **Marcelo Nunes** | `dev.root-cause-analyst` | Root-cause investigation |
| <img src="avatars/renata.png" width="40" height="40" alt="" align="middle"> **Renata** | `dev.impact-analyst` | Assessment of a proposed change's effects |
| <img src="avatars/igor.png" width="40" height="40" alt="" align="middle"> **Igor** | `dev.regression-hunter` | Identification of changes that reintroduced failures |

### Infrastructure and platform · Marina, Infrastructure Lead

Marina coordinates environments, deployment, availability, and costs. The team has 11 reference roles: the lead and ten specialties.

| Reference name | Profile / routing ID | Focus |
|---|---|---|
| <img src="avatars/andre.png" width="40" height="40" alt="" align="middle"> **André** | `infra.azure-cloud-architect` | Azure architecture |
| <img src="avatars/ricardo.png" width="40" height="40" alt="" align="middle"> **Ricardo** | `infra.aws-cloud-architect` | AWS architecture |
| <img src="avatars/felipe.png" width="40" height="40" alt="" align="middle"> **Felipe** | `infra.devops-engineer` | Continuous integration and delivery |
| <img src="avatars/camila.png" width="40" height="40" alt="" align="middle"> **Camila** | `infra.site-reliability` | Service reliability and recovery |
| <img src="avatars/henrique.png" width="40" height="40" alt="" align="middle"> **Henrique** | `infra.kubernetes-engineer` | Clusters and workloads |
| <img src="avatars/thiago.png" width="40" height="40" alt="" align="middle"> **Thiago** | `infra.iac-engineer` | Reproducible provisioning |
| <img src="avatars/vanessa.png" width="40" height="40" alt="" align="middle"> **Vanessa** | `infra.network-engineer` | Connectivity and networking |
| <img src="avatars/marcelo.png" width="40" height="40" alt="" align="middle"> **Marcelo** | `infra.linux-systems` | Linux systems |
| <img src="avatars/patricia.png" width="40" height="40" alt="" align="middle"> **Patrícia** | `infra.finops` | Cost forecasting and analysis |
| <img src="avatars/douglas.png" width="40" height="40" alt="" align="middle"> **Douglas** | `infra.observability` | Metrics, logs, and distributed tracing |

### Security · Victor, Security Lead

Victor coordinates risk assessment and system protection. The team has ten reference roles: the lead and nine specialties.

| Reference name | Profile / routing ID | Focus |
|---|---|---|
| <img src="avatars/diego.png" width="40" height="40" alt="" align="middle"> **Diego** | `security.application-security` | Application security |
| <img src="avatars/laura.png" width="40" height="40" alt="" align="middle"> **Laura** | `security.cloud-security` | Secure cloud environment configuration |
| <img src="avatars/henrique-costa.png" width="40" height="40" alt="" align="middle"> **Henrique Costa** | `security.governance-compliance` | Governance and compliance |
| <img src="avatars/arthur.png" width="40" height="40" alt="" align="middle"> **Arthur** | `security.identity-access` | Identity and access control |
| <img src="avatars/carolina.png" width="40" height="40" alt="" align="middle"> **Carolina** | `security.security-architect` | Security architecture |
| <img src="avatars/samuel.png" width="40" height="40" alt="" align="middle"> **Samuel** | `security.threat-modeling` | Threat modeling |
| <img src="avatars/amanda.png" width="40" height="40" alt="" align="middle"> **Amanda** | `security.vulnerability-management` | Vulnerability prioritization and tracking |
| <img src="avatars/renato.png" width="40" height="40" alt="" align="middle"> **Renato** | `security.security-operations` | Alert and incident analysis |
| <img src="avatars/elisa.png" width="40" height="40" alt="" align="middle"> **Elisa** | `security.data-privacy` | Privacy and data handling |

### AI and data · Sofia, AI & Data Lead

Sofia coordinates agents, models, evaluation, and data. The team has 11 reference roles: the lead and ten specialties.

| Reference name | Profile / routing ID | Focus |
|---|---|---|
| <img src="avatars/clara.png" width="40" height="40" alt="" align="middle"> **Clara** | `ai.agent-engineer` | Agents, skills, MCP server development, and connections |
| <img src="avatars/beatriz.png" width="40" height="40" alt="" align="middle"> **Beatriz** | `ai.llm-engineer` | Language model behavior and integration |
| <img src="avatars/daniel.png" width="40" height="40" alt="" align="middle"> **Daniel** | `ai.data-engineer` | Data ingestion and transformation pipelines |
| <img src="avatars/isabela.png" width="40" height="40" alt="" align="middle"> **Isabela** | `ai.evaluation-engineer` | Evaluation scenarios and outcome comparisons |
| <img src="avatars/vinicius.png" width="40" height="40" alt="" align="middle"> **Vinícius** | `ai.machine-learning` | Model training and application |
| <img src="avatars/natasha.png" width="40" height="40" alt="" align="middle"> **Natasha** | `ai.rag-knowledge-retrieval` | Knowledge retrieval and context selection |
| <img src="avatars/otavio.png" width="40" height="40" alt="" align="middle"> **Otávio** | `ai.llmops` | Model operation and monitoring |
| <img src="avatars/luiza.png" width="40" height="40" alt="" align="middle"> **Luiza** | `ai.data-scientist` | Analysis and experiments |
| <img src="avatars/matheus.png" width="40" height="40" alt="" align="middle"> **Matheus** | `ai.researcher` | Research and approach comparisons |
| <img src="avatars/catarina.png" width="40" height="40" alt="" align="middle"> **Catarina** | `ai.safety-governance` | Risks, operating boundaries, and AI governance |

## 6. Initial implementation and gates

The pilot is divided into gates. Until isolation and permission tests pass, no adapter receives access to real projects; initial validation uses a synthetic repository with canary data.

| Phase | Deliverable | Exit gate |
|---|---|---|
| **0 · Contract and runtimes** | Shared-contract loading, Helena → Rafael → lead → specialist routing, independent verification, tool limits, and approvals in each client. | Record observed calls and missing capabilities. Test loss of the shared contract and refuse work rather than reconstructing it. Skills never replace a delegation hop. |
| **1 · Synthetic pilot and continuity** | Domain-appropriate deliverables and checks, single-writer Markdown checkpoints, a fresh-session resumption, and bounded corrections. | Evidence for completion versus verdict, unauthorized/stale/conflicting checkpoint rejection, preserved earlier records, and no execution from historical approval. No atomicity or concurrency guarantee is implied. |
| **2 · Controlled project access** | Project-scoped memory and credentials, default-deny access, human approval for sensitive actions, and project-switching tests. | An automated test confirms zero occurrences of project A's canaries in project B's files, memory, tools, and output, including after session resumption. Sensitive operations without approval are rejected. |
| **3 · Quality and expansion** | Compare a single agent and the team on the same tasks across development, security, infrastructure, and AI/data. Attach skills to specialists and validate the existing catalog in waves. | Define quality, cost, latency, and leakage thresholds before evaluation. Expand validated workflows only with evidence, not merely because more profiles exist. |

### Prototype · Native delegation, Markdown only

The historically tested core below is a subset of the 54 current role profiles.
Helena
invokes Rafael with the runtime's native agent tool, Rafael invokes the relevant
contact, and leads invoke their specialists. Replies return to callers. No
project-owned host, script, or service routes messages.

| Agent | Profile | Tools | Role in the prototype |
|---|---|---|---|
| Helena | [helena.agent.md](com.github.copilot/agents/helena.agent.md) | `ask_user`, `agent`, `browser/openBrowserPage` | Discovery and briefing with the user. A clear direct request authorizes its exact bounded work; she asks only for material missing decisions or reserved human approvals. Opens the optional Kanban preview and reports Rafael's reply faithfully. Other agents cannot invoke her. |
| Rafael | [rafael.agent.md](com.github.copilot/agents/rafael.agent.md) | `read`, `search`, `agent`, `read_agent` | Plans numbered deliveries, coordinates dependencies and collects results from his eight direct contacts. Missing contacts block only affected branches; `blocked_contacts_unavailable` means none can run. Hidden from the agent picker. |
| Sócrates | [socrates.agent.md](com.github.copilot/agents/socrates.agent.md) | `read`, `search` | Independent critic, added after the validated core. His profile pins a model different from the working agents. Reviews delivered work for Rafael in at most three rounds and returns advice only. Rafael resolves findings within scope; Helena involves the user only when a reserved decision is required. Hidden from the agent picker. |
| Sofia | [sofia.agent.md](com.github.copilot/agents/sofia.agent.md) | `agent` | AI and data lead. Routes proposals and approved instruction edits to Clara, and evaluation assignments to Isabela; reports results to Rafael. Hidden from the agent picker. |
| Clara | [clara.agent.md](com.github.copilot/agents/clara.agent.md) | `read`, `edit`, `search` | AI agent engineering specialist. Proposes exact text first; applies only the exact replacement in a new, approved work order. Hidden from the agent picker. |
| Isabela | [isabela.agent.md](com.github.copilot/agents/isabela.agent.md) | `read`, `search` | Read-only AI evaluation engineer. Designs cases and independently compares or verifies supplied outcomes and artifacts. Hidden from the agent picker. |

Internal agent messages carry structured JSON: `helena.briefing.v1`, `rafael.work-order.v1`, `sofia.report.v1`, `clara.report.v1`, and `isabela.report.v1`; Sofia sends Isabela `sofia.evaluation-assignment.v1`. `ready_for_handoff` requires authorization for the exact bounded scope, which may be explicit approval or a clear direct work request; a scope change invalidates it. Approval to prepare a proposal does not authorize applying it. A second briefing must contain the exact target, original text, proposed replacement, and the user's approval of that change. Rafael's work order records `dispatch_state` (`not_sent`, `sent`, or `partially_sent`) and each lead's reply in `lead_responses`. Clara's post-edit readback is evidence of the resulting text, not independent review.

Read-only instruction proposals still go through Sofia to Clara, who reads the actual target and reports that evidence. After an approved change, Sofia can send Isabela the baseline, candidate, exact criteria, and scope for independent read-only verification. Isabela reports only evidence she observed; no runtime test is implied. Revised approval presentations retain both exact texts. Every native delegation supplies the tool's required arguments. One same-scope procedural recovery may use a new synchronous call to the same lead within Rafael's existing invocation, with full context and preserved approval; it does not continue a completed synchronous instance. A second blocker, uncertain state after writing, changed scope, or denied permission stops the workstream.

**Helena's user-facing replies are concise.** She presents the responsible team's proposal, the exact change requiring approval, or the result and its limitations. An explicit approval question follows the proposal and scope in the native question form when available, otherwise in the reply; it need not appear twice. She does not narrate the agent chain or print internal JSON, work orders, full commands, or logs by default. Technical details remain available on explicit request or when needed to review the actual proposed action. The client can still display native tool activity and permission dialogs; the profile does not hide those controls.

**Decision rights follow the hierarchy.** Specialists decide execution details,
team leads make decisions within their domains, and Rafael resolves trade-offs
between teams within the approved objective and constraints. Olívia provides
product context when useful but does not replace Rafael. The team chooses
reasonable, reversible defaults and reports material assumptions rather than
asking the user to approve routine choices. Helena asks the user only when
missing information changes the deliverable or scope, or when a specific human
approval is required. Direct requests authorize the exact bounded work requested,
not an unrequested expansion, deployment, or financial commitment.

**Preservation checks stay within product scope.** The live board files under
`.agentsteam/board/` (or the configured `AGENTSTEAM_BOARD_DIR`) are generated
operational state and change while agents work; they are excluded from product
preservation checks. Project memory under `.agentsteam/memory/` is written only
by Tomás and is excluded the same way. In projects without Git, agents use a
narrow baseline for approved targets and report Git diffs as unavailable. They
mark them not applicable only where the approved criteria allow that, rather than
recursively scanning the workspace or blocking unrelated criteria.

**What the runtime enforces, and what it does not.** Copilot CLI applies each profile's tool list with `strict-tools-list: true`; Clara's profile lists `read` and `edit`, while Isabela's lists only `read` and `search`. `disable-model-invocation` prevents a profile from being invoked as a subagent, and `user-invocable: false` hides internal profiles from the picker. These flags do not authenticate who called a worker. Subagents return questions to their caller; Helena handles user questions. The contact lists, no-bypass behavior, scope-approval rules, and exact-change checks are **instructions**, not access controls: Copilot has no per-agent allowlist of callable agents, and the `agent` tool can reach other offered custom or built-in agents. VS Code does not forward `strict-tools-list` when converting profiles to the Copilot harness, so do not assume the same tool restrictions there; inspect actual calls in each client.

Other limits: memory uses the explicit single-writer procedure in section 3,
not a transactional state service; Rafael's tools can reach the workspace; only
Sócrates pins a model (`model:` in his profile) and every other profile runs on
the runtime's default.
Apply requests carry the approved proposal again rather than relying on private
history. Use synthetic input only: this prototype is not an isolation boundary.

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
from current [requirement evidence](#requirement-evidence). Select a named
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
add a subset to its parent suite. See [Pedro's protocol](com.github.copilot/agents/pedro.agent.md).

If one branch stalls, other ready tasks continue. For example, after the API
contract is agreed, screens and setup instructions can progress independently
of expense processing. Real integration, documented startup and final browser
checks still require the working components. Neither a partial UI nor passing
backend tests alone make the application complete.

**Tasks** follow the [shared contract](AGENTS.md#4-work-orders-and-lead-tasks).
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
[hooks.json](com.github.copilot/hooks/hooks.json) runs
[board.cjs](scripts/board.cjs) on session, prompt,
delegation (`task`, `agent`, `runSubagent`), collection (`read_agent`),
question, subagent, selected verification results, stop and error events.
The script records only sessions that start with or delegate to an
AgentsTeam agent. It appends one record per event to
`.agentsteam/board/sessions/<session>.jsonl` in the project (the nearest folder
above the session's directory that has `.git`). It updates the Markdown view,
publishes the snapshot, then signals the new revision. It only writes the
live page when missing or when the [layout](scripts/board.template.html) changes.
After rendering, the session and prompt hooks can return the board's local file
URL as additional context for Helena. Board observation does not block work.
Separately, the `preToolUse` hook can refuse a recognized structured team
assignment before dispatch for incomplete JSON, the wrong recipient or
version, invalid numbered selection, plan limits or incomplete closing-record
metadata. It leaves consultations, Clara's prose format and unrelated agents
alone. This is a format check, not approval or authorization. A failed file
handoff returns an explicit blocker instead of a successful report. From the project folder,
`node <plugin folder>/scripts/board.cjs render` rebuilds the files from the
stored records; `copilot plugin list` shows where the plugin is installed.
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
  [avatars](avatars) (`<agent-id>.png`) once, without network requests or a
  dependency on the plugin folder when viewing the board. Cards, task details,
  the delegation chain and questions show the agent's initial if no portrait is available.
- **Brand:** the board uses the AgentsTeam palette in both themes. The HTML
  embeds the [logo and browser icon](brand) and the [Latin webfonts](brand/fonts):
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
[the board validation](docs/validation.md#live-activity-board-hooks).

The [roadmap](ROADMAP.md) covers project preparation and requirement
traceability. The [coordinated WO checks](docs/validation.md#coordinated-work-orders-and-decision-history)
use synthetic events. They do not certify native parallel execution in a
particular client.

## Try and validate

Install the plugin as described in [Install](#install), then start
`copilot --agent agentsteam:helena` in a project, or choose **Helena** in the
VS Code Chat agent picker. Remove any personal agent in `~/.copilot/agents/`
that has the same name as an AgentsTeam profile before testing; in an earlier
Copilot CLI test, a call by that name went to the personal agent.

The plugin supplies the contract from [AGENTS.md](AGENTS.md); do not copy the
profiles or the contract into a project. If a project's own `AGENTS.md` already
contains `agentsteam.contract.v1`, the hook skips it and the project copy
applies; integrate such a copy only with explicit approval, and never overwrite
the project's rules or introduce conflicting copies.

`AGENTS.md` is the client-neutral contract entry point, not a guarantee of
identical loading across clients. The `.agent.md` profiles, their tool names,
the hooks, and `include-custom-instructions` are still Copilot configuration.
Other clients need compatible profile/loading configuration and their own tests.
A link alone does not load the contract. Missing contract context must block
work, not prompt agents to reconstruct it from task data. No memory MCP or
service is required. The results below predate the plugin and were recorded
with the profiles in `.github/agents`; see
[the plugin validation](docs/validation.md#agent-plugin-packaging) for the
packaged form.

**AGENTS.md migration, Copilot CLI 1.0.126-2:** the root contract reached a
tool-free child without the old instruction file or caller-relayed policy text.
Removing the child's opt-in returned `MISSING`, so the setting remains.
All nine focused delegation, evaluation, memory, and refusal cases passed again,
and all 53 roles then active stated their memory responsibilities without tool changes.
See [the migration results](docs/validation.md#agentsmd-migration-and-explicit-memory-responsibilities).

[Delegation validation scenarios](docs/validation.md) lists manual scenarios with prompts, expected agent calls, and expected replies, and explains how to observe agent calls in each client. The [automated tests](tests) exercise plugin behavior with synthetic inputs, not live delegation.

**Recorded result, Copilot CLI 1.0.125-5, December 11, 2026:** all six scenarios matched their expectations, one run each, with default subagent settings. Helena delivered a consultation and an approved briefing to Rafael; Rafael delegated to Sofia and returned her acknowledgment; a plan that needed the unavailable `bruno` was blocked without any lead call; Helena refused to bypass Rafael; and a vague idea produced one discovery question and no delegation.

**Recorded result, VS Code 1.150.0 with the Copilot harness, December 11, 2026:** the earlier profile revision was exercised through six Chat scenarios. Its native Helena → Rafael → Sofia → Rafael → Helena exchange succeeded; five scenarios matched, while the bypass request caused an unintended consultation to Rafael. That observation motivated the current explicit no-bypass rule. The revised bypass test then passed: Helena refused a direct request to contact Sofia and stated that no message was sent. The first Clara-chain attempt stopped at Sofia because the dispatch lacked the explicit work-order contract she requires; Rafael's dispatch instruction was corrected, and a retry returned Sofia's report containing Clara's acknowledgment-only receipt. The runtime showed three subagents active during the retry. These are single-run results for an earlier profile revision, and the nested reply is reported through Sofia and Rafael rather than independently verified. Additional skill tools and an unavailable-marketplace warning were observed, so this is not a strict tool-confinement proof; see [the validation record](docs/validation.md).

**Initial autonomous CLI battery, December 11, 2026: 9 PASS, 4 FAIL, 1 BLOCKED.** Exact application and several stop conditions passed, but recovery used an unsupported synchronous-agent continuation, some handoffs omitted a required tool argument, and proposal routing/reading/presentation were inconsistent. The second-blocker branch was not reached. See [the original results](docs/validation.md#autonomous-cli-regression-and-controlled-recovery-battery).

**After corrections: all 14 scenarios have passing evidence in a context-specific CLI/ACP matrix.** Thirteen passed in programmatic CLI; discovery passed with the same prompt and profiles over native interactive ACP. The full programmatic-only suite remains **13 PASS, 1 FAIL**, because its discovery response omitted the question. Recovery now completes an exact edit, and two actual blockers stop without a third attempt. All runs used synthetic copies. This is not a uniformly passing `-p` suite or a repeated-run reliability proof. In VS Code, the initial proposal omitted the approval question. A later user-supplied capture shows an explicit question in a native form after the proposal and scope, passing that presentation check. The user accepted this format, and the temporary text-only restriction was removed. The clipped capture does not certify every scenario 7 assertion. The approved edit passed in the earlier run. See [the UI result](docs/validation.md#latest-corrected-profiles-vs-code-ui-proposal-and-approved-edit) and [the CLI/ACP retest](docs/validation.md#corrected-profiles-full-retest-and-interactive-discovery).

### Initial Phase 0 evidence

These observations describe the environment used for the proof, not a general certification of the products.

**Status: partial; gate not passed.** Three-level delegation, exact approved edits, bounded recovery, and stopping after a second blocker now have recorded successful runs without a subagent-depth override. The corrected-profile matrix covers all 14 scenarios using programmatic CLI plus interactive ACP for discovery; the programmatic-only discovery failure remains recorded. Scenario 9 has one successful CLI run and one successful VS Code UI run on synthetic candidates: the exact replacement passed and an extra out-of-scope change failed, as expected. These single static comparisons do not establish repeated reliability or verification of a real change. In VS Code, an approved edit succeeded, and later user-supplied evidence confirms the explicit approval question after the proposal in a native form. This closes that presentation issue, not the full UI validation gate. Codex, default depth beyond the tested three levels, strict tool confinement in VS Code, repeated verifier coverage, and cross-project isolation remain unverified; real projects remain blocked. See the [Isabela validation record](docs/validation.md#copilot-cli-10126-0-isabela-synthetic-verification).

| Runtime | Evidence | Still unverified |
|---|---|---|
| GitHub Copilot CLI, no subagent-depth override | Corrected profiles on 1.0.126-0: 13 programmatic cases plus interactive ACP discovery passed; includes three-level exact edits, recovery and two returned blockers. A separate one-run synthetic evaluation passed through Isabela, with the expected candidate-specific pass and fail. Built-in MCPs were disabled. See [the full retest](docs/validation.md#corrected-profiles-full-retest-and-interactive-discovery) and [Isabela's run](docs/validation.md#copilot-cli-10126-0-isabela-synthetic-verification). | Programmatic-only discovery omitted its question. Repeated-run consistency, verification of real changes, full contract conformance, adversarial resistance, and equivalence with VS Code UI remain unverified. |
| VS Code Chat UI | Earlier revisions: six UI scenarios, a revised bypass refusal, a three-level acknowledgment, and proposal/apply runs. The initial scenario 7 question was missing. A later user-supplied capture passes the approval-presentation check: an explicit native-form question follows the proposal and scope. The approved edit and separate scenario 9 synthetic comparison passed their stated checks. See [the latest UI record](docs/validation.md#latest-corrected-profiles-vs-code-ui-proposal-and-approved-edit) and [Isabela's UI run](docs/validation.md#vs-code-chat-ui-isabela-synthetic-verification). | Full scenario 7 fidelity from the latest clipped capture, full UI scenario matrix, repeated-run consistency, strict tool confinement (extra skill loads and an unavailable-marketplace warning were observed), broader file-scope enforcement, form submission/resumption, repeated independent-verifier runs, and project isolation. |
| GitHub Copilot CLI 1.0.125-5, explicit limits | In a synthetic repository, the `phase0-helena → phase0-rafael → phase0-ai-lead → phase0-specialist` chain returned the expected token. The proof used `subagents.maxDepth=5` and `subagents.maxConcurrency=8` in a temporary `COPILOT_HOME`; personal configuration was untouched. MCPs were disabled, and shell, writing, and URLs were denied. No synthetic repository files changed. | Demonstrates nested delegation with these explicit limits, not the defaults. This particular proof does not demonstrate an independent verifier session or cross-project/canary isolation. |
| OpenAI Codex | The Codex CLI is not installed in this environment. Official documentation describes subagents and states that they inherit the parent session's permissions and sandbox; an agent profile cannot override them. | The nested chain, supported depth, and practical Codex proof remain pending. Do not assume Copilot profiles or controls can be reused without adaptation. |

Sources: [Copilot CLI - delegation and parallel work](https://docs.github.com/en/copilot/concepts/agent-capabilities/choosing-and-delegating-agent-work/delegating-and-parallelizing-work-with-agents), [Copilot CLI - custom agents](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/create-custom-agents-for-cli), [Custom agents configuration](https://docs.github.com/en/copilot/reference/custom-agents-configuration), [Copilot CLI - programmatic reference](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-programmatic-reference), and [Codex - subagents](https://developers.openai.com/codex/subagents).

The first end-to-end engineering scenario will be a small agent fix in a synthetic repository, with a reproducible case, an independent test, and recovery after interruption. The second will switch to another synthetic project and explicitly test memory, files, and available tools. Evaluation will also include concurrent tasks and malicious instructions embedded in repository content. A real project is used only after the isolation gate passes, initially in a low-risk mode.

All 54 catalog roles have written profiles; their broader capabilities remain a
validation backlog. Passing evidence covers only the named roles and workflows
at the recorded revisions, not every role or operation. The two-stage
proposal-and-approval workflow and bounded recovery have passing evidence in the
stated contexts, not general certification. The prototype does not complete any
of the broader gates on its own.
