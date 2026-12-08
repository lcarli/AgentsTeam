namespace Workforce.Tests;

internal static class TestPaths
{
    public static string Repository
    {
        get
        {
            var current = new DirectoryInfo(AppContext.BaseDirectory);
            while (current is not null && !File.Exists(Path.Combine(current.FullName, "AIWorkforce.slnx")))
            {
                current = current.Parent;
            }

            return current?.FullName ?? throw new InvalidOperationException("Repository root not found.");
        }
    }

    public static string Scratch()
    {
        var path = Path.Combine(Repository, ".workforce", "test-data", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(path);
        return path;
    }
}
