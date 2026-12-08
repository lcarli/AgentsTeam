using System.Text.Json.Nodes;
using Workforce.Contracts;

namespace Workforce.Tests;

public sealed class ContractTests
{
    [Theory]
    [InlineData("shipping")]
    [InlineData("discount")]
    [InlineData("rewards")]
    public async Task GoldenBriefsRoundTrip(string name)
    {
        var text = await File.ReadAllTextAsync(Path.Combine(TestPaths.Repository, "evals", "golden", "dev", "pr", name + ".json"));
        var brief = ContractJson.Read<TaskBrief>(text);
        var copy = ContractJson.Read<TaskBrief>(ContractJson.Serialize(brief));
        Assert.Equal(name, copy.Id);
        Assert.Equal(brief.Scope.In, copy.Scope.In);
    }

    [Theory]
    [InlineData("unknown")]
    [InlineData("missing")]
    [InlineData("zero-budget")]
    [InlineData("null-objective")]
    [InlineData("traversal")]
    [InlineData("whitespace")]
    public async Task InvalidBriefIsRejectedBeforeExecution(string scenario)
    {
        var text = await File.ReadAllTextAsync(Path.Combine(TestPaths.Repository, "evals", "golden", "dev", "pr", "shipping.json"));
        var node = JsonNode.Parse(text)?.AsObject() ?? throw new InvalidOperationException();
        switch (scenario)
        {
            case "unknown": node["surprise"] = true; break;
            case "missing": node.Remove("acceptance_criteria"); break;
            case "zero-budget": node["budget"]!["tokens"] = 0; break;
            case "null-objective": node["objective"] = null; break;
            case "traversal": node["scope"]!["in"]![0] = "../secret.cs"; break;
            case "whitespace": node["objective"] = "   "; break;
        }

        Assert.Throws<ContractException>(() => ContractJson.Read<TaskBrief>(node.ToJsonString()));
    }

    [Fact]
    public void DuplicateFieldsAreRejected() =>
        Assert.Throws<ContractException>(() => ContractJson.Read<MemoryEntry>(
            """{"scope":"team","scope":"project:lab","type":"lesson","content":"Test","source_task":"x","author":"docs_maintainer","approved_by":null,"supersedes":null}"""));

    [Fact]
    public void AgentCannotImpersonateMemoryMaintainer() =>
        Assert.Throws<ContractException>(() => ContractJson.Validate(
            new MemoryEntry("project:lab", "lesson", "Test", "x", "backend_engineer", null, null)));

    [Fact]
    public void ResultWithUnknownStatusIsRejected() =>
        Assert.Throws<ContractException>(() => ContractJson.Validate(new TeamResult("x", "probably-done", [], [],
            new Verification([], [], "dev_lead"), [], [], new Cost(0, 0, 0))));

    [Fact]
    public void ApprovalRequiresEvidence() =>
        Assert.Throws<ContractException>(() => ContractJson.Validate(
            new ApprovalRequest("x", "dev_lead", "write", "Needed", "high", false, [])));

    [Fact]
    public void BoxedPayloadCannotBypassContractValidation()
    {
        object payload = new TeamResult("x", "invalid", [], [], new Verification([], [], "dev_lead"), [], [], new Cost(0, 0, 0));
        Assert.Throws<ContractException>(() => ContractJson.Validate(payload));
    }

    [Fact]
    public async Task IntegralDecimalTokensBindToIntegerFields()
    {
        var json = await File.ReadAllTextAsync(Path.Combine(TestPaths.Repository, "evals", "golden", "dev", "pr", "shipping.json"));
        json = json.Replace("\"tool_calls\": 60", "\"tool_calls\": 60.0", StringComparison.Ordinal);
        Assert.Equal(60, ContractJson.Read<TaskBrief>(json).Budget.ToolCalls);
    }

    [Theory]
    [InlineData("Lab\\Shipping.cs")]
    [InlineData("Lab/*.cs")]
    [InlineData("Lab/Shipping.cs.")]
    [InlineData(" Lab/Shipping.cs")]
    [InlineData("Lab/\0.cs")]
    [InlineData("Lab/CON.cs")]
    [InlineData(" ")]
    public void NonCanonicalScopePathsAreRejected(string path) =>
        Assert.Throws<ContractException>(() => ContractPath.RequireCanonical(path));

    [Theory]
    [InlineData("id")]
    [InlineData("project_id")]
    [InlineData("from")]
    [InlineData("to")]
    public async Task IdentifierCannotEndWithNewline(string property)
    {
        var json = await File.ReadAllTextAsync(Path.Combine(TestPaths.Repository, "evals", "golden", "dev", "pr", "shipping.json"));
        var node = JsonNode.Parse(json)?.AsObject() ?? throw new InvalidOperationException();
        node[property] = node[property]?.GetValue<string>() + "\n";
        Assert.Throws<ContractException>(() => ContractJson.Read<TaskBrief>(node.ToJsonString()));
    }

    [Fact]
    public void BlankEvidenceAndInvalidMemoryScopesAreRejected()
    {
        Assert.Throws<ContractException>(() => ContractJson.Validate(new ApprovalRequest("x", "dev_lead", "write", " ", "high", false, [" "])));
        Assert.Throws<ContractException>(() => ContractJson.Validate(new MemoryEntry("project:lab\n", "lesson", "Test", "x", "docs_maintainer", null, null)));
    }

    [Theory]
    [InlineData(double.NaN)]
    [InlineData(double.PositiveInfinity)]
    [InlineData(double.NegativeInfinity)]
    public void NonFiniteCostsHaveConsistentContractErrors(double minutes) =>
        Assert.Throws<ContractException>(() => ContractJson.Validate(new TeamResult("x", "done", [], [],
            new Verification([], [], "dev_lead"), [], [], new Cost(0, 0, minutes))));

    [Fact]
    public async Task WireNumbersCannotOverflowOrUnderflowIntoInvalidValues()
    {
        var brief = await File.ReadAllTextAsync(Path.Combine(TestPaths.Repository, "evals", "golden", "dev", "pr", "shipping.json"));
        Assert.Throws<ContractException>(() => ContractJson.Read<TaskBrief>(brief.Replace("\"minutes\": 20", "\"minutes\": 1e-400", StringComparison.Ordinal)));
        var result = ContractJson.Serialize(new TeamResult("x", "done", [], [], new Verification([], [], "dev_lead"), [], [], new Cost(0, 0, 0)));
        Assert.Throws<ContractException>(() => ContractJson.Read<TeamResult>(result.Replace("\"minutes\": 0", "\"minutes\": 1e309", StringComparison.Ordinal)));
    }
}
