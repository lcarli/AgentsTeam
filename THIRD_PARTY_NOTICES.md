# Third-party notices

Some AgentsTeam skills are adapted from public skill repositories. Each one is
a condensed, changed version for AgentsTeam: written for static read and search
only, with no subagents, no commands, no network, and no file deliverables, and
with the output moved into the generic specialist report. Each adapted
`SKILL.md` carries `agentsteam-source: "external"`, the pinned source in
`agentsteam-source-ref`, and its license in `agentsteam-license`.

Original AgentsTeam skills have `agentsteam-source: "original"` and are not
listed here.

## Activity board fonts

The board embeds unmodified Latin WOFF2 files from
[@fontsource/inter 5.3.1](https://www.npmjs.com/package/@fontsource/inter/v/5.3.1)
(400 and 700) and
[@fontsource/montserrat 5.3.1](https://www.npmjs.com/package/@fontsource/montserrat/v/5.3.1)
(700). The [SIL Open Font License 1.1 and copyright notices](brand/fonts/OFL.txt)
are distributed with the fonts and included in the generated HTML.

## Trail of Bits skills

- Source: https://github.com/trailofbits/skills
- Pinned revision: `c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5`
- License: Creative Commons Attribution-ShareAlike 4.0 International
  (CC-BY-SA-4.0), https://creativecommons.org/licenses/by-sa/4.0/
- Changes were made, as described above. Under the ShareAlike term, the
  adapted skills below are also licensed CC-BY-SA-4.0.

| AgentsTeam skill | Source path | Allowed role |
|---|---|---|
| `agentsteam-variant-analysis` | `plugins/variant-analysis/skills/variant-analysis` | diego |
| `agentsteam-fp-check` | `plugins/fp-check/skills/fp-check` | diego |
| `agentsteam-sharp-edges` | `plugins/sharp-edges/skills/sharp-edges` | diego |
| `agentsteam-cvss-scoring` | `plugins/cvss-scoring/skills/cvss-scoring` | amanda |
| `agentsteam-agentic-actions-audit` | `plugins/agentic-actions-auditor/skills/agentic-actions-auditor` | felipe |
| `agentsteam-differential-review` | `plugins/differential-review/skills/differential-review` | eduardo |
| `agentsteam-regression-adjudication` | `plugins/regression-hunt/skills/adjudicate-regression` | igor |
| `agentsteam-post-fix-validation` | `plugins/post-patch-validation/skills/post-patch-validation` | caio |
| `agentsteam-property-based-testing` | `plugins/property-based-testing/skills/property-based-testing` | pedro |
| `agentsteam-mutation-review` | `plugins/mutation-testing/skills/mutation-testing` | pedro |
| `agentsteam-triage-brocards` | `plugins/vulnerability-triage-brocards/skills/vulnerability-triage-brocards` | amanda |
| `agentsteam-supply-chain-review` | `plugins/supply-chain-risk-auditor/skills/supply-chain-risk-auditor` | amanda |

Two of these are weak adaptations. `agentsteam-supply-chain-review` keeps only
the upstream coverage-table idea and its "never call a dependency set safe"
rule; the static checks are original AgentsTeam additions because the upstream
method needs scripts and network access. `agentsteam-mutation-review` keeps only
the hand-reasoned equivalent-mutant and survivor-to-test method; it runs no
mutation tool.

## GitHub awesome-copilot

- Source: https://github.com/github/awesome-copilot
- Pinned revision: `ecb02268b515947916b88e818aa253de7cab48e0`
- License: MIT. Changes were made, as described above.

| AgentsTeam skill | Source path | Allowed role |
|---|---|---|
| `agentsteam-actions-hardening` | `skills/github-actions-hardening` | felipe |
| `agentsteam-threat-model-update` | `skills/threat-model-analyst` | samuel |
| `agentsteam-test-gap-audit` | `skills/test-gap-audit` | pedro |
| `agentsteam-reproduction-brief` | `skills/bug-reproduction-brief` | marcelo-nunes |
| `agentsteam-sql-code-review` | `skills/sql-code-review` | fernanda |
| `agentsteam-sql-object-impact` | `skills/sql-object-impact-analysis` | fernanda |
| `agentsteam-api-drift-check` | `skills/api-breaking-change-detector` | rodrigo |
| `agentsteam-protobuf-grpc-review` | `skills/protobuf-grpc-api-review` | rodrigo |
| `agentsteam-incident-postmortem` | `skills/incident-postmortem` | camila |
| `agentsteam-azure-waf-checklist` | `skills/azure-well-architected-review` | andre |
| `agentsteam-aws-waf-checklist` | `skills/aws-well-architected-review` | ricardo |
| `agentsteam-gdpr-requirements` | `skills/gdpr-compliant` | elisa |
| `agentsteam-owasp-agentic-review` | `skills/agent-owasp-compliance` | catarina |
| `agentsteam-mcp-config-audit` | `skills/mcp-security-audit` | laura |
| `agentsteam-agentic-eval` | `skills/agentic-eval` | beatriz |
| `agentsteam-search-quality` | `skills/qdrant-search-quality` | natasha |

One skill in the same repository declares its own license and is listed in the
next section instead.

```
MIT License

Copyright GitHub, Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Arize Phoenix evals skill (hosted in awesome-copilot)

- Source: https://github.com/github/awesome-copilot
- Pinned revision: `ecb02268b515947916b88e818aa253de7cab48e0`
- Author and license: the skill's own frontmatter declares `license: Apache-2.0`
  and `author: oss@arize.com`, so it is licensed Apache-2.0 here, not MIT.
  License text: https://www.apache.org/licenses/LICENSE-2.0
- Changes were made, as described above. All Phoenix client, tracing and
  instrumentation code was removed.

| AgentsTeam skill | Source path | Allowed role |
|---|---|---|
| `agentsteam-eval-design` | `skills/phoenix-evals` | otavio |

## Sentry skills

- Source: https://github.com/getsentry/skills
- Pinned revision: `c6bfe453920f579a497019f3b03e8adbf182c32d`
- License: Apache License 2.0, https://www.apache.org/licenses/LICENSE-2.0.
  The repository `LICENSE` reads "Copyright 2025 Functional Software, Inc. dba
  Sentry". The repository has no `NOTICE` file at this revision.
- Changes were made, as described above. Vendor and model names and live-model
  scoring were removed.

| AgentsTeam skill | Source path | Allowed role |
|---|---|---|
| `agentsteam-prompt-optimizer` | `skills/prompt-optimizer` | beatriz |
