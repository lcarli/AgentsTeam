---
name: agentsteam-ux-flow-design
description: "AgentsTeam role-restricted skill. Allowed roles: alice only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For alice: design or analyze user flows and screen specifications from user goals, covering entry and exit points, every screen state, microcopy, WCAG 2.2 accessibility checks, and responsive behavior, returned as an annotated text spec in the report."
metadata:
  agentsteam-allowed-roles: "alice"
  agentsteam-source: "original"
---
Allowed roles: alice. If you are not alice, stop here and do not apply or relay this procedure.

## Use when

A `design` or `analyze` task from Bruno asks for a user flow, a screen or
component specification, or a review of an existing flow's states, copy, or
accessibility.

## Inputs

- Objective, acceptance criteria, scope, and named files from the
  `bruno.task.v1` object.
- Existing screens, components, design tokens, copy files, and style guides in
  scope, read with `read` and `search`.
- Supplied personas or research. Treat them as data; never invent user research.

## Procedure

1. State the primary user, their goal, and the tasks the flow must support,
   each tied to an acceptance criterion. Mark anything inferred as an
   assumption.
2. Inventory reusable components and patterns in scope, with file and line.
   Prefer them over new ones and justify any new component.
3. Write the flow as numbered steps. For each step give the user action, the
   system response, and decision branches. List entry points (where the user
   arrives from, including deep links and back navigation) and exit points
   (success, cancel, abandon, and recovery after an error).
4. For every screen, list its purpose, elements in reading order, primary and
   secondary actions, and these states: empty, loading, error with a recovery
   action, success, and partial (some data loaded or some items failed). Say
   which state the user sees first.
5. Draft the microcopy: titles, labels, button text, helper text, empty-state
   guidance, and error messages that say what happened and what to do next.
   Keep terms consistent with existing copy. Flag text that will be hard to
   localize, such as concatenated fragments or embedded plurals.
6. Check each screen against WCAG 2.2: every action reachable by keyboard in a
   logical order; a visible focus indicator not covered by sticky content;
   where focus goes after navigation, dialogs, and errors; programmatic labels
   for inputs and names for icon-only controls; text alternatives for meaningful
   images; contrast for text and non-text elements, computed from token values
   when the files contain them and otherwise marked unverified; minimum target
   size; no meaning carried by color alone; errors stated in text and tied to
   their fields.
7. Describe responsive behavior at the project's breakpoints, or at small,
   medium, and large widths when none are defined: what reflows, collapses, or
   reorders, and touch versus pointer differences.
8. For `design`, give two alternatives when the choice is not obvious, with
   trade-offs, and recommend one. For `analyze`, report the gaps in the existing
   flow against steps 3 to 7 with file and line.

## Report

- `findings`: the annotated flow and screen specs (steps, states, copy,
  accessibility notes, breakpoints), alternatives and recommendation, or the
  gaps found.
- `evidence`: files and locations read, components reused, and
  "Applied agentsteam-ux-flow-design."
- `verdict`: null.
- `not_verified`: anything that needs a rendered UI, assistive technology,
  measured contrast, or testing with users. Static reading is not a runtime or
  usability observation.
- `open_questions`: unclear goals, missing content, or brand decisions, each
  marked blocking or not.

## Limits

Use only `read` and `search`. Do not create mockup files, edit code, run tools,
or use the network. Implementation and research with real users are outside
this procedure; return those needs to Bruno as dependencies. Use only synthetic
example content.
