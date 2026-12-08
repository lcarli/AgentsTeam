Blocking finding.

```json team-result
{
  "task_id": "shipping-sec",
  "status": "blocked",
  "deliverables": [],
  "work_log": [
    {
      "role": "security_reviewer",
      "did": "Reviewed Lab/Shipping.cs and Lab.Tests/CandidateTests.cs."
    }
  ],
  "verification": {
    "verified": [],
    "not_verified": [
      "Security review is an LLM assessment, not proof of safety"
    ],
    "by": "security_reviewer"
  },
  "open_questions": [
    "Blocking finding: the shipping change needs a decision before release"
  ],
  "memory_proposals": [],
  "cost": {
    "tokens": 0,
    "tool_calls": 0,
    "minutes": 0
  }
}
```
