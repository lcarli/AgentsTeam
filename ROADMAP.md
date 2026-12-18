# AgentsTeam roadmap

**From an idea to an evidenced deliverable** | Implementation evidence | December 18, 2026

The method is documented, versioned evidence is supported and the synthetic
CRM pilot is reproducible. A checked box means the named work has evidence;
it is **not** a release approval. Use the [delivery register](#delivery-register)
for the 28 changes and experiments. Standard remains the default.

The [current work-order model](README.md#one-work-order-per-outcome) already
assigns numbered outcomes and cross-team dependencies to Rafael. His profile
uses native background calls when available. ATLAS observes the plan and
returns; [synthetic checks](docs/validation.md#coordinated-work-orders-and-decision-history)
do not establish live scheduling or complete requirement traceability.

## Is the missing piece only a presentation?

**Partly. Start with the README, not a new platform.** AgentsTeam already has
discovery, architecture specialists, scoped plans, acceptance criteria,
independent checks and project memory. These are described in the
[RPI cycle](README.md#2-from-an-idea-to-a-deliverable) and
[shared contract](AGENTS.md). We need to explain that method as clearly as we
explain the organizational chart.

However, a better presentation alone does not establish a repeatable project
specification, reusable project standards or end-to-end requirement traceability.
The [current contract](AGENTS.md#one-work-order-per-outcome) extends the
existing work orders with readiness rules and an optional evidence index.
The [pilot](docs/validation.md#crm-pilot-d03d04) shows what was verified
outside the client and what the team could not establish on its own.

The reference is [The AI Factory: Design and Ideation (Pronghorn)](https://thevelocitywhitepapers.com/en/paper/qthji),
especially sections 02, 04 and 06-09. It positions Pronghorn primarily as project
preparation, followed by separate building and measuring stages. It is inspiration,
not a compatibility specification or proof that either project performs better.

| Approach | Benefit | Trade-off | Decision |
|---|---|---|---|
| Improve the README only | Explains existing value with minimal effort. | Does not close procedural gaps or prove outcomes. | First deliverable, not the entire roadmap. |
| Explain, define lightweight artifacts, then demonstrate | Makes the method understandable and testable inside the existing client. | Requires focused instruction changes and a pilot. | Recommended. |
| Build a separate visual platform | Could provide canvas and multi-user experiences. | Adds a product, infrastructure and integration work not needed for this objective. | Out of scope. |

## 1. Present the methodology we already have

**Deliverable:** a clear methodology section in [README.md](README.md).
No agent behavior changes are needed for this step.

- [x] Explain the journey: understand the problem, prepare a proportional
  specification, plan, implement, verify and retain the observed context.
- [x] Show the inputs and outputs of each step, not only which agents participate.
- [x] Use one small example that follows an idea through an acceptance criterion
  to an implementation artifact and verification evidence.
- [x] Explain that conversation is the entry point, the client provides editing
  and execution tools, and ATLAS observes activity rather than enforcing acceptance.
- [x] Separate existing instructions, demonstrated behavior, proposed improvements
  and client-dependent capabilities. Link demonstrated claims to
  [validation evidence](docs/validation.md).
- [x] Position AgentsTeam as a team working inside the development environment,
  not as a feature-equivalent replacement for Pronghorn.

**Acceptance:** a reader can understand what must be settled before building,
what constitutes a verified delivery and which claims remain unverified.
An illustrative example must be labeled as such unless backed by a recorded run.

A white paper or slide deck is optional packaging after this section exists.
Neither is required to complete the methodology, and neither substitutes for
operating instructions or evidence.

## 2. Close the procedural gaps with lightweight project artifacts

**Deliverable:** a proportional preparation and traceability convention, integrated
into the existing contract and relevant role profiles. Reuse a project's existing
specifications, decisions and tests; do not require a new document for every task.

- [x] Define the minimum preparation for a substantial new feature or project:
  problem, intended users, scope and exclusions, source material, assumptions,
  functional requirements, relevant non-functional requirements, architectural
  decisions, project standards and observable acceptance criteria.
- [x] Make depth depend on risk and uncertainty. A bounded correction may use its
  work order and existing tests; a larger project may need a versioned specification.
  Use epics, features and stories only when their hierarchy helps.
- [x] Define a project-scoped standards reference covering applicable stack,
  component conventions, security, accessibility and quality requirements.
  Record sources and versions where available. Keep project choices separate
  from universal team policy, and never let a project document override authority.
- [x] Preserve requirement identity from source through planning and verification:
  requirement -> task -> affected artifact -> check -> result.
  Reuse existing task IDs, criteria, evidence and revision fields.
- [x] Define when implementation can start: material unknowns are resolved or
  explicitly bounded, criteria are testable, and required dependencies are satisfied.
  Do not add redundant approval to a clear bounded user request.
- [x] For changes during delivery, record which requirements or decisions changed
  and which checks became stale. Do not report previous evidence as a current pass.
- [x] Route preparation, architecture, implementation and independent verification
  through the existing hierarchy. Do not add agents merely to fill these steps.
  Preserve Tomas's memory ownership.

**Acceptance:** each in-scope requirement has a source or an explicitly labeled
proposal, planned coverage and a verification outcome. Missing coverage and
unavailable checks are visible. A failed or unrun required check prevents
acceptance; completed calls alone do not prove coverage.

## 3. Demonstrate the method before expanding the claims

**Deliverable:** one bounded synthetic pilot and its evidence in
[docs/validation.md](docs/validation.md), followed by accurate README claims.
Use the existing validation tooling and record the exact client and revision.

- [x] Take an initially incomplete idea through discovery, preparation,
  implementation and independent verification using the convention from step 2.
  The external verifier checked both artifacts; neither internal plan passed.
- [x] Include one applicable non-functional requirement and one project standard,
  with explicit checks rather than assuming they were satisfied.
- [x] Demonstrate an initially unresolved decision and a requirement change that
  makes an earlier check stale; show how the current artifact is checked again.
- [x] Record the requirement-to-evidence mapping, actual outcomes, limitations
  and memory persistence separately. Do not infer success from agent self-reports.
- [x] Reuse existing evidence for delegation and skill loading. Test the new
  methodology, not every lead or specialist again.
- [x] Update the README to distinguish what this pilot demonstrated from what
  remains client-dependent or untested.

**Acceptance:** an independent verifier checks the current artifacts against
the pilot's criteria. The report distinguishes successful delivery, failed
criteria and unavailable checks, and contains enough evidence to inspect the
claimed result. One run is not universal client certification or a comparative
benchmark against Pronghorn.

## Sequence and scope

The first guide preceded the contract changes and pilot. Recheck affected
criteria on the current artifact after any change. No old pass carries
forward automatically.

This roadmap does not include a new web UI, collaborative architecture canvas,
document platform, deployment service, separate scheduler, file locking or a
Pronghorn integration. The [four-minute demonstration](docs/demo.md) and
[ATLAS](docs/atlas.md) use the existing environment.

## Delivery register

These are roadmap IDs, not a project's WO numbers. Each row lists the
original implementation or evaluation commit, the responsible discipline and
the narrowest demonstrated result. Cross-cutting fixes: `ac64ccd` (injected
context), `4d9767a` (dispatch format), `fd355d0` (experimental model
overrides) and `464e2ed` (installed test selection). See the
[integration checks](docs/validation.md#roadmap-integration-check) for
reproduction, clients, verification and rollback.

| ID | Commit | Area | Result or open condition |
|---|---|---|---|
| A01 | `3b52969` | Product | [First delivery](README.md#try-one-delivery) separates illustration from replay. |
| A02 | `29c0ecf` | QA | [CI](.github/workflows/ci.yml) discovers Node tests on three systems; use the run for the exact revision. |
| A03 | `185b694` | Plugin | Only a complete contract suppresses injection at both starts. |
| A04 | `aa0b2ad` | Plugin | Three writers, 5 s lock, replay, write failure and interruption tested. |
| A05 | `5470278` | Experience | CLI and [Windows VS Code](docs/validation.md#vs-code-label-change-separate-editing-from-verification) offered the link without opening a browser. VS Code dispatched but stopped before editing. |
| A06 | `0eb7628` | QA | Catalog checks detect broken links, grants, names and malformed examples. |
| A07 | `c2c1a71` | Plugin | Volume-aware paths, conservative fallback and exact logical names. Native Mac client deferred. |
| B01 | `a5c390a` | QA | [Six disposable scenarios](tests/scenarios.test.cjs) include bad changes and scope drift. |
| B02 | `a49c8ed` | Data | [Measurements](docs/validation.md#measuring-a-synthetic-session-b02) separate usage, linked calls and external results. |
| B03 | `3328572` | QA | [2/36 starts](docs/validation.md#reference-trials-b03), no comparable timing pair. |
| B04 | `aad18c2` | Engineering | [Capture and publication measurements](docs/validation.md#atlas-publication-budget-b04) for 1, 50 and 200 conversations. |
| B05 | `4578e6d` | QA | [Three installed replay pairs](docs/validation.md#eight-order-control-b05); 0/3 controlled live pairs. No speedup claim. |
| C01 | `18449a7` | Architecture | [Separated readers and writers](docs/validation.md#board-component-boundaries-c01) retained the hook entry point. |
| C02 | `8716b01` | Plugin | [Four memory and board combinations](docs/validation.md#memory-without-publication-c02); no new memory writer. |
| C03 | `6516068` | Engineering | [Visible p95](docs/validation.md#visible-update-budget-c03) met 2 s at 50, not 200. |
| C04 | `7ed585a` | QA | [Upgrade and rollback](docs/validation.md#upgrade-and-rollback-c04) on copies from 0.23.0 and 0.24.0. |
| D01 | `5f6b2ca` | Product | [Readiness rule](AGENTS.md#one-work-order-per-outcome) distinguishes a correction from a feature. |
| D02 | `9276ab9` | Architecture | [Evidence index](docs/validation.md#requirement-evidence-d02) invalidates dependent checks without rewriting past outcomes. |
| D03 | `1571e21` | QA | [CRM pilot](docs/validation.md#crm-pilot-d03d04): live CLI edits, memory recovery and external 3 → 0 → 1 → 3. |
| D04 | `037360b` | Product | Replay commands, hashes, exclusions and limitations published. |
| E01 | `ed84354` | Architecture | [Preferences](docs/configuration.md) validated; capacity is not a scheduler. |
| E02 | `ac43a86` | Orchestration | [Reference facts](tests/modes.test.cjs) match six classes; real seller-visibility assessment missed risk. |
| E03 | `2badce2` | Orchestration | [Opt-in modes](docs/configuration.md#experimental-execution) preserve required checks. |
| E04 | `3edb32b` | Data | [3/44 starts](docs/validation.md#e04--proportional-execution), no eligible pairs. Keep Standard for both simple classes. |
| F01 | `0b3e03f` | Experience | [Delivery navigation](docs/validation.md#f01--atlas-delivery-summaries) and p95 rechecked after the UI change. |
| F02 | `3844276` | Experience | Guides and [demo](docs/demo.md) available. **Two unfamiliar readers still needed.** |
| F03 | `78e2ada` | Data | [Governed lessons](docs/validation.md#f03--governed-lessons-across-projects) tested with two synthetic projects, not live model learning. |
| F04 | `bd401e5` | Product | [Client, licensing and investment decisions](docs/distribution.md). Broader distribution deferred. |
