using Microsoft.Agents.AI.Workflows;
using Microsoft.Agents.AI.Workflows.Checkpointing;
using Workforce.Contracts;

namespace Workforce.Runtime;

public sealed class MissionRunner
{
    public async Task<RunOutcome> RunAsync(
        Mission mission, IRoleWorker worker, bool resume,
        Func<PendingApproval, CancellationToken, Task<bool?>> decide,
        CancellationToken cancellationToken = default)
    {
        using var runLock = new FileStream(mission.File("run.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
        using var telemetry = new MissionTelemetry(mission.File("traces.jsonl"), mission.Brief.Id);
        using var activity = MissionTelemetry.Source.StartActivity("mission");
        activity?.SetTag("workforce.task_id", mission.Brief.Id);
        if (File.Exists(mission.File("result.json")))
        {
            var saved = await RunFiles.ReadJsonAsync<TeamResult>(mission.File("result.json"), cancellationToken);
            return await SaveResultAsync(mission, saved, cancellationToken);
        }

        if (File.Exists(mission.File("terminal.json")))
        {
            var saved = await RunFiles.ReadJsonAsync<TeamResult>(mission.File("terminal.json"), cancellationToken);
            return await SaveResultAsync(mission, saved, cancellationToken);
        }

        if (resume && File.Exists(mission.File("safe-source.sha256")) &&
            await File.ReadAllTextAsync(mission.File("safe-source.sha256"), cancellationToken) != await LabWorkspace.SourceHashAsync(mission, cancellationToken))
        {
            throw new InvalidOperationException("Workspace changed since the last completed role; refusing unsafe replay.");
        }

        var budget = new MissionBudget(mission);
        await budget.LoadAsync(cancellationToken);
        var execution = new RoleExecution(mission, worker, budget);
        var workflow = DevWorkflow.Build(mission, execution);
        using var store = new FileSystemJsonCheckpointStore(new DirectoryInfo(mission.File("checkpoints")));
        var manager = CheckpointManager.CreateJson(store);
        try
        {
            var checkpoint = resume ? await manager.GetLatestCheckpointAsync(mission.Manifest.RunId, cancellationToken) : null;
            if (resume && checkpoint is null)
            {
                throw new InvalidOperationException("No checkpoint exists for this run.");
            }

            await using var run = checkpoint is null
                ? await InProcessExecution.RunAsync(workflow, new MissionProgress(mission.Brief.Id), manager, mission.Manifest.RunId, cancellationToken)
                : await InProcessExecution.ResumeAsync(workflow, checkpoint, manager, cancellationToken);
            var inspected = 0;
            while (true)
            {
                cancellationToken.ThrowIfCancellationRequested();
                var events = run.OutgoingEvents.Skip(inspected).ToArray();
                inspected = run.OutgoingEvents.Count();
                var error = events.OfType<WorkflowErrorEvent>().FirstOrDefault();
                if (error is not null)
                {
                    throw new InvalidOperationException("Workflow failed.", error.Exception);
                }

                var failed = events.OfType<ExecutorFailedEvent>().FirstOrDefault();
                if (failed is not null)
                {
                    throw new InvalidOperationException($"Executor {failed.ExecutorId} failed: {failed.Data}");
                }

                var result = events.OfType<WorkflowOutputEvent>().Select(item => item.Data).OfType<TeamResult>().LastOrDefault();
                if (result is not null)
                {
                    return await SaveResultAsync(mission, result, cancellationToken);
                }

                var requestEvent = events.OfType<RequestInfoEvent>().LastOrDefault();
                ExternalRequest request;
                PendingApproval pending;
                if (requestEvent is not null && requestEvent.Request.TryGetDataAs<ApprovalRequest>(out var payload))
                {
                    request = requestEvent.Request;
                    var portId = payload.Action == "edit_lab" ? "edit_approval" : "test_approval";
                    pending = new PendingApproval(request.RequestId, portId, payload);
                    await RunFiles.WriteJsonAsync(mission.File("pending.json"), pending, cancellationToken);
                }
                else if (resume && await run.GetStatusAsync(cancellationToken) == RunStatus.PendingRequests && File.Exists(mission.File("pending.json")))
                {
                    pending = await RunFiles.ReadJsonAsync<PendingApproval>(mission.File("pending.json"), cancellationToken);
                    request = ExternalRequest.Create(pending.PortId == "edit_approval" ? DevWorkflow.EditPort() : DevWorkflow.TestPort(),
                        pending.Request, pending.RequestId);
                }
                else
                {
                    throw new InvalidOperationException("Workflow stopped without a result or approval request.");
                }

                ContractJson.Validate(pending.Request);
                var decision = await decide(pending, cancellationToken);
                if (!decision.HasValue)
                {
                    return new RunOutcome(mission.Manifest.RunId, "awaiting_approval", pending, null);
                }

                var response = new ApprovalDecision(mission.Brief.Id, pending.Request.Action, decision.Value,
                    mission.Manifest.Provider == "fixture" ? "fixture-test" : "human");
                await run.ResumeAsync([request.CreateResponse(response)], cancellationToken);
                resume = false;
            }
        }
        catch (Exception exception) when (exception is not (OperationCanceledException or ApprovalMismatchException) &&
            !File.Exists(mission.File("terminal.json")))
        {
            activity?.SetStatus(System.Diagnostics.ActivityStatusCode.Error, exception.Message);
            await RunFiles.WriteAsync(mission.File("error.log"), exception.ToString(), CancellationToken.None);
            TeamResult failure;
            try
            {
                failure = await execution.FinalizeAsync(exception.Message, CancellationToken.None);
            }
            catch (Exception reportingFailure) when (reportingFailure is not OperationCanceledException)
            {
                failure = new TeamResult(mission.Brief.Id, "blocked", ["error.log"], [],
                    new Verification([], ["Verification failed: " + reportingFailure.Message], "main_session"),
                    [exception.Message], [], budget.Cost);
                await File.AppendAllTextAsync(mission.File("error.log"), "\nReporting failure:\n" + reportingFailure, CancellationToken.None);
            }

            return await SaveResultAsync(mission, failure, CancellationToken.None);
        }
    }

    private static async Task<RunOutcome> SaveResultAsync(Mission mission, TeamResult result, CancellationToken cancellationToken)
    {
        ContractJson.Validate(result);
        await RunFiles.WriteJsonAsync(mission.File("terminal.json"), result, cancellationToken);
        await RunFiles.WriteJsonAsync(mission.File("result.json"), result, cancellationToken);
        var report = $"""
            # Mission {mission.Manifest.RunId}

            Status: {result.Status}
            Provider: {mission.Manifest.Provider}
            Model: {mission.Manifest.Model}; reasoning: {mission.Manifest.Reasoning}
            Tokens (known): {result.Cost.Tokens}; tool calls: {result.Cost.ToolCalls}; active minutes: {result.Cost.Minutes:F2}

            ## Verified by the host
            {string.Join("\n", result.Verification.Verified.Select(text => "- " + text))}

            ## Not verified
            {string.Join("\n", result.Verification.NotVerified.Select(text => "- " + text))}

            ## Open questions / failures
            {string.Join("\n", result.OpenQuestions.Select(text => "- " + text))}

            ## Role work log (agent claims)
            {string.Join("\n", result.WorkLog.Select(item => $"- {item.Role}: {item.Did}"))}

            Memory proposals pending human review: {result.MemoryProposals.Length}.
            """;
        await RunFiles.WriteAsync(mission.File("report.md"), report, cancellationToken);
        if (File.Exists(mission.File("pending.json")))
        {
            File.Delete(mission.File("pending.json"));
        }

        return new RunOutcome(mission.Manifest.RunId, "completed", null, result);
    }
}
