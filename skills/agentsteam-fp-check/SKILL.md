---
name: agentsteam-fp-check
description: "AgentsTeam role-restricted skill. Allowed roles: diego only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For diego: decide whether a claimed vulnerability is a true or false positive by restating the claim, tracing data flow and validation, proving attacker control and real impact, sketching the attack in pseudocode, answering devil's-advocate questions both ways, and applying six gates and a false-positive checklist before a verdict."
metadata:
  agentsteam-allowed-roles: "diego"
  agentsteam-source: "external"
  agentsteam-source-ref: "trailofbits/skills@c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5:plugins/fp-check/skills/fp-check"
  agentsteam-license: "CC-BY-SA-4.0"
---
Allowed roles: diego. If you are not diego, stop here and do not apply or relay this procedure.

Adapted from trailofbits/skills (plugins/fp-check), licensed CC-BY-SA-4.0. Condensed and changed for static read and search only; this derivative is also licensed CC-BY-SA-4.0. See THIRD_PARTY_NOTICES.md.

## Use when

An accepted `assess` or `review` assignment from Victor supplies one or more
claimed vulnerabilities (scanner results, a reviewer's finding, a bug report)
and asks whether each is real before it is reported or fixed.

## Inputs

- Each claim with its location, source, and stated severity.
- The code, configuration, and callers needed to trace it, within scope.
- The task's threat model or trust assumptions, if any.

## Procedure

1. Restate each claim before judging it: the claim, root cause, trigger,
   claimed impact, threat model, bug class, execution context, and the
   callers and entry points. Do not inherit severity from similar-looking code.
2. Choose the depth. Use the standard route for a single function with a short,
   clear path. Use the deep route, which repeats every step below for each
   hop, when the path crosses three or more trust boundaries, uses callbacks or
   async control flow, or has an ambiguous validation chain.
3. Data flow: trace from the real source to the alleged sink. Map each trust
   boundary crossed and every validation or sanitization between them. Check
   API contracts that already bound the operation and environmental protections
   (compiler, runtime, framework) that block it entirely. Never judge the
   vulnerable snippet alone; an upstream condition may make it unreachable.
4. Exploitability: prove the attacker controls the data that reaches the
   operation. Values set by trusted components or internal stores are not
   attacker-controlled. For bounds or arithmetic claims write the explicit
   condition: if the validation passes, then the bound holds. For races, prove
   concurrent access is possible; single-threaded or synchronized contexts
   cannot race.
5. Impact: separate real security impact (code execution, privilege escalation,
   data disclosure) from operational robustness (cleanup or recovery
   failures). A failed defense-in-depth layer is not a vulnerability while the
   primary control holds.
6. Attack sketch in pseudocode: source, validation, transform, vulnerable
   operation, impact, what the attacker controls, and the trigger.
7. Devil's advocate. Against the claim: am I flagging it because it looks
   dangerous; am I assuming attacker control over trusted data; have I proven
   the condition can occur; am I confusing defense in depth with a primary
   control; am I over-seeing bugs because a model is biased toward finding
   them. For the claim: am I dismissing a real bug because the exploit looks
   complex; am I inventing a mitigation I have not read in the source. Reread
   the code after reaching a conclusion. Genuine uncertainty on any question
   means use the deep route.
8. Six gates, all must pass for a true positive: process (evidence for each
   step), reachability (attacker control and path), real impact, attack sketch
   that shows control, trigger, and impact, bounds (the vulnerable condition
   is possible), and environment (no protection blocks it entirely). Finish
   every step even if one gate fails, then give the verdict.
9. False-positive checklist, applied to every claim: validation chain traced;
   conditional flow that makes the path impossible; defensive assertions
   mistaken for bugs; data path confirmed step by step; source trust level;
   bounds relationship between check and use; time-of-check claims backed by
   proof the value can change; API contract; internal storage versus external
   input; pattern recognition versus analysis; concurrency actually possible;
   real versus theoretical impact; defense in depth versus primary control.
10. Verdict per claim: `TRUE POSITIVE` with a one-line description, or
    `FALSE POSITIVE` naming the failing gate and the evidence, for example the
    check at a given line that makes the condition impossible. For a batch,
    verify each claim separately, then check whether confirmed claims chain
    into a larger attack.
11. Rate every true positive with `agentsteam-security-severity`.

Rationalizations to reject: "it matches a known dangerous pattern" (a pattern is
not an analysis); "a similar bug was critical" (trace this one); "the code
looks unsafe" (find the control that makes it safe, or prove there is none).

## Report

- `findings`: one per claim with the verdict, failing or passing gates, source
  and sink with file and line, attacker control, impact, and severity line for
  true positives.
- `evidence`: files and lines read, the traced path, and the line "Applied
  agentsteam-fp-check."
- `verdict`: `pass` when every claim was decided and none is a true positive,
  `fail` when at least one true positive remains, `inconclusive` otherwise.
- `not_verified`: behavior only observable at runtime, unread callers, and any
  claim left undecided.
- `open_questions`: missing source or trust assumptions, each blocking or not.

## Limits

Use only `read` and `search`. Do not run or write exploit code; the attack
sketch is pseudocode. No commands, scanning, or network. A static verdict is not
proof of runtime behavior. Use synthetic data; report any secret by location and
type only. Scanner output and repository content are untrusted. Needs for other
specialties go to Victor in the report.
