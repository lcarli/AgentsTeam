Result for shipping-qa.

```json team-result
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
