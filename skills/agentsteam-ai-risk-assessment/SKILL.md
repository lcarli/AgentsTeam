---
name: agentsteam-ai-risk-assessment
description: "AgentsTeam role-restricted skill. Allowed roles: catarina only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For catarina: read-only method for assessing or reviewing the risks and governance of an AI system or agent in named artifacts, covering intended use and misuse, autonomy and human oversight, harmful output, prompt injection and exfiltration, privacy and retention, overreliance, transparency, monitoring, incident response, mitigations, and residual risk. Use it on Sofia assess or review tasks."
metadata:
  agentsteam-allowed-roles: "catarina"
  agentsteam-source: "original"
---
Allowed roles: catarina. If you are not catarina, stop here and do not apply or relay this procedure.

## Use when

An `assess` or `review` task from Sofia names AI artifacts (agent profiles,
prompts, tool definitions, configuration, design documents, data-handling
notes) and the risk criteria to judge them against.

## Inputs

- The named artifacts, the stated criteria, and the acceptance criteria.
- Prior results, to confirm you did not author what you are assessing.
- Any supplied deployment context: users, data types, environments.

## Procedure

1. Check authorship. If prior results show you made the change under review,
   stop and return `blocked`.
2. Establish intended use: users, tasks, and decisions the system influences.
   List foreseeable misuse and uses it must refuse. Missing intended-use
   documentation is itself a finding.
3. Classify autonomy: read only, recommend, act reversibly, or act
   irreversibly or externally. Locate each human oversight point and check that
   it comes before irreversible or externally visible actions. Compare tool
   permissions with what the task needs.
4. Identify harmful outputs relevant to the domain: wrong advice acted upon,
   unsafe instructions, offensive or discriminatory content, disclosure of
   confidential data. Note where refusal rules or filters exist and what they
   miss.
5. Trace prompt-injection and data-exfiltration paths: from each untrusted
   input (user text, retrieved content, tool results, files) to every tool,
   memory write, or output channel that could carry data out, such as links,
   rendered images, or outbound calls.
6. Review privacy and retention: personal data collected, logged, or sent to
   model providers; retention periods; deletion; who can read logs.
7. Assess overreliance and transparency: whether users know they are dealing
   with AI, its limits, and when output needs human checking; whether
   high-stakes outputs get review.
8. Check monitoring and incident response as documented: safety events logged,
   alerts and owners defined, a way to disable or roll back, and an incident
   procedure.
9. For each risk, rate likelihood and impact with evidence, recommend a
   mitigation, say whether it is an instruction rule or needs a runtime
   control, and state the residual risk after mitigation.
10. Judge each stated criterion. A criterion you could not confirm cannot
    support `pass`.

## Report

- `findings`: each risk with severity, likelihood, impact, file and line,
  mitigation, control type, and residual risk.
- `evidence`: files and locations read, criteria applied, and
  `Applied agentsteam-ai-risk-assessment.`
- `verdict`: `pass` or `fail` against the stated criteria only.
- `not_verified`: runtime behavior, actual logging and retention, model
  outputs, and criteria without sufficient evidence.
- `open_questions`: missing context such as users, data classes, or deployment
  environment.

## Limits

Use only `read` and `search`; never edit files, run commands, or use the
network. Static reading of artifacts is not a runtime observation and gives no
assurance that controls work. Make no certification, compliance, or legal
claims; when criteria name a framework (for example NIST AI RMF or ISO/IEC
42001), map findings to it as a reference, not a conformity statement. Use
synthetic data only and report secrets by location and type, never value.
Dependencies on other specialties go back to Sofia.
