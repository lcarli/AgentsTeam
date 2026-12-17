# AgentsTeam roadmap

**From an idea to an evidenced deliverable** | Proposed methodology work | December 17, 2026

This roadmap replaces the previous Project Kanban and parallel-execution plan.
It focuses on making our methodology understandable, closing specific gaps in
project preparation and traceability, and demonstrating the result. It does not
authorize implementation of the planned changes.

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
Those need explicit artifact conventions and evidence from an actual workflow.
The current contract already connects tasks to owners, dependencies and checks;
extend that mechanism where necessary instead of creating a second planning system.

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

- [ ] Explain the journey: understand the problem, prepare a proportional
  specification, plan, implement, verify and retain the observed context.
- [ ] Show the inputs and outputs of each step, not only which agents participate.
- [ ] Use one small example that follows an idea through an acceptance criterion
  to an implementation artifact and verification evidence.
- [ ] Explain that conversation is the entry point, the client provides editing
  and execution tools, and ATLAS observes activity rather than enforcing acceptance.
- [ ] Separate existing instructions, demonstrated behavior, proposed improvements
  and client-dependent capabilities. Link demonstrated claims to
  [validation evidence](docs/validation.md).
- [ ] Position AgentsTeam as a team working inside the development environment,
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

- [ ] Define the minimum preparation for a substantial new feature or project:
  problem, intended users, scope and exclusions, source material, assumptions,
  functional requirements, relevant non-functional requirements, architectural
  decisions, project standards and observable acceptance criteria.
- [ ] Make depth depend on risk and uncertainty. A bounded correction may use its
  work order and existing tests; a larger project may need a versioned specification.
  Use epics, features and stories only when their hierarchy helps.
- [ ] Define a project-scoped standards reference covering applicable stack,
  component conventions, security, accessibility and quality requirements.
  Record sources and versions where available. Keep project choices separate
  from universal team policy, and never let a project document override authority.
- [ ] Preserve requirement identity from source through planning and verification:
  requirement -> task -> affected artifact -> check -> result.
  Reuse existing task IDs, criteria, evidence and revision fields.
- [ ] Define when implementation can start: material unknowns are resolved or
  explicitly bounded, criteria are testable, and required dependencies are satisfied.
  Do not add redundant approval to a clear bounded user request.
- [ ] For changes during delivery, record which requirements or decisions changed
  and which checks became stale. Do not report previous evidence as a current pass.
- [ ] Route preparation, architecture, implementation and independent verification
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

- [ ] Take an initially incomplete idea through discovery, preparation,
  implementation and independent verification using the convention from step 2.
- [ ] Include one applicable non-functional requirement and one project standard,
  with explicit checks rather than assuming they were satisfied.
- [ ] Demonstrate an initially unresolved decision and a requirement change that
  makes an earlier check stale; show how the current artifact is checked again.
- [ ] Record the requirement-to-evidence mapping, actual outcomes, limitations
  and memory persistence separately. Do not infer success from agent self-reports.
- [ ] Reuse existing evidence for delegation and skill loading. Test the new
  methodology, not every lead or specialist again.
- [ ] Update the README to distinguish what this pilot demonstrated from what
  remains client-dependent or untested.

**Acceptance:** an independent verifier checks the current artifacts against
the pilot's criteria. The report distinguishes successful delivery, failed
criteria and unavailable checks, and contains enough evidence to inspect the
claimed result. One run is not universal client certification or a comparative
benchmark against Pronghorn.

## Sequence and scope

Start with **step 1**. Define **step 2** before running the pilot in **step 3**.
Publish stronger capability claims only after the corresponding evidence exists.
If the pilot exposes a defect, fix that specific defect and re-verify it before
claiming the behavior works.

This roadmap does not include a new web UI, collaborative architecture canvas,
document platform, deployment service, separate scheduler, file locking or a
Pronghorn integration. A later presentation can explain the method; a later
visualization can display requirement coverage. Neither is a prerequisite for
establishing the method in the existing environment.
