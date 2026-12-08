using Workforce.Contracts;

namespace Workforce.Runtime;

public sealed record GoldenAttempt(string Task, int Attempt, string RunId, bool Passed, string? Error,
    string State = "completed", string CampaignId = "", string? PublicationWarning = null);
public sealed record GoldenAttemptEvidence(GoldenAttempt Attempt, DateTimeOffset StartedAt, DateTimeOffset? FinishedAt);
public sealed record GoldenTaskScore(string Task, int Passed, int Total, bool MeetsThreshold);
public sealed record GoldenReport(
    DateTimeOffset CreatedAt, string Provider, string Model, string Reasoning, ExecutionFingerprint Fingerprint,
    GoldenTaskScore[] Tasks, GoldenAttempt[] Attempts, bool MechanismPassed, bool LiveGatePassed,
    bool ProvenanceVerified, string[] EvidenceErrors);

public static class GoldenEvaluator
{
    public static readonly string[] Tasks = ["shipping", "discount", "rewards"];

    public static GoldenTaskScore[] Score(GoldenAttempt[] attempts) =>
        Tasks.Select(task =>
        {
            var group = attempts.Where(item => item.Task == task).ToArray();
            var count = group.Count(item => item.Passed && item.State == "completed");
            var validAttempts = group.Length == 3 && group.Select(item => item.Attempt).Order().SequenceEqual([1, 2, 3]) &&
                group.Select(item => item.RunId).Distinct(StringComparer.Ordinal).Count() == 3;
            return new GoldenTaskScore(task, count, group.Length, validAttempts && count >= 2);
        }).ToArray();

    public static async Task<GoldenReport> AssessAsync(
        string repository, string provider, string model, string reasoning, ExecutionFingerprint fingerprint,
        GoldenAttempt[] attempts, CancellationToken cancellationToken = default)
    {
        var errors = new List<string>();
        if (attempts.Select(item => item.RunId).Distinct(StringComparer.Ordinal).Count() != attempts.Length)
        {
            errors.Add("Run IDs must be globally unique, including across tasks.");
        }

        if (attempts.Select(item => item.CampaignId).Distinct(StringComparer.Ordinal).Count() > 1)
        {
            errors.Add("All attempts must belong to the same campaign.");
        }

        foreach (var attempt in attempts)
        {
            try
            {
                RunFiles.Identifier(attempt.CampaignId);
                var folder = RunFiles.Under(repository, $".workforce/runs/{RunFiles.Identifier(attempt.RunId)}");
                var manifest = await RunFiles.ReadJsonAsync<RunManifest>(RunFiles.Under(folder, "run.json"), cancellationToken);
                if (manifest.Version != 2 || manifest.RunId != attempt.RunId || manifest.Brief.Id != attempt.RunId ||
                    manifest.TaskName != attempt.Task || manifest.Provider != provider ||
                    manifest.Model != model || manifest.Reasoning != reasoning || manifest.Fingerprint != fingerprint)
                {
                    errors.Add($"{attempt.RunId}: saved task/provider/model/effort/fingerprint does not match the campaign.");
                }

                var journal = await RunFiles.ReadJsonAsync<GoldenAttemptEvidence>(RunFiles.Under(folder, "evaluation-attempt.json"), cancellationToken);
                if (journal.Attempt != attempt || journal.FinishedAt is null || journal.FinishedAt < journal.StartedAt)
                {
                    errors.Add($"{attempt.RunId}: persisted attempt evidence does not match the campaign slot or is unfinished.");
                }

                var resultPath = RunFiles.Under(folder, "result.json");
                if (!File.Exists(resultPath))
                {
                    resultPath = RunFiles.Under(folder, "terminal.json");
                }

                if (File.Exists(resultPath))
                {
                    var result = await RunFiles.ReadJsonAsync<TeamResult>(resultPath, cancellationToken);
                    if (attempt.State != "completed" || result.TaskId != attempt.RunId || (result.Status == "done") != attempt.Passed)
                    {
                        errors.Add($"{attempt.RunId}: recorded outcome does not match the saved result.");
                    }
                }
                else if (attempt.State is not ("failed" or "interrupted") || attempt.Passed ||
                    string.IsNullOrWhiteSpace(attempt.Error) || !File.Exists(RunFiles.Under(folder, "roles/dev_lead.started")))
                {
                    errors.Add($"{attempt.RunId}: attempt has no result or persisted invocation/failure evidence.");
                }
            }
            catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or ContractException or System.Text.Json.JsonException or ArgumentException)
            {
                errors.Add($"{attempt.RunId}: {exception.Message}");
            }
        }

        var scores = Score(attempts);
        var provenanceVerified = errors.Count == 0;
        var mechanismPassed = attempts.Length == 9 && scores.All(score => score.MeetsThreshold) && provenanceVerified;
        return new GoldenReport(DateTimeOffset.UtcNow, provider, model, reasoning, fingerprint, scores, attempts,
            mechanismPassed, mechanismPassed && provider == "copilot", provenanceVerified, [.. errors]);
    }

    public static async Task<GoldenReport> RunAsync(string repository, string provider, string model, string reasoning,
        Action<string> progress, CancellationToken cancellationToken)
    {
        if (provider is not ("copilot" or "fixture"))
        {
            throw new ArgumentException("Provider must be copilot or fixture.");
        }

        var attempts = new List<GoldenAttempt>();
        var fingerprint = await ExecutionFingerprint.CaptureAsync(repository, cancellationToken);
        await using IRoleWorker worker = provider == "copilot" ? new CopilotRoleWorker() : new FixtureRoleWorker();
        var campaignId = $"{DateTimeOffset.UtcNow:yyyyMMddHHmmss}-{Guid.NewGuid():N}";
        var reportDirectory = RunFiles.Under(repository, $".workforce/evals/{campaignId}");
        Directory.CreateDirectory(reportDirectory);
        progress($"Evaluation evidence: {reportDirectory}");
        async Task<GoldenReport> SaveAsync()
        {
            var saved = await AssessAsync(repository, provider, model, reasoning, fingerprint, [.. attempts], CancellationToken.None);
            await RunFiles.WriteJsonAsync(Path.Combine(reportDirectory, "report.json"), saved, CancellationToken.None);
            return saved;
        }

        foreach (var task in Tasks)
        {
            for (var repetition = 1; repetition <= 3; repetition++)
            {
                var mission = await Mission.CreateAsync(repository, task, provider, model, reasoning, cancellationToken);
                var index = attempts.Count;
                var startedAt = DateTimeOffset.UtcNow;
                attempts.Add(new GoldenAttempt(task, repetition, mission.Manifest.RunId, false, null, "started", campaignId));
                await RunFiles.WriteJsonAsync(mission.File("evaluation-attempt.json"),
                    new GoldenAttemptEvidence(attempts[index], startedAt, null), cancellationToken);
                await SaveAsync();
                try
                {
                    progress($"Starting {task} {repetition}/3: {mission.Manifest.RunId}");
                    var outcome = await new MissionRunner().RunAsync(mission, worker, false,
                        (pending, _) => Task.FromResult<bool?>(pending.Request.Action is "edit_lab" or "execute_tests" ? true : null),
                        cancellationToken);
                    attempts[index] = Complete(attempts[index], outcome.Result);
                    progress($"Finished {task} {repetition}/3: {(attempts[index].Passed ? "PASS" : "FAIL")}");
                }
                catch (Exception exception)
                {
                    if (exception is not OperationCanceledException && File.Exists(mission.File("terminal.json")))
                    {
                        var terminal = await RunFiles.ReadJsonAsync<TeamResult>(mission.File("terminal.json"), CancellationToken.None);
                        attempts[index] = Complete(attempts[index], terminal) with { PublicationWarning = exception.ToString() };
                        progress($"Finished {task} {repetition}/3: {(attempts[index].Passed ? "PASS" : "FAIL")}; report publication pending: {exception.Message}");
                    }
                    else
                    {
                        attempts[index] = attempts[index] with
                        {
                            State = exception is OperationCanceledException ? "interrupted" : "failed",
                            Error = exception.ToString()
                        };
                        progress($"Interrupted {task} {repetition}/3: {exception.Message}");
                        if (exception is OperationCanceledException)
                        {
                            throw;
                        }
                    }
                }
                finally
                {
                    await RunFiles.WriteJsonAsync(mission.File("evaluation-attempt.json"),
                        new GoldenAttemptEvidence(attempts[index], startedAt, DateTimeOffset.UtcNow), CancellationToken.None);
                    await SaveAsync();
                }
            }
        }

        return await SaveAsync();
    }

    private static GoldenAttempt Complete(GoldenAttempt attempt, TeamResult? result) => attempt with
    {
        State = "completed",
        Passed = result?.Status == "done",
        Error = result?.Status == "done" ? null : string.Join("; ", result?.OpenQuestions ?? ["Mission did not complete."])
    };
}
