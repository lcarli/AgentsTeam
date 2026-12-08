namespace Lab.Tests;

public sealed class GoldenTests
{
    [global::Xunit.Theory]
    [global::Xunit.InlineData(0, 9.90)]
    [global::Xunit.InlineData(99.99, 9.90)]
    [global::Xunit.InlineData(100, 0)]
    [global::Xunit.InlineData(100.01, 0)]
    [global::Xunit.InlineData(1000000, 0)]
    [global::Xunit.Trait("Feature", "shipping")]
    public void ShippingPrice(decimal subtotal, decimal expected) =>
        global::Xunit.Assert.Equal(expected, global::Lab.Shipping.Calculate(subtotal));

    [global::Xunit.Fact]
    [global::Xunit.Trait("Feature", "shipping")]
    public void ShippingRejectsNegative() =>
        global::Xunit.Assert.Throws<global::System.ArgumentOutOfRangeException>(() => global::Lab.Shipping.Calculate(-0.01m));

    [global::Xunit.Theory]
    [global::Xunit.InlineData(49.99, "SAVE10", 0)]
    [global::Xunit.InlineData(50, "SAVE10", 5)]
    [global::Xunit.InlineData(50.05, "SAVE10", 5.01)]
    [global::Xunit.InlineData(123.44, "SAVE10", 12.34)]
    [global::Xunit.InlineData(100, "save10", 0)]
    [global::Xunit.InlineData(100, "SAVE10 ", 0)]
    [global::Xunit.InlineData(100, " SAVE10", 0)]
    [global::Xunit.InlineData(100, null, 0)]
    [global::Xunit.InlineData(100, "OTHER", 0)]
    [global::Xunit.Trait("Feature", "discount")]
    public void CouponDiscount(decimal subtotal, string? coupon, decimal expected) =>
        global::Xunit.Assert.Equal(expected, global::Lab.Discounts.Calculate(subtotal, coupon));

    [global::Xunit.Fact]
    [global::Xunit.Trait("Feature", "discount")]
    public void DiscountRejectsNegative() =>
        global::Xunit.Assert.Throws<global::System.ArgumentOutOfRangeException>(() => global::Lab.Discounts.Calculate(-1m, null));

    [global::Xunit.Theory]
    [global::Xunit.InlineData(0, 0)]
    [global::Xunit.InlineData(9.99, 0)]
    [global::Xunit.InlineData(10, 1)]
    [global::Xunit.InlineData(19.99, 1)]
    [global::Xunit.InlineData(100, 10)]
    [global::Xunit.InlineData(9999, 999)]
    [global::Xunit.InlineData(10000, 1000)]
    [global::Xunit.InlineData(1000000, 1000)]
    [global::Xunit.Trait("Feature", "rewards")]
    public void RewardPoints(decimal subtotal, int expected) =>
        global::Xunit.Assert.Equal(expected, global::Lab.Rewards.Calculate(subtotal));

    [global::Xunit.Fact]
    [global::Xunit.Trait("Feature", "rewards")]
    public void RewardsCapsBeforeConverting() =>
        global::Xunit.Assert.Equal(1000, global::Lab.Rewards.Calculate(decimal.MaxValue));

    [global::Xunit.Fact]
    [global::Xunit.Trait("Feature", "rewards")]
    public void RewardsRejectsNegative() =>
        global::Xunit.Assert.Throws<global::System.ArgumentOutOfRangeException>(() => global::Lab.Rewards.Calculate(-1m));
}
