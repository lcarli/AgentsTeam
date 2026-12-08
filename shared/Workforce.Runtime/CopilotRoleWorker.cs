using Microsoft.Copilot;
using Microsoft.Extensions.AI;
using PermissionDecision = Microsoft.Copilot.Rpc.PermissionDecision;

namespace Workforce.Runtime;

#pragma warning disable MCPSDK001 // Pinned SDK isolation controls stay behind IRoleWorker.
public sealed class CopilotRoleWorker : IRoleWorker
{
    private readonly CopilotClient _client = new(new CopilotClientOptions
    {
        Mode = CopilotClientMode.CodingAgent,
        Runtime = RuntimeConnection.ForSpawnedStdio(Environment.GetEnvironmentVariable("WORKFORCE_COPILOT_CLI") ?? "copilot"),
        GitHub = new() { UseLoggedInUser = true },
        Observability = new() { LogLevel = CopilotLogLevel.Error }
    });

    public async Task<string> DiagnoseAsync(CancellationToken cancellationToken)
    {
        await _client.StartAsync(cancellationToken);
        var status = await _client.GetStatusAsync(cancellationToken);
        var auth = await _client.GetAuthStatusAsync(cancellationToken);
        var models = await _client.ListModelsAsync(cancellationToken);
        return Workforce.Contracts.ContractJson.Serialize(new
        {
            version = status.Version,
            authenticated = auth.IsAuthenticated,
            models = models.Select(model => new { model.Id, model.SupportedReasoningEfforts })
        });
    }

    public async Task<WorkerReply> InvokeAsync(
        Mission mission, string role, string instructions, IEnumerable<ChatMessage> messages,
        RoleTools tools, MissionBudget budget, CancellationToken cancellationToken)
    {
        await _client.StartAsync(cancellationToken);
        var allowed = Roles.Tools(role);
        var configuration = new CreateSessionOptions
        {
            Model = mission.Manifest.Model,
            Inference = new() { ReasoningEffort = mission.Manifest.Reasoning },
            WorkingDirectory = mission.Workspace,
            Tools = new() { Definitions = tools.CreateFunctions().ToList(), AvailableTools = [.. allowed], ManageScheduleEnabled = false },
            SystemMessage = new SystemMessageConfig { Mode = SystemMessageMode.Replace, Content = instructions },
            Permissions = new()
            {
                OnRequest = (_, _) => Task.FromResult(PermissionDecision.Reject("Native tools are disabled; use role-scoped tools."))
            },
            EnableConfigDiscovery = false,
            Instructions = new() { SkipCustomInstructions = true, OnDemandDiscovery = false, Directories = [] },
            Hooks = new()
            {
                EnableRepositoryHooks = false,
                EnableHostHooks = false,
                Handlers = new SessionHooks
                {
                    OnPreToolUse = (input, _) => Task.FromResult<PreToolUseHookOutput?>(new PreToolUseHookOutput
                    {
                        PermissionDecision = allowed.Contains(input.ToolName, StringComparer.Ordinal) ? "allow" : "deny",
                        PermissionDecisionReason = "Role-scoped allowlist; no native tools or delegation."
                    })
                }
            },
            Skills = new() { Enabled = false, Directories = [] },
            State = new()
            {
                EnableCrossSessionStore = false,
                SkipEmbeddingRetrieval = true,
                Memory = new MemoryConfiguration { Enabled = false },
                InfiniteSessions = new InfiniteSessionConfig { Enabled = false }
            },
            Git = new() { EnableHostGitOperations = false },
            Extensions = new() { Enabled = false },
            Agents = new() { Definitions = [], Directories = [], IncludedBuiltInAgents = [] },
            Plugins = new() { Directories = [] },
            Mcp = new() { Servers = new Dictionary<string, McpServerConfig>(), DisabledServers = ["github-mcp-server", "githubiq"] }
        };
        await using var session = await _client.CreateSessionAsync(configuration, cancellationToken);
        using var limitReached = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        long tokens = 0;
        var usageEvents = 0;
        var incompleteUsage = 0;
        System.Runtime.ExceptionServices.ExceptionDispatchInfo? accountingFailure = null;
        using var subscription = session.On<SessionEvent>(item =>
        {
            if (item is AssistantUsageEvent usage)
            {
                try
                {
                    var known = checked((long)((usage.Data.InputTokens ?? 0) + (usage.Data.OutputTokens ?? 0)));
                    Interlocked.Add(ref tokens, known);
                    if (usage.Data.InputTokens.HasValue && usage.Data.OutputTokens.HasValue)
                    {
                        Interlocked.Increment(ref usageEvents);
                    }
                    else
                    {
                        Interlocked.Exchange(ref incompleteUsage, 1);
                    }

                    if (budget.ChargeTokens(known, usage.Data.InputTokens.HasValue && usage.Data.OutputTokens.HasValue))
                    {
                        limitReached.Cancel();
                    }
                }
                catch (Exception exception)
                {
                    Interlocked.CompareExchange(ref accountingFailure,
                        System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(exception), null);
                    Interlocked.Exchange(ref incompleteUsage, 1);
                    limitReached.Cancel();
                }
            }
        });
        AssistantMessageEvent? response;
        try
        {
            response = await session.SendAndWaitAsync(
                new MessageOptions { Prompt = string.Join("\n\n", messages.Select(message => message.Text)) },
                timeout: TimeSpan.FromMinutes(6), cancellationToken: limitReached.Token);
        }
        catch (Exception)
        {
            await AbortSafelyAsync(async token => await session.AbortAsync(token), Console.Error.WriteLine);
            accountingFailure?.Throw();
            if (!cancellationToken.IsCancellationRequested && limitReached.IsCancellationRequested)
            {
                throw new BudgetExceededException("Live usage reached the token budget or became incomplete; the active Copilot session was aborted.");
            }

            throw;
        }
        accountingFailure?.Throw();
        var payload = response?.Data.Content;
        if (string.IsNullOrWhiteSpace(payload))
        {
            throw new InvalidOperationException($"{role} returned no final payload.");
        }

        return new WorkerReply(payload, Volatile.Read(ref usageEvents) > 0 && Volatile.Read(ref incompleteUsage) == 0 ? tokens : null);
    }

    internal static async Task AbortSafelyAsync(Func<CancellationToken, Task> abort, Action<string> log)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        try
        {
            await abort(timeout.Token);
        }
        catch (Exception exception)
        {
            log("Copilot abort failed; preserving the original invocation failure:\n" + exception);
        }
    }

    public ValueTask DisposeAsync() => _client.DisposeAsync();
}
#pragma warning restore MCPSDK001
