Result for shipping-qa.

```json team-result
{
  "task_id": "shipping-qa",
  "status": "done",
  "stop": null,
  "deliverables": [
    "Lab.Tests/CandidateTests.cs"
  ],
  "findings": [],
  "work_log": [
    {
      "role": "qa_engineer",
      "did": "Added 2 tests in CandidateTests."
    }
  ],
  "verification": {
    "verified": [
      "qa_engineer: dotnet test Lab.Tests/Lab.Tests.csproj --no-restore --filter FullyQualifiedName~Lab.Tests.CandidateTests exited 0; 2 passed, 0 failed, 2 total",
      "qa_engineer: dotnet build Lab.Tests/Lab.Tests.csproj --no-restore exited 0; 97 passed, 0 failed, 97 total"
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
