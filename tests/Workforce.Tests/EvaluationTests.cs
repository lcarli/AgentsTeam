using Workforce.Runtime;

namespace Workforce.Tests;

public sealed class EvaluationTests
{
    [Fact]
    public void GateRequiresTwoOfThreeForEveryTaskNotAggregateSuccess()
    {
        var attempts = GoldenEvaluator.Tasks.SelectMany(task =>
            Enumerable.Range(1, 3).Select(attempt => new GoldenAttempt(task, attempt, $"{task}-{attempt}", task != "rewards" || attempt == 1, null))).ToArray();
        Assert.Contains(GoldenEvaluator.Score(attempts), score => !score.MeetsThreshold);
        Assert.Equal(7, attempts.Count(item => item.Passed));
        var twoOfThree = attempts.Select(item => item with { Passed = item.Attempt < 3 }).ToArray();
        Assert.All(GoldenEvaluator.Score(twoOfThree), score => Assert.True(score.MeetsThreshold));
    }

    [Fact]
    public async Task UnbackedAttemptsCannotPassLiveGate()
    {
        var attempts = GoldenEvaluator.Tasks.SelectMany(task =>
            Enumerable.Range(1, 3).Select(attempt => new GoldenAttempt(task, attempt, $"{task}-{attempt}", true, null))).ToArray();
        var fingerprint = await ExecutionFingerprint.CaptureAsync(TestPaths.Repository, CancellationToken.None);
        var report = await GoldenEvaluator.AssessAsync(TestPaths.Repository, "copilot", "live", "max", fingerprint, attempts);
        Assert.False(report.LiveGatePassed);
        Assert.False(report.ProvenanceVerified);
    }

    [Fact]
    [Trait("Category", "Campaign")]
    public async Task FixtureCampaignPersistsNineDistinctAttemptsAndCannotBeRelabeledLive()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(8));
        string? folder = null;
        string? blockedReportPath = null;
        var report = await GoldenEvaluator.RunAsync(TestPaths.Repository, "fixture", "fixture", "max", message =>
        {
            if (message.StartsWith("Evaluation evidence: ", StringComparison.Ordinal))
            {
                folder = message["Evaluation evidence: ".Length..];
            }
            else if (blockedReportPath is null && message.StartsWith("Starting shipping 1/3: ", StringComparison.Ordinal))
            {
                var runId = message["Starting shipping 1/3: ".Length..];
                blockedReportPath = RunFiles.Under(TestPaths.Repository, $".workforce/runs/{runId}/report.md");
                Directory.CreateDirectory(blockedReportPath);
            }
        }, timeout.Token);
        Assert.True(report.MechanismPassed, string.Join("\n", report.EvidenceErrors.Concat(report.Attempts.Select(item => item.Error))));
        Assert.True(report.ProvenanceVerified);
        Assert.False(report.LiveGatePassed);
        Assert.Equal(9, report.Attempts.Select(item => item.RunId).Distinct().Count());
        Assert.All(report.Tasks, score => Assert.Equal(3, score.Total));
        Assert.NotNull(report.Attempts[0].PublicationWarning);
        Assert.True(report.Attempts[0].Passed);
        Directory.Delete(Assert.IsType<string>(blockedReportPath));
        var persisted = await RunFiles.ReadJsonAsync<GoldenReport>(Path.Combine(Assert.IsType<string>(folder), "report.json"));
        Assert.Equal(report.Attempts, persisted.Attempts);
        Assert.True(persisted.MechanismPassed);
        Assert.False(persisted.LiveGatePassed);
        var first = await Mission.LoadAsync(TestPaths.Repository, report.Attempts[0].RunId, timeout.Token);
        File.Delete(first.File("result.json"));
        var terminalOnly = await GoldenEvaluator.AssessAsync(TestPaths.Repository, "fixture", "fixture", "max", report.Fingerprint, report.Attempts);
        Assert.True(terminalOnly.MechanismPassed, string.Join("\n", terminalOnly.EvidenceErrors));

        var forged = await GoldenEvaluator.AssessAsync(TestPaths.Repository, "copilot", "fixture", "max", report.Fingerprint, report.Attempts);
        Assert.False(forged.LiveGatePassed);
        Assert.False(forged.ProvenanceVerified);
        var duplicated = report.Attempts.ToArray();
        duplicated[3] = duplicated[3] with { RunId = duplicated[0].RunId };
        var duplicateReport = await GoldenEvaluator.AssessAsync(TestPaths.Repository, "fixture", "fixture", "max", report.Fingerprint, duplicated);
        Assert.False(duplicateReport.MechanismPassed);
        Assert.Contains(duplicateReport.EvidenceErrors, error => error.Contains("globally unique", StringComparison.Ordinal));
        var mixed = await GoldenEvaluator.AssessAsync(TestPaths.Repository, "fixture", "fixture", "max",
            report.Fingerprint with { Runtime = "different-binary" }, report.Attempts);
        Assert.False(mixed.ProvenanceVerified);

        var unexecuted = await Mission.CreateAsync(TestPaths.Repository, "shipping", "fixture", "fixture", "max", timeout.Token);
        var fabricatedFailure = report.Attempts.ToArray();
        fabricatedFailure[2] = fabricatedFailure[2] with { RunId = unexecuted.Manifest.RunId, State = "failed", Passed = false, Error = "Unbacked claim" };
        var unbacked = await GoldenEvaluator.AssessAsync(TestPaths.Repository, "fixture", "fixture", "max", report.Fingerprint, fabricatedFailure);
        Assert.False(unbacked.MechanismPassed);
        Assert.False(unbacked.ProvenanceVerified);
        var contradicted = report.Attempts.Select(item => item.Attempt == 3
            ? item with { State = "failed", Passed = false, Error = "Contradicts saved success" } : item).ToArray();
        var contradictory = await GoldenEvaluator.AssessAsync(TestPaths.Repository, "fixture", "fixture", "max", report.Fingerprint, contradicted);
        Assert.False(contradictory.ProvenanceVerified);
    }

    [Fact]
    public async Task InterruptedCampaignRetainsItsStartedRun()
    {
        using var cancellation = new CancellationTokenSource();
        string? folder = null;
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => GoldenEvaluator.RunAsync(
            TestPaths.Repository, "fixture", "fixture", "max", message =>
            {
                if (message.StartsWith("Evaluation evidence: ", StringComparison.Ordinal))
                {
                    folder = message["Evaluation evidence: ".Length..];
                }
                else if (message.StartsWith("Starting ", StringComparison.Ordinal))
                {
                    cancellation.Cancel();
                }
            }, cancellation.Token));
        var saved = await RunFiles.ReadJsonAsync<GoldenReport>(Path.Combine(Assert.IsType<string>(folder), "report.json"));
        Assert.Equal("interrupted", Assert.Single(saved.Attempts).State);
        Assert.False(saved.MechanismPassed);
        Assert.True(File.Exists(RunFiles.Under(TestPaths.Repository, $".workforce/runs/{saved.Attempts[0].RunId}/run.json")));
    }
}
