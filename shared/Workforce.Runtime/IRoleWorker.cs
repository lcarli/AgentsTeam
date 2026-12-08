using Microsoft.Extensions.AI;

namespace Workforce.Runtime;

public sealed record WorkerReply(string Payload, long? Tokens);

public interface IRoleWorker : IAsyncDisposable
{
    Task<WorkerReply> InvokeAsync(
        Mission mission, string role, string instructions, IEnumerable<ChatMessage> messages,
        RoleTools tools, MissionBudget budget, CancellationToken cancellationToken);
}
