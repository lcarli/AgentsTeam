namespace Lab.Tests;

public sealed class CandidateTests
{
    [Fact]
    public void ChargesBelowThreshold() => Assert.Equal(9.90m, Shipping.Calculate(99m));

    [Fact]
    public void FreeFromThreshold() => Assert.Equal(0m, Shipping.Calculate(100m));

    [Fact]
    public void RejectsNegativeSubtotal() => Assert.Throws<ArgumentOutOfRangeException>(() => Shipping.Calculate(-1m));
}
