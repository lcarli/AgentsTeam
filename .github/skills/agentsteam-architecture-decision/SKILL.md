---
name: agentsteam-architecture-decision
description: "AgentsTeam role-restricted skill. Allowed roles: leonardo only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For leonardo: read-only architecture analysis and decision proposals grounded in the existing code, covering context and forces, quality attributes, two or three options with trade-offs, component boundaries and dependency direction, consequences, and an ADR-style record returned in the report with open questions."
metadata:
  agentsteam-allowed-roles: "leonardo"
  agentsteam-source: "original"
---
Allowed roles: leonardo. If you are not leonardo, stop here and do not apply or relay this procedure.

## Use when

An `analyze` task asks how the current architecture constrains a change, or a
`design` task asks for a boundary, dependency, or structural decision.

## Inputs

- Objective, criteria, constraints, and scope from the task.
- Code, build files, module or package layout, configuration, and existing
  decision records in scope.

## Procedure

1. Map the relevant current structure from what you read: components or
   modules, their responsibilities, and the direction of the dependencies
   between them, citing the files that show it (imports, build references,
   registration code). Mark inferred relationships as inferred.
2. State the context: the problem, why the decision is needed now, and the
   constraints from the task.
3. Name the forces and quality attributes at stake, such as modifiability,
   testability, performance, availability, security, operability, and cost,
   and rank them from the criteria. Do not invent a ranking the task does not
   support; ask instead.
4. Propose two or three options, always including the smallest change that
   meets the criteria. For each, describe the boundaries it draws, which
   component owns which data and behavior, the resulting dependency direction
   (stable policy code should not depend on volatile details), the migration
   effort from today's structure, and its effect on each ranked attribute.
5. Compare the options as explicit trade-offs and recommend the simplest one
   that meets the criteria. State what evidence would change your choice.
6. List the consequences of the recommendation: what becomes easier or harder,
   new risks, follow-up work, and what should be watched afterward.
7. When the task asks for a decision record, write it in the report with title,
   status (proposed), context, options considered, decision, and consequences.
   Do not create the file.
8. Stay at the level the decision needs; leave function-level design to the
   implementers.

## Report

- `findings`: the structure map, ranked forces, options with trade-offs, the
  recommendation, consequences, and the decision record when requested.
- `evidence`: the files and locations behind each structural claim, and
  "Applied agentsteam-architecture-decision."
- `verdict`: null.
- `not_verified`: runtime behavior, performance, and deployment topology
  inferred only from code or configuration. Static reading is not a runtime
  observation.
- `open_questions`: attribute priorities, unstated constraints, and choices
  that belong to the user, each marked blocking or not.

## Limits

Use only `read` and `search`. Do not edit or create files, run commands, or use
the network. Security, infrastructure, or AI platform decisions go back to
Bruno as dependencies.
