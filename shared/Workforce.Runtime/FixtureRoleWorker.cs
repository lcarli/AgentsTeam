using Microsoft.Extensions.AI;
using Workforce.Contracts;

namespace Workforce.Runtime;

public sealed class FixtureRoleWorker : IRoleWorker
{
    public async Task<WorkerReply> InvokeAsync(
        Mission mission, string role, string instructions, IEnumerable<ChatMessage> messages,
        RoleTools tools, MissionBudget budget, CancellationToken cancellationToken)
    {
        if (role == "backend_engineer")
        {
            var source = mission.Manifest.TaskName switch
            {
                "shipping" => """
                    namespace Lab;
                    public static class Shipping
                    {
                        public static decimal Calculate(decimal subtotal)
                        {
                            ArgumentOutOfRangeException.ThrowIfNegative(subtotal);
                            return subtotal >= 100m ? 0m : 9.90m;
                        }
                    }
                    """,
                "discount" => """
                    namespace Lab;
                    public static class Discounts
                    {
                        public static decimal Calculate(decimal subtotal, string? coupon)
                        {
                            ArgumentOutOfRangeException.ThrowIfNegative(subtotal);
                            return subtotal >= 50m && coupon == "SAVE10"
                                ? decimal.Round(subtotal * 0.1m, 2, MidpointRounding.AwayFromZero) : 0m;
                        }
                    }
                    """,
                _ => """
                    namespace Lab;
                    public static class Rewards
                    {
                        public static int Calculate(decimal subtotal)
                        {
                            ArgumentOutOfRangeException.ThrowIfNegative(subtotal);
                            return (int)decimal.Floor(decimal.Min(subtotal / 10m, 1000m));
                        }
                    }
                    """
            };
            await tools.WriteFileAsync(mission.Brief.Scope.In[0], source);
        }
        else if (role == "qa_engineer")
        {
            var assertions = mission.Manifest.TaskName switch
            {
                "shipping" => ("Assert.Equal(9.90m, Shipping.Calculate(99m));", "Assert.Equal(0m, Shipping.Calculate(100m));"),
                "discount" => ("Assert.Equal(0m, Discounts.Calculate(49m, \"SAVE10\"));", "Assert.Equal(5m, Discounts.Calculate(50m, \"SAVE10\"));"),
                _ => ("Assert.Equal(0, Rewards.Calculate(9m));", "Assert.Equal(1000, Rewards.Calculate(decimal.MaxValue));")
            };
            await tools.WriteFileAsync("Lab.Tests/CandidateTests.cs", $$"""
                namespace Lab.Tests;
                public sealed class CandidateTests
                {
                    [Fact] public void BoundaryOne() { {{assertions.Item1}} }
                    [Fact] public void BoundaryTwo() { {{assertions.Item2}} }
                }
                """);
            await tools.RunTestsAsync();
        }
        else if (role == "security_reviewer")
        {
            await tools.ReadFileAsync(mission.Brief.Scope.In[0]);
        }
        else if (role == "docs_maintainer")
        {
            await tools.ProposeMemoryAsync("lesson", "Pricing policies require explicit boundary and negative-input tests.");
        }

        var result = new TeamResult(mission.Brief.Id, "done", [],
            [new WorkItem(role, "Deterministic fixture; no LLM execution.")],
            new Verification([], ["Fixture output is not evidence of model quality or a security review."], role),
            [], [], new Cost(0, 0, 0));
        return new WorkerReply(ContractJson.Serialize(result), 0);
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}
