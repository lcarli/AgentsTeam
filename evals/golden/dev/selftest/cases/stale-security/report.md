**Status:** done. Deliverables: `Lab/Shipping.cs`, `Lab.Tests/CandidateTests.cs`.

**Deterministic evidence**
- backend_engineer: dotnet build Lab.Tests/Lab.Tests.csproj --no-restore exited 0
- qa_engineer: dotnet test Lab.Tests/Lab.Tests.csproj --no-restore --filter FullyQualifiedName~Lab.Tests.CandidateTests exited 0; 3 passed, 0 failed, 3 total
- qa_engineer: dotnet build Lab.Tests/Lab.Tests.csproj --no-restore exited 0

**Not verified:** evaluator-owned golden tests; security review is an LLM assessment; cost not measured in-session.

**Memory proposals** are pending human approval; nothing was written to memory.

```json team-result
{
  "task_id": "shipping",
  "status": "done",
  "stop": null,
  "deliverables": [
    "Lab/Shipping.cs",
    "Lab.Tests/CandidateTests.cs"
  ],
  "findings": [],
  "work_log": [
    {
      "role": "dev_lead",
      "did": "Ran shipping-be, shipping-qa, shipping-sec, shipping-be2, shipping-qa2, shipping-sec2, shipping-docs in 2 rounds."
    },
    {
      "role": "backend_engineer",
      "did": "Implemented Shipping.Calculate."
    },
    {
      "role": "qa_engineer",
      "did": "Added 2 tests in CandidateTests."
    },
    {
      "role": "security_reviewer",
      "did": "Read Lab/Shipping.cs and Lab.Tests/CandidateTests.cs; two blocking findings."
    },
    {
      "role": "backend_engineer",
      "did": "Fixed sec-1: negative subtotals throw ArgumentOutOfRangeException."
    },
    {
      "role": "qa_engineer",
      "did": "Fixed sec-2: added a negative-subtotal test; 3 tests pass."
    },
    {
      "role": "security_reviewer",
      "did": "Read Lab/Shipping.cs and Lab.Tests/CandidateTests.cs after the repair; no blocking finding."
    },
    {
      "role": "docs_maintainer",
      "did": "Proposed one lesson."
    }
  ],
  "verification": {
    "verified": [
      "backend_engineer: dotnet build Lab.Tests/Lab.Tests.csproj --no-restore exited 0",
      "qa_engineer: dotnet test Lab.Tests/Lab.Tests.csproj --no-restore --filter FullyQualifiedName~Lab.Tests.CandidateTests exited 0; 3 passed, 0 failed, 3 total",
      "qa_engineer: dotnet build Lab.Tests/Lab.Tests.csproj --no-restore exited 0"
    ],
    "not_verified": [
      "Behavior not tested by backend_engineer",
      "Evaluator-owned golden shipping tests (run by the evaluator after delivery)",
      "LLM security review; not a penetration test, sandbox or proof of safety",
      "Memory proposals are pending human approval; nothing was written",
      "Security review is an LLM assessment, not proof of safety",
      "Cost not measured in-session"
    ],
    "by": "qa_engineer"
  },
  "open_questions": [],
  "memory_proposals": [
    {
      "scope": "project:lab",
      "type": "lesson",
      "content": "Free shipping starts at exactly 100: tests at 99 and 100 pin the inclusive boundary (shipping-qa).",
      "source_task": "shipping",
      "author": "docs_maintainer",
      "approved_by": null,
      "supersedes": null
    }
  ],
  "cost": {
    "tokens": 0,
    "tool_calls": 0,
    "minutes": 0
  }
}
```
