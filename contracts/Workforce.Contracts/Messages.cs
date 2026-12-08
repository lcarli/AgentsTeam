namespace Workforce.Contracts;

public sealed record TaskScope(string[] In, string[] Out);
public sealed record Budget(long Tokens, int ToolCalls, double Minutes);
public sealed record TaskBrief(
    string Id, string ProjectId, string? ParentTaskId, string From, string To,
    string Objective, TaskScope Scope, string[] Inputs, string[] Constraints,
    string[] AcceptanceCriteria, Budget Budget, string[] ApprovalsRequired);

public sealed record WorkItem(string Role, string Did);
public sealed record Verification(string[] Verified, string[] NotVerified, string By);
public sealed record Cost(long Tokens, int ToolCalls, double Minutes);
public sealed record TeamResult(
    string TaskId, string Status, string[] Deliverables, WorkItem[] WorkLog,
    Verification Verification, string[] OpenQuestions,
    MemoryEntry[] MemoryProposals, Cost Cost);

public sealed record ApprovalRequest(
    string TaskId, string RequestedBy, string Action, string Reason,
    string Risk, bool Reversible, string[] Evidence);

public sealed record MemoryEntry(
    string Scope, string Type, string Content, string SourceTask, string Author,
    string? ApprovedBy, string? Supersedes);

public sealed class ContractException(string message) : Exception(message);
