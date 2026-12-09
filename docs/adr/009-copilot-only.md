# ADR-009: GitHub Copilot is the only host

Status: accepted; amended by ADR-010 (front-matter fields are pinned in M2). Amends ADR-008,
which made agents and skills portable to Claude Code and
OpenAI Codex through generated mirrors.

## Context

The owner's direction: "Esqueça Claude Code e Codex. Foco é no Copilot mesmo. E o foco é ter
um time de agentes orquestrados, loop engineering, tudo bem alinhado entre eles." Keeping
mirrors for two other hosts cost a generation step, a drift check and recipes that were never
validated, and Copilot itself reads `.claude/agents`, `.claude/skills` and `CLAUDE.md`, so the
Claude mirror also loaded every agent, skill and instruction a second time.

## Decision

- GitHub Copilot is the only host: Copilot CLI for missions and evaluation; the same agent
  and skill files are what Copilot in VS Code and the cloud agent read.
- Agents stay in `.github/agents/<name>.agent.md` and skills in
  `.agents/skills/<name>/SKILL.md` (a project skill location Copilot discovers). The
  `.claude/` and `.codex/` mirrors, `CLAUDE.md`, the Claude mission settings and the mirror
  block M1 are removed. M2 fails if any of them reappears.
- Agent `tools` use Copilot's primary aliases (`read`, `search`, `edit`, `execute`,
  `agent`). Copilot ignores unrecognized tool names silently, so M2 rejects any other name,
  and rejects code tools (`edit`, `execute`) on an agent that delegates (`agent`).
- Copilot-specific mechanisms may be used directly: agent front matter fields (`model`,
  `reasoning-effort`, `hooks`; each adopted together with its M2 pin and the checks it
  affects, per ADR-010), repository hooks in `.github/hooks/` (a `preToolUse` hook can
  deny a call with a reason; `postToolUse` can add context for the model), and OpenTelemetry
  traces that link subagents.

## Consequences

- One file per agent and skill, no generated copies, no host recipes to keep in sync.
- The work focuses on the orchestrated team itself: its loops (who checks whom, when work
  goes back for a fix, when it stops) and the alignment between agents, contracts and the
  evaluator.
- Missions in Claude Code or Codex are unsupported. Commit `90a807d` keeps the last version
  with mirrors.
