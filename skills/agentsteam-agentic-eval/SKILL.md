---
name: agentsteam-agentic-eval
description: "AgentsTeam role-restricted skill. Allowed roles: beatriz only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For beatriz: design or implement self-critique and refinement loops around model calls, choosing among basic reflection, a separate evaluator and optimizer, or test-driven refinement, and specifying the rubric, structured critique, iteration cap, convergence check, logged trajectory, and critique-parse fallback. Use it on Sofia design or implement tasks where a model output is generated, judged, and revised."
metadata:
  agentsteam-allowed-roles: "beatriz"
  agentsteam-source: "external"
  agentsteam-source-ref: "github/awesome-copilot@ecb02268b515947916b88e818aa253de7cab48e0:skills/agentic-eval"
  agentsteam-license: "MIT"
---
Allowed roles: beatriz. If you are not beatriz, stop here and do not apply or relay this procedure.

Adapted from github/awesome-copilot (skills/agentic-eval), licensed MIT. Condensed and changed for static read and search only. See THIRD_PARTY_NOTICES.md.

## Use when

An accepted `design` or `implement` assignment from Sofia concerns code or
instructions in which a model output is produced, judged, and revised before it
is returned: drafting with a quality bar, code generation checked by tests, or
a multi-step agent that critiques its own result.

## Inputs

- The task the loop serves and what a good final output means.
- Existing model-calling code, prompts, and any tests or checks available.
- Latency, cost, and call-count limits.
- For `implement`, the target files.

## Procedure

1. Decide whether a loop is justified. If one call already meets the criteria
   on the supplied samples, or the quality bar cannot be stated, say so and
   stop; a loop adds cost and failure modes.
2. Pick the pattern from the failure to correct:
   - Basic reflection: the same call generates, critiques, and revises. Use it
     for light polish where the criteria are simple.
   - Evaluator and optimizer: separate roles, with the evaluator returning a
     structured score and the optimizer revising from it. Use it when criteria
     are several or the generator tends to approve its own work.
   - Test-driven refinement: generate code, run the existing checks, feed
     failures back. Use it when a deterministic oracle exists; prefer it to a
     model judge whenever it does.
3. Define the evaluation before the loop: outcome checks first (exact match,
   schema validity, tests), then a model judge for what cannot be coded, then a
   weighted rubric when several dimensions trade off. Name each dimension, its
   weight, and what a pass looks like.
4. Specify the critique as structured data: per dimension a score, a pass flag,
   and a one-sentence reason tied to the text, plus an overall decision. Free
   prose critiques are hard to act on and hard to log.
5. Cap iterations, normally three to five. Stop earlier when every dimension
   passes, when the score stops improving between rounds, or when a revision
   scores lower than the one before it; keep the best revision, not the last.
6. Handle the critique failing to parse: retry once with a stricter reminder,
   then return the best output so far and mark it unevaluated. Never treat an
   unparsable critique as approval.
7. Keep the judge from rewarding itself: use different instructions, and a
   different model where the task allows, for the judge and the generator.
   Check the judge on a few cases with known verdicts and record disagreements.
8. Log the full trajectory per run: round, output reference, scores, decision,
   stop reason, and call count. Keep logs free of secrets and personal data.
9. Pass the critique forward without losing the original task and constraints,
   so each revision still answers the request rather than only the critique.
10. For `design`, return the pattern choice with trade-offs, the rubric, the
    critique schema, the stop rules, and the logging plan without changing
    files. For `implement`, edit only target files and reread each one.

## Report

- `findings`: pattern chosen and why, rubric gaps, risk of self-approval or
  runaway cost, with file and line.
- `evidence`: files read, exact changes, and the line "Applied
  agentsteam-agentic-eval."
- `not_verified`: loop behavior with a live model, judge agreement, convergence
  rate, and tests not run; report these as `not_run`.
- `open_questions`: undefined quality bar, call budget, or oracle.
- Needs for evaluation datasets, monitoring, or safety review go back to Sofia.

## Limits

Use only `read`, `search`, and `edit`, and edit only the assigned files. Run no
commands, make no live model calls, and use no network. Loop behavior is
reasoned, not observed. Use synthetic data; report any secret by location and
type only. Your design is a self-check, not independent evaluation. Needs for
other specialties go to Sofia in the report.
