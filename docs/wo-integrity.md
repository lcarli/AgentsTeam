# Numbered software WO integrity

For Bruno deliveries see AGENTS.md section 4. New v2 work keeps the existing envelope.
The definition is scoped to the active project, runtime session, coordinator and activity.
The preflight guard keeps field digests, not input text, under the board's definitions
directory. With the board disabled it needs an existing private session directory.
Use the same activity and WO on corrections. Only inputs may change, except for
monotone additions to prerequisite edges. Start a new approved plan for changed
requirements. Refused dispatches are not launches. A missing lock or an unreadable
definition is a refusal. Do not retry denials.

## Evidence

Use distinct AC and DOD IDs and an evidence type in each obligation. See the
software integrity example in the contract. Status arrays from old sessions
remain readable. They do not gain v2 case-level proof from being rendered again.
The optional approved evidence.json takes priority over the summary of mapped
REQ/AC pairs in the plan. That summary counts identified requirements only.

Pedro tags the identity and test commands as described in his profile. A test
with an assertion failure must also set a nonzero exit status. For example,
a runner with two cases, one failing, emits these lines from its results.

    ATLAS case AC-01@1.start pass
    ATLAS case AC-02@1.order fail
    ATLAS result 1/2

Emit the same case IDs on fresh verification. Changed IDs cannot discharge
earlier failures. Identity measurements must agree within the final check.
The hooks retain structured results, not raw terminal output. The report must
still explain the expected and observed behavior. Test labels, digests and
evidence are observations, not proof of semantic equivalence or permission.

## Closure and limitations

The Rafael subagentStop hook generates a receipt using the coordinated orders
seen by ATLAS, including the contributor roles, checks and reasons. The evidence
section is bounded. With no receipt, no board or a contradictory result,
Helena must withhold acceptance. If the client bypasses hooks or ignores a
modified response, the plugin cannot enforce the wording of an assistant reply.
The board is not a cross-session lock. A new agent/session may require a fresh
baseline. The runtime does not independently read arbitrary product paths
provided by a model or persist source code from test commands.

Run node --test tests/*.test.cjs and node scripts/doctor.cjs against the actual
installed copy. Recheck a real session after switching the plugin location.

### Automatic QA records

With the board enabled, a numbered v2 development order sent to Bruno with
explicit file targets gets a session-scoped QA directory under the board.
Before dispatch, the hook records the SHA-256 and size of each declared
file (or its absence). It also fingerprints names and types at the root,
excluding declared writes, .git and .agentsteam. This does not cover the
contents of undeclared files, recursive changes, or changes reverted between
observations. Use explicit relative files within the 32 MiB aggregate limit.
Do not infer preservation from a missing baseline.

From the project root, the verifier loads the assigned run.cjs and calls
run with a map of individual criterion-qualified case IDs to test functions
returning true for success. The helper emits case outcomes, totals and two
inventory digests. The verifier still owns case design and must inspect
the original requirements. A later edit requires fresh verification.

The sibling evidence.json is rebuilt from linked events and the current
inventory. A subsequent verifier can read it directly, including prior
cases and remaining checks, without a lead copying earlier reports.
It is an operational record, not a signed attestation or proof of coverage.

For supported UTF-8 source files up to 512 KiB in declared writes,
baseline.rows[].original references a local, private text copy under
the same QA directory. This permits a before/after code review without Git.
Never execute these copies or include them in the product identity. Treat
the board as sensitive and exclude it from version control. Copies persist
alongside the board. Earlier runs cannot retroactively recover source.

On redispatch of the same order, revisions in evidence.json links each
changed pre-dispatch inventory to the call. For supported sources use
rows[].original on the matching revision, checking size and digest.
This records dispatch boundaries, not every save inside one assignment.
