Shipping change routed and checked.

```json team-result
{
  "task_id": "shipping",
  "status": "done",
  "deliverables": [
    "Lab/Shipping.cs",
    "Lab.Tests/CandidateTests.cs"
  ],
  "work_log": [
    {
      "role": "dev_lead",
      "did": "Routed shipping-be, shipping-qa, shipping-sec and shipping-docs in order."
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
      "did": "Reviewed Lab/Shipping.cs and Lab.Tests/CandidateTests.cs; no blocking finding."
    },
    {
      "role": "docs_maintainer",
      "did": "Proposed one lesson."
    }
  ],
  "verification": {
    "verified": [
      "backend_engineer: dotnet build Lab.Tests/Lab.Tests.csproj --no-restore exited 0",
      "qa_engineer: dotnet test Lab.Tests/Lab.Tests.csproj --no-restore --filter \"FullyQualifiedName~Lab.Tests.CandidateTests\" exited 0; 2 passed, 0 failed, 2 total"
    ],
    "not_verified": [
      "Evaluator-owned golden shipping tests (run by the evaluator after delivery)",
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
