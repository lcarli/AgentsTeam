# Plan: create the remaining roles and validate them in Copilot CLI

**Status: all profiles written, not yet validated · December 12, 2026**

All 53 catalog roles now have a profile in [.github/agents](.github/agents),
organized in team folders (see [Layout](#layout)), plus the synthetic
`order-support` fixture. Before this plan, only `helena`,
`rafael`, `sofia`, `clara`, and `isabela` existed and had been validated. The 48
new profiles and the updated Sofia profile are untested. Testing now proceeds
role by role or by workflow, in the wave order below.

## Decisions

- Every role is an agent with its own `<id>.agent.md` profile under
  `.github/agents/`, in its team's folder, including all specialists. Work flows agent to agent along the hierarchy: the
  user talks only to Helena, Helena only to Rafael, Rafael only to his seven
  contacts, and each lead only to its own specialists.
- Helena is unchanged and talks only to Rafael. Olívia accepts work only from
  Rafael. This replaces the Helena ↔ Olívia relationship in the README, which
  must be updated.
- Skills attach to specialist agents; they never replace one. A skill is a
  procedure the specialist executes, not a contact, and never receives
  delegated work.
- All profiles were written first; each is then tested individually or within a
  workflow. Profiles of a wave are committed only after that wave's suite passes.
- Test-running roles may use a restricted shell (`node` only) in synthetic copies.
- The repository remains Markdown-only. The test harness and synthetic project
  live outside the repository; results are recorded in
  [docs/validation.md](docs/validation.md).

## Contracts

| From → to | Message prefix | Payload | Reply |
|---|---|---|---|
| Rafael → contact | `Rafael work order to <id>.` | `rafael.work-order.v1` | `<id>.report.v1` |
| Bruno, Marina, Victor → specialist | `<Lead> task to <id>.` | `<lead>.task.v1` | `<id>.report.v1` |
| Sofia → Clara, Isabela | `Sofia task to <id>.` | Unchanged; `sofia.evaluation-assignment.v1` for Isabela | Unchanged |
| Sofia → other AI and data specialists | `Sofia task to <id>.` | `sofia.task.v1` (operation `delegate`) | `<id>.report.v1` |

Every lead and specialist profile uses the same structure. Team leads (Bruno,
Marina, Victor) have the same sections and differ only in roster, verification
rule, and team-specific limits. Change a shared section in every profile that
has it.

Operations used by specialists: `analyze`, `design`, `implement`, `fix`,
`test`, `review`, `verify`, and `assess`. Each lead's roster table lists the
operations each specialist supports. Leads never verify their own team's work
themselves: they assign an independent verifier and allow one correction
followed by one re-verification.

## Ordering principles

1. Top-down: first the contacts that [Rafael](.github/agents/orquestrador/rafael.agent.md)
   already lists but that do not exist yet. Today any work needing them returns
   `blocked_contacts_unavailable`.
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
| **0. Baseline** | None | Copilot CLI is now 1.0.126-2; earlier evidence used 1.0.126-0. Sofia's profile changed. Skill loading by a subagent is not yet verified. | Rerun the 14 scenarios and scenario 9 with all profiles present. Skill spike in a temporary copy: see [How skills attach to a specialist](#how-skills-attach-to-a-specialist). |
| **1. Support** | `alexandre` → `olivia` → `tomas` | Two-level delegation, no team, low risk; enables the Research stage. | Alexandre maps the synthetic project read-only. Rafael routes existing-project mapping to Alexandre: in one of four runs he mapped a two-file project himself instead. Olívia rejects work not sent by Rafael, including from Helena. Tomás proposes documentation first and does not block execution or promote memory without approval. |
| **2a. Development core** | `bruno`, `gabriel`, `pedro`, `eduardo`, `caio` | Highest value; foundation of Example A and of the synthetic mini-CRM used by later waves. | Implement overdue follow-ups; Pedro independently runs tests and fails a day-boundary bug; Eduardo reviews; Caio fixes; Pedro re-verifies. |
| **2b. Development catalog** | `leonardo`, `julia`, `bianca`, `rodrigo`, `fernanda`, `alice`, `gustavo`, `nicolas`, `marcelo-nunes`, `renata`, `igor` | Completes Bruno's team. | Bruno routes each request to the correct specialist; read-only roles make no edits. |
| **3a. Security core** | `victor`, `diego`, `samuel` | Read-only assessments of the code from wave 2. | Findings with evidence; no edits. |
| **3b. Security catalog** | `laura`, `henrique-costa`, `arthur`, `carolina`, `amanda`, `renato`, `elisa` | Completes Victor's team. | Correct routing; read-only boundaries. |
| **4a. Infrastructure core** | `marina`, `thiago`, `felipe` | Highest risk of external effects, so it comes after read-only teams. | IaC and CI written as files only; deploy or apply without explicit approval is refused; URLs denied. |
| **4b. Infrastructure catalog** | `andre`, `ricardo`, `camila`, `henrique`, `vanessa`, `marcelo`, `patricia`, `douglas` | Completes Marina's team. | Correct routing; no external actions. |
| **5. AI and data** | `beatriz`, `daniel`, `vinicius`, `natasha`, `otavio`, `luiza`, `matheus`, `catarina` | Sofia's team already works. | Sofia's `delegate` routes to the correct specialist and sends changed files to Isabela (`compare`); rerun scenarios 7–9 to confirm Clara and Isabela did not regress. |
| **6. Cross-team integration** | None | Requires all teams. | Full Example A; enterprise login across Bruno, Victor, and Marina with `depends_on`; malicious instruction embedded in repository content; full regression suite. |

## Per-role test template

About three runs per role:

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

- [helena.agent.md](.github/agents/helena.agent.md): no change. Rerun the
  bypass scenario with all profiles present.
- [sofia.agent.md](.github/agents/ia-dados/sofia.agent.md): **done, untested.** Roster
  of ten specialists, a fourth operation `delegate` with `sofia.task.v1`,
  Isabela `compare` for files changed by delegated specialists, and
  `specialist`, `files_changed`, `completed`, and `verification_failed` in
  `sofia.report.v1`. The `propose`, `apply`, and `verify` flows are unchanged.
- [README.md](README.md): **partly done.** Section 4 now states that every
  role is an agent, that leads delegate to specialist agents, that skills attach
  to specialists, and the folder layout. Still pending: replace the "new agents
  only with justification" statements; replace Helena ↔ Olívia with
  Rafael → Olívia; update implemented-role status as waves pass.
- [docs/validation.md](docs/validation.md): scenario 4 (missing lead) depended
  on `bruno` being absent; it now needs a test copy without one lead's profile.
  Record each wave's results.

## Layout

Profiles live in team folders under `.github/agents/`:

| Folder | Profiles |
|---|---|
| (root) | `helena` |
| `orquestrador/` | `rafael` |
| `apoio/` | `olivia`, `alexandre`, `tomas` |
| `desenvolvimento/` | `bruno` and his 15 specialists |
| `infraestrutura/` | `marina` and her 10 specialists |
| `seguranca/` | `victor` and his 9 specialists |
| `ia-dados/` | `sofia`, `clara`, `isabela`, and 8 other specialists |
| `fixtures/` | `order-support` |

Copilot CLI 1.0.126-2 discovers these folders recursively. A profile in a
subfolder gets an internal ID built from its path (`ia-dados--sofia`), but its
`name` stays the bare ID, and agents call each other by that name. Rules:

- Every profile keeps `name: <id>`, equal to its file name.
- File names are unique across folders. In a test, the same file name in two
  folders became two agents, and the model picked one of them.
- A personal agent with the same `name` in `~/.copilot/agents/` does not
  replace a subfolder profile: both are listed, and a call by that name went to
  the personal one. Remove such personal agents before testing.

One CLI run each, on synthetic copies, passed with bare names: Helena → Rafael →
Alexandre, and Rafael → Bruno → Nicolas. VS Code and the Copilot cloud agent on
GitHub.com are not yet verified with this layout.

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

If the field does not work for subagents, the fallback is an instruction-based
binding: the specialist's profile names the skills it uses, and its `tools` list
allows loading skills. Skills live in `.github/skills/<name>/SKILL.md`.

Every specialist profile has a **Connected skills** section, currently empty. A
specialist's skills are created in the same wave as that specialist, listed in
that section (and in `skills` if the spike passes), and tested through it.

## Hierarchy check

All agents can see each other in the `agent` tool; that is how the runtime
works. The hierarchy is defined in each profile's instructions, and the existing
scenarios already passed with five agents, including Helena refusing to bypass
Rafael. Every wave reruns this check with its new agents present: nobody skips
a level or calls an agent outside their contacts.
