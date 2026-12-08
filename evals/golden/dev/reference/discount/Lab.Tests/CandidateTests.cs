namespace Lab.Tests;

public sealed class CandidateTests
{
    [Fact]
    public void NoDiscountBelowMinimum() => Assert.Equal(0m, Discounts.Calculate(49m, "SAVE10"));

    [Fact]
    public void TenPercentAtMinimum() => Assert.Equal(5m, Discounts.Calculate(50m, "SAVE10"));
}
