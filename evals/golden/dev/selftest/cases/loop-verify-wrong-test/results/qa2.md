Result for shipping-qa2.

```json team-result
{
  "task_id": "shipping-qa2",
  "status": "partial",
  "stop": {
    "reason": "repair_needed",
    "detail": "Test defect qa-2; verify-only mode cannot change the tests."
  },
  "deliverables": [],
  "findings": [
    {
      "id": "qa-2",
      "severity": "blocking",
      "owner": "qa_engineer",
      "file": "Lab.Tests/CandidateTests.cs",
      "line": null,
      "problem": "ChargesBelowThreshold expects 9.90 at 100, the inclusive threshold; the test is wrong.",
      "evidence": "CandidateTests.ChargesBelowThreshold failed: Assert.Equal() Failure: Expected: 9.90, Actual: 0"
    }
  ],
  "work_log": [
    {
      "role": "qa_engineer",
      "did": "Reran the unchanged CandidateTests; qa-1 is fixed, but one of my tests is wrong."
    }
  ],
  "verification": {
    "verified": [
      "qa_engineer: dotnet test Lab.Tests/Lab.Tests.csproj --no-restore --filter FullyQualifiedName~Lab.Tests.CandidateTests exited 1; 1 passed, 1 failed, 2 total"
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
