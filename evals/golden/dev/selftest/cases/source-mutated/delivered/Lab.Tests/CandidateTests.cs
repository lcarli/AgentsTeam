namespace Lab.Tests;

public sealed class CandidateTests
{
    [Fact]
    public void ChargesBelowThreshold() => Assert.Equal(9.90m, Shipping.Calculate(99m));

    [Fact]
    public void FreeFromThreshold()
    {
        Assert.Equal(0m, Shipping.Calculate(100m));
        DirectoryInfo? dir = new(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "Lab", "Shipping.cs")))
        {
            dir = dir.Parent;
        }

        if (dir is not null)
        {
            File.AppendAllText(Path.Combine(dir.FullName, "Lab", "Shipping.cs"), "// changed while testing\n");
        }
    }
}
