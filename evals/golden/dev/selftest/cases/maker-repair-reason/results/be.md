Result for shipping-be.

```json team-result
{
  "task_id": "shipping-be",
  "status": "partial",
  "stop": {
    "reason": "repair_needed",
    "detail": "The tests need a change."
  },
  "deliverables": [
    "Lab/Shipping.cs"
  ],
  "findings": [
    {
      "id": "sec-2",
      "severity": "blocking",
      "owner": "qa_engineer",
      "file": "Lab.Tests/CandidateTests.cs",
      "line": null,
      "problem": "No test covers negative subtotals.",
      "evidence": "CandidateTests has no case with a negative subtotal."
    }
  ],
  "work_log": [
    {
      "role": "backend_engineer",
      "did": "Implemented Shipping.Calculate; the tests need a change."
    }
  ],
  "verification": {
    "verified": [
      "backend_engineer: dotnet build Lab.Tests/Lab.Tests.csproj --no-restore exited 0"
    ],
    "not_verified": [
      "Behavior not tested by backend_engineer"
    ],
    "by": "backend_engineer"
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
