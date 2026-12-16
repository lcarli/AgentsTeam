---
name: agentsteam-eval-design
description: "AgentsTeam role-restricted skill. Allowed roles: otavio only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For otavio: design, as files only, an evaluation program for a model or agent application, starting from error analysis and a failure taxonomy, choosing code, model, or human evaluators, validating judges against labeled data, versioning golden datasets, splitting guardrails from evaluators, and setting capability and regression suites, retrieval metrics, and production sampling. Use it on Sofia design or implement tasks for evaluation and monitoring."
metadata:
  agentsteam-allowed-roles: "otavio"
  agentsteam-source: "external"
  agentsteam-source-ref: "github/awesome-copilot@ecb02268b515947916b88e818aa253de7cab48e0:skills/phoenix-evals"
  agentsteam-license: "Apache-2.0"
---
Allowed roles: otavio. If you are not otavio, stop here and do not apply or relay this procedure.

Adapted from github/awesome-copilot (skills/phoenix-evals), licensed Apache-2.0. Condensed and changed for static read and search only. See THIRD_PARTY_NOTICES.md.

## Use when

An accepted `design` or `implement` assignment from Sofia asks for evaluation
specs, rubrics, failure taxonomies, golden-dataset rules, or monitoring
signals for a model or agent application, written as files. It complements
`agentsteam-llmops-setup`, which owns versioning, promotion, telemetry, alert
routing, and rollback.

## Inputs

- The application, its users, and what failure costs.
- Supplied traces, logs, or outputs (synthetic or already scrubbed), if any.
- Existing eval files, datasets, or monitoring configuration.
- Target files for `implement`.

## Procedure

1. Start with error analysis, not metrics. Sample at least 100 supplied cases
   from errors, negative feedback, and ordinary traffic. Write a short free-form
   note per failure, group notes into categories, and refine them into a
   non-overlapping, actionable taxonomy. Rank categories by frequency times
   severity and stop sampling when new cases add no new category. With no
   supplied data, state that and return the sampling plan only.
2. For agents, classify failures by stage: planning, tool selection, tool
   execution, state handling, and recovery. For multi-turn flows, find the
   first upstream failure, reproduce it in a single turn first, and test later
   turns with the earlier turns held fixed.
3. Choose the evaluator for each category in this order: code check (format,
   schema, keyword, tool called), then model judge for subjective criteria, then
   human review for the rest. Write one narrow binary pass or fail criterion per
   failure mode, not a Likert scale or a generic "quality" score.
4. Skip an evaluator for a rare failure (fewer than about five cases) or for one
   a prompt change will fix; fix it and re-check instead. Stabilize the criteria
   before automating them.
5. Validate each model judge against labeled data: at least 100 human labels,
   roughly balanced between pass and fail, with accuracy above about 80 percent
   and both true-positive and true-negative rates above about 70 percent, plus an
   agreement statistic such as Cohen's kappa. Re-validate whenever the judge
   prompt, judge model, or criteria change.
6. Treat golden datasets as versioned files: never edit a released version, add
   a new one, record source, date, labeler, and change reason, and keep a
   development and a held-out part.
7. Avoid common mistakes: generic off-the-shelf metrics, vibe-based review,
   similarity metrics for open-ended generation, switching models to hide a
   prompt flaw, and trusting a single run; repeat runs and report the spread.
8. For retrieval-augmented systems, measure retrieval first (recall at k,
   precision at k, rank-based scores), then generation (faithfulness to the
   context, relevance to the question). Label each failure as retrieval or
   generation before choosing a fix.
9. Separate guardrails from evaluators. A guardrail is synchronous, cheap,
   code-based, and blocks harm in the request path. An evaluator is
   asynchronous and measures quality. Never put a slow model judge in the
   blocking path.
10. Split suites: a capability suite for hard cases with an expected pass rate
    of roughly 50 to 80 percent, and a regression suite expected near 95 to 100
    percent. Move a capability case into the regression suite once it passes
    reliably, above about 95 percent over repeats.
11. Plan production monitoring as sampling rules and signals: review errors
    first, then negative feedback, then a random sample; run quick checks on
    every change and heavier ones on samples. Propose alert levels and owners as
    labeled assumptions, and send routing and rollback to `llmops-setup`.
12. For `design`, return the taxonomy, evaluator table, dataset rules, suites,
    and monitoring plan without changing files. For `implement`, write only the
    assigned spec and rubric files and reread each.

## Report

- `findings`: taxonomy with counts, evaluator choices, judge-validation gaps,
  dataset risks, and missing suites, with file and line.
- `evidence`: files read, exact changes, thresholds labeled as supplied or
  assumed, and the line "Applied agentsteam-eval-design."
- `not_verified`: judge accuracy, suite pass rates, and monitoring behavior on
  real traffic; report these as `not_run`.
- `open_questions`: missing data, severity scale, owners, or thresholds.
- Needs for pipelines, infrastructure, or safety review go back to Sofia.

## Limits

Use only `read`, `search`, and `edit`, and edit only the assigned files. Run no
commands, evaluators, or tracing tools, make no model calls, and use no
network. Thresholds are starting points, not guarantees. Use synthetic or
scrubbed data; report any secret or personal data by location and type only. Your
files are self-checks, not independent evaluation. Needs for other
specialties go to Sofia in the report.
