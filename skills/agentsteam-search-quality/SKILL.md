---
name: agentsteam-search-quality
description: "AgentsTeam role-restricted skill. Allowed roles: natasha only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For natasha: diagnose poor retrieval quality from supplied queries and results with an ordered ladder, checking chunk boundaries, exact-search baselines, index and filter settings, and embedding fit, then pick a vendor-neutral strategy by symptom such as hybrid search, rank fusion, reranking, diversification, or score boosting. Use it on Sofia design or implement tasks to fix search that returns wrong, missing, or redundant results."
metadata:
  agentsteam-allowed-roles: "natasha"
  agentsteam-source: "external"
  agentsteam-source-ref: "github/awesome-copilot@ecb02268b515947916b88e818aa253de7cab48e0:skills/qdrant-search-quality"
  agentsteam-license: "MIT"
---
Allowed roles: natasha. If you are not natasha, stop here and do not apply or relay this procedure.

Adapted from github/awesome-copilot (skills/qdrant-search-quality), licensed MIT. Condensed and changed for static read and search only. See THIRD_PARTY_NOTICES.md.

## Use when

An accepted `design` or `implement` assignment from Sofia reports that search
or retrieval returns wrong, missing, redundant, or badly ordered results and
asks for a diagnosis or a change to the retrieval pipeline. It complements
`agentsteam-retrieval-design`, which covers the initial design; this skill
covers diagnosing a pipeline that already underperforms.

## Inputs

- Example queries with the results returned and the results expected.
- The chunking, embedding, index, filter, and ranking configuration, as files.
- Any recall or relevance measurements already taken.
- Target files for `implement`.

## Procedure

1. List the bad queries and sort each by symptom: expected keyword not matched,
   right documents present but ranked low, right documents absent, results
   near-duplicates, or results too narrow. Fix the pipeline by symptom, not by
   a favorite technique.
2. Check chunk boundaries first. Read sampled chunks for splits mid-sentence,
   mid-table, or away from their heading. Bad boundaries can cost a large share
   of quality, and no later tuning repairs them.
3. Establish a baseline: for a sample of queries, compare approximate results
   with exact (brute-force) results and compute recall at k, aiming above
   about 95 percent. If no exact results are supplied, name this as the first
   measurement to run.
4. Read the baseline. If exact search is also poor, the problem is the embedding
   model, the chunks, or the query, not the index; go to step 6. If exact search
   is good and approximate search is poor, tune the index (search breadth,
   graph connectivity, build effort), check quantization that lacks rescoring or
   oversampling, and check filters that are too restrictive or applied to
   fields without an index.
5. Test the embedding model only after the above. Compare the top few candidate
   models on 100 to 1000 representative queries by recall at 10, using the same
   chunks, before changing the model.
6. Apply a strategy for the symptom:
   - Missing keyword or identifier matches: hybrid dense plus sparse retrieval,
     with fusion by reciprocal rank as the default; give the sparse side a
     larger candidate limit for technical text, and check tokenization for
     non-English content.
   - Right documents ranked low: rerank the top candidates with a cross-encoder
     or late-interaction model, as a second stage.
   - Right documents not found: add a relevance-feedback step and tune it per
     dataset.
   - Redundant results: diversify with maximal marginal relevance, starting
     near 0.5.
   - Steering: positive and negative example documents.
   - Business signals such as recency or authority: boost scores explicitly and
     document the weights.
7. Avoid known traps: tuning the index before confirming the embedding fit,
   adding hybrid search before dense quality is confirmed, using binary
   quantization without rescoring, and skipping baseline numbers.
8. Change one factor at a time and re-measure the same query set. Keep a table
   of change, metric before and after, and decision. Mark every number not
   supplied as an assumption or `not_run`.
9. For `design`, return the diagnosis, ranked fixes, and a measurement plan
   without changing files. For `implement`, edit only the assigned
   configuration or code and reread each changed file.

## Report

- `findings`: each symptom, its stage in the ladder, the likely cause, and the
  recommended strategy, with file and line.
- `evidence`: files read, query results examined, exact changes, and the line
  "Applied agentsteam-search-quality."
- `not_verified`: recall and relevance after the change, index behavior at real
  volume, and any measurement not supplied; report these as `not_run`.
- `open_questions`: missing expected results, latency budget, or filters.
- Needs for storage, infrastructure, or evaluation work go back to Sofia.

## Limits

Use only `read`, `search`, and `edit`, and edit only the assigned files. Run no
commands, build no index, make no model calls, and use no network. Vendor
settings are named generically; map them to the supplied system without
guessing its interface. Use synthetic data; report any secret by location and
type only. Your diagnosis is a self-check, not independent evaluation. Needs
for other specialties go to Sofia in the report.
