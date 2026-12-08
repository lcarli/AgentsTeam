# ADR-007: executable outcomes before autonomy

Status: accepted for Phase 1; since ADR-008 implemented by the `golden-eval` skill; release regression gate deferred to Phase 5.

Three pricing tasks and evaluator-owned golden tests were authored before the
live workflow. Each live attempt starts from the same unimplemented template.
The host checks executable test results, scoped diff and completed role results.
Golden and candidate tests compile in separate projects.

Local acceptance is at least two successes in three attempts per task, with nine
globally distinct run IDs. Fixtures verify mechanisms, never model quality.
The scorer checks saved manifests and results, including model, reasoning,
provider and execution fingerprints. Loaded module IDs and the effective prompt,
memory, laboratory and golden-task files identify the evaluated version.
Started attempts are journaled before invocation. A future regression/deploy
gate must compare pinned baselines and enforce the permitted regression budget.
