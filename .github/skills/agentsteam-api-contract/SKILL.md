---
name: agentsteam-api-contract
description: "AgentsTeam role-restricted skill. Allowed roles: rodrigo only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For rodrigo: design, implement, or fix APIs and integrations contract-first, covering resource and operation design, schemas and error model, versioning and backward compatibility, idempotency keys, pagination, timeouts with bounded retries and backoff, service-to-service authentication with placeholders, and contract tests against stubs."
metadata:
  agentsteam-allowed-roles: "rodrigo"
  agentsteam-source: "original"
---
Allowed roles: rodrigo. If you are not rodrigo, stop here and do not apply or relay this procedure.

## Use when

A `design`, `implement`, or `fix` task from Bruno adds or changes an API, a
message contract, or an integration with another component or external system.

## Inputs

- Objective, criteria, target files, and constraints from the task.
- Existing contract files (for example OpenAPI, AsyncAPI, protobuf, or JSON
  Schema), the clients and servers that use them, and the project's
  conventions for errors, versioning, and pagination.

## Procedure

1. Start from the contract: write or change the contract definition first and
   derive code from it. Identify every consumer in scope.
2. Design resources and operations from the use cases in the criteria: names,
   methods or procedures, which operations are safe and which are idempotent,
   and the status or result code for each outcome.
3. Define schemas: required and optional fields, types, formats, limits, and
   enumerations. Evolve through additive optional fields, and state how
   unknown fields are treated.
4. Define the error model: one error shape with a stable code, a readable
   message, and a correlation identifier, and no internal details or secrets.
5. Classify each change against the existing contract as additive or breaking.
   A breaking change gets an explicit new version and a deprecation path;
   never change the meaning of an existing field silently.
6. For operations with side effects, accept an idempotency key; define its
   scope, how long it is kept, and the response when the same key arrives with
   a different payload.
7. Paginate list operations with a bounded page size and a stable order.
   Prefer opaque cursors over offsets for data that changes, and document how
   the last page is signaled.
8. For outbound calls, set explicit timeouts, retry only idempotent operations
   on transient errors with bounded exponential backoff and jitter, and define
   what the caller sees when retries run out.
9. Service-to-service authentication: follow the project's existing mechanism
   and reference credentials only through configuration placeholders. A
   security review of the scheme is a dependency for Bruno to route.
10. For `design`, compare at least two options with trade-offs and recommend
    one; change no files.
11. For `implement` or `fix`, edit only target files. Add contract tests that
    check requests and responses against the schema using stubs, fakes, or
    recorded fixtures with synthetic data. Reread changed files and run the
    focused local tests.

## Report

- `files_changed` and `work_performed`: contract and code changes.
- `findings`: request, response, and error shapes for every contract added or
  changed, the compatibility classification, and design decisions.
- `evidence`: exact commands, exit codes, relevant output, and
  "Applied agentsteam-api-contract."
- `not_verified`: behavior of real external systems and of consumers outside
  scope. Your tests are self-checks, not independent verification.
- `open_questions`: versioning policy, consumer migration timing, or external
  system behavior.

## Limits

Never call real external endpoints or use real credentials or API keys. Do not
install or update dependencies, use the network, change git state, or leave
processes running.
