namespace Workforce.Runtime;

public static class Roles
{
    public static readonly string[] Sequence = ["dev_lead", "backend_engineer", "qa_engineer", "security_reviewer", "docs_maintainer"];

    public static void Require(string role)
    {
        if (!Sequence.Contains(role, StringComparer.Ordinal))
        {
            throw new ArgumentException($"Unknown role: {role}");
        }
    }

    public static string PromptPath(string role)
    {
        Require(role);
        return role == "dev_lead" ? "teams/dev/lead/AGENTS.md" : $"teams/dev/roles/{role}/AGENTS.md";
    }

    public static string[] Tools(string role) => role switch
    {
        "dev_lead" => [],
        "backend_engineer" => ["read_file", "write_file"],
        "qa_engineer" => ["read_file", "write_file", "run_tests"],
        "security_reviewer" => ["read_file"],
        "docs_maintainer" => ["propose_memory"],
        _ => throw new ArgumentException($"Unknown role: {role}")
    };
}
