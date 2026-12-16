---
name: agentsteam-code-map
description: "AgentsTeam role-restricted skill. Allowed roles: nicolas only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For nicolas: read-only tracing of calls, data flow, and dependencies from named entry points, producing an ordered map with file and line for every hop and flagging dynamic dispatch, reflection, and configuration-driven wiring as unresolved."
metadata:
  agentsteam-allowed-roles: "nicolas"
  agentsteam-source: "original"
---
Allowed roles: nicolas. If you are not nicolas, stop here and do not apply or relay this procedure.

## Use when

An `analyze` task from Bruno asks how a request, command, event, or function
flows through the code, what depends on what, or where a value comes from.

## Inputs

- The named entry points or question, the scope (paths or modules), and the
  depth requested.
- Source, configuration, and build files within scope.

## Procedure

1. Confirm each entry point exists (route definition, handler, main function,
   message consumer, scheduled job, or exported function) and cite its file and
   line. If none is named, list the candidates you found by search and ask which
   to trace.
2. Follow the call chain hop by hop. For each hop record the caller's file and
   line, the callee's file and line, and the values passed. Number the hops so
   the map is ordered.
3. At each branch record the condition and the alternative path, including
   error paths, early returns, and exception handlers.
4. Track the data the task cares about: where each value is created,
   transformed, validated, stored, and emitted.
5. Record each external dependency reached, such as databases, queues, HTTP
   clients, the file system, third-party libraries, and environment variables,
   with its call site.
6. Mark as unresolved every hop that static reading cannot decide: interface or
   virtual dispatch with several implementations, dependency-injection
   registrations, reflection, dynamic imports, event or message subscriptions,
   callbacks, and behavior chosen by configuration or feature flags. List the
   possible targets you found and what would decide among them.
7. Stop at the scope boundary and list what lies beyond it (calls into other
   modules, services, or libraries) without following it.
8. Check the map before reporting: every hop cites a location you actually
   read, and no hop rests on naming alone.

## Report

- `findings`: the ordered map (entry point, numbered hops, branches, data flow,
  external dependencies), unresolved hops with their candidate targets, and
  what lies beyond the scope. Note defects you happened to see as observations.
- `evidence`: files and locations read, search terms used, and
  "Applied agentsteam-code-map."
- `verdict`: null.
- `not_verified`: runtime behavior, configuration values in deployed
  environments, and dispatch targets that static reading cannot decide. Static
  tracing is not a runtime observation.
- `open_questions`: which entry point or configuration to assume when the task
  leaves it open.

## Limits

Use only `read` and `search`. Do not edit files, run commands, or use the
network. Fixing or redesigning the traced code is outside this procedure.
