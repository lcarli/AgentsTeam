Implemented the shipping rule.

```json team-result
{
  "task_id": "shipping-be",
  "status": "done",
  "deliverables": [
    "Lab/Shipping.cs"
  ],
  "work_log": [
    {
      "role": "backend_engineer",
      "did": "Implemented Shipping.Calculate."
    }
  ],
  "verification": {
    "verified": [
      "backend_engineer: dotnet build Lab.Tests/Lab.Tests.csproj --no-restore exited 0"
    ],
    "not_verified": [
      "Behavior tests are written and run by qa_engineer"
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
