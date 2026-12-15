---
name: agentsteam-db-migration
description: "AgentsTeam role-restricted skill. Allowed roles: fernanda only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For fernanda: design or implement data models, queries, and schema migrations safely, deriving constraints and indexes from access patterns, phasing changes as expand and contract, planning batched backfills and rollback, and checking data integrity on local disposable databases only."
metadata:
  agentsteam-allowed-roles: "fernanda"
  agentsteam-source: "original"
---
Allowed roles: fernanda. If you are not fernanda, stop here and do not apply or relay this procedure.

## Use when

A `design`, `implement`, or `fix` task from Bruno touches schemas, migrations,
indexes, constraints, or data-access queries.

## Inputs

- Objective, criteria, target files, and the migration tool and database engine
  the project uses.
- The current schema, existing migrations, and the queries that read and write
  the affected tables.
- Stated data volumes or uptime constraints; if none are given, state your
  assumption.

## Procedure

1. List the access patterns the change must serve: each query's filters, joins,
   sort order, and write frequency, citing where it is defined.
2. Model the data: keys, nullability, uniqueness, foreign keys, and check
   constraints that encode the business rules in the criteria. Propose an index
   only for a listed access pattern and note its write cost.
3. Assess the safety of each migration step on the engine in use: which
   statements take locks that block reads or writes, which rewrite a table, and
   which run in one long transaction. Prefer online or concurrent variants when
   the engine and tool support them.
4. Phase breaking changes as expand and contract: add structures compatible
   with current code, backfill, switch reads and writes, then remove the old
   structures in a later migration. Make a column not-null in phases: add it
   nullable, backfill, confirm no nulls remain, then add the constraint.
5. Backfill in bounded batches with a restartable position and no table-wide
   transaction, and describe the effect on rows already present.
6. Write a down migration or rollback step when the tooling allows. When a step
   is irreversible, such as dropped data or a lossy type change, say so and
   state what recovery would require.
7. For `design`, compare at least two schema or phasing options with trade-offs
   and recommend one. Change no files and label every plan as unexecuted.
8. For `implement` or `fix`, edit only target files. Run the migration up,
   down, and up again, and inspect query plans (for example with EXPLAIN), only
   against a local disposable database with synthetic data that the existing
   setup provides without installs, network, or a server left running.
   Otherwise record the check as not run.
9. On that database, check integrity after migrating: row counts before and
   after, null and duplicate counts on constrained columns, and orphaned rows
   for each foreign key.

## Report

- `files_changed` and `work_performed`: migrations, model files, and queries
  changed.
- `findings`: lock and transaction risks, irreversible steps, effects on
  existing data, index trade-offs, and the recommended option for `design`.
- `evidence`: exact commands, exit codes, plan output, integrity results, and
  "Applied agentsteam-db-migration."
- `not_verified`: behavior at real data volumes, engine versions not tested,
  and checks not run. Your checks are self-checks, not independent verification.
- `open_questions`: data volumes, maintenance windows, or retention rules that
  a decision depends on.

## Limits

Never connect to shared, staging, or production databases or use real data. Do
not install or update dependencies, use the network, change git state, or leave
processes running.
