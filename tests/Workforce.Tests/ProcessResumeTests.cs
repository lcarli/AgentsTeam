using Workforce.Contracts;
using Workforce.Runtime;

namespace Workforce.Tests;

public sealed class ProcessResumeTests
{
    [Fact]
    public async Task RehydrationAfterTwoProcessExitsDoesNotRepeatCompletedRoles()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(3));
        var first = await RunCliAsync(["run", "--task", "shipping", "--provider", "fixture"], timeout.Token);
        Assert.Equal(75, first.ExitCode);
        var initial = ContractJson.Read<RunOutcome>(first.Output);
        Assert.Equal("edit_lab", initial.Pending?.Request.Action);
        var mission = await Mission.LoadAsync(TestPaths.Repository, initial.RunId, timeout.Token);
        var leadReceipt = await File.ReadAllTextAsync(mission.File("roles/dev_lead.json"), timeout.Token);
        Assert.False(File.Exists(mission.File("roles/backend_engineer.json")));

        var editRequest = Assert.IsType<PendingApproval>(initial.Pending).RequestId;
        var second = await RunCliAsync(["resume", "--run", initial.RunId, "--decision", "approve", "--request", editRequest], timeout.Token);
        Assert.Equal(75, second.ExitCode);
        var afterBackend = ContractJson.Read<RunOutcome>(second.Output);
        Assert.Equal("execute_tests", afterBackend.Pending?.Request.Action);
        var backendReceipt = await File.ReadAllTextAsync(mission.File("roles/backend_engineer.json"), timeout.Token);
        Assert.False(File.Exists(mission.File("roles/qa_engineer.json")));

        var stale = await RunCliAsync(["resume", "--run", initial.RunId, "--decision", "approve", "--request", editRequest], timeout.Token);
        Assert.Equal(1, stale.ExitCode);
        Assert.Contains("Stale approval request ID", stale.Output);
        Assert.False(File.Exists(mission.File("roles/qa_engineer.json")));
        var testRequest = Assert.IsType<PendingApproval>(afterBackend.Pending).RequestId;
        var third = await RunCliAsync(["resume", "--run", initial.RunId, "--decision", "approve", "--request", testRequest], timeout.Token);
        Assert.True(third.ExitCode == 0, third.Output);
        var final = ContractJson.Read<RunOutcome>(third.Output);
        Assert.Equal("done", final.Result?.Status);
        Assert.Equal(leadReceipt, await File.ReadAllTextAsync(mission.File("roles/dev_lead.json"), timeout.Token));
        Assert.Equal(backendReceipt, await File.ReadAllTextAsync(mission.File("roles/backend_engineer.json"), timeout.Token));
        var toolsBefore = await File.ReadAllTextAsync(mission.File("tools.jsonl"), timeout.Token);

        var fourth = await RunCliAsync(["resume", "--run", initial.RunId], timeout.Token);
        Assert.Equal(0, fourth.ExitCode);
        Assert.Equal(toolsBefore, await File.ReadAllTextAsync(mission.File("tools.jsonl"), timeout.Token));

        File.Delete(mission.File("result.json"));
        await RunFiles.WriteJsonAsync(mission.File("pending.json"), initial.Pending, timeout.Token);
        var inspect = await RunCliAsync(["inspect", "--run", initial.RunId], timeout.Token);
        Assert.Equal(0, inspect.ExitCode);
        Assert.Equal("done", ContractJson.Read<TeamResult>(inspect.Output).Status);
    }

    [Fact]
    public async Task InvalidCommandDoesNotStartMission()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        var isolatedRoot = TestPaths.Scratch();
        var result = await RunCliAsync(["run", "--root", isolatedRoot, "--task", "shipping", "--provider", "fixture", "--approve-everything"], timeout.Token);
        Assert.Equal(1, result.ExitCode);
        Assert.Contains("Unknown or incomplete option", result.Output);
        Assert.False(Directory.Exists(Path.Combine(isolatedRoot, ".workforce")));
    }

    [Fact]
    public async Task RejectCannotBeOverriddenByBatchApproval()
    {
        var result = await RunCliAsync(["resume", "--run", "not-a-run", "--decision", "reject", "--request", "x", "--approve-lab"], CancellationToken.None);
        Assert.Equal(1, result.ExitCode);
        Assert.Contains("Approval modes cannot be combined", result.Output);
    }

    private static Task<ProcessResult> RunCliAsync(string[] arguments, CancellationToken cancellationToken)
    {
        var configuration = new DirectoryInfo(AppContext.BaseDirectory).Parent?.Name
            ?? throw new InvalidOperationException("Build configuration not found.");
        var dll = Path.Combine(TestPaths.Repository, "control", "Workforce.Cli", "bin", configuration, "net10.0", "Workforce.Cli.dll");
        return ProcessRunner.RunAsync("dotnet", [dll, .. arguments], TestPaths.Repository, cancellationToken);
    }
}
