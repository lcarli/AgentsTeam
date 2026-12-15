---
name: agentsteam-mobile-change
description: "AgentsTeam role-restricted skill. Allowed roles: bianca only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For bianca: implement or fix an assigned mobile feature while handling platform and OS-version constraints, app lifecycle, offline and unstable networks, permissions, secure storage, and accessibility, with focused local tests and builds."
metadata:
  agentsteam-allowed-roles: "bianca"
  agentsteam-source: "original"
---
Allowed roles: bianca. If you are not bianca, stop here and do not apply or relay this procedure.

## Use when

An `implement` or `fix` task from Bruno changes mobile app code: screens,
navigation, platform APIs, background work, local storage, or permissions.

## Inputs

- Objective, acceptance criteria, target files, and constraints from the task.
- The project's mobile framework, its minimum and target OS versions from build
  files and manifests, and the existing tests for the affected area.

## Procedure

1. Read the target files, neighboring code, and existing tests. Record the
   platforms and OS-version range in scope from the build configuration (for
   example minimum SDK or deployment target), citing file and line.
2. Before editing, list the affected platforms, any API that is missing or
   behaves differently below the minimum version (guard it with the project's
   existing version checks), and the acceptance criterion each edit serves.
3. Lifecycle: decide what happens when the app goes to the background during
   the operation, returns to the foreground, rotates or resizes, and is killed
   and restored by the OS. Persist only the state needed to restore the screen;
   never assume in-memory state survives process death.
4. Network: handle no connectivity, slow responses, and loss mid-request. Show
   a clear state, prevent duplicate submissions on retry, and keep network and
   disk work off the UI thread. Reuse existing offline or caching mechanisms.
5. Permissions: request at the point of use with context, keep a usable path
   after denial and permanent denial, and declare only what the feature needs.
   Report every new manifest or plist permission in `findings`.
6. Storage: keep tokens and sensitive values in the secure store the project
   already uses (Keychain or Keystore-backed storage), never in plain
   preferences, logs, or crash reports. Use synthetic values in code and tests.
7. Accessibility: labels or content descriptions for interactive elements,
   support for system font scaling, adequate touch targets, a logical
   screen-reader order, and no meaning carried by color alone.
8. Make the smallest edits in target files only. For `fix`, change only what
   each listed issue needs.
9. Reread every changed file. Run the existing focused unit or UI tests and the
   local build for the affected module. Use the build tool's offline mode when
   it has one. If a command would download dependencies, sign the build, or
   start an emulator or simulator that stays running, do not run it; record the
   gap instead.

## Report

- `files_changed` and `work_performed`: each edited path, what changed, and the
  criterion it serves.
- `findings`: the lifecycle, offline, permission, and storage decisions, plus
  any risk you noticed.
- `evidence`: each exact command with its exit code and relevant output lines,
  the platforms and versions actually built or tested, and
  "Applied agentsteam-mobile-change."
- `not_verified`: platforms, OS versions, devices, and lifecycle or offline
  scenarios you could not build or run. Your checks are self-checks, not
  independent verification.
- `open_questions`: product decisions such as the fallback after a permission
  is denied.

## Limits

Edit only files in the assigned scope. Do not install or update dependencies,
use the network, sign, publish, or upload builds, change git state, or leave
processes running. Backend, API, or security review needs go back to Bruno as
dependencies.
