# ADR-004: project-scoped read-only memory

Status: accepted for Phase 1; since ADR-008 implemented by the `project-memory` skill instead of ProjectMemoryProvider.

ProjectMemoryProvider is an AIContextProvider that reads only the named project's
brief and relevant documents plus optional team conventions. All content is
untrusted user-message data, never system instructions. No automatic write-back.

Only docs_maintainer can call propose_memory. Its project namespace, source,
author and null approval are fixed by the tool. Proposals remain in the mission
queue. Approval/commit/promotion/expiry and cross-project canary benchmarks are
Phase 4 work, not an implicit write path.
