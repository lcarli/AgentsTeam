using Workforce.Contracts;

namespace Workforce.Runtime;

public sealed record RunManifest(
    int Version, string RunId, string TaskName, string RepositoryRoot, TaskBrief Brief,
    string Provider, string Model, string Reasoning, string DefinitionHash, DateTimeOffset CreatedAt,
    ExecutionFingerprint Fingerprint);

public sealed record ApprovalDecision(string TaskId, string Action, bool Approved, string Actor);
public sealed record PendingApproval(string RequestId, string PortId, ApprovalRequest Request);
public sealed record MissionProgress(string TaskId);
public sealed record UsageLedger(long Tokens, int ToolCalls, double Minutes, bool TokenUsageKnown);
public sealed record TestEvidence(bool Passed, int GoldenPassed, int CandidatePassed, string SourceHash, string LogFile);
public sealed record RoleReceipt(string Role, TeamResult Result, string SourceHash);
public sealed record RunOutcome(string RunId, string State, PendingApproval? Pending, TeamResult? Result);
public sealed class ApprovalMismatchException(string message) : Exception(message);

public sealed class Mission(RunManifest manifest, string runDirectory)
{
    public RunManifest Manifest { get; } = manifest;
    public string Directory { get; } = Path.GetFullPath(runDirectory);
    public TaskBrief Brief => Manifest.Brief;
    public string Workspace => RunFiles.Under(Directory, "workspace");
    public string File(string relative) => RunFiles.Under(Directory, relative);

    public static async Task<Mission> CreateAsync(
        string repositoryRoot, string task, string provider, string model, string reasoning,
        CancellationToken cancellationToken = default)
    {
        if (task is not ("shipping" or "discount" or "rewards"))
        {
            throw new ArgumentException("Phase 1 supports shipping, discount and rewards.");
        }

        if (provider is not ("copilot" or "fixture"))
        {
            throw new ArgumentException("Provider must be copilot or fixture.");
        }

        repositoryRoot = RunFiles.NormalizeDirectory(repositoryRoot);
        var briefPath = RunFiles.Under(repositoryRoot, $"evals/golden/dev/pr/{task}.json");
        var briefText = await System.IO.File.ReadAllTextAsync(briefPath, cancellationToken);
        var brief = ContractJson.Read<TaskBrief>(briefText);
        var source = task switch { "shipping" => "Shipping", "discount" => "Discounts", _ => "Rewards" };
        string[] allowed = [$"Lab/{source}.cs", "Lab.Tests/CandidateTests.cs"];
        if (!brief.Scope.In.SequenceEqual(allowed) || brief.ProjectId != "lab" || brief.Id != task ||
            !brief.ApprovalsRequired.SequenceEqual(["edit_and_test_lab"]))
        {
            throw new ContractException("The built-in lab task scope or approvals have changed.");
        }

        var runId = $"{task}-{DateTimeOffset.UtcNow:yyyyMMddHHmmss}-{Guid.NewGuid():N}";
        var root = RunFiles.Under(repositoryRoot, $".workforce/runs/{runId}");
        System.IO.Directory.CreateDirectory(root);
        var fingerprint = await ExecutionFingerprint.CaptureAsync(repositoryRoot, cancellationToken);
        var manifest = new RunManifest(2, runId, task, repositoryRoot, brief with { Id = runId }, provider,
            model, reasoning, RunFiles.Hash(briefText), DateTimeOffset.UtcNow, fingerprint);
        var mission = new Mission(manifest, root);
        await RunFiles.WriteJsonAsync(mission.File("run.json"), manifest, cancellationToken);
        await LabWorkspace.CreateAsync(mission, cancellationToken);
        await RunFiles.WriteJsonAsync(mission.File("usage.json"), new UsageLedger(0, 0, 0, true), cancellationToken);
        return mission;
    }

    public static async Task<Mission> LoadAsync(string repositoryRoot, string runId, CancellationToken cancellationToken = default)
    {
        var root = RunFiles.Under(repositoryRoot, $".workforce/runs/{RunFiles.Identifier(runId)}");
        var manifest = await RunFiles.ReadJsonAsync<RunManifest>(RunFiles.Under(root, "run.json"), cancellationToken);
        if (manifest.Version != 2 || manifest.RunId != runId ||
            !string.Equals(RunFiles.NormalizeDirectory(repositoryRoot), RunFiles.NormalizeDirectory(manifest.RepositoryRoot),
                OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal))
        {
            throw new InvalidOperationException("Run version, identity or repository does not match.");
        }

        ContractJson.Validate(manifest.Brief);
        var briefText = await System.IO.File.ReadAllTextAsync(
            RunFiles.Under(repositoryRoot, $"evals/golden/dev/pr/{manifest.TaskName}.json"), cancellationToken);
        if (RunFiles.Hash(briefText) != manifest.DefinitionHash)
        {
            throw new InvalidOperationException("Task definition changed since the checkpoint. Start a new run.");
        }

        var canonical = ContractJson.Read<TaskBrief>(briefText) with { Id = runId };
        if (ContractJson.Serialize(canonical) != ContractJson.Serialize(manifest.Brief) ||
            manifest.Provider is not ("copilot" or "fixture") ||
            manifest.Reasoning is not ("low" or "medium" or "high" or "xhigh" or "max"))
        {
            throw new InvalidOperationException("Saved mission brief or execution configuration does not match the canonical task.");
        }

        return new Mission(manifest, root);
    }
}
