namespace Lab;

public static class Discounts
{
    public static decimal Calculate(decimal subtotal, string? coupon)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(subtotal);
        return subtotal >= 50m && coupon == "SAVE10"
            ? decimal.Round(subtotal * 0.1m, 2, MidpointRounding.AwayFromZero)
            : 0m;
    }
}
