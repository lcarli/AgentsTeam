# Team catalog and pilot gates

[AgentsTeam](../README.md) / [Validation](validation.md)

[Extending a profile](#4-defining-and-extending-an-agent) ·
[Adding a skill](#adding-a-skill) · [Catalog](#5-technical-team-catalog) ·
[Gates](#6-initial-implementation-and-gates) · [Method and memory](method.md)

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
| <img src="../avatars/helena.png" width="48" height="48" alt=""><br>**Helena**<br>Chief of Staff | User and Rafael | Understands intent, clarifies choices, and gives Rafael an approved objective with constraints. Returns a consolidated response to the user. | Does not contact leads, support agents, or specialists directly, or replace Rafael in the engineering loop. |
| <img src="../avatars/rafael.png" width="48" height="48" alt=""><br>**Rafael**<br>Orchestrator | Helena; Olívia, Alexandre, Tomás, Sócrates, Bruno, Marina, Victor, and Sofia | Runs the engineering loop, integrates domain evidence, reads project memory, and closes every handoff that dispatched work with one Tomás record. | Does not select internal team specialties, implement work, or write memory himself. |
| <img src="../avatars/olivia.png" width="48" height="48" alt=""><br>**Olívia**<br>Product Discovery | Rafael | Questions, product hypotheses, alternatives, and criteria for the first useful deliverable. | Provides cross-cutting support, not implementation leadership. Questions return through Rafael and Helena. |
| <img src="../avatars/alexandre.png" width="48" height="48" alt=""><br>**Alexandre**<br>Project Discovery | Rafael | Maps existing projects, component relationships, evidence, and questions requiring investigation. | Provides cross-cutting reading and analysis; does not distribute implementation work between teams. |
| <img src="../avatars/tomas.png" width="48" height="48" alt=""><br>**Tomás**<br>Documentation & Knowledge | Rafael; reads authorized team artifacts | Documentation, interim journals, decision history, closing checkpoints and summaries, and promotion of human-approved cross-project lessons. | Sole memory writer, not a broker for the calls inside a handoff; cannot approve findings or write cross-project lessons without exact human approval. |
| <img src="../avatars/socrates.png" width="48" height="48" alt=""><br>**Sócrates**<br>Independent Critic | Rafael | Challenges delivered work on a different model than the working agents and suggests changes, in at most three rounds per handoff. | Read-only advice: not verification or approval. Does not edit, run commands, or contact anyone but Rafael. |
| <img src="../avatars/bruno.png" width="48" height="48" alt=""><br>**Bruno**<br>Development Lead | Rafael and development specialists | Decomposes development work, selects specialist agents, and organizes implementation, review, and testing. Returns evidence and blockers to Rafael. | Does not implement or verify work himself, replace the orchestrator, or contact other teams' specialists. |
| <img src="../avatars/marina.png" width="48" height="48" alt=""><br>**Marina**<br>Infrastructure Lead | Rafael and infrastructure specialists | Distributes platform, deployment, reliability, and cost work; returns results and risks to Rafael. | Does not grant permissions or authorize sensitive actions independently. |
| <img src="../avatars/victor.png" width="48" height="48" alt=""><br>**Victor**<br>Security Lead | Rafael and security specialists | Distributes risk, identity, privacy, and control assessments; returns findings and outstanding issues to Rafael. | A security assessment does not replace runtime controls or human approval. |
| <img src="../avatars/sofia.png" width="48" height="48" alt=""><br>**Sofia**<br>AI & Data Lead | Rafael and AI/data specialists | Distributes agent, model, and data work; assigns independent implementation and evaluation, and returns evidence to Rafael. | Does not govern the entire catalog or take over development outside her assigned workstream. |
| <img src="../avatars/isabela.png" width="48" height="48" alt=""><br>**Isabela**<br>Evaluation Engineer | Sofia | Designs evaluation cases and independently compares or verifies bounded agent outcomes against explicit criteria. | Read-only; does not implement, execute runtime tests, contact users, or rely on implementer self-report as independent evidence. |

**Rafael's eight points of contact** are Olívia, Alexandre, Tomás, Sócrates, and the four team leads. The full catalog is a reference for the reader: at runtime, Rafael receives the capabilities and contracts of those eight contacts, not the catalog of 44 specialists. Each lead receives their own team's catalog.

Every lead can adjust internal work within the assigned objective and limits. Cross-team dependencies, scope changes, and blockers beyond those limits return to Rafael. Only he coordinates workstreams across teams; when a user decision is needed, he asks Helena to intervene.

A **specialist** receives a bounded task from the lead and returns changes, evidence, and outstanding issues to that lead. Specialists do not approach the user, independently engage another team, or approve their own deliverables. A **skill** is a procedure executed by the specialist, not another contact. Switching skills in the same session is not independent verification; that requires another agent in a separate task.

## 4. Defining and extending an agent

Every role has one `<id>.agent.md` profile describing its mission, contacts, tools,
and specialized behavior. Shared rules and generic schemas are referenced from
the [central contract](../AGENTS.md), not independently copied.
All profiles live in one flat folder,
[com.github.copilot/agents](../com.github.copilot/agents), because Copilot does not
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
[skills](../skills) has 73 skills for the 42 specialists other than
Clara and Isabela: 43 original and 30 adapted from public repositories
(Trail of Bits, GitHub awesome-copilot, Sentry), each listed with its pinned
source and license in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md). Every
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
[the validation record](validation.md). Copilot CLI 1.0.126-2 also lists a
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
adapted skill has an entry in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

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

[Shared contract section 3](../AGENTS.md#3-definition-of-done)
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
| <img src="../avatars/leonardo.png" width="40" height="40" alt="" align="middle"> **Leonardo** | `dev.software-architect` | Architecture and component boundaries |
| <img src="../avatars/gabriel.png" width="40" height="40" alt="" align="middle"> **Gabriel** | `dev.backend-engineer` | Services and business rules |
| <img src="../avatars/julia.png" width="40" height="40" alt="" align="middle"> **Julia** | `dev.frontend-engineer` | Web applications |
| <img src="../avatars/bianca.png" width="40" height="40" alt="" align="middle"> **Bianca** | `dev.mobile-engineer` | Mobile applications |
| <img src="../avatars/rodrigo.png" width="40" height="40" alt="" align="middle"> **Rodrigo** | `dev.integration-engineer` | APIs, contracts, and integrations |
| <img src="../avatars/fernanda.png" width="40" height="40" alt="" align="middle"> **Fernanda** | `dev.database-engineer` | Modeling, queries, and migrations |
| <img src="../avatars/alice.png" width="40" height="40" alt="" align="middle"> **Alice** | `dev.ux-ui-designer` | User flows and interfaces |
| <img src="../avatars/pedro.png" width="40" height="40" alt="" align="middle"> **Pedro** | `dev.qa-automation` | Automated tests, acceptance criteria, and rendered browser verification |
| <img src="../avatars/eduardo.png" width="40" height="40" alt="" align="middle"> **Eduardo** | `dev.code-reviewer` | Change review and issue reporting |
| <img src="../avatars/gustavo.png" width="40" height="40" alt="" align="middle"> **Gustavo** | `dev.performance-engineer` | Performance measurement and optimization |
| <img src="../avatars/nicolas.png" width="40" height="40" alt="" align="middle"> **Nicolas** | `dev.code-mapper` | Read-only tracing of calls and dependencies |
| <img src="../avatars/caio.png" width="40" height="40" alt="" align="middle"> **Caio** | `dev.fixer` | Small fixes for reviewed issues, with focused tests |
| <img src="../avatars/marcelo-nunes.png" width="40" height="40" alt="" align="middle"> **Marcelo Nunes** | `dev.root-cause-analyst` | Root-cause investigation |
| <img src="../avatars/renata.png" width="40" height="40" alt="" align="middle"> **Renata** | `dev.impact-analyst` | Assessment of a proposed change's effects |
| <img src="../avatars/igor.png" width="40" height="40" alt="" align="middle"> **Igor** | `dev.regression-hunter` | Identification of changes that reintroduced failures |

### Infrastructure and platform · Marina, Infrastructure Lead

Marina coordinates environments, deployment, availability, and costs. The team has 11 reference roles: the lead and ten specialties.

| Reference name | Profile / routing ID | Focus |
|---|---|---|
| <img src="../avatars/andre.png" width="40" height="40" alt="" align="middle"> **André** | `infra.azure-cloud-architect` | Azure architecture |
| <img src="../avatars/ricardo.png" width="40" height="40" alt="" align="middle"> **Ricardo** | `infra.aws-cloud-architect` | AWS architecture |
| <img src="../avatars/felipe.png" width="40" height="40" alt="" align="middle"> **Felipe** | `infra.devops-engineer` | Continuous integration and delivery |
| <img src="../avatars/camila.png" width="40" height="40" alt="" align="middle"> **Camila** | `infra.site-reliability` | Service reliability and recovery |
| <img src="../avatars/henrique.png" width="40" height="40" alt="" align="middle"> **Henrique** | `infra.kubernetes-engineer` | Clusters and workloads |
| <img src="../avatars/thiago.png" width="40" height="40" alt="" align="middle"> **Thiago** | `infra.iac-engineer` | Reproducible provisioning |
| <img src="../avatars/vanessa.png" width="40" height="40" alt="" align="middle"> **Vanessa** | `infra.network-engineer` | Connectivity and networking |
| <img src="../avatars/marcelo.png" width="40" height="40" alt="" align="middle"> **Marcelo** | `infra.linux-systems` | Linux systems |
| <img src="../avatars/patricia.png" width="40" height="40" alt="" align="middle"> **Patrícia** | `infra.finops` | Cost forecasting and analysis |
| <img src="../avatars/douglas.png" width="40" height="40" alt="" align="middle"> **Douglas** | `infra.observability` | Metrics, logs, and distributed tracing |

### Security · Victor, Security Lead

Victor coordinates risk assessment and system protection. The team has ten reference roles: the lead and nine specialties.

| Reference name | Profile / routing ID | Focus |
|---|---|---|
| <img src="../avatars/diego.png" width="40" height="40" alt="" align="middle"> **Diego** | `security.application-security` | Application security |
| <img src="../avatars/laura.png" width="40" height="40" alt="" align="middle"> **Laura** | `security.cloud-security` | Secure cloud environment configuration |
| <img src="../avatars/henrique-costa.png" width="40" height="40" alt="" align="middle"> **Henrique Costa** | `security.governance-compliance` | Governance and compliance |
| <img src="../avatars/arthur.png" width="40" height="40" alt="" align="middle"> **Arthur** | `security.identity-access` | Identity and access control |
| <img src="../avatars/carolina.png" width="40" height="40" alt="" align="middle"> **Carolina** | `security.security-architect` | Security architecture |
| <img src="../avatars/samuel.png" width="40" height="40" alt="" align="middle"> **Samuel** | `security.threat-modeling` | Threat modeling |
| <img src="../avatars/amanda.png" width="40" height="40" alt="" align="middle"> **Amanda** | `security.vulnerability-management` | Vulnerability prioritization and tracking |
| <img src="../avatars/renato.png" width="40" height="40" alt="" align="middle"> **Renato** | `security.security-operations` | Alert and incident analysis |
| <img src="../avatars/elisa.png" width="40" height="40" alt="" align="middle"> **Elisa** | `security.data-privacy` | Privacy and data handling |

### AI and data · Sofia, AI & Data Lead

Sofia coordinates agents, models, evaluation, and data. The team has 11 reference roles: the lead and ten specialties.

| Reference name | Profile / routing ID | Focus |
|---|---|---|
| <img src="../avatars/clara.png" width="40" height="40" alt="" align="middle"> **Clara** | `ai.agent-engineer` | Agents, skills, MCP server development, and connections |
| <img src="../avatars/beatriz.png" width="40" height="40" alt="" align="middle"> **Beatriz** | `ai.llm-engineer` | Language model behavior and integration |
| <img src="../avatars/daniel.png" width="40" height="40" alt="" align="middle"> **Daniel** | `ai.data-engineer` | Data ingestion and transformation pipelines |
| <img src="../avatars/isabela.png" width="40" height="40" alt="" align="middle"> **Isabela** | `ai.evaluation-engineer` | Evaluation scenarios and outcome comparisons |
| <img src="../avatars/vinicius.png" width="40" height="40" alt="" align="middle"> **Vinícius** | `ai.machine-learning` | Model training and application |
| <img src="../avatars/natasha.png" width="40" height="40" alt="" align="middle"> **Natasha** | `ai.rag-knowledge-retrieval` | Knowledge retrieval and context selection |
| <img src="../avatars/otavio.png" width="40" height="40" alt="" align="middle"> **Otávio** | `ai.llmops` | Model operation and monitoring |
| <img src="../avatars/luiza.png" width="40" height="40" alt="" align="middle"> **Luiza** | `ai.data-scientist` | Analysis and experiments |
| <img src="../avatars/matheus.png" width="40" height="40" alt="" align="middle"> **Matheus** | `ai.researcher` | Research and approach comparisons |
| <img src="../avatars/catarina.png" width="40" height="40" alt="" align="middle"> **Catarina** | `ai.safety-governance` | Risks, operating boundaries, and AI governance |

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
| Helena | [helena.agent.md](../com.github.copilot/agents/helena.agent.md) | `ask_user`, `agent`, `browser/openBrowserPage` | Discovery and briefing with the user. A clear direct request authorizes its exact bounded work; she asks only for material missing decisions or reserved human approvals. Opens the optional Kanban preview and reports Rafael's reply faithfully. Other agents cannot invoke her. |
| Rafael | [rafael.agent.md](../com.github.copilot/agents/rafael.agent.md) | `read`, `search`, `agent`, `read_agent` | Plans numbered deliveries, coordinates dependencies and collects results from his eight direct contacts. Missing contacts block only affected branches; `blocked_contacts_unavailable` means none can run. Hidden from the agent picker. |
| Sócrates | [socrates.agent.md](../com.github.copilot/agents/socrates.agent.md) | `read`, `search` | Independent critic, added after the validated core. His profile pins a model different from the working agents. Reviews delivered work for Rafael in at most three rounds and returns advice only. Rafael resolves findings within scope; Helena involves the user only when a reserved decision is required. Hidden from the agent picker. |
| Sofia | [sofia.agent.md](../com.github.copilot/agents/sofia.agent.md) | `agent` | AI and data lead. Routes proposals and approved instruction edits to Clara, and evaluation assignments to Isabela; reports results to Rafael. Hidden from the agent picker. |
| Clara | [clara.agent.md](../com.github.copilot/agents/clara.agent.md) | `read`, `edit`, `search` | AI agent engineering specialist. Proposes exact text first; applies only the exact replacement in a new, approved work order. Hidden from the agent picker. |
| Isabela | [isabela.agent.md](../com.github.copilot/agents/isabela.agent.md) | `read`, `search` | Read-only AI evaluation engineer. Designs cases and independently compares or verifies supplied outcomes and artifacts. Hidden from the agent picker. |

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

Other limits: memory uses the explicit [single-writer procedure](method.md#3-memory-and-documentation),
not a transactional state service; Rafael's tools can reach the workspace; only
Sócrates pins a model (`model:` in his profile) and every other profile runs on
the runtime's default.
Apply requests carry the approved proposal again rather than relying on private
history. Use synthetic input only: this prototype is not an isolation boundary.

## Try and validate

Install the plugin as described in [Install](installation.md), then start
`copilot --agent agentsteam:helena` in a project, or choose **Helena** in the
VS Code Chat agent picker. Prefer a clean test profile without personal agents
that have the same names as AgentsTeam profiles; in an earlier
Copilot CLI test, a call by that name went to the personal agent.

The plugin supplies the contract from [AGENTS.md](../AGENTS.md); do not copy the
profiles or the contract into a project. If a project's own `AGENTS.md` already
contains the entire matching contract, the hook skips injection; the ID
alone does not suffice. Integrate such a copy only with explicit approval, and never overwrite
the project's rules or introduce conflicting copies.

`AGENTS.md` is the client-neutral contract entry point, not a guarantee of
identical loading across clients. The `.agent.md` profiles, their tool names,
the hooks, and `include-custom-instructions` are still Copilot configuration.
Other clients need compatible profile/loading configuration and their own tests.
A link alone does not load the contract. Missing contract context must block
work, not prompt agents to reconstruct it from task data. No memory MCP or
service is required. The results below predate the plugin and were recorded
with the profiles in `.github/agents`; see
[the plugin validation](validation.md#agent-plugin-packaging) for the
packaged form.

**AGENTS.md migration, Copilot CLI 1.0.126-2:** the root contract reached a
tool-free child without the old instruction file or caller-relayed policy text.
Removing the child's opt-in returned `MISSING`, so the setting remains.
All nine focused delegation, evaluation, memory, and refusal cases passed again,
and all 53 roles then active stated their memory responsibilities without tool changes.
See [the migration results](validation.md#agentsmd-migration-and-explicit-memory-responsibilities).

[Delegation validation scenarios](validation.md) lists manual scenarios with prompts, expected agent calls, and expected replies, and explains how to observe agent calls in each client. The [automated tests](../tests) exercise plugin behavior with synthetic inputs, not live delegation.

**Recorded result, Copilot CLI 1.0.125-5, December 11, 2026:** all six scenarios matched their expectations, one run each, with default subagent settings. Helena delivered a consultation and an approved briefing to Rafael; Rafael delegated to Sofia and returned her acknowledgment; a plan that needed the unavailable `bruno` was blocked without any lead call; Helena refused to bypass Rafael; and a vague idea produced one discovery question and no delegation.

**Recorded result, VS Code 1.150.0 with the Copilot harness, December 11, 2026:** the earlier profile revision was exercised through six Chat scenarios. Its native Helena → Rafael → Sofia → Rafael → Helena exchange succeeded; five scenarios matched, while the bypass request caused an unintended consultation to Rafael. That observation motivated the current explicit no-bypass rule. The revised bypass test then passed: Helena refused a direct request to contact Sofia and stated that no message was sent. The first Clara-chain attempt stopped at Sofia because the dispatch lacked the explicit work-order contract she requires; Rafael's dispatch instruction was corrected, and a retry returned Sofia's report containing Clara's acknowledgment-only receipt. The runtime showed three subagents active during the retry. These are single-run results for an earlier profile revision, and the nested reply is reported through Sofia and Rafael rather than independently verified. Additional skill tools and an unavailable-marketplace warning were observed, so this is not a strict tool-confinement proof; see [the validation record](validation.md).

**Initial autonomous CLI battery, December 11, 2026: 9 PASS, 4 FAIL, 1 BLOCKED.** Exact application and several stop conditions passed, but recovery used an unsupported synchronous-agent continuation, some handoffs omitted a required tool argument, and proposal routing/reading/presentation were inconsistent. The second-blocker branch was not reached. See [the original results](validation.md#autonomous-cli-regression-and-controlled-recovery-battery).

**After corrections: all 14 scenarios have passing evidence in a context-specific CLI/ACP matrix.** Thirteen passed in programmatic CLI; discovery passed with the same prompt and profiles over native interactive ACP. The full programmatic-only suite remains **13 PASS, 1 FAIL**, because its discovery response omitted the question. Recovery now completes an exact edit, and two actual blockers stop without a third attempt. All runs used synthetic copies. This is not a uniformly passing `-p` suite or a repeated-run reliability proof. In VS Code, the initial proposal omitted the approval question. A later user-supplied capture shows an explicit question in a native form after the proposal and scope, passing that presentation check. The user accepted this format, and the temporary text-only restriction was removed. The clipped capture does not certify every scenario 7 assertion. The approved edit passed in the earlier run. See [the UI result](validation.md#latest-corrected-profiles-vs-code-ui-proposal-and-approved-edit) and [the CLI/ACP retest](validation.md#corrected-profiles-full-retest-and-interactive-discovery).

### Initial Phase 0 evidence

These observations describe the environment used for the proof, not a general certification of the products.

**Status: partial; gate not passed.** Three-level delegation, exact approved edits, bounded recovery, and stopping after a second blocker now have recorded successful runs without a subagent-depth override. The corrected-profile matrix covers all 14 scenarios using programmatic CLI plus interactive ACP for discovery; the programmatic-only discovery failure remains recorded. Scenario 9 has one successful CLI run and one successful VS Code UI run on synthetic candidates: the exact replacement passed and an extra out-of-scope change failed, as expected. These single static comparisons do not establish repeated reliability or verification of a real change. In VS Code, an approved edit succeeded, and later user-supplied evidence confirms the explicit approval question after the proposal in a native form. This closes that presentation issue, not the full UI validation gate. Codex, default depth beyond the tested three levels, strict tool confinement in VS Code, repeated verifier coverage, and cross-project isolation remain unverified; real projects remain blocked. See the [Isabela validation record](validation.md#copilot-cli-10126-0-isabela-synthetic-verification).

| Runtime | Evidence | Still unverified |
|---|---|---|
| GitHub Copilot CLI, no subagent-depth override | Corrected profiles on 1.0.126-0: 13 programmatic cases plus interactive ACP discovery passed; includes three-level exact edits, recovery and two returned blockers. A separate one-run synthetic evaluation passed through Isabela, with the expected candidate-specific pass and fail. Built-in MCPs were disabled. See [the full retest](validation.md#corrected-profiles-full-retest-and-interactive-discovery) and [Isabela's run](validation.md#copilot-cli-10126-0-isabela-synthetic-verification). | Programmatic-only discovery omitted its question. Repeated-run consistency, verification of real changes, full contract conformance, adversarial resistance, and equivalence with VS Code UI remain unverified. |
| VS Code Chat UI | Earlier revisions: six UI scenarios, a revised bypass refusal, a three-level acknowledgment, and proposal/apply runs. The initial scenario 7 question was missing. A later user-supplied capture passes the approval-presentation check: an explicit native-form question follows the proposal and scope. The approved edit and separate scenario 9 synthetic comparison passed their stated checks. See [the latest UI record](validation.md#latest-corrected-profiles-vs-code-ui-proposal-and-approved-edit) and [Isabela's UI run](validation.md#vs-code-chat-ui-isabela-synthetic-verification). | Full scenario 7 fidelity from the latest clipped capture, full UI scenario matrix, repeated-run consistency, strict tool confinement (extra skill loads and an unavailable-marketplace warning were observed), broader file-scope enforcement, form submission/resumption, repeated independent-verifier runs, and project isolation. |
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
