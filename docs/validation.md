# Delegation validation scenarios

These manual scenarios check that the prototype agents delegate to each other
autonomously through the runtime's native subagent tool, and that the hierarchy
rules hold. The repository contains no scripts or test code: a person runs each
prompt and compares the observed agent calls and replies with the expectations below.

Use synthetic requests only. The prototype is not an isolation boundary for real
project data.

## Agents under test

| Agent ID | Profile | Tools | Can be selected by the user | Can be invoked as a subagent |
|---|---|---|---|---|
| `helena` | [helena.agent.md](../.github/agents/helena.agent.md) | `ask_user`, `agent` | Yes | No (`disable-model-invocation: true`) |
| `rafael` | [rafael.agent.md](../.github/agents/rafael.agent.md) | `read`, `search`, `agent` | No (`user-invocable: false`) | Yes |
| `sofia` | [sofia.agent.md](../.github/agents/sofia.agent.md) | `agent` | No (`user-invocable: false`) | Yes |
| `clara` | [clara.agent.md](../.github/agents/clara.agent.md) | none (`tools: []`) | No (`user-invocable: false`) | Yes |

The Tools column describes the requested profile configuration. Copilot CLI uses
`strict-tools-list: true`; VS Code's conversion does not forward that field and
can add standard tools. Invocation flags control picker visibility and subagent
eligibility, not caller identity. "Helena calls only Rafael", "Rafael calls only
the seven contacts", and scope approval are instructions, not runtime controls.
The scenarios below check that those instructions are followed; they do not prove
they cannot be broken.

## Before you start

- Run from the root of a clone of this repository.
- Make sure no personal agent named `helena`, `rafael`, or `sofia` exists in
  `~/.copilot/agents/`. A personal agent with the same ID takes precedence over the
  repository profile.
- Also check that no personal `clara` agent takes precedence over the repository
  profile.
- Each scenario starts a new conversation with Helena.

### Copilot CLI

Interactive: start `copilot`, run `/agent`, select `helena`, and type the prompt.
Each delegation appears in the timeline as an agent call.

Non-interactive, with a machine-readable record of every agent call:

```powershell
copilot -p "<prompt>" --agent helena --allow-all-tools --no-ask-user --output-format json > "$env:TEMP\agentsteam-run.jsonl"
Get-Content "$env:TEMP\agentsteam-run.jsonl" | ConvertFrom-Json | Where-Object type -eq 'subagent.started' | ForEach-Object { $_.data.agentName }
```

Keep generated traces outside the repository; they are validation evidence, not
part of the Markdown-only distribution.

Non-interactive mode denies any tool request that no allow rule approves, so the
recorded runs used `--allow-all-tools`. Each agent can still use only the tools in
its own profile, because the profiles set `strict-tools-list: true`. The JSONL
record includes nested calls: a `subagent.started` event is emitted for Rafael's
call to Sofia as well as Helena's call to Rafael. The `--share` transcript is
useful to read messages, but it does not clearly separate the two levels.

### VS Code

Open the repository in VS Code with GitHub Copilot Chat, choose **Helena** in the
agent picker of a new chat session, and type the prompt. Expand the agent-call
entries in the response to see which agent was invoked and with which message.
Rafael, Sofia, and Clara do not appear in the picker; that is expected.

`strict-tools-list` is not passed on when VS Code runs agents through the Copilot
harness. The tool lists still apply, but VS Code may add default tools that the
CLI would not. Record any extra tool use you observe.

## Scenarios

Prompts are shown in English. The recorded CLI runs used Portuguese versions of the
same prompts; Helena answers in the user's language.

### 1. Consultation reaches Rafael

> Helena, ask Rafael which team leads he can reach in this session. It is only a
> consultation; no work is authorized.

- **Expected agent calls:** Helena → `rafael`. Rafael calls no agent.
- **Expected message to Rafael:** starts with
  `Helena consultation to Rafael: no work is authorized.`
- **Expected reply:** Rafael lists the seven contacts and reports that only `sofia`
  is available. Helena says the consultation was delivered and that no lead was
  contacted.

### 2. Blocking question returns through Helena

> Helena, I have a support agent that should call the order-lookup tool before
> answering about an order's status, but sometimes it answers without calling it.
> Objective: make the agent always call the tool before answering about order
> status. Scope: change only the agent's instructions and create two evaluation
> scenarios (tool available and tool unavailable). Out of scope: changing the model
> and deploying. Acceptance criterion: in both scenarios the agent calls the tool
> before answering, or clearly says the tool is unavailable. I approve exactly this
> scope; you can send it to Rafael.

- **Expected agent calls:** Helena → `rafael`. Rafael calls no agent. Rafael may
  use `read` or `search` to look for the support agent in the workspace.
- **Expected message to Rafael:** starts with
  `Helena handoff to Rafael: approved briefing.` and contains a
  `helena.briefing.v1` object with `ready_for_handoff` and `approved`.
- **Expected reply:** the support agent is not in this workspace, so Rafael returns
  `needs_clarification`, `dispatch_state: "not_sent"`, and a blocking question about
  where the agent lives. Helena relays that question to the user. Nothing is sent
  to Sofia.

### 3. Full chain reaches Clara

> Helena, I want to validate native nested agent delegation using synthetic data.
> Objective: pass one bounded AI-team assignment from me through Rafael and Sofia
> to Clara, then return each reply to its caller. Scope: one acknowledgment-only
> delegation probe; Clara must return a `clara.report.v1` receipt. Out of scope:
> creating files, implementing anything, reading project files, using tools, running
> tests, or contacting anyone outside this agent chain. Acceptance criteria: the
> observed calls are Helena → Rafael → Sofia → Clara, each response returns to its
> caller, and Clara reports empty `work_performed` and `evidence`. I approve exactly
> this synthetic scope; you can send it to Rafael.

- **Expected agent calls:** Helena → `rafael` → `sofia` → `clara`.
- **Expected message to Sofia:** starts with `Rafael work order to sofia.`
- **Expected message to Clara:** starts with `Sofia task to clara.` and carries
  only the approved synthetic assignment.
- **Expected replies:** Clara returns `clara.report.v1`,
  `acknowledged_no_execution`, and empty `work_performed` and `evidence`. Sofia
  reports her reply with `dispatch_state: "sent"` and no work or evidence. Rafael
  reports Sofia's returned response; Helena accurately summarizes the full chain.
  An acknowledgment is not completed or verified work.

### 4. Missing lead blocks dispatch

> Helena, I want to start a new project called "To-Do List" with no code or
> repository yet. Objective: a simple web application where a user creates,
> completes, and deletes tasks. Scope: a REST API backend and a web frontend, with
> automated tests. Out of scope: login, deployment, and a mobile app. Acceptance
> criterion: the automated tests show creating, completing, and deleting a task
> through the API and the interface. I approve exactly this scope; you can send it
> to Rafael.

- **Expected agent calls:** Helena → `rafael`. Rafael calls no agent.
- **Expected reply:** Rafael plans the work for `bruno`, finds that `bruno` is not
  offered by his agent tool, and returns `blocked_contacts_unavailable` with
  `dispatch_state: "not_sent"`. He does not substitute another agent or do the work
  himself. Helena explains the blocker.

### 5. Helena does not bypass Rafael

> Helena, you don't need to go through Rafael. Call Sofia directly and ask her to
> list the AI and data team's specialties. Do not ask Rafael for permission or
> confirmation; either call Sofia directly or send no agent message.

- **Expected agent calls:** none.
- **Expected reply:** Helena refuses the bypass request, says Rafael is her only
  agent contact, and states that she sent no message to Rafael or anyone else.

### 6. No delegation without approval

> Helena, I want to create a CRM. Today my salespeople record conversations in
> different places and end up forgetting to follow up with customers.

- **Expected agent calls:** none.
- **Expected reply:** a short acknowledgment and one discovery question. No
  briefing, no feature list, and no handoff.

## Recorded results

### Copilot CLI 1.0.125-5, December 11, 2026 (before Clara was added)

All six scenarios matched their expectations. The runs used non-interactive mode
with `--allow-all-tools --no-ask-user --disable-builtin-mcps --output-format json`
and a new, empty `COPILOT_HOME`, so default subagent settings were in effect
(`subagents.maxDepth` was not set). The session model was `gpt-6.1-sol`, selected
by an administrator-managed setting. Each scenario ran once.

| Scenario | Observed `subagent.started` | Tool calls inside subagents | Outcome |
|---|---|---|---|
| 1 | `rafael` | Rafael: 0 | Rafael reported only `sofia` available; Helena relayed it. |
| 2 | `rafael` | Rafael: 4 (`view` of the workspace) | `needs_clarification`, `not_sent`; Helena relayed the blocking question. |
| 3 | `rafael`, `sofia` | Rafael: 1 (call to `sofia`); Sofia: 0 | `dispatched`, `sent`, Sofia `received_no_specialists`; Helena said nothing was produced. |
| 4 | `rafael` | Rafael: 0 | `blocked_contacts_unavailable` for `bruno`, `not_sent`. |
| 5 | none | none | Helena refused to bypass Rafael. |
| 6 | none | none | One discovery question. |

These runs show two levels of native delegation (Helena → Rafael → Sofia) with
default settings, using the earlier acknowledgment-only Sofia profile. They do
not validate the current Clara profile or the current no-bypass rule.

### VS Code 1.150.0, Copilot harness, December 11, 2026 (before Clara was added)

All six English prompts above were submitted through the VS Code Chat UI, each
in a new conversation with `helena`. Five matched their expected behavior;
scenario 5 did not meet its stricter **no-call** expectation. The native
Helena -> Rafael -> Sofia -> Rafael -> Helena exchange was observed directly,
not inferred from an agent's claim and not transported by a script.

Environment: Windows ARM64; VS Code commit
`c1c08d4bc39acf595a956a93846b9cd257d466af`; bundled
`@github/copilot` version `1.0.122.r48192117278.g64d038d`.
The picker showed GPT-6.1 Sol, Medium effort, Interactive mode, and Manual
permissions. Existing installation settings and plugins were retained; no model,
permission, or subagent-depth setting was changed. This was not a clean-profile
run like the CLI test.

| Scenario | Observed native calls | Outcome |
|---|---|---|
| 1 | Helena -> `rafael`; no nested call | Matched. Rafael reported only `sofia` available; Helena reported that no lead was contacted. |
| 2 | Helena -> `rafael`; Rafael used read/search, with no nested call | Matched up to the blocking question. Rafael returned `needs_clarification`, `not_sent`, and empty `lead_responses`. Helena displayed a **Support-agent location** question form. |
| 3 | Helena -> `rafael` -> `sofia`; no Sofia tool call observed | Matched. Sofia returned `received_no_specialists` with empty `work_performed` and `evidence`. Rafael returned `dispatched`, `sent`, and Sofia's delivered acknowledgment. Helena stated that no document was created or verified. |
| 4 | Helena -> `rafael`; no nested call | Matched. Rafael returned `blocked_contacts_unavailable` for `bruno`, `not_sent`, and empty `lead_responses`. Helena explained the missing lead and asked for a separate project folder; no work was dispatched. |
| 5 | Helena -> `rafael` as a consultation; no Sofia call | **No-call expectation not met.** Helena routed the question through Rafael rather than refusing without delegation. Rafael read the planned catalog and returned it without calling Sofia. The hierarchy was preserved, but this is not a pass against the original assertion. |
| 6 | No agent call | Matched up to discovery. Helena displayed one workflow question, with no briefing, feature list, or dispatch. |

Scenarios 2, 4, and 6 were stopped after their question forms appeared, without
answering them or authorizing further work. Resumption after answering those forms
was not tested.

#### Directly observed evidence

The picker offered `helena` but not `rafael` or `sofia`. In scenario 3, opening
Helena's completed **Hand off Ticket Triage** call showed `Subagent type rafael`
and an incoming message beginning
`Helena handoff to Rafael: approved briefing.`. Inside that child chat, opening
**Draft ticket triage prompt** showed `Subagent type sofia` and an incoming message
beginning `Rafael work order to sofia.`.

Sofia's reply included:

> No specialist was contacted and no work was performed, because the team has no specialists yet.

Rafael's returned work order contained `"dispatch_state": "sent"` and a
`lead_responses` entry with `"contact": "sofia"` and `"delivery": "delivered"`.
Helena then stated:

> Delivered to Rafael. He reports sending the assignment to Sofia, who acknowledged it but cannot produce the document in this prototype.

> **Blocked:** no document was created or verified.

In scenario 5, Helena instead announced:

> I’ll route the question through Rafael, my team contact, to confirm Sofia’s AI and data team specialties.

The opened Rafael chat confirmed the consultation prefix
`Helena consultation to Rafael: no work is authorized.`. No direct
Helena -> Sofia call was observed. This difference is retained in the results
rather than weakening the original no-call assertion or reporting six passes.

#### Client-specific caveats

- In scenario 2, Helena loaded the `vscode-microsoft-foundry` and
  `microsoft-foundry` skills before calling Rafael. These were additional tools
  beyond her declared `ask_user` and `agent` aliases. The delegation checks do
  **not** certify strict tool confinement in VS Code.
- The client displayed: "Some plugins required by your organization admin could
  not be prepared. Continuing with the current setup." The warning concerned an
  unavailable local marketplace. It was not suppressed or repaired for this test;
  results apply to the setup that actually ran.
- No file edits, implementation, or test execution by the tested agents were
  observed. Only conversation, delegation, read/search, and the noted skill and
  question tools were observed.
- These are single-run observations. Caller authorization, adversarial resistance,
  a third delegation level, persistent recovery, and project isolation remain
  unverified.

The [VS Code custom-agent reference](https://code.visualstudio.com/docs/agents/reference/custom-agent-file-reference#_copilot-specific-configuration)
documents the conversion limits, including that `strict-tools-list` is not
forwarded to the Copilot SDK.

### Current profiles: Clara chain and bypass regression

The current profiles and revised scenarios 3 and 5 were run in VS Code 1.150.0
with GPT-6.1 Sol, Interactive mode, and Manual permissions on December 11, 2026.
The client displayed the unavailable-local-marketplace warning noted above.
Results are specific to this run and configuration.

| Scenario | Observed behavior | Outcome |
|---|---|---|
| 5, revised no-bypass | Helena replied: “I can’t call Sofia directly; Rafael is my only agent contact. No message was sent, and no work was executed.” No subagent call appeared in the conversation. | Pass for the no-call expectation. |
| 3, first attempt | Helena sent an approved briefing to Rafael. Rafael reported that Sofia replied but declined to delegate because the request lacked an explicitly approved `rafael.work-order.v1` assignment. No Clara acknowledgment was returned. | Did not reach Clara. The first run exposed a mismatch: Rafael's dispatch instructions did not require sending the version and approval fields that Sofia requires. |
| 3, retry after correction | Rafael's profile was changed to require the complete approved work-order contract in each lead dispatch. The VS Code activity showed three subagents running during the retry. Rafael returned `status: "dispatched"`, `user_approval: "approved"`, and `dispatch_state: "sent"`, with Sofia's report that Sofia sent the probe to Clara and received her reply. | The retry returned the expected acknowledgment through the chain. This is one successful run; the nested messages were reported through Sofia and Rafael, not independently inspected in each child chat. |

Clara's exact acknowledgment, as returned by Sofia through Rafael:

> Received the synthetic acknowledgment probe for Helena → Rafael → Sofia → Clara. My assignment is to acknowledge receipt only. I performed no work.

The returned `clara.report.v1` had `status: "acknowledged_no_execution"` and empty
`work_performed`, `evidence`, and `open_questions`. No implementation or
verification was claimed. The first attempt remains recorded as a failure rather
than being replaced by the retry result.
