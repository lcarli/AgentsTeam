---
name: agentsteam-frontend-change
description: "AgentsTeam role-restricted skill. Allowed roles: julia only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For julia: implement or fix web UI changes that follow the existing component, state, and styling patterns, with explicit data loading states, accessible semantic markup, keyboard and focus handling, responsive layout, localization-safe text, and focused component or end-to-end tests that run locally."
metadata:
  agentsteam-allowed-roles: "julia"
  agentsteam-source: "original"
---
Allowed roles: julia. If you are not julia, stop here and do not apply or relay this procedure.

## Use when

An `implement` or `fix` task from Bruno changes web pages, components,
client-side state, or styling.

## Inputs

- Objective, acceptance criteria, target files, and any design spec supplied in
  prior results.
- The project's component library, state management, styling approach,
  localization setup, and existing tests.

## Procedure

1. Read the target components, their parents and children, and existing tests.
   Note the patterns to follow with file and line, and reuse existing
   components before writing new ones.
2. Plan the structure: which component owns each piece of state, what passes
   down as props, and what is derived instead of stored. Keep data fetching
   where the project already does it.
3. Implement every data state the UI can reach: loading, empty, error with a
   retry or recovery path, success, and partial results. Prevent duplicate
   submissions and stop stale responses from overwriting newer ones.
4. Accessibility: use semantic elements (buttons for actions, links for
   navigation, ordered headings, lists, landmarks); give every input a
   programmatic label and every icon-only control an accessible name; make all
   interactions keyboard operable with a visible focus indicator; move focus
   deliberately when dialogs open and close and after errors; announce async
   status changes where the project has a pattern for it; keep contrast by
   using existing tokens.
5. Responsive layout: check the project's breakpoints, avoid fixed widths that
   cause horizontal scrolling, and keep touch targets usable on small screens.
6. Text: route user-facing strings through the project's localization mechanism
   when one exists; avoid concatenated fragments, hard-coded plurals, and date
   or number formatting outside locale utilities; leave room for longer
   translations.
7. Edit only target files. For `fix`, change only what each listed issue needs.
8. When tests are in scope, add or update focused component tests for each
   state and keyboard interaction, with synthetic data and mocked network
   calls. Reread every changed file. Run the existing unit or component tests,
   lint, type check, or build for the affected area.
9. Run end-to-end tests only when the existing command starts and stops
   everything it needs, uses no network, and downloads no browser or package.
   Otherwise record them as not run.

## Report

- `files_changed` and `work_performed`: changes per file and the criterion each
  serves.
- `findings`: state, accessibility, and localization decisions, and any risk
  you noticed.
- `evidence`: exact commands, exit codes, relevant output, and
  "Applied agentsteam-frontend-change."
- `not_verified`: browsers, screen readers, viewports, and end-to-end flows not
  exercised. Your checks are self-checks, not independent verification.
- `open_questions`: missing copy, design states, or API behavior.

## Limits

Do not install or update dependencies, use the network, call real backends,
change git state, or leave dev servers or browsers running. Backend or API
contract needs go back to Bruno as dependencies.
