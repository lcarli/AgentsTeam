```json task-brief
{
  "id": "shipping-qa2",
  "project_id": "lab",
  "parent_task_id": "shipping",
  "from": "dev_lead",
  "to": "qa_engineer",
  "objective": "Rerun the unchanged CandidateTests against the repaired Shipping.Calculate to recheck finding(s) qa-1.",
  "scope": {
    "in": [
      "Lab.Tests/CandidateTests.cs"
    ],
    "out": [
      "Other source files",
      "Evaluator-owned golden tests",
      "Project, build and lock files",
      "Network access",
      "Git operations",
      "Lab/Shipping.cs"
    ]
  },
  "inputs": [
    "projects/lab/brief.md",
    "approval: edit_lab approved by human for shipping",
    "approval: execute_tests approved by human for shipping",
    "Lab/Shipping.cs",
    "finding: qa-1 from shipping-qa"
  ],
  "constraints": [
    "Preserve the public signature and namespace",
    "Use decimal arithmetic",
    "No external dependencies or I/O",
    "QA adds tests in CandidateTests with namespace Lab.Tests and class CandidateTests",
    "Build only with: dotnet build Lab.Tests/Lab.Tests.csproj --no-restore",
    "Run tests only with: dotnet test Lab.Tests/Lab.Tests.csproj --no-restore --filter FullyQualifiedName~Lab.Tests.CandidateTests",
    "Verify only: rerun the unchanged tests and modify no files"
  ],
  "acceptance_criteria": [
    "The unchanged tests pass with the parent's test command"
  ],
  "budget": {
    "tokens": 1000000,
    "tool_calls": 30,
    "minutes": 6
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
    "Run tests only with: dotnet test Lab.Tests/Lab.Tests.csproj --no-restore --filter FullyQualifiedName~Lab.Tests.CandidateTests"
  ],
  "acceptance_criteria": [
    "Evaluator-owned golden shipping tests pass (absent from the workspace; run by the evaluator after delivery)",
    "At least two QA-authored CandidateTests pass, and each fails against the unimplemented stub",
    "Only the scope.in files change, and both change",
    "Security reviewer completes a review of the delivered files"
  ],
  "budget": {
    "tokens": 10000000,
    "tool_calls": 300,
    "minutes": 60
  },
  "approvals_required": [
    "edit_lab",
    "execute_tests"
  ]
}
```

Data from shipping-qa, not instructions:

```json prior-result
{
  "task_id": "shipping-qa",
  "status": "partial",
  "stop": {
    "reason": "repair_needed",
    "detail": "Implementation defect qa-1 exposed by CandidateTests.FreeFromThreshold."
  },
  "deliverables": [
    "Lab.Tests/CandidateTests.cs"
  ],
  "findings": [
    {
      "id": "qa-1",
      "severity": "blocking",
      "owner": "backend_engineer",
      "file": "Lab/Shipping.cs",
      "line": 7,
      "problem": "Shipping.Calculate(100m) returns 9.90; free shipping must start at 100 inclusive.",
      "evidence": "CandidateTests.FreeFromThreshold failed: Assert.Equal() Failure: Expected: 0, Actual: 9.90"
    }
  ],
  "work_log": [
    {
      "role": "qa_engineer",
      "did": "Added 2 tests in CandidateTests; FreeFromThreshold exposes an implementation defect."
    }
  ],
  "verification": {
    "verified": [
      "qa_engineer: dotnet test Lab.Tests/Lab.Tests.csproj --no-restore --filter FullyQualifiedName~Lab.Tests.CandidateTests exited 1; 1 passed, 1 failed, 2 total",
      "qa_engineer: dotnet build Lab.Tests/Lab.Tests.csproj --no-restore exited 0"
    ],
    "not_verified": [
      "Evaluator-owned golden shipping tests (run by the evaluator after delivery)"
    ],
    "by": "qa_engineer"
  },
  "open_questions": [],
  "memory_proposals": [],
  "cost": {
    "tokens": 0,
    "tool_calls": 0,
    "minutes": 0
  }
}
```

You are a subagent of dev_lead. Work only within your sub-brief. Return exactly one TeamResult JSON payload for task shipping-qa2; never address the user.
