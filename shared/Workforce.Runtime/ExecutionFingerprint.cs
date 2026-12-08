using Workforce.Contracts;

namespace Workforce.Runtime;

public sealed record ExecutionFingerprint(string Runtime, string Inputs)
{
    public static async Task<ExecutionFingerprint> CaptureAsync(string repository, CancellationToken cancellationToken)
    {
        var assemblies = new[]
        {
            typeof(Mission).Assembly, typeof(TaskBrief).Assembly,
            typeof(Microsoft.Agents.AI.Workflows.Workflow).Assembly,
            typeof(Microsoft.Copilot.CopilotClient).Assembly
        };
        var runtime = RunFiles.Hash(string.Join("\n", assemblies.Select(assembly =>
            $"{assembly.GetName().Name}:{assembly.ManifestModule.ModuleVersionId}")));
        var files = new SortedDictionary<string, string>(StringComparer.Ordinal);
        foreach (var directory in new[] { "contracts/v1", "teams/dev", "projects/lab", "evals/golden/dev/pr", "infra/lab" })
        {
            foreach (var file in LabWorkspace.EnumerateSources(RunFiles.Under(repository, directory)))
            {
                files[Path.GetRelativePath(repository, file).Replace('\\', '/')] =
                    RunFiles.Hash(await File.ReadAllTextAsync(file, cancellationToken));
            }
        }

        foreach (var name in new[] { "global.json", "Directory.Build.props" })
        {
            files[name] = RunFiles.Hash(await File.ReadAllTextAsync(RunFiles.Under(repository, name), cancellationToken));
        }

        return new ExecutionFingerprint(runtime, RunFiles.Hash(ContractJson.Serialize(files)));
    }

    public static async Task RequireMatchAsync(Mission mission, CancellationToken cancellationToken)
    {
        if (mission.Manifest.Fingerprint != await CaptureAsync(mission.Manifest.RepositoryRoot, cancellationToken))
        {
            throw new InvalidOperationException("Runtime, prompts, memory or evaluation inputs changed; start a new mission.");
        }
    }
}
