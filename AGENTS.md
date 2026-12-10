# AI workforce: maintainer guide

This repository defines a hierarchical AI workforce for GitHub Copilot as Markdown custom
agents in `.github/agents/*.agent.md`. The plan is in `docs/PLAN.md`; decisions are in
`docs/adr/`. This file is for people and agents maintaining the repository.

## Rules

- The workforce is a tree: `main-session` → `orchestrator` → team lead → specialist.
  `project-analyzer` and `memory-keeper` are shared services; they are the only agents
  called by more than one parent.
- Each agent is self-contained: it carries the payload formats and rules it needs. When
  you change a payload field, a stop reason or a role, update every agent that uses it.
- Keep one canonical `.agent.md` per agent; consolidate drafts instead of retaining
  `.md.new` copies. Work briefs assign files explicitly to implementation, tests and docs;
  leads preserve those groups rather than inferring roles from file names.
- Front matter uses only `name` (equal to the file name), `description`, `tools`,
  `disable-model-invocation` (only `main-session`) and `user-invocable: false` (all other
  agents). Give each agent the fewest tools it needs; leads and the orchestrator get only
  `read` and `agent`.
- Project memory lives in each project under `.workforce/memory/`; only `memory-keeper`
  writes it, and only human-approved entries.
- Keep changes surgical, use LF line endings, and write agents and docs in English (the
  README is in Portuguese).
