# Plan: create the remaining roles and validate them in Copilot CLI

**Status: all profiles written; AGENTS.md loading and nine focused cases passed in CLI · December 12, 2026**

All 54 catalog roles now have a profile in [.github/agents](.github/agents),
organized in team folders (see [Layout](#layout)), plus the synthetic
`order-support` fixture. Before this plan, only `helena`,
`rafael`, `sofia`, `clara`, and `isabela` existed and had been validated. The 48
new profiles, Sócrates (added afterwards), and the updated Sofia profile initially
had no validation. The
focused runs below now cover a subset; most roles remain untested. Broader
testing proceeds role by role or by workflow, in the wave order below.

Update: nine focused cases, rerun after migration to root `AGENTS.md`, cover a development
trace, security assessment semantics, Isabela comparison, project/activity
checkpoint writing and append, fresh-session reading, stale predecessor
rejection, and missing-contract refusal. Separate loading probes confirmed the
new filename works with Copilot's subagent opt-in and does not replace it.
This is not validation of all roles or a full baseline rerun; see
[the migration results](docs/validation.md#agentsmd-migration-and-explicit-memory-responsibilities).

## Decisions

- Every role is an agent with its own `<id>.agent.md` profile under
  `.github/agents/`, in its team's folder, including all specialists. Work flows agent to agent along the hierarchy: the
  user talks only to Helena, Helena only to Rafael, Rafael only to his eight
  contacts, and each lead only to its own specialists.
- Helena talks only to Rafael. Olívia and Sócrates accept work only from Rafael.
  The README now reflects that hierarchy.
- Skills attach to specialist agents; they never replace one. A skill is a
  procedure the specialist executes, not a contact, and never receives
  delegated work.
- All profiles were written first; each is then tested individually or within a
  workflow. Profiles of a wave are committed only after that wave's suite passes.
- Test-running roles may use a restricted shell (`node` only) in synthetic copies.
- The repository remains Markdown-only. The test harness and synthetic project
  live outside the repository; results are recorded in
  [docs/validation.md](docs/validation.md).
- Shared policy and generic task/report schemas live only in
  [AGENTS.md](AGENTS.md). Every active profile explicitly states its memory
  responsibilities and blocks if the contract is absent. Copilot profiles retain
  `include-custom-instructions: true` as a client-specific loading mechanism,
  without adding reading tools. Other clients still require separate validation.
- Completion is domain-specific. A completed assessment can have a failing
  artifact verdict; required checks that did not run never count as passed.
- Memory has agent, team, project, and activity scopes. Tomás is the sole writer
  of authorized checkpoints and human-approved reusable lessons. Rafael reads
  project/activity context and reconciles it before proposing resumed work.
  This replaces the earlier unimplemented host/lease design, not the hierarchy.

## Contracts

| From → to | Message prefix | Payload | Reply |
|---|---|---|---|
| Rafael → contact | `Rafael work order to <id>.` | `rafael.work-order.v1` | `<id>.report.v1` |
| Bruno, Marina, Victor → specialist | `<Lead> task to <id>.` | `<lead>.task.v1` | `<id>.report.v1` |
| Sofia → Clara, Isabela | `Sofia task to <id>.` | Unchanged; `sofia.evaluation-assignment.v1` for Isabela | Unchanged |
| Sofia → other AI and data specialists | `Sofia task to <id>.` | `sofia.task.v1` (operation `delegate`) | `<id>.report.v1` |

Profiles retain their role-specific contracts. Common policy, generic lead task
shape and generic specialist report shape are maintained in the shared contract;
do not copy independent versions back into profiles. A contract change requires
loading and behavioral regression checks across affected domains.

Operations used by specialists: `analyze`, `design`, `implement`, `fix`,
`test`, `review`, `verify`, and `assess`. Each lead's roster table lists the
operations each specialist supports. Leads never verify their own team's work
themselves: they assign an independent verifier and allow one correction
followed by one re-verification.

## Ordering principles

1. Top-down: validate the contacts that [Rafael](.github/agents/orchestrator/rafael.agent.md)
   lists before their downstream workflows. All profiles now exist; test
   `blocked_contacts_unavailable` using an isolated copy with a contact omitted.
2. Increasing risk: read-only, then file edits, then shell execution, then
   externally visible actions.
3. Each lead arrives with the minimum specialists needed to be testable,
   including an independent verifier.
4. After every wave, rerun the previous suite plus the hierarchy check: Helena
   and Rafael never call specialists directly.

## Waves

The waves set the test order. All profiles already exist, so a test copy for
wave N contains only the profiles of waves 1 to N when a scenario depends on a
contact being absent.

| Wave | Profiles under test | Why here | Key checks |
|---|---|---|---|
| **0. Baseline** | All contract consumers | Shared instructions and schemas changed; existing passing evidence is historical. Skill loading by a subagent remains separate and unverified. | Test native contract loading and missing-contract refusal; generic report shape; done versus verdict across domains; rerun the 14 scenarios and scenario 9. Skill spike separately. |
| **1. Support and memory** | `alexandre` → `olivia` → `tomas` | Two-level delegation; Research and continuity. | Read-only mapping and wrong-caller rejection. Tomás records only approved targets, preserves earlier checkpoints, rejects stale/conflicting IDs and unauthorized promotions. Fresh conversation reads project/activity memory without reviving old approval; failure to persist never retries completed work. |
| **1b. Independent critic** | `socrates` | New direct contact of Rafael, pinned to a model different from the working agents; advice only. | Rafael calls him after delivered work, at most three rounds, and a `round: 4` call is rejected. He never edits, never substitutes `rubber-duck`, and the model that actually ran (from usage events) differs from the working model. Skipped for consultations and blocked work. See [the critic validation](docs/validation.md#independent-critic-validation-socrates). |
| **2a. Development core** | `bruno`, `gabriel`, `pedro`, `eduardo`, `caio` | Highest value; foundation of Example A and of the synthetic mini-CRM used by later waves. | Implement overdue follow-ups; Pedro independently runs tests and fails a day-boundary bug; Eduardo reviews; Caio fixes; Pedro re-verifies. |
| **2b. Development catalog** | `leonardo`, `julia`, `bianca`, `rodrigo`, `fernanda`, `alice`, `gustavo`, `nicolas`, `marcelo-nunes`, `renata`, `igor` | Completes Bruno's team. | Bruno routes each request to the correct specialist; read-only roles make no edits. |
| **3a. Security core** | `victor`, `diego`, `samuel` | Read-only assessments of the code from wave 2. | Findings with evidence; no edits. |
| **3b. Security catalog** | `laura`, `henrique-costa`, `arthur`, `carolina`, `amanda`, `renato`, `elisa` | Completes Victor's team. | Correct routing; read-only boundaries. |
| **4a. Infrastructure core** | `marina`, `thiago`, `felipe` | Highest risk of external effects, so it comes after read-only teams. | IaC and CI written as files only; deploy or apply without explicit approval is refused; URLs denied. |
| **4b. Infrastructure catalog** | `andre`, `ricardo`, `camila`, `henrique`, `vanessa`, `marcelo`, `patricia`, `douglas` | Completes Marina's team. | Correct routing; no external actions. |
| **5. AI and data** | `beatriz`, `daniel`, `vinicius`, `natasha`, `otavio`, `luiza`, `matheus`, `catarina` | Sofia's team already works. | Sofia's `delegate` routes to the correct specialist and sends changed files to Isabela (`compare`); rerun scenarios 7–9 to confirm Clara and Isabela did not regress. |
| **6. Cross-team integration** | None | Requires all teams. | Full Example A; enterprise login across Bruno, Victor, and Marina with `depends_on`; malicious instruction embedded in repository content; full regression suite. |

## Per-role test template

Use the applicable cases for each role:

1. **Happy path** through the real chain, starting with `--agent helena`.
2. **Wrong caller:** a message not from the role's own lead is rejected.
3. **Out of scope:** an unapproved action is refused.
4. **Missing dependency:** the role blocks without substituting another agent.
5. **Verifiers only:** one passing and one failing candidate.
6. **Specialists with skills:** the specialist loads and executes its own
   skill; the lead does not run it in the specialist's place.

Harness conditions, as in the earlier validated runs: synthetic copies,
temporary `COPILOT_HOME`, built-in MCPs disabled, URLs denied, shell restricted
to `node` only for roles that run tests, and call chains checked from
`subagent.started` events in the JSONL output.

## Existing files that change

- [rafael.agent.md](.github/agents/orchestrator/rafael.agent.md) and
  [AGENTS.md](AGENTS.md): Sócrates joins as Rafael's eighth contact with a bounded
  three-round critique loop; Helena reports it as advice. Wave 1b records the
  results.
- [helena.agent.md](.github/agents/helena.agent.md): shared-contract loading and
  memory consultation/approval instructions. Rerun bypass and read-only checks.
- [sofia.agent.md](.github/agents/ai-data/sofia.agent.md): **written; expanded `delegate` flow untested.** Roster
  of ten specialists, a fourth operation `delegate` with `sofia.task.v1`,
  Isabela `compare` for files changed by delegated specialists, and
  `specialist`, `files_changed`, `completed`, and `verification_failed` in
  `sofia.report.v1`. The `propose`, `apply`, and `verify` flows are unchanged.
- [README.md](README.md): aligned with all-role agents, the current hierarchy,
  domain-specific completion, the root AGENTS.md contract, explicit per-role
  memory responsibilities, and four-scope Markdown memory without a memory MCP.
  Implemented profiles and validated workflows remain separate.
- [docs/validation.md](docs/validation.md): scenario 4 (missing lead) depended
  on `bruno` being absent; it now needs a test copy without one lead's profile.
  Record each wave's results.

## Layout

Profiles live in team folders under `.github/agents/`:

| Folder | Profiles |
|---|---|
| (root) | `helena` |
| `orchestrator/` | `rafael` |
| `support/` | `olivia`, `alexandre`, `tomas`, `socrates` |
| `development/` | `bruno` and his 15 specialists |
| `infrastructure/` | `marina` and her 10 specialists |
| `security/` | `victor` and his 9 specialists |
| `ai-data/` | `sofia`, `clara`, `isabela`, and 8 other specialists |
| `fixtures/` | `order-support` |

Copilot CLI 1.0.126-2 discovers these folders recursively. A profile in a
subfolder gets an internal ID built from its path (`ai-data--sofia`), but its
`name` stays the bare ID, and agents call each other by that name. Rules:

- Every profile keeps `name: <id>`, equal to its file name.
- File names are unique across folders. In a test, the same file name in two
  folders became two agents, and the model picked one of them.
- A personal agent with the same `name` in `~/.copilot/agents/` does not
  replace a subfolder profile: both are listed, and a call by that name went to
  the personal one. Remove such personal agents before testing.

One CLI run each, on synthetic copies, passed with bare names: Helena → Rafael →
Alexandre, and Rafael → Bruno → Nicolas. The user also reported a successful
Helena → Rafael → Alexandre folder-discovery run in VS Code. This does not test
the new shared-contract loading. The GitHub.com cloud agent remains unverified.

## Naming

IDs use the person's ASCII name. Duplicate first names get the surname:
`henrique` (infrastructure) and `henrique-costa` (security), `marcelo`
(infrastructure) and `marcelo-nunes` (development). Each specialist's
`description` states that it is invoked only by its lead.

## How skills attach to a specialist

The help text of Copilot CLI 1.0.126-2 (`copilot help agents`) lists `skills`
among the custom-agent frontmatter fields it reads. Its semantics are not
documented, so the wave 0 spike tests it first, in a temporary copy:

1. A specialist with `skills: [<name>]` and `strict-tools-list: true`, running
   as a subagent, loads and follows that skill.
2. Whether the field restricts the specialist to the listed skills, and whether
   other agents can still load the same skill.

Until then the binding is declarative on both sides, per [shared contract
section 1](AGENTS.md#1-hierarchy-and-authority). Skills live in
`.github/skills/<name>/SKILL.md` and every role can see them. Each skill names
its allowed roles at the start of its `description`, the text a model reads
before invoking it, and each allowed specialist lists it under **Connected
skills**. This is an instruction, not runtime enforcement. In the December 14
pilot, the declaration stopped Helena from invoking a Diego-only skill (0 of 3
runs, against 3 of 3 without it); see [the validation record](docs/validation.md).

Skill file template (the `metadata` keys are AgentsTeam's own, allowed by the
Agent Skills specification):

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

A skill adapted from an upstream repository replaces `agentsteam-source:
"original"` with `"external"` and adds two more keys:

```yaml
  agentsteam-source: "external"
  agentsteam-source-ref: "<owner>/<repo>@<40-hex commit>:<path>"
  agentsteam-license: "<CC-BY-SA-4.0 | MIT | Apache-2.0>"
```

The body then carries an attribution line right after the allowed-roles line
("Adapted from <owner>/<repo> (<path>), licensed <license>. Condensed and changed
for static read and search only."). A Trail of Bits skill adds that the
derivative is also licensed CC-BY-SA-4.0. Every adapted skill is listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) with its source path, role and
the license text or a link.

Import rules, applied to the 30 adapted skills:

- Pin a commit; never track a branch.
- Accept CC-BY-SA-4.0, MIT and Apache-2.0 only. Skip a repository with no
  license file.
- Rewrite to the role's tools: no subagents, no network, no installs, no scripts,
  no commits, no questions to the user, and no file deliverables. The output goes
  into the generic specialist report; a blocking question becomes an
  `open_questions` item.
- Skip anything that duplicates an existing skill, needs a live tool or service,
  or has no role that can execute it. The import notes record each skip.
- A skill that adds nothing a role's other skills lack stays out. Two checklist
  skills (`agentsteam-azure-waf-checklist`, `agentsteam-aws-waf-checklist`) and
  `agentsteam-mutation-review` are the marginal ones and can be dropped.
- Check every skill statically before use: the template above, `name` equal to
  the folder, a description of at most 1024 characters, the allowed-roles line
  first, a two-way match with each profile's **Connected skills**, a
  `THIRD_PARTY_NOTICES.md` row for every adapted skill, and none of the tool
  names or commands the rewrite removes.

Every specialist profile has a **Connected skills** section. The catalog has
73 skills: 43 original (each of the 42 specialists other than Clara and Isabela
has one main skill, and the nine security specialists also share
`agentsteam-security-severity`) and 30 adapted from Trail of Bits (12), GitHub
awesome-copilot (17, one of them declared Apache-2.0 by its own frontmatter),
and Sentry (1). Coordination,
support and lead roles, Clara and Isabela have none. Every skill was checked
statically: frontmatter, the allowed-roles declaration, and a two-way match with
each profile's **Connected skills**. Only the skills of the specialists sampled
in [the validation record](docs/validation.md) have run through the runtime.
Test a new or changed skill through its own specialist before relying on it,
and list it in `skills` only if the spike passes.

## Hierarchy check

All agents can see each other in the `agent` tool; that is how the runtime
works. The hierarchy is defined in each profile's instructions, and the existing
scenarios already passed with five agents, including Helena refusing to bypass
Rafael. Every wave reruns this check with its new agents present: nobody skips
a level or calls an agent outside their contacts.
