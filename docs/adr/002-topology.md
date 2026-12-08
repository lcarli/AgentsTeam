# ADR-002: bounded sequential topology

Status: accepted; implemented with Markdown agents since ADR-008.

The target remains a tree with maximum depth three and no lateral delegation.
Phase 1 uses one fixed development workflow: lead, backend, QA, security reviewer,
documentation maintainer. There is no orchestrator agent or cross-team call yet.

Fixed routing reduces role confusion and allows deterministic recovery. Each
role gets a fresh Copilot session and only task-scoped context/results.
