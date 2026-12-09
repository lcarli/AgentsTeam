Result for shipping-sec.

```json team-result
{
  "task_id": "shipping-sec",
  "status": "partial",
  "stop": {
    "reason": "repair_needed",
    "detail": "sec-1 in the implementation and sec-2 in the tests must be fixed."
  },
  "deliverables": [],
  "findings": [
    {
      "id": "sec-1",
      "severity": "blocking",
      "owner": "backend_engineer",
      "file": "Lab/Shipping.cs",
      "line": 5,
      "problem": "Negative subtotals are accepted; the brief requires ArgumentOutOfRangeException.",
      "evidence": "Shipping.Calculate has no check for subtotal < 0."
    },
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
      "role": "security_reviewer",
      "did": "Read Lab/Shipping.cs and Lab.Tests/CandidateTests.cs; two blocking findings."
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
