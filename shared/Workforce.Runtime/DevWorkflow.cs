using Microsoft.Agents.AI.Workflows;
using Workforce.Contracts;

namespace Workforce.Runtime;

public static class DevWorkflow
{
    public static RequestPort EditPort() => RequestPort.Create<ApprovalRequest, ApprovalDecision>("edit_approval");
    public static RequestPort TestPort() => RequestPort.Create<ApprovalRequest, ApprovalDecision>("test_approval");

    public static Workflow Build(Mission mission, RoleExecution execution)
    {
        var lead = new LeadExecutor(mission, execution);
        var edit = EditPort();
        var backend = new BackendExecutor(mission, execution);
        var test = TestPort();
        var qa = new QaExecutor(mission, execution);
        var security = new SpecialistExecutor("security_reviewer", execution);
        var docs = new SpecialistExecutor("docs_maintainer", execution);
        var finalize = new FinalExecutor(execution);
        return new WorkflowBuilder(lead)
            .AddEdge(lead, edit)
            .AddEdge(edit, backend)
            .AddEdge(backend, test)
            .AddEdge(test, qa)
            .AddEdge(qa, security)
            .AddEdge(security, docs)
            .AddEdge(docs, finalize)
            .WithOutputFrom(lead, backend, qa, security, docs, finalize)
            .Build();
    }

    private static async Task<bool> AcceptAsync(Mission mission, ApprovalDecision decision, string action, RoleExecution execution,
        IWorkflowContext context, CancellationToken cancellationToken)
    {
        if (decision.TaskId != mission.Brief.Id || decision.Action != action ||
            decision.Actor is not ("human" or "fixture-test") ||
            decision.Actor == "fixture-test" && mission.Manifest.Provider != "fixture")
        {
            throw new ContractException("Approval identity, action or actor mismatch.");
        }

        await RunFiles.WriteJsonAsync(mission.File($"approvals/{action}.json"), decision, cancellationToken);
        if (!decision.Approved)
        {
            await context.YieldOutputAsync(await execution.FinalizeAsync($"Human rejected {action}.", cancellationToken), cancellationToken);
        }

        return decision.Approved;
    }

    private static async Task<bool> ExecuteAsync(string role, RoleExecution execution, IWorkflowContext context, CancellationToken cancellationToken)
    {
        var result = await execution.InvokeAsync(role, cancellationToken);
        if (result.Status != "done")
        {
            await context.YieldOutputAsync(await execution.FinalizeAsync($"{role} returned {result.Status}.", cancellationToken), cancellationToken);
            return false;
        }

        return true;
    }

    [SendsMessage(typeof(ApprovalRequest))]
    [YieldsOutput(typeof(TeamResult))]
    private sealed class LeadExecutor(Mission mission, RoleExecution execution) : Executor<MissionProgress>("dev_lead")
    {
        public override async ValueTask HandleAsync(MissionProgress message, IWorkflowContext context, CancellationToken cancellationToken = default)
        {
            if (message.TaskId != mission.Brief.Id)
            {
                throw new ContractException("Mission identity mismatch.");
            }

            if (await ExecuteAsync("dev_lead", execution, context, cancellationToken))
            {
                var request = new ApprovalRequest(mission.Brief.Id, "dev_lead", "edit_lab",
                    "Allow backend and QA to edit only the two scoped C# files in the disposable mission branch. Executing tests requires a separate approval.",
                    "medium", true, ["run.json", "roles/dev_lead.json", .. mission.Brief.Scope.In.Select(path => $"workspace/{path}")]);
                ContractJson.Validate(request);
                await context.SendMessageAsync(request, cancellationToken: cancellationToken);
            }
        }
    }

    [SendsMessage(typeof(ApprovalRequest))]
    [YieldsOutput(typeof(TeamResult))]
    private sealed class BackendExecutor(Mission mission, RoleExecution execution) : Executor<ApprovalDecision>("backend_engineer")
    {
        public override async ValueTask HandleAsync(ApprovalDecision message, IWorkflowContext context, CancellationToken cancellationToken = default)
        {
            if (await AcceptAsync(mission, message, "edit_lab", execution, context, cancellationToken) &&
                await ExecuteAsync("backend_engineer", execution, context, cancellationToken))
            {
                var diff = await ProcessRunner.RequireAsync("git", ["--no-pager", "diff", "--no-ext-diff", "--no-color"], mission.Workspace, cancellationToken);
                await RunFiles.WriteAsync(mission.File("changes.patch"), diff, cancellationToken);
                var request = new ApprovalRequest(mission.Brief.Id, "dev_lead", "execute_tests",
                    "Run generated C# and QA tests on this host (not an OS sandbox). Review the backend diff; QA will add tests within its single authorized file.",
                    "high", false, ["changes.patch", "roles/backend_engineer.json", "run.json"]);
                ContractJson.Validate(request);
                await context.SendMessageAsync(request, cancellationToken: cancellationToken);
            }
        }
    }

    [SendsMessage(typeof(MissionProgress))]
    [YieldsOutput(typeof(TeamResult))]
    private sealed class QaExecutor(Mission mission, RoleExecution execution) : Executor<ApprovalDecision>("qa_engineer")
    {
        public override async ValueTask HandleAsync(ApprovalDecision message, IWorkflowContext context, CancellationToken cancellationToken = default)
        {
            if (await AcceptAsync(mission, message, "execute_tests", execution, context, cancellationToken))
            {
                await LabWorkspace.RestoreAsync(mission, cancellationToken);
                if (await ExecuteAsync("qa_engineer", execution, context, cancellationToken))
                {
                    await context.SendMessageAsync(new MissionProgress(mission.Brief.Id), cancellationToken: cancellationToken);
                }
            }
        }
    }

    [SendsMessage(typeof(MissionProgress))]
    [YieldsOutput(typeof(TeamResult))]
    private sealed class SpecialistExecutor(string role, RoleExecution execution) : Executor<MissionProgress>(role)
    {
        public override async ValueTask HandleAsync(MissionProgress message, IWorkflowContext context, CancellationToken cancellationToken = default)
        {
            if (await ExecuteAsync(Id, execution, context, cancellationToken))
            {
                await context.SendMessageAsync(message, cancellationToken: cancellationToken);
            }
        }
    }

    [YieldsOutput(typeof(TeamResult))]
    private sealed class FinalExecutor(RoleExecution execution) : Executor<MissionProgress>("main_session")
    {
        public override async ValueTask HandleAsync(MissionProgress message, IWorkflowContext context, CancellationToken cancellationToken = default) =>
            await context.YieldOutputAsync(await execution.FinalizeAsync(null, cancellationToken), cancellationToken);
    }
}
