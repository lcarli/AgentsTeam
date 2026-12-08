namespace Workforce.Contracts;

public static class ContractPath
{
    public static void RequireCanonical(string path)
    {
        if (string.IsNullOrWhiteSpace(path) || Path.IsPathRooted(path) ||
            path.Any(character => char.IsControl(character) || "\\:*?\"<>|".Contains(character)))
        {
            throw new ContractException("Scope paths must be explicit, slash-separated relative filenames.");
        }

        foreach (var segment in path.Split('/'))
        {
            var stem = segment.Split('.')[0];
            var reserved = stem.Equals("CON", StringComparison.OrdinalIgnoreCase) ||
                stem.Equals("PRN", StringComparison.OrdinalIgnoreCase) ||
                stem.Equals("AUX", StringComparison.OrdinalIgnoreCase) ||
                stem.Equals("NUL", StringComparison.OrdinalIgnoreCase) ||
                stem.Length == 4 && (stem.StartsWith("COM", StringComparison.OrdinalIgnoreCase) ||
                                     stem.StartsWith("LPT", StringComparison.OrdinalIgnoreCase)) && stem[3] is >= '1' and <= '9';
            if (string.IsNullOrWhiteSpace(segment) || segment is "." or ".." ||
                segment != segment.Trim() || segment.EndsWith('.') || reserved)
            {
                throw new ContractException("Path contains an empty, reserved or ambiguous filename.");
            }
        }
    }
}
