Result for shipping-sec.

```json team-result
{
  "task_id": "shipping-sec",
  "status": "partial",
  "stop": {
    "reason": "repair_needed",
    "detail": "sec-2 in the tests must be fixed."
  },
  "deliverables": [],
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
      "role": "security_reviewer",
      "did": "Read Lab/Shipping.cs and Lab.Tests/CandidateTests.cs; one blocking finding in the tests."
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
