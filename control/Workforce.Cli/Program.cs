using Workforce.Contracts;
using Workforce.Runtime;

namespace Workforce.Cli;

public static class Program
{
    public static async Task<int> Main(string[] args)
    {
        using var cancellation = new CancellationTokenSource();
        Console.CancelKeyPress += (_, signal) =>
        {
            signal.Cancel = true;
            cancellation.Cancel();
        };
        try
        {
            return await ExecuteAsync(args, cancellation.Token);
        }
        catch (OperationCanceledException)
        {
            Console.Error.WriteLine("Cancelled. Resume only from a completed checkpoint; interrupted roles are not blindly replayed.");
            return 130;
        }
        catch (Exception exception)
        {
            Console.Error.WriteLine($"{exception.GetType().Name}: {exception.Message}");
            return 1;
        }
    }

    private static async Task<int> ExecuteAsync(string[] args, CancellationToken cancellationToken)
    {
        if (args.Length == 0 || args[0] is "help" or "--help" or "-h")
        {
            Console.WriteLine("""
                AI Workforce - Phase 1 local
                dotnet run --project control\Workforce.Cli -- <command> [options]

                doctor
                run --task shipping|discount|rewards [--provider copilot|fixture] [--model ID] [--reasoning LEVEL]
                resume --run ID [--decision approve|reject --request REQUEST_ID]
                inspect --run ID
                eval [--provider copilot|fixture] --approve-lab [--model ID] [--reasoning LEVEL]

                --root PATH        Repository root (default: locate from current directory).
                --interactive      Ask for each RequestPort approval on stdin.
                --approve-lab      Explicitly approve edits and host code execution in built-in lab tasks only.
                Default model: gpt-6.2-astra, reasoning: max. Fixture results NEVER pass the live quality gate.
                Pending approval exits 75. Failure exits 1. No Azure resources or remote PRs are created.
                """);
            return 0;
        }

        var command = args[0];
        if (command is not ("run" or "resume" or "inspect" or "doctor" or "eval"))
        {
            throw new ArgumentException("Unknown command. Use help.");
        }

        var options = Parse(args[1..]);
        if (options.ContainsKey("decision") &&
            (command != "resume" || options.ContainsKey("approve-lab") || options.ContainsKey("interactive")) ||
            options.ContainsKey("approve-lab") && options.ContainsKey("interactive"))
        {
            throw new ArgumentException("Approval modes cannot be combined, and --decision is only valid on resume.");
        }

        if (options.ContainsKey("decision"))
        {
            _ = Required(options, "request");
            if (options["decision"] is not ("approve" or "reject"))
            {
                throw new ArgumentException("Decision must be approve or reject.");
            }
        }
        else if (options.ContainsKey("request"))
        {
            throw new ArgumentException("--request requires --decision.");
        }

        var repository = options.GetValueOrDefault("root") ?? FindRepository();
        var provider = options.GetValueOrDefault("provider") ?? "copilot";
        var model = options.GetValueOrDefault("model") ?? "gpt-6.2-astra";
        var reasoning = options.GetValueOrDefault("reasoning") ?? "max";
        if (provider is not ("copilot" or "fixture") || reasoning is not ("low" or "medium" or "high" or "xhigh" or "max"))
        {
            throw new ArgumentException("Unsupported provider or reasoning level.");
        }

        if (command == "doctor")
        {
            await using var copilot = new CopilotRoleWorker();
            Console.WriteLine(await copilot.DiagnoseAsync(cancellationToken));
            return 0;
        }

        if (command == "eval")
        {
            if (!options.ContainsKey("approve-lab"))
            {
                throw new ArgumentException("Evaluation requires explicit --approve-lab consent to nine isolated lab missions and host code execution.");
            }

            var report = await GoldenEvaluator.RunAsync(repository, provider, model, reasoning,
                Console.Error.WriteLine, cancellationToken);
            Console.WriteLine(ContractJson.Serialize(report));
            return report.MechanismPassed ? 0 : 1;
        }

        var mission = command == "run"
            ? await Mission.CreateAsync(repository, Required(options, "task"), provider, model, reasoning, cancellationToken)
            : await Mission.LoadAsync(repository, Required(options, "run"), cancellationToken);
        if (command == "inspect")
        {
            var file = new[] { "result.json", "terminal.json", "pending.json" }.FirstOrDefault(name => File.Exists(mission.File(name)))
                ?? throw new InvalidOperationException("Run has no terminal result or pending approval yet. Inspect its role/checkpoint artifacts before resuming.");
            Console.WriteLine(await File.ReadAllTextAsync(mission.File(file), cancellationToken));
            return 0;
        }

        if (command == "resume" && options.Keys.Any(key => key is "provider" or "model" or "reasoning"))
        {
            throw new ArgumentException("Resume uses the provider/model/reasoning recorded in run.json. Start a new run to change them.");
        }

        var consumedDecision = false;
        async Task<bool?> Decide(PendingApproval pending, CancellationToken token)
        {
            if (options.ContainsKey("approve-lab") && pending.Request.Action is "edit_lab" or "execute_tests")
            {
                return true;
            }

            if (!consumedDecision && options.TryGetValue("decision", out var value))
            {
                if (options["request"] != pending.RequestId)
                {
                    throw new ApprovalMismatchException("Stale approval request ID; no decision was applied. Inspect the current request.");
                }

                consumedDecision = true;
                return value switch { "approve" => true, "reject" => false, _ => throw new ArgumentException("Decision must be approve or reject.") };
            }

            if (options.ContainsKey("interactive"))
            {
                Console.Error.WriteLine(ContractJson.Serialize(pending.Request));
                Console.Error.Write("Approve this action? [yes/no; anything else leaves it pending]: ");
                var answer = await Console.In.ReadLineAsync(token);
                return answer?.Trim().ToLowerInvariant() switch { "yes" => true, "no" => false, _ => null };
            }

            return null;
        }

        await using IRoleWorker worker = mission.Manifest.Provider == "copilot" ? new CopilotRoleWorker() : new FixtureRoleWorker();
        var outcome = await new MissionRunner().RunAsync(mission, worker, command == "resume", Decide, cancellationToken);
        Console.WriteLine(ContractJson.Serialize(outcome));
        return outcome.State == "awaiting_approval" ? 75 : outcome.Result?.Status == "done" ? 0 : 1;
    }

    private static Dictionary<string, string> Parse(string[] args)
    {
        string[] flags = ["approve-lab", "interactive"];
        string[] values = ["root", "task", "run", "provider", "model", "reasoning", "decision", "request"];
        var options = new Dictionary<string, string>(StringComparer.Ordinal);
        for (var index = 0; index < args.Length; index++)
        {
            var option = args[index];
            if (!option.StartsWith("--", StringComparison.Ordinal))
            {
                throw new ArgumentException($"Unexpected argument: {option}");
            }

            var name = option[2..];
            string value;
            if (flags.Contains(name, StringComparer.Ordinal))
            {
                value = "true";
            }
            else if (values.Contains(name, StringComparer.Ordinal) && index + 1 < args.Length && !args[index + 1].StartsWith("--", StringComparison.Ordinal))
            {
                value = args[++index];
            }
            else
            {
                throw new ArgumentException($"Unknown or incomplete option: {option}");
            }

            if (!options.TryAdd(name, value))
            {
                throw new ArgumentException($"Duplicate option: {option}");
            }
        }

        return options;
    }

    private static string Required(Dictionary<string, string> options, string key) =>
        options.GetValueOrDefault(key) ?? throw new ArgumentException($"Missing --{key}.");

    private static string FindRepository()
    {
        var current = new DirectoryInfo(Environment.CurrentDirectory);
        while (current is not null && !File.Exists(Path.Combine(current.FullName, "AIWorkforce.slnx")))
        {
            current = current.Parent;
        }

        return current?.FullName ?? throw new ArgumentException("Use --root to specify the AIWorkforce repository.");
    }
}
