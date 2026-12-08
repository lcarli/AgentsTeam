# ADR-003: versioned contracts before agent output

Status: accepted; since ADR-008 the JSON Schemas are the only contract (C# records removed) and timeouts come from the brief budget.

TaskBrief, TeamResult, ApprovalRequest and MemoryEntry have embedded JSON Schema
Draft 2020-12 contracts under contracts/v1 and C# records. Invalid fields,
duplicates, unknown members, null required values and invalid scopes fail closed.
Responses must be JSON payloads; prose is not reinterpreted as a successful task.

Agent timeout: six minutes or remaining active mission budget, whichever is
smaller. Automatic LLM retries: zero, because writes may already have occurred.
Repeated approved tool use remains counted against the mission budget.
Completed receipts are reusable; interrupted roles without receipts are blocked.
