# AI workforce: maintainer guide

This repository defines a hierarchical AI workforce (`main_session -> orchestrator ->
team_lead -> specialist`) as Markdown agents and skills for GitHub Copilot, the only host
(ADR-009). The plan is in `docs/PLAN.md`; decisions are in `docs/adr/`. This file is for
people and agents maintaining the repository; missions never see it.

## Layout

| Path | Content |
|---|---|
| `.github/agents/*.agent.md` | agents |
| `.agents/skills/*/SKILL.md` | skills |
| `contracts/v2/` | TaskBrief, TeamResult, ApprovalRequest and MemoryEntry JSON Schemas, with examples (`v1` only reads older evidence) |
| `projects/<id>/`, `teams/<team>/memory/` | scoped memory: data, changed only through human-approved proposals |
| `evals/` | golden briefs, reference solutions, evaluator self-tests, eval schemas, baselines |
| `infra/lab/` | lab app and evaluator-owned golden tests |

## Rules

- Follow the `workforce-maintenance` skill for every change to agents, skills, contracts,
  evals or the lab, and run its checks (M2; M3 of `evals/golden/dev/selftest-generator.md`,
  P3 and T1 from `golden-eval` when relevant; T1 grades in a Docker Linux container unless
  `$Grader = 'host'`). Never edit the self-test fixtures by hand: change M3 and regenerate.
- Never start a lab mission or campaign, or spend model credits on one, without the human's
  explicit approval as defined in the `golden-eval` skill.
- Never copy evaluator-owned tests, reference solutions or evidence into a mission workspace.
- Never write project or team memory directly.
- Keep changes surgical, use LF line endings, and write code and docs in English (the
  README is in Portuguese).
