---
name: agentsteam-prompt-optimizer
description: "AgentsTeam role-restricted skill. Allowed roles: beatriz only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For beatriz: improve an existing prompt or instruction file by writing a contract, separating stable policy from task context and examples, clustering observed failures into a taxonomy, drafting two to four candidate rewrites from concrete critiques, and logging a keep, revert, or stop decision per round against a fixed evaluation slice. Use it on Sofia design or implement tasks that tune prompts."
metadata:
  agentsteam-allowed-roles: "beatriz"
  agentsteam-source: "external"
  agentsteam-source-ref: "getsentry/skills@c6bfe453920f579a497019f3b03e8adbf182c32d:skills/prompt-optimizer"
  agentsteam-license: "Apache-2.0"
---
Allowed roles: beatriz. If you are not beatriz, stop here and do not apply or relay this procedure.

Adapted from getsentry/skills (skills/prompt-optimizer), licensed Apache-2.0. Condensed and changed for static read and search only. See THIRD_PARTY_NOTICES.md.

## Use when

An accepted `design` or `implement` assignment from Sofia asks to improve a
prompt, system instruction, tool description, or template that already exists
and has observed failures or a stated quality gap.

## Inputs

- The target prompt files and the task they serve.
- Failure evidence: bad outputs, traces, reviewer notes, or an eval report.
- A fixed evaluation slice, if one exists, and the success criteria.
- Hard constraints: output schema, length, cost, and supported model families.

## Procedure

1. Write a contract first: task type, prompt surface (system, developer, tool
   descriptions, templates), who owns each layer, non-goals, success criteria,
   and hard constraints. A missing item is an open question, not a guess.
2. Inventory external context. List each referenced file by exact path and mark
   it loaded, referenced only, or out of scope. Do not read unlisted files.
3. Separate layers: stable policy, task-local context, and examples. Give each
   rule one owner, and remove duplicated or contradictory rules. Put tool-use
   policy (when to call, in what order, when to stop) in the prompt text and
   leave parameter schemas to the tool definitions.
4. Cluster the failures into a taxonomy: ambiguity, missing constraint,
   conflicting rules, example that does not fit the target, weak tool
   instruction, weak stop condition, model-family mismatch, and bloat. Record a
   count and one short representative per cluster. Do not edit from a single
   anecdote.
5. Map each cluster to a fix. Format drift: an explicit output contract and one
   matching example. Ignored constraint: a short dedicated rule, stated
   positively. Over-calling tools: say when not to call. Looping: an explicit
   stop condition. Verbosity: a length budget and removal of repeats.
   Fabricated facts: a grounding rule and permission to answer unknown.
6. Write a concrete critique per cluster: the exact phrase that causes the
   failure, the change, and why it should work. Reject vague critiques such as
   "be clearer".
7. Draft two to four candidates: always one minimal-diff candidate, one
   restructure, and optionally one that changes only the examples. For each,
   name the clusters targeted and the regression risk.
8. Compare candidates on the same slice. Split it into a part that drives edits,
   a part that selects, and a holdout kept untouched until the end. Never fix a
   failing case by hard-coding its expected answer.
9. Keep a log per round: candidate, change, clusters targeted, expected effect,
   observed result (only from supplied outputs), and keep or revert.
10. Stop on a plateau (two rounds without gain on the selection part),
    oscillation (a fix revives an earlier cluster), overfitting (drive part up,
    selection part down), a cost or length limit, or a bottleneck outside the
    prompt, such as retrieval, tool schema, data, or model capability.
11. When several model families must be supported, keep one shared core and list
    family-specific adapters separately (delimiters, constraint order, example
    layout). Do not fork the core.
12. For `design`, return the contract, taxonomy, candidates, and log without
    changing files. For `implement`, apply only the chosen candidate to the
    assigned files and reread each changed file.

## Report

- `findings`: contract gaps, failure clusters with counts, the chosen candidate
  and why, and rejected candidates, with file and line.
- `evidence`: files read, exact edits, the round log, and the line "Applied
  agentsteam-prompt-optimizer."
- `not_verified`: any measured effect on a live model, holdout results, other
  model families, and cost or latency; report these as `not_run`.
- `open_questions`: missing success criteria, slice, or constraints.
- Needs for retrieval, evaluation, or safety review go back to Sofia.

## Limits

Use only `read`, `search`, and `edit`, and edit only the assigned files. Run no
commands, make no live model calls, and use no network. Without supplied
scores, a candidate ranking is a reasoned estimate, not a measurement. Use
synthetic data; report any secret by location and type only. Your rewrite is a
self-check, not independent evaluation. Needs for other specialties go to Sofia
in the report.
