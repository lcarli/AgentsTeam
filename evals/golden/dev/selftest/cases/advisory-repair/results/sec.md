Result for shipping-sec.

```json team-result
{
  "task_id": "shipping-sec",
  "status": "done",
  "stop": null,
  "deliverables": [],
  "findings": [
    {
      "id": "sec-1",
      "severity": "advisory",
      "owner": "backend_engineer",
      "file": "Lab/Shipping.cs",
      "line": null,
      "problem": "Name the 100 threshold as a constant.",
      "evidence": "The literal 100m appears in Shipping.Calculate."
    }
  ],
  "work_log": [
    {
      "role": "security_reviewer",
      "did": "Read Lab/Shipping.cs and Lab.Tests/CandidateTests.cs; one advisory finding."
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
