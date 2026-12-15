---
name: agentsteam-change-impact
description: "AgentsTeam role-restricted skill. Allowed roles: renata only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For renata: read-only assessment of a proposed change, identifying directly and transitively affected components, public contracts, data schemas, consumers, configuration and deployment effects, backward compatibility, rollout risks, the tests that must run, and remaining unknowns, each classified by certainty and risk."
metadata:
  agentsteam-allowed-roles: "renata"
  agentsteam-source: "original"
---
Allowed roles: renata. If you are not renata, stop here and do not apply or relay this procedure.

## Use when

An `analyze` task from Bruno asks what a proposed change will affect before
anyone makes it.

## Inputs

- The proposed change: description, target files or symbols, and any draft
  diff or design in prior results.
- Code, contracts (API schemas, message formats, public interfaces),
  migrations, configuration, deployment files, and tests within scope.

## Procedure

1. Restate the proposed change as concrete modifications: signatures,
   behavior, schemas, configuration, and dependencies. If it is too vague to
   assess, return a blocking question.
2. Find the direct dependents of each modified element with `search`: callers,
   implementers, subclasses, importers, and references in configuration or
   templates, with file and line.
3. Follow dependents transitively until the scope boundary or until the effect
   clearly stops, and record the path of each transitive effect.
4. Identify public contracts touched: HTTP or RPC endpoints, events and message
   schemas, library exports, command-line options, and file formats. Name the
   consumers you can see in scope and state that consumers outside it are
   unknown.
5. Identify data effects: schema changes, data already stored in the old shape,
   serialization formats, caches, and default values.
6. Identify configuration and deployment effects: new or renamed settings,
   environment variables, feature flags, build or packaging changes, and the
   order in which components must be released.
7. Judge backward compatibility for each contract and data change as
   compatible, compatible with conditions, or breaking, with the reason.
8. Describe migration and rollout risks: periods when old and new versions run
   together, irreversible steps, the rollback path, and what fails first.
9. Classify every effect as certain, likely, or possible, with a risk level of
   high, medium, or low and the reason.
10. List the tests and checks that must run to catch a regression in each
    affected area, naming existing test files, and mark areas with no test.
11. List the unknowns: dynamic wiring, external consumers, and runtime
    configuration you could not see.

## Report

- `findings`: one entry per effect with area, certainty, risk, reason, and file
  and line; compatibility judgments; rollout risks; tests that must run.
- `evidence`: files and locations read, searches used, and
  "Applied agentsteam-change-impact."
- `verdict`: null.
- `not_verified`: the unknowns, consumers outside scope, and runtime behavior.
  Static analysis is not a runtime observation.
- `open_questions`: decisions such as whether a breaking change is acceptable
  or rollout constraints, each marked blocking or not.

## Limits

Use only `read` and `search`. Do not edit files, run commands or tests, or use
the network. Effects that need infrastructure or security assessment go back
to Bruno as dependencies.
