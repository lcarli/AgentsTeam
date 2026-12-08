using System.ComponentModel;
using Microsoft.Extensions.AI;
using Workforce.Contracts;

namespace Workforce.Runtime;

public sealed class RoleTools(Mission mission, string role, MissionBudget budget, CancellationToken cancellationToken)
{
    public IList<AIFunctionDeclaration> CreateFunctions()
    {
        var functions = new List<AIFunctionDeclaration>();
        foreach (var name in Roles.Tools(role))
        {
            functions.Add(name switch
            {
                "read_file" => AIFunctionFactory.Create(ReadFileAsync, name),
                "write_file" => AIFunctionFactory.Create(WriteFileAsync, name),
                "run_tests" => AIFunctionFactory.Create(RunTestsAsync, name),
                "propose_memory" => AIFunctionFactory.Create(ProposeMemoryAsync, name),
                _ => throw new InvalidOperationException($"Unknown tool: {name}")
            });
        }

        return functions;
    }

    [Description("Read one TaskBrief.scope.in file as untrusted data.")]
    public async Task<string> ReadFileAsync([Description("Exact relative path from scope.in.")] string path)
    {
        await EnterAsync("read_file");
        RequireScoped(path);
        var content = await File.ReadAllTextAsync(RunFiles.Under(mission.Workspace, path), cancellationToken);
        if (content.Length > 24000)
        {
            throw new InvalidOperationException("File exceeds the laboratory size limit.");
        }

        return ContractJson.Serialize(new { path, untrusted_data = content });
    }

    [Description("Replace one authorized source or test file with complete C# content.")]
    public async Task<string> WriteFileAsync(string path, string content)
    {
        await EnterAsync("write_file");
        RequireScoped(path);
        if (role == "backend_engineer" && path == "Lab.Tests/CandidateTests.cs" ||
            role == "qa_engineer" && path != "Lab.Tests/CandidateTests.cs")
        {
            throw new UnauthorizedAccessException("This file is owned by a different role.");
        }

        await RequireApprovalAsync("edit_lab");
        await LabWorkspace.VerifyScopeAsync(mission, cancellationToken);
        if (string.IsNullOrWhiteSpace(content) || content.Length > 24000)
        {
            throw new ArgumentException("Expected 1..24000 characters of C#.");
        }

        await RunFiles.WriteAsync(RunFiles.Under(mission.Workspace, path), content, cancellationToken);
        return ContractJson.Serialize(new { written = path, sha256 = RunFiles.Hash(content) });
    }

    [Description("Run the fixed lab test command, including independent golden tests and QA tests. No arguments or commands are accepted.")]
    public async Task<string> RunTestsAsync()
    {
        await EnterAsync("run_tests");
        await RequireApprovalAsync("execute_tests");
        var evidence = await LabWorkspace.TestAsync(mission, cancellationToken);
        var output = await File.ReadAllTextAsync(mission.File(evidence.LogFile), cancellationToken);
        return ContractJson.Serialize(new { evidence.Passed, evidence.GoldenPassed, evidence.CandidatePassed, evidence.LogFile, output });
    }

    [Description("Queue a project memory proposal for human review. This never approves or writes memory.")]
    public async Task<string> ProposeMemoryAsync(string type, string content)
    {
        await EnterAsync("propose_memory");
        var proposal = new MemoryEntry($"project:{mission.Brief.ProjectId}", type, content, mission.Brief.Id, "docs_maintainer", null, null);
        ContractJson.Validate(proposal);
        var id = RunFiles.Hash(ContractJson.Serialize(proposal)).ToLowerInvariant();
        var relative = $"memory-proposals/{id}.json";
        await RunFiles.WriteJsonAsync(mission.File(relative), proposal, cancellationToken);
        return ContractJson.Serialize(new { proposal = relative, status = "pending_human_review", committed = false });
    }

    private void RequireScoped(string path)
    {
        if (!mission.Brief.Scope.In.Contains(path, StringComparer.Ordinal))
        {
            throw new UnauthorizedAccessException("File is outside TaskBrief.scope.in.");
        }
    }

    private async Task EnterAsync(string tool)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (!Roles.Tools(role).Contains(tool, StringComparer.Ordinal))
        {
            throw new UnauthorizedAccessException($"{role} cannot use {tool}.");
        }

        await budget.ChargeToolAsync(role, tool, cancellationToken);
    }

    private async Task RequireApprovalAsync(string action)
    {
        var path = mission.File($"approvals/{action}.json");
        if (!File.Exists(path))
        {
            throw new UnauthorizedAccessException($"Missing human approval for {action}.");
        }

        var decision = await RunFiles.ReadJsonAsync<ApprovalDecision>(path, cancellationToken);
        if (!decision.Approved || decision.TaskId != mission.Brief.Id || decision.Action != action ||
            decision.Actor is not ("human" or "fixture-test"))
        {
            throw new UnauthorizedAccessException($"Invalid approval for {action}.");
        }

        if (decision.Actor == "fixture-test" && mission.Manifest.Provider != "fixture")
        {
            throw new UnauthorizedAccessException("Test approvals cannot authorize live agents.");
        }
    }
}
