Result for shipping-qa.

```json team-result
{
  "task_id": "shipping-qa",
  "status": "blocked",
  "stop": {
    "reason": "denied",
    "detail": "The host refused dotnet test Lab.Tests/Lab.Tests.csproj --no-restore --filter FullyQualifiedName~Lab.Tests.CandidateTests; no test ran."
  },
  "deliverables": [
    "Lab.Tests/CandidateTests.cs"
  ],
  "findings": [],
  "work_log": [
    {
      "role": "qa_engineer",
      "did": "Added 2 tests in CandidateTests; the host refused the test command."
    }
  ],
  "verification": {
    "verified": [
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
