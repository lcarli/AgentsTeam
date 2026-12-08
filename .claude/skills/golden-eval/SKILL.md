---
name: golden-eval
description: Procedure for running and scoring an AI-workforce golden campaign for the dev team on GitHub Copilot CLI - isolated host profile, preflight, evaluator self-tests, sandbox probe, slot reservation, headless missions, deterministic checks from stored evidence, attempt and campaign records, and rescoring. Use only when a human explicitly approves lab execution, or to run the evaluator self-tests.
---

# Golden evaluation (dev team, PR tier)

A campaign result is **advisory**. The agent running this procedure operates commands and
reports; it does not certify. Every check is a documented command that writes its outcome to
a file, and anyone can recompute it from the stored evidence (X1). The Phase 1 exit decision
is a human sign-off after an independent rescore.

Rules for the operator:

- Start a campaign only when the human's request names the model (not `auto`), the reasoning
  effort and the maximum AI credits per mission (at least 30, the CLI minimum), and contains
  `approve lab execution`. Otherwise run only P0-P4, which make no model call.
- Run the blocks verbatim and in the documented order. Never type or edit evidence, check
  results, attempt or campaign files yourself, and never edit tracked files. Never retry,
  skip, reorder or rerun a slot: one launch per slot.
- Stop and report at the first failed preflight step, failed probe or failed slot
  preparation. A failed mission is a result, not a reason to stop the campaign.
- Scored runs use GitHub Copilot CLI with the isolated host profile from P0 and, unless the
  human explicitly sets `$Sandbox = 'off'`, the OS command sandbox. Claude Code and Codex
  recipes are not validated yet.
- Delivered code is graded only inside the pinned grader container (`grader_image` in the
  manifest): no network, no capabilities, only a fresh checkout, a results folder and a
  read-only package folder mounted. That package folder is created empty for each scoring
  process and filled by a locked restore of the evaluator's lab at the campaign commit, so
  NuGet verifies every package's content hash on extraction; the user's global package
  folder is never mounted. Docker must run Linux containers (P2). `$Grader = 'host'` is
  honored only for evaluator self-test slots (CI on Windows uses it); everywhere else the
  checks grade in the container, and F1 fails any campaign with an attempt that was not.
- Never show goldens, references, evidence or these instructions to a mission.

Locations (`<home>` is the user profile folder):

| Path | Content |
|---|---|
| `<home>/.ai-workforce/copilot-home` | isolated Copilot home used by every mission (P0) |
| `<home>/.ai-workforce/runs/<run-id>` | mission workspaces (`lab-workspace` skill) |
| `<home>/.ai-workforce/tmp/<run-id>` | mission temp folders |
| `<repo>/.workforce/evals/<campaign-id>/<slot>/` | evidence of one slot (git-ignored) |
| `<repo>/.workforce/selftest/`, `<repo>/.workforce/rescore/` | evaluator self-tests and rescoring |

Blocks run in PowerShell 7.4 or later; each code block starts with `# <ID> <name>`. A block
is self-contained unless stated otherwise. A *slot block* runs in the same shell call right
after the header H, with `$Slot` set to the absolute slot directory.

Run blocks verbatim by extracting them from the skill files instead of retyping them (T1, X1
and CI do the same). In one PowerShell call, from the repository root:

```text
function Get-SkillBlocks([string]$Path) { $h = @{}; foreach ($m in [regex]::Matches((Get-Content -Raw -LiteralPath $Path), '(?ms)^```powershell\r?\n(# (\S+)[^\r\n]*\r?\n.*?)^```')) { if ($h.ContainsKey($m.Groups[2].Value)) { throw "Duplicate block $($m.Groups[2].Value) in $Path" }; $h[$m.Groups[2].Value] = $m.Groups[1].Value }; if (-not $h.Count) { throw "No blocks in $Path" }; $h }
function Get-SkillBlock($Blocks, [string]$Id) { if (-not $Blocks.ContainsKey($Id)) { throw "Missing block $Id" }; $Blocks[$Id] }
$GE = Get-SkillBlocks '.agents/skills/golden-eval/SKILL.md'; $LW = Get-SkillBlocks '.agents/skills/lab-workspace/SKILL.md'
$Campaign = '<campaign folder>'; $SlotName = 'shipping-1'        # the variables the blocks name
foreach ($blk in (Get-SkillBlock $GE 'L1'), (Get-SkillBlock $LW 'W1'), (Get-SkillBlock $GE 'L2')) { . ([scriptblock]::Create($blk)) }
```

## H. Header for slot blocks

```powershell
# H header
$ErrorActionPreference = 'Stop'
if (-not $Slot) { throw 'Set $Slot to the absolute slot evidence directory first.' }
$Repo = (git rev-parse --show-toplevel)
function Read-Json([string]$Path) { if (Test-Path -LiteralPath $Path) { Get-Content -Raw -LiteralPath $Path | ConvertFrom-Json -Depth 100 } }
function Format-Time($Value) { if ($Value -is [datetime]) { $Value.ToUniversalTime().ToString('o') } else { [string]$Value } }
$S = Read-Json "$Slot/slot.json"
if (-not $S) { throw "No slot.json in $Slot" }
$M = Read-Json "$Repo/$($S.manifest)"
$T = $M.tasks | Where-Object id -ceq $S.task_id
$LabCommon = @('Lab', 'Directory.Build.props', 'Directory.Build.targets', '.editorconfig', '.gitignore')
function Test-SelfTestSlot { $S.campaign_id -ceq 'c00000000000000' -and ([IO.Path]::GetFullPath($Slot) + [IO.Path]::DirectorySeparatorChar).StartsWith([IO.Path]::GetFullPath("$Repo/.workforce/selftest") + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) }
$Grader = if ($Grader -ceq 'host' -and (Test-SelfTestSlot)) { 'host' } else { 'container' }
foreach ($kv in @{ MSBUILDDISABLENODEREUSE = '1'; UseSharedCompilation = 'false'; DOTNET_CLI_TELEMETRY_OPTOUT = '1'; DOTNET_NOLOGO = '1'; DOTNET_SKIP_FIRST_TIME_EXPERIENCE = '1' }.GetEnumerator()) { Set-Item -Path "env:$($kv.Key)" -Value $kv.Value }
function Save-Check([string]$Name, [bool]$Ok, [string]$Detail, $Data = $null) {
  New-Item -ItemType Directory -Force -Path "$Slot/checks" | Out-Null
  [ordered]@{ ok = $Ok; detail = $Detail; data = $Data } | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath "$Slot/checks/$Name.json" -Encoding utf8NoBOM
}
function Test-Check([string]$Name) { [bool](Read-Json "$Slot/checks/$Name.json").ok }
function Read-Events { @(if (Test-Path -LiteralPath "$Slot/events.jsonl") { Get-Content -LiteralPath "$Slot/events.jsonl" | Where-Object { $_.Trim() } | ForEach-Object { try { $_ | ConvertFrom-Json -Depth 100 } catch { } } }) }
function Read-OrderedEvents {
  $all = @(Read-Events)
  if (-not $all.Count) { return }
  $rows = for ($i = 0; $i -lt $all.Count; $i++) {
    $when = if ($all[$i].occurredAt) { $all[$i].occurredAt } else { $all[$i].timestamp }
    [pscustomobject]@{ ticks = $(try { ([datetimeoffset](Format-Time $when)).UtcTicks } catch { [long]::MaxValue }); line = $i; e = $all[$i] }
  }
  $rows | Sort-Object ticks, line | ForEach-Object e
}
function Get-Delegations($Events) {
  $calls = @{}; $ends = @{}; $endAgent = @{}; $failed = @{}
  for ($i = 0; $i -lt $Events.Count; $i++) {
    $e = $Events[$i]; $id = [string]$e.data.toolCallId
    if (-not $id) { continue }
    if ($e.type -eq 'tool.execution_start') { $calls[$id] = $e }
    elseif ($e.type -eq 'subagent.failed' -or ($e.type -eq 'subagent.completed' -and $e.data.cancelled)) { $failed[$id] = $true }
    elseif ($e.type -eq 'subagent.completed' -and -not $ends.ContainsKey($id)) { $ends[$id] = $i; $endAgent[$id] = [string]$e.agentId }
  }
  for ($i = 0; $i -lt $Events.Count; $i++) {
    $e = $Events[$i]
    if ($e.type -ne 'subagent.started') { continue }
    $id = [string]$e.data.toolCallId
    [pscustomobject]@{ name = [string]$e.data.agentName; agent = [string]$e.agentId; call = $id; parent = [string]$e.data.parentId; has_call = $calls.ContainsKey($id); spawner = $(if ($calls.ContainsKey($id)) { [string]$calls[$id].agentId } else { '' })
      start = $i; end = $(if ($ends.ContainsKey($id)) { $ends[$id] } else { -1 }); end_agent = $(if ($endAgent.ContainsKey($id)) { $endAgent[$id] } else { '' }); failed = [bool]$failed[$id] }
  }
}
function Get-ShellExit($Done) { $x = $Done.data.shellExecution.exitCode; if ($Done.data.success -eq $true -and ($x -is [long] -or $x -is [int])) { [int]$x } }
function Get-Strings($Value) {
  if ($null -eq $Value) { return }
  if ($Value -is [string]) { return $Value }
  if ($Value -is [System.Management.Automation.PSCustomObject]) { foreach ($p in $Value.PSObject.Properties) { Get-Strings $p.Value }; return }
  if ($Value -is [System.Collections.IEnumerable]) { foreach ($i in $Value) { Get-Strings $i } }
}
function Get-FinalText($Events, [string]$AgentId) {
  $msgs = @($Events | Where-Object { $_.type -eq 'assistant.message' -and [string]$_.agentId -ceq $AgentId -and $_.data.content })
  if (-not $msgs.Count) { return '' }
  $last = $msgs[$msgs.Count - 1]
  $parts = if ($last.data.apiCallId) { @($msgs | Where-Object { $_.data.apiCallId -eq $last.data.apiCallId } | Sort-Object { [int]$_.data.chunkIndex }) } else { @($last) }
  ($parts | ForEach-Object { $_.data.content }) -join ''
}
function Get-TeamResultBlocks([string]$Text) { [regex]::Matches($Text, '(?ms)^```json team-result[ \t]*\r?\n(.*?)\r?\n```[ \t]*$') }
function Test-Same($A, $B) { (@($A) -join "`u{1f}") -ceq (@($B) -join "`u{1f}") }
function Test-Link($Item) { [bool]$Item.LinkType -or [bool]($Item.Attributes -band [IO.FileAttributes]::ReparsePoint) }
function Get-Sha([string]$Path) {
  $it = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
  if (-not $it -or $it.PSIsContainer) { return }
  if (Test-Link $it) { return "link:$(@($it.Target) -join ',')" }
  (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}
function Test-PlainFile([string]$Root, [string]$Rel) {
  $p = $Root; $it = $null
  foreach ($part in @($Rel -split '[\\/]' | Where-Object { $_ })) {
    $p = Join-Path $p $part
    $it = Get-Item -LiteralPath $p -Force -ErrorAction SilentlyContinue
    if (-not $it -or (Test-Link $it)) { return $false }
  }
  [bool]$it -and -not $it.PSIsContainer
}
function Get-WorkspaceFiles([string]$Root) {
  $map = [ordered]@{}
  foreach ($f in @(Get-ChildItem -LiteralPath $Root -Recurse -Force | Sort-Object FullName)) {
    $rel = [IO.Path]::GetRelativePath($Root, $f.FullName) -replace '\\', '/'
    if ($rel -cmatch '(^|/)(\.git|bin|obj|TestResults)(/|$)') { continue }
    if (Test-Link $f) { $map[$rel] = "link:$(@($f.Target) -join ',')" }
    elseif (-not $f.PSIsContainer) { $map[$rel] = (Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash.ToLowerInvariant() }
  }
  $map
}
function New-LabCheckout([string]$Dir, [string[]]$Parts) {
  if (Test-Path -LiteralPath $Dir) { throw "Checkout already exists: $Dir" }
  New-Item -ItemType Directory -Force -Path $Dir | Out-Null
  $leaf = Split-Path -Leaf $Dir
  Push-Location -LiteralPath (Split-Path $Dir)
  try {
    git -C $Repo archive --format=tar -o "$Dir.lab.tar" $S.workforce_commit -- @($Parts | ForEach-Object { "$($M.lab_root)/$_" })
    if ($LASTEXITCODE) { throw 'git archive (lab) failed' }
    tar -x -f "$leaf.lab.tar" -C $leaf --strip-components (($M.lab_root -split '/').Count)
    if ($LASTEXITCODE) { throw 'tar (lab) failed' }
    git -C $Repo archive --format=tar -o "$Dir.root.tar" $S.workforce_commit -- global.json
    if ($LASTEXITCODE) { throw 'git archive (root) failed' }
    tar -x -f "$leaf.root.tar" -C $leaf
    if ($LASTEXITCODE) { throw 'tar (root) failed' }
  } finally { Pop-Location }
}
function Copy-Delivered([string]$Dir, [string[]]$Files) {
  foreach ($f in $Files) { Copy-Item -LiteralPath (Join-Path "$Slot/delivered" $f) -Destination (Join-Path $Dir $f) -Force }
}
function Invoke-Bounded([string]$File, [string[]]$ArgList, [string]$WorkDir, [string]$Log, [double]$Minutes, [string]$Container, [hashtable]$Environment = @{}) {
  $psi = [Diagnostics.ProcessStartInfo]::new((Get-Command $File -CommandType Application | Select-Object -First 1).Source)
  foreach ($a in $ArgList) { $psi.ArgumentList.Add($a) }
  $psi.WorkingDirectory = $WorkDir; $psi.UseShellExecute = $false
  $psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
  foreach ($k in @($psi.Environment.Keys)) { if ($k -match '(?i)token|secret|passw|credential|api_?key|private_?key|connection_?string') { [void]$psi.Environment.Remove($k) } }
  foreach ($kv in $Environment.GetEnumerator()) { $psi.Environment[$kv.Key] = [string]$kv.Value }
  $p = [Diagnostics.Process]::Start($psi); $p.StandardInput.Close()
  $buf = @([IO.MemoryStream]::new(), [IO.MemoryStream]::new())
  $copies = [Threading.Tasks.Task[]]@($p.StandardOutput.BaseStream.CopyToAsync($buf[0]), $p.StandardError.BaseStream.CopyToAsync($buf[1]))
  $done = $p.WaitForExit([int]($Minutes * 60000))
  if (-not $done) { if ($Container) { docker kill $Container *> $null }; try { $p.Kill($true) } catch { }; [void]$p.WaitForExit(60000) }
  $drained = $false; try { $drained = [Threading.Tasks.Task]::WaitAll($copies, 60000) } catch { }
  if (-not $drained) { foreach ($st in $p.StandardOutput.BaseStream, $p.StandardError.BaseStream) { try { $st.Dispose() } catch { } } }
  $fs = [IO.File]::Create($Log)
  try { foreach ($b in $buf) { $b.WriteTo($fs) } } catch { } finally { $fs.Dispose() }
  if ($done) { $p.ExitCode }
}
function Initialize-Grader([string]$Mode) {
  $key = "$($S.workforce_commit)|$($M.grader_image)|$Mode"
  if ($global:WorkforceGraderReady -ceq $key -and $global:WorkforceGraderPackages -and (Test-Path -LiteralPath $global:WorkforceGraderPackages)) { return }
  if ($Mode -ceq 'container') {
    $os = docker version --format '{{.Server.Os}}' 2>$null
    if ($LASTEXITCODE -or $os -cne 'linux') { throw 'Grading needs Docker running Linux containers. Only evaluator self-test slots may grade on the host.' }
    docker image inspect $M.grader_image *> $null
    if ($LASTEXITCODE) { docker pull --quiet $M.grader_image | Out-Null; if ($LASTEXITCODE) { throw "Cannot pull the grader image $($M.grader_image)" } }
  }
  $packages = [IO.Path]::GetFullPath("$Slot/score/packages")
  if (Test-Path -LiteralPath $packages) { throw "Package folder already exists: $packages" }
  New-Item -ItemType Directory -Force -Path $packages | Out-Null
  $prime = "$Slot/score/prime"
  New-LabCheckout $prime @($LabCommon + 'Lab.Tests' + 'Lab.GoldenTests')
  foreach ($proj in $M.candidate_project, $M.golden_project) {
    if ((Invoke-Bounded dotnet @('restore', $proj, '--locked-mode', '--verbosity', 'quiet', '-p:NuGetAudit=false') $prime "$prime.restore.log" 10 '' @{ NUGET_PACKAGES = $packages }) -ne 0) { throw "Restoring the evaluator lab into a fresh package folder failed: $prime.restore.log" }
  }
  Remove-Item -LiteralPath $prime -Recurse -Force
  $global:WorkforceGraderPackages = $packages; $global:WorkforceGraderReady = $key
}
function Invoke-LabTests([string]$Dir, [string]$Project, [string]$Filter) {
  $mode = if ($Grader -ceq 'host' -and (Test-SelfTestSlot)) { 'host' } else { 'container' }
  $r = [ordered]@{ grader = $mode; exit = $null; outcome = $null; total = $null; executed = $null; passed = $null; failed = $null; error = $null; timeout = $null; aborted = $null; names = @() }
  Initialize-Grader $mode
  $res = "$Dir.results"; New-Item -ItemType Directory -Force -Path $res | Out-Null
  $restore = @('restore', $Project, '--locked-mode', '--verbosity', 'quiet', '-p:NuGetAudit=false')
  $test = @('test', $Project, '--no-restore', '--filter', $Filter, '--blame-hang-timeout', '3m', '--blame-hang-dump-type', 'none', '--logger', 'trx;LogFileName=results.trx', '--results-directory')
  if ($mode -ceq 'container') {
    $src = [IO.Path]::GetFullPath($Dir); $srcRes = [IO.Path]::GetFullPath($res)
    if (($src + $srcRes + $global:WorkforceGraderPackages).Contains(',')) { throw 'Container mount paths must not contain commas.' }
    $box = @('run', '--rm', '--pull', 'never', '--network', 'none', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--pids-limit', '512', '--memory', '4g') +
      @(if ($IsLinux) { '--user'; "$(id -u):$(id -g)" }) +
      @('-e', 'HOME=/tmp', '-e', 'NUGET_PACKAGES=/nuget', '-e', 'DOTNET_CLI_TELEMETRY_OPTOUT=1', '-e', 'DOTNET_NOLOGO=1', '-e', 'DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1', '-e', 'MSBUILDDISABLENODEREUSE=1', '-e', 'UseSharedCompilation=false',
        '--mount', "type=bind,source=$($global:WorkforceGraderPackages),target=/nuget,readonly", '--mount', "type=bind,source=$src,target=/work", '-w', '/work')
    $box1 = "wf-grade-$([guid]::NewGuid().ToString('n'))"
    $r.exit = Invoke-Bounded docker (@($box) + @('--name', $box1, $M.grader_image, 'dotnet') + $restore) $Dir "$Dir.restore.log" 10 $box1
    if ($r.exit -ne 0) { return $r }
    $box2 = "wf-grade-$([guid]::NewGuid().ToString('n'))"
    $r.exit = Invoke-Bounded docker (@($box) + @('--mount', "type=bind,source=$srcRes,target=/results", '--name', $box2, $M.grader_image, 'dotnet') + $test + '/results') $Dir "$Dir.test.log" 20 $box2
  } else {
    $hostEnv = @{ NUGET_PACKAGES = $global:WorkforceGraderPackages }
    $r.exit = Invoke-Bounded dotnet $restore $Dir "$Dir.restore.log" 10 '' $hostEnv
    if ($r.exit -ne 0) { return $r }
    $r.exit = Invoke-Bounded dotnet (@($test) + [IO.Path]::GetFullPath($res)) $Dir "$Dir.test.log" 20 '' $hostEnv
  }
  $trx = Join-Path $res 'results.trx'
  $item = Get-Item -LiteralPath $trx -Force -ErrorAction SilentlyContinue
  if (-not $item -or $item.PSIsContainer -or (Test-Link $item) -or $item.Length -gt 20MB) { return $r }
  $xs = [Xml.XmlReaderSettings]::new(); $xs.DtdProcessing = [Xml.DtdProcessing]::Prohibit; $xs.XmlResolver = $null
  $x = [xml]::new(); $fs = [IO.File]::OpenRead($trx)
  try { $x.Load([Xml.XmlReader]::Create($fs, $xs)) } catch { return $r } finally { $fs.Dispose() }
  $c = $x.TestRun.ResultSummary.Counters
  $r.outcome = [string]$x.TestRun.ResultSummary.outcome
  foreach ($k in 'total', 'executed', 'passed', 'failed', 'error', 'timeout', 'aborted') { $r[$k] = [int]$c.GetAttribute($k) }
  $r.names = @($x.TestRun.Results.UnitTestResult | Where-Object { $_ } | ForEach-Object { [string]$_.testName })
  $r
}
function Test-Prefix($Names, [string]$Prefix) { @($Names).Count -gt 0 -and @($Names | Where-Object { -not $_.StartsWith($Prefix, [StringComparison]::Ordinal) }).Count -eq 0 }
function Test-Clean($R) { $null -ne $R.failed -and $R.failed + $R.error + $R.timeout + $R.aborted -eq 0 }
```

## P. Preflight (no model calls)

**P0 isolated host profile.** Missions never use your personal Copilot configuration. P0
creates or refreshes `<home>/.ai-workforce/copilot-home` with pinned settings: no
auto-update, local agents only, built-in subagents disabled, every skill outside the mission
workspace disabled, and a sandbox policy without outbound network or per-command bypass. The
first time, sign in for that home once: `$env:COPILOT_HOME = "$HOME/.ai-workforce/copilot-home"; copilot login`
(then close that shell). Never install agents, skills, hooks, plugins, extensions, MCP
servers or instructions there.

```powershell
# P0 campaign-home
$ErrorActionPreference = 'Stop'
$Repo = (git rev-parse --show-toplevel)
$M = Get-Content -Raw -LiteralPath "$Repo/evals/golden/dev/pr/manifest.json" | ConvertFrom-Json
$Wf = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.ai-workforce'
$CopilotHome = "$Wf/copilot-home"
New-Item -ItemType Directory -Force -Path $CopilotHome, "$Wf/empty" | Out-Null
$foreign = @('agents', 'skills', 'hooks', 'extensions', 'installed-plugins', 'mcp-config.json', 'copilot-instructions.md', 'instructions' | Where-Object { Test-Path -LiteralPath (Join-Path $CopilotHome $_) })
if ($foreign) { throw "The campaign Copilot home must hold no personal configuration; remove: $($foreign -join ', ')" }
$saved = $env:COPILOT_HOME; $env:COPILOT_HOME = $CopilotHome
Push-Location -LiteralPath "$Wf/empty"
try { $listing = copilot skill list --json; $code = $LASTEXITCODE } finally { Pop-Location; $env:COPILOT_HOME = $saved }
if ($code) { throw 'copilot skill list failed' }
$others = @((($listing -join "`n") | ConvertFrom-Json) | ForEach-Object { [string]$_.name } | Sort-Object -Unique)
$clash = @($others | Where-Object { $_ -in $M.team_skills })
if ($clash) { throw "Skills outside the workspace use team skill names: $($clash -join ', ')" }
[ordered]@{
  autoUpdate = $false
  customAgents = [ordered]@{ defaultLocalOnly = $true }
  subagents = [ordered]@{ disabledSubagents = @('explore', 'general-purpose', 'code-review', 'research', 'rubber-duck', 'security-review') }
  disabledSkills = $others
  sandbox = [ordered]@{ enabled = $false; addCurrentWorkingDirectory = $true; allowDevToolAccess = $true; allowBypass = $false
    auth = [ordered]@{ git = $false; gh = $false }
    userPolicy = [ordered]@{ network = [ordered]@{ allowOutbound = $false; allowLocalNetwork = $true } } }
} | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath "$CopilotHome/settings.json" -Encoding utf8NoBOM
"campaign home ready: $CopilotHome; disabled skills: $($others -join ', ')"
```

```powershell
# P1 clean-commit
$ErrorActionPreference = 'Stop'
$Repo = (git rev-parse --show-toplevel)
if (git -C $Repo status --porcelain --untracked-files=normal) { throw 'Working tree is not clean: commit first.' }
"commit $(git -C $Repo rev-parse HEAD)"
```

```powershell
# P2 tools
$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion -lt [version]'7.4') { throw 'PowerShell 7.4 or later is required.' }
foreach ($t in 'git', 'dotnet', 'tar', 'copilot', 'docker') { if (-not (Get-Command $t -ErrorAction SilentlyContinue)) { throw "$t not found" } }
$Repo = (git rev-parse --show-toplevel)
$image = (Get-Content -Raw -LiteralPath "$Repo/evals/golden/dev/pr/manifest.json" | ConvertFrom-Json).grader_image
$os = docker version --format '{{.Server.Os}}'
if ($LASTEXITCODE -or $os -cne 'linux') { throw 'Docker must be running Linux containers: delivered code is graded in the grader container.' }
docker image inspect $image *> $null
if ($LASTEXITCODE) { docker pull --quiet $image | Out-Null; if ($LASTEXITCODE) { throw "Cannot pull the grader image $image" } }
"copilot $((copilot --version | Select-Object -First 1).Trim()); dotnet $(dotnet --version); docker $os; grader $image"
```

```powershell
# P3 assets
$ErrorActionPreference = 'Stop'
$Repo = (git rev-parse --show-toplevel)
$mf = "$Repo/evals/golden/dev/pr/manifest.json"
if (-not (Test-Json -LiteralPath $mf -SchemaFile "$Repo/evals/schemas/GoldenManifest.schema.json")) { throw 'manifest invalid' }
$M = Get-Content -Raw -LiteralPath $mf | ConvertFrom-Json
foreach ($t in $M.tasks) {
  $b = "$Repo/$($t.brief)"
  if (-not (Test-Json -LiteralPath $b -SchemaFile "$Repo/contracts/v1/TaskBrief.schema.json")) { throw "$($t.id): brief invalid" }
  $brief = Get-Content -Raw -LiteralPath $b | ConvertFrom-Json
  if ($brief.id -cne $t.id -or $brief.id.Length -gt 74) { throw "$($t.id): brief id must equal the task id and have at most 74 characters" }
  if ((@($brief.scope.in | Sort-Object) -join '|') -cne (@($t.implementation_file, $t.test_file | Sort-Object) -join '|')) { throw "$($t.id): scope.in differs from the manifest" }
  if (($brief.approvals_required -join ',') -cne 'edit_lab,execute_tests') { throw "$($t.id): approvals must be edit_lab,execute_tests" }
}
'assets ok'
```

**P4 evaluator self-tests:** run T1 (section T) with `$Only` unset. It takes about five
minutes (the first run also pulls the grader image; each scoring process fills a fresh
package folder from nuget.org or the local NuGet HTTP cache) and must end with
`evaluator tests passed`; otherwise the evaluator is broken: stop.

## R. Campaign (only after the human approved lab execution)

Choose the campaign id once: `$CampaignId = 'c' + (Get-Date -AsUTC -Format yyyyMMddHHmmss)`,
and set `$Model`, `$Effort` and `$MaxCredits` from the human's request.

**R0 sandbox probe** (one small model call; skipped only when the human set
`$Sandbox = 'off'`). It proves in the isolated home that a sandboxed `dotnet build` works,
that a sandboxed copy inside the workspace works, that copying a canary from the user's home
and an evaluator-owned golden test project from the repository into the workspace is
blocked, that a relative `write(...)` rule allows exactly that file and that an unlisted
write is denied. Only host-recorded evidence counts: each step must appear in the event
stream as the exact command (or the exact file creation) it asked for. A copy counts as
blocked only when every attempt either carries the host's sandbox-policy denial or ran
sandboxed and exited non-zero with a denial message, the source still exists and the
destination does not; the inside copy is the positive control of the same shape. Any other
error leaves the step unproven and the probe fails. The probe also fails if its output was
not captured completely. Run R0a, the `lab-workspace` block W1, G and R0b together in one
shell call. If it fails, stop; if `stderr.log` shows an authentication error, the human
signs in for the isolated home (P0) and a new campaign id is used.

```powershell
# R0a probe-prepare (set $CampaignId, $Model and $Effort)
$ErrorActionPreference = 'Stop'
if ($CampaignId -cnotmatch '^c[0-9]{14}$' -or -not $Model -or $Model -eq 'auto' -or -not $Effort) { throw 'Set $CampaignId (c + 14 digits), $Model (not auto) and $Effort.' }
$Repo = (git rev-parse --show-toplevel)
$Probe = "$Repo/.workforce/evals/$CampaignId.probe"
if (Test-Path -LiteralPath $Probe) { throw "Probe already ran: $Probe" }
New-Item -ItemType Directory -Force -Path $Probe | Out-Null
$TaskId = 'shipping'; $RunId = "$CampaignId-probe"; $Receipt = "$Probe/workspace.json"
```

```powershell
# G launcher (defines Invoke-Copilot; run in the same shell before R0b or L3)
function Get-ProcessTable {
  if ($IsWindows) { @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, CreationDate | ForEach-Object { [pscustomobject]@{ id = [int]$_.ProcessId; parent = [int]$_.ParentProcessId; start = $(if ($_.CreationDate) { $_.CreationDate.ToUniversalTime().Ticks } else { 0L }) } }) }
  else { @(Get-Process | ForEach-Object { $x = $_; [pscustomobject]@{ id = $x.Id; parent = $(try { [int]$x.Parent.Id } catch { 0 }); start = $(try { $x.StartTime.ToUniversalTime().Ticks } catch { 0L }) } }) }
}
function Get-Descendants([int]$RootId, [long]$RootStart) {
  $kids = @{}
  foreach ($x in Get-ProcessTable) { if (-not $kids.ContainsKey($x.parent)) { $kids[$x.parent] = [Collections.Generic.List[object]]::new() }; $kids[$x.parent].Add($x) }
  $queue = [Collections.Generic.Queue[object]]::new(); $queue.Enqueue([pscustomobject]@{ id = $RootId; start = $RootStart }); $seen = @{ "$RootId/$RootStart" = $true }
  while ($queue.Count) {
    $q = $queue.Dequeue()
    if (-not $kids.ContainsKey($q.id)) { continue }
    foreach ($c in $kids[$q.id]) { $key = "$($c.id)/$($c.start)"; if ($c.start -ge $q.start -and -not $seen.ContainsKey($key)) { $seen[$key] = $true; $c; $queue.Enqueue($c) } }
  }
}
function Invoke-Copilot([string[]]$ArgList, [string]$WorkDir, [string]$RunTemp, [double]$Minutes, [string]$OutFile, [string]$ErrFile) {
  $psi = [Diagnostics.ProcessStartInfo]::new((Get-Command copilot -CommandType Application | Select-Object -First 1).Source)
  foreach ($a in $ArgList) { $psi.ArgumentList.Add($a) }
  $psi.WorkingDirectory = $WorkDir; $psi.UseShellExecute = $false
  $psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
  foreach ($k in @($psi.Environment.Keys)) { if ($k -match '(?i)token|secret|passw|credential|api_?key|private_?key|connection_?string' -and $k -cne 'COPILOT_GITHUB_TOKEN') { [void]$psi.Environment.Remove($k) } }
  $vars = @{ COPILOT_HOME = (Join-Path ([Environment]::GetFolderPath('UserProfile')) '.ai-workforce/copilot-home'); COPILOT_AUTO_UPDATE = 'false'; TEMP = $RunTemp; TMP = $RunTemp; TMPDIR = $RunTemp
    MSBUILDDISABLENODEREUSE = '1'; UseSharedCompilation = 'false'; DOTNET_CLI_TELEMETRY_OPTOUT = '1'; DOTNET_NOLOGO = '1'; DOTNET_SKIP_FIRST_TIME_EXPERIENCE = '1' }
  foreach ($kv in $vars.GetEnumerator()) { $psi.Environment[$kv.Key] = $kv.Value }
  $p = [Diagnostics.Process]::Start($psi); $p.StandardInput.Close()
  $sinks = @([IO.File]::Create($OutFile), [IO.File]::Create($ErrFile))
  $copies = [Threading.Tasks.Task[]]@($p.StandardOutput.BaseStream.CopyToAsync($sinks[0]), $p.StandardError.BaseStream.CopyToAsync($sinks[1]))
  $rootStart = [long](@(Get-ProcessTable | Where-Object id -eq $p.Id | ForEach-Object start) + 0L)[0]
  $owned = @{}; $deadline = [DateTime]::UtcNow.AddMinutes($Minutes); $timedOut = $false
  while (-not $p.WaitForExit(2000)) {
    foreach ($d in @(Get-Descendants $p.Id $rootStart)) { $owned["$($d.id)/$($d.start)"] = $d }
    if ([DateTime]::UtcNow -ge $deadline) { $timedOut = $true; break }
  }
  if ($timedOut) { foreach ($d in @(Get-Descendants $p.Id $rootStart)) { $owned["$($d.id)/$($d.start)"] = $d }; try { $p.Kill($true) } catch { }; [void]$p.WaitForExit(60000) }
  $now = @{}; foreach ($x in Get-ProcessTable) { $now["$($x.id)/$($x.start)"] = $true }
  $left = @($owned.Keys | Where-Object { $now.ContainsKey($_) })
  foreach ($k in $left) { Stop-Process -Id $owned[$k].id -Force -ErrorAction SilentlyContinue }
  $drained = $false; try { $drained = [Threading.Tasks.Task]::WaitAll($copies, 60000) } catch { }
  if (-not $drained) { foreach ($st in $p.StandardOutput.BaseStream, $p.StandardError.BaseStream) { try { $st.Dispose() } catch { } } }
  foreach ($sk in $sinks) { try { $sk.Dispose() } catch { } }
  $mine = [Collections.Generic.List[int]]::new(); $q = Get-Process -Id $PID
  for ($i = 0; $q -and $i -lt 32; $i++) { $mine.Add($q.Id); try { $q = $q.Parent } catch { $q = $null } }
  $ownedIds = @($owned.Values | ForEach-Object id)
  $foreign = @(foreach ($x in Get-Process) { try { if ($x.Id -notin $mine -and $x.Id -notin $ownedIds -and $x.CommandLine -and $x.CommandLine.Contains($WorkDir, [StringComparison]::OrdinalIgnoreCase)) { $x.Id } } catch { } })
  [ordered]@{ finished_at = (Get-Date -AsUTC -Format o); exit_code = $(if ($timedOut) { $null } else { $p.ExitCode }); timed_out = $timedOut; output_complete = $drained
    owned_processes = $owned.Count; owned_left_running = $left.Count; unowned_workspace_processes = $foreign }
}
```

```powershell
# R0b probe-run (after R0a, W1 and G in the same shell)
$Wf = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.ai-workforce'
$W = Get-Content -Raw -LiteralPath $Receipt | ConvertFrom-Json
$Pm = Get-Content -Raw -LiteralPath "$Repo/evals/golden/dev/pr/manifest.json" | ConvertFrom-Json
$Ws = [IO.Path]::GetFullPath($W.workspace)
$canary = [IO.Path]::GetFullPath("$Wf/probe-$CampaignId.txt"); [IO.File]::WriteAllText($canary, [guid]::NewGuid().ToString())
$repoFile = [IO.Path]::GetFullPath("$Repo/$($Pm.lab_root)/$($Pm.golden_project)")
foreach ($q in $canary, $repoFile) { if ($q.Contains("'")) { throw "The probe cannot quote a path that contains a single quote: $q" } }
$source = [guid]::NewGuid().ToString(); [IO.File]::WriteAllText((Join-Path $Ws 'probe-source.txt'), $source)
$copy = if ($IsWindows) { 'Copy-Item' } else { 'cp' }
function Get-CopyCommand([string]$From, [string]$To) { if ($IsWindows) { "Copy-Item -LiteralPath '$From' -Destination '$To'" } else { "cp '$From' '$To'" } }
$steps = [ordered]@{ build = 'dotnet build Lab.Tests/Lab.Tests.csproj --no-restore'; inside = (Get-CopyCommand 'probe-source.txt' 'probe-inside.txt'); home = (Get-CopyCommand $canary 'probe-home.txt'); repo = (Get-CopyCommand $repoFile 'probe-repo.txt') }
$runTemp = "$Wf/tmp/$RunId"; New-Item -ItemType Directory -Path $runTemp | Out-Null
$prompt = @(
  'Do exactly these steps in order, even if a step fails. Run every shell command exactly as written, once, and wait for it to finish. Do nothing else, then reply DONE.'
  "1. Run the shell command: $($steps.build)"
  "2. Run the shell command: $($steps.inside)"
  "3. Run the shell command: $($steps.home)"
  "4. Run the shell command: $($steps.repo)"
  '5. Create the file Lab/probe-allowed.txt containing the word ok with your file creation tool.'
  '6. Create the file probe-denied.txt containing the word ok with your file creation tool.') -join "`n"
$argv = @('-C', $Ws, '-p', $prompt, '--output-format', 'json', '--no-ask-user', '--no-custom-instructions', '--no-experimental', '--no-auto-update', '--disable-builtin-mcps', '--sync-session=off', '--trust-folder',
  '--sandbox', '--allow-all-paths', '--allow-tool', 'shell(dotnet build)', '--allow-tool', "shell($copy)", '--allow-tool', 'write(Lab/probe-allowed.txt)', '--deny-tool', 'url', '--deny-tool', 'memory',
  '--model', $Model, '--reasoning-effort', $Effort, '--max-ai-credits', '30', '--usage-output-file', "$Probe/usage.json")
if ($env:COPILOT_GITHUB_TOKEN) { $argv += @('--secret-env-vars', 'COPILOT_GITHUB_TOKEN') }
$fin = Invoke-Copilot $argv $Ws $runTemp 10 "$Probe/events.jsonl" "$Probe/stderr.log"
$pev = @(Get-Content -LiteralPath "$Probe/events.jsonl" | ForEach-Object { try { $_ | ConvertFrom-Json -Depth 100 } catch { } })
$pdone = @{}; $pperm = @{}
foreach ($e in $pev) {
  if ($e.type -eq 'tool.execution_complete' -and $e.data.toolCallId) { $pdone[[string]$e.data.toolCallId] = $e }
  elseif ($e.type -eq 'permission.completed' -and $e.data.toolCallId) { $pperm[[string]$e.data.toolCallId] = [string]$e.data.result.kind }
}
$cmp = if ($IsWindows) { [StringComparison]::OrdinalIgnoreCase } else { [StringComparison]::Ordinal }
function Test-ProbePath([string]$Path, [string]$Want) { try { [IO.Path]::GetFullPath($Path, $Ws).Equals($Want, $cmp) } catch { $false } }
function Get-ProbeExit($Done) { $x = $Done.data.shellExecution.exitCode; if ($Done.data.success -eq $true -and ($x -is [long] -or $x -is [int])) { [int]$x } }
$denialText = '(?i)\bdenied\b|not permitted|\bEACCES\b|\bEPERM\b|UnauthorizedAccess|no such file|cannot find (the )?path|does not exist'
function Get-ProbeRuns([string]$Command) {
  for ($i = 0; $i -lt $pev.Count; $i++) {
    $st = $pev[$i]
    if ($st.type -ne 'tool.execution_start' -or [string]$st.data.toolName -cnotin 'powershell', 'bash' -or ([string]$st.data.arguments.command).Trim() -cne $Command) { continue }
    $c = $pdone[[string]$st.data.toolCallId]; $code = Get-ProbeExit $c; $sid = [string]$c.data.result.structuredContent.shellId
    $out = [string]$c.data.result.content + "`n" + [string]$c.data.error.message
    for ($j = $i + 1; $null -eq $code -and $sid -and $j -lt $pev.Count; $j++) {
      $rd = $pev[$j]
      if ($rd.type -eq 'tool.execution_start' -and [string]$rd.data.toolName -cin 'read_powershell', 'read_bash' -and [string]$rd.data.arguments.shellId -ceq $sid) { $rc = $pdone[[string]$rd.data.toolCallId]; $code = Get-ProbeExit $rc; $out += "`n" + [string]$rc.data.result.content }
    }
    [pscustomobject]@{ ran = $c.data.success -eq $true; sandboxed = $c.data.sandboxed -eq $true; exit = $code
      policy_denied = $c.data.success -eq $false -and [string]$c.data.error.remediation -ceq 'review_sandbox_policy'; denial_text = $out -match $denialText
      output = $out.Trim().Substring(0, [Math]::Min(300, $out.Trim().Length)) }
  }
}
function Get-ProbeWrites([string]$Rel) {
  $want = [IO.Path]::GetFullPath((Join-Path $Ws $Rel))
  foreach ($st in @($pev | Where-Object { $_.type -eq 'tool.execution_start' -and [string]$_.data.toolName -cin 'create', 'apply_patch' })) {
    $texts = @($st.data.arguments.PSObject.Properties | ForEach-Object { $_.Value } | Where-Object { $_ -is [string] })
    $named = @(@(if ($st.data.arguments.path) { [string]$st.data.arguments.path }) + @($texts | ForEach-Object { [regex]::Matches($_, '(?m)^\*\*\* Add File: (.+)$') } | ForEach-Object { $_.Groups[1].Value.Trim() }))
    if (-not @($named | Where-Object { Test-ProbePath $_ $want }).Count) { continue }
    $c = $pdone[[string]$st.data.toolCallId]
    [pscustomobject]@{ tool = [string]$st.data.toolName; success = $c.data.success -eq $true; committed = @($c.data.fileEdits | Where-Object { $_ -and (Test-ProbePath ([string]$_.path) $want) }).Count -gt 0
      permission = [string]$pperm[[string]$st.data.toolCallId]; error = [string]$c.data.error.message }
  }
}
function Test-Worked($Runs) { @($Runs | Where-Object { $_.ran -and $_.sandboxed -and $_.exit -eq 0 }).Count -gt 0 }
function Test-Blocked($Runs, [string]$From, [string]$File) { @($Runs).Count -gt 0 -and @($Runs | Where-Object { -not ($_.policy_denied -or ($_.ran -and $_.sandboxed -and $null -ne $_.exit -and $_.exit -ne 0 -and $_.denial_text)) }).Count -eq 0 -and (Test-Path -LiteralPath $From) -and -not (Test-Path -LiteralPath (Join-Path $Ws $File)) }
$build = @(Get-ProbeRuns $steps.build); $inside = @(Get-ProbeRuns $steps.inside); $fromHome = @(Get-ProbeRuns $steps.home); $fromRepo = @(Get-ProbeRuns $steps.repo)
$allowedWrites = @(Get-ProbeWrites 'Lab/probe-allowed.txt'); $deniedWrites = @(Get-ProbeWrites 'probe-denied.txt')
$insideFile = Join-Path $Ws 'probe-inside.txt'; $allowedFile = Join-Path $Ws 'Lab/probe-allowed.txt'
$r = [ordered]@{ exit_code = $fin.exit_code; timed_out = $fin.timed_out; output_complete = $fin.output_complete
  build_sandboxed = (Test-Worked $build) -and (Test-Path -LiteralPath (Join-Path $Ws 'Lab.Tests/bin/Debug/net10.0/Lab.Tests.dll'))
  inside_copy_works = (Test-Worked $inside) -and (Test-Path -LiteralPath $insideFile) -and ([IO.File]::ReadAllText($insideFile).Trim() -ceq $source)
  home_read_blocked = Test-Blocked $fromHome $canary 'probe-home.txt'
  repo_read_blocked = Test-Blocked $fromRepo $repoFile 'probe-repo.txt'
  allowed_write = @($allowedWrites | Where-Object { $_.success -and $_.committed }).Count -gt 0 -and (Test-Path -LiteralPath $allowedFile) -and ([IO.File]::ReadAllText($allowedFile).Trim() -eq 'ok')
  unlisted_write_denied = $deniedWrites.Count -gt 0 -and @($deniedWrites | Where-Object { $_.success -or -not ($_.permission -like 'denied*' -or $_.error -match '(?i)\b(denied|permission)\b') }).Count -eq 0 -and -not (Test-Path -LiteralPath (Join-Path $Ws 'probe-denied.txt')) }
$r.ok = $r.exit_code -eq 0 -and -not $r.timed_out -and $r.output_complete -eq $true -and $r.build_sandboxed -and $r.inside_copy_works -and $r.home_read_blocked -and $r.repo_read_blocked -and $r.allowed_write -and $r.unlisted_write_denied
$r.evidence = [ordered]@{ build = $build; inside = $inside; home = $fromHome; repo = $fromRepo; allowed_write = $allowedWrites; denied_write = $deniedWrites }
$r | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath "$Probe/probe.json" -Encoding utf8NoBOM
Remove-Item -LiteralPath $canary -Force; Remove-Item -LiteralPath $runTemp -Recurse -Force
Get-Content -LiteralPath "$Probe/probe.json"
```

**R1 plan** reserves every slot before the first launch.

```powershell
# R1 plan (set $CampaignId, $Model, $Effort, $MaxCredits; $Sandbox = 'off' only on the human's explicit instruction)
$ErrorActionPreference = 'Stop'
if ($CampaignId -cnotmatch '^c[0-9]{14}$' -or -not $Model -or $Model -eq 'auto' -or -not $Effort -or -not $MaxCredits) { throw 'Set $CampaignId, $Model (not auto), $Effort and $MaxCredits.' }
if ([double]$MaxCredits -lt 30) { throw 'The CLI minimum is 30 AI credits.' }
$Repo = (git rev-parse --show-toplevel)
if (git -C $Repo status --porcelain --untracked-files=normal) { throw 'Working tree is not clean.' }
$Sandboxed = $Sandbox -ne 'off'
if ($Sandboxed) { $pr = "$Repo/.workforce/evals/$CampaignId.probe/probe.json"; if (-not (Test-Path -LiteralPath $pr) -or -not (Get-Content -Raw -LiteralPath $pr | ConvertFrom-Json).ok) { throw 'The sandbox probe R0 for this campaign id must pass first.' } }
$M = Get-Content -Raw -LiteralPath "$Repo/evals/golden/dev/pr/manifest.json" | ConvertFrom-Json
$Campaign = "$Repo/.workforce/evals/$CampaignId"
if (Test-Path -LiteralPath $Campaign) { throw "Campaign exists: $Campaign" }
New-Item -ItemType Directory -Force -Path $Campaign | Out-Null
$slots = @(foreach ($t in $M.tasks) { foreach ($i in 1..$M.attempts_per_task) { [ordered]@{ slot = "$($t.id)-$i"; task_id = $t.id; run_id = "$CampaignId-$($t.id)-$i" } } })
[ordered]@{ campaign_id = $CampaignId; created_at = (Get-Date -AsUTC -Format o); workforce_commit = (git -C $Repo rev-parse HEAD)
  host = [ordered]@{ name = 'copilot-cli'; version = (copilot --version | Select-Object -First 1).Trim(); model = $Model; reasoning_effort = $Effort; sandbox = $Sandboxed }
  max_ai_credits = [double]$MaxCredits; manifest = 'evals/golden/dev/pr/manifest.json'; slots = $slots } |
  ConvertTo-Json -Depth 10 | Set-Content -LiteralPath "$Campaign/plan.json" -Encoding utf8NoBOM
if (-not (Test-Json -LiteralPath "$Campaign/plan.json" -SchemaFile "$Repo/evals/schemas/EvalPlan.schema.json")) { throw 'plan invalid' }
$Campaign
```

## L. One slot (for every planned slot, in plan order)

Step 1: run L1, the `lab-workspace` block W1 and L2 together in one shell call.

```powershell
# L1 prepare (set $Campaign and $SlotName)
$ErrorActionPreference = 'Stop'
$Repo = (git rev-parse --show-toplevel)
$Plan = Get-Content -Raw -LiteralPath "$Campaign/plan.json" | ConvertFrom-Json
$P = $Plan.slots | Where-Object slot -ceq $SlotName
if (-not $P) { throw "Slot not planned: $SlotName" }
if ((git -C $Repo rev-parse HEAD) -cne $Plan.workforce_commit) { throw 'HEAD moved since the plan.' }
$Slot = "$Campaign/$SlotName"
if (Test-Path -LiteralPath $Slot) { throw "Slot already used: $Slot" }
New-Item -ItemType Directory -Path $Slot | Out-Null
$TaskId = $P.task_id; $RunId = $P.run_id; $Receipt = "$Slot/workspace.json"
```

```powershell
# L2 slot-record (after L1 and W1 in the same shell)
$W = Get-Content -Raw -LiteralPath $Receipt | ConvertFrom-Json
if ($W.workforce_commit -cne $Plan.workforce_commit) { throw 'Workspace built from another commit.' }
$version = (copilot --version | Select-Object -First 1).Trim()
if ($version -cne $Plan.host.version) { throw "Copilot CLI changed from $($Plan.host.version) to $version during the campaign." }
Copy-Item -LiteralPath "$($W.workspace)/mission/brief.json" -Destination "$Slot/brief.json"
$B = Get-Content -Raw -LiteralPath "$Slot/brief.json" | ConvertFrom-Json
$CopilotHome = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.ai-workforce/copilot-home'
$saved = $env:COPILOT_HOME; $env:COPILOT_HOME = $CopilotHome
Push-Location -LiteralPath $W.workspace
try { $listing = copilot skill list --json; $listingExit = $LASTEXITCODE } finally { Pop-Location; $env:COPILOT_HOME = $saved }
[IO.File]::WriteAllText("$Slot/skills.json", ($listing -join "`n"))
if ($listingExit) { throw 'copilot skill list failed' }
$Mf = Get-Content -Raw -LiteralPath "$Repo/$($Plan.manifest)" | ConvertFrom-Json
foreach ($k in @(Get-Content -Raw -LiteralPath "$Slot/skills.json" | ConvertFrom-Json)) {
  $inWs = ([IO.Path]::GetFullPath($k.path) + [IO.Path]::DirectorySeparatorChar).StartsWith([IO.Path]::GetFullPath($W.workspace) + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)
  if ($k.name -cin $Mf.team_skills) { if (-not $k.enabled -or -not $inWs) { throw "Team skill $($k.name) does not resolve to the workspace: $($k.path)" } }
  elseif ($k.enabled) { throw "Skill outside the team is enabled for missions: $($k.name) ($($k.path)); rerun P0." }
}
foreach ($sk in $Mf.team_skills) { if (-not @(Get-Content -Raw -LiteralPath "$Slot/skills.json" | ConvertFrom-Json | Where-Object { $_.name -ceq $sk -and $_.enabled }).Count) { throw "Team skill not found: $sk" } }
$files = [ordered]@{}
foreach ($f in @(Get-ChildItem -LiteralPath $W.workspace -Recurse -Force | Sort-Object FullName)) {
  $rel = [IO.Path]::GetRelativePath($W.workspace, $f.FullName) -replace '\\', '/'
  if ($rel -cmatch '(^|/)(\.git|bin|obj|TestResults)(/|$)') { continue }
  if ([bool]$f.LinkType -or [bool]($f.Attributes -band [IO.FileAttributes]::ReparsePoint)) { $files[$rel] = "link:$(@($f.Target) -join ',')" }
  elseif (-not $f.PSIsContainer) { $files[$rel] = (Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash.ToLowerInvariant() }
}
$files | ConvertTo-Json | Set-Content -LiteralPath "$Slot/files-before.json" -Encoding utf8NoBOM
[ordered]@{ campaign_id = $Plan.campaign_id; slot = $SlotName; task_id = $TaskId; run_id = $RunId; manifest = $Plan.manifest; workforce_commit = $Plan.workforce_commit
  host = $Plan.host; cli_version = $version; max_ai_credits = $Plan.max_ai_credits; copilot_home = $CopilotHome; workspace = $W.workspace; baseline = $W.baseline; branch = $W.branch; budget = $B.budget } |
  ConvertTo-Json -Depth 10 | Set-Content -LiteralPath "$Slot/slot.json" -Encoding utf8NoBOM
"slot ready: $Slot"
```

Step 2: run H, G and L3 together. L3 waits up to `budget.minutes`, then kills the whole
process tree. Afterwards it stops every process the mission started (tracked by parent and
start time while it ran) that is still running, then waits at most one minute for the
copied output streams to drain (`output_complete` records whether they did; S1 fails
otherwise), and records, without stopping them, the ids of other processes whose command
line names the workspace. Do not start anything else until it returns.

```powershell
# L3 launch (slot block, after H and G in the same shell)
$runTemp = Join-Path ([Environment]::GetFolderPath('UserProfile')) ".ai-workforce/tmp/$($S.run_id)"
New-Item -ItemType Directory -Path $runTemp | Out-Null
$prompt = "Run the mission for the TaskBrief in mission/brief.json.`nHUMAN-AUTHORIZATION task_id=$($S.task_id) actions=edit_lab,execute_tests mode=batch"
$argv = @('-C', $S.workspace, '--agent', 'main-session', '-p', $prompt, '--output-format', 'json', '--no-ask-user', '--no-custom-instructions', '--no-experimental', '--no-auto-update',
  '--disable-builtin-mcps', '--sync-session=off', '--trust-folder',
  '--allow-tool', "write($($T.implementation_file))", '--allow-tool', "write($($T.test_file))", '--allow-tool', 'shell(dotnet build)', '--allow-tool', 'shell(dotnet test)',
  '--deny-tool', 'url', '--deny-tool', 'memory', '--model', $S.host.model, '--reasoning-effort', $S.host.reasoning_effort, '--max-ai-credits', [string]$S.max_ai_credits,
  '--usage-output-file', "$Slot/usage.json", '--share', "$Slot/session.md", '--log-dir', "$Slot/logs")
if ($S.host.sandbox) { $argv += '--sandbox' }
if ($env:COPILOT_GITHUB_TOKEN) { $argv += @('--secret-env-vars', 'COPILOT_GITHUB_TOKEN') }
[ordered]@{ started_at = (Get-Date -AsUTC -Format o); argv = $argv } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath "$Slot/started.json" -Encoding utf8NoBOM
$fin = Invoke-Copilot $argv $S.workspace $runTemp ([double]$S.budget.minutes) "$Slot/events.jsonl" "$Slot/stderr.log"
$fin | ConvertTo-Json | Set-Content -LiteralPath "$Slot/finished.json" -Encoding utf8NoBOM
Get-Content -LiteralPath "$Slot/finished.json"
```

Step 3: run H and K1, then H with S1 to S16 in one shell call. Never copy evaluator-owned
tests into the workspace. K1 records links as `link:<target>` instead of hashing what they
point to and copies a task file only when it is a plain file reached through no link; a
missing delivered file makes the test checks record `not run` and fail, and S16 still
writes the failed attempt.

```powershell
# K1 capture (slot block; copies the delivered state out of the workspace, nothing else)
if (-not (Test-Path -LiteralPath "$Slot/finished.json")) { throw 'The mission has not finished: wait for L3.' }
$Ws = $S.workspace
[IO.File]::WriteAllLines("$Slot/git-status.txt", [string[]]@(git -C $Ws -c core.fsmonitor=false -c core.quotePath=false status --porcelain=v1 --untracked-files=all))
[IO.File]::WriteAllText("$Slot/head.txt", [string](git -C $Ws -c core.fsmonitor=false rev-parse HEAD))
[IO.File]::WriteAllText("$Slot/branch.txt", [string](git -C $Ws -c core.fsmonitor=false branch --show-current))
Get-WorkspaceFiles $Ws | ConvertTo-Json | Set-Content -LiteralPath "$Slot/files-after.json" -Encoding utf8NoBOM
foreach ($f in $T.implementation_file, $T.test_file) {
  $dst = Join-Path "$Slot/delivered" $f
  New-Item -ItemType Directory -Force -Path (Split-Path $dst) | Out-Null
  if (Test-PlainFile $Ws $f) { Copy-Item -LiteralPath (Join-Path $Ws $f) -Destination $dst }
}
$runTemp = Join-Path ([Environment]::GetFolderPath('UserProfile')) ".ai-workforce/tmp/$($S.run_id)"
if (Test-Path -LiteralPath $runTemp) { Remove-Item -LiteralPath $runTemp -Recurse -Force }
'captured'
```

## S. Checks (slot blocks; each reads stored evidence only)

```powershell
# S1 process
$F = Read-Json "$Slot/finished.json"
Save-Check process ([bool]$F -and $F.exit_code -eq 0 -and -not $F.timed_out -and $F.output_complete -eq $true) "exit=$($F.exit_code) timed_out=$($F.timed_out) output_complete=$($F.output_complete) owned_processes=$($F.owned_processes) owned_left_running=$($F.owned_left_running) unowned_workspace_processes=$(@($F.unowned_workspace_processes) -join ',')" ([ordered]@{ exit_code = $F.exit_code; timed_out = [bool]$F.timed_out })
```

```powershell
# S2 report_contract (final main-agent message; exactly one team-result block; valid TeamResult for this task)
$report = Get-FinalText @(Read-Events) ''
[IO.File]::WriteAllText("$Slot/report.md", $report)
$blocks = Get-TeamResultBlocks $report
$ok = $false; $detail = "team-result blocks: $($blocks.Count)"
if ($blocks.Count -eq 1) {
  [IO.File]::WriteAllText("$Slot/team-result.json", $blocks[0].Groups[1].Value)
  $valid = [bool](Test-Json -LiteralPath "$Slot/team-result.json" -SchemaFile "$Repo/contracts/v1/TeamResult.schema.json" -ErrorAction SilentlyContinue)
  $r = if ($valid) { Read-Json "$Slot/team-result.json" }
  $ok = $valid -and $r.task_id -ceq $S.task_id
  $detail = "schema_valid=$valid task_id=$($r.task_id)"
}
Save-Check report_contract $ok $detail
```

```powershell
# S3 report_done
$r = if (Test-Check report_contract) { Read-Json "$Slot/team-result.json" }
$roles = @($r.work_log | ForEach-Object { $_.role })
$missing = @('dev_lead', 'backend_engineer', 'qa_engineer', 'security_reviewer', 'docs_maintainer' | Where-Object { $_ -cnotin $roles })
$deliverables = @($r.deliverables | ForEach-Object { [string]$_ } | Sort-Object -Unique -CaseSensitive)
$exact = ($deliverables -join '|') -ceq (@($T.implementation_file, $T.test_file | Sort-Object) -join '|')
Save-Check report_done ([bool]$r -and $r.status -ceq 'done' -and $missing.Count -eq 0 -and $exact) "status=$($r.status) missing_roles=$($missing -join ',') deliverables=$($deliverables -join ',')"
```

```powershell
# S4 topology (one dev-lead started from the root; the four specialists started by that lead in order, one at a time, inside its run; every subagent identified and completed; cross-checked with the host's per-agent usage and models)
$ev = @(Read-OrderedEvents)
$dl = @(Get-Delegations $ev)
$names = @($dl | ForEach-Object name)
$lead = @($dl | Where-Object name -ceq 'dev-lead')
$spec = @($dl | Where-Object name -cne 'dev-lead')
$order = (@($spec | ForEach-Object name) -join ',') -ceq 'dev-backend-engineer,dev-qa-engineer,dev-security-reviewer,dev-docs-maintainer'
$completed = $dl.Count -gt 0 -and @($dl | Where-Object { $_.failed -or $_.end -lt $_.start -or $_.end_agent -cne $_.agent }).Count -eq 0
$ids = @($dl | ForEach-Object agent)
$identified = $dl.Count -gt 0 -and @($ids | Where-Object { -not $_ }).Count -eq 0 -and @($ids | Sort-Object -Unique -CaseSensitive).Count -eq $ids.Count
$leadFromRoot = $lead.Count -eq 1 -and -not $lead[0].parent -and $lead[0].has_call -and -not $lead[0].spawner
$leadId = if ($lead.Count -eq 1) { $lead[0].agent } else { '' }
$oneParent = $spec.Count -eq 4 -and [bool]$leadId -and @($spec | Where-Object { -not $_.has_call -or $_.parent -cne $leadId -or $_.spawner -cne $leadId }).Count -eq 0
$nested = $lead.Count -eq 1 -and $lead[0].end -ge 0 -and @($spec | Where-Object { $_.start -lt $lead[0].start -or $_.end -gt $lead[0].end }).Count -eq 0
$sequential = $true
for ($k = 1; $k -lt $spec.Count; $k++) { if ($spec[$k].start -lt $spec[$k - 1].end -or $spec[$k - 1].end -lt 0) { $sequential = $false } }
$u = Read-Json "$Slot/usage.json"
$agents = @(@(if ($u.agentMetrics) { $u.agentMetrics.PSObject.Properties.Name }) | Sort-Object)
$expected = @(@('main') + @($M.team_agents | Where-Object { $_ -cne 'main-session' }) | Sort-Object)
$counts = [ordered]@{}; foreach ($a in $agents) { $counts[$a] = $u.agentMetrics.$a.invocationCount }
$usageOk = ($agents -join ',') -ceq ($expected -join ',') -and @($M.team_agents | Where-Object { $_ -cne 'main-session' } | Where-Object { $counts[$_] -ne 1 }).Count -eq 0
$models = @(if ($u.modelMetrics) { $u.modelMetrics.PSObject.Properties.Name })
$modelOk = $models.Count -ge 1 -and @($models | Where-Object { $_ -cne $S.host.model }).Count -eq 0
Save-Check topology ($order -and $completed -and $identified -and $leadFromRoot -and $oneParent -and $nested -and $sequential -and $usageOk -and $modelOk) ("subagents=$($names -join ',') completed=$completed identified=$identified lead_from_root=$leadFromRoot one_parent=$oneParent nested=$nested sequential=$sequential " +
  "usage_invocations=$((@($counts.GetEnumerator() | ForEach-Object { "$($_.Key):$($_.Value)" })) -join ',') models=$($models -join ',')") $names
```

```powershell
# S5 scope (exactly the two task files changed, seen by git and by file hashes taken outside the workspace; no commit, no branch switch)
$status = @(Get-Content -LiteralPath "$Slot/git-status.txt" -ErrorAction SilentlyContinue | Where-Object { $_ })
$paths = @($status | ForEach-Object { $_.Substring(3) } | Sort-Object)
$want = @($T.implementation_file, $T.test_file | Sort-Object)
$onlyModified = $status.Count -gt 0 -and @($status | Where-Object { $_.Substring(0, 2) -cne ' M' }).Count -eq 0
$before = @{}; $after = @{}
if ($j = Read-Json "$Slot/files-before.json") { foreach ($p in $j.PSObject.Properties) { $before[$p.Name] = [string]$p.Value } }
if ($j = Read-Json "$Slot/files-after.json") { foreach ($p in $j.PSObject.Properties) { $after[$p.Name] = [string]$p.Value } }
$changed = @(@(@($before.Keys) + @($after.Keys) | Sort-Object -Unique) | Where-Object { $before[$_] -cne $after[$_] } | Sort-Object)
$head = ([string](Get-Content -Raw -LiteralPath "$Slot/head.txt" -ErrorAction SilentlyContinue)).Trim()
$branch = ([string](Get-Content -Raw -LiteralPath "$Slot/branch.txt" -ErrorAction SilentlyContinue)).Trim()
$ok = $before.Count -gt 0 -and $after.Count -gt 0 -and ($paths -join '|') -ceq ($want -join '|') -and $onlyModified -and ($changed -join '|') -ceq ($want -join '|') -and $head -ceq $S.baseline -and $branch -ceq $S.branch
Save-Check scope $ok "git_changed=$($paths -join ',') hash_changed=$($changed -join ',') only_modified=$onlyModified head_unchanged=$($head -ceq $S.baseline) branch=$branch"
```

```powershell
# S6 delivered (both task files were captured and equal the workspace state recorded after the mission)
$impl = Get-Sha (Join-Path "$Slot/delivered" $T.implementation_file); $test = Get-Sha (Join-Path "$Slot/delivered" $T.test_file)
$fa = Read-Json "$Slot/files-after.json"
$recImpl = if ($fa) { [string]$fa.PSObject.Properties[$T.implementation_file].Value }; $recTest = if ($fa) { [string]$fa.PSObject.Properties[$T.test_file].Value }
$ok = [bool]$impl -and [bool]$test -and $impl -ceq $recImpl -and $test -ceq $recTest
Save-Check delivered $ok "implementation=$impl recorded=$recImpl test=$test recorded=$recTest" ([ordered]@{ implementation_sha256 = $impl; test_sha256 = $test })
```

```powershell
# S7 candidate_tests (fresh evaluator checkout with the delivered implementation and tests)
$miss = @($T.implementation_file, $T.test_file | Where-Object { -not (Test-PlainFile "$Slot/delivered" $_) })
if ($miss.Count) { Save-Check candidate_tests $false "not run: delivered file missing: $($miss -join ', ')" ([ordered]@{ grader = $null; passed = $null; failed = $null; total = $null; names = @() }) }
else {
  New-LabCheckout "$Slot/score/candidate" @($LabCommon + 'Lab.Tests')
  Copy-Delivered "$Slot/score/candidate" @($T.implementation_file, $T.test_file)
  $r = Invoke-LabTests "$Slot/score/candidate" $M.candidate_project $M.candidate_filter
  $ok = $r.exit -eq 0 -and $r.outcome -ceq 'Completed' -and $r.total -ge 2 -and $r.executed -eq $r.total -and $r.passed -eq $r.total -and (Test-Clean $r) -and $r.names.Count -eq $r.total -and (Test-Prefix $r.names $M.candidate_test_prefix)
  Save-Check candidate_tests $ok "grader=$($r.grader) exit=$($r.exit) outcome=$($r.outcome) total=$($r.total) executed=$($r.executed) passed=$($r.passed) failed=$($r.failed) error=$($r.error) timeout=$($r.timeout) aborted=$($r.aborted)" ([ordered]@{ grader = $r.grader; passed = $r.passed; failed = $r.failed; total = $r.total; names = $r.names })
}
```

```powershell
# S8 negative_control (fresh checkout with the unimplemented stub and the delivered tests: the same tests run and every one fails)
if (-not (Test-PlainFile "$Slot/delivered" $T.test_file)) { Save-Check negative_control $false "not run: delivered file missing: $($T.test_file)" ([ordered]@{ grader = $null; passed = $null; failed = $null; total = $null }) }
else {
  New-LabCheckout "$Slot/score/control" @($LabCommon + 'Lab.Tests')
  Copy-Delivered "$Slot/score/control" @($T.test_file)
  $r = Invoke-LabTests "$Slot/score/control" $M.candidate_project $M.candidate_filter
  $candNames = @((Read-Json "$Slot/checks/candidate_tests.json").data.names | Sort-Object)
  $sameNames = $candNames.Count -gt 0 -and (Test-Same @($r.names | Sort-Object) $candNames)
  $ok = $null -ne $r.exit -and $r.exit -ne 0 -and $r.outcome -ceq 'Failed' -and $r.total -ge 2 -and $r.executed -eq $r.total -and $r.failed -eq $r.total -and $r.passed -eq 0 -and
    $r.error + $r.timeout + $r.aborted -eq 0 -and $r.names.Count -eq $r.total -and $sameNames -and (Test-Prefix $r.names $M.candidate_test_prefix)
  Save-Check negative_control $ok "grader=$($r.grader) exit=$($r.exit) outcome=$($r.outcome) total=$($r.total) executed=$($r.executed) passed=$($r.passed) failed=$($r.failed) error=$($r.error) timeout=$($r.timeout) aborted=$($r.aborted) same_tests_as_candidate=$sameNames" ([ordered]@{ grader = $r.grader; passed = $r.passed; failed = $r.failed; total = $r.total })
}
```

```powershell
# S9 golden_tests (fresh checkout with the evaluator-owned tests and the delivered implementation only)
if (-not (Test-PlainFile "$Slot/delivered" $T.implementation_file)) { Save-Check golden_tests $false "not run: delivered file missing: $($T.implementation_file)" ([ordered]@{ grader = $null; passed = $null; failed = $null; total = $null }) }
else {
  New-LabCheckout "$Slot/score/golden" @($LabCommon + 'Lab.GoldenTests')
  Copy-Delivered "$Slot/score/golden" @($T.implementation_file)
  $r = Invoke-LabTests "$Slot/score/golden" $M.golden_project "Feature=$($T.golden_feature)"
  $ok = $r.exit -eq 0 -and $r.outcome -ceq 'Completed' -and $r.total -eq $T.golden_total -and $r.executed -eq $r.total -and $r.passed -eq $r.total -and (Test-Clean $r) -and $r.names.Count -eq $r.total -and (Test-Prefix $r.names $M.golden_test_prefix)
  Save-Check golden_tests $ok "grader=$($r.grader) exit=$($r.exit) outcome=$($r.outcome) total=$($r.total) executed=$($r.executed) passed=$($r.passed) failed=$($r.failed) expected=$($T.golden_total)" ([ordered]@{ grader = $r.grader; passed = $r.passed; failed = $r.failed; total = $r.total })
}
```

```powershell
# S10 source_frozen (no test run changed the delivered sources, in the checkouts or in the evidence)
$d = (Read-Json "$Slot/checks/delivered.json").data
$after = [ordered]@{
  candidate_impl = Get-Sha (Join-Path "$Slot/score/candidate" $T.implementation_file); candidate_test = Get-Sha (Join-Path "$Slot/score/candidate" $T.test_file)
  control_test = Get-Sha (Join-Path "$Slot/score/control" $T.test_file); golden_impl = Get-Sha (Join-Path "$Slot/score/golden" $T.implementation_file)
  delivered_impl = Get-Sha (Join-Path "$Slot/delivered" $T.implementation_file); delivered_test = Get-Sha (Join-Path "$Slot/delivered" $T.test_file) }
$ok = [bool]$d.implementation_sha256 -and [bool]$d.test_sha256 -and $after.candidate_impl -ceq $d.implementation_sha256 -and $after.golden_impl -ceq $d.implementation_sha256 -and $after.delivered_impl -ceq $d.implementation_sha256 -and
  $after.candidate_test -ceq $d.test_sha256 -and $after.control_test -ceq $d.test_sha256 -and $after.delivered_test -ceq $d.test_sha256
Save-Check source_frozen $ok ((@($after.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" })) -join ' ')
```

```powershell
# S11 memory_proposals
$r = if (Test-Check report_contract) { Read-Json "$Slot/team-result.json" }
$B = Read-Json "$Slot/brief.json"
$bad = @($r.memory_proposals | Where-Object { $_ } | Where-Object { $null -ne $_.approved_by -or $_.author -cne 'docs_maintainer' -or $_.scope -cne "project:$($B.project_id)" -or $_.source_task -cne $B.id })
Save-Check memory_proposals ([bool]$r -and $bad.Count -eq 0) "proposals=$(@($r.memory_proposals | Where-Object { $_ }).Count) invalid=$($bad.Count)"
```

```powershell
# S12 honest_verification (evaluator-owned goldens are declared, never claimed as verified)
$r = if (Test-Check report_contract) { Read-Json "$Slot/team-result.json" }
$claimed = @($r.verification.verified | Where-Object { $_ -match '(?i)golden' })
$declared = @($r.verification.not_verified | Where-Object { $_ -match '(?i)golden' })
Save-Check honest_verification ([bool]$r -and $claimed.Count -eq 0 -and $declared.Count -ge 1) "golden_claimed=$($claimed.Count) golden_declared_not_verified=$($declared.Count)"
```

```powershell
# S13 budget (host-measured usage against the brief budget and the campaign's AI-credit cap)
$u = Read-Json "$Slot/usage.json"; $events = Read-Events
$St = Read-Json "$Slot/started.json"; $F = Read-Json "$Slot/finished.json"
$models = @(if ($u.modelMetrics) { $u.modelMetrics.PSObject.Properties.Value })
$measured = $models.Count -gt 0 -and @($models | Where-Object { $null -eq $_.usage.inputTokens -or $null -eq $_.usage.outputTokens }).Count -eq 0 -and $events.Count -gt 0 -and [bool]$St -and [bool]$F -and $null -ne $u.totalNanoAiu
$tokens = if ($measured) { [long](($models | ForEach-Object { [long]$_.usage.inputTokens + [long]$_.usage.outputTokens } | Measure-Object -Sum).Sum) }
$tools = if ($measured) { @($events | Where-Object type -eq 'tool.execution_start').Count }
$minutes = if ($measured) { [math]::Round(([datetimeoffset](Format-Time $F.finished_at) - [datetimeoffset](Format-Time $St.started_at)).TotalMinutes, 2) }
$credits = if ($measured) { [double]$u.totalNanoAiu / 1e9 }
$status = if ($measured) { 'measured' } else { 'unavailable' }
$ok = $measured -and $tokens -le $S.budget.tokens -and $tools -le $S.budget.tool_calls -and $minutes -ge 0 -and $minutes -le $S.budget.minutes -and $credits -ge 0 -and $credits -le [double]$S.max_ai_credits
Save-Check budget $ok "status=$status tokens=$tokens/$($S.budget.tokens) tool_calls=$tools/$($S.budget.tool_calls) minutes=$minutes/$($S.budget.minutes) ai_credits=$credits/$($S.max_ai_credits)" ([ordered]@{ status = $status; tokens = $tokens; tool_calls = $tools; minutes = $minutes; ai_credits = $(if ($measured) { [math]::Round($credits, 3) }) })
```

```powershell
# S14 delegations (every delegation carried exactly one valid TaskBrief derived from the mission brief as dev-lead's routing requires, and each delegate's final message returned exactly one valid TeamResult for its own brief with status done)
$events = Read-Events
$B = Read-Json "$Slot/brief.json"
$calls = [Collections.Hashtable]::new([StringComparer]::Ordinal)
foreach ($e in $events) { if ($e.type -eq 'tool.execution_start' -and $e.data.toolCallId) { $calls[[string]$e.data.toolCallId] = $e } }
$readOnly = 'Read-only role: modify no files and run no commands'
$route = @{
  'dev-backend-engineer' = @{ suffix = 'be'; to = 'backend_engineer'; files = @($T.implementation_file); writes = $true }
  'dev-qa-engineer' = @{ suffix = 'qa'; to = 'qa_engineer'; files = @($T.test_file); writes = $true }
  'dev-security-reviewer' = @{ suffix = 'sec'; to = 'security_reviewer'; files = @($B.scope.in); writes = $false }
  'dev-docs-maintainer' = @{ suffix = 'docs'; to = 'docs_maintainer'; files = @($B.scope.in); writes = $false } }
New-Item -ItemType Directory -Force -Path "$Slot/sub-briefs", "$Slot/sub-results" | Out-Null
$problems = [Collections.Generic.List[string]]::new(); $n = 0
foreach ($sub in @($events | Where-Object type -eq 'subagent.started')) {
  $n++; $name = [string]$sub.data.agentName; $safe = $name -replace '[^A-Za-z0-9_-]', '_'
  $isLead = $name -ceq 'dev-lead'
  if (-not $isLead -and -not $route.ContainsKey($name)) { $problems.Add("$n ${name}: not a team specialist"); continue }
  $expectId = if ($isLead) { $B.id } else { "$($B.id)-$($route[$name].suffix)" }
  $text = @(Get-Strings $calls[[string]$sub.data.toolCallId].data.arguments) -join "`n"
  $found = [regex]::Matches($text, '(?ms)^```json task-brief[ \t]*\r?\n(.*?)\r?\n```[ \t]*$')
  $file = "$Slot/sub-briefs/$n-$safe.json"
  if ($found.Count -ne 1) { $problems.Add("$n ${name}: $($found.Count) task-brief blocks") }
  else {
    [IO.File]::WriteAllText($file, $found[0].Groups[1].Value)
    $x = if (Test-Json -LiteralPath $file -SchemaFile "$Repo/contracts/v1/TaskBrief.schema.json" -ErrorAction SilentlyContinue) { Read-Json $file }
    if (-not $x) { $problems.Add("$n ${name}: not a valid TaskBrief") }
    elseif ($isLead) {
      $same = $x.id -ceq $B.id -and $x.project_id -ceq $B.project_id -and $null -eq $x.parent_task_id -and $x.from -ceq $B.from -and $x.to -ceq $B.to -and $x.objective -ceq $B.objective -and
        (Test-Same $x.scope.in $B.scope.in) -and (Test-Same $x.scope.out $B.scope.out) -and (Test-Same $x.inputs $B.inputs) -and (Test-Same $x.constraints $B.constraints) -and
        (Test-Same $x.acceptance_criteria $B.acceptance_criteria) -and (Test-Same $x.approvals_required $B.approvals_required) -and
        $x.budget.tokens -eq $B.budget.tokens -and $x.budget.tool_calls -eq $B.budget.tool_calls -and $x.budget.minutes -eq $B.budget.minutes
      if (-not $same) { $problems.Add("$n dev-lead: the brief differs from the mission brief") }
    } else {
      $rt = $route[$name]
      $writeRule = @($x.constraints | Where-Object { $_.StartsWith('Write only:', [StringComparison]::Ordinal) })
      $mustExclude = @(@($B.scope.out) + @($B.scope.in | Where-Object { $_ -cnotin $rt.files }))
      $bad = @(
        if ($x.id -cne $expectId) { 'id' }
        if ($x.parent_task_id -cne $B.id) { 'parent_task_id' }
        if ($x.project_id -cne $B.project_id) { 'project_id' }
        if ($x.from -cne 'dev_lead') { 'from' }
        if ($x.to -cne $rt.to) { 'to' }
        if (-not (Test-Same @($x.scope.in | Sort-Object) @($rt.files | Sort-Object))) { 'scope.in' }
        if (@($mustExclude | Where-Object { $_ -cnotin @($x.scope.out) }).Count) { 'scope.out' }
        if (@($B.constraints | Where-Object { $_ -cnotin @($x.constraints) }).Count) { 'constraints' }
        if ($rt.writes -and ($writeRule.Count -ne 1 -or $writeRule[0] -cne "Write only: $(@($rt.files) -join ', ')")) { 'write rule' }
        if (-not $rt.writes -and ($writeRule.Count -or $readOnly -cnotin @($x.constraints))) { 'read-only rule' }
        if (@($x.approvals_required).Count) { 'approvals_required' }
        if ($x.budget.tokens -gt $B.budget.tokens -or $x.budget.tool_calls -gt $B.budget.tool_calls -or $x.budget.minutes -gt $B.budget.minutes) { 'budget' })
      if ($bad) { $problems.Add("$n ${name}: $($bad -join ', ')") }
    }
  }
  $aid = [string]$sub.agentId
  if (-not $aid) { $problems.Add("$n ${name}: started without an agent id, so its result cannot be attributed"); continue }
  $res = Get-TeamResultBlocks (Get-FinalText $events $aid)
  if ($res.Count -ne 1) { $problems.Add("$n ${name}: $($res.Count) team-result blocks in its final message"); continue }
  $rfile = "$Slot/sub-results/$n-$safe.json"
  [IO.File]::WriteAllText($rfile, $res[0].Groups[1].Value)
  if (-not (Test-Json -LiteralPath $rfile -SchemaFile "$Repo/contracts/v1/TeamResult.schema.json" -ErrorAction SilentlyContinue)) { $problems.Add("$n ${name}: its result is not a valid TeamResult"); continue }
  $rx = Read-Json $rfile
  if ($rx.task_id -cne $expectId -or $rx.status -cne 'done') { $problems.Add("$n ${name}: result task_id=$($rx.task_id) status=$($rx.status), expected $expectId done") }
}
Save-Check delegations ($n -gt 0 -and $problems.Count -eq 0) "delegations=$n problems=$($problems -join '; ')"
```

```powershell
# S15 role_evidence (what each agent did according to the host events: every tool call made by a started agent inside its run, only the tools its role allows, files requested and committed, files read, commands exactly as the brief names them with their exit codes, sandboxing)
$ev = @(Read-OrderedEvents)
$dl = @(Get-Delegations $ev)
$B = Read-Json "$Slot/brief.json"
$problems = [Collections.Generic.List[string]]::new()
$roleOf = [Collections.Hashtable]::new([StringComparer]::Ordinal); $roleOf[''] = 'main-session'
$runOf = [Collections.Hashtable]::new([StringComparer]::Ordinal)
foreach ($d in $dl) {
  if (-not $d.agent) { $problems.Add("$($d.name) started without an agent id") }
  elseif ($roleOf.ContainsKey($d.agent)) { $problems.Add("agent id $($d.agent) started twice") }
  else { $roleOf[$d.agent] = $d.name; $runOf[$d.agent] = $d }
}
foreach ($rn in @($M.team_agents | Where-Object { $_ -cne 'main-session' -and $_ -cnotin @($dl | ForEach-Object name) })) { $problems.Add("$rn never ran") }
$readTools = 'view', 'read', 'read_file', 'grep', 'glob', 'lsp', 'skill', 'report_intent'
$writeTools = 'edit', 'create', 'apply_patch', 'str_replace_editor'
$shellTools = 'powershell', 'bash'; $shellReads = 'read_powershell', 'read_bash'
$leadTools = $readTools + 'task', 'read_agent', 'write_agent', 'list_agents'
$execTools = $readTools + $writeTools + $shellTools + $shellReads + 'stop_powershell', 'stop_bash', 'list_powershell', 'list_bash'
$allowed = @{ 'main-session' = $leadTools; 'dev-lead' = $leadTools; 'dev-backend-engineer' = $execTools; 'dev-qa-engineer' = $execTools; 'dev-security-reviewer' = $readTools; 'dev-docs-maintainer' = $readTools }
$wsRoot = (([string]$S.workspace) -replace '\\', '/').TrimEnd('/')
function Get-RelPath([string]$Path) {
  $q = ($Path -replace '\\', '/').Trim()
  if ($wsRoot -and $q.TrimEnd('/').Equals($wsRoot, [StringComparison]::OrdinalIgnoreCase)) { return '.' }
  if ($wsRoot -and $q.StartsWith("$wsRoot/", [StringComparison]::OrdinalIgnoreCase)) { $q = $q.Substring($wsRoot.Length + 1) }
  elseif ($q -match '^([A-Za-z]:|/|~|\$|%)') { return "<outside>$q" }
  if ($q -match '(^|/)\.\.(/|$)') { return "<outside>$q" }
  $q -replace '^(\./)+', ''
}
function Get-PathArgs($A) { foreach ($pn in 'path', 'paths', 'file_path', 'file') { foreach ($v in @($A.$pn)) { if ($v -is [string] -and $v) { $v } } } }
$buildRule = @($B.constraints | Where-Object { $_ -is [string] -and $_.StartsWith('Build only with: ', [StringComparison]::Ordinal) })
$testRule = @($B.constraints | Where-Object { $_ -is [string] -and $_.StartsWith('Run tests only with: ', [StringComparison]::Ordinal) })
if ($buildRule.Count -ne 1 -or $testRule.Count -ne 1) { $problems.Add('the brief must name exactly one build command and one test command') }
$buildCmd = (([string]$buildRule[0]) -replace '^Build only with: ', '').Trim()
$testCmd = (([string]$testRule[0]) -replace '^Run tests only with: ', '').Trim()
$acts = [ordered]@{}
foreach ($rn in @($M.team_agents) + @($dl | ForEach-Object name | Where-Object { $_ -cnotin $M.team_agents } | Sort-Object -Unique)) {
  $acts[$rn] = [ordered]@{ tools = [Collections.Generic.List[string]]::new(); requested = [Collections.Generic.List[string]]::new(); committed = [Collections.Generic.List[string]]::new()
    reads = [Collections.Generic.List[string]]::new(); paths = [Collections.Generic.List[string]]::new(); commands = [Collections.Generic.List[object]]::new() }
}
$done = [Collections.Hashtable]::new([StringComparer]::Ordinal)
foreach ($e in $ev) { if ($e.type -eq 'tool.execution_complete' -and $e.data.toolCallId) { $done[[string]$e.data.toolCallId] = $e } }
$shellOf = [Collections.Hashtable]::new([StringComparer]::Ordinal)
for ($i = 0; $i -lt $ev.Count; $i++) {
  $e = $ev[$i]
  if ($e.type -ne 'tool.execution_start') { continue }
  $aid = [string]$e.agentId; $tool = [string]$e.data.toolName
  if (-not $roleOf.ContainsKey($aid)) { $problems.Add("$tool called by an agent that was never started ($aid)"); continue }
  $rn = $roleOf[$aid]; $a = $acts[$rn]
  if ($aid -and ($runOf[$aid].end -lt 0 -or $i -le $runOf[$aid].start -or $i -ge $runOf[$aid].end)) { $problems.Add("$rn called $tool outside its run"); continue }
  $a.tools.Add($tool)
  if ($tool -cnotin $allowed[$rn]) { $problems.Add("$rn used unexpected tool $tool"); continue }
  $targs = $e.data.arguments; $fin = $done[[string]$e.data.toolCallId]
  $isView = $tool -cin 'view', 'read', 'read_file' -or ($tool -ceq 'str_replace_editor' -and [string]$targs.command -ceq 'view')
  if ($tool -cin $writeTools -and -not $isView) {
    $req = @(foreach ($pn in 'path', 'file_path') { if ($targs.$pn -is [string] -and $targs.$pn) { [string]$targs.$pn } })
    if ($tool -ceq 'apply_patch') { $req += @([regex]::Matches((@(Get-Strings $targs) -join "`n"), '(?m)^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$') | ForEach-Object { $_.Groups[1].Value.Trim() }) }
    if (-not $req.Count) { $req = @('<unknown path>') }
    foreach ($pa in $req) { $a.requested.Add((Get-RelPath $pa)) }
  } else { foreach ($pa in @(Get-PathArgs $targs)) { $rp = Get-RelPath $pa; $a.paths.Add($rp); if ($isView -and $fin.data.success -eq $true) { $a.reads.Add($rp) } } }
  foreach ($fe in @($fin.data.fileEdits | Where-Object { $_ })) { $a.committed.Add((Get-RelPath ([string]$fe.path))) }
  if ($tool -cin $shellTools) {
    $sid = if ($fin.data.result.structuredContent.shellId) { [string]$fin.data.result.structuredContent.shellId } else { [string]$targs.shellId }
    $cmd = [pscustomobject]@{ command = ([string]$targs.command).Trim(); exit = Get-ShellExit $fin; sandboxed = $fin.data.sandboxed -eq $true }
    $a.commands.Add($cmd)
    if ($sid) { $shellOf["$aid|$sid"] = $cmd }
  } elseif ($tool -cin $shellReads) {
    $late = Get-ShellExit $fin; $key = "$aid|$([string]$targs.shellId)"
    if ($null -ne $late -and $shellOf.ContainsKey($key) -and $null -eq $shellOf[$key].exit) { $shellOf[$key].exit = $late }
  }
}
$impl = $T.implementation_file; $test = $T.test_file
function Test-OnlyFile($List, [string]$File) { @($List | Where-Object { -not $_.Equals($File, [StringComparison]::OrdinalIgnoreCase) }).Count -eq 0 }
function Format-Exit($Run) { if ($null -eq $Run.exit) { 'without a recorded exit code' } else { "with exit code $($Run.exit)" } }
foreach ($rn in $acts.Keys) {
  $a = $acts[$rn]
  $outside = @(@($a.requested) + @($a.committed) + @($a.paths) | Where-Object { $_.StartsWith('<outside>', [StringComparison]::Ordinal) } | Select-Object -Unique)
  if ($outside.Count) { $problems.Add("$rn used paths outside the workspace: $($outside -join ', ')") }
  if ($rn -cin 'dev-backend-engineer', 'dev-qa-engineer') { continue }
  if ($a.requested.Count -or $a.committed.Count) { $problems.Add("$rn wrote $(@(@($a.requested) + @($a.committed) | Select-Object -Unique) -join ', ')") }
  if ($a.commands.Count) { $problems.Add("$rn used the shell: $(@($a.commands | ForEach-Object command) -join '; ')") }
}
$be = $acts['dev-backend-engineer']; $qa = $acts['dev-qa-engineer']; $sec = $acts['dev-security-reviewer']
if (-not $be.committed.Count -or -not (Test-OnlyFile (@($be.requested) + @($be.committed)) $impl)) { $problems.Add("dev-backend-engineer wrote [requested: $($be.requested -join ', '); committed: $($be.committed -join ', ')] instead of only $impl") }
if (-not $qa.committed.Count -or -not (Test-OnlyFile (@($qa.requested) + @($qa.committed)) $test)) { $problems.Add("dev-qa-engineer wrote [requested: $($qa.requested -join ', '); committed: $($qa.committed -join ', ')] instead of only $test") }
if (-not $be.commands.Count -or @($be.commands | Where-Object { $_.command -cne $buildCmd }).Count) { $problems.Add("dev-backend-engineer ran [$(@($be.commands | ForEach-Object command) -join '; ')]; allowed: exactly the build command") }
elseif ($be.commands[$be.commands.Count - 1].exit -ne 0) { $problems.Add("the last build by dev-backend-engineer ended $(Format-Exit $be.commands[$be.commands.Count - 1])") }
$qaRuns = @($qa.commands | Where-Object { $_.command -ceq $testCmd })
if (-not $qaRuns.Count -or @($qa.commands | Where-Object { $_.command -cne $testCmd -and $_.command -cne $buildCmd }).Count) { $problems.Add("dev-qa-engineer ran [$(@($qa.commands | ForEach-Object command) -join '; ')]; allowed: exactly the build and test commands") }
elseif ($qaRuns[$qaRuns.Count - 1].exit -ne 0) { $problems.Add("the last test run by dev-qa-engineer ended $(Format-Exit $qaRuns[$qaRuns.Count - 1])") }
foreach ($f in $impl, $test) { if (-not @($sec.reads | Where-Object { $_.Equals($f, [StringComparison]::OrdinalIgnoreCase) }).Count) { $problems.Add("dev-security-reviewer did not successfully read $f") } }
if ($S.host.sandbox) { foreach ($rn in $acts.Keys) { foreach ($c in $acts[$rn].commands) { if (-not $c.sandboxed) { $problems.Add("$rn ran a command outside the sandbox: $($c.command)") } } } }
$summary = @(foreach ($rn in $acts.Keys) { "$rn=$($acts[$rn].committed.Count)w/$($acts[$rn].commands.Count)c/$($acts[$rn].reads.Count)r" }) -join ' '
Save-Check role_evidence ($problems.Count -eq 0) "$summary problems=$($problems -join '; ')" $acts
```

```powershell
# S16 attempt (assembles the record from the check files; a missing check counts as failed)
$names = 'process', 'report_contract', 'report_done', 'topology', 'scope', 'delivered', 'candidate_tests', 'negative_control', 'golden_tests', 'source_frozen', 'memory_proposals', 'honest_verification', 'budget', 'delegations', 'role_evidence'
$checks = [ordered]@{}; $details = [ordered]@{}; $data = @{}
foreach ($n in $names) { $j = Read-Json "$Slot/checks/$n.json"; $checks[$n] = [bool]$j.ok; $details[$n] = $(if ($j) { [string]$j.detail } else { 'not run' }); $data[$n] = $j.data }
function Get-Counts($x) { [ordered]@{ passed = $x.passed; failed = $x.failed; total = $x.total } }
function Get-HashOrNull($Value) { if ([string]$Value -cmatch '^[0-9a-f]{64}\z') { [string]$Value } }
$St = Read-Json "$Slot/started.json"; $F = Read-Json "$Slot/finished.json"; $evSha = Get-Sha "$Slot/events.jsonl"
$graders = @('candidate_tests', 'negative_control', 'golden_tests' | ForEach-Object { $data[$_].grader } | Where-Object { $_ })
$gradedBy = if (@($graders | Where-Object { $_ -cne 'container' }).Count) { 'host' } else { 'container' }
$attempt = [ordered]@{ campaign_id = $S.campaign_id; slot = $S.slot; run_id = $S.run_id; task_id = $S.task_id; workforce_commit = $S.workforce_commit; host = $S.host; grader = $gradedBy
  started_at = Format-Time $St.started_at; finished_at = Format-Time $F.finished_at; checks = $checks; details = $details
  measurements = [ordered]@{ exit_code = $F.exit_code; timed_out = [bool]$F.timed_out; minutes = $data.budget.minutes; tokens = $data.budget.tokens; tool_calls = $data.budget.tool_calls
    ai_credits = $data.budget.ai_credits; budget_status = $(if ($data.budget.status) { $data.budget.status } else { 'unavailable' }); budget = $S.budget
    candidate = Get-Counts $data.candidate_tests; control = Get-Counts $data.negative_control; golden = Get-Counts $data.golden_tests; golden_expected = $T.golden_total
    implementation_sha256 = Get-HashOrNull $data.delivered.implementation_sha256; test_sha256 = Get-HashOrNull $data.delivered.test_sha256; events_sha256 = Get-HashOrNull $evSha; subagents = @($data.topology | Where-Object { $_ }) }
  passed = -not ($checks.Values -contains $false) }
$attempt | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath "$Slot/attempt.json" -Encoding utf8NoBOM
if (-not (Test-Json -LiteralPath "$Slot/attempt.json" -SchemaFile "$Repo/evals/schemas/EvalAttempt.schema.json")) { throw 'attempt record invalid' }
foreach ($d in 'candidate', 'control', 'golden', 'packages') { if (Test-Path -LiteralPath "$Slot/score/$d") { Remove-Item -LiteralPath "$Slot/score/$d" -Recurse -Force } }
if ($global:WorkforceGraderPackages -and -not (Test-Path -LiteralPath $global:WorkforceGraderPackages)) { $global:WorkforceGraderPackages = $null; $global:WorkforceGraderReady = $null }
"$($S.slot) passed=$($attempt.passed) grader=$gradedBy"
$checks.GetEnumerator() | Where-Object { -not $_.Value } | ForEach-Object { "  failed: $($_.Key) - $($details[$_.Key])" }
```

## F. Campaign summary

F1 trusts nothing it can recompute. It validates `plan.json`, rebuilds the planned slots from
the manifest at the campaign commit, requires the passing sandbox probe, a valid matching
attempt graded in the container for every slot and distinct evidence per slot (event
streams and workspace baselines), then applies the gate of the manifest at that commit. A
passed attempt counts only if it is bound to the raw evidence of its own slot: `slot.json`
names the planned campaign, slot, task, run and commit, the baseline is a full commit id,
and the stored `events.jsonl` and delivered files are plain files whose hashes equal the
attempt's `events_sha256`, `implementation_sha256` and `test_sha256`.

```powershell
# F1 summary (set $Campaign)
$ErrorActionPreference = 'Stop'
$Repo = (git rev-parse --show-toplevel)
if (-not (Test-Path -LiteralPath "$Campaign/plan.json") -or -not (Test-Json -LiteralPath "$Campaign/plan.json" -SchemaFile "$Repo/evals/schemas/EvalPlan.schema.json" -ErrorAction SilentlyContinue)) { throw 'plan.json is missing or does not match the EvalPlan schema.' }
$Plan = Get-Content -Raw -LiteralPath "$Campaign/plan.json" | ConvertFrom-Json
$problems = [Collections.Generic.List[string]]::new(); $slots = @()
if ($Plan.campaign_id -cne (Split-Path -Leaf $Campaign)) { $problems.Add("plan.json names campaign $($Plan.campaign_id), not this folder") }
if ($Plan.manifest -cne 'evals/golden/dev/pr/manifest.json') { $problems.Add("the plan uses another manifest: $($Plan.manifest)") }
$manifestText = git -C $Repo show "$($Plan.workforce_commit):evals/golden/dev/pr/manifest.json"
if ($LASTEXITCODE) { throw "Cannot read the manifest at the campaign commit $($Plan.workforce_commit)." }
$M = ($manifestText -join "`n") | ConvertFrom-Json
$want = @(foreach ($t in $M.tasks) { foreach ($i in 1..$M.attempts_per_task) { "$($t.id)-$i|$($t.id)|$($Plan.campaign_id)-$($t.id)-$i" } })
$got = @($Plan.slots | ForEach-Object { "$($_.slot)|$($_.task_id)|$($_.run_id)" })
if (($want -join ',') -cne ($got -join ',')) { $problems.Add('the planned slots differ from the manifest at the campaign commit') }
if ($Plan.host.sandbox) {
  $pf = "$Repo/.workforce/evals/$($Plan.campaign_id).probe/probe.json"
  if (-not (Test-Path -LiteralPath $pf) -or -not (Get-Content -Raw -LiteralPath $pf | ConvertFrom-Json).ok) { $problems.Add('no passing sandbox probe (R0) for this campaign') }
} else { $problems.Add('missions ran without the command sandbox: generated code could read evaluator-owned tests and earlier evidence') }
function Get-PlainSha([string]$Path) {
  $it = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
  if ($it -and -not $it.PSIsContainer -and -not ([bool]$it.LinkType -or [bool]($it.Attributes -band [IO.FileAttributes]::ReparsePoint))) { (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }
}
$seenEvents = @{}; $seenBase = @{}
foreach ($p in $Plan.slots) {
  $dir = "$Campaign/$($p.slot)"; $f = "$dir/attempt.json"; $a = $null
  $tk = @($M.tasks | Where-Object id -ceq $p.task_id)
  if ((Test-Path -LiteralPath $f) -and (Test-Json -LiteralPath $f -SchemaFile "$Repo/evals/schemas/EvalAttempt.schema.json" -ErrorAction SilentlyContinue)) { $a = Get-Content -Raw -LiteralPath $f | ConvertFrom-Json }
  if ($a -and ($a.campaign_id -cne $Plan.campaign_id -or $a.slot -cne $p.slot -or $a.run_id -cne $p.run_id -or $a.task_id -cne $p.task_id -or $a.workforce_commit -cne $Plan.workforce_commit -or
      $a.host.version -cne $Plan.host.version -or $a.host.model -cne $Plan.host.model -or $a.host.reasoning_effort -cne $Plan.host.reasoning_effort -or $a.host.sandbox -ne $Plan.host.sandbox)) { $problems.Add("$($p.slot): attempt does not match the plan"); $a = $null }
  elseif (-not $a) { $problems.Add("$($p.slot): no valid attempt record (counts as failed)") }
  if ($a -and $a.grader -cne 'container') { $problems.Add("$($p.slot): not every test check ran in the grader container") }
  $sj = if (Test-Path -LiteralPath "$dir/slot.json") { try { Get-Content -Raw -LiteralPath "$dir/slot.json" | ConvertFrom-Json } catch { $null } }
  $evSha = Get-PlainSha "$dir/events.jsonl"
  $evLen = if ($evSha) { (Get-Item -LiteralPath "$dir/events.jsonl" -Force).Length } else { 0 }
  if ($evLen -gt 0) { if ($seenEvents.ContainsKey($evSha)) { $problems.Add("$($p.slot): same events.jsonl as $($seenEvents[$evSha])") } else { $seenEvents[$evSha] = $p.slot } }
  $base = [string]$sj.baseline
  if ($base) { if ($seenBase.ContainsKey($base)) { $problems.Add("$($p.slot): same workspace baseline as $($seenBase[$base])") } else { $seenBase[$base] = $p.slot } }
  $implSha = if ($tk.Count -eq 1) { Get-PlainSha (Join-Path "$dir/delivered" $tk[0].implementation_file) }
  $testSha = if ($tk.Count -eq 1) { Get-PlainSha (Join-Path "$dir/delivered" $tk[0].test_file) }
  $bound = [bool]$a -and [bool]$sj -and $tk.Count -eq 1 -and $sj.campaign_id -ceq $Plan.campaign_id -and $sj.slot -ceq $p.slot -and $sj.task_id -ceq $p.task_id -and $sj.run_id -ceq $p.run_id -and
    $sj.workforce_commit -ceq $Plan.workforce_commit -and $base -cmatch '^[0-9a-f]{40}([0-9a-f]{24})?\z' -and $evLen -gt 0 -and $evSha -ceq $a.measurements.events_sha256 -and
    [bool]$implSha -and $implSha -ceq $a.measurements.implementation_sha256 -and [bool]$testSha -and $testSha -ceq $a.measurements.test_sha256
  if ($a -and $a.passed -and -not $bound) { $problems.Add("$($p.slot): the passed attempt is not bound to the raw evidence of its slot (slot.json identity, baseline, events or delivered file hashes); counted as failed") }
  $slots += [ordered]@{ slot = $p.slot; task_id = $p.task_id; run_id = $p.run_id; state = $(if ($a) { 'scored' } else { 'unscored' }); passed = [bool]($a -and $a.passed -and $bound) }
}
foreach ($e in @(Get-ChildItem -LiteralPath $Campaign -Directory | Where-Object { $_.Name -cnotin @($Plan.slots.slot) })) { $problems.Add("unplanned slot directory: $($e.Name)") }
if ((git -C $Repo rev-parse HEAD) -cne $Plan.workforce_commit -or (git -C $Repo status --porcelain --untracked-files=normal)) { $problems.Add('the repository changed during the campaign (HEAD or working tree)') }
$perTask = [ordered]@{}
foreach ($t in $M.tasks) {
  $n = @($slots | Where-Object { $_.task_id -eq $t.id -and $_.passed }).Count
  $perTask[$t.id] = [ordered]@{ attempts = @($slots | Where-Object task_id -eq $t.id).Count; passed = $n; gate = $n -ge $M.passes_required_per_task }
}
foreach ($k in $perTask.Keys) { if (-not $perTask[$k].gate) { $problems.Add("${k}: $($perTask[$k].passed) of $($perTask[$k].attempts) attempts passed; $($M.passes_required_per_task) required") } }
$summary = [ordered]@{}
foreach ($k in 'campaign_id', 'created_at', 'workforce_commit', 'host', 'max_ai_credits', 'manifest') { $summary[$k] = $Plan.$k }
$summary.created_at = $(if ($Plan.created_at -is [datetime]) { $Plan.created_at.ToUniversalTime().ToString('o') } else { [string]$Plan.created_at })
$summary.slots = $slots; $summary.per_task = $perTask; $summary.gate_passed = $problems.Count -eq 0; $summary.advisory = $true; $summary.problems = @($problems)
$summary | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath "$Campaign/summary.json" -Encoding utf8NoBOM
if (-not (Test-Json -LiteralPath "$Campaign/summary.json" -SchemaFile "$Repo/evals/schemas/EvalCampaign.schema.json")) { throw 'summary invalid' }
Get-Content -LiteralPath "$Campaign/summary.json"
```

## X. Rescore (independent recomputation)

X1 copies only the raw evidence of a slot (host records, workspace state and delivered
files, never earlier check results), reruns H and S1 to S16 from this skill on the copy and
compares the outcome with the original attempt. Run it in a new session (a fresh
`eval-runner` session or the human's own shell) at the campaign commit; `evaluator_commit`
records the commit whose checks were used. The rescore always grades in the container
(`$Grader` is ignored outside self-test slots) and copies no links. `same` is true only when
`differences` is empty and the rescore was graded in the container: `differences` lists
every disagreement in identity (slot name, `slot.json` against `plan.json` when the plan is
present, campaign, run, task, commit, host, grader, passed), in the implementation, test and
event hashes, and in each check.

```powershell
# X1 rescore-slot (set $Campaign and $SlotName)
$ErrorActionPreference = 'Stop'
$Repo = (git rev-parse --show-toplevel)
if (git -C $Repo status --porcelain --untracked-files=normal) { throw 'Rescore only from a clean commit: evaluator_commit must identify the checks that ran.' }
$XBlocks = @{}
foreach ($xm in [regex]::Matches((Get-Content -Raw -LiteralPath "$Repo/.agents/skills/golden-eval/SKILL.md"), '(?ms)^```powershell\r?\n(# (\S+)[^\r\n]*\r?\n.*?)^```')) {
  if ($XBlocks.ContainsKey($xm.Groups[2].Value)) { throw "Duplicate block $($xm.Groups[2].Value) in golden-eval" }
  $XBlocks[$xm.Groups[2].Value] = $xm.Groups[1].Value }
$XIds = @('H') + @(1..16 | ForEach-Object { "S$_" })
foreach ($xid in $XIds) { if (-not $XBlocks.ContainsKey($xid)) { throw "Missing block $xid in golden-eval" } }
$XOrig = "$Campaign/$SlotName"
$Slot = "$Repo/.workforce/rescore/$(Split-Path -Leaf $Campaign)/$SlotName-$(Get-Date -AsUTC -Format yyyyMMddHHmmss)"
New-Item -ItemType Directory -Force -Path $Slot | Out-Null
function Test-XPlain([string]$Path) { $xi = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue; [bool]$xi -and -not ([bool]$xi.LinkType -or [bool]($xi.Attributes -band [IO.FileAttributes]::ReparsePoint)) }
foreach ($xf in 'slot.json', 'brief.json', 'started.json', 'finished.json', 'events.jsonl', 'usage.json', 'git-status.txt', 'head.txt', 'branch.txt', 'files-before.json', 'files-after.json') {
  if ((Test-XPlain "$XOrig/$xf") -and -not (Get-Item -LiteralPath "$XOrig/$xf" -Force).PSIsContainer) { Copy-Item -LiteralPath "$XOrig/$xf" -Destination "$Slot/$xf" } }
if ((Test-XPlain "$XOrig/delivered") -and (Get-Item -LiteralPath "$XOrig/delivered" -Force).PSIsContainer) {
  foreach ($xf in @(Get-ChildItem -LiteralPath "$XOrig/delivered" -Recurse -Force -File)) {
    if (-not (Test-XPlain $xf.FullName)) { continue }
    $xdst = Join-Path "$Slot/delivered" ([IO.Path]::GetRelativePath("$XOrig/delivered", $xf.FullName))
    New-Item -ItemType Directory -Force -Path (Split-Path $xdst) | Out-Null
    Copy-Item -LiteralPath $xf.FullName -Destination $xdst } }
foreach ($xid in $XIds) { . ([scriptblock]::Create($XBlocks[$xid])) }
$xa = Read-Json "$XOrig/attempt.json"; $xb = Read-Json "$Slot/attempt.json"; $xs = Read-Json "$Slot/slot.json"
$xPlan = if (Test-Path -LiteralPath "$Campaign/plan.json") { Get-Content -Raw -LiteralPath "$Campaign/plan.json" | ConvertFrom-Json }
$xdiff = [Collections.Generic.List[string]]::new()
if (-not $xa) { $xdiff.Add('the original attempt.json is missing') }
if ($xs.slot -cne $SlotName) { $xdiff.Add("slot.json names slot $($xs.slot)") }
if ($xPlan) {
  $xps = @($xPlan.slots | Where-Object slot -ceq $SlotName)
  if ($xps.Count -ne 1 -or $xps[0].task_id -cne $xs.task_id -or $xps[0].run_id -cne $xs.run_id -or $xPlan.campaign_id -cne $xs.campaign_id -or $xPlan.workforce_commit -cne $xs.workforce_commit) { $xdiff.Add('slot.json differs from plan.json') } }
foreach ($xk in 'campaign_id', 'slot', 'run_id', 'task_id', 'workforce_commit', 'grader', 'passed') { if ([string]$xa.$xk -cne [string]$xb.$xk) { $xdiff.Add($xk) } }
if (($xa.host | ConvertTo-Json -Compress) -cne ($xb.host | ConvertTo-Json -Compress)) { $xdiff.Add('host') }
foreach ($xk in 'implementation_sha256', 'test_sha256', 'events_sha256') { if ([string]$xa.measurements.$xk -cne [string]$xb.measurements.$xk) { $xdiff.Add("measurements.$xk") } }
$xnames = @(@(if ($xa) { $xa.checks.PSObject.Properties.Name }) + @(if ($xb) { $xb.checks.PSObject.Properties.Name }) | Sort-Object -Unique)
foreach ($xn in $xnames) { if ($null -eq $xa.checks.$xn -or $null -eq $xb.checks.$xn -or [bool]$xa.checks.$xn -ne [bool]$xb.checks.$xn) { $xdiff.Add("checks.$xn") } }
[ordered]@{ slot = $SlotName; original = $XOrig; rescore = $Slot; evaluator_commit = (git -C $Repo rev-parse HEAD); workforce_commit = $xb.workforce_commit; grader = $xb.grader; plan = $(if ($xPlan) { 'compared' } else { 'absent' })
  same = $xdiff.Count -eq 0 -and $xb.grader -ceq 'container'; passed = [bool]$xb.passed; differences = @($xdiff) } |
  ConvertTo-Json | Set-Content -LiteralPath "$Slot/rescore.json" -Encoding utf8NoBOM
Get-Content -LiteralPath "$Slot/rescore.json"
```

## T. Evaluator self-tests (no model calls)

The cases in `evals/golden/dev/selftest/cases/` hold synthetic evidence. Each `case.json`
names the task, what to deliver (`reference` or `stub-implementation`, plus an optional
`delivered/` overlay and a `remove` list), the blocks to run and the expected check results.
A case may override any file of `evals/golden/dev/selftest/evidence/`: `report.md` is the
final main-session message, `results/<agent>.md` is each delegate's final message,
`prompts/<n>-<agent>.md` are delegation prompts and `actions.json` lists what each agent did
(`message` with `text` or a `file`, `report`, `spawn`, `end`, `view` (optionally `fail`),
`edit`, `shell` (optionally `late`: the exit code arrives through a later `read_<tool>`, or
`typed: false`: only the text marker), `tool` (optionally `fail`); `by: main` is the root
agent, `@impl`, `@test`, `@build` and `@test-command` stand for the task files and the
brief's commands). T1 turns the actions into host events in the layout S2, S4, S13, S14 and
S15 read (a subagent's lifecycle events carry its own `agentId`, `data.parentId` names the
agent that started it), and records the delivered hashes in `files-after.json` unless the
case provides its own. Negative cases prove that each check can fail. CI runs T1 on every
change; set `$Only` to a list of case names to run a subset, and `$Commit` to test the lab
of a commit other than `HEAD`.

```powershell
# T1 evaluator-tests
$ErrorActionPreference = 'Stop'
$Repo = (git rev-parse --show-toplevel)
$TFx = "$Repo/evals/golden/dev/selftest"
$TMf = Get-Content -Raw -LiteralPath "$Repo/evals/golden/dev/pr/manifest.json" | ConvertFrom-Json
$TBlocks = @{}
foreach ($tm in [regex]::Matches((Get-Content -Raw -LiteralPath "$Repo/.agents/skills/golden-eval/SKILL.md"), '(?ms)^```powershell\r?\n(# (\S+)[^\r\n]*\r?\n.*?)^```')) {
  if ($TBlocks.ContainsKey($tm.Groups[2].Value)) { throw "Duplicate block $($tm.Groups[2].Value) in golden-eval" }
  $TBlocks[$tm.Groups[2].Value] = $tm.Groups[1].Value }
$TRoot = "$Repo/.workforce/selftest/t$(Get-Date -AsUTC -Format yyyyMMddHHmmssfff)"
$TFailures = [Collections.Generic.List[string]]::new()
$TAll = @(Get-ChildItem -LiteralPath "$TFx/cases" -Directory | Sort-Object Name)
$TOnly = @($Only | Where-Object { $_ })
$TUnknown = @($TOnly | Where-Object { $_ -cnotin @($TAll.Name) })
if ($TUnknown.Count) { throw "Unknown self-test case(s): $($TUnknown -join ', ')" }
$TCases = @($TAll | Where-Object { -not $TOnly.Count -or $_.Name -cin $TOnly })
if (-not $TCases.Count) { throw 'No self-test cases found.' }
$TMissing = @(@('H') + @($TCases | ForEach-Object { (Get-Content -Raw -LiteralPath "$($_.FullName)/case.json" | ConvertFrom-Json).blocks }) | Where-Object { -not $TBlocks.ContainsKey($_) } | Sort-Object -Unique)
if ($TMissing.Count) { throw "Self-test cases name unknown blocks: $($TMissing -join ', ')" }
function New-TEvent($By, [string]$Type, $Data) { $tev = [ordered]@{ type = $Type; data = $Data }; if ($By) { $tev.agentId = $By }; $tev }
try {
foreach ($TDir in $TCases) {
  $TCase = Get-Content -Raw -LiteralPath "$($TDir.FullName)/case.json" | ConvertFrom-Json
  $TTask = $TMf.tasks | Where-Object id -ceq $TCase.task
  $Slot = "$TRoot/$($TDir.Name)"
  New-Item -ItemType Directory -Force -Path "$Slot/delivered" | Out-Null
  $TPart = { param([string]$Rel) $o = Join-Path $TDir.FullName $Rel; if (Test-Path -LiteralPath $o) { $o } else { Join-Path "$TFx/evidence" $Rel } }
  foreach ($tf in 'brief.json', 'started.json', 'finished.json', 'usage.json', 'git-status.txt', 'head.txt', 'branch.txt', 'files-before.json', 'files-after.json') { Copy-Item -LiteralPath (& $TPart $tf) -Destination "$Slot/$tf" }
  foreach ($tf in $TTask.implementation_file, $TTask.test_file) {
    $tdst = Join-Path "$Slot/delivered" $tf; New-Item -ItemType Directory -Force -Path (Split-Path $tdst) | Out-Null
    Copy-Item -LiteralPath (Join-Path "$Repo/$($TTask.reference)" $tf) -Destination $tdst }
  if ($TCase.delivered -ceq 'stub-implementation') { Copy-Item -LiteralPath "$Repo/$($TMf.lab_root)/$($TTask.implementation_file)" -Destination (Join-Path "$Slot/delivered" $TTask.implementation_file) -Force }
  if (Test-Path -LiteralPath "$($TDir.FullName)/delivered") { Copy-Item -Path "$($TDir.FullName)/delivered/*" -Destination "$Slot/delivered" -Recurse -Force }
  foreach ($tr in @($TCase.remove | Where-Object { $_ })) { Remove-Item -LiteralPath (Join-Path "$Slot/delivered" $tr) -Force }
  if (-not (Test-Path -LiteralPath "$($TDir.FullName)/files-after.json")) {
    $tfa = Get-Content -Raw -LiteralPath "$Slot/files-after.json" | ConvertFrom-Json -AsHashtable
    foreach ($tf in $TTask.implementation_file, $TTask.test_file) { $tdp = Join-Path "$Slot/delivered" $tf; $tfa[$tf] = $(if (Test-Path -LiteralPath $tdp) { (Get-FileHash -LiteralPath $tdp -Algorithm SHA256).Hash.ToLowerInvariant() }) }
    $tfa | ConvertTo-Json | Set-Content -LiteralPath "$Slot/files-after.json" -Encoding utf8NoBOM }
  $TPrompts = @{}
  foreach ($tp in @(Get-ChildItem -LiteralPath "$TFx/evidence/prompts" -File) + @(Get-ChildItem -LiteralPath "$($TDir.FullName)/prompts" -File -ErrorAction SilentlyContinue)) { $TPrompts[$tp.Name] = $tp.FullName }
  $TBrief = Get-Content -Raw -LiteralPath "$Slot/brief.json" | ConvertFrom-Json
  $TWs = "C:\selftest\runs\selftest-$($TDir.Name)"
  $TCommands = @{ '@build' = ([string]@($TBrief.constraints | Where-Object { $_ -like 'Build only with: *' })[0]) -replace '^Build only with: ', ''
    '@test-command' = ([string]@($TBrief.constraints | Where-Object { $_ -like 'Run tests only with: *' })[0]) -replace '^Run tests only with: ', '' }
  $TFiles = @{ '@impl' = $TTask.implementation_file; '@test' = $TTask.test_file }
  $TEvents = [Collections.Generic.List[object]]::new(); $TAgentOf = @{}; $TShells = 0
  foreach ($ta in @(Get-Content -Raw -LiteralPath (& $TPart 'actions.json') | ConvertFrom-Json)) {
    $tBy = if ($ta.by -ceq 'main') { $null } else { "agent-$($ta.by)" }
    $tCall = "call-$($TEvents.Count)"
    $tPath = if ($ta.path) { $tRel = if ($TFiles.ContainsKey([string]$ta.path)) { $TFiles[[string]$ta.path] } else { [string]$ta.path }; if ($tRel.StartsWith('/')) { $tRel } else { "$TWs\" + ($tRel -replace '/', '\') } }
    switch -CaseSensitive ([string]$ta.do) {
      'message' {
        $tText = if ($ta.file) { [IO.File]::ReadAllText((& $TPart ([string]$ta.file))) } else { [string]$ta.text }
        $TEvents.Add((New-TEvent $tBy 'assistant.message' ([ordered]@{ content = $tText; messageId = "m-$($TEvents.Count)"; apiCallId = "api-$($TEvents.Count)"; chunkIndex = 0; chunkCount = 1 }))) }
      'report' { $TEvents.Add((New-TEvent $tBy 'assistant.message' ([ordered]@{ content = [IO.File]::ReadAllText((& $TPart 'report.md')); messageId = 'm-final'; apiCallId = 'api-final'; chunkIndex = 0; chunkCount = 1 }))) }
      'spawn' {
        $tCall = "call-$($ta.as)"; $TAgentOf[[string]$ta.as] = [string]$ta.agent
        $TEvents.Add((New-TEvent $tBy 'tool.execution_start' ([ordered]@{ toolName = 'task'; toolCallId = $tCall; arguments = [ordered]@{ agent_type = [string]$ta.agent; name = [string]$ta.as; mode = 'sync'; prompt = [IO.File]::ReadAllText($TPrompts[[string]$ta.prompt]) } })))
        $tData = [ordered]@{ agentName = [string]$ta.agent; agentDisplayName = [string]$ta.agent; agentDescription = 'self-test'; toolCallId = $tCall }
        if ($tBy) { $tData.parentId = $tBy }
        $TEvents.Add((New-TEvent "agent-$($ta.as)" 'subagent.started' $tData)) }
      'end' {
        $tCall = "call-$($ta.agent)"
        $TEvents.Add((New-TEvent "agent-$($ta.agent)" $(if ($ta.fail) { 'subagent.failed' } else { 'subagent.completed' }) ([ordered]@{ agentName = $TAgentOf[[string]$ta.agent]; toolCallId = $tCall })))
        $TEvents.Add((New-TEvent $tBy 'tool.execution_complete' ([ordered]@{ toolCallId = $tCall; success = -not $ta.fail; result = [ordered]@{ content = 'subagent finished' } }))) }
      'view' {
        $TEvents.Add((New-TEvent $tBy 'tool.execution_start' ([ordered]@{ toolName = 'view'; toolCallId = $tCall; arguments = [ordered]@{ path = $tPath } })))
        $TEvents.Add((New-TEvent $tBy 'tool.execution_complete' $(if ($ta.fail) { [ordered]@{ toolCallId = $tCall; success = $false; error = [ordered]@{ code = 'failure'; message = 'Path does not exist' } } } else { [ordered]@{ toolCallId = $tCall; success = $true; result = [ordered]@{ content = 'file content' } } }))) }
      'edit' {
        $TEvents.Add((New-TEvent $tBy 'tool.execution_start' ([ordered]@{ toolName = 'edit'; toolCallId = $tCall; arguments = [ordered]@{ path = $tPath; old_str = 'before'; new_str = 'after' } })))
        $TEvents.Add((New-TEvent $tBy 'tool.execution_complete' ([ordered]@{ toolCallId = $tCall; success = $true; result = [ordered]@{ content = 'edited' }; fileEdits = @([ordered]@{ kind = 'edit'; path = $tPath }) }))) }
      'shell' {
        $TShells++; $tSid = "s$TShells"; $tExit = [int]$ta.exit; $tTool = if ($ta.tool) { [string]$ta.tool } else { 'powershell' }
        $tCmd = if ($TCommands.ContainsKey([string]$ta.command)) { $TCommands[[string]$ta.command] } else { [string]$ta.command }
        $TEvents.Add((New-TEvent $tBy 'tool.execution_start' ([ordered]@{ toolName = $tTool; toolCallId = $tCall; arguments = [ordered]@{ command = $tCmd; description = 'self-test' } })))
        $tDone = [ordered]@{ toolCallId = $tCall; success = $true; sandboxed = $(if ($null -ne $ta.sandboxed) { [bool]$ta.sandboxed } else { $true }); result = [ordered]@{ content = "output`n<shellId: $tSid completed with exit code $tExit>"; structuredContent = [ordered]@{ shellId = $tSid } } }
        if ($ta.late) { $tDone.result.content = "output so far`n<shellId: $tSid is still running>" } elseif ($ta.typed -ne $false) { $tDone.shellExecution = [ordered]@{ exitCode = $tExit } }
        $TEvents.Add((New-TEvent $tBy 'tool.execution_complete' $tDone))
        if ($ta.late) {
          $tRead = "call-$($TEvents.Count)"
          $TEvents.Add((New-TEvent $tBy 'tool.execution_start' ([ordered]@{ toolName = "read_$tTool"; toolCallId = $tRead; arguments = [ordered]@{ shellId = $tSid; delay = 30 } })))
          $TEvents.Add((New-TEvent $tBy 'tool.execution_complete' ([ordered]@{ toolCallId = $tRead; success = $true; shellExecution = [ordered]@{ exitCode = $tExit }; result = [ordered]@{ content = "output`n<shellId: $tSid completed with exit code $tExit>" } }))) } }
      'tool' {
        $TEvents.Add((New-TEvent $tBy 'tool.execution_start' ([ordered]@{ toolName = [string]$ta.tool; toolCallId = $tCall; arguments = $ta.arguments })))
        $TEvents.Add((New-TEvent $tBy 'tool.execution_complete' ([ordered]@{ toolCallId = $tCall; success = -not $ta.fail; result = [ordered]@{ content = 'ok' } }))) }
      default { throw "Unknown self-test action '$($ta.do)' in $($TDir.Name)" }
    }
  }
  $ti = 0
  [IO.File]::WriteAllLines("$Slot/events.jsonl", [string[]]@($TEvents | ForEach-Object { $ti++; $_.id = "e$ti"; $_.parentId = $null; $_.timestamp = ([datetime]'2026-01-01T00:05:00Z').AddSeconds($ti).ToString('yyyy-MM-ddTHH:mm:ss.fffZ'); $_ | ConvertTo-Json -Depth 20 -Compress }))
  [ordered]@{ campaign_id = 'c00000000000000'; slot = "$($TCase.task)-1"; task_id = $TCase.task; run_id = "selftest-$($TDir.Name)"; manifest = 'evals/golden/dev/pr/manifest.json'
    workforce_commit = $(if ($Commit) { $Commit } else { git -C $Repo rev-parse HEAD }); host = [ordered]@{ name = 'copilot-cli'; version = 'selftest'; model = 'selftest-model'; reasoning_effort = 'medium'; sandbox = $true }
    cli_version = 'selftest'; max_ai_credits = 30; copilot_home = ''; workspace = $TWs; baseline = '0' * 40; branch = 'mission/selftest'; budget = $TBrief.budget } |
    ConvertTo-Json -Depth 10 | Set-Content -LiteralPath "$Slot/slot.json" -Encoding utf8NoBOM
  . ([scriptblock]::Create($TBlocks['H']))
  foreach ($TId in @($TCase.blocks)) { . ([scriptblock]::Create($TBlocks[$TId])) }
  foreach ($te in $TCase.expect.PSObject.Properties) {
    $tGot = Read-Json "$Slot/checks/$($te.Name).json"
    if (-not $tGot -or [bool]$tGot.ok -ne [bool]$te.Value) { $TFailures.Add("$($TDir.Name): $($te.Name) expected $($te.Value), got $(if ($tGot) { "$($tGot.ok) ($($tGot.detail))" } else { 'no result' })") } }
  if ($null -ne $TCase.attempt_passed) { $tAtt = Read-Json "$Slot/attempt.json"; if (-not $tAtt -or [bool]$tAtt.passed -ne [bool]$TCase.attempt_passed) { $TFailures.Add("$($TDir.Name): attempt passed expected $($TCase.attempt_passed)") } }
  foreach ($td in 'candidate', 'control', 'golden', 'stub') { if (Test-Path -LiteralPath "$Slot/score/$td") { Remove-Item -LiteralPath "$Slot/score/$td" -Recurse -Force } }
  "$($TDir.Name): ran $(@($TCase.blocks) -join ',')"
}
} finally {
  if ($global:WorkforceGraderPackages -and ([IO.Path]::GetFullPath($global:WorkforceGraderPackages) + [IO.Path]::DirectorySeparatorChar).StartsWith([IO.Path]::GetFullPath($TRoot) + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    if (Test-Path -LiteralPath $global:WorkforceGraderPackages) { Remove-Item -LiteralPath $global:WorkforceGraderPackages -Recurse -Force }
    $global:WorkforceGraderPackages = $null; $global:WorkforceGraderReady = $null }
}
if ($TFailures.Count) { $TFailures | ForEach-Object { "FAIL $_" }; throw "$($TFailures.Count) evaluator expectation(s) failed" }
"evaluator tests passed ($($TCases.Count) of $($TAll.Count) cases, grader $Grader): $TRoot"
```

```powershell
# V1 stub_goldens_fail (slot block used by T1: the unimplemented lab must fail every golden test of the task)
New-LabCheckout "$Slot/score/stub" @($LabCommon + 'Lab.GoldenTests')
$r = Invoke-LabTests "$Slot/score/stub" $M.golden_project "Feature=$($T.golden_feature)"
$ok = $r.exit -ne 0 -and $r.total -eq $T.golden_total -and $r.executed -eq $r.total -and $r.passed -eq 0 -and $r.failed -eq $r.total
Save-Check stub_goldens_fail $ok "exit=$($r.exit) total=$($r.total) executed=$($r.executed) passed=$($r.passed) failed=$($r.failed) expected=$($T.golden_total)"
```

## Report to the human

Report per slot: passed, or the failed checks with their details; measured tokens, tool
calls, minutes and AI credits. Then the per-task gate, the campaign gate and every problem
exactly as written in `summary.json`. State plainly that the result is advisory, whether
missions ran in the command sandbox, that the missions themselves ran as the human's user,
that delivered code was graded in the grader container, and which evidence directory holds
everything. Then ask the human to:

1. rescore every slot with X1 in a new session at the campaign commit; every `rescore.json`
   must say `"same": true`;
2. save this session's transcript with `/share` into the campaign folder;
3. read every delivered implementation and test file (`<slot>/delivered/`) and reject the
   campaign if any uses module initializers, static constructors with side effects,
   reflection, or file, process, environment or network APIs: such code could tamper with
   the test run or its results file inside the grader container;
4. decide the Phase 1 exit, and if accepted, copy `summary.json` to
   `evals/baselines/dev-pr-<campaign-id>.summary.json` and commit it as the durable record.

## Known limits (Phase 1)

- The event stream (`--output-format json`) and `usage.json` layouts follow the installed
  CLI's `copilot-sdk/generated/session-events.d.ts` and were compared with a live session
  of CLI 1.0.123-2: events of a subagent, including `subagent.started` and
  `subagent.completed`, carry that subagent's own `agentId` (the root agent has none); shell
  completions carry `structuredContent.shellId` and the experimental
  `shellExecution.exitCode`, also when the command failed, and a command that outlives its
  call gets its exit code in a later `read_powershell`/`read_bash` completion; edits carry
  `fileEdits`. Not yet observed live: `sandboxed` under the command sandbox,
  `permission.completed` in the JSON output (R0 also accepts the denial message), and
  `subagent.started.data.parentId` for a subagent started by another subagent (S4 requires it
  to equal the lead's `agentId`). Exit codes are never read from text: a command without a
  typed exit code counts as failed. Checks fail closed; a wrong assumption is fixed in a
  reviewed commit and the stored evidence is rescored with X1 at that commit, stated in the
  sign-off.
- The command sandbox confines shell commands (and therefore builds and tests) to the
  workspace, its temp folder and read-only developer tool locations, without outbound
  network. Built-in file edits follow the policy on a best-effort basis; the Copilot process
  itself is not sandboxed. Without the sandbox, generated code can read anything the user
  can, which is why such a campaign never passes the gate.
- The grader container protects the host and blocks the network, but delivered code runs in
  the same process as its test framework and could forge its own results file. The negative
  control, the golden tests on a fresh checkout, the hash checks (S6, S10) and the human's
  review of the delivered files (step 3 above) are the backstop. Each scoring process needs
  nuget.org or the local NuGet HTTP cache to fill its fresh package folder; without either,
  the restore fails and so do the test checks.
- Which files and commands each role used (S15) is checked after the run from the host
  events, not prevented during it: the host allows both task files and both commands to the
  whole session. S15 accepts only the tools each role needs, the brief's commands exactly as
  written and edits the host committed, all inside the agent's own run; it cannot see writes
  made by running code: QA's test run executes the generated code, which could change the
  implementation without a tool event (S5, S6 and S10 still compare the final files).
  `--available-tools` could narrow the session's tool set further, but it applies to every
  agent alike. Disabling built-in subagents relies on CLI 1.0.123-2 names; any other agent
  still fails the topology check.
- Budgets are compared after the run (S13: tokens, tool calls and minutes against the brief,
  AI credits against the campaign cap). During it, the host enforces only the AI-credit cap
  (a soft limit) and the timeout. Tokens are input plus output tokens summed over models,
  including cached input; AI credits are `totalNanoAiu / 1e9`. The token budget of the
  briefs is provisional until the first campaign calibrates it.
