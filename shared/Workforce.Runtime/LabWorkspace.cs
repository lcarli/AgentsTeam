using System.Text.Json;
using System.Xml.Linq;
using Workforce.Contracts;

namespace Workforce.Runtime;

public static class LabWorkspace
{
    public static async Task CreateAsync(Mission mission, CancellationToken cancellationToken)
    {
        var template = RunFiles.Under(mission.Manifest.RepositoryRoot, "infra/lab");
        foreach (var source in EnumerateSources(template))
        {
            var relative = Path.GetRelativePath(template, source);
            var destination = RunFiles.Under(mission.Workspace, relative);
            await RunFiles.WriteAsync(destination, await File.ReadAllTextAsync(source, cancellationToken), cancellationToken);
        }

        await ProcessRunner.RequireAsync("git", ["init", "-q", "-b", "main"], mission.Workspace, cancellationToken);
        await ProcessRunner.RequireAsync("git", ["add", "."], mission.Workspace, cancellationToken);
        await ProcessRunner.RequireAsync("git",
            ["-c", "user.name=AI Workforce Lab", "-c", "user.email=lab@localhost", "-c", "commit.gpgsign=false",
             "commit", "-qm", "Initialize disposable laboratory\n\nCo-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"],
            mission.Workspace, cancellationToken);
        await ProcessRunner.RequireAsync("git", ["switch", "-q", "-c", $"mission/{mission.Manifest.RunId}"], mission.Workspace, cancellationToken);
        var hashes = await SnapshotAsync(mission.Workspace, cancellationToken);
        await RunFiles.WriteJsonAsync(mission.File("baseline.json"), hashes, cancellationToken);
    }

    public static IEnumerable<string> EnumerateSources(string root)
    {
        RunFiles.RejectLinks(root);
        foreach (var entry in Directory.EnumerateFileSystemEntries(root).Order(StringComparer.Ordinal))
        {
            RunFiles.RejectLinks(entry);
            if (Directory.Exists(entry))
            {
                if (Path.GetFileName(entry) is not ("bin" or "obj" or ".git" or "TestResults"))
                {
                    foreach (var file in EnumerateSources(entry))
                    {
                        yield return file;
                    }
                }
            }
            else
            {
                yield return entry;
            }
        }
    }

    public static async Task<Dictionary<string, string>> SnapshotAsync(string root, CancellationToken cancellationToken)
    {
        var hashes = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var file in EnumerateSources(root))
        {
            hashes[Path.GetRelativePath(root, file).Replace('\\', '/')] = RunFiles.Hash(await File.ReadAllTextAsync(file, cancellationToken));
        }

        return hashes;
    }

    public static async Task<string> SourceHashAsync(Mission mission, CancellationToken cancellationToken) =>
        RunFiles.Hash(JsonSerializer.Serialize(await SnapshotAsync(mission.Workspace, cancellationToken)));

    public static async Task<string[]> VerifyScopeAsync(Mission mission, CancellationToken cancellationToken)
    {
        var baseline = await RunFiles.ReadJsonAsync<Dictionary<string, string>>(mission.File("baseline.json"), cancellationToken);
        var current = await SnapshotAsync(mission.Workspace, cancellationToken);
        var changed = baseline.Keys.Union(current.Keys, StringComparer.Ordinal)
            .Where(path => baseline.GetValueOrDefault(path) != current.GetValueOrDefault(path)).ToArray();
        var illegal = changed.Except(mission.Brief.Scope.In, StringComparer.Ordinal).ToArray();
        if (illegal.Length != 0)
        {
            throw new UnauthorizedAccessException($"Out-of-scope changes: {string.Join(", ", illegal)}");
        }

        var branch = (await ProcessRunner.RequireAsync("git", ["branch", "--show-current"], mission.Workspace, cancellationToken)).Trim();
        if (branch != $"mission/{mission.Manifest.RunId}")
        {
            throw new UnauthorizedAccessException("Writes and tests require the mission branch.");
        }

        return changed;
    }

    public static async Task<TestEvidence> TestAsync(Mission mission, CancellationToken cancellationToken)
    {
        await VerifyScopeAsync(mission, cancellationToken);
        var hash = await SourceHashAsync(mission, cancellationToken);
        var attempt = Guid.NewGuid().ToString("N");
        var results = mission.File($"tests/{attempt}");
        Directory.CreateDirectory(results);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(TimeSpan.FromMinutes(3));
        var golden = 0;
        var candidate = 0;
        var failed = 0;
        var commandsSucceeded = true;
        var output = new System.Text.StringBuilder();
        foreach (var suite in new[] { "Lab.GoldenTests", "Lab.Tests" })
        {
            var suiteResults = Path.Combine(results, suite);
            var command = await ProcessRunner.RunAsync("dotnet",
                ["test", $"{suite}/{suite}.csproj", "--no-restore", "--verbosity", "minimal",
                 "--filter", suite == "Lab.GoldenTests" ? $"Feature={mission.Manifest.TaskName}" : "FullyQualifiedName~Lab.Tests.CandidateTests",
                 "--logger", "trx;LogFileName=results.trx", "--results-directory", suiteResults],
                mission.Workspace, timeout.Token);
            output.AppendLine(command.Output);
            commandsSucceeded &= command.ExitCode == 0;
            var trx = Path.Combine(suiteResults, "results.trx");
            if (!File.Exists(trx))
            {
                commandsSucceeded = false;
                continue;
            }

            var xml = XDocument.Load(trx);
            var ns = xml.Root?.Name.Namespace ?? XNamespace.None;
            foreach (var test in xml.Descendants(ns + "UnitTestResult"))
            {
                var name = (string?)test.Attribute("testName") ?? "";
                if ((string?)test.Attribute("outcome") != "Passed")
                {
                    failed++;
                }
                else if (suite == "Lab.GoldenTests" && name.StartsWith("Lab.Tests.GoldenTests.", StringComparison.Ordinal))
                {
                    golden++;
                }
                else if (suite == "Lab.Tests" && name.StartsWith("Lab.Tests.CandidateTests.", StringComparison.Ordinal))
                {
                    candidate++;
                }
            }
        }

        var log = Path.Combine(results, "output.log");
        await RunFiles.WriteAsync(log, output.ToString(), cancellationToken);
        var minimumGolden = mission.Manifest.TaskName switch { "shipping" => 6, "discount" => 10, _ => 10 };
        await VerifyScopeAsync(mission, cancellationToken);
        var sameSources = hash == await SourceHashAsync(mission, cancellationToken);
        var evidence = new TestEvidence(commandsSucceeded && failed == 0 && golden == minimumGolden && candidate >= 2 && sameSources,
            golden, candidate, hash, Path.GetRelativePath(mission.Directory, log).Replace('\\', '/'));
        await RunFiles.WriteJsonAsync(mission.File("tests/latest.json"), evidence, cancellationToken);
        return evidence;
    }

    public static async Task RestoreAsync(Mission mission, CancellationToken cancellationToken)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(TimeSpan.FromMinutes(3));
        await ProcessRunner.RequireAsync("dotnet", ["restore", "Lab.Tests/Lab.Tests.csproj", "--locked-mode", "--verbosity", "quiet"],
            mission.Workspace, timeout.Token);
        await ProcessRunner.RequireAsync("dotnet", ["restore", "Lab.GoldenTests/Lab.GoldenTests.csproj", "--locked-mode", "--verbosity", "quiet"],
            mission.Workspace, timeout.Token);
    }
}
