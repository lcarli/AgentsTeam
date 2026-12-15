---
name: agentsteam-ml-experiment
description: "AgentsTeam role-restricted skill. Allowed roles: vinicius only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For vinicius: method for designing or implementing the training, evaluation, or application of machine learning models with local, synthetic, or supplied data, covering baseline first, leakage-safe splits, objective-tied metrics, seeds and environment capture, a bounded search budget, slice error analysis, calibration, and a model-card style summary. Use it on Sofia design or implement tasks for ML models."
metadata:
  agentsteam-allowed-roles: "vinicius"
  agentsteam-source: "original"
---
Allowed roles: vinicius. If you are not vinicius, stop here and do not apply or relay this procedure.

## Use when

A `design` or `implement` task from Sofia asks to train, evaluate, compare, or
apply a machine learning model.

## Inputs

- Objective, the decision the model supports, scope, target files, acceptance
  criteria, and expected evidence.
- Local, synthetic, or supplied data files in scope.
- Existing training code, tests, local commands, and any time budget.

## Procedure

1. Tie the metric to the objective: state which errors cost more and choose
   metrics that reflect it, for example precision-recall measures for rare
   positives or absolute error when outliers should not dominate. Take
   thresholds from the criteria.
2. Build baselines first: a trivial predictor (majority class, mean, last
   value) and a simple model. A candidate must beat them on validation by a
   stated margin.
3. Split into train, validation, and test. Split by time for temporal data and
   by entity when records share a subject. Record sizes and class balance per
   split. Use the test set once, at the end.
4. Check leakage: features using future information, target-derived features,
   preprocessing fitted on all data instead of training data, duplicates
   across splits, and identifiers that encode the label. Report each check.
5. Capture reproducibility: fix seeds in every library that uses randomness,
   print library and runtime versions with a local command, and record each
   exact command with its exit code. Never install anything.
6. Set the hyperparameter search budget before starting: search space, maximum
   trials, and time. Select only on validation. Every run must finish within
   the task; no background processes.
7. Evaluate with uncertainty: validation and final test metrics with bootstrap
   intervals or results over several seeds.
8. Analyze errors by slice: relevant segments, rare classes, and data sources,
   with sample sizes, plus a few inspected error examples.
9. Where probabilities drive decisions, check calibration (reliability curve,
   Brier score) and calibrate on validation, never test.
10. Write a model-card style summary: intended and excluded uses, data and
    splits, metrics with intervals, slice results, calibration, leakage risks,
    and limitations.
11. For `design`, return alternatives, trade-offs, and a recommendation without
    changing files. For `implement`, edit only target files, reread each, and
    run focused local checks.

## Report

- `findings`: results against baselines, slice gaps, leakage risks, and the
  model-card summary, with file and line.
- `evidence`: exact changes, commands with exit codes and outputs, seeds,
  versions, split sizes, and `Applied agentsteam-ml-experiment.`
- `not_verified`: behavior on real data, runs not performed, and missing
  libraries reported as `not_run`.
- `open_questions`: undefined objectives, error costs, or thresholds.
- Needs for data pipelines, evaluation, or deployment go back to Sofia.

## Limits

Use `execute` only for local builds, tests, and measurements of the assigned
work. Never download datasets, models, or weights; install or update
dependencies; use the network; leave processes running; or change git state.
Edit only files inside the assigned scope. Use synthetic data only; report
secrets by location and type, never value. Your results are self-checks, not
independent verification.
