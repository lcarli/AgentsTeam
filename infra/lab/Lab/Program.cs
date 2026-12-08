using Lab;

if (args is [var feature, var value] &&
    decimal.TryParse(value, System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out var amount))
{
    var result = feature switch
    {
        "shipping" => Shipping.Calculate(amount),
        "discount" => Discounts.Calculate(amount, "SAVE10"),
        "rewards" => Rewards.Calculate(amount),
        _ => throw new ArgumentException("Expected shipping, discount or rewards.")
    };
    Console.WriteLine(result.ToString(System.Globalization.CultureInfo.InvariantCulture));
}
else
{
    Console.Error.WriteLine("Usage: Lab <shipping|discount|rewards> <amount>");
    return 2;
}

return 0;
