Loop finished.

```json team-result
{
  "task_id": "shipping",
  "status": "blocked",
  "stop": {
    "reason": "invalid_input",
    "detail": "shipping-be used a checker's stop reason."
  },
  "deliverables": [
    "Lab/Shipping.cs"
  ],
  "findings": [],
  "work_log": [
    {
      "role": "dev_lead",
      "did": "Ran shipping-be in 1 round."
    },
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
      "Behavior not tested by backend_engineer",
      "Security review is an LLM assessment, not proof of safety",
      "Cost not measured in-session",
      "Evaluator-owned golden shipping tests (run by the evaluator after delivery)"
    ],
    "by": "dev_lead"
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
