---
name: lab-workspace
description: Creates a disposable mission workspace for one AI-workforce lab task (team agents, skills, contracts, project memory, the lab app without evaluator-owned tests, and the task brief) outside the repository and outside the temp folder, as its own git repository on a mission branch. Use before an interactive or evaluated lab mission.
---

# Lab workspace

A mission never runs in this repository. Each mission gets a disposable workspace under
`<UserProfile>/.ai-workforce/runs/<run-id>`: outside the repository (so the evaluator's tests,
reference solutions and other evidence are not reachable through the host's working-directory
file access) and outside the temp folder (which hosts let agents read). It contains only
committed content (`git archive` of `HEAD`), so commit your changes first.

What the workspace contains, and nothing else:

- the lab app from `infra/lab` **without** `Lab.GoldenTests`, plus the repository `global.json`;
- the team agents listed in `evals/golden/dev/pr/manifest.json` (`team_agents`) in
  `.github/agents/`, `.claude/agents/` and, except `main-session`, `.codex/agents/`;
- the team skills (`team_skills`) in `.agents/skills/` and `.claude/skills/`;
- `contracts/v1/*.schema.json`, `projects/<project_id>/`, `teams/dev/memory/`;
- `.claude/settings.json` from `infra/hosts/claude/settings.mission.json`;
- `mission/brief.json`, the task's golden brief verbatim.

It never contains `Lab.GoldenTests`, `evals/`, reference solutions, `AGENTS.md`, the
`eval-runner` agent or the `golden-eval`, `lab-workspace` and `workforce-maintenance` skills.

## Create a workspace

Run in PowerShell 7.4 or later from inside the repository. Set `$TaskId` (a task id from the
manifest), `$RunId` (unique, `^[a-z0-9][a-z0-9-]{0,79}$`) and optionally `$Receipt` (where to
write the receipt JSON; default `.workforce/workspaces/<run-id>.json`).

```powershell
# W1 create-workspace
$ErrorActionPreference = 'Stop'
if (-not $TaskId -or -not $RunId) { throw 'Set $TaskId and $RunId first.' }
if ($RunId -cnotmatch '^[a-z0-9][a-z0-9-]{0,79}$') { throw "Invalid run id: $RunId" }
$Repo = (git rev-parse --show-toplevel)
$Commit = (git -C $Repo rev-parse HEAD)
$M = Get-Content -Raw -LiteralPath "$Repo/evals/golden/dev/pr/manifest.json" | ConvertFrom-Json
$T = $M.tasks | Where-Object id -eq $TaskId
if (-not $T) { throw "Unknown task: $TaskId" }
if (-not $Receipt) { $Receipt = "$Repo/.workforce/workspaces/$RunId.json" }
$Ws = Join-Path ([Environment]::GetFolderPath('UserProfile')) ".ai-workforce/runs/$RunId"
if (Test-Path -LiteralPath $Ws) { throw "Workspace already exists: $Ws" }
$Stage = "$Repo/.workforce/staging/$RunId"
New-Item -ItemType Directory -Force -Path $Ws, $Stage, (Split-Path $Receipt) | Out-Null

$team = @('global.json', "projects/$($M.project_id)", 'teams/dev/memory', 'infra/hosts/claude/settings.mission.json', $T.brief) +
  @('TaskBrief', 'TeamResult', 'ApprovalRequest', 'MemoryEntry' | ForEach-Object { "contracts/v1/$_.schema.json" }) +
  @($M.team_agents | ForEach-Object { ".github/agents/$_.agent.md"; ".claude/agents/$_.md"; if ($_ -ne 'main-session') { ".codex/agents/$_.toml" } }) +
  @($M.team_skills | ForEach-Object { ".agents/skills/$_"; ".claude/skills/$_" })
git -C $Repo archive --format=tar -o "$Stage/team.tar" $Commit -- @team
if ($LASTEXITCODE) { throw 'git archive (team) failed' }
$lab = 'Lab', 'Lab.Tests', 'Directory.Build.props', 'Directory.Build.targets', '.editorconfig', '.gitignore' | ForEach-Object { "$($M.lab_root)/$_" }
git -C $Repo archive --format=tar -o "$Stage/lab.tar" $Commit -- @lab
if ($LASTEXITCODE) { throw 'git archive (lab) failed' }
Push-Location -LiteralPath $Stage
try {
  tar -x -f team.tar -C $Ws
  if ($LASTEXITCODE) { throw 'tar (team) failed' }
  tar -x -f lab.tar -C $Ws --strip-components (($M.lab_root -split '/').Count)
  if ($LASTEXITCODE) { throw 'tar (lab) failed' }
} finally { Pop-Location; Remove-Item -LiteralPath $Stage -Recurse -Force }

New-Item -ItemType Directory -Force -Path "$Ws/mission" | Out-Null
Move-Item -LiteralPath "$Ws/$($T.brief)" -Destination "$Ws/mission/brief.json"
Move-Item -LiteralPath "$Ws/infra/hosts/claude/settings.mission.json" -Destination "$Ws/.claude/settings.json"
foreach ($d in 'evals', 'infra') { Remove-Item -LiteralPath "$Ws/$d" -Recurse -Force }

$forbidden = @(Get-ChildItem -LiteralPath $Ws -Recurse -Force -File |
  ForEach-Object { [IO.Path]::GetRelativePath($Ws, $_.FullName) -replace '\\', '/' } |
  Where-Object { $_ -match '(?i)golden|reference|(^|/)(evals|eval-runner|golden-eval|lab-workspace|workforce-maintenance)([/.]|$)|(^|/)AGENTS\.md$' })
if ($forbidden) { throw "Forbidden content in workspace: $($forbidden -join ', ')" }

git -C $Ws init -q -b main
git -C $Ws config core.autocrlf false
git -C $Ws add -A
git -C $Ws -c user.name=ai-workforce -c user.email=ai-workforce@localhost -c commit.gpgsign=false commit -q -m "baseline $RunId from $Commit"
if ($LASTEXITCODE) { throw 'baseline commit failed' }
git -C $Ws switch -q -c "mission/$RunId"
dotnet restore "$Ws/$($M.candidate_project)" --locked-mode --verbosity quiet
if ($LASTEXITCODE) { throw 'locked restore failed' }
if (git -C $Ws status --porcelain) { throw 'workspace is not clean after restore' }

[ordered]@{ run_id = $RunId; task_id = $TaskId; workspace = $Ws; workforce_commit = $Commit; baseline = (git -C $Ws rev-parse HEAD); branch = "mission/$RunId"; brief = 'mission/brief.json' } |
  ConvertTo-Json | Set-Content -LiteralPath $Receipt -Encoding utf8NoBOM
Get-Content -LiteralPath $Receipt
```

## Run a mission interactively

Start the host in the workspace with `main-session` and ask it to run the brief. Do not
pre-approve tools: every file write and command then needs your approval in the host, on top
of the protocol approvals `edit_lab` and `execute_tests`.

- GitHub Copilot CLI: `copilot -C <workspace> --agent main-session --sandbox`, then
  `Run the mission for the TaskBrief in mission/brief.json`. `--sandbox` confines shell
  commands, and therefore builds and tests, to the workspace, the temp folder and read-only
  developer tool locations; it refuses to start where the OS sandbox is unsupported.
- Claude Code (not yet validated): from the workspace, `claude --agent main-session`. The
  workspace's `.claude/settings.json` denies built-in and fork subagents, `main-session` and
  `eval-runner` as subagents, and web access, limits subagent nesting to two levels and
  disables background tasks, so delegation stays sequential.
- OpenAI Codex (not yet validated): from the workspace,
  `codex --cd <workspace> --sandbox workspace-write --ask-for-approval on-request` (no
  network in that sandbox mode), with the prompt `Read and follow
  .github/agents/main-session.agent.md as your instructions, then run the mission for the
  TaskBrief in mission/brief.json`. Custom Codex agents inherit the session's sandbox and
  approvals, so read-only roles are read-only by instruction only; older Codex releases may
  also limit subagent nesting to one level, which stops dev-lead from delegating.

Generated code runs on this machine as your user. Only a host command sandbox confines it;
the Claude Code and Codex sandbox options are not validated here. Use the lab only.

## Remove a workspace

Workspaces are disposable. Delete one only by its exact path, for example
`Remove-Item -LiteralPath "$HOME/.ai-workforce/runs/<run-id>" -Recurse -Force`, after you no
longer need it. Never delete the parent folder.