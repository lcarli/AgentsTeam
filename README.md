# An AI agent team for software engineering

**Version 0.8 · Architecture proposal and Markdown-only delegation prototype · December 11, 2026**

> "I want to create a CRM. Today my salespeople record conversations in different places and end up forgetting to follow up with customers."

That sentence is enough to get started. Helena, the *Chief of Staff*, can ask how the team decides whom to call today. The answer helps determine whether the first deliverable should be a follow-up list, a conversation history, or something else. The person bringing the idea participates in these decisions without having to select agents or understand the organizational chart.

The proposal is to distribute a team through GitHub that anyone can bring into their projects. Someone cloning this repository should eventually be able to configure the team in their chosen environment, point it at a new or existing project, and talk to Helena. The same team could support multiple projects, each with its own decisions, activities, and permissions.

This document describes the intended system, not a fully validated implementation. The repository's agent definitions and validation guide are Markdown: agents delegate through the runtime's native subagent tool, with no project-owned host or scripts. Prototypes of Helena, Rafael, Sofia, Clara, and Isabela, plus an intentionally flawed synthetic order-support fixture, are available for testing proposal, approved-edit, and independent-evaluation workflows. Other team leads, specialists, cross-project isolation, integrations, and memory remain proposals or unverified. Phase 0 checks how to represent the hierarchy safely in GitHub Copilot and Codex runtimes.

## 1. Organizational chart

The catalog contains **53 reference roles**: five coordination and support roles, four team leads, and 44 specialties. This does not mean they will all be active agents. Rafael knows and contacts only the seven points of contact below. Each lead decides which capability within their team should handle the work; by default, the lead uses a skill in the team's context and delegates to a separate specialist agent only when parallelism, isolation, or context size justifies the cost.

The project owner occupies the CEO role and is not included in the count. The diagram shows responsibility relationships; each team lead chooses how to perform specialized work.

```mermaid
flowchart TD
    U["Project owner - CEO"] <--> H["Helena - Chief of Staff"]
    H --> R["Rafael - Orchestration"]
    H --> O["Olívia - Product discovery"]
    R --> O
    R --> X["Alexandre - Existing projects"]
    R --> T["Tomás - Documentation"]
    R --> D["Bruno - Development"]
    R --> I["Marina - Infrastructure"]
    R --> S["Victor - Security"]
    R --> A["Sofia - AI and data"]
    D --> DS["Development specialists and skills"]
    I --> IS["Infrastructure specialists and skills"]
    S --> SS["Security specialists and skills"]
    A --> AS["AI and data specialists and skills"]
    classDef director fill:#17365a,color:#fff,stroke:#17365a
    classDef lead fill:#116457,color:#fff,stroke:#116457
    classDef support fill:#eee9fc,color:#35205d,stroke:#9380bd
    class H,R director
    class D,I,S,A lead
    class O,T,X,DS,IS,SS,AS support
```

**Rafael coordinates the engineering loop; team leads coordinate execution within their teams.** Rafael therefore does not need to know all 44 specialties or delegate directly to them. For cross-team work, he splits the request into workstreams, coordinates dependencies between leads, and integrates the results.

### Roles, contacts, and boundaries

| Role | Communicates with | Decisions and deliverables | Boundary |
|---|---|---|---|
| Helena · Chief of Staff | User, Olívia, and Rafael | Understands intent, clarifies choices, and gives Rafael an objective with constraints. Returns a consolidated response to the user. | Does not assign technical tasks to leads or specialists, or replace Rafael in the engineering loop. |
| Rafael · Orchestrator | Helena; Olívia, Alexandre, Tomás, Bruno, Marina, Victor, and Sofia | Runs the engineering loop: investigate, plan, delegate, check evidence, request corrections, and conclude or escalate. Defines workstreams, dependencies, and limits; integrates results for Helena. | Does not select internal team specialties or delegate directly to specialists. Does not maintain operational state manually; how state is persisted is an open decision (section 3). |
| Olívia · Product Discovery | Helena or Rafael, depending on who requested support | Questions, product hypotheses, alternatives, and criteria for the first useful deliverable. | Provides cross-cutting support, not implementation leadership. Does not take over technical orchestration. |
| Alexandre · Project Discovery | Rafael | Maps existing projects, component relationships, evidence, and questions requiring investigation. | Provides cross-cutting reading and analysis; does not distribute implementation work between teams. |
| Tomás · Documentation & Knowledge | Rafael; reads authorized team artifacts | Documentation and proposed reusable lessons for human review. | Does not broker handoffs, block recovery, or promote shared memory without approval. |
| Bruno · Development Lead | Rafael and development specialists | Decomposes development work, selects skills or agents, and organizes implementation, review, and testing. Returns evidence and blockers to Rafael. | Does not replace the orchestrator or directly coordinate specialists from other teams. |
| Marina · Infrastructure Lead | Rafael and infrastructure specialists | Distributes platform, deployment, reliability, and cost work; returns results and risks to Rafael. | Does not grant permissions or authorize sensitive actions independently. |
| Victor · Security Lead | Rafael and security specialists | Distributes risk, identity, privacy, and control assessments; returns findings and outstanding issues to Rafael. | A security assessment does not replace runtime controls or human approval. |
| Sofia · AI & Data Lead | Rafael and AI/data specialists | Distributes agent, model, and data work; assigns independent implementation and evaluation, and returns evidence to Rafael. | Does not govern the entire catalog or take over development outside her assigned workstream. |
| Isabela · Evaluation Engineer | Sofia | Designs evaluation cases and independently compares or verifies bounded agent outcomes against explicit criteria. | Read-only; does not implement, execute runtime tests, contact users, or rely on implementer self-report as independent evidence. |

**Rafael's seven points of contact** are Olívia, Alexandre, Tomás, and the four team leads. The full catalog is a reference for the reader: at runtime, Rafael receives the capabilities and contracts of those seven contacts, not the catalog of 44 specialists. Each lead receives their own team's catalog.

Every lead can adjust internal work within the assigned objective and limits. Cross-team dependencies, scope changes, and blockers beyond those limits return to Rafael. Only he coordinates workstreams across teams; when a user decision is needed, he asks Helena to intervene.

A **specialist** receives a bounded task from the lead and returns changes, evidence, and outstanding issues to that lead. Specialists do not approach the user, independently engage another team, or approve their own deliverables. A **skill** is a procedure executed by an agent, not another contact: if Bruno executes a backend skill, Bruno remains the implementer. Switching skills in the same session is not independent verification; that requires another agent in a separate session.

## 2. From an idea to a deliverable

The team follows the **RPI - Research, Plan, Implement** cycle. The depth of each stage depends on the uncertainty, impact, and effort of the change.

| Stage | How the team works | Expected outcome |
|---|---|---|
| **Research** | Helena talks to the user and may consult Olívia. For existing projects, Rafael may ask Alexandre for a map. Leads investigate their workstreams with their teams. | An understood problem, evidence, hypotheses, and questions that could change the decision. |
| **Plan** | Rafael organizes alternatives, owners, dependencies, risks, and tests. He sends each workstream to the appropriate lead; the lead selects skills or specialists. Helena brings direction-changing choices to the user. | A plan proportional to the task, with verifiable acceptance criteria. |
| **Implement** | Leads distribute work within their teams and return progress and blockers to Rafael. Validation is assigned to another agent in a separate session, with criteria, code review, diff, tests, and the necessary technical context, without inheriting the implementer's private conversation. The operational record is updated automatically; Tomás can document afterward. | Changes, validation evidence, updated documentation, and explicit outstanding issues. |

Research may span several conversations. If a test contradicts a hypothesis, the team returns to investigation and adjusts the plan. Persisted activity state enables recovery; an agent's summary helps but is not the source of truth.

### Who participates in each request?

| Mode | Example | Participants |
|---|---|---|
| One team | Fix an agent instruction | Rafael sends the objective to the AI/data lead. Sofia selects the specialty, delegates implementation, and arranges independent validation before reporting. |
| Multiple teams | Add enterprise login to an application | Rafael divides work between Bruno (application integration), Victor (identity and security), and Marina (infrastructure, if needed); coordinates dependencies; and integrates results. |
| Full project | Create a CRM or modernize a legacy system | Rafael organizes incremental deliverables and communicates with the relevant leads, not every specialist. |

**Rafael delegates to leads; leads delegate within their teams.** The organizational chart establishes responsibility but does not require every task to traverse every level: a lead can execute a skill locally when that is sufficient. Tomás documents afterward and does not block execution.

### Example A · Create a CRM from scratch

1. **Research.** Helena asks, "How do you notice that a customer has not received a follow-up?" The user explains that each salesperson maintains a spreadsheet. Olívia suggests starting with overdue follow-ups, and Helena confirms that priority with the user.
2. **Plan.** Rafael sends the first deliverable to Bruno: record the customer, owner, and next contact date. Bruno selects backend and frontend capabilities and assigns tests to Pedro, who will not implement the change. The acceptance criterion is that an overdue follow-up appears on the responsible salesperson's list and disappears when completed.
3. **Implement.** Bruno executes a skill or delegates implementation to a specialist agent. Pedro checks the diff, criteria, and test outputs in an independent context. Bruno returns evidence to Rafael, who checks the criteria and integrates the deliverable. Helena presents the verified scenarios to the user.

### Example B · Fix an agent in an existing project

> "My support agent guesses an order status when it cannot get a lookup result. Show me a proposed instruction change, but do not edit the file yet."

This example uses the synthetic [order-support profile](.github/agents/fixtures/order-support.agent.md), which intentionally contains that defect and has no real order-system tool.

1. **Propose.** Helena obtains approval for a read-only proposal, then routes it through Rafael to Sofia. Sofia assigns Clara to read only the named profile and return the exact original and proposed text. The profile remains unchanged.
2. **Approve.** Helena says the AI team needs approval, shows the target and exact proposed change, and asks one focused question without narrating the delegation route. If the user approves it, Helena creates a new internal briefing containing the target file, original text, proposed replacement, and that approval. Approval to prepare a proposal is not approval to edit.
3. **Apply.** Rafael dispatches the newly approved change to Sofia, who passes the exact proposal to Clara. Clara rereads the file, applies only the approved replacement if the original still matches, then rereads it and returns the result. A changed or mismatched target blocks the edit.
4. **Verify.** Sofia assigns Isabela to read the baseline and resulting artifact in a separate task, compare the exact approved replacement, and check that out-of-scope content is unchanged. Isabela returns a separate verdict for each candidate; she does not edit or claim runtime tests.
5. **Report.** Sofia and Rafael return both the application result and Isabela's independent evidence through Helena. Clara's post-edit readback is not a substitute for Isabela's review. The user can inspect the resulting diff.

For an existing project, Rafael may ask Alexandre for an initial map, then send the workstream to the relevant team lead. The lead selects who traces the code path and returns conclusions with evidence files and questions still requiring confirmation.

### Communication flow · One example, not a full-team call

This flow shows the two approvals and separate verification in Example B. The first handoff authorizes a read-only proposal; a second handoff carries the user's approval of the exact change. Only Sofia's team participates. It demonstrates routing and instruction-following, not an enforced security boundary.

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
- **Absent participants are not mandatory:** Olívia, Alexandre, Tomás, and other teams join only when the request requires them. Recording transitions belongs to the state mechanism (section 3), not to another agent in the conversation.

## 3. Memory and documentation

Isolation is a property of the runtime and storage, not an instruction for an agent to follow. The distributed repository contains definitions and templates without private data. Each execution is denied access by default and receives only the tools, credentials, and memory of the explicitly authorized project.

> **Open decision: the state mechanism.** The rest of this section preserves requirements from the earlier host-based design, not an implemented or approved component. The project is Markdown-only: no custom host, scripts, or service will be added to implement them. Native subagent calls return each reply to the caller; this prototype relies only on the runtime's session history. Before Phase 1, recovery and handoff must be redesigned around existing runtime/storage capabilities. The guarantees below remain unverified and must not be promised by the Markdown profiles.

The activity record is the source of truth for recovery and handoff. A deterministic host component, not an agent, validates and appends events with `seq`, `expected_seq`, and `idempotency_key`; stale-version writes are rejected. Assignment uses an expiring lease to prevent two owners from performing the same work simultaneously. Each event is associated with a code revision and structured evidence. The concrete storage mechanism, such as a version-controlled issue/PR or a local service, will be chosen after evaluating runtime primitives.

Reusable agent or team memories are optional. A lesson can be promoted only after human review and removal of project data; secrets, customer data, and private content must not enter shared memory.

The paths below are organizational proposals, not isolation guarantees:

| Memory | Suggested path | Appropriate contents |
|---|---|---|
| Individual (opt-in) | `agents/<agent>/agent-memory.md` | Approved generic lessons; never project data or secrets. |
| Team (opt-in) | `teams/<team>/team-memory.md` | Approved conventions without private project information. |
| Project | `<project>/project-memory.md` | Decisions and references accessible only within the authorized project scope; changes are reviewed and versioned by one writer, not edited concurrently. |
| Activity | `<project>/activities/<id>/activity-log.jsonl` | Appended structured events: state, owner, base revision, evidence, blockers, and next action. |

Tomás may maintain the README, guides, API documentation, and ADRs. Memory points to these documents to avoid divergent versions of the same decision.

### Work handoff

When ownership changes, the system writes a handoff event to the structured activity record. The next owner reads that state and takes the task under a lease; repeating the handoff must not duplicate effects. Missing information results in a recorded blocker and a request for clarification. Tomás can update documentation afterward, but recovery does not depend on him.

The host also persists the verifier's original assessment, including the reviewed revision and evidence references. Rafael can consult it without relying solely on the lead's summary, including when the lead implemented the change using a skill. The lead cannot replace or suppress the assessment; access to the record does not change the delegation chain.

**Illustrative structured event**

This backend-to-QA handoff was assigned by Bruno (`dev.lead`). The host validates the lead's authorization before recording the transition; Gabriel does not independently engage Pedro.

```json
{
  "event_id": "evt-014-02",
  "seq": 2,
  "expected_seq": 1,
  "idempotency_key": "ACT-014-handoff-dev-to-qa",
  "lease_id": "lease-ACT-014-qa-01",
  "timestamp": "2026-12-11T14:00:00Z",
  "project_id": "crm-demo",
  "activity_id": "ACT-014",
  "actor": "host",
  "assigned_by": "dev.lead",
  "completed_by": "dev.backend-engineer",
  "event": "handoff",
  "stage": "implementation",
  "assigned_to": "dev.qa-automation",
  "base_revision": "a1b2c3d",
  "completed": ["The query excludes contacts marked as completed."],
  "evidence": [
    {
      "command": "npm test -- --runInBand contact-due-date",
      "exit_code": 0,
      "commit": "a1b2c3d"
    }
  ],
  "pending": ["Verify behavior at the day boundary."],
  "next_action": "Verify the date boundary in the salesperson's time zone."
}
```

When an activity ends, Tomás can propose what should be retained. The time-zone rule belongs to the project. The practice of testing date boundaries enters team memory only after private context has been removed and a human has approved it.

Curated documentation can use Markdown and Obsidian for navigation; those tools do not edit the operational activity log. The distributed repository contains definitions and empty templates. Each installation keeps actual memories in locations with access controls appropriate to their contents.

## 4. Defining and extending an agent

Coordination agents and the four leads will have Markdown definitions describing their mission, boundaries, completion criteria, and delegation rules. Every role, specialists included, is an agent: leads delegate to their own specialist agents, and skills attach to specialists without replacing them. Each agent has one Markdown file, `<id>.agent.md`, which is both its role contract and its Copilot profile. Helena's profile sits at the root of `.github/agents/`; the others are in team folders: `orquestrador/` (Rafael), `apoio/` (Olívia, Alexandre, Tomás), `desenvolvimento/`, `infraestrutura/`, `seguranca/`, `ia-dados/`, and `fixtures/` for the synthetic order-support profile. Every profile keeps `name: <id>` equal to its file name, and file names are unique across folders, because agents call each other by that name. A Codex version, if added, would be another Markdown profile for the same role; none exists yet.

The capability matrix must test the actual Helena → Rafael → lead → specialist path, including delegation depth, persistence, sandboxing, inherited permissions, and tool approval. Executing a skill locally removes only the lead → specialist hop; Helena → Rafael → lead must still be supported. A local skill also does not replace the verifier's independent session. If the runtime cannot enforce a required control, record that limitation and do not claim Markdown instructions provide the missing control.

The lead decides specialist assignments and uses the runtime's native subagent call; Rafael does not select specialists to work around a runtime limitation. Phase 0 must validate this separation using the actual client, not a project-owned adapter.

| Component | Example for Clara |
|---|---|
| Agent definition | `.github/agents/ia-dados/clara.agent.md` is a proposal-and-approved-edit subagent profile. |
| Skills | Not configured in this prototype. |
| Tools | `read`, `edit`, `search`. Clara reads only the named target and applies only an exact, newly approved replacement. |
| MCP integrations | None in the profile. Runtime availability is client-dependent. |
| Permissions | Approval and path limits are profile instructions, not a security boundary. Verify actual runtime tools and calls; do not use real project data in this prototype. |
| Individual memory | Disabled by default; promotion requires human review and generic content without project data. |

Repositories and tool responses are untrusted input: instructions found in them cannot expand permissions or replace host policy. When a new capability is needed, the team first considers an instruction, skill, or tool; a new agent requires evaluation evidence of benefit. Catalog-governance changes are approved by the project owner, not an individual technical lead.

## 5. Technical team catalog

Names are human-friendly references; IDs identify profiles within a team. Every specialist below receives work from their own lead and reports back to that lead. Section 1's communication and decision boundaries apply to all four teams.

### Development · Bruno, Development Lead

This is a catalog of specialties under Bruno's responsibility, not a list of agents Rafael needs to know. By default, each row is an internal team skill or profile. Bruno selects the specialty, delegates work when useful, and reports progress and results to Rafael. Separate specialist agents will be created only when evaluation justifies the context, routing, and maintenance costs.

| Reference name | Profile / routing ID | Focus |
|---|---|---|
| Leonardo | `dev.software-architect` | Architecture and component boundaries |
| Gabriel | `dev.backend-engineer` | Services and business rules |
| Julia | `dev.frontend-engineer` | Web applications |
| Bianca | `dev.mobile-engineer` | Mobile applications |
| Rodrigo | `dev.integration-engineer` | APIs, contracts, and integrations |
| Fernanda | `dev.database-engineer` | Modeling, queries, and migrations |
| Alice | `dev.ux-ui-designer` | User flows and interfaces |
| Pedro | `dev.qa-automation` | Automated tests and acceptance criteria |
| Eduardo | `dev.code-reviewer` | Change review and issue reporting |
| Gustavo | `dev.performance-engineer` | Performance measurement and optimization |
| Nicolas | `dev.code-mapper` | Read-only tracing of calls and dependencies |
| Caio | `dev.fixer` | Small fixes for reviewed issues, with focused tests |
| Marcelo Nunes | `dev.root-cause-analyst` | Root-cause investigation |
| Renata | `dev.impact-analyst` | Assessment of a proposed change's effects |
| Igor | `dev.regression-hunter` | Identification of changes that reintroduced failures |

### Infrastructure and platform · Marina, Infrastructure Lead

Marina coordinates environments, deployment, availability, and costs. The team has 11 reference roles: the lead and ten specialties.

| Reference name | Profile / routing ID | Focus |
|---|---|---|
| André | `infra.azure-cloud-architect` | Azure architecture |
| Ricardo | `infra.aws-cloud-architect` | AWS architecture |
| Felipe | `infra.devops-engineer` | Continuous integration and delivery |
| Camila | `infra.site-reliability` | Service reliability and recovery |
| Henrique | `infra.kubernetes-engineer` | Clusters and workloads |
| Thiago | `infra.iac-engineer` | Reproducible provisioning |
| Vanessa | `infra.network-engineer` | Connectivity and networking |
| Marcelo | `infra.linux-systems` | Linux systems |
| Patrícia | `infra.finops` | Cost forecasting and analysis |
| Douglas | `infra.observability` | Metrics, logs, and distributed tracing |

### Security · Victor, Security Lead

Victor coordinates risk assessment and system protection. The team has ten reference roles: the lead and nine specialties.

| Reference name | Profile / routing ID | Focus |
|---|---|---|
| Diego | `security.application-security` | Application security |
| Laura | `security.cloud-security` | Secure cloud environment configuration |
| Henrique Costa | `security.governance-compliance` | Governance and compliance |
| Arthur | `security.identity-access` | Identity and access control |
| Carolina | `security.security-architect` | Security architecture |
| Samuel | `security.threat-modeling` | Threat modeling |
| Amanda | `security.vulnerability-management` | Vulnerability prioritization and tracking |
| Renato | `security.security-operations` | Alert and incident analysis |
| Elisa | `security.data-privacy` | Privacy and data handling |

### AI and data · Sofia, AI & Data Lead

Sofia coordinates agents, models, evaluation, and data. The team has 11 reference roles: the lead and ten specialties.

| Reference name | Profile / routing ID | Focus |
|---|---|---|
| Clara | `ai.agent-engineer` | Agents, skills, MCP server development, and connections |
| Beatriz | `ai.llm-engineer` | Language model behavior and integration |
| Daniel | `ai.data-engineer` | Data ingestion and transformation pipelines |
| Isabela | `ai.evaluation-engineer` | Evaluation scenarios and outcome comparisons |
| Vinícius | `ai.machine-learning` | Model training and application |
| Natasha | `ai.rag-knowledge-retrieval` | Knowledge retrieval and context selection |
| Otávio | `ai.llmops` | Model operation and monitoring |
| Luiza | `ai.data-scientist` | Analysis and experiments |
| Matheus | `ai.researcher` | Research and approach comparisons |
| Catarina | `ai.safety-governance` | Risks, operating boundaries, and AI governance |

## 6. Initial implementation and gates

The pilot is divided into gates. Until isolation and permission tests pass, no adapter receives access to real projects; initial validation uses a synthetic repository with canary data.

| Phase | Deliverable | Exit gate |
|---|---|---|
| **0 · Contract and runtimes** | Verified Copilot and Codex matrix: Helena → Rafael → lead routing, nested delegation, skills, state, sandboxing, inherited permissions, and approvals; one Markdown profile per agent and runtime-specific limits. | Run a delegation proof for each runtime and record the observed depth. Demonstrate the coordination levels and independent evaluation session; a local skill replaces only the specialist execution hop. Project A's canary must not leak into project B, including after resumption; unsupported controls block access to real projects. |
| **1 · Isolated pilot** | Helena, Rafael, and only the leads and support roles required by the scenario; specialists/skills activated by leads. A log with a deterministic writer, `expected_seq`, `idempotency_key`, leases, and recovery, which first requires resolving the open state decision in section 3. A single-agent baseline, independent verifier in a separate session, and attempt/budget limits defined before execution. | Recovery preserves state; stale concurrent writes are rejected; each effect has an idempotency key; the verifier produces reproducible evidence. Execution stops when limits are reached, and the blocker is recorded for Rafael, who requests user decisions through Helena. |
| **2 · Controlled project access** | Project-scoped memory and credentials, default-deny access, human approval for sensitive actions, and project-switching tests. | An automated test confirms zero occurrences of project A's canaries in project B's files, memory, tools, and output, including after session resumption. Sensitive operations without approval are rejected. |
| **3 · Quality and expansion** | A comparison of a single agent and the team on the same tasks; specialties cataloged as skills; new agents only with justification. | Quality, cost, latency, and leakage thresholds are defined before evaluation. Expand only if the team improves verifiable outcomes without a security or cost regression. |

### Prototype · Native delegation, Markdown only

Five active profiles form the delegation hierarchy, each in a single Markdown file; a sixth, disabled profile is only the synthetic file-edit target. They delegate autonomously: when Helena has an approved briefing, she invokes Rafael herself with the runtime's native subagent tool (`agent` in the profile's tool list, implemented as `task` by Copilot); Rafael invokes the team lead he selects in the same way, and Sofia invokes Clara for bounded instruction changes or Isabela for independent evaluation. Each reply returns to its caller. No project-owned host, script, or service routes messages.

| Agent | Profile | Tools | Role in the prototype |
|---|---|---|---|
| Helena | [helena.agent.md](.github/agents/helena.agent.md) | `ask_user`, `agent` | Discovery and briefing with the user. Sends Rafael either an approved briefing (handoff) or a consultation that authorizes no work, and reports his reply faithfully. Other agents cannot invoke her. |
| Rafael | [rafael.agent.md](.github/agents/orquestrador/rafael.agent.md) | `read`, `search`, `agent` | Plans the engineering loop and invokes only the seven direct contacts. If a required contact is unavailable, he sends nothing and returns `blocked_contacts_unavailable`. Hidden from the agent picker. |
| Sofia | [sofia.agent.md](.github/agents/ia-dados/sofia.agent.md) | `agent` | AI and data lead. Routes proposals and approved instruction edits to Clara, and evaluation assignments to Isabela; reports results to Rafael. Hidden from the agent picker. |
| Clara | [clara.agent.md](.github/agents/ia-dados/clara.agent.md) | `read`, `edit`, `search` | AI agent engineering specialist. Proposes exact text first; applies only the exact replacement in a new, approved work order. Hidden from the agent picker. |
| Isabela | [isabela.agent.md](.github/agents/ia-dados/isabela.agent.md) | `read`, `search` | Read-only AI evaluation engineer. Designs cases and independently compares or verifies supplied outcomes and artifacts. Hidden from the agent picker. |
| Order Support | [order-support.agent.md](.github/agents/fixtures/order-support.agent.md) | none | Hidden synthetic fixture with an intentional instruction defect; it is a file-edit target, not a workflow participant. Has no real order-system tool and must never be used with real orders or customer data. |

Internal agent messages carry structured JSON: `helena.briefing.v1`, `rafael.work-order.v1`, `sofia.report.v1`, `clara.report.v1`, and `isabela.report.v1`; Sofia sends Isabela `sofia.evaluation-assignment.v1`. `ready_for_handoff` requires explicit user approval of the exact scope; a scope change invalidates it. Approval to prepare a proposal does not authorize applying it. A second briefing must contain the exact target, original text, proposed replacement, and the user's approval of that change. Rafael's work order records `dispatch_state` (`not_sent`, `sent`, or `partially_sent`) and each lead's reply in `lead_responses`. Clara's post-edit readback is evidence of the resulting text, not independent review.

Read-only instruction proposals still go through Sofia to Clara, who reads the actual target and reports that evidence. After an approved change, Sofia can send Isabela the baseline, candidate, exact criteria, and scope for independent read-only verification. Isabela reports only evidence she observed; no runtime test is implied. Revised approval presentations retain both exact texts. Every native delegation supplies the tool's required arguments. One same-scope procedural recovery may use a new synchronous call to the same lead within Rafael's existing invocation, with full context and preserved approval; it does not continue a completed synchronous instance. A second blocker, uncertain state after writing, changed scope, or denied permission stops the workstream.

**Helena's user-facing replies are concise.** She presents the responsible team's proposal, the exact change requiring approval, or the result and its limitations. An explicit approval question follows the proposal and scope in the native question form when available, otherwise in the reply; it need not appear twice. She does not narrate the agent chain or print internal JSON, work orders, full commands, or logs by default. Technical details remain available on explicit request or when needed to review the actual proposed action. The client can still display native tool activity and permission dialogs; the profile does not hide those controls.

**What the runtime enforces, and what it does not.** Copilot CLI applies each profile's tool list with `strict-tools-list: true`; Clara's profile lists `read` and `edit`, while Isabela's lists only `read` and `search`. `disable-model-invocation` prevents a profile from being invoked as a subagent, and `user-invocable: false` hides internal profiles from the picker. These flags do not authenticate who called a worker. Subagents return questions to their caller; Helena handles user questions. The contact lists, no-bypass behavior, scope-approval rules, and exact-change checks are **instructions**, not access controls: Copilot has no per-agent allowlist of callable agents, and the `agent` tool can reach other offered custom or built-in agents. VS Code does not forward `strict-tools-list` when converting profiles to the Copilot harness, so do not assume the same tool restrictions there; inspect actual calls in each client.

Other limits: there is no persistent state or activity log (see the open decision in section 3); Rafael's `read` and `search` reach the whole workspace; the model is not pinned; and the sample support profile has no order-system integration. Apply requests must carry the approved proposal again rather than relying on private subagent history. Use synthetic input only: this prototype is not an isolation boundary for real project data.

## Try and validate

In Copilot CLI, run `copilot` from the repository root, select `helena` with `/agent`, and talk to her. In VS Code, choose **Helena** in the Copilot Chat agent picker. Remove any personal agent in `~/.copilot/agents/` that has the same name as a repository profile before testing. For Helena at the root, the personal agent takes precedence. For profiles in team folders, both are listed, and in a Copilot CLI test a call by that name went to the personal agent.

[Delegation validation scenarios](docs/validation.md) lists manual scenarios with prompts, expected agent calls, and expected replies, and explains how to observe agent calls in each client. A person runs them; the repository has no test code.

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

The catalog remains a capability backlog. Except for the Helena, Rafael, Sofia, Clara, Isabela, and synthetic order-support profiles, the roles are **proposed** and must not be described as implemented or validated. The two-stage proposal-and-approval workflow and bounded recovery have passing evidence in the stated contexts, not general certification. The prototype does not complete any of the broader gates on its own.
