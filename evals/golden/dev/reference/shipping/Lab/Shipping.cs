namespace Lab;

public static class Shipping
{
    public static decimal Calculate(decimal subtotal)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(subtotal);
        return subtotal >= 100m ? 0m : 9.90m;
    }
}
