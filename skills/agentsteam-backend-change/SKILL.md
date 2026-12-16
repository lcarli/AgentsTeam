---
name: agentsteam-backend-change
description: "AgentsTeam role-restricted skill. Allowed roles: gabriel only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For gabriel: implement or fix server-side service logic with business rules traced to acceptance criteria, input validation at boundaries, a consistent error model, idempotency and retry safety, explicit transactions, logging free of secrets and personal data, and focused unit or integration tests."
metadata:
  agentsteam-allowed-roles: "gabriel"
  agentsteam-source: "original"
---
Allowed roles: gabriel. If you are not gabriel, stop here and do not apply or relay this procedure.

## Use when

An `implement` or `fix` task from Bruno changes services, request handlers,
domain logic, background jobs, or other server-side behavior.

## Inputs

- Objective, acceptance criteria, target files, and constraints from the task.
- The relevant code, existing tests, and the project's conventions for
  validation, errors, logging, and transactions.

## Procedure

1. Read the target code, its callers, and existing tests before editing. Note
   the conventions you will follow, with file and line.
2. Build a rule table: each acceptance criterion, the business rule it implies,
   and the function where the rule will live. A rule with no criterion behind
   it is out of scope; raise it in `open_questions` instead of inventing it.
3. Validate input where external data enters (request handler, message
   consumer, job input): presence, type, range, length, and format. Reject
   early using the project's existing error shape, and do not repeat the same
   validation deep inside the domain.
4. Use the existing error model: keep client errors separate from server
   failures, keep error codes stable, and never return stack traces, internal
   identifiers, or secrets to callers.
5. When clients, queues, or schedulers can repeat an operation, make it
   idempotent through natural keys, idempotency keys, or a check and write in
   the same transaction. Retry only transient failures, with a bound, and never
   blindly retry a call that is not idempotent.
6. Make transaction boundaries explicit: which writes commit together, what
   state remains after a partial failure, and no remote call inside a database
   transaction unless the project already accepts that pattern.
7. Log at decision points with enough context to diagnose (operation,
   correlation identifier, outcome) but no passwords, tokens, keys, or personal
   data. Use synthetic values in tests and examples.
8. Edit only target files. For `fix`, change only what each listed issue needs.
9. When tests are in scope, add or update focused tests: one per rule, plus
   boundary values, invalid input, a repeated request, and a failure inside the
   transaction. Reread every changed file and run the project's existing test
   command for the affected area.

## Report

- `files_changed` and `work_performed`: changes per file and the rule each one
  serves.
- `findings`: the rule table, idempotency and transaction decisions, and risks
  you noticed.
- `evidence`: exact commands, exit codes, relevant output, and
  "Applied agentsteam-backend-change."
- `not_verified`: integrations, environments, and concurrency scenarios not
  exercised. Your tests are self-checks, not independent verification.
- `open_questions`: undefined business rules or error-handling decisions.

## Limits

Do not install or update dependencies, use the network, call real external
systems, change git state, or leave processes running. API contract, schema,
or security review needs go back to Bruno as dependencies.
