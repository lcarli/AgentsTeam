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

**Unreleased changes after `91cf0aa`:** this branch includes the
[roadmap implementation](ROADMAP.md#delivery-register) without a new release.
Use the [package check](docs/installation.md#check-the-effective-installation)
to distinguish source revisions with the same manifest version.

AgentsTeam is a GitHub Copilot plugin. Describe the result you need to
Helena. The team uses the client's tools to change a project and report
what was checked, what failed and what is still unknown.

**Start here:** [Install](#install) · [Four-minute CRM demo](docs/demo.md) ·
[Method](docs/method.md) · [ATLAS](docs/atlas.md) ·
[Configuration](docs/configuration.md) · [Validation](docs/validation.md)

This is a prototype. Use disposable projects and synthetic data. A working
client is not proof of isolation, tool confinement or product acceptance.
Live model requests can consume credits. The replay below does not.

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

## Install

With Node.js on `PATH`, register the marketplace and install once:

```shell
copilot plugin marketplace add lcarli/AgentsTeam
copilot plugin install agentsteam@agentsteam
```

Start `copilot --agent agentsteam:helena` **in the synthetic project**.
For VS Code, register the plugin separately and select Helena before
the first message. See [installation and diagnostics](docs/installation.md)
for client settings, local copies, updates and removal.

<a id="official-documentation-sources"></a>
<a id="project-preferences"></a>

No project configuration or memory service is required. See
[optional documentation sources](docs/installation.md#official-documentation-sources)
and [small-team and corporate review examples](docs/configuration.md).
Standard is the default; the [comparison](docs/validation.md#e04--proportional-execution)
does not establish Express savings.

## 1. Organizational chart

<a id="roles-contacts-and-boundaries"></a>

Helena is the user interface. Rafael coordinates through support roles and
four leads. Specialists are agents; a skill is a procedure, not a substitute
for an agent or an independent verifier. See [who does what](docs/catalog.md).

## 2. From an idea to a deliverable

<a id="who-participates-in-each-request"></a>

[Research, plan, implement and verify](docs/method.md) in the development
environment. Resolve choices that affect the outcome, name the exclusions
and use the project's existing standards. A label fix may need one test;
a feature may need separate decisions about access, data and accessibility.

### One work order per outcome

One independently demonstrable result gets one work order (WO), with
dependencies, criteria and checks. See the [monthly report example](docs/method.md#one-work-order-per-outcome).

### Requirement evidence

A change to a criterion or artifact can invalidate dependent tests. Keep
the old result, then [verify the new revision](docs/method.md#requirement-evidence).

### File handoffs

<a id="independent-critique"></a>
<a id="example-a--create-a-crm-from-scratch"></a>
<a id="example-b--fix-an-agent-in-an-existing-project"></a>
<a id="communication-flow--one-example-not-a-full-team-call"></a>

An [attachment](docs/method.md#file-handoffs) identifies the actual bytes,
not approval. [Independent critique](docs/method.md#independent-critique)
is advice, not verification. See the [CRM and agent-change examples](docs/method.md#example-a--create-a-crm-from-scratch).

## 3. Memory and documentation

<a id="how-memory-is-read"></a>
<a id="a-new-conversation"></a>
<a id="enforcement-and-limits"></a>

[Project memory](docs/method.md#3-memory-and-documentation) records decisions,
evidence and open work by default. Reconcile it with the files before
resuming. It does not grant permission. Cross-project lessons require
separate approval. [AGENTS.md](AGENTS.md) is the shared contract, not a
store of project data.

## 4. Defining and extending an agent

<a id="adding-a-skill"></a>
<a id="definition-of-done"></a>

Read the [profile guide](docs/catalog.md#4-defining-and-extending-an-agent),
[skill rules](docs/catalog.md#adding-a-skill) and [definition of done](docs/catalog.md#definition-of-done).

## 5. Technical team catalog

<a id="development--bruno-development-lead"></a>
<a id="infrastructure-and-platform--marina-infrastructure-lead"></a>
<a id="security--victor-security-lead"></a>
<a id="ai-and-data--sofia-ai--data-lead"></a>

Browse [54 profiles and 73 skills](docs/catalog.md#5-technical-team-catalog).
Catalog coverage is not client validation.

## 6. Initial implementation and gates

<a id="prototype--native-delegation-markdown-only"></a>

See the [pilot gates](docs/catalog.md#6-initial-implementation-and-gates),
[client and distribution decisions](docs/distribution.md) and
[roadmap](ROADMAP.md). AgentsTeam is not a hosted platform or a
feature-equivalent replacement for Pronghorn.

## Live activity board (optional)

Open the link offered by Helena or `.agentsteam/board/board.html`. The
[ATLAS guide](docs/atlas.md) explains conversation filters, pending checks,
verified requirements, costs, privacy and offline use. **Done** on a call
only means it returned. The board cannot authorize work or accept a product.

## Try and validate

<a id="initial-phase-0-evidence"></a>

Run `node scripts/doctor.cjs` and `node --test` from a reviewed checkout.
Follow the [demo](docs/demo.md) or [client scenarios](docs/validation.md).
Check the tested revision and client before using [historical results](docs/catalog.md#initial-phase-0-evidence).
