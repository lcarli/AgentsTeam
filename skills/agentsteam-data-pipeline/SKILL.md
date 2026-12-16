---
name: agentsteam-data-pipeline
description: "AgentsTeam role-restricted skill. Allowed roles: daniel only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For daniel: method for designing, implementing, or fixing data ingestion and transformation pipelines, covering schema contracts, idempotent and incremental loads, late and duplicate data, thresholded quality checks, lineage, backfill, failure handling, and focused local tests on synthetic data. Use it on Sofia design, implement, or fix tasks for pipelines."
metadata:
  agentsteam-allowed-roles: "daniel"
  agentsteam-source: "original"
---
Allowed roles: daniel. If you are not daniel, stop here and do not apply or relay this procedure.

## Use when

A `design`, `implement`, or `fix` task from Sofia concerns code or
configuration that ingests, transforms, or loads data.

## Inputs

- Objective, scope, target files, acceptance criteria, and expected evidence.
- Source and target descriptions or schemas, and synthetic samples.
- Existing pipeline code, tests, and the local test command, if known.
- For `fix`, the exact list of issues to resolve.

## Procedure

1. Write the source and target contracts: fields, types, nullability, keys,
   units, time zones, and allowed values. Decide how schema drift (added,
   removed, renamed fields) is handled: reject, quarantine, or tolerate.
2. Validate at both boundaries, on read and before write. Send invalid records
   to a reject or quarantine output with a reason; never drop them silently.
3. Make loads idempotent: define the record key and use merge, upsert, or
   partition overwrite so a rerun of the same input yields the same target
   state.
4. For incremental loads, choose the watermark (event time or ingestion time),
   advance it only after a successful commit, and reread a small overlap
   window.
5. Handle late and duplicate data: state the lateness tolerance, how late
   records correct earlier results, and the deduplication rule with its
   tie-breaker.
6. Define data-quality checks, each with a threshold and an action (fail,
   warn, quarantine): row counts against source, null rates, key uniqueness,
   referential integrity, value ranges, and freshness. Take thresholds from
   the task or label them assumptions.
7. Record lineage: source identity, run identifier, load time, and
   transformation version, on output rows or in run metadata.
8. Parameterize reprocessing by partition or date range so a backfill uses the
   same idempotent path and a failed partition can rerun without duplicates.
9. Handle failures: avoid partial writes (transaction or staging then swap),
   retry only transient errors with a fixed bound, and write error messages
   without secrets or record contents.
10. Test with small synthetic fixtures covering normal, duplicate, late,
    malformed, and drifted input, plus a run-twice idempotency check. Run only
    the existing local test command for the affected area.
11. For `design`, return alternatives, trade-offs, and a recommendation without
    changing files. For `implement`, edit only target files. For `fix`, change
    only the listed issues with the smallest change. Reread every changed file.

## Report

- `findings`: contract gaps, idempotency or late-data risks, and quality
  thresholds chosen, with file and line.
- `evidence`: exact changes; each command with exit code and relevant output;
  `Applied agentsteam-data-pipeline.`
- `not_verified`: behavior on real sources or volumes, checks not run, and
  missing tools or dependencies reported as `not_run`.
- `open_questions`: undefined keys, lateness tolerance, or thresholds.
- Needs for storage, infrastructure, or security work go back to Sofia.

## Limits

Use `execute` only for local builds, tests, and measurements of the assigned
work. Never install or update dependencies, use the network, connect to real
sources or targets, leave processes running, or change git state. Edit only
files inside the assigned scope. Use synthetic data only; report secrets by
location and type, never value. Your tests are self-checks, not independent
verification.
