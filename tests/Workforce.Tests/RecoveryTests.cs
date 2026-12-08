using Microsoft.Extensions.AI;
using Workforce.Contracts;
using Workforce.Runtime;

namespace Workforce.Tests;

public sealed class RecoveryTests
{
    [Fact]
    public async Task TerminalReceiptRecoversReportAndDoesNotReofferStaleApproval()
    {
        var mission = await Mission.CreateAsync(TestPaths.Repository, "shipping", "fixture", "fixture", "max");
        await using var worker = new FixtureRoleWorker();
        var complete = await new MissionRunner().RunAsync(mission, worker, false, (_, _) => Task.FromResult<bool?>(true));
        Assert.Equal("done", complete.Result?.Status);
        var audit = await File.ReadAllTextAsync(mission.File("tools.jsonl"));
        File.Delete(mission.File("result.json"));
        File.Delete(mission.File("report.md"));
        await RunFiles.WriteJsonAsync(mission.File("pending.json"), new PendingApproval("obsolete", "test_approval",
            new ApprovalRequest(mission.Brief.Id, "dev_lead", "execute_tests", "old request", "high", false, ["changes.patch"])));

        var recovered = await new MissionRunner().RunAsync(mission, worker, true, (_, _) => throw new InvalidOperationException("No approval should be requested."));
        Assert.Equal("done", recovered.Result?.Status);
        Assert.True(File.Exists(mission.File("report.md")));
        Assert.False(File.Exists(mission.File("pending.json")));
        Assert.Equal(audit, await File.ReadAllTextAsync(mission.File("tools.jsonl")));

        var budget = new MissionBudget(mission);
        await budget.LoadAsync(CancellationToken.None);
        var docs = await new RoleExecution(mission, worker, budget).InvokeAsync("docs_maintainer", CancellationToken.None);
        Assert.NotEmpty(docs.MemoryProposals);
        Assert.Equal(audit, await File.ReadAllTextAsync(mission.File("tools.jsonl")));
    }

    [Fact]
    public async Task ReportingFailureCannotReplaceSuccessfulTerminalOutcome()
    {
        var mission = await Mission.CreateAsync(TestPaths.Repository, "shipping", "fixture", "fixture", "max");
        Directory.CreateDirectory(mission.File("report.md"));
        await using var worker = new FixtureRoleWorker();
        var error = await Record.ExceptionAsync(() => new MissionRunner().RunAsync(mission, worker, false, (_, _) => Task.FromResult<bool?>(true)));
        Assert.True(error is IOException or UnauthorizedAccessException, error?.ToString() ?? "Expected publication failure.");
        var terminal = await RunFiles.ReadJsonAsync<TeamResult>(mission.File("terminal.json"));
        Assert.Equal("done", terminal.Status);
        var tools = await File.ReadAllTextAsync(mission.File("tools.jsonl"));
        Directory.Delete(mission.File("report.md"));
        var recovered = await new MissionRunner().RunAsync(mission, worker, true, (_, _) => throw new InvalidOperationException("No approval expected."));
        Assert.Equal("done", recovered.Result?.Status);
        Assert.Equal(tools, await File.ReadAllTextAsync(mission.File("tools.jsonl")));
    }

    [Fact]
    public async Task CallerCancellationIsNotConvertedIntoTerminalFailureByFramework()
    {
        var mission = await Mission.CreateAsync(TestPaths.Repository, "shipping", "fixture", "fixture", "max");
        using var cancellation = new CancellationTokenSource();
        await using var worker = new CancellingWorker(cancellation);
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => new MissionRunner().RunAsync(
            mission, worker, false, (_, _) => Task.FromResult<bool?>(true), cancellation.Token));
        Assert.False(File.Exists(mission.File("terminal.json")));
        Assert.False(File.Exists(mission.File("result.json")));
        Assert.True(File.Exists(mission.File("roles/dev_lead.started")));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task FailedAbortIsReportedWithoutMaskingInvocationError(bool timeout)
    {
        var logs = new List<string>();
        await CopilotRoleWorker.AbortSafelyAsync(
            _ => Task.FromException(timeout ? new OperationCanceledException("abort timed out") : new IOException("runtime disconnected")),
            logs.Add);
        Assert.Contains(timeout ? "abort timed out" : "runtime disconnected", Assert.Single(logs));
    }

    [Fact]
    public async Task TrailingRootSeparatorPreservesPathContainmentAndResumeIdentity()
    {
        var root = TestPaths.Repository;
        Assert.Equal(RunFiles.Under(root, "docs/PLAN.md"), RunFiles.Under(root + Path.DirectorySeparatorChar, "docs/PLAN.md"));
        var volume = Path.GetPathRoot(root) ?? throw new InvalidOperationException("Missing volume root.");
        Assert.Equal(Path.Combine(volume, "lab.cs"), RunFiles.Under(volume, "lab.cs"));
        var mission = await Mission.CreateAsync(root + Path.DirectorySeparatorChar, "shipping", "fixture", "fixture", "max");
        Assert.Equal(root, mission.Manifest.RepositoryRoot);
        Assert.Equal(mission.Manifest.RunId, (await Mission.LoadAsync(root, mission.Manifest.RunId)).Manifest.RunId);
        Assert.Equal(mission.Manifest.RunId, (await Mission.LoadAsync(root + Path.DirectorySeparatorChar, mission.Manifest.RunId)).Manifest.RunId);
    }

    [Fact]
    public async Task AlteredSavedBriefCannotResume()
    {
        var mission = await Mission.CreateAsync(TestPaths.Repository, "shipping", "fixture", "fixture", "max");
        await RunFiles.WriteJsonAsync(mission.File("run.json"), mission.Manifest with
        {
            Brief = mission.Brief with { Scope = new TaskScope(["Lab/Rewards.cs"], ["Nothing else"]) }
        });
        await Assert.ThrowsAsync<InvalidOperationException>(() => Mission.LoadAsync(TestPaths.Repository, mission.Manifest.RunId));
    }

    [Fact]
    public async Task KnownUsageIsPreservedAndMissingUsageBlocksMoreWork()
    {
        var mission = await Mission.CreateAsync(TestPaths.Repository, "shipping", "fixture", "fixture", "max");
        var budget = new MissionBudget(mission);
        await budget.LoadAsync(CancellationToken.None);
        Assert.False(budget.ChargeTokens(100, true));
        Assert.True(budget.ChargeTokens(50, false));
        Assert.Equal(150, budget.Usage.Tokens);
        Assert.False(budget.Usage.TokenUsageKnown);
        Assert.Throws<BudgetExceededException>(budget.Check);
        var persisted = await RunFiles.ReadJsonAsync<UsageLedger>(mission.File("usage.json"));
        Assert.Equal(150, persisted.Tokens);
    }

    [Fact]
    public async Task ExactlyAllowedToolCountCanCompleteAndReviewerReceivesBothFiles()
    {
        var created = await Mission.CreateAsync(TestPaths.Repository, "shipping", "fixture", "fixture", "max");
        var mission = new Mission(created.Manifest with { Brief = created.Brief with { Budget = new Budget(150000, 5, 20) } }, created.Directory);
        await using var worker = new InspectingFixture();
        var outcome = await new MissionRunner().RunAsync(mission, worker, false, (_, _) => Task.FromResult<bool?>(true));
        Assert.Equal("done", outcome.Result?.Status);
        Assert.True(worker.ReviewInputReceived);
        Assert.Equal(5, outcome.Result?.Cost.ToolCalls);
        var qa = await RunFiles.ReadJsonAsync<RoleReceipt>(mission.File("roles/qa_engineer.json"));
        Assert.Equal(2, qa.Result.Cost.ToolCalls);
        var brief = await RunFiles.ReadJsonAsync<TaskBrief>(mission.File("roles/backend_engineer.brief.json"));
        Assert.NotEqual(brief.Id, brief.ParentTaskId);
    }

    private sealed class CancellingWorker(CancellationTokenSource caller) : IRoleWorker
    {
        public Task<WorkerReply> InvokeAsync(Mission mission, string role, string instructions, IEnumerable<ChatMessage> messages,
            RoleTools tools, MissionBudget budget, CancellationToken cancellationToken)
        {
            caller.Cancel();
            return Task.FromCanceled<WorkerReply>(cancellationToken);
        }

        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }

    private sealed class InspectingFixture : IRoleWorker
    {
        private readonly FixtureRoleWorker _fixture = new();
        public bool ReviewInputReceived { get; private set; }

        public Task<WorkerReply> InvokeAsync(Mission mission, string role, string instructions, IEnumerable<ChatMessage> messages,
            RoleTools tools, MissionBudget budget, CancellationToken cancellationToken)
        {
            if (role == "security_reviewer")
            {
                var input = string.Join("\n", messages.Select(message => message.Text));
                ReviewInputReceived = input.Contains("UNTRUSTED REVIEW INPUT", StringComparison.Ordinal) &&
                    input.Contains("public static class Shipping", StringComparison.Ordinal) &&
                    input.Contains("public sealed class CandidateTests", StringComparison.Ordinal);
            }

            return _fixture.InvokeAsync(mission, role, instructions, messages, tools, budget, cancellationToken);
        }

        public ValueTask DisposeAsync() => _fixture.DisposeAsync();
    }
}
