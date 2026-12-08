# ADR-005: enforced role tools; explicit host-execution boundary

Status: superseded for the laboratory by ADR-008 (host tool allowlists, isolated host profile and command sandbox); Phase 3 identities still apply.

Backend writes the named implementation file on the mission branch. QA writes
only CandidateTests and runs fixed test commands. Security reads scoped files.
Lead has no code tools; documentation can only propose memory. Copilot native
tools and ambient integrations are denied/disabled by the SDK configuration.

RequestPort gates editing and then host code execution. Neither prompt text nor
an agent's own statement can approve either action. Rejection stops the mission.

This is not OS isolation: arbitrary generated .NET code can act as the current
user once approved. Containers, egress, GitHub Apps, RBAC and append-only external
audit storage remain Phase 3. Do not execute untrusted workloads here.
