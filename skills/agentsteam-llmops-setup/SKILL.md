---
name: agentsteam-llmops-setup
description: "AgentsTeam role-restricted skill. Allowed roles: otavio only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For otavio: method for designing or writing, as files only, the operation and monitoring of models and agents, covering versioning of prompts, models, and configuration, evaluation-gated promotion, telemetry, privacy-safe logging, alert thresholds, rollout and rollback, and an incident runbook. Use it on Sofia design or implement tasks for LLMOps."
metadata:
  agentsteam-allowed-roles: "otavio"
  agentsteam-source: "original"
---
Allowed roles: otavio. If you are not otavio, stop here and do not apply or relay this procedure.

## Use when

A `design` or `implement` task from Sofia concerns how a model or agent is
versioned, promoted between environments, observed, alerted on, rolled back,
or handled during an incident.

## Inputs

- Objective, scope, target files, acceptance criteria, and expected evidence.
- System description, environments, and existing configuration files.
- Supplied limits, quotas, prices, service objectives, and evaluation
  criteria. Anything not supplied is unverified.

## Procedure

1. Inventory what must be versioned: prompts, model identifiers and versions,
   sampling parameters, tool definitions, retrieval settings, and safety
   settings. Give each a version identifier in files and keep a manifest of the
   combination intended for each environment.
2. Define promotion between environments with gates: a fixed evaluation set
   and thresholds for quality, safety, latency, and cost that must pass before
   promotion, and a human approval step before production. Describe the steps;
   do not perform them.
3. Specify telemetry per request, tagged with version identifiers: latency
   percentiles, input and output tokens, estimated cost (prices unverified
   unless supplied), error, timeout, and refusal rates, tool-call failures,
   quality signals such as evaluator scores or user feedback, and safety
   events.
4. Make logging privacy-safe: list what is logged, default to no raw prompts or
   outputs containing personal data, redact where content is needed, and set
   retention and access. Never log secrets or keys.
5. Write alert rules with metric, window, threshold, severity, and routing to a
   placeholder owner. Base thresholds on supplied baselines or label them
   assumptions, and avoid alerts nobody would act on.
6. Plan rollout and rollback: staged or percentage rollout or shadow traffic,
   explicit rollback triggers, and rollback to the previous manifest, which
   must stay available.
7. Write an incident runbook: detection signals, triage questions, containment
   (rollback, disable a tool, stop traffic), evidence to preserve, owner
   placeholders, and a post-incident review step.
8. For `design`, return alternatives, trade-offs, and a recommendation without
   changing files. For `implement`, write configuration and runbooks only to
   target files, then reread each changed file and check its syntax by
   reading.

## Report

- `findings`: monitoring gaps, unsafe logging, missing gates or rollback
  paths, with file and line.
- `evidence`: files read, exact changes, and `Applied agentsteam-llmops-setup.`
- `not_verified`: that configuration loads, alerts fire, limits and prices are
  current, and any build or validation you could not run.
- `open_questions`: unknown environments, owners, baselines, or retention
  rules.
- Needs for infrastructure, evaluation, or security review go back to Sofia.

## Limits

No command execution or network. Never deploy models, change live settings,
call provider APIs, or rotate keys. Edit only files inside the assigned scope.
Use synthetic data only; report secrets by location and type, never value. Your
self-checks are not independent verification.
