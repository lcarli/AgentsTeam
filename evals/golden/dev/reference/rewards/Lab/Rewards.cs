namespace Lab;

public static class Rewards
{
    public static int Calculate(decimal subtotal)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(subtotal);
        return (int)decimal.Floor(decimal.Min(subtotal / 10m, 1000m));
    }
}
