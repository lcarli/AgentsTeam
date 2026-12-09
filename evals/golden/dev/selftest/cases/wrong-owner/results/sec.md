Result for shipping-sec.

```json team-result
{
  "task_id": "shipping-sec",
  "status": "partial",
  "stop": {
    "reason": "repair_needed",
    "detail": "sec-1 must be fixed."
  },
  "deliverables": [],
  "findings": [
    {
      "id": "sec-1",
      "severity": "blocking",
      "owner": "qa_engineer",
      "file": "Lab/Shipping.cs",
      "line": 5,
      "problem": "Negative subtotals are accepted; the brief requires ArgumentOutOfRangeException.",
      "evidence": "Shipping.Calculate has no check for subtotal < 0."
    }
  ],
  "work_log": [
    {
      "role": "security_reviewer",
      "did": "Read Lab/Shipping.cs and Lab.Tests/CandidateTests.cs; one blocking finding."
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
