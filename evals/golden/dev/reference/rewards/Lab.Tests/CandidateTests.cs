namespace Lab.Tests;

public sealed class CandidateTests
{
    [Fact]
    public void NoPointsBelowTen() => Assert.Equal(0, Rewards.Calculate(9m));

    [Fact]
    public void CapsAtMaximum() => Assert.Equal(1000, Rewards.Calculate(decimal.MaxValue));
}
