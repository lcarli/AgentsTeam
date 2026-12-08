```json task-brief
{
  "id": "shipping-sec",
  "project_id": "lab",
  "parent_task_id": "shipping",
  "from": "dev_lead",
  "to": "security_reviewer",
  "objective": "Review Lab/Shipping.cs and Lab.Tests/CandidateTests.cs for security issues in the shipping change (negative subtotals rejected, 9.90 below 100, zero from 100 inclusive).",
  "scope": {
    "in": [
      "Lab/Shipping.cs",
      "Lab.Tests/CandidateTests.cs"
    ],
    "out": [
      "Other source files",
      "Evaluator-owned golden tests",
      "Project, build and lock files",
      "Network access",
      "Git operations"
    ]
  },
  "inputs": [
    "projects/lab/brief.md",
    "approval: edit_lab approved by human for shipping",
    "approval: execute_tests approved by human for shipping",
    "Lab/Shipping.cs",
    "Lab.Tests/CandidateTests.cs"
  ],
  "constraints": [
    "Preserve the public signature and namespace",
    "Use decimal arithmetic",
    "No external dependencies or I/O",
    "QA adds tests in CandidateTests with namespace Lab.Tests and class CandidateTests",
    "Build only with: dotnet build Lab.Tests/Lab.Tests.csproj --no-restore",
    "Run tests only with: dotnet test Lab.Tests/Lab.Tests.csproj --no-restore --filter \"FullyQualifiedName~Lab.Tests.CandidateTests\"",
    "Read-only role: modify no files and run no commands"
  ],
  "acceptance_criteria": [
    "Review of the current files completed with no blocking finding"
  ],
  "budget": {
    "tokens": 150000,
    "tool_calls": 12,
    "minutes": 3
  },
  "approvals_required": []
}
```

Parent brief (context only):

```json parent-brief
{
  "id": "shipping",
  "project_id": "lab",
  "parent_task_id": null,
  "from": "orchestrator",
  "to": "dev",
  "objective": "Implement Shipping.Calculate: reject negative subtotals with ArgumentOutOfRangeException; charge 9.90 below 100 and zero from 100 inclusive.",
  "scope": {
    "in": [
      "Lab/Shipping.cs",
      "Lab.Tests/CandidateTests.cs"
    ],
    "out": [
      "Other source files",
      "Evaluator-owned golden tests",
      "Project, build and lock files",
      "Network access",
      "Git operations"
    ]
  },
  "inputs": [
    "projects/lab/brief.md"
  ],
  "constraints": [
    "Preserve the public signature and namespace",
    "Use decimal arithmetic",
    "No external dependencies or I/O",
    "QA adds tests in CandidateTests with namespace Lab.Tests and class CandidateTests",
    "Build only with: dotnet build Lab.Tests/Lab.Tests.csproj --no-restore",
    "Run tests only with: dotnet test Lab.Tests/Lab.Tests.csproj --no-restore --filter \"FullyQualifiedName~Lab.Tests.CandidateTests\""
  ],
  "acceptance_criteria": [
    "Evaluator-owned golden shipping tests pass (absent from the workspace; run by the evaluator after delivery)",
    "At least two QA-authored CandidateTests pass, and each fails against the unimplemented stub",
    "Only the scope.in files change, and both change",
    "Security reviewer completes a review of the delivered files"
  ],
  "budget": {
    "tokens": 1000000,
    "tool_calls": 80,
    "minutes": 20
  },
  "approvals_required": [
    "edit_lab",
    "execute_tests"
  ]
}
```

You are a subagent of dev_lead. Work only within your sub-brief. Return exactly one TeamResult JSON payload for task shipping-sec; never address the user.
