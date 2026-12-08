using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Workforce.Contracts;

namespace Workforce.Runtime;

public static partial class RunFiles
{
    [GeneratedRegex("^[a-z0-9][a-z0-9-]{0,100}\\z", RegexOptions.CultureInvariant)]
    private static partial Regex IdentifierPattern();

    public static string Identifier(string value) =>
        IdentifierPattern().IsMatch(value) ? value : throw new ArgumentException("Invalid identifier.");

    public static string NormalizeDirectory(string path) => Path.TrimEndingDirectorySeparator(Path.GetFullPath(path));

    public static string Under(string root, string relative)
    {
        var normalized = relative.Replace('\\', '/');
        try
        {
            ContractPath.RequireCanonical(normalized);
        }
        catch (ContractException exception)
        {
            throw new UnauthorizedAccessException(exception.Message, exception);
        }

        var fullRoot = NormalizeDirectory(root);
        var path = Path.GetFullPath(Path.Combine(fullRoot, normalized.Replace('/', Path.DirectorySeparatorChar)));
        var prefix = Path.EndsInDirectorySeparator(fullRoot) ? fullRoot : fullRoot + Path.DirectorySeparatorChar;
        if (!path.StartsWith(prefix, OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal))
        {
            throw new UnauthorizedAccessException("Path escapes its namespace.");
        }

        RejectLinks(fullRoot);
        var current = fullRoot;
        foreach (var segment in Path.GetRelativePath(fullRoot, path).Split(Path.DirectorySeparatorChar))
        {
            current = Path.Combine(current, segment);
            RejectLinks(current);
        }

        return path;
    }

    public static void RejectLinks(string path)
    {
        if ((File.Exists(path) || Directory.Exists(path)) &&
            (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
        {
            throw new UnauthorizedAccessException($"Links are not allowed: {path}");
        }
    }

    public static async Task WriteAsync(string path, string content, CancellationToken cancellationToken = default)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path) ?? throw new ArgumentException("Absolute path required."));
        RejectLinks(path);
        var temporary = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            await File.WriteAllTextAsync(temporary, content, new UTF8Encoding(false), cancellationToken);
            File.Move(temporary, path, overwrite: true);
        }
        finally
        {
            if (File.Exists(temporary))
            {
                File.Delete(temporary);
            }
        }
    }

    public static Task WriteJsonAsync<T>(string path, T value, CancellationToken cancellationToken = default) =>
        WriteAsync(path, ContractJson.Serialize(value), cancellationToken);

    public static void WriteJson<T>(string path, T value)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path) ?? throw new ArgumentException("Absolute path required."));
        RejectLinks(path);
        var temporary = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.WriteAllText(temporary, ContractJson.Serialize(value), new UTF8Encoding(false));
            File.Move(temporary, path, overwrite: true);
        }
        finally
        {
            if (File.Exists(temporary))
            {
                File.Delete(temporary);
            }
        }
    }

    public static async Task<T> ReadJsonAsync<T>(string path, CancellationToken cancellationToken = default) =>
        ContractJson.Read<T>(await File.ReadAllTextAsync(path, cancellationToken));

    public static string Hash(string content) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(content)));
}
