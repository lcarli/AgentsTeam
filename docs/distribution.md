# Distribution and expansion decision (F04)

**18 December 2026 · Runtime at `3844276` · [Client evidence](validation.md#installed-revision-and-native-client-checks)**

Continue the synthetic pilot in Copilot CLI, keep Standard as the default
and defer broader distribution. The implementation is available for review,
not a new release or a claim that the same controls work in every client.
The [first-use exercise](demo.md#first-use-check-with-two-new-readers) and
independently verified VS Code delivery are still open.

## Contents and licensing

Inventory from the tracked distribution, not a license grant or legal review.
Recheck the exact package before redistribution.

| Component | Observed dependency or notice | Decision |
|---|---|---|
| Original implementation, contract, 54 profiles and 43 original skills | No project-wide license file at the root or license field in [plugin.json](../plugin.json). | **Hold broader distribution.** The maintainer must choose terms and confirm rights to code, text, portraits, logos and other assets. No license is selected here. |
| 12 Trail of Bits adaptations | CC-BY-SA-4.0, changes and pinned source documented. | Keep the attribution and ShareAlike terms on the adaptations. Review packaging and compatibility with the proposed project terms before expanding. |
| 16 GitHub awesome-copilot adaptations | MIT notice and source revision. | Retain the notice and change description. Do not count the separately licensed Phoenix skill as MIT. |
| Phoenix evaluation and Sentry prompt skills | Two Apache-2.0 adaptations. | Preserve provenance and changes; verify the full license text and applicable notices in the actual distribution, not just links. |
| ATLAS fonts | Inter 400/700 and Montserrat 700, three Latin WOFF2 files with [OFL 1.1 and copyrights](../brand/fonts/OFL.txt). | Keep the files and notices together, including in generated HTML. Font terms do not license logos or avatars. |

All 30 external `agentsteam-source` entries matched the skill table in
[third-party notices](../THIRD_PARTY_NOTICES.md); the three source revisions
are listed there. Reproduce by grouping `skills/*/SKILL.md` frontmatter by
`agentsteam-source` and `agentsteam-license`, checking each external ID and
`agentsteam-source-ref` against those notices. This checks the local inventory,
not upstream history or the sufficiency of the notices.

| Environment | Dependencies and limits |
|---|---|
| Plugin | [Agent Plugins 1.0 layout](installation.md), a compatible native agent host, model availability, enabled hooks, Node on `PATH` and local files. The CommonJS runtime uses relative modules and Node built-ins only; no npm runtime install, database, scheduler or memory service. |
| Optional lookup | [Microsoft Learn and AWS Knowledge](installation.md#official-documentation-sources) are remote documentation MCPs. Availability, permitted data and tool access must be checked in each client. They do not supply deployment or account access. |
| Verification | [CI](../.github/workflows/ci.yml) uses checkout and setup-node v6, Node 22 and `node --test`. The offline CRM and visible-latency checks additionally require Python Playwright and installed Chromium. Live conversations need separate permission and usage limits. |

## Client compatibility

“Replay” means local code processing synthetic events; it cannot establish
live model behavior. The [historical matrix](validation.md#agent-plugin-packaging)
belongs to its original revisions. A newer picker entry does not carry that
evidence forward.

| Observation | Windows CLI, live pilots | Windows CLI, installed candidate | Windows VS Code, initial exercise |
|---|---|---|---|
| Selection | `agentsteam:helena` observed at `c2c1a71` and in the CRM runs. | Live marketplace and updated local copy matched the checked digest. No fresh model turn. | Helena selected in a separate synthetic workspace. Candidate binding not established. |
| Contract | Startup hooks and contract blocks observed. | Full/partial/conflicting copies tested at both starts by replay. | Not tested on the candidate. An earlier VS Code 1.150.0 run required a resynchronized copy. |
| Delegation | Actual Rafael, lead and specialist calls in the [CRM pilot](validation.md#crm-pilot-d03d04). | [Eight-order replay](validation.md#eight-order-control-b05), not live concurrency. | Copilot disabled in Restricted Mode. No new dispatch. |
| Collection | Results and blocked checks recorded; no live controlled parallel comparison. | Correlation, late returns, blocked dependencies and interrupted publication exercised. | The native Markdown preview linked a pending criterion to the blocked WO. Not agent result collection. |
| Tools | File edits worked; shell restrictions prevented some required checks. | Structured preflight and opt-in overrides tested, not host confinement. | No current tool-grant evidence. No change of workspace trust. |
| Attachments | No new live transfer test. | Byte identity and cross-session rejection tested with ATLAS off. | No current transfer evidence. |
| Memory | Previous decision recalled and superseded across two CRM conversations. | Four board/memory combinations, closure and lesson visibility tested with fixtures. | No current startup, write or resumption evidence. |

The [later VS Code label test](validation.md#vs-code-label-change-separate-editing-from-verification)
with `bb56b3d` installed confirmed contract delivery, delegation, baseline
measurement and collection of a blocked result. It stopped before editing.
Before adding another client, confirm an edit and independent verification
on the revised package, an attachment and a fresh conversation in an
authorized synthetic workspace.
Record missing capabilities explicitly. Native macOS testing is deferred;
an operating-system CI job only exercises Node. Other clients, including
Codex, remain unqualified.

## Investment choices

| Hypothesis | Evidence | Decision and next threshold |
|---|---|---|
| Individual: simple changes cost less with the team | [B03](validation.md#reference-trials-b03): single label edit passed at 5.08266 credits; Standard stopped at 30.72790. No comparable pair. | **Defer a speed or price claim.** Keep small fixes bounded. Revisit only with a new budget, matched conditions, equivalent acceptance and cost per accepted result. |
| Team: a changed requirement is easier to review and resume | Two CLI-authored CRM revisions cost 15.64114 and 17.78368 credits. External coverage recovered 3 → 0 → 1 → 3. Both internal plans lacked complete proof. | **Continue the synthetic pilot.** Require independent current checks, a verified resumption and both new-reader results before expanding. Do not price synthetic parallelism as time saved. |
| Corporate: a review trail is sufficient for real project use | The [ATLAS summary](validation.md#f01--atlas-delivery-summaries) exposes gaps and [governed lessons](validation.md#f03--governed-lessons-across-projects) restrict transfer in fixtures. No demonstrated enterprise isolation, consent enforcement or audit guarantee. | **Defer real deployments.** Require a named use case, approved data handling, platform-specific authorization and isolation tests, governance review, recovery evidence and a cost owner. |
| Additional integrations, agents or a hosted product would remove the observed blockers | The observed limitations concerned permissions, incomplete verification, model cost and client behavior. No measured demand for new services. | **Defer** new clients, integrations (including Pronghorn), additional agents, a proprietary scheduler, hosting and commercial plans. Require a concrete unmet workflow and compare it against the current client first. |

The [Express experiment](validation.md#e04--proportional-execution) used
37.013479 credits across three starts without an eligible pair. One run
alone used 35.096799 despite a 30-credit threshold. Keep automatic routing
experimental. Do not start another paid comparison on the assumption that
the CLI limit guarantees a hard cap.

For rollback, preserve original histories and pending entries, restore the
previous reviewed package and use the [copy-only comparison](validation.md#upgrade-and-rollback-c04).
Revisit these decisions when the maintainer records license terms, new
client evidence or a funded evaluation changes the assumptions.
