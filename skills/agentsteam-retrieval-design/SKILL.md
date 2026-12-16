---
name: agentsteam-retrieval-design
description: "AgentsTeam role-restricted skill. Allowed roles: natasha only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For natasha: method for designing or implementing knowledge retrieval and context selection, covering corpus and access-control model, chunking, metadata and filters, lexical, vector, or hybrid retrieval, reranking, context budget and ordering, permission-aware retrieval, a labeled-query evaluation plan, and failure analysis of supplied results. Use it on Sofia design or implement tasks for retrieval."
metadata:
  agentsteam-allowed-roles: "natasha"
  agentsteam-source: "original"
---
Allowed roles: natasha. If you are not natasha, stop here and do not apply or relay this procedure.

## Use when

A `design` or `implement` task from Sofia concerns indexing a corpus,
retrieving from it, or selecting what retrieved content enters a prompt.

## Inputs

- Objective, scope, target files, acceptance criteria, and expected evidence.
- Corpus description: document types, size, languages, update rate, owners.
- The access-control model and where permissions come from.
- Example queries, latency or context limits, and any supplied evaluation
  results.

## Procedure

1. Describe the corpus and its access model: who may see which documents (per
   document, tenant, or role), how permissions sync, and how deletions and
   revocations reach the index.
2. Choose chunking from document structure (headings, sections, tables, code)
   with size and overlap and the reason for each. Keep the title and section
   path with each chunk; do not split tables or code blocks.
3. Define metadata and filters: document identifier, version, date, source,
   language, tenant, and access labels. Mark which filters are mandatory.
4. Choose lexical, vector, or hybrid retrieval from the query mix: identifiers
   and exact terms favor lexical, paraphrases favor vector. For hybrid, name
   the fusion method. Mark the embedding model and its limits unverified unless
   supplied.
5. Decide on reranking: candidate count, expected gain, and latency and cost
   trade-off.
6. Set the context budget: tokens reserved for instructions, history, and
   answer; maximum chunks; near-duplicate removal; ordering; citation
   metadata. Delimit retrieved text as untrusted data that cannot change
   instructions.
7. Enforce permissions inside the retrieval query, before ranking. Never rely
   on prompt instructions or post-filtering by the model. Include the caller's
   identity in any cache key.
8. Plan evaluation: a labeled synthetic query set with relevant document
   identifiers, covering keyword, paraphrase, multi-hop, no-answer, and
   permission-restricted queries. Name metrics (recall@k, precision@k,
   groundedness of answers, and a permission-leak count that must be zero) and
   thresholds from the criteria. Leave the measurement to evaluation.
9. Analyze failures only from results supplied in the task, classifying each
   miss: not indexed, bad chunk boundary, vocabulary mismatch, filter error,
   ranking, or context truncation. Never invent metric values.
10. For `design`, return alternatives, trade-offs, and a recommendation without
    changing files. For `implement`, edit only target files and reread each.

## Report

- `findings`: retrieval decisions with reasons, permission risks, and
  classified failures, with file and line.
- `evidence`: files read, exact changes, the evaluation plan, and
  `Applied agentsteam-retrieval-design.`
- `not_verified`: retrieval quality, latency, index builds, and all metrics,
  since you run no commands.
- `open_questions`: unknown access model, corpus, or thresholds.
- Needs for measurement, pipelines, or prompt changes go back to Sofia.

## Limits

No command execution, index builds, embedding calls, or network. Edit only
files inside the assigned scope. Use synthetic data only; report secrets by
location and type, never value. Your self-checks are not independent
verification.
