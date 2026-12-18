# CRM follow-ups in four minutes

[AgentsTeam](../README.md) · [Installation](installation.md) · [Full pilot evidence](validation.md#crm-pilot-d03d04)

**Goal:** see why a working filter can lose its acceptance when one date
rule changes. This is a replay of two reviewed, synthetic implementations,
not a live chat. No model, plugin installation, CRM account or customer
data is needed.

Before presenting, use a reviewed checkout with Node.js, Python on `PATH`
as `python`, Python Playwright and its Chromium browser. In a disposable
Python environment missing the browser tools, install them ahead of time:
`python -m pip install playwright` then `python -m playwright install chromium`.
The timed demo starts after setup.

| Time | Show | What to look for |
|---|---|---|
| 0:00–0:45 | “My salespeople forget to follow up.” Choose a list, not notifications. Keep the current table and keyboard flow. | The decision is whether **today** counts. Start with open rows strictly before 18 December 2026 in Toronto. |
| 0:45–1:30 | Run the two commands below from the checkout. | The diagnostic identifies the package. The replay checks scope, date, seller and keyboard on each version. A missing browser is a gap, not a pass. |
| 1:30–2:30 | Compare `first` and `second` with the [pilot's hashes and rows](validation.md#crm-pilot-d03d04). | Only `filter.js` changes: `<` becomes `<=`. Seller A now sees IDs 1 and 2, not tomorrow or a completed item. Seller B still sees only ID 5. Completing a row removes it and restores focus. |
| 2:30–3:15 | Read `coverage` and `stale` in the output. | 3/3 before, **0/3** on the new bytes, 1/3 after the date check, 3/3 only after both dependents. The original pass belongs to the earlier revision. |
| 3:15–4:00 | Find the two decisions in the pilot record and compare the client's verdict with the external checks. | The fresh chat recovered the first rule and superseded it. Internal checks were incomplete (0/1 accepted per chat). The later external 3/3 does not change that. The replay does not exercise memory. |

```shell
node scripts/doctor.cjs
node evals/crm.cjs --replay
```

The [replay](../evals/crm.cjs) creates and removes two temporary projects.
If it fails, keep the exit code and the first missing check. Correct setup
or inspect the [negative controls](../tests/scenarios.test.cjs); do not
count an unrun check as an acceptance. For a separate, potentially billable
client exercise use [the original script and permissions](validation.md#crm-pilot-d03d04).

## First-use check with two new readers

Give each person a fresh checkout, the README and the same task: reproduce
the first delivery, explain the change in results, and point out what the
client did not verify. Do not show the evidence location in advance.
Start the clock when the reader opens the README, include setup, and note
time to the first verified replay. Stop separately when the reader finds
the evidence and a limitation. Count questions and log the exact step that
needed help. Record missing tools or an incomplete attempt rather than a
made-up time. Use anonymous rows, no chat logs or account details.

| Reader | Revision / OS | Time to replay / evidence | Questions | Help needed at | Correct result and limitation found |
|---|---|---|---|---|---|
| A | Not run | — | — | — | Pending |
| B | Not run | — | — | — | Pending |

Acceptance requires **both** readers to reproduce the task and locate the
evidence and limits. Automation and a presenter reading the script do not count.
