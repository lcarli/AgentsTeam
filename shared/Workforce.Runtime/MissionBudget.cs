using Workforce.Contracts;

namespace Workforce.Runtime;

public sealed class BudgetExceededException(string message) : Exception(message);

public sealed class MissionBudget(Mission mission)
{
    private readonly object _gate = new();
    private UsageLedger _usage = new(0, 0, 0, true);

    public UsageLedger Usage
    {
        get { lock (_gate) { return _usage; } }
    }

    public async Task LoadAsync(CancellationToken cancellationToken)
    {
        var usage = await RunFiles.ReadJsonAsync<UsageLedger>(mission.File("usage.json"), cancellationToken);
        lock (_gate)
        {
            _usage = usage;
            VerifyWithinLimits();
        }
    }

    public void Check()
    {
        lock (_gate)
        {
            VerifyWithinLimits();
            if (_usage.Tokens >= mission.Brief.Budget.Tokens || _usage.Minutes >= mission.Brief.Budget.Minutes)
            {
                throw new BudgetExceededException("No remaining token or active-time budget for another invocation.");
            }
        }
    }

    public void VerifyWithinLimits()
    {
        lock (_gate)
        {
            if (!_usage.TokenUsageKnown || _usage.Tokens > mission.Brief.Budget.Tokens ||
                _usage.ToolCalls > mission.Brief.Budget.ToolCalls || _usage.Minutes > mission.Brief.Budget.Minutes)
            {
                throw new BudgetExceededException("Mission budget exceeded or token usage is incomplete; further execution is blocked.");
            }
        }
    }

    public Task ChargeToolAsync(string role, string tool, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        lock (_gate)
        {
            Check();
            if (_usage.ToolCalls >= mission.Brief.Budget.ToolCalls)
            {
                throw new BudgetExceededException("Tool-call budget exhausted before executing the next tool.");
            }

            _usage = _usage with { ToolCalls = _usage.ToolCalls + 1 };
            Save();
            File.AppendAllText(mission.File("tools.jsonl"),
                System.Text.Json.JsonSerializer.Serialize(new { at = DateTimeOffset.UtcNow, role, tool }) + "\n");
        }

        return Task.CompletedTask;
    }

    public bool ChargeTokens(long knownTokens, bool complete)
    {
        if (knownTokens < 0)
        {
            throw new ArgumentOutOfRangeException(nameof(knownTokens));
        }

        lock (_gate)
        {
            _usage = _usage with { Tokens = checked(_usage.Tokens + knownTokens), TokenUsageKnown = _usage.TokenUsageKnown && complete };
            Save();
            return !_usage.TokenUsageKnown || _usage.Tokens >= mission.Brief.Budget.Tokens;
        }
    }

    public Task FinishRoleAsync(double minutes, bool usageComplete, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        lock (_gate)
        {
            _usage = _usage with { Minutes = _usage.Minutes + minutes, TokenUsageKnown = _usage.TokenUsageKnown && usageComplete };
            Save();
        }

        return Task.CompletedTask;
    }

    private void Save() => RunFiles.WriteJson(mission.File("usage.json"), _usage);

    public Cost Cost
    {
        get
        {
            var usage = Usage;
            return new Cost(usage.Tokens, usage.ToolCalls, usage.Minutes);
        }
    }
}
