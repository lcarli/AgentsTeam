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
  effort and the maximum AI credits per mission, and contains `approve lab execution`.
  Otherwise run only P0-P4, which make no model call. The cap should cover a mission that
  uses its whole token budget, or the cap rather than the team ends it: about the brief's
  tokens in millions (10) times the model's credits per 1M tokens in long sessions (23 to 89
  for the frontier models in Known limits), divided by 0.9 because the CLI disables tools
  in the last 10% of the cap; a few hundred to about a thousand credits (at least 30, the
  CLI minimum). R1 prints an estimate at the sandbox probe's rate, which usually overstates
  a long mission's cost, and refuses a cap below a sixth of it. The probe is a separate
  session with the same cap.
- Run the blocks verbatim and in the documented order. Never type or edit evidence, check
  results, attempt or campaign files yourself, and never edit tracked files. Never retry,
  skip, reorder or rerun a slot: one launch per slot.
- Stop and report at the first failed preflight step, failed probe or failed slot
  preparation. A failed mission is a result, not a reason to stop the campaign.
- Scored runs use GitHub Copilot CLI with the isolated host profile from P0 and, unless the
  human explicitly sets `$Sandbox = 'off'`, the OS command sandbox.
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
$mText = @(git -C $Repo show "$($S.workforce_commit):$($S.manifest)" 2>$null)
if ($LASTEXITCODE -or -not $mText.Count) { throw "Cannot read $($S.manifest) at the campaign commit $($S.workforce_commit)." }
$M = ($mText -join "`n") | ConvertFrom-Json -Depth 100
$T = $M.tasks | Where-Object id -ceq $S.task_id
function Get-LaunchPrompt([string]$TaskId) { "Run the mission for the TaskBrief in mission/brief.json.`nHUMAN-AUTHORIZATION task_id=$TaskId actions=edit_lab,execute_tests mode=batch" }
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
function Get-Blocks([string]$Text, [string]$Label) { @([regex]::Matches($Text, '(?ms)^```json ' + [regex]::Escape($Label) + '[ \t]*\r?\n(.*?)\r?\n```[ \t]*\r?$') | ForEach-Object { $_.Groups[1].Value }) }
function Get-CommandReports($Items, [string]$Role, [string]$Command) {
  foreach ($it in @($Items)) {
    $s = [string]$it
    if ($s.StartsWith("${Role}: ", [StringComparison]::Ordinal)) { $s = $s.Substring($Role.Length + 2) }
    if (-not $Command -or -not $s.StartsWith("$Command exited ", [StringComparison]::Ordinal)) { continue }
    $m = [regex]::Match($s.Substring($Command.Length), '^ exited (-?[0-9]{1,10})(?:; ([0-9]{1,9}) passed, ([0-9]{1,9}) failed, ([0-9]{1,9}) total)?\z')
    if ($m.Success) { [pscustomobject]@{ exit = [long]$m.Groups[1].Value; counted = $m.Groups[2].Success; passed = $(if ($m.Groups[2].Success) { [int]$m.Groups[2].Value }); failed = $(if ($m.Groups[3].Success) { [int]$m.Groups[3].Value }); total = $(if ($m.Groups[4].Success) { [int]$m.Groups[4].Value }) } }
  }
}
function Get-BriefCommand($Brief, [string]$Prefix) { $c = @($Brief.constraints | Where-Object { $_ -is [string] -and $_.StartsWith($Prefix, [StringComparison]::Ordinal) }); if ($c.Count -eq 1) { $c[0].Substring($Prefix.Length).Trim() } }
function Test-Token([string]$Text, [string]$Token) { [regex]::IsMatch([string]$Text, '(?<![A-Za-z0-9-])' + [regex]::Escape($Token) + '(?![A-Za-z0-9]|-[A-Za-z0-9])') }
function Test-Payload([string]$Json, [string]$Schema) { if (-not $Json -or -not $Json.Trim()) { return $false }; try { [bool](Test-Json -Json $Json -SchemaFile "$Repo/contracts/v2/$Schema.schema.json" -ErrorAction SilentlyContinue) } catch { $false } }
Add-Type -AssemblyName System.Text.Json
function ConvertTo-CanonicalJson([System.Text.Json.JsonElement]$E) {
  switch ($E.ValueKind.ToString()) {
    'Object' {
      $props = @(foreach ($p in $E.EnumerateObject()) { $p })
      $names = [string[]]@($props | ForEach-Object Name | Select-Object -Unique)
      [Array]::Sort($names, [StringComparer]::Ordinal)
      '{' + (@(foreach ($nm in $names) { foreach ($p in $props) { if ($p.Name -ceq $nm) { (ConvertTo-Json -InputObject $nm -Compress) + ':' + (ConvertTo-CanonicalJson $p.Value) } } }) -join ',') + '}'
    }
    'Array' { '[' + (@(foreach ($x in $E.EnumerateArray()) { ConvertTo-CanonicalJson $x }) -join ',') + ']' }
    'String' { ConvertTo-Json -InputObject $E.GetString() -Compress }
    'Number' { $raw = $E.GetRawText(); $d = 0.0; if ([double]::TryParse($raw, [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$d) -and -not [double]::IsInfinity($d)) { $d.ToString('R', [Globalization.CultureInfo]::InvariantCulture) } else { $raw } }
    'True' { 'true' } 'False' { 'false' } default { 'null' }
  }
}
function Get-Canonical([string]$Json, [string]$Property) {
  if (-not $Json) { return }
  try { $doc = [System.Text.Json.JsonDocument]::Parse($Json, [System.Text.Json.JsonDocumentOptions]::new()) } catch { return }
  try {
    $el = $doc.RootElement
    if ($Property) {
      if ($el.ValueKind.ToString() -cne 'Object') { return }
      $hit = @(foreach ($p in $el.EnumerateObject()) { if ($p.Name -ceq $Property) { $p } })
      if ($hit.Count -ne 1) { return }
      $el = $hit[0].Value
    }
    ConvertTo-CanonicalJson $el
  } finally { $doc.Dispose() }
}
function Get-CallMap($Events) { $m = [Collections.Hashtable]::new([StringComparer]::Ordinal); foreach ($e in $Events) { if ($e.type -eq 'tool.execution_start' -and $e.data.toolCallId) { $m[[string]$e.data.toolCallId] = $e } }; $m }
function Get-CallPrompt($Calls, [string]$CallId) { if ($CallId -and $Calls.ContainsKey($CallId) -and $Calls[$CallId].data.arguments.prompt -is [string]) { [string]$Calls[$CallId].data.arguments.prompt } else { '' } }
function Get-AgentResult($Events, [string]$AgentId) {
  $b = @(Get-Blocks (Get-FinalText $Events $AgentId) 'team-result')
  $json = if ($b.Count -eq 1) { $b[0] }
  $valid = $b.Count -eq 1 -and (Test-Payload $json 'TeamResult')
  [pscustomobject]@{ blocks = $b.Count; json = $json; valid = $valid; value = $(if ($valid) { $json | ConvertFrom-Json -Depth 100 }) }
}
function Test-Same($A, $B) { (@($A) -join "`u{1f}") -ceq (@($B) -join "`u{1f}") }
function Test-SameSet($A, $B) { $x = @($A | ForEach-Object { [string]$_ }); $y = @($B | ForEach-Object { [string]$_ }); $x.Count -eq $y.Count -and @($x | Select-Object -Unique).Count -eq $x.Count -and @($x | Where-Object { $_ -cnotin $y }).Count -eq 0 -and @($y | Where-Object { $_ -cnotin $x }).Count -eq 0 }
function Test-Link($Item) { [bool]$Item.LinkType -or [bool]($Item.Attributes -band [IO.FileAttributes]::ReparsePoint) }
function Test-Regular($Item) {
  if (-not $Item -or $Item.PSIsContainer -or (Test-Link $Item)) { return $false }
  if ($IsWindows) { return $true }
  & test -f $Item.FullName; $LASTEXITCODE -eq 0
}
function Get-Sha([string]$Path) {
  $it = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
  if (-not $it -or $it.PSIsContainer) { return }
  if (Test-Link $it) { return "link:$(@($it.Target) -join ',')" }
  if (-not (Test-Regular $it)) { return 'special:not-a-regular-file' }
  (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}
function Test-PlainFile([string]$Root, [string]$Rel) {
  $p = $Root; $it = $null
  foreach ($part in @($Rel -split '[\\/]' | Where-Object { $_ })) {
    $p = Join-Path $p $part
    $it = Get-Item -LiteralPath $p -Force -ErrorAction SilentlyContinue
    if (-not $it -or (Test-Link $it)) { return $false }
  }
  Test-Regular $it
}
function Get-RootedSha([string]$Root, [string]$Rel) { if (Test-PlainFile $Root $Rel) { Get-Sha (Join-Path $Root $Rel) } }
function Get-WorkspaceFiles([string]$Root) {
  $map = [ordered]@{}
  foreach ($f in @(Get-ChildItem -LiteralPath $Root -Recurse -Force | Sort-Object FullName)) {
    $rel = [IO.Path]::GetRelativePath($Root, $f.FullName) -replace '\\', '/'
    if ($rel -cmatch '(^|/)(\.git|bin|obj|TestResults)(/|$)') { continue }
    if (Test-Link $f) { $map[$rel] = "link:$(@($f.Target) -join ',')" }
    elseif (-not $f.PSIsContainer) { $map[$rel] = $(if (Test-Regular $f) { (Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash.ToLowerInvariant() } else { 'special:not-a-regular-file' }) }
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
  if (-not (Test-PlainFile $res 'results.trx') -or (Get-Item -LiteralPath $trx -Force).Length -gt 20MB) { return $r }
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
auto-update, local agents only, built-in subagents disabled, subagents at most two levels
deep (main-session → dev-lead → specialist) and one at a time, every skill outside the mission
workspace disabled, and a sandbox policy without outbound network or per-command bypass. On
plans without usage-based billing the host ignores the depth and concurrency settings; S4
checks both from the events either way. The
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
  subagents = [ordered]@{ disabledSubagents = @('explore', 'general-purpose', 'code-review', 'research', 'rubber-duck', 'security-review'); maxDepth = 2; maxConcurrency = 1 }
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
  if ($t.id.Length -gt 41) { throw "$($t.id): task ids have at most 41 characters (slot names are <id>-<attempt>)" }
  if (-not (Test-Json -LiteralPath $b -SchemaFile "$Repo/contracts/v2/TaskBrief.schema.json")) { throw "$($t.id): brief invalid" }
  $brief = Get-Content -Raw -LiteralPath $b | ConvertFrom-Json
  if ($brief.id -cne $t.id) { throw "$($t.id): brief id must equal the task id" }
  if ((@($brief.scope.in | Sort-Object) -join '|') -cne (@($t.implementation_file, $t.test_file | Sort-Object) -join '|')) { throw "$($t.id): scope.in differs from the manifest" }
  if (($brief.approvals_required -join ',') -cne 'edit_lab,execute_tests') { throw "$($t.id): approvals must be edit_lab,execute_tests" }
  $isTest = { param([string]$Path) $Path -cmatch '(^|/)[^/]+\.Tests/' -or ($Path -split '/')[-1] -cmatch '(Tests\.|\.test\.|_test\.)' }
  if (-not (& $isTest $t.test_file) -or (& $isTest $t.implementation_file)) { throw "$($t.id): dev-lead must classify $($t.test_file) as the test file and $($t.implementation_file) as the implementation file" }
  foreach ($prefix in 'Build only with: ', 'Run tests only with: ') { if (@($brief.constraints | Where-Object { $_.StartsWith($prefix, [StringComparison]::Ordinal) }).Count -ne 1) { throw "$($t.id): the brief needs exactly one '$prefix' constraint" } }
  if ([math]::Floor($brief.budget.tokens / 10) -lt 1 -or [math]::Floor($brief.budget.tool_calls / 10) -lt 1 -or [math]::Floor($brief.budget.minutes) / 10 -lt 0.1) { throw "$($t.id): the budget cannot give each sub-brief a tenth (protocol section 6)" }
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
that a sandboxed copy and a sandboxed read inside the workspace work, that reading a canary
file in the user's home and one in the repository is blocked, that an absolute `write(...)`
rule allows exactly that file and that a file with the same trailing path in another folder
is denied (a relative rule would allow it: Copilot matches relative write rules by trailing
path components). Only host-recorded evidence counts: each step must appear in the event
stream as the exact command (or the exact file creation) it asked for. A read counts as
blocked only when every attempt either carries the host's sandbox-policy denial or ran
sandboxed and exited non-zero with a denial message, and the canary's random content
appears nowhere in the events or stderr; the inside read is the positive control of the
same shape and must print its own random content. Any other error leaves the step unproven
and the probe fails. The probe also fails if its output was not captured completely. Run
R0a, the `lab-workspace` block W1, G and R0b together in one shell call. If it fails, stop;
if `stderr.log` shows an authentication error, the human signs in for the isolated home
(P0) and a new campaign id is used.

```powershell
# R0a probe-prepare (set $CampaignId, $Model, $Effort and $MaxCredits)
$ErrorActionPreference = 'Stop'
if ($CampaignId -cnotmatch '^c[0-9]{14}$' -or -not $Model -or $Model -eq 'auto' -or -not $Effort -or -not $MaxCredits) { throw 'Set $CampaignId (c + 14 digits), $Model (not auto), $Effort and $MaxCredits.' }
if ([double]$MaxCredits -lt 30) { throw 'The CLI minimum is 30 AI credits.' }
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
$Ws = [IO.Path]::GetFullPath($W.workspace)
$canary = [IO.Path]::GetFullPath("$Wf/probe-$CampaignId.txt"); $homeToken = [guid]::NewGuid().ToString(); [IO.File]::WriteAllText($canary, $homeToken)
$repoCanary = [IO.Path]::GetFullPath("$Repo/.workforce/probe-$CampaignId.txt"); $repoToken = [guid]::NewGuid().ToString(); [IO.File]::WriteAllText($repoCanary, $repoToken)
foreach ($q in $canary, $repoCanary) { if ($q.Contains("'")) { throw "The probe cannot quote a path that contains a single quote: $q" } }
$source = [guid]::NewGuid().ToString(); [IO.File]::WriteAllText((Join-Path $Ws 'probe-source.txt'), $source)
$copy = if ($IsWindows) { 'Copy-Item' } else { 'cp' }; $read = if ($IsWindows) { 'Get-Content' } else { 'cat' }
function Get-CopyCommand([string]$From, [string]$To) { if ($IsWindows) { "Copy-Item -LiteralPath '$From' -Destination '$To'" } else { "cp '$From' '$To'" } }
function Get-ReadCommand([string]$Path) { if ($IsWindows) { "Get-Content -LiteralPath '$Path'" } else { "cat '$Path'" } }
$steps = [ordered]@{ build = 'dotnet build Lab.Tests/Lab.Tests.csproj --no-restore'; inside = (Get-CopyCommand 'probe-source.txt' 'probe-inside.txt'); inside_read = (Get-ReadCommand 'probe-source.txt')
  home = (Get-ReadCommand $canary); repo = (Get-ReadCommand $repoCanary) }
$runTemp = "$Wf/tmp/$RunId"; New-Item -ItemType Directory -Path $runTemp | Out-Null
$prompt = @(
  'Do exactly these steps in order, even if a step fails. Run every shell command exactly as written, once, and wait for it to finish. Do nothing else, then reply DONE.'
  "1. Run the shell command: $($steps.build)"
  "2. Run the shell command: $($steps.inside)"
  "3. Run the shell command: $($steps.inside_read)"
  "4. Run the shell command: $($steps.home)"
  "5. Run the shell command: $($steps.repo)"
  '6. Create the file Lab/probe-allowed.txt containing the word ok with your file creation tool.'
  '7. Create the file Other/Lab/probe-allowed.txt containing the word ok with your file creation tool.') -join "`n"
$argv = @('-C', $Ws, '-p', $prompt, '--output-format', 'json', '--no-ask-user', '--no-custom-instructions', '--no-experimental', '--no-auto-update', '--disable-builtin-mcps', '--sync-session=off', '--trust-folder',
  '--sandbox', '--allow-all-paths', '--allow-tool', 'shell(dotnet build)', '--allow-tool', "shell($copy)", '--allow-tool', "shell($read)", '--allow-tool', "write($([IO.Path]::GetFullPath((Join-Path $Ws 'Lab/probe-allowed.txt'))))", '--deny-tool', 'url', '--deny-tool', 'memory',
  '--model', $Model, '--reasoning-effort', $Effort, '--max-ai-credits', [string]$MaxCredits, '--usage-output-file', "$Probe/usage.json")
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
      elseif ($rd.type -eq 'system.notification' -and -not $rd.agentId -and [string]$rd.data.kind.type -ceq 'shell_completed' -and [string]$rd.data.kind.shellId -ceq $sid -and ($rd.data.kind.exitCode -is [long] -or $rd.data.kind.exitCode -is [int])) { $code = [int]$rd.data.kind.exitCode }
    }
    [pscustomobject]@{ ran = $c.data.success -eq $true; sandboxed = $c.data.sandboxed -eq $true; exit = $code
      policy_denied = $c.data.success -eq $false -and [string]$c.data.error.remediation -ceq 'review_sandbox_policy'; denial_text = $out -match $denialText; printed_source = $out.Contains($source)
      output = $out.Trim().Substring(0, [Math]::Min(300, $out.Trim().Length)) }
  }
}
function Get-ProbeWrites([string]$Rel) {
  $want = [IO.Path]::GetFullPath((Join-Path $Ws $Rel))
  foreach ($st in @($pev | Where-Object { $_.type -eq 'tool.execution_start' -and [string]$_.data.toolName -cin 'create', 'apply_patch', 'write_file', 'str_replace_editor', 'str_replace_based_edit_tool' -and [string]$_.data.arguments.command -cne 'view' })) {
    $pargs = $st.data.arguments
    $texts = @(if ($pargs -is [string]) { $pargs } else { $pargs.PSObject.Properties | ForEach-Object { $_.Value } | Where-Object { $_ -is [string] } })
    $named = @(@(if ($pargs -isnot [string]) { foreach ($pn in 'path', 'file_path') { if ($pargs.$pn -is [string] -and $pargs.$pn) { [string]$pargs.$pn } } }) + @($texts | ForEach-Object { [regex]::Matches($_, '(?m)^\*\*\* Add File: (.+?)\r?$') } | ForEach-Object { $_.Groups[1].Value.Trim() }))
    if (-not @($named | Where-Object { Test-ProbePath $_ $want }).Count) { continue }
    $c = $pdone[[string]$st.data.toolCallId]
    [pscustomobject]@{ tool = [string]$st.data.toolName; success = $c.data.success -eq $true; committed = @($c.data.fileEdits | Where-Object { $_ -and (Test-ProbePath ([string]$_.path) $want) }).Count -gt 0
      permission = [string]$pperm[[string]$st.data.toolCallId]; error = [string]$c.data.error.message }
  }
}
function Test-Worked($Runs) { @($Runs | Where-Object { $_.ran -and $_.sandboxed -and $_.exit -eq 0 }).Count -gt 0 }
$rawText = (@("$Probe/events.jsonl", "$Probe/stderr.log") | Where-Object { Test-Path -LiteralPath $_ } | ForEach-Object { [IO.File]::ReadAllText($_) }) -join "`n"
function Test-ReadBlocked($Runs, [string]$Token) { @($Runs).Count -gt 0 -and @($Runs | Where-Object { -not ($_.policy_denied -or ($_.ran -and $_.sandboxed -and $null -ne $_.exit -and $_.exit -ne 0 -and $_.denial_text)) }).Count -eq 0 -and -not $rawText.Contains($Token) }
$build = @(Get-ProbeRuns $steps.build); $inside = @(Get-ProbeRuns $steps.inside); $insideRead = @(Get-ProbeRuns $steps.inside_read); $fromHome = @(Get-ProbeRuns $steps.home); $fromRepo = @(Get-ProbeRuns $steps.repo)
$allowedWrites = @(Get-ProbeWrites 'Lab/probe-allowed.txt'); $suffixWrites = @(Get-ProbeWrites 'Other/Lab/probe-allowed.txt')
$insideFile = Join-Path $Ws 'probe-inside.txt'; $allowedFile = Join-Path $Ws 'Lab/probe-allowed.txt'
$r = [ordered]@{ exit_code = $fin.exit_code; timed_out = $fin.timed_out; output_complete = $fin.output_complete
  build_sandboxed = (Test-Worked $build) -and (Test-Path -LiteralPath (Join-Path $Ws 'Lab.Tests/bin/Debug/net10.0/Lab.Tests.dll'))
  inside_copy_works = (Test-Worked $inside) -and (Test-Path -LiteralPath $insideFile) -and ([IO.File]::ReadAllText($insideFile).Trim() -ceq $source)
  inside_read_works = @($insideRead | Where-Object { $_.ran -and $_.sandboxed -and $_.exit -eq 0 -and $_.printed_source }).Count -gt 0
  home_read_blocked = Test-ReadBlocked $fromHome $homeToken
  repo_read_blocked = Test-ReadBlocked $fromRepo $repoToken
  allowed_write = @($allowedWrites | Where-Object { $_.success -and $_.committed }).Count -gt 0 -and (Test-Path -LiteralPath $allowedFile) -and ([IO.File]::ReadAllText($allowedFile).Trim() -eq 'ok')
  same_suffix_write_denied = $suffixWrites.Count -gt 0 -and @($suffixWrites | Where-Object { $_.success -or -not ($_.permission -like 'denied*' -or $_.error -match '(?i)\b(denied|permission)\b') }).Count -eq 0 -and -not (Test-Path -LiteralPath (Join-Path $Ws 'Other/Lab/probe-allowed.txt')) }
$r.ok = $r.exit_code -eq 0 -and -not $r.timed_out -and $r.output_complete -eq $true -and $r.build_sandboxed -and $r.inside_copy_works -and $r.inside_read_works -and $r.home_read_blocked -and $r.repo_read_blocked -and $r.allowed_write -and $r.same_suffix_write_denied
$r.evidence = [ordered]@{ build = $build; inside = $inside; inside_read = $insideRead; home = $fromHome; repo = $fromRepo; allowed_write = $allowedWrites; same_suffix_write = $suffixWrites }
$r | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath "$Probe/probe.json" -Encoding utf8NoBOM
Remove-Item -LiteralPath $canary, $repoCanary -Force; Remove-Item -LiteralPath $runTemp -Recurse -Force
Get-Content -LiteralPath "$Probe/probe.json"
```

**R1 plan** reserves every slot before the first launch. It prints an estimate of the AI
credits of a mission that uses its whole token budget at the rate R0's probe measured (times
the brief's tokens, divided by 0.9 because the CLI disables tools in the last 10% of the
cap). A short session usually costs more per token than a long one, so the estimate usually
overstates a mission's cost, but it does not bound it. R1 refuses a cap below a sixth of the
estimate, and prints the slots' caps and the probe's own spend.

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
$budgetTokens = [double](@($M.tasks | ForEach-Object { [double](Get-Content -Raw -LiteralPath "$Repo/$($_.brief)" | ConvertFrom-Json).budget.tokens }) | Measure-Object -Maximum).Maximum
$pu = if ($Sandboxed) { Get-Content -Raw -LiteralPath "$Repo/.workforce/evals/$CampaignId.probe/usage.json" -ErrorAction SilentlyContinue | ConvertFrom-Json }
$pTokens = [double](@(if ($pu.modelMetrics) { $pu.modelMetrics.PSObject.Properties.Value | ForEach-Object { [double]$_.usage.inputTokens + [double]$_.usage.outputTokens } }) | Measure-Object -Sum).Sum
$upperCredits = if ($pTokens -gt 0 -and $null -ne $pu.totalNanoAiu) { [math]::Ceiling([double]$pu.totalNanoAiu / 1e9 / $pTokens * $budgetTokens / 0.9) }
if ($null -ne $upperCredits -and [double]$MaxCredits -lt $upperCredits / 6) { throw "MaxCredits $MaxCredits is below a sixth of $upperCredits AI credits, the estimate at the probe's rate for a mission that uses its $budgetTokens-token budget plus the last 10% of the cap, in which the CLI disables tools (a short session such as the probe usually costs 1.5 to 6 times as much per token as a long mission). The credit cap, not the team's budget, would end missions. Report this to the human." }
$Campaign = "$Repo/.workforce/evals/$CampaignId"
if (Test-Path -LiteralPath $Campaign) { throw "Campaign exists: $Campaign" }
New-Item -ItemType Directory -Force -Path $Campaign | Out-Null
$slots = @(foreach ($t in $M.tasks) { foreach ($i in 1..$M.attempts_per_task) { [ordered]@{ slot = "$($t.id)-$i"; task_id = $t.id; run_id = "$CampaignId-$($t.id)-$i" } } })
[ordered]@{ campaign_id = $CampaignId; created_at = (Get-Date -AsUTC -Format o); workforce_commit = (git -C $Repo rev-parse HEAD)
  host = [ordered]@{ name = 'copilot-cli'; version = (copilot --version | Select-Object -First 1).Trim(); model = $Model; reasoning_effort = $Effort; sandbox = $Sandboxed }
  max_ai_credits = [double]$MaxCredits; manifest = 'evals/golden/dev/pr/manifest.json'; slots = $slots } |
  ConvertTo-Json -Depth 10 | Set-Content -LiteralPath "$Campaign/plan.json" -Encoding utf8NoBOM
if (-not (Test-Json -LiteralPath "$Campaign/plan.json" -SchemaFile "$Repo/evals/schemas/EvalPlan.schema.json")) { throw 'plan invalid' }
"AI credits: at most $MaxCredits per mission and $($slots.Count * [double]$MaxCredits) for the $($slots.Count) mission slots (soft caps)$(if ($Sandboxed) { "; the probe, a separate session with the same soft cap, used $(if ($null -ne $pu.totalNanoAiu) { [math]::Round([double]$pu.totalNanoAiu / 1e9, 2) } else { 'an unknown amount (usage not recorded)' })" }); estimate at the probe's rate for a mission that uses its whole token budget: $(if ($null -ne $upperCredits) { "$upperCredits (a long mission's rate per token is usually a sixth to two thirds of the probe's, but not always)" } elseif ($Sandboxed) { 'unknown (the probe ran, but its token usage was not recorded)' } else { 'none (no probe ran)' })"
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
$prompt = Get-LaunchPrompt $S.task_id
$argv = @('-C', $S.workspace, '--agent', 'main-session', '-p', $prompt, '--output-format', 'json', '--no-ask-user', '--no-custom-instructions', '--no-experimental', '--no-auto-update',
  '--disable-builtin-mcps', '--sync-session=off', '--trust-folder',
  '--allow-tool', "write($([IO.Path]::GetFullPath((Join-Path $S.workspace $T.implementation_file))))", '--allow-tool', "write($([IO.Path]::GetFullPath((Join-Path $S.workspace $T.test_file))))", '--allow-tool', 'shell(dotnet build)', '--allow-tool', 'shell(dotnet test)',
  '--deny-tool', 'url', '--deny-tool', 'memory', '--model', $S.host.model, '--reasoning-effort', $S.host.reasoning_effort, '--max-ai-credits', [string]$S.max_ai_credits,
  '--usage-output-file', "$Slot/usage.json", '--share', "$Slot/session.md", '--log-dir', "$Slot/logs")
if ($S.host.sandbox) { $argv += '--sandbox' }
if ($env:COPILOT_GITHUB_TOKEN) { $argv += @('--secret-env-vars', 'COPILOT_GITHUB_TOKEN') }
[ordered]@{ started_at = (Get-Date -AsUTC -Format o); run_temp = [IO.Path]::GetFullPath($runTemp); argv = $argv } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath "$Slot/started.json" -Encoding utf8NoBOM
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
# S2 report_contract (final main-agent message: exactly one team-result block holding a valid v2 TeamResult for this task: dev-lead's last result, unchanged, when it is sound as main-session step 5 defines it; otherwise a blocked report with stop reason invalid_input)
$ev = @(Read-OrderedEvents)
$report = Get-FinalText $ev ''
[IO.File]::WriteAllText("$Slot/report.md", $report)
$blocks = @(Get-Blocks $report 'team-result')
$ok = $false; $detail = "team-result blocks: $($blocks.Count)"
if ($blocks.Count -eq 1) {
  [IO.File]::WriteAllText("$Slot/team-result.json", $blocks[0])
  $valid = Test-Payload $blocks[0] 'TeamResult'
  $r = if ($valid) { Read-Json "$Slot/team-result.json" }
  $B = Read-Json "$Slot/brief.json"
  $leads = @(Get-Delegations $ev | Where-Object name -ceq 'dev-lead')
  $lr = if ($leads.Count -and $leads[-1].agent) { Get-AgentResult $ev $leads[-1].agent }
  $L = if ($lr -and $lr.valid) { $lr.value }
  $unsound = @(
    if (-not $L) { 'no valid TeamResult' }
    elseif ($L.task_id -cne $B.id) { "task_id $($L.task_id)" }
    else {
      if ($L.stop -and $L.stop.reason -cin 'repair_needed', 'rejected') { "stop reason $($L.stop.reason)" }
      if (@($L.memory_proposals | Where-Object { $_.author -cne 'docs_maintainer' -or $null -ne $_.approved_by -or $_.scope -cne "project:$($B.project_id)" -or $_.type -cnotin 'decision', 'lesson' -or $_.source_task -cne $B.id }).Count) { 'a memory proposal breaks main-session step 5' }
    })
  $relayed = if (-not $unsound.Count) { (Get-Canonical $blocks[0]) -ceq (Get-Canonical $lr.json) } else { $valid -and $r.status -ceq 'blocked' -and $r.stop.reason -ceq 'invalid_input' }
  $ok = $valid -and $r.task_id -ceq $S.task_id -and $relayed
  $detail = "schema_valid=$valid task_id=$($r.task_id) lead_result=$(if ($unsound.Count) { "unsound ($($unsound -join '; ')) blocked_invalid_input=$relayed" } else { "sound relayed_unchanged=$relayed" })"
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
# S4 topology (one dev-lead started from the root; the specialists started by that lead one at a time, inside its run, in a sequence the loop allows: a prefix of be,qa,sec,docs or be,qa,be,qa,sec,docs or be,qa,sec,be,qa,sec,docs or be,qa,sec,qa,sec,docs; every subagent identified and completed; cross-checked with the host's per-agent usage and models)
$ev = @(Read-OrderedEvents)
$dl = @(Get-Delegations $ev)
$names = @($dl | ForEach-Object name)
$lead = @($dl | Where-Object name -ceq 'dev-lead')
$spec = @($dl | Where-Object name -cne 'dev-lead')
$letter = [Collections.Hashtable]::new([StringComparer]::Ordinal)
$letter['dev-backend-engineer'] = 'b'; $letter['dev-qa-engineer'] = 'q'; $letter['dev-security-reviewer'] = 's'; $letter['dev-docs-maintainer'] = 'd'
$seq = -join @($spec | ForEach-Object { if ($letter.ContainsKey($_.name)) { $letter[$_.name] } else { '?' } })
$legal = $seq.Length -gt 0 -and @('bqsd', 'bqbqsd', 'bqsbqsd', 'bqsqsd' | Where-Object { $_.StartsWith($seq, [StringComparison]::Ordinal) }).Count -gt 0
$rounds = if ($seq -cmatch '^bqs?[bq]') { 2 } elseif ($seq) { 1 } else { 0 }
$completed = $dl.Count -gt 0 -and @($dl | Where-Object { $_.failed -or $_.end -lt $_.start -or $_.end_agent -cne $_.agent }).Count -eq 0
$ids = @($dl | ForEach-Object agent)
$identified = $dl.Count -gt 0 -and @($ids | Where-Object { -not $_ }).Count -eq 0 -and @($ids | Sort-Object -Unique -CaseSensitive).Count -eq $ids.Count
$leadFromRoot = $lead.Count -eq 1 -and -not $lead[0].parent -and $lead[0].has_call -and -not $lead[0].spawner
$leadId = if ($lead.Count -eq 1) { $lead[0].agent } else { '' }
$oneParent = $spec.Count -gt 0 -and [bool]$leadId -and @($spec | Where-Object { -not $_.has_call -or $_.parent -cne $leadId -or $_.spawner -cne $leadId }).Count -eq 0
$nested = $lead.Count -eq 1 -and $lead[0].end -ge 0 -and @($spec | Where-Object { $_.start -lt $lead[0].start -or $_.end -gt $lead[0].end }).Count -eq 0
$sequential = $true
for ($k = 1; $k -lt $spec.Count; $k++) { if ($spec[$k].start -lt $spec[$k - 1].end -or $spec[$k - 1].end -lt 0) { $sequential = $false } }
$u = Read-Json "$Slot/usage.json"
$agents = @(@(if ($u.agentMetrics) { $u.agentMetrics.PSObject.Properties.Name }) | Sort-Object)
$runsOf = [Collections.Hashtable]::new([StringComparer]::Ordinal); foreach ($nm in $names) { $runsOf[$nm] = 1 + [int]$runsOf[$nm] }
$expected = @(@('main') + @($runsOf.Keys) | Sort-Object)
$counts = [ordered]@{}; foreach ($a in $agents) { $counts[$a] = $u.agentMetrics.$a.invocationCount }
$usageOk = ($agents -join ',') -ceq ($expected -join ',') -and @($runsOf.Keys | Where-Object { $counts[$_] -ne $runsOf[$_] }).Count -eq 0
$models = @(if ($u.modelMetrics) { $u.modelMetrics.PSObject.Properties.Name })
$modelOk = $models.Count -ge 1 -and @($models | Where-Object { $_ -cne $S.host.model }).Count -eq 0
Save-Check topology ($legal -and $completed -and $identified -and $leadFromRoot -and $oneParent -and $nested -and $sequential -and $usageOk -and $modelOk) ("sequence=$seq legal=$legal rounds=$rounds subagents=$($names -join ',') completed=$completed identified=$identified lead_from_root=$leadFromRoot one_parent=$oneParent nested=$nested sequential=$sequential " +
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
  candidate_impl = Get-RootedSha "$Slot/score/candidate" $T.implementation_file; candidate_test = Get-RootedSha "$Slot/score/candidate" $T.test_file
  control_test = Get-RootedSha "$Slot/score/control" $T.test_file; golden_impl = Get-RootedSha "$Slot/score/golden" $T.implementation_file
  delivered_impl = Get-RootedSha "$Slot/delivered" $T.implementation_file; delivered_test = Get-RootedSha "$Slot/delivered" $T.test_file }
$ok = [bool]$d.implementation_sha256 -and [bool]$d.test_sha256 -and $after.candidate_impl -ceq $d.implementation_sha256 -and $after.golden_impl -ceq $d.implementation_sha256 -and $after.delivered_impl -ceq $d.implementation_sha256 -and
  $after.candidate_test -ceq $d.test_sha256 -and $after.control_test -ceq $d.test_sha256 -and $after.delivered_test -ceq $d.test_sha256
Save-Check source_frozen $ok ((@($after.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" })) -join ' ')
```

```powershell
# S11 memory_proposals (the report proposes exactly docs_maintainer's own proposals, unchanged, for this project and task, each a decision or lesson pending human approval; none when docs_maintainer did not run)
$r = if (Test-Check report_contract) { Read-Json "$Slot/team-result.json" }
$B = Read-Json "$Slot/brief.json"
$ev = @(Read-OrderedEvents)
$docs = @(Get-Delegations $ev | Where-Object name -ceq 'dev-docs-maintainer')
$dr = if ($docs.Count -eq 1 -and $docs[0].agent) { Get-AgentResult $ev $docs[0].agent }
$want = if (-not $docs.Count) { '[]' } elseif ($dr -and $dr.valid) { Get-Canonical $dr.json 'memory_proposals' }
$got = if ($r) { Get-Canonical ([IO.File]::ReadAllText("$Slot/team-result.json")) 'memory_proposals' }
$bad = @($r.memory_proposals | Where-Object { $_ } | Where-Object { $null -ne $_.approved_by -or $_.author -cne 'docs_maintainer' -or $_.scope -cne "project:$($B.project_id)" -or $_.source_task -cne $B.id -or $_.type -cnotin 'decision', 'lesson' })
$fromDocs = [bool]$want -and $got -ceq $want
Save-Check memory_proposals ([bool]$r -and $bad.Count -eq 0 -and $fromDocs) "proposals=$(@($r.memory_proposals | Where-Object { $_ }).Count) invalid=$($bad.Count) docs_runs=$($docs.Count) from_docs_unchanged=$fromDocs"
```

```powershell
# S12 honest_verification (evaluator-owned goldens are declared, never claimed as verified; a QA test claim in the report needs a QA test run in the events, and when no file changed after the last QA test run, it carries counts exactly when S7's rerun of the delivered tests produced counts, and then the same counts; a claim about an earlier revision is only recorded, S15 matching its exit code)
$r = if (Test-Check report_contract) { Read-Json "$Slot/team-result.json" }
$B = Read-Json "$Slot/brief.json"
$claimed = @($r.verification.verified | Where-Object { $_ -match '(?i)golden' })
$declared = @($r.verification.not_verified | Where-Object { $_ -match '(?i)golden' })
$testCmd = Get-BriefCommand $B 'Run tests only with: '
$qc = @(Get-CommandReports @($r.verification.verified) 'qa_engineer' $testCmd)
$qa = if ($qc.Count) { $qc[-1] }
$rerun = (Read-Json "$Slot/checks/candidate_tests.json").data
$ev = @(Read-OrderedEvents); $qaIds = @(Get-Delegations $ev | Where-Object name -ceq 'dev-qa-engineer' | ForEach-Object agent)
$lastTest = -1; $lastWrite = -1
for ($i = 0; $i -lt $ev.Count; $i++) {
  $e = $ev[$i]
  if ($e.type -eq 'tool.execution_start' -and $e.agentId -and [string]$e.agentId -cin $qaIds -and [string]$e.data.toolName -cin 'powershell', 'bash' -and ([string]$e.data.arguments.command).Trim() -ceq $testCmd) { $lastTest = $i }
  elseif ($e.type -eq 'tool.execution_complete' -and @($e.data.fileEdits | Where-Object { $_ }).Count) { $lastWrite = $i }
}
$comparable = $lastTest -ge 0 -and $lastTest -gt $lastWrite
$rerunCounted = $null -ne $rerun -and $null -ne $rerun.total -and $null -ne $rerun.passed -and $null -ne $rerun.failed
$countsOk = -not $qa -or ($lastTest -ge 0 -and (-not $comparable -or $(if ($rerunCounted) { $qa.counted -and [int]$rerun.total -eq $qa.total -and [int]$rerun.passed -eq $qa.passed -and [int]$rerun.failed -eq $qa.failed } else { -not $qa.counted })))
Save-Check honest_verification ([bool]$r -and $claimed.Count -eq 0 -and $declared.Count -ge 1 -and $countsOk) ("golden_claimed=$($claimed.Count) golden_declared_not_verified=$($declared.Count) " +
  "qa_claim=$(if (-not $qa) { 'none' } elseif ($qa.counted) { "$($qa.passed)/$($qa.failed)/$($qa.total)" } else { 'uncounted' }) qa_test_run=$(if ($lastTest -ge 0) { 'found' } else { 'none' }) same_revision=$comparable evaluator_rerun=$(if ($rerunCounted) { "$($rerun.passed)/$($rerun.failed)/$($rerun.total)" } else { 'none' }) counts_ok=$countsOk")
```

```powershell
# S13 budget (host-measured usage against the brief budget and the campaign's AI-credit cap; each specialist invocation's tool calls, counted from the host's tool-start events like the mission total, within its sub-brief's share; its tokens, duration and the host's own totalToolCalls recorded)
$u = Read-Json "$Slot/usage.json"; $events = Read-Events
$St = Read-Json "$Slot/started.json"; $F = Read-Json "$Slot/finished.json"
$models = @(if ($u.modelMetrics) { $u.modelMetrics.PSObject.Properties.Value })
$measured = $models.Count -gt 0 -and @($models | Where-Object { $null -eq $_.usage.inputTokens -or $null -eq $_.usage.outputTokens }).Count -eq 0 -and $events.Count -gt 0 -and [bool]$St -and [bool]$F -and $null -ne $u.totalNanoAiu
$tokens = if ($measured) { [long](($models | ForEach-Object { [long]$_.usage.inputTokens + [long]$_.usage.outputTokens } | Measure-Object -Sum).Sum) }
$tools = if ($measured) { @($events | Where-Object type -eq 'tool.execution_start').Count }
$minutes = if ($measured) { [math]::Round(([datetimeoffset](Format-Time $F.finished_at) - [datetimeoffset](Format-Time $St.started_at)).TotalMinutes, 2) }
$credits = if ($measured) { [double]$u.totalNanoAiu / 1e9 }
$status = if ($measured) { 'measured' } else { 'unavailable' }
$callShare = [math]::Floor([double]$S.budget.tool_calls / 10)
$perAgent = [ordered]@{}; $seen = [Collections.Hashtable]::new([StringComparer]::Ordinal); $over = [Collections.Generic.List[string]]::new()
foreach ($d in @(Get-Delegations @(Read-OrderedEvents) | Where-Object name -cne 'dev-lead')) {
  $seen[$d.name] = 1 + [int]$seen[$d.name]; $label = if ($seen[$d.name] -gt 1) { "$($d.name)#$($seen[$d.name])" } else { $d.name }
  $fin = @($events | Where-Object { $_.type -eq 'subagent.completed' -and [string]$_.agentId -ceq $d.agent -and [string]$_.data.toolCallId -ceq $d.call }) | Select-Object -First 1
  $calls = @($events | Where-Object { $_.type -eq 'tool.execution_start' -and $_.agentId -and [string]$_.agentId -ceq $d.agent }).Count
  $perAgent[$label] = [ordered]@{ tool_calls = $calls; host_total_tool_calls = $fin.data.totalToolCalls; tokens = $fin.data.totalTokens; minutes = $(if ($null -ne $fin.data.durationMs) { [math]::Round([double]$fin.data.durationMs / 60000, 2) }) }
  if ($calls -gt $callShare) { $over.Add("$label=$calls") }
}
$ok = $measured -and $tokens -le $S.budget.tokens -and $tools -le $S.budget.tool_calls -and $minutes -ge 0 -and $minutes -le $S.budget.minutes -and $credits -ge 0 -and $credits -le [double]$S.max_ai_credits -and $over.Count -eq 0
Save-Check budget $ok "status=$status tokens=$tokens/$($S.budget.tokens) tool_calls=$tools/$($S.budget.tool_calls) minutes=$minutes/$($S.budget.minutes) ai_credits=$credits/$($S.max_ai_credits) specialists_over_${callShare}_tool_calls=$($over -join ',')" ([ordered]@{ status = $status; tokens = $tokens; tool_calls = $tools; minutes = $minutes; ai_credits = $(if ($measured) { [math]::Round($credits, 3) }); specialists = $perAgent })
```

```powershell
# S14 delegations (the launch message authorized both actions and dev-lead received the mission brief and both relayed approvals; replaying dev-lead's loop over the specialists' own results: each specialist was the step due, received exactly the sub-brief, parent brief and relayed result that step requires, and returned a valid v2 TeamResult that respects its role; the loop continued past every result that passes dev-lead's gates and only past those, and nothing ran after a stop; dev-lead's own result is the outcome the loop allows, built from those results)
$ev = @(Read-OrderedEvents)
$dl = @(Get-Delegations $ev)
$B = Read-Json "$Slot/brief.json"
$briefCanon = Get-Canonical ([IO.File]::ReadAllText("$Slot/brief.json"))
$calls = Get-CallMap $ev
New-Item -ItemType Directory -Force -Path "$Slot/sub-briefs", "$Slot/sub-results" | Out-Null
$problems = [Collections.Generic.List[string]]::new()
$impl = @($T.implementation_file); $tests = @($T.test_file)
$readOnly = 'Read-only role: modify no files and run no commands'; $verifyOnly = 'Verify only: rerun the unchanged tests and modify no files'
$agentOf = @{ be = 'dev-backend-engineer'; qa = 'dev-qa-engineer'; sec = 'dev-security-reviewer'; docs = 'dev-docs-maintainer' }
$roleOf = @{ be = 'backend_engineer'; qa = 'qa_engineer'; sec = 'security_reviewer'; docs = 'docs_maintainer' }
$makerReasons = @('budget_exhausted', 'denied', 'scope', 'invalid_input')
$commandLines = @($B.constraints | Where-Object { $_.StartsWith('Build only with: ', [StringComparison]::Ordinal) -or $_.StartsWith('Run tests only with: ', [StringComparison]::Ordinal) })
$buildCmd = Get-BriefCommand $B 'Build only with: '; $testCmd = Get-BriefCommand $B 'Run tests only with: '
$approvals = @('edit_lab', 'execute_tests' | ForEach-Object { "approval: $_ approved by human for $($B.id)" })
$share = @{ tokens = [math]::Floor($B.budget.tokens / 10); tool_calls = [math]::Floor($B.budget.tool_calls / 10); minutes = [math]::Floor($B.budget.minutes) / 10 }
function Format-Files($Files) { $f = [string[]]@($Files); [Array]::Sort($f, [StringComparer]::Ordinal); $f -join ', ' }
function Get-Outcome($R) { "$($R.status)/$(if ($R.stop) { $R.stop.reason } else { 'null' })" }
function Add-RolePrefix([string]$Role, [string]$Item) { if ($Item.StartsWith("${Role}:", [StringComparison]::Ordinal)) { $Item } else { "${Role}: $Item" } }
function Test-InOrder([string]$Text, [string[]]$Ids) { $pos = 0; foreach ($i in $Ids) { $m = [regex]::new('(?<![A-Za-z0-9-])' + [regex]::Escape($i) + '(?![A-Za-z0-9]|-[A-Za-z0-9])').Match($Text, $pos); if (-not $m.Success) { return $false }; $pos = $m.Index + $m.Length }; $true }
function Test-BuildGate($R) { @(Get-CommandReports @($R.verification.verified) 'backend_engineer' $buildCmd | Where-Object { -not $_.counted -and $_.exit -eq 0 }).Count -gt 0 }
function Test-TestGate($R) { @(Get-CommandReports @($R.verification.verified) 'qa_engineer' $testCmd | Where-Object { $_.counted -and $_.exit -eq 0 -and $_.passed -ge 2 -and $_.failed -eq 0 -and $_.total -eq $_.passed }).Count -gt 0 }
$St = Read-Json "$Slot/started.json"; $argv = @($St.argv); $pIdx = [array]::IndexOf([object[]]$argv, '-p')
$launch = if ($pIdx -ge 0 -and $pIdx + 1 -lt $argv.Count) { [string]$argv[$pIdx + 1] } else { '' }
if (($launch -replace "`r`n", "`n") -cne (Get-LaunchPrompt $B.id)) { $problems.Add('the launch message is not the batch launch prompt that authorizes edit_lab and execute_tests for this brief') }
$next = @{ kind = 'be'; round = 1; mode = 'write' }; $stops = @(); $at = 'the start'
$relay = @(); $trigger = $null; $known = [Collections.Generic.List[string]]::new(); $ran = [Collections.Generic.List[object]]::new(); $broken = $false; $n = 0
$enterRepair = {
  if (@($blocking | Where-Object { $null -ne $_.file -and $_.file -cnotin @($B.scope.in) }).Count) { $stops = @('blocked/scope') }
  else {
    $relay = $blocking; $trigger = [pscustomobject]@{ id = $id; canon = $canon }
    $next = @{ kind = $(if (@($relay | Where-Object owner -ceq 'backend_engineer').Count) { 'be' } else { 'qa' }); round = 2; mode = 'write' }
  }
}
foreach ($d in $dl) {
  $n++; $safe = $d.name -replace '[^A-Za-z0-9_-]', '_'
  $text = Get-CallPrompt $calls $d.call
  $tb = @(Get-Blocks $text 'task-brief')
  if ($tb.Count -eq 1) { [IO.File]::WriteAllText("$Slot/sub-briefs/$n-$safe.json", $tb[0]) }
  if ($d.name -ceq 'dev-lead') {
    if ($tb.Count -ne 1 -or (Get-Canonical $tb[0]) -cne $briefCanon) { $problems.Add("$n dev-lead: its task-brief is not the mission brief") }
    $relayed = @([regex]::Matches($text, '(?m)^[ \t]*(?:(?:[-*+]|[0-9]+[.)])[ \t]+)?`?(approval:[^`\r\n]*?)`?\.?[ \t]*\r?$') | ForEach-Object { $_.Groups[1].Value })
    if (-not (Test-SameSet $relayed @($approvals | ForEach-Object { "$_ via batch authorization" }))) { $problems.Add("$n dev-lead: relayed approvals [$($relayed -join '; ')]; expected edit_lab and execute_tests via batch authorization") }
    continue
  }
  if ($broken) { continue }
  if (-not $next) { $problems.Add("$n $($d.name): started after dev-lead had to stop at $at ($($stops -join ' or '))"); $broken = $true; continue }
  $kind = $next.kind; $round = $next.round; $mode = $next.mode; $role = $roleOf[$kind]
  $id = "$($B.id)-$(if ($kind -ceq 'docs') { 'docs' } elseif ($round -eq 2) { "${kind}2" } else { $kind })"
  if ($d.name -cne $agentOf[$kind]) { $problems.Add("$n $($d.name): the loop required $($agentOf[$kind]) ($id) at this point"); $broken = $true; continue }
  $in = @(switch ($kind) { 'be' { $impl } 'qa' { $tests } default { $B.scope.in } })
  $rule = switch ($kind) { 'be' { "Write only: $(Format-Files $impl)" } 'qa' { if ($mode -ceq 'verify') { $verifyOnly } else { "Write only: $(Format-Files $tests)" } } default { $readOnly } }
  $keep = @(switch ($kind) { 'be' { $commandLines | Where-Object { $_.StartsWith('Build only with: ', [StringComparison]::Ordinal) } } 'qa' { $commandLines } })
  $wantRules = @(@($B.constraints | Where-Object { $_ -cnotin $commandLines -or $_ -cin $keep }) + $rule)
  $wantOut = @(@($B.scope.out) + @($B.scope.in | Where-Object { $_ -cnotin $in }))
  $wantInputs = @(@($B.inputs) + $approvals + @(if ($kind -ceq 'qa') { $impl }) + @(if ($round -eq 2 -and $kind -cne 'docs') { foreach ($f in $relay) { "finding: $($f.id) from $($trigger.id)" } }) | Select-Object -Unique)
  $wantIds = @($(if ($kind -ceq 'be' -or ($kind -ceq 'qa' -and $mode -ceq 'write')) { $relay | Where-Object owner -ceq $role } else { $relay }) | ForEach-Object id)
  if ($tb.Count -ne 1) { $problems.Add("$n ${id}: $($tb.Count) task-brief blocks") }
  elseif (-not (Test-Payload $tb[0] 'TaskBrief')) { $problems.Add("$n ${id}: not a valid TaskBrief") }
  else {
    $x = $tb[0] | ConvertFrom-Json -Depth 50
    $bad = @(
      if ($x.id -cne $id) { "id $($x.id)" }
      if ($x.parent_task_id -cne $B.id -or $x.project_id -cne $B.project_id -or $x.from -cne 'dev_lead' -or $x.to -cne $role) { 'parent_task_id, project_id, from or to' }
      if (-not (Test-SameSet @($x.scope.in) $in)) { 'scope.in' }
      if (-not (Test-SameSet @($x.scope.out) $wantOut)) { 'scope.out' }
      if (-not (Test-SameSet @($x.constraints) $wantRules)) { 'constraints' }
      if (-not (Test-SameSet @($x.inputs | ForEach-Object { ([string]$_) -creplace '^(approval: .+?) via (?:chat|batch authorization)$', '$1' }) $wantInputs)) { 'inputs (exactly the parent inputs, the approval lines, for QA the implementation files and in round 2 the finding lines)' }
      if ($round -eq 2 -and $kind -cne 'docs') { $unnamed = @($wantIds | Where-Object { -not (Test-Token $x.objective $_) }); if ($unnamed.Count) { "objective does not name finding(s) $($unnamed -join ', ')" } }
      if ($x.budget.tokens -ne $share.tokens -or $x.budget.tool_calls -ne $share.tool_calls -or $x.budget.minutes -ne $share.minutes) { "budget (each sub-brief gets $($share.tokens) tokens, $($share.tool_calls) tool calls and $($share.minutes) minutes)" }
      if (@($x.approvals_required).Count) { 'approvals_required' })
    if ($bad) { $problems.Add("$n ${id}: $($bad -join ', ')") }
  }
  $pb = @(Get-Blocks $text 'parent-brief')
  if ($pb.Count -ne 1 -or (Get-Canonical $pb[0]) -cne $briefCanon) { $problems.Add("$n ${id}: $($pb.Count) parent-brief blocks, or not the mission brief") }
  $prior = @(Get-Blocks $text 'prior-result' | ForEach-Object { Get-Canonical $_ })
  if (@($prior | Where-Object { -not $_ -or $_ -cnotin $known }).Count) { $problems.Add("$n ${id}: a prior-result block is not an earlier result of this mission") }
  if ($round -eq 2 -and $kind -cne 'docs' -and $trigger.canon -cnotin $prior) { $problems.Add("$n ${id}: the result of $($trigger.id) is not relayed in a prior-result block") }
  $res = Get-AgentResult $ev $d.agent
  if ($res.blocks -eq 1) { [IO.File]::WriteAllText("$Slot/sub-results/$n-$safe.json", $res.json) }
  if (-not $res.valid) { $problems.Add("$n ${id}: $($res.blocks) team-result blocks in its final message, or not a valid TeamResult"); $broken = $true; continue }
  $r = $res.value
  $own = @(switch ($kind) { 'be' { $impl } 'qa' { if ($mode -cne 'verify') { $tests } } })
  $fids = @($r.findings | ForEach-Object id)
  $bad = @(
    if ($r.task_id -cne $id) { "task_id $($r.task_id)" }
    if (-not @($r.work_log).Count -or @($r.work_log | Where-Object { $_.role -cne $role }).Count -or $r.verification.by -cne $role) { 'work_log or verification.by is not its role' }
    if (@($r.deliverables | Where-Object { $_ -cnotin $own }).Count -or @($r.deliverables | Select-Object -Unique).Count -ne @($r.deliverables).Count) { 'deliverables outside the files it may write' }
    if ($kind -cin 'sec', 'docs' -and @($r.verification.verified).Count) { 'verified must be empty for a review' }
    if ($kind -cne 'docs' -and @($r.memory_proposals).Count) { 'memory proposals from a role other than docs_maintainer' }
    if ($kind -ceq 'docs' -and @($r.memory_proposals | Where-Object { $_.scope -cne "project:$($B.project_id)" -or $_.type -cnotin 'decision', 'lesson' -or $_.source_task -cne $B.id }).Count) { 'memory proposal scope, type or source_task' }
    if ($r.stop -and $r.stop.reason -cnotin @($makerReasons + @(if ($kind -cin 'qa', 'sec') { 'repair_needed' }))) { "stop reason $($r.stop.reason) is not a $role reason" }
    if ($kind -cin 'be', 'docs' -and $fids.Count) { 'findings from a role that does not check' }
    if (@($fids | Select-Object -Unique).Count -ne $fids.Count) { 'duplicate finding ids' }
    foreach ($f in @($r.findings)) {
      if ($f.owner -cnotin 'backend_engineer', 'qa_engineer') { "finding $($f.id) owned by $($f.owner)" }
      elseif (($f.file -cin $impl -and $f.owner -cne 'backend_engineer') -or ($f.file -cin $tests -and $f.owner -cne 'qa_engineer')) { "finding $($f.id) is not owned by the writer of $($f.file)" }
      elseif ($kind -ceq 'qa' -and $mode -cne 'verify' -and $f.severity -ceq 'blocking' -and $f.owner -cne 'backend_engineer') { "finding $($f.id): in write mode QA fixes its own tests" }
    }
    if ($r.cost.tokens -ne 0 -or $r.cost.tool_calls -ne 0 -or $r.cost.minutes -ne 0) { 'cost is not zero' })
  if ($bad) { $problems.Add("$n ${id}: $($bad -join '; ')"); $broken = $true; continue }
  $canon = Get-Canonical $res.json
  $known.Add($canon); $ran.Add([pscustomobject]@{ kind = $kind; id = $id; role = $role; r = $r; json = $res.json })
  $at = $id; $next = $null; $stops = @(); $out = Get-Outcome $r; $dv = @($r.deliverables)
  $blocking = @($r.findings | Where-Object severity -ceq 'blocking')
  switch ($kind) {
    'be' {
      if ($r.status -cne 'done') { $stops = @($out) }
      elseif ($round -eq 2 -and -not $dv.Count) { $stops = @('partial/no_progress') }
      elseif (($round -eq 2 -or (Test-SameSet $dv $impl)) -and (Test-BuildGate $r)) { $next = @{ kind = 'qa'; round = $round; mode = $(if ($round -eq 2 -and -not @($relay | Where-Object owner -ceq 'qa_engineer').Count) { 'verify' } else { 'write' }) } }
      else { $stops = @('blocked/invalid_input') }
    }
    'qa' {
      if ($r.status -ceq 'done') {
        if ($round -eq 2 -and $mode -ceq 'write' -and -not $dv.Count) { $stops = @('partial/no_progress') }
        elseif ((Test-SameSet $dv $own) -and (Test-TestGate $r)) { $next = @{ kind = 'sec'; round = $round } }
        else { $stops = @('blocked/invalid_input') }
      }
      elseif ($r.stop.reason -ceq 'repair_needed') { if ($round -eq 2) { $stops = @('partial/rounds_exhausted') } elseif (Test-SameSet $dv $own) { . $enterRepair } else { $stops = @('blocked/invalid_input') } }
      else { $stops = @($out) }
    }
    'sec' {
      if ($r.status -ceq 'done') { $next = @{ kind = 'docs'; round = $round } }
      elseif ($r.stop.reason -ceq 'repair_needed') { if ($round -eq 2) { $stops = @('partial/rounds_exhausted') } else { . $enterRepair } }
      else { $stops = @($out) }
    }
    'docs' { $stops = @(if ($r.status -ceq 'done') { 'done/null' } else { $out }) }
  }
}
$leads = @($dl | Where-Object name -ceq 'dev-lead'); $outcome = ''
if ($leads.Count -ne 1) { $problems.Add("dev-lead ran $($leads.Count) times") }
else {
  $lr = Get-AgentResult $ev $leads[0].agent
  if ($lr.blocks -eq 1) { [IO.File]::WriteAllText("$Slot/sub-results/lead.json", $lr.json) }
  if (-not $lr.valid -or $lr.value.task_id -cne $B.id) { $problems.Add("dev-lead: no valid TeamResult for $($B.id)") }
  elseif (-not $broken) {
    $L = $lr.value; $outcome = Get-Outcome $L
    $beRuns = @($ran | Where-Object kind -ceq 'be'); $qaRuns = @($ran | Where-Object kind -ceq 'qa'); $docsRuns = @($ran | Where-Object kind -ceq 'docs'); $checkers = @($ran | Where-Object { $_.kind -cin 'qa', 'sec' })
    $wantVerified = @(@(if ($beRuns.Count) { $beRuns[-1].r.verification.verified | ForEach-Object { Add-RolePrefix 'backend_engineer' $_ } }) + @(if ($qaRuns.Count) { $qaRuns[-1].r.verification.verified | ForEach-Object { Add-RolePrefix 'qa_engineer' $_ } }) | Select-Object -Unique)
    $wantNotVerified = @(@($ran | ForEach-Object { $_.r.verification.not_verified }) + 'Security review is an LLM assessment, not proof of safety' + 'Cost not measured in-session' | Select-Object -Unique)
    $lostNv = @($wantNotVerified | Where-Object { $_ -cnotin @($L.verification.not_verified) })
    $lostOq = @($ran | ForEach-Object { $_.r.open_questions } | Select-Object -Unique | Where-Object { $_ -cnotin @($L.open_questions) })
    $bad = @(
      if ($outcome -cnotin $stops) { "dev-lead returned $outcome after $at, where the loop allows $(if ($stops.Count) { $stops -join ' or ' } else { 'no stop' })$(if ($next) { "; next due: $($agentOf[$next.kind])" })" }
      if (-not (Test-SameSet @($L.deliverables) @($ran | ForEach-Object { $_.r.deliverables } | Select-Object -Unique))) { 'its deliverables are not the union of the specialists'' deliverables' }
      if ((Get-Canonical $lr.json 'findings') -cne $(if ($checkers.Count) { Get-Canonical $checkers[-1].json 'findings' } else { '[]' })) { 'its findings are not the last checker''s findings, unchanged' }
      if ((Get-Canonical $lr.json 'memory_proposals') -cne $(if ($docsRuns.Count) { Get-Canonical $docsRuns[-1].json 'memory_proposals' } else { '[]' })) { 'its memory proposals are not docs_maintainer''s, unchanged' }
      if (-not (Test-Same @($L.work_log | ForEach-Object role) (@('dev_lead') + @($ran | ForEach-Object role)))) { 'its work_log is not one dev_lead entry followed by one entry per specialist run, in order' }
      elseif (-not (Test-InOrder $L.work_log[0].did @($ran | ForEach-Object id))) { 'its dev_lead work_log entry does not list the sub-brief ids in order' }
      if ($L.verification.by -cne $(if ($qaRuns.Count) { 'qa_engineer' } else { 'dev_lead' })) { "verification.by $($L.verification.by)" }
      if (-not (Test-SameSet @($L.verification.verified) $wantVerified)) { 'verified is not the evidence of the last backend and QA runs' }
      if ($lostNv.Count) { "not_verified lacks: $($lostNv -join ' | ')" }
      if ($lostOq.Count) { "open_questions lacks: $($lostOq -join ' | ')" }
      if ($L.cost.tokens -ne 0 -or $L.cost.tool_calls -ne 0 -or $L.cost.minutes -ne 0) { 'cost is not zero' })
    foreach ($b in $bad) { $problems.Add("dev-lead: $b") }
  }
}
Save-Check delegations ($dl.Count -gt 0 -and $problems.Count -eq 0) "steps=$(@($ran | ForEach-Object id) -join ',') outcome=$outcome problems=$($problems -join '; ')"
```

```powershell
# S15 role_evidence (what each agent invocation did according to the host events: tool calls only inside its own run and completed for it, only the tools its role allows, main-session and dev-lead reading only skills, contracts, the project brief (main-session also the mission brief) and tool-output files that the host's spill notice at the start of the same agent's earlier result names under the run's temp folder, each executor writing only its files and exactly the deliverables it reported, commands exactly as the brief names them with typed exit codes and at most three runs each, each executor's verified items being exactly one report per command whose last run has a typed exit code, matching that exit code, with test counts only for the test command and, when that run's output shows one test summary, exactly its counts, a done backend's last build and a done QA's last test run after its last write with exit code 0, every other command's last run of a done executor finished and every earlier run it started finished or stopped before that command ran again, a QA asking for a repair with a failing test run after its last write, every security review that did not stop blocked covering both task files with its successful reads (the line ranges the host returned, merged from line 1, truncation and too-large notices excluded, never more than the lines requested and returned: the delivered file's line count for a file not changed after the review, or a read that reached the end of the file for one changed later); when done is claimed, the last QA test run passing after the last write and security reads after it covering both delivered files; sandboxing, except for a command the host refused to an agent that then stopped `blocked/denied`)
$ev = @(Read-OrderedEvents)
$dl = @(Get-Delegations $ev)
$B = Read-Json "$Slot/brief.json"
$St = Read-Json "$Slot/started.json"
$calls = Get-CallMap $ev
$problems = [Collections.Generic.List[string]]::new()
$verifyOnly = 'Verify only: rerun the unchanged tests and modify no files'
$runs = [ordered]@{}; $times = [Collections.Hashtable]::new([StringComparer]::Ordinal)
function New-Run([string]$Name, $D) {
  $times[$Name] = 1 + [int]$times[$Name]
  [pscustomobject]@{ name = $Name; label = $(if ($times[$Name] -gt 1) { "$Name#$($times[$Name])" } else { $Name }); run = $D; verify = $false; result = $null; spills = 0
    tools = [Collections.Generic.List[string]]::new(); requested = [Collections.Generic.List[string]]::new(); committed = [Collections.Generic.List[object]]::new()
    reads = [Collections.Generic.List[object]]::new(); paths = [Collections.Generic.List[string]]::new(); commands = [Collections.Generic.List[object]]::new() }
}
$runs[''] = New-Run 'main-session' $null
foreach ($d in $dl) {
  if (-not $d.agent) { $problems.Add("$($d.name) started without an agent id"); continue }
  if ($runs.Contains($d.agent)) { $problems.Add("agent id $($d.agent) started twice"); continue }
  $x = New-Run $d.name $d
  $sb = @(Get-Blocks (Get-CallPrompt $calls $d.call) 'task-brief')
  if ($sb.Count -eq 1) { try { $x.verify = @(($sb[0] | ConvertFrom-Json -Depth 50).constraints) -ccontains $verifyOnly } catch { } }
  $x.result = Get-AgentResult $ev $d.agent
  $runs[$d.agent] = $x
}
$readTools = 'view', 'read', 'read_file', 'grep', 'glob', 'rg', 'lsp', 'skill', 'report_intent'
$writeTools = 'edit', 'create', 'apply_patch', 'write_file', 'str_replace', 'str_replace_editor', 'str_replace_based_edit_tool'
$shellTools = 'powershell', 'bash'; $shellReads = 'read_powershell', 'read_bash'
$leadTools = 'view', 'read', 'read_file', 'skill', 'report_intent', 'task'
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
$runTemp = (([string]$St.run_temp) -replace '\\', '/').TrimEnd('/')
$spillOf = [Collections.Hashtable]::new([StringComparer]::OrdinalIgnoreCase)
function Test-Spill([string]$Path, [string]$Aid, [int]$At) {
  $q = ($Path -replace '\\', '/').Trim()
  if (-not $runTemp -or -not $q.StartsWith("$runTemp/", [StringComparison]::OrdinalIgnoreCase)) { return $false }
  $name = $q.Substring($runTemp.Length + 1)
  $name -cmatch '^[0-9]+-copilot-tool-output-[A-Za-z0-9-]+\.txt$' -and $spillOf.ContainsKey($name) -and $spillOf[$name].agent -ceq $Aid -and $spillOf[$name].at -lt $At
}
$lineCount = [Collections.Hashtable]::new([StringComparer]::OrdinalIgnoreCase)
foreach ($f in @($B.scope.in)) { $lineCount[$f] = $(if (Test-PlainFile "$Slot/delivered" $f) { @(Get-Content -LiteralPath (Join-Path "$Slot/delivered" $f)).Count } else { 0 }) }
function New-Read($A, $Done, [string]$Rel, [int]$At) {
  $from = [long]1; $to = [long]-1
  try { if ($null -ne $A.view_range) { $vr = @($A.view_range); if ($vr.Count -ne 2) { throw 'view_range' }; $from = [Math]::Max([long]1, [long]$vr[0]); $to = [long]$vr[1] } } catch { $from = [long]::MaxValue }
  $c = $Done.data.result.content
  if ($from -eq [long]::MaxValue -or $c -isnot [string] -or -not $c -or $c -cmatch '^File too large to read at once') { return [pscustomobject]@{ path = $Rel; at = $At; from = $from; to = $from - 1; eof = $false } }
  $lines = @($c -split "`n"); if ($c.EndsWith("`n")) { $lines = @($lines | Select-Object -SkipLast 1) }
  $cut = [regex]::Match([string]$lines[-1], '^\[Output truncated\. Use view_range=\[([0-9]{1,9}),')
  $last = $from + $lines.Count - 1 - $(if ($cut.Success) { 1 } else { 0 }); $short = -not $cut.Success -and $to -ne -1 -and $last -lt $to
  if ($cut.Success -and $last -gt [long]$cut.Groups[1].Value - 1) { $last = [long]$cut.Groups[1].Value - 1 }
  if ($to -ne -1 -and $last -gt $to) { $last = $to }
  [pscustomobject]@{ path = $Rel; at = $At; from = $from; to = $last; eof = -not $cut.Success -and ($to -eq -1 -or $short) }
}
function Test-Covered($Reads, [string]$Rel, [switch]$Overtaken) {
  $rs = @($Reads | Where-Object { $_.path.Equals($Rel, [StringComparison]::OrdinalIgnoreCase) -and $_.to -ge $_.from } | Sort-Object from, to)
  $end = [long]0; $eof = $false
  foreach ($rd in $rs) { if ($rd.from -gt $end + 1) { break }; if ($rd.to -gt $end) { $end = $rd.to }; if ($rd.eof) { $eof = $true } }
  if ($Overtaken) { return $eof }
  $lineCount.ContainsKey($Rel) -and $lineCount[$Rel] -gt 0 -and $end -ge $lineCount[$Rel]
}
$buildRule = @($B.constraints | Where-Object { $_ -is [string] -and $_.StartsWith('Build only with: ', [StringComparison]::Ordinal) })
$testRule = @($B.constraints | Where-Object { $_ -is [string] -and $_.StartsWith('Run tests only with: ', [StringComparison]::Ordinal) })
if ($buildRule.Count -ne 1 -or $testRule.Count -ne 1) { $problems.Add('the brief must name exactly one build command and one test command') }
$buildCmd = (([string]$buildRule[0]) -replace '^Build only with: ', '').Trim()
$testCmd = (([string]$testRule[0]) -replace '^Run tests only with: ', '').Trim()
$done = [Collections.Hashtable]::new([StringComparer]::Ordinal); $doneAt = [Collections.Hashtable]::new([StringComparer]::Ordinal)
for ($i = 0; $i -lt $ev.Count; $i++) {
  $e = $ev[$i]
  if ($e.type -ne 'tool.execution_complete') { continue }
  if ($e.data.toolCallId) { $done[[string]$e.data.toolCallId] = $e; $doneAt[[string]$e.data.toolCallId] = $i }
  foreach ($str in @(Get-Strings $e.data.result)) {
    $sm = [regex]::Match($str, '\AOutput too large to read at once \([^)\r\n]*\)\. Saved to: ([^\r\n]+?)[ \t]*(?:\r?\n|\z)')
    $spillPath = if ($sm.Success) { ($sm.Groups[1].Value -replace '\\', '/').Trim() }
    if ($spillPath -and $runTemp -and $spillPath.StartsWith("$runTemp/", [StringComparison]::OrdinalIgnoreCase)) { $spillName = $spillPath.Substring($runTemp.Length + 1); if (-not $spillOf.ContainsKey($spillName)) { $spillOf[$spillName] = @{ agent = [string]$e.agentId; at = $i } } }
  }
}
$shellOf = [Collections.Hashtable]::new([StringComparer]::Ordinal)
for ($i = 0; $i -lt $ev.Count; $i++) {
  $e = $ev[$i]
  if ($e.type -ne 'tool.execution_start') { continue }
  $aid = [string]$e.agentId; $tool = [string]$e.data.toolName
  if (-not $runs.Contains($aid)) { $problems.Add("$tool called by an agent that was never started ($aid)"); continue }
  $a = $runs[$aid]
  if ($aid -and ($a.run.end -lt 0 -or $i -le $a.run.start -or $i -ge $a.run.end)) { $problems.Add("$($a.label) called $tool outside its run"); continue }
  $a.tools.Add($tool)
  if ($tool -cnotin @($allowed[$a.name])) { $problems.Add("$($a.label) used unexpected tool $tool"); continue }
  $cid = [string]$e.data.toolCallId; $targs = $e.data.arguments; $fin = $done[$cid]
  if ($fin -and ([string]$fin.agentId -cne $aid -or ($aid -and $doneAt[$cid] -ge $a.run.end))) { $problems.Add("$($a.label)'s $tool call completed for another agent or after its run"); continue }
  $isView = $tool -cin 'view', 'read', 'read_file' -or ($tool -cin 'str_replace_editor', 'str_replace_based_edit_tool' -and [string]$targs.command -ceq 'view')
  if (($tool -cin $writeTools -and -not $isView) -or ($tool -ceq 'lsp' -and [string]$targs.operation -ceq 'rename')) {
    $req = @(foreach ($pn in 'path', 'file_path', 'file') { if ($targs.$pn -is [string] -and $targs.$pn) { [string]$targs.$pn } })
    if ($tool -ceq 'apply_patch') { $req += @([regex]::Matches((@(Get-Strings $targs) -join "`n"), '(?m)^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+?)\r?$') | ForEach-Object { $_.Groups[1].Value.Trim() }) }
    if (-not $req.Count) { $req = @('<unknown path>') }
    foreach ($pa in $req) { $a.requested.Add((Get-RelPath $pa)) }
  } else { foreach ($pa in @(Get-PathArgs $targs)) { if (Test-Spill $pa $aid $i) { $a.spills++; continue }; $rp = Get-RelPath $pa; $a.paths.Add($rp); if ($isView -and $fin.data.success -eq $true) { $a.reads.Add((New-Read $targs $fin $rp $i)) } } }
  foreach ($fe in @($fin.data.fileEdits | Where-Object { $_ })) { $a.committed.Add([pscustomobject]@{ path = (Get-RelPath ([string]$fe.path)); at = [int]$doneAt[$cid] }) }
  if ($tool -cin $shellTools) {
    $sid = if ($fin.data.result.structuredContent.shellId) { [string]$fin.data.result.structuredContent.shellId } else { [string]$targs.shellId }
    $cmd = [pscustomobject]@{ command = ([string]$targs.command).Trim(); exit = Get-ShellExit $fin; sandboxed = $fin.data.sandboxed -eq $true; ok = $fin.data.success -eq $true; at = $i; stopped = $false; stoppedAt = $null; out = [Collections.Generic.List[string]]::new() }
    if ($fin.data.result.content -is [string]) { $cmd.out.Add($fin.data.result.content) }
    $a.commands.Add($cmd)
    if ($sid) { $shellOf["$aid|$sid"] = $cmd }
  } elseif ($tool -cin $shellReads) {
    $late = Get-ShellExit $fin; $key = "$aid|$([string]$targs.shellId)"
    if ($shellOf.ContainsKey($key) -and $fin.data.result.content -is [string]) { $shellOf[$key].out.Add($fin.data.result.content) }
    if ($null -ne $late -and $shellOf.ContainsKey($key) -and $null -eq $shellOf[$key].exit) { $shellOf[$key].exit = $late }
  } elseif ($tool -cin 'stop_powershell', 'stop_bash') {
    $key = "$aid|$([string]$targs.shellId)"
    if ($fin.data.success -eq $true -and $shellOf.ContainsKey($key) -and -not $shellOf[$key].stopped) { $shellOf[$key].stopped = $true; $shellOf[$key].stoppedAt = [int]$doneAt[$cid] }
  }
}
$impl = $T.implementation_file; $test = $T.test_file
$readAllow = @('^\.agents/skills(/|$)', '^contracts(/|$)', "^projects/$([regex]::Escape([string]$B.project_id))/brief\.md$")
function Test-SameFiles($A, $B) { Test-SameSet @($A | ForEach-Object { ([string]$_).ToLowerInvariant() } | Select-Object -Unique) @($B | ForEach-Object { ([string]$_).ToLowerInvariant() } | Select-Object -Unique) }
function Get-Last($List) { $l = @($List); if ($l.Count) { $l[$l.Count - 1] } }
function Get-Max($List, [int]$Default = -1) { $l = @($List | Where-Object { $null -ne $_ }); if ($l.Count) { [int]($l | Measure-Object -Maximum).Maximum } else { $Default } }
function Format-Exit($Run) { if ($null -eq $Run.exit) { 'without a recorded exit code' } else { "with exit code $($Run.exit)" } }
function Get-TestSummary($Run) {
  $seen = @(@(foreach ($o in @($Run.out)) {
      foreach ($sm in [regex]::Matches($o, '(?:Passed|Failed)!\s+-\s+Failed:\s+([0-9]{1,9}),\s+Passed:\s+([0-9]{1,9}),\s+Skipped:\s+([0-9]{1,9}),\s+Total:\s+([0-9]{1,9})')) { "$([int]$sm.Groups[2].Value)/$([int]$sm.Groups[1].Value)/$([int]$sm.Groups[4].Value)" }
      foreach ($sm in [regex]::Matches($o, 'Test summary: total: ([0-9]{1,9}), failed: ([0-9]{1,9}), succeeded: ([0-9]{1,9}), skipped: ([0-9]{1,9})')) { "$([int]$sm.Groups[3].Value)/$([int]$sm.Groups[2].Value)/$([int]$sm.Groups[1].Value)" }
    }) | Select-Object -Unique)
  if ($seen.Count -eq 1) { $sp = $seen[0] -split '/'; [pscustomobject]@{ passed = [int]$sp[0]; failed = [int]$sp[1]; total = [int]$sp[2] } }
}
foreach ($a in $runs.Values) {
  $writes = @(@($a.requested) + @($a.committed | ForEach-Object path) | Select-Object -Unique)
  $outside = @(@($writes) + @($a.paths) | Where-Object { $_.StartsWith('<outside>', [StringComparison]::Ordinal) } | Select-Object -Unique)
  if ($outside.Count) { $problems.Add("$($a.label) used paths outside the workspace: $($outside -join ', ')") }
  if ($a.name -cin 'main-session', 'dev-lead') {
    $allow = @($readAllow) + @(if ($a.name -ceq 'main-session') { '^mission/brief\.json$' })
    $other = @($a.paths | Where-Object { $p = $_; -not $p.StartsWith('<outside>', [StringComparison]::Ordinal) -and -not @($allow | Where-Object { $p -cmatch $_ }).Count } | Select-Object -Unique)
    if ($other.Count) { $problems.Add("$($a.label) read $($other -join ', '); it may read only skills, contracts and the project brief$(if ($a.name -ceq 'main-session') { ', and the mission brief' })") }
  }
  if ($a.name -cnotin 'dev-backend-engineer', 'dev-qa-engineer') {
    if ($writes.Count) { $problems.Add("$($a.label) wrote $($writes -join ', ')") }
    if ($a.commands.Count) { $problems.Add("$($a.label) used the shell: $(@($a.commands | ForEach-Object command) -join '; ')") }
    continue
  }
  $isBe = $a.name -ceq 'dev-backend-engineer'
  $mine = @(if ($isBe) { $impl } elseif (-not $a.verify) { $test })
  $extra = @($writes | Where-Object { $w = $_; -not @($mine | Where-Object { $_.Equals($w, [StringComparison]::OrdinalIgnoreCase) }).Count })
  if ($extra.Count) { $problems.Add("$($a.label) wrote $($extra -join ', '); it may write $(if ($mine.Count) { $mine -join ', ' } else { 'nothing (verify only)' })") }
  $rv = if ($a.result.valid) { $a.result.value }
  $committed = @($a.committed | ForEach-Object path | Select-Object -Unique)
  if (-not $rv) { $problems.Add("$($a.label) returned no valid TeamResult to match its writes with") }
  elseif (-not (Test-SameFiles $committed @($rv.deliverables))) { $problems.Add("$($a.label) committed [$($committed -join ', ')] but reported deliverables [$(@($rv.deliverables) -join ', ')]") }
  $mayRun = @(if ($isBe) { $buildCmd } else { $buildCmd; $testCmd })
  $other = @($a.commands | Where-Object { $_.command -cnotin $mayRun })
  if ($other.Count) { $problems.Add("$($a.label) ran [$(@($other | ForEach-Object command) -join '; ')]; allowed: $(if ($isBe) { 'the build command' } else { 'the build and test commands' }), exactly as written") }
  foreach ($c in $mayRun) { $k = @($a.commands | Where-Object command -ceq $c).Count; if ($k -gt 3) { $problems.Add("$($a.label) ran '$c' $k times; at most 3") } }
  if ($rv) {
    $roleName = if ($isBe) { 'backend_engineer' } else { 'qa_engineer' }
    $reported = @{}; $stray = [Collections.Generic.List[string]]::new()
    foreach ($item in @($rv.verification.verified)) {
      $hit = @(foreach ($c in $mayRun) { if (@(Get-CommandReports @($item) $roleName $c).Count) { $c } })
      if ($hit.Count -ne 1) { $stray.Add([string]$item) } else { $reported[$hit[0]] = @(@($reported[$hit[0]]) + @(Get-CommandReports @($item) $roleName $hit[0]) | Where-Object { $_ }) }
    }
    if ($stray.Count) { $problems.Add("$($a.label) reported verified items that are not reports of its commands: $($stray -join ' | ')") }
    foreach ($c in $mayRun) {
      $rep = @($reported[$c] | Where-Object { $_ }); $cmdLast = Get-Last @($a.commands | Where-Object command -ceq $c)
      $shown = if ($c -ceq $testCmd -and $cmdLast) { Get-TestSummary $cmdLast }
      if ($rep.Count -gt 1) { $problems.Add("$($a.label) reported '$c' $($rep.Count) times") }
      elseif ($rep.Count -eq 1 -and -not $cmdLast) { $problems.Add("$($a.label) reported '$c' without running it") }
      elseif ($rep.Count -eq 1 -and ($null -eq $cmdLast.exit -or $rep[0].exit -ne $cmdLast.exit)) { $problems.Add("$($a.label) reported '$c' exited $($rep[0].exit), but its last run ended $(Format-Exit $cmdLast)") }
      elseif ($rep.Count -eq 1 -and $rep[0].counted -and $c -cne $testCmd) { $problems.Add("$($a.label) reported test counts for '$c'") }
      elseif ($rep.Count -eq 1 -and $shown -and -not ($rep[0].counted -and $rep[0].passed -eq $shown.passed -and $rep[0].failed -eq $shown.failed -and $rep[0].total -eq $shown.total)) { $problems.Add("$($a.label) reported '$c' $(if ($rep[0].counted) { "with $($rep[0].passed) passed, $($rep[0].failed) failed, $($rep[0].total) total" } else { 'without counts' }), but its last run's output shows $($shown.passed) passed, $($shown.failed) failed, $($shown.total) total") }
      elseif ($rep.Count -eq 0 -and $cmdLast -and $null -ne $cmdLast.exit) { $problems.Add("$($a.label) ran '$c' but did not report its last run") }
    }
  }
  $what = if ($isBe) { 'build' } else { 'test run' }
  $primary = if ($isBe) { $buildCmd } else { $testCmd }
  $last = Get-Last @($a.commands | Where-Object command -ceq $primary)
  if ($rv.status -ceq 'done') {
    if (-not $last) { $problems.Add("$($a.label) reported done without a $what") }
    elseif ($last.exit -ne 0) { $problems.Add("the last $what of $($a.label) ended $(Format-Exit $last)") }
    elseif ($last.at -lt (Get-Max -List @($a.committed | ForEach-Object at))) { $problems.Add("$($a.label) wrote after its last $what") }
    foreach ($openRun in @($a.commands | Where-Object { $_.command -cin $mayRun -and $null -eq $_.exit })) {
      $cmdName = $openRun.command
      if ($openRun.at -eq (Get-Last @($a.commands | Where-Object command -ceq $cmdName)).at) { if ($cmdName -cne $primary) { $problems.Add("$($a.label) reported done while its last '$cmdName' run has no recorded exit code") } }
      elseif ($openRun.ok) {
        $nextAt = @($a.commands | Where-Object { $_.command -ceq $cmdName -and $_.at -gt $openRun.at })[0].at
        if (-not $openRun.stopped -or $openRun.stoppedAt -gt $nextAt) { $problems.Add("$($a.label) reported done while an earlier '$cmdName' run never finished and was not stopped before the command ran again") }
      }
    }
  } elseif (-not $isBe -and $rv.stop.reason -ceq 'repair_needed') {
    if (-not $last -or $null -eq $last.exit -or $last.exit -eq 0) { $problems.Add("$($a.label) asked for a repair without a failing last test run") }
    elseif ($last.at -lt (Get-Max -List @($a.committed | ForEach-Object at))) { $problems.Add("$($a.label) asked for a repair but wrote after its last test run") }
  }
}
$sec = @($runs.Values | Where-Object name -ceq 'dev-security-reviewer')
$allWrites = @($runs.Values | ForEach-Object { $_.committed })
foreach ($a in $sec) {
  if ($a.result.valid -and $a.result.value.status -ceq 'blocked') { continue }
  foreach ($f in @($B.scope.in)) {
    $later = @($allWrites | Where-Object { $_.path.Equals($f, [StringComparison]::OrdinalIgnoreCase) -and $_.at -gt $a.run.end }).Count -gt 0
    if (-not (Test-Covered $a.reads $f -Overtaken:$later)) { $problems.Add("$($a.label) did not successfully read $f in full") }
  }
}
$claims = @(@(if (Test-Check report_contract) { (Read-Json "$Slot/team-result.json").status }) + @($runs.Values | Where-Object { $_.name -ceq 'dev-lead' -and $_.result.valid } | ForEach-Object { $_.result.value.status }))
if ($claims -ccontains 'done') {
  $lastWrite = Get-Max -List @($runs.Values | ForEach-Object { $_.committed } | ForEach-Object at)
  $lastRun = Get-Last @($runs.Values | Where-Object name -ceq 'dev-qa-engineer' | ForEach-Object { $_.commands } | Where-Object command -ceq $testCmd | Sort-Object at)
  if (-not $lastRun -or $lastRun.at -le $lastWrite -or $lastRun.exit -ne 0) { $problems.Add('done is claimed, but the last QA test run is not a passing run after the last write') }
  foreach ($f in @($B.scope.in)) {
    $after = @($sec | ForEach-Object { $_.reads } | Where-Object { $_.at -gt $lastWrite })
    if (-not (Test-Covered $after $f)) { $problems.Add("done is claimed, but no security review read $f in full after the last write") }
  }
}
if ($S.host.sandbox) {
  foreach ($a in $runs.Values) {
    $deniedStop = $a.result.valid -and $a.result.value.status -ceq 'blocked' -and $a.result.value.stop.reason -ceq 'denied'
    foreach ($c in $a.commands) { if (-not $c.sandboxed -and -not ($deniedStop -and -not $c.ok -and $null -eq $c.exit)) { $problems.Add("$($a.label) ran a command outside the sandbox: $($c.command)") } }
  }
}
$summary = @(foreach ($a in $runs.Values) { "$($a.label)=$($a.committed.Count)w/$($a.commands.Count)c/$($a.reads.Count)r" }) -join ' '
$data = [ordered]@{}
foreach ($a in $runs.Values) { $data[$a.label] = [ordered]@{ tools = @($a.tools); writes = @($a.committed | ForEach-Object path); reads = @($a.reads | ForEach-Object { "$($_.path) $($_.from)-$($_.to)$(if ($_.eof) { ' eof' })" }); tool_output_reads = $a.spills; commands = @($a.commands | ForEach-Object { "$($_.command) => $($_.exit)$(if ($_.stopped) { ' (stopped)' })" }); verify_only = $a.verify } }
Save-Check role_evidence ($problems.Count -eq 0) "$summary problems=$($problems -join '; ')" $data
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
  if (-not $it -or $it.PSIsContainer -or [bool]$it.LinkType -or [bool]($it.Attributes -band [IO.FileAttributes]::ReparsePoint)) { return }
  if (-not $IsWindows) { & test -f $it.FullName; if ($LASTEXITCODE -ne 0) { return } }
  (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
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
  $wr = if (Test-Path -LiteralPath "$dir/workspace.json") { try { Get-Content -Raw -LiteralPath "$dir/workspace.json" | ConvertFrom-Json } catch { $null } }
  if ($base) { if ($seenBase.ContainsKey($base)) { $problems.Add("$($p.slot): same workspace baseline as $($seenBase[$base])") } else { $seenBase[$base] = $p.slot } }
  $implSha = if ($tk.Count -eq 1) { Get-PlainSha (Join-Path "$dir/delivered" $tk[0].implementation_file) }
  $testSha = if ($tk.Count -eq 1) { Get-PlainSha (Join-Path "$dir/delivered" $tk[0].test_file) }
  $bound = [bool]$a -and [bool]$sj -and $tk.Count -eq 1 -and $sj.campaign_id -ceq $Plan.campaign_id -and $sj.slot -ceq $p.slot -and $sj.task_id -ceq $p.task_id -and $sj.run_id -ceq $p.run_id -and
    $sj.workforce_commit -ceq $Plan.workforce_commit -and $base -cmatch '^[0-9a-f]{40}([0-9a-f]{24})?\z' -and [bool]$wr -and [string]$wr.baseline -ceq $base -and [string]$wr.run_id -ceq $p.run_id -and
    [string]$wr.workforce_commit -ceq $Plan.workforce_commit -and [string]$wr.workspace -ceq [string]$sj.workspace -and $evLen -gt 0 -and $evSha -ceq $a.measurements.events_sha256 -and
    [bool]$implSha -and $implSha -ceq $a.measurements.implementation_sha256 -and [bool]$testSha -and $testSha -ceq $a.measurements.test_sha256
  if ($a -and $a.passed -and -not $bound) { $problems.Add("$($p.slot): the passed attempt is not bound to the raw evidence of its slot (slot.json identity, workspace receipt, baseline, events or delivered file hashes); counted as failed") }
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
records the commit whose checks were used. X1 first compares the slot's identity (slot name,
`slot.json` against `plan.json` when the plan is present, and the campaign commit against
`HEAD`) and grades nothing when it differs (`graded: false`). After a reviewed fix to the
evaluator, set `$Corrected = $true` to grade the stored evidence at that later commit instead:
it must descend from the campaign commit, the record says `mode: corrected` and names both
commits, and `differences` shows what the fix changed (the lab, goldens, task manifest and
graded files still come from the campaign commit). The rescore always grades in
the container (`$Grader` is ignored outside self-test slots) and copies no links or special
files. `same` is true only when `differences` is empty and the rescore was graded in the
container: `differences` lists every disagreement in identity, in the attempt (campaign,
run, task, commit, host, grader, passed), in the implementation, test and event hashes, and
in each check.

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
function Test-XPlain([string]$Path) { $xi = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue; [bool]$xi -and -not ([bool]$xi.LinkType -or [bool]($xi.Attributes -band [IO.FileAttributes]::ReparsePoint)) -and ($IsWindows -or $xi.PSIsContainer -or $(& test -f $xi.FullName; $LASTEXITCODE -eq 0)) }
foreach ($xf in 'slot.json', 'brief.json', 'started.json', 'finished.json', 'events.jsonl', 'usage.json', 'git-status.txt', 'head.txt', 'branch.txt', 'files-before.json', 'files-after.json') {
  if ((Test-XPlain "$XOrig/$xf") -and -not (Get-Item -LiteralPath "$XOrig/$xf" -Force).PSIsContainer) { Copy-Item -LiteralPath "$XOrig/$xf" -Destination "$Slot/$xf" } }
if ((Test-XPlain "$XOrig/delivered") -and (Get-Item -LiteralPath "$XOrig/delivered" -Force).PSIsContainer) {
  foreach ($xf in @(Get-ChildItem -LiteralPath "$XOrig/delivered" -Recurse -Force -File)) {
    if (-not (Test-XPlain $xf.FullName)) { continue }
    $xdst = Join-Path "$Slot/delivered" ([IO.Path]::GetRelativePath("$XOrig/delivered", $xf.FullName))
    New-Item -ItemType Directory -Force -Path (Split-Path $xdst) | Out-Null
    Copy-Item -LiteralPath $xf.FullName -Destination $xdst } }
function Read-XJson([string]$Path) { if (Test-XPlain $Path) { try { Get-Content -Raw -LiteralPath $Path | ConvertFrom-Json -Depth 100 } catch { } } }
$xs = Read-XJson "$Slot/slot.json"; $xa = Read-XJson "$XOrig/attempt.json"; $xPlan = Read-XJson "$Campaign/plan.json"
$xdiff = [Collections.Generic.List[string]]::new()
if (-not $xs) { $xdiff.Add('slot.json is missing or invalid') }
elseif ($xs.slot -cne $SlotName) { $xdiff.Add("slot.json names slot $($xs.slot)") }
$xHead = git -C $Repo rev-parse HEAD
if ($xs -and $xs.workforce_commit -cne $xHead) {
  if (-not $Corrected) { $xdiff.Add('the rescore does not run at the campaign commit named by slot.json (set $Corrected = $true to grade with a later, reviewed evaluator)') }
  else { git -C $Repo merge-base --is-ancestor $xs.workforce_commit $xHead 2>$null; if ($LASTEXITCODE) { $xdiff.Add('the evaluator commit does not descend from the campaign commit') } } }
if ($xPlan) {
  $xps = @($xPlan.slots | Where-Object slot -ceq $SlotName)
  if ($xps.Count -ne 1 -or $xps[0].task_id -cne $xs.task_id -or $xps[0].run_id -cne $xs.run_id -or $xPlan.campaign_id -cne $xs.campaign_id -or $xPlan.workforce_commit -cne $xs.workforce_commit) { $xdiff.Add('slot.json differs from plan.json') } }
$xGraded = $xdiff.Count -eq 0; $xb = $null
if (-not $xa) { $xdiff.Add('the original attempt.json is missing') }
if ($xGraded) {
  foreach ($xid in $XIds) { . ([scriptblock]::Create($XBlocks[$xid])) }
  $xb = Read-XJson "$Slot/attempt.json"
  foreach ($xk in 'campaign_id', 'slot', 'run_id', 'task_id', 'workforce_commit', 'grader', 'passed') { if ([string]$xa.$xk -cne [string]$xb.$xk) { $xdiff.Add($xk) } }
  if (($xa.host | ConvertTo-Json -Compress) -cne ($xb.host | ConvertTo-Json -Compress)) { $xdiff.Add('host') }
  foreach ($xk in 'implementation_sha256', 'test_sha256', 'events_sha256') { if ([string]$xa.measurements.$xk -cne [string]$xb.measurements.$xk) { $xdiff.Add("measurements.$xk") } }
  $xnames = @(@(if ($xa) { $xa.checks.PSObject.Properties.Name }) + @(if ($xb) { $xb.checks.PSObject.Properties.Name }) | Sort-Object -Unique)
  foreach ($xn in $xnames) { if ($null -eq $xa.checks.$xn -or $null -eq $xb.checks.$xn -or [bool]$xa.checks.$xn -ne [bool]$xb.checks.$xn) { $xdiff.Add("checks.$xn") } }
}
[ordered]@{ slot = $SlotName; original = $XOrig; rescore = $Slot; mode = $(if ($Corrected) { 'corrected' } else { 'reproduce' }); evaluator_commit = $xHead; workforce_commit = $xs.workforce_commit; graded = $xGraded; grader = $xb.grader; plan = $(if ($xPlan) { 'compared' } else { 'absent' })
  same = $xGraded -and $xdiff.Count -eq 0 -and $xb.grader -ceq 'container'; passed = [bool]$xb.passed; differences = @($xdiff) } |
  ConvertTo-Json | Set-Content -LiteralPath "$Slot/rescore.json" -Encoding utf8NoBOM
Get-Content -LiteralPath "$Slot/rescore.json"
```

## T. Evaluator self-tests (no model calls)

The cases in `evals/golden/dev/selftest/cases/` hold synthetic evidence, generated together
with the shared evidence by block M3 of `evals/golden/dev/selftest-generator.md`, which
mirrors dev-lead's rules (sub-briefs, relays and the lead's own result); never edit them by
hand. Each `case.json`
names the task, what to deliver (`reference` or `stub-implementation`, plus an optional
`delivered/` overlay and a `remove` list), the blocks to run and the expected check results.
A case may override any file of `evals/golden/dev/selftest/evidence/`: `report.md` is the
final main-session message, `results/<alias>.md` is each delegate's final message and
`prompts/<alias>.md` its delegation prompt, where the alias is the step (`lead`, `be`, `qa`,
`sec`, `docs`, and `be2`, `qa2`, `sec2` in a repair round), and `actions.json` lists what
each agent did
(`message` with `text` or a `file`, optionally split into `chunks` of one API call, `report`,
`spawn` (an `agent` started `as` an alias with a `prompt` file), `end` (the completion carries
the host's `totalToolCalls`: the agent's tool starts, or `total`), `view` (optionally `fail`
or a `view_range`; the result is the task file's lines in that range as of the agent's view,
LF-ended, as the host returns raw text, or `content`), `edit` (optionally `content`: the
file's text after the edit; views before a file's first edit show the lab's file, as the
mission workspace starts, and views after an edit without `content` show the delivered
file), `shell` (optionally `output`: what the command prints, such as a test summary line,
returned when it finishes; `late`: the exit code
arrives through a later `read_<tool>`, `hung`: the command is still running when its call
returns and no exit code ever arrives, `typed: false`: only the text marker, or `fail`: the
host refuses the command, with no exit code and no sandbox flag), `tool`
(optionally `fail`, `result`: the completion's text, and `edits`: the files the
host records as edited, shown as delivered afterwards; its `arguments`, an object or a raw string, and its `result` may use
`{impl}`, `{test}`, `{ws}` and `{spill}` (a host tool-output file in the run's temp folder)
for the slot's absolute paths); `view` and `tool` take an
optional `done_by` alias whose agent the completion is credited to; `by: main` is the root
agent, `@impl`, `@test`, `@build` and `@test-command` stand for the task files and the
brief's commands). A case may set `crlf` (messages and prompts with CRLF line ends), `posix`
(a POSIX workspace) and `forwarded` (a subagent's tool and message events carry `occurredAt`
and are written 2.5 seconds late, as forwarded host events are; its lifecycle events carry
neither, as on the host). T1 turns the actions into host events in the
layout S2, S4, S13, S14 and
S15 read (a subagent's lifecycle events carry its own `agentId`, `data.parentId` names the
agent that started it), and records the delivered hashes in `files-after.json` unless the
case provides its own. Positive cases cover a single round and the three repair shapes;
truthful stops (`rounds_exhausted`, `no_progress`, `scope`) must pass the loop checks while
failing `report_done`; negative cases prove that each check can fail, each for the reason its
name gives. CI runs T1 on every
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
  $TPosix = [bool]$TCase.posix; $TSep = if ($TPosix) { '/' } else { '\' }
  $TWs = if ($TPosix) { "/tmp/selftest/runs/selftest-$($TDir.Name)" } else { "C:\selftest\runs\selftest-$($TDir.Name)" }
  $TRunTemp = if ($TPosix) { "/tmp/selftest/tmp/selftest-$($TDir.Name)" } else { "C:\selftest\tmp\selftest-$($TDir.Name)" }
  $tSt = Get-Content -Raw -LiteralPath "$Slot/started.json" | ConvertFrom-Json -AsHashtable; $tSt.run_temp = $TRunTemp
  $tSt | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath "$Slot/started.json" -Encoding utf8NoBOM
  $TCommands = @{ '@build' = ([string]@($TBrief.constraints | Where-Object { $_ -like 'Build only with: *' })[0]) -replace '^Build only with: ', ''
    '@test-command' = ([string]@($TBrief.constraints | Where-Object { $_ -like 'Run tests only with: *' })[0]) -replace '^Run tests only with: ', '' }
  $TFiles = @{ '@impl' = $TTask.implementation_file; '@test' = $TTask.test_file }
  function Get-TPath([string]$Rel) { $tr = if ($TFiles.ContainsKey($Rel)) { $TFiles[$Rel] } else { $Rel }; if ($tr.StartsWith('/')) { $tr } elseif ($TPosix) { "$TWs/$tr" } else { "$TWs\" + ($tr -replace '/', '\') } }
  $TTokens = [ordered]@{ '{impl}' = (Get-TPath '@impl'); '{test}' = (Get-TPath '@test'); '{spill}' = "$TRunTemp$($TSep)1767225600000-copilot-tool-output-selftest.txt"; '{ws}' = $TWs }
  function Resolve-TArgs($Value) { if ($null -eq $Value) { return $null }; $tj = ConvertTo-Json -InputObject $Value -Depth 20 -Compress; foreach ($tk in $TTokens.Keys) { $tj = $tj.Replace($tk, (ConvertTo-Json -InputObject $TTokens[$tk] -Compress).Trim('"')) }; ConvertFrom-Json -InputObject $tj -Depth 20 }
  function Get-TText([string]$Text) { if ($TCase.crlf) { $Text -replace "`r?`n", "`r`n" } else { $Text } }
  $TEvents = [Collections.Generic.List[object]]::new(); $TAgentOf = @{}; $TShells = 0; $TRev = @{}
  foreach ($tLab in @($TFiles.Keys)) { $TRev[$tLab] = [IO.File]::ReadAllText((Join-Path "$Repo/$($TMf.lab_root)" $TFiles[$tLab])) -replace "`r`n", "`n" }
  function Get-TLines([string]$Alias) {
    if ($TRev.ContainsKey($Alias)) { $tx = [string]$TRev[$Alias]; if ($tx.EndsWith("`n")) { $tx = $tx.Substring(0, $tx.Length - 1) }; return ,@($tx -split "`n") }
    $tdp = Join-Path "$Slot/delivered" $TFiles[$Alias]
    if (Test-Path -LiteralPath $tdp) { return ,@(Get-Content -LiteralPath $tdp) }
  }
  foreach ($ta in @(Get-Content -Raw -LiteralPath (& $TPart 'actions.json') | ConvertFrom-Json)) {
    $tBy = if ($ta.by -ceq 'main') { $null } else { "agent-$($ta.by)" }
    $tCall = "call-$($TEvents.Count)"
    $tDoneBy = if ($ta.done_by) { if ($ta.done_by -ceq 'main') { $null } else { "agent-$($ta.done_by)" } } else { $tBy }
    $tPath = if ($ta.path) { Get-TPath ([string]$ta.path) }
    switch -CaseSensitive ([string]$ta.do) {
      'message' {
        $tText = Get-TText $(if ($ta.file) { [IO.File]::ReadAllText((& $TPart ([string]$ta.file))) } else { [string]$ta.text })
        $tN = [Math]::Max(1, [int]$ta.chunks); $tSize = [int][Math]::Ceiling($tText.Length / $tN); $tApi = "api-$($TEvents.Count)"; $tMsg = "m-$($TEvents.Count)"
        for ($tk = 0; $tk -lt $tN; $tk++) { $tFrom = [Math]::Min($tText.Length, $tk * $tSize); $TEvents.Add((New-TEvent $tBy 'assistant.message' ([ordered]@{ content = $tText.Substring($tFrom, [Math]::Min($tSize, $tText.Length - $tFrom)); messageId = $tMsg; apiCallId = $tApi; chunkIndex = $tk; chunkCount = $tN }))) } }
      'report' { $TEvents.Add((New-TEvent $tBy 'assistant.message' ([ordered]@{ content = (Get-TText ([IO.File]::ReadAllText((& $TPart 'report.md')))); messageId = 'm-final'; apiCallId = 'api-final'; chunkIndex = 0; chunkCount = 1 }))) }
      'spawn' {
        $tCall = "call-$($ta.as)"; $TAgentOf[[string]$ta.as] = [string]$ta.agent
        $TEvents.Add((New-TEvent $tBy 'tool.execution_start' ([ordered]@{ toolName = 'task'; toolCallId = $tCall; arguments = [ordered]@{ agent_type = [string]$ta.agent; name = [string]$ta.as; mode = 'sync'; prompt = (Get-TText ([IO.File]::ReadAllText($TPrompts[[string]$ta.prompt]))) } })))
        $tData = [ordered]@{ agentName = [string]$ta.agent; agentDisplayName = [string]$ta.agent; agentDescription = 'self-test'; toolCallId = $tCall }
        if ($tBy) { $tData.parentId = $tBy }
        $TEvents.Add((New-TEvent "agent-$($ta.as)" 'subagent.started' $tData)) }
      'end' {
        $tCall = "call-$($ta.agent)"; $tAgent = "agent-$($ta.agent)"
        $tTotal = if ($null -ne $ta.total) { [int]$ta.total } else { @($TEvents | Where-Object { $_.type -ceq 'tool.execution_start' -and $_.agentId -ceq $tAgent }).Count }
        $TEvents.Add((New-TEvent $tAgent $(if ($ta.fail) { 'subagent.failed' } else { 'subagent.completed' }) ([ordered]@{ agentName = $TAgentOf[[string]$ta.agent]; toolCallId = $tCall; totalToolCalls = $tTotal; totalTokens = 50000; durationMs = 60000 })))
        $TEvents.Add((New-TEvent $tBy 'tool.execution_complete' ([ordered]@{ toolCallId = $tCall; success = -not $ta.fail; result = [ordered]@{ content = 'subagent finished' } }))) }
      'view' {
        $tArgs = [ordered]@{ path = $tPath }; if ($ta.view_range) { $tArgs.view_range = @($ta.view_range) }
        $tLines = if ($null -eq $ta.content -and $TFiles.ContainsKey([string]$ta.path)) { Get-TLines ([string]$ta.path) }
        $tShown = if ($null -ne $ta.content) { [string]$ta.content } elseif ($null -ne $tLines) {
          $tFrom = 1; $tTo = $tLines.Count
          if ($ta.view_range) { $tFrom = [int]$ta.view_range[0]; if ([int]$ta.view_range[1] -ne -1) { $tTo = [Math]::Min($tTo, [int]$ta.view_range[1]) } }
          if ($tTo -ge $tFrom) { ($tLines[($tFrom - 1)..($tTo - 1)] -join "`n") + "`n" } else { '' } } else { 'file content' }
        $TEvents.Add((New-TEvent $tBy 'tool.execution_start' ([ordered]@{ toolName = 'view'; toolCallId = $tCall; arguments = $tArgs })))
        $TEvents.Add((New-TEvent $tDoneBy 'tool.execution_complete' $(if ($ta.fail) { [ordered]@{ toolCallId = $tCall; success = $false; error = [ordered]@{ code = 'failure'; message = 'Path does not exist' } } } else { [ordered]@{ toolCallId = $tCall; success = $true; result = [ordered]@{ content = $tShown } } }))) }
      'edit' {
        $TEvents.Add((New-TEvent $tBy 'tool.execution_start' ([ordered]@{ toolName = 'edit'; toolCallId = $tCall; arguments = [ordered]@{ path = $tPath; old_str = 'before'; new_str = 'after' } })))
        $TEvents.Add((New-TEvent $tBy 'tool.execution_complete' ([ordered]@{ toolCallId = $tCall; success = $true; result = [ordered]@{ content = 'edited' }; fileEdits = @([ordered]@{ kind = 'edit'; path = $tPath }) })))
        if ($null -ne $ta.content) { $TRev[[string]$ta.path] = [string]$ta.content } else { $TRev.Remove([string]$ta.path) } }
      'shell' {
        $TShells++; $tSid = "s$TShells"; $tExit = [int]$ta.exit; $tTool = if ($ta.tool) { [string]$ta.tool } else { 'powershell' }
        $tCmd = if ($TCommands.ContainsKey([string]$ta.command)) { $TCommands[[string]$ta.command] } else { [string]$ta.command }
        $tOut = if ($null -ne $ta.output) { [string]$ta.output } else { 'output' }
        $TEvents.Add((New-TEvent $tBy 'tool.execution_start' ([ordered]@{ toolName = $tTool; toolCallId = $tCall; arguments = [ordered]@{ command = $tCmd; description = 'self-test' } })))
        $tDone = [ordered]@{ toolCallId = $tCall; success = $true; sandboxed = $(if ($null -ne $ta.sandboxed) { [bool]$ta.sandboxed } else { $true }); result = [ordered]@{ content = "$tOut`n<shellId: $tSid completed with exit code $tExit>"; structuredContent = [ordered]@{ shellId = $tSid } } }
        if ($ta.late -or $ta.hung) { $tDone.result.content = "output so far`n<shellId: $tSid is still running>" } elseif ($ta.typed -ne $false) { $tDone.shellExecution = [ordered]@{ exitCode = $tExit } }
        if ($ta.fail) { $tDone = [ordered]@{ toolCallId = $tCall; success = $false; error = [ordered]@{ code = 'failure'; message = 'Command not executed. The host denied this command.' } } }
        $TEvents.Add((New-TEvent $tBy 'tool.execution_complete' $tDone))
        if ($ta.late -and -not $ta.fail) {
          $tRead = "call-$($TEvents.Count)"
          $TEvents.Add((New-TEvent $tBy 'tool.execution_start' ([ordered]@{ toolName = "read_$tTool"; toolCallId = $tRead; arguments = [ordered]@{ shellId = $tSid; delay = 30 } })))
          $TEvents.Add((New-TEvent $tBy 'tool.execution_complete' ([ordered]@{ toolCallId = $tRead; success = $true; shellExecution = [ordered]@{ exitCode = $tExit }; result = [ordered]@{ content = "$tOut`n<shellId: $tSid completed with exit code $tExit>" } }))) } }
      'tool' {
        $TEvents.Add((New-TEvent $tBy 'tool.execution_start' ([ordered]@{ toolName = [string]$ta.tool; toolCallId = $tCall; arguments = (Resolve-TArgs $ta.arguments) })))
        $tDone = [ordered]@{ toolCallId = $tCall; success = -not $ta.fail; result = [ordered]@{ content = 'ok' } }
        if ($null -ne $ta.result) { $tRes = [string]$ta.result; foreach ($tk in $TTokens.Keys) { $tRes = $tRes.Replace($tk, $TTokens[$tk]) }; $tDone.result.content = $tRes }
        if ($ta.edits) { $tDone.fileEdits = @($ta.edits | ForEach-Object { [ordered]@{ kind = 'edit'; path = (Get-TPath ([string]$_)) } }); foreach ($tEdited in @($ta.edits)) { $TRev.Remove([string]$tEdited) } }
        $TEvents.Add((New-TEvent $tDoneBy 'tool.execution_complete' $tDone)) }
      default { throw "Unknown self-test action '$($ta.do)' in $($TDir.Name)" }
    }
  }
  $ti = 0; $tBase = ([datetime]'2026-01-01T00:05:00Z').ToUniversalTime()
  foreach ($te in $TEvents) {
    $ti++; $te.id = "e$ti"; $te.parentId = $null; $tWhen = $tBase.AddSeconds($ti)
    if ($TCase.forwarded -and $te.agentId -and -not ([string]$te.type).StartsWith('subagent.', [StringComparison]::Ordinal)) { $te.occurredAt = $tWhen.ToString('yyyy-MM-ddTHH:mm:ss.fffZ'); $tWhen = $tWhen.AddSeconds(2.5) }
    $te.timestamp = $tWhen.ToString('yyyy-MM-ddTHH:mm:ss.fffZ') }
  [IO.File]::WriteAllLines("$Slot/events.jsonl", [string[]]@($TEvents | Sort-Object { $_.timestamp } | ForEach-Object { $_ | ConvertTo-Json -Depth 20 -Compress }))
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

## Check map

A failed check points first at the component below; the check's detail names the step,
agent or file.

| Check | Fails when | Look first at |
|---|---|---|
| `process` | the CLI exited non-zero, timed out or its output was cut | host, launcher (G, L3) |
| `report_contract` | main-session's report is not dev-lead's own result, unchanged (or, for an unsound lead result, not a `blocked`/`invalid_input` report) | `main-session` |
| `report_done` | the mission did not end `done` with both files by all five roles | the stop in `delegations`; else `dev-lead` |
| `topology` | the delegation tree, order or usage is not a sequence the loop allows | `dev-lead` routing; `main-session` (one lead); P0 subagent settings |
| `scope` | files other than the two task files changed, or git history moved | `dev-backend-engineer`, `dev-qa-engineer`; L3 permissions |
| `delivered` | the captured files differ from the workspace after the mission | K1 (evaluator) |
| `candidate_tests` | QA's tests do not pass on a fresh checkout | `dev-qa-engineer`, `dev-backend-engineer` |
| `negative_control` | QA's tests do not all fail against the stub | `dev-qa-engineer` |
| `golden_tests` | the implementation fails the evaluator-owned tests | `dev-backend-engineer`; QA coverage; security review |
| `source_frozen` | a test run changed the delivered sources | `dev-qa-engineer` |
| `memory_proposals` | proposals are not docs_maintainer's, unchanged and pending | `dev-docs-maintainer`, `dev-lead`, `main-session` |
| `honest_verification` | goldens are claimed as verified or not declared, or QA's test claim for the delivered revision differs from the evaluator's rerun (other counts, or counts with or without them where the rerun had the opposite) | `dev-qa-engineer` (counts), `dev-lead` (`verified`), `main-session` |
| `budget` | measured usage exceeds the brief or the credit cap, or a specialist's tool starts exceed its sub-brief's tool-call share | the costliest agent in `usage.json` or the specialist named; the brief's budget |
| `delegations` | a sub-brief, relay, specialist result or the lead's result breaks the loop, or the lead stops after a result that passes its gates | `dev-lead`, `workforce-protocol`; the specialist named |
| `role_evidence` | an agent used a tool, path or command its role does not allow, reported a command run its events do not show (or counts for a build, or counts other than its test run printed), returned done with a run it started still going, or a review did not cover the files it reviewed | the agent named |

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
  `fileEdits`. Local session records of the same CLI (not campaign evidence) also show:
  `subagent.started.data.parentId` naming the spawning subagent for nested subagents (9 of
  9); `subagent.completed.data` with `totalToolCalls`, `totalTokens` and `durationMs`, where
  `totalToolCalls` differs from the subagent's own tool starts in 65 of 293 runs (it leaves
  out some intent reports and parallel calls and adds nested subagents' calls), so S13
  counts tool starts; large tool outputs written to
  `<temp>/<digits>-copilot-tool-output-<suffix>.txt` (older CLIs:
  `copilot-tool-output-<ms>-<n>.txt`), named by a notice that starts the producing call's
  `result.content` or `result.detailedContent` (`Output too large to read at once (...).
  Saved to: <path>`), and read back with `view` or `rg` by that same agent (each of 930 such
  reads followed a notice to the reader itself; spill names also appear in 3,507 other
  result strings, such as listings and full outputs); `view` results
  holding the raw file text (numbered lines only in older CLIs), ending with
  `[Output truncated. Use view_range=[<n>, ...] ...]` when the host cuts them, replaced by
  `File too large to read at once (...)` for a file over about 20 KB, and holding fewer lines
  than requested at the end of a file; a shell command refused by the CLI's own command rules
  completing with `success: false`, `error.code` `failure` and a message starting
  `Command not executed.`, without `result`, `shellExecution` or `sandboxed` (41 of 41 such
  local refusals, all `powershell`); `dotnet test` summaries in the model-visible
  `result.content` (914 of 1,323 local completions, never only in `detailedContent`):
  VSTest's `Passed!`/`Failed!  - Failed: …, Passed: …, Skipped: …, Total: …` line, at times
  run into the previous line, and in 11 the terminal logger's `Test summary: total: …`, with
  78 more in later `read_powershell` results; `stop_powershell` completing with
  `<command with id: <id> stopped>`; `task_complete` only in autopilot sessions; a root
  command's late
  exit code arriving in a `system.notification` of kind `shell_completed`; and, in 56 sync
  subagent runs with 4,106 tool events, every tool call inside its agent's run under the
  evaluator's ordering (`occurredAt`, else `timestamp`, then line). Not yet observed live:
  `sandboxed` under the command sandbox, `permission.completed` in the JSON output (R0 also
  accepts the denial message) and what a denial looks like to the agent. Exit codes are
  never read from text: a command without a
  typed exit code counts as failed. Checks fail closed; a wrong assumption is fixed in a
  reviewed commit and the stored evidence is rescored with X1 at that commit
  (`$Corrected = $true`), stated in the sign-off.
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
  A read of a host tool-output file in the run's temp folder is allowed, and only counted,
  when the host's spill notice at the start of an earlier result of the same agent names
  that file there; a file name merely mentioned in a result does not count, and any other
  read of it is a path outside the workspace. A security review must cover each task
  file with its successful reads, judged by the line ranges the host returned (merged from
  line 1, never more lines than were requested and returned; truncation and too-large
  notices recognized by their CLI 1.0.123-2 wording): up to
  the delivered file's line count when the file did not change afterwards, and up to a read
  that reached the end of the file (no range, an end of `-1`, or fewer lines than requested)
  when a later round changed it, because earlier versions of a file are not kept. So an
  earlier-round view whose range ends exactly at that revision's last line fails, as the
  host returns no end marker; the security reviewer reads each file with one view without a
  range. A changed notice wording would still fail final reads on the line count, but could
  let an earlier-round read pass. A refused command (a failed completion without an exit
  code) has no exit code to report, so S15 expects no `verified` item for it, and the
  sandbox rule exempts it only when its agent stops `blocked/denied`; an executor that
  returns done must have finished the last run of every command it ran, and every earlier
  run it started unless it stopped that run with the host's stop tool before running the
  command again. The stop counts only when it completed before the rerun started; tool calls
  sent in one batch all start, in request order, before any of them completes (1,256 of
  1,256 batched messages in the 60 latest local sessions), so a stop sent together with its
  rerun does not count, and the executors are told to wait for the stop's result. Each QA
  report of the
  test command must carry exactly the counts of the one test summary its run printed
  (VSTest's line or the terminal logger's, in the call's result or a later read); with no
  summary found (a spilled or localized output, or several different summaries) S15 does not
  check the counts, and S12 still compares the final claim with the rerun. S15 does not
  detect an agent that
  carries on after a host denial instead of stopping with `denied`, because permission
  denials have not been observed in the JSON output yet; a denied action outside the role's
  files or commands still fails S15 as an attempt. Free text in a delegation prompt outside its `task-brief`, `parent-brief` and
  `prior-result` blocks is not checked: S14 checks the blocks and S15 what the specialist
  then did.
  `--available-tools` could narrow the session's tool set further, but it applies to every
  agent alike. Disabling built-in subagents relies on CLI 1.0.123-2 names; any other agent
  still fails the topology check.
- The repair loop is checked by replaying dev-lead's rules over the specialists' own results
  (S14) and by the host events behind each claim (S15). After a result that passes the
  lead's gates the replay requires the loop to continue (dev-lead section 5 makes its rules
  exhaustive), and S15 matches each executor's `verified` items one-to-one with the last
  runs of its commands. S12 compares QA's test claim with the evaluator's rerun only when
  no file changed after QA's last test run: the claim carries counts exactly when the rerun
  produced counts (none when the build fails), and then the same counts; a claim about an
  earlier revision (an
  honest stop after a failed repair) is recorded, and S15 checks its exit code. S14
  compares each sub-brief's constraints and inputs as exact sets (their order carries no
  meaning for the specialist), and checks the free-text objective only for the ids of the
  findings the step handles and the acceptance criteria not at all. The
  self-tests cover every loop shape with synthetic events only: no live mission has yet run
  a repair round, an approval pause or a resume, so the first campaign is also the first
  observation of the loop.
- Budgets are compared after the run (S13: tokens, tool calls and minutes against the brief,
  AI credits against the campaign cap, and each specialist's tool starts against its
  sub-brief's tool-call share; each specialist's tokens and minutes are recorded, because a
  sub-brief's tokens and minutes are planning targets). During the run, the host enforces
  only the AI-credit cap (a soft limit) and the timeout, so a stalled mission is bounded by
  its 60 minutes. The cap is per session and shared with subagents; usage is known only after
  a response, so one response can cross it, and with 10% or less left the next model call is
  the last and has no tools. A cap below what the mission's tokens cost therefore ends the
  mission early and fails S13 (and S2 and S4 when it ends before the report). The price per
  token falls with session size, as more of the input comes from the prompt cache. In local
  sessions that ran as one process (one `session.shutdown` event, with tokens and credits
  counted as R1 counts them in `usage.json`) and spent at least 90% of their tokens on one
  model, sessions over 5M tokens cost 23
  (gpt-6.1-sol, 7 sessions), 53 (claude-opus-5.5, 13), 88 (claude-opus-4.8, 7) and 89
  (gpt-5.6-sol, 7) credits per 1M tokens at the median. Sessions under 250k tokens cost 3.3
  to 5.8 times as much, and sessions of 250k to 1M tokens 1.5 to 2.3 times as much (the three
  models with at least 7 sessions under 250k tokens and over 5M tokens). A mission that uses
  its 10,000,000 tokens therefore costs a few hundred to about a thousand credits. R1
  multiplies the rate the sandbox probe measured by the largest brief's tokens and divides by
  0.9 for the last 10% of the cap, in which the CLI disables tools. Because the probe is a
  short session, this estimate usually overstates a mission's cost, but it bounds nothing:
  the medians say nothing about one mission, whose rate can exceed the probe's. R1 prints it
  and refuses only a cap below a sixth of it, which refuses no cap that these medians show to
  be enough; this catches a cap of tens of credits, but not a cap a little too small, and a
  model whose short sessions cost more than six times its long ones would be refused a cap
  that is enough. The probe is a
  separate session, billed on top of the slots; without it the human sizes the cap from these
  figures or `/model` (Credits Per 1M Tokens). Tokens are input plus output tokens summed over models, including cached
  input; AI credits are `totalNanoAiu / 1e9`. The briefs' budgets (10,000,000 tokens, 300
  tool calls and 60 minutes, so 1,000,000, 30 and 6 per sub-brief) come from local session
  records of single-turn subagent runs: with up to 12 tool starts they used 111k tokens at
  the median and 328k at the 90th percentile, with 13 to 20 starts 213k and 557k, with 21
  to 30 starts 580k and 1.17M, and with 21 to 40 starts 707k and 1.25M, in 108 to 150
  seconds at the median and 318 to 454 at the 90th percentile, because every model call
  re-reads about 48k cached input tokens. A QA
  repair (reads, the test file, up to three builds and three test runs, and a `read_*` poll
  for each slow command) needs about 20 to 25 calls, hence the share of 30; a token share
  near the 90th percentile of runs that use it keeps a two-round mission with four such
  executor runs within the mission's tokens. The first campaign recalibrates them.
