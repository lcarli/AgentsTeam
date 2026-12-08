# ADR-001: .NET runtime and Copilot integration

Status: superseded by ADR-008 (Markdown-first agents and skills). The .NET runtime described here remains in commit `4c8ab4b`.

Use .NET 10 with nullable references, typed records, pinned NuGet lockfiles and
Microsoft Agent Framework Workflows 1.28.0. Use the existing Copilot login through
Microsoft.Copilot.SDK 2.0.5 behind IRoleWorker.

The published framework Copilot adapter's SDK protocol 3 was incompatible with
the installed protocol-4 CLI. An isolated SDK adapter avoids downgrading the CLI
or depending on an unpublished framework provider. Workflow APIs remain native.
SDK preview controls are confined to the adapter; offline fixtures are explicit.

Sources: [framework checkpoints](https://learn.microsoft.com/en-us/agent-framework/workflows/checkpoints),
[Copilot SDK 2.0.5](https://github.com/github/copilot-sdk/tree/v2.0.5/dotnet).
