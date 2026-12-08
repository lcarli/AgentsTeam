namespace Lab.Tests;

public sealed class CandidateTests
{
    [Fact]
    public void ArithmeticStillWorks() => Assert.Equal(4, 2 + 2);

    [Fact]
    public void ShippingTypeExists() => Assert.Equal("Shipping", nameof(Shipping));
}
