# Project preferences

Commit `.agentsteam/config.json` only when the team needs shared preferences.
Removing it restores defaults. Keep it a regular UTF-8 JSON object (16 KiB
maximum), not a link. See the [v1 schema](../scripts/config.schema.json).
Minimal configuration:

```json
{"version": 1}
```

## Small team

For a small project that wants fewer interruptions:

```json
{
  "version": 1,
  "language": "pt-BR",
  "maxParallel": 2,
  "critique": "skip-optional",
  "board": "on-request"
}
```

For a team with shared standards and the usual independent critique:

```json
{
  "version": 1,
  "mode": "standard",
  "maxParallel": 4,
  "critique": "default",
  "standards": ["docs/decisions.md", "docs/keyboard.md"],
  "memory": true,
  "board": "link"
}
```

## Corporate review pilot

For synthetic work with a required review and no local board:

```json
{
  "version": 1,
  "mode": "standard",
  "maxParallel": 1,
  "critique": "default",
  "standards": ["docs/approval.md", "docs/accessibility.md"],
  "memory": false,
  "board": "off"
}
```

Replace the example paths with approved standards. Unlike the small team's
two available slots and optional critique shortcut, this serializes work
within a handoff, keeps normal critique, and disables board and memory
hooks. **Require the domain review explicitly in the request**, for example:
“Check the change against our approval and accessibility rules. Require an
independent domain reviewer, tests of the current artifact and a recovery
procedure. Do not record this request in project memory.” Without the last
sentence the recording procedure still applies. An unavailable required
review blocks acceptance. This example neither enables experimental Enterprise
execution nor enforces an organization's access policy.

## Limits and overrides

Use only existing, authorized relative references. The hook never opens
them or executes commands. Language is a fallback, not a translation of
machine-readable fields. `maxParallel` (1–40) is a ceiling per Rafael
handoff, not reserved capacity. The client can have fewer slots; disjoint
orders for one lead may share the available capacity. Dependencies, conflicts
and another live attempt of the same WO always take precedence. ATLAS
reports observed excess at dispatch in one plan, not a cross-session lock.
`skip-optional` never suppresses a requested critique, independent test or
review. Mode preference alone does not enable an experiment.

`link` allows Helena to offer the observed URL; `on-request` waits for a
request. Neither opens a browser automatically. `off` disables publication.
`memory: false` disables memory injection and the closing reminder, not
the recording contract: explicitly opt out in the request to skip Tomás's
journal and record. `AGENTSTEAM_BOARD=off` and `AGENTSTEAM_MEMORY=off`
override project preferences in the more restrictive direction.

Invalid examples: `{"version":1,"maxParallel":0}`,
`{"version":1,"board":"auto"}`, `{"version":1,"command":"build"}`.
Unknown fields, malformed JSON or unsupported versions give a diagnostic
in the settings context. Optional board and memory hooks stay off until
corrected. The contract, assignment preflight and attachment protocol remain
active. Restart the conversation after changes: context is supplied at agent
start. Preferences are data, not approval or client permission enforcement.

## Risk observation

Before a numbered dispatch Rafael records assessed facts, suggestion and reason
in `dispatch_note`, for example `risk=financial; suggested=enterprise; discount
boundary`. The hook compares the stated classification with the policy and
retains discrepancies. No free-text keyword inference, change to v1 schemas
or automatic permission follows. Unmarked history has no measured suggestion.

The [six-case check](../tests/modes.test.cjs) compares supplied facts to the
reference scenarios: label and date suggest Express, proposal and resumption
Standard, discount and CRM seller visibility Enterprise. Material uncertainty
requires clarification even when the suggested mode is already Enterprise.
This is deterministic policy evidence, not six observed model decisions.

## Experimental execution

Standard remains the default. To test proportional execution in a disposable
project, start a new conversation after writing:

```json
{"version":1,"experimentalModes":true,"mode":"auto"}
```

`auto` and `express` request Express only with all four low-risk facts.
Dependencies or approval stages mean Standard. `standard` never opts down,
`enterprise` always opts up, and elevated risk overrides any lower preference.
Material uncertainty holds the affected work for clarification. Express
compacts plans and reports and can omit **optional** discovery and critique;
Enterprise requires a named domain review, traceability and recovery plan.
No mode changes authorization, recording, hierarchy or mandatory verification.
Use `experimentalModes: false` or remove that key to end the experiment.

Rafael adds `applied=standard;` (actual mode) before the dispatch reason
and passes the mode in constraints. A changed assessment suspends the branch;
after reassessment `reopened;` precedes the reason on a fresh attempt. The
hook checks structured assignments even with the board off. It cannot see
omitted risk, authenticate statements or enforce how much a model writes.
The board flags changed risk without reopening and a missing or stale
`critique: required` at objective closure, not as an extra WO.

`evals/measure.cjs` reports UTF-8 assignment and report bytes (one observation
per call, preferring the child stop over a repeated result), not model context
tokens. Missing measurements are `null`, including totals with missing calls.
The independent CLI usage counters include model input and output, not just
these messages. Compare only like-for-like attempts.

**Pilot decision: keep Standard.** The [E04 comparison](validation.md#e04--proportional-execution)
has no complete, comparable timing pair. In particular, a successful external
date check after a credit-limit stop is not a completed team delivery. A CLI
credit threshold can be exceeded before accounting catches up.

For opted-in experiments the task preflight rejects explicit `model`,
`reasoning_effort` or `context_tier` overrides on recognized AgentsTeam calls.
Client defaults and profile-level requirements still apply. Record actual
model sets and do not rely on this check to cap charges.
