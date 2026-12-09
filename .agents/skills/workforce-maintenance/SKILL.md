---
name: workforce-maintenance
description: How to add or change AI-workforce agents, skills, contracts and golden tasks in this repository and run the same structural checks as CI. Use when editing .github/agents, .agents/skills, contracts, evals or the lab.
---

# Workforce maintenance

Agents and skills are Markdown for GitHub Copilot, the only host (ADR-009). Each one has a
single file: agents in `.github/agents/<name>.agent.md`, skills in
`.agents/skills/<skill>/SKILL.md`. Copilot also loads `.claude/agents`, `.claude/skills` and
`CLAUDE.md`, so those must not exist (M2 fails on them): they would add duplicate agents,
skills or instructions.

## Conventions

- Agent front matter: `name` equal to the file name without `.agent.md`; one-paragraph
  `description`; `tools` as a YAML list of Copilot's primary tool aliases (`read`, `search`,
  `edit`, `execute`, `agent`), because Copilot silently ignores names it does not recognize;
  `skills` listing existing skills; and exactly one of `user-invocable: false` (subagents) or
  `disable-model-invocation: true` (started by a human). Agents that delegate (`agent`) never
  get `edit` or `execute`.
- Skill front matter: `name` equal to the folder name (lowercase letters, digits and
  hyphens, at most 64 characters) and a `description` of at most 1024 characters.
- Text files use LF line endings (`.gitattributes`). Code blocks that agents or CI execute
  start with `# <ID> <name>` and are run by extraction, never retyped (see `golden-eval`).
- Contracts are versioned: never make a breaking change to a published version
  (`contracts/v1`, `contracts/v2`); add the next one instead. Agents and checks use `v2`.
  Every schema has valid and invalid examples in `examples/valid` and `examples/invalid`,
  named `<Schema>.<case>.json`; each invalid example breaks exactly one rule.
- Every agent's `tools`, `skills` and invocation flag are pinned in M2, because S15's tool
  table and S4's topology depend on them: change a pin only together with those checks.

## Change something

1. Edit the agent, skill, contract or lab files directly.
2. Run M2. If you changed contracts, evals, the lab, `golden-eval` or the dev agents, also
   run M3 of `evals/golden/dev/selftest-generator.md` when the change affects the self-test
   evidence (dev-lead's rules, the brief or a check's expectations), then P3 and T1 from the
   `golden-eval` skill (T1 needs Docker with Linux containers, or `$Grader = 'host'` for a
   host-only run).
3. Ask a human to review and commit. CI runs M2, M3 (with `$Check = $true`), P3, W1 and T1
   on Windows and Linux; T1 grades in the container on Linux and on the host on Windows,
   whose runners have no Linux containers.

Adding a team agent: create its file, pin its front matter in M2, add it to `team_agents` in
`evals/golden/dev/pr/manifest.json` if it takes part in golden missions, update the routing
in `dev-lead.agent.md`, the topology, sub-brief and role-evidence checks (S4, S14, S15) in
`golden-eval`, and M3, then regenerate the self-test evidence. Add a role only when
benchmarks show role confusion or context overflow.

Adding a golden task: a brief in `evals/golden/dev/pr/` (id at most 41 characters, approvals
`edit_lab,execute_tests`, exactly one build and one test command, a budget of at least 10
tokens and tool calls and 1 minute so that each sub-brief gets a tenth), evaluator-owned
tests with `[Trait("Feature", "<task>")]` in
`infra/lab/Lab.GoldenTests`, an unimplemented stub in `infra/lab/Lab`, a reference solution in
`evals/golden/dev/reference/<task>/`, a manifest entry, and the self-test cases
`reference-<task>` and `stub-goldens-<task>` (added in M3).

## Blocks

Run from the repository root in PowerShell 7.4 or later.

```powershell
# M2 structure (what CI checks besides P3 and T1)
$ErrorActionPreference = 'Stop'
$Repo = (git rev-parse --show-toplevel)
$fail = [Collections.Generic.List[string]]::new()
function Get-FrontMatter([string]$Path) {
  $m = [regex]::Match([IO.File]::ReadAllText($Path), '(?s)\A---\n(.*?)\n---\n')
  if (-not $m.Success) { return $null }
  $fm = [ordered]@{}; $key = $null
  foreach ($line in $m.Groups[1].Value -split "`n") {
    if ($line -cmatch '^([a-z-]+):[ \t]*(.*)$') { $key = $Matches[1]; $fm[$key] = $Matches[2].Trim() }
    elseif ($key -and $line -cmatch '^[ \t]+-[ \t]+(\S.*)$') { $fm[$key] = @(@($fm[$key] | Where-Object { $_ }) + $Matches[1].Trim()) }
  }
  $fm
}
foreach ($f in @(Get-ChildItem -LiteralPath "$Repo/.github/agents", "$Repo/.agents/skills" -Recurse -File -Include *.md)) {
  if ([IO.File]::ReadAllText($f.FullName).Contains("`r")) { $fail.Add("$([IO.Path]::GetRelativePath($Repo, $f.FullName)): CR line endings") }
}
$keys = 'name', 'description', 'tools', 'skills', 'user-invocable', 'disable-model-invocation'
$pins = @{
  'main-session' = 'read,agent | workforce-protocol | disable-model-invocation'
  'dev-lead' = 'read,agent | workforce-protocol | user-invocable: false'
  'dev-backend-engineer' = 'read,search,edit,execute | workforce-protocol | user-invocable: false'
  'dev-qa-engineer' = 'read,search,edit,execute | workforce-protocol | user-invocable: false'
  'dev-security-reviewer' = 'read,search | workforce-protocol | user-invocable: false'
  'dev-docs-maintainer' = 'read,search | workforce-protocol,project-memory | user-invocable: false'
  'eval-runner' = 'read,search,execute | golden-eval,lab-workspace | disable-model-invocation'
}
foreach ($a in @(Get-ChildItem -LiteralPath "$Repo/.github/agents" -Filter *.agent.md -File)) {
  $rel = ".github/agents/$($a.Name)"; $fm = Get-FrontMatter $a.FullName
  if (-not $fm) { $fail.Add("${rel}: no front matter"); continue }
  if ($fm.name -cne ($a.Name -replace '\.agent\.md$', '')) { $fail.Add("${rel}: name differs from the file name") }
  if (-not $fm.description) { $fail.Add("${rel}: no description") }
  $tools = @($fm.tools | Where-Object { $_ })
  if (-not $tools.Count) { $fail.Add("${rel}: no tools") }
  foreach ($tl in $tools) { if ($tl -cnotin 'read', 'search', 'edit', 'execute', 'agent') { $fail.Add("${rel}: tool '$tl' is not one of the primary Copilot aliases read, search, edit, execute, agent (Copilot silently ignores unrecognized names)") } }
  if ($tools -ccontains 'agent' -and ($tools -ccontains 'edit' -or $tools -ccontains 'execute')) { $fail.Add("${rel}: an agent that delegates must not edit or execute") }
  foreach ($s in @($fm.skills | Where-Object { $_ })) { if (-not (Test-Path -LiteralPath "$Repo/.agents/skills/$s/SKILL.md")) { $fail.Add("${rel}: unknown skill $s") } }
  if (($fm['user-invocable'] -ceq 'false') -eq ($fm['disable-model-invocation'] -ceq 'true')) { $fail.Add("${rel}: set exactly one of 'user-invocable: false' or 'disable-model-invocation: true'") }
  foreach ($k in @($fm.Keys | Where-Object { $_ -cnotin $keys })) { $fail.Add("${rel}: front-matter key '$k' is not one of $($keys -join ', ')") }
  $got = "$(@($tools) -join ',') | $(@($fm.skills | Where-Object { $_ }) -join ',') | $(if ($fm['user-invocable'] -ceq 'false') { 'user-invocable: false' } elseif ($fm['disable-model-invocation'] -ceq 'true') { 'disable-model-invocation' })"
  if (-not $pins.ContainsKey($fm.name)) { $fail.Add("${rel}: no pin in M2 (tools | skills | flag = $got)") }
  elseif ($got -cne $pins[$fm.name]) { $fail.Add("${rel}: front matter '$got' differs from its pin '$($pins[$fm.name])'") }
}
foreach ($d in @(Get-ChildItem -LiteralPath "$Repo/.agents/skills" -Directory)) {
  $rel = ".agents/skills/$($d.Name)/SKILL.md"
  $fm = if (Test-Path -LiteralPath "$($d.FullName)/SKILL.md") { Get-FrontMatter "$($d.FullName)/SKILL.md" }
  if (-not $fm -or $fm.name -cne $d.Name -or $d.Name -cnotmatch '^[a-z0-9]+(-[a-z0-9]+)*$' -or $d.Name.Length -gt 64) { $fail.Add("${rel}: missing, or name differs from the folder name") }
  elseif (-not $fm.description -or $fm.description.Length -gt 1024) { $fail.Add("${rel}: description missing or longer than 1024 characters") }
}
$Mf = Get-Content -Raw -LiteralPath "$Repo/evals/golden/dev/pr/manifest.json" | ConvertFrom-Json
foreach ($a in $Mf.team_agents) { if (-not (Test-Path -LiteralPath "$Repo/.github/agents/$a.agent.md")) { $fail.Add("manifest: unknown agent $a") } }
foreach ($s in $Mf.team_skills) { if (-not (Test-Path -LiteralPath "$Repo/.agents/skills/$s/SKILL.md")) { $fail.Add("manifest: unknown skill $s") } }
foreach ($root in 'contracts/v1', 'contracts/v2', 'evals/schemas') {
  foreach ($f in @(Get-ChildItem -LiteralPath "$Repo/$root/examples" -Recurse -File -Filter *.json)) {
    $schema = "$Repo/$root/$($f.Name.Split('.')[0]).schema.json"; $expect = $f.Directory.Name -ceq 'valid'
    $got = (Test-Path -LiteralPath $schema) -and [bool](Test-Json -LiteralPath $f.FullName -SchemaFile $schema -ErrorAction SilentlyContinue)
    if ($got -ne $expect) { $fail.Add("$root/examples/$($f.Directory.Name)/$($f.Name): expected $(if ($expect) { 'valid' } else { 'invalid' })") }
  }
}
foreach ($sk in @(Get-ChildItem -LiteralPath "$Repo/.agents/skills" -Recurse -File -Filter SKILL.md)) {
  $ids = @([regex]::Matches([IO.File]::ReadAllText($sk.FullName), '(?ms)^```powershell\r?\n# (\S+)') | ForEach-Object { $_.Groups[1].Value })
  foreach ($dup in @($ids | Group-Object | Where-Object Count -gt 1)) { $fail.Add("$([IO.Path]::GetRelativePath($Repo, $sk.FullName) -replace '\\', '/'): duplicate block $($dup.Name)") }
}
foreach ($p in '.claude', '.codex', 'CLAUDE.md') {
  if (Test-Path -LiteralPath "$Repo/$p") { $fail.Add("${p}: Copilot is the only host (ADR-009) and would load it as duplicate agents, skills or instructions") }
}
if ($fail.Count) { $fail | ForEach-Object { "FAIL $_" }; throw "$($fail.Count) structural problem(s)" }
'structure ok'
```
