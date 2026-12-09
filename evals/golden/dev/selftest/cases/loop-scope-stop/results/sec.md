Result for shipping-sec.

```json team-result
{
  "task_id": "shipping-sec",
  "status": "partial",
  "stop": {
    "reason": "repair_needed",
    "detail": "sec-1 needs a change outside scope.in."
  },
  "deliverables": [],
  "findings": [
    {
      "id": "sec-1",
      "severity": "blocking",
      "owner": "backend_engineer",
      "file": "Lab/Lab.csproj",
      "line": null,
      "problem": "The fix needs a project setting that the change relies on.",
      "evidence": "Lab/Lab.csproj sets AllowUnsafeBlocks to true."
    }
  ],
  "work_log": [
    {
      "role": "security_reviewer",
      "did": "Read Lab/Shipping.cs and Lab.Tests/CandidateTests.cs; the fix needs a project file change."
    }
  ],
  "verification": {
    "verified": [],
    "not_verified": [
      "LLM security review; not a penetration test, sandbox or proof of safety"
    ],
    "by": "security_reviewer"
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
