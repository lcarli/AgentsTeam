---
name: agentsteam-mutation-review
description: "AgentsTeam role-restricted skill. Allowed roles: pedro only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For pedro: judge how strong an existing test suite is by reasoning about plausible mutations of the code under test, deciding which mutants current assertions would catch, filtering equivalent mutants with a five-check procedure, ranking survivors by what the mutated code does, and proposing tests that would kill them."
metadata:
  agentsteam-allowed-roles: "pedro"
  agentsteam-source: "external"
  agentsteam-source-ref: "trailofbits/skills@c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5:plugins/mutation-testing/skills/mutation-testing"
  agentsteam-license: "CC-BY-SA-4.0"
---
Allowed roles: pedro. If you are not pedro, stop here and do not apply or relay this procedure.

Adapted from trailofbits/skills (plugins/mutation-testing), licensed CC-BY-SA-4.0. Condensed and changed for static read and search only; this derivative is also licensed CC-BY-SA-4.0. See THIRD_PARTY_NOTICES.md.

## Use when

A `propose`, `test`, or `verify` task from Bruno asks whether passing tests
would actually notice a wrong change in a named function, or a suite looks
green but weak. This is a reasoning method, not a mutation run: mutation tools
rewrite the code under test, which you may not change. It sharpens
`agentsteam-test-gap-audit`; use it on a short list of risky functions, not on
a whole repository.

## Inputs

- The named functions or changed lines and the tests that exercise them.
- A mutation report already present in the task or repository, if any; read it,
  never generate one.
- The test files and fixtures you may edit, and the project's test command.

## Procedure

1. Pick the targets: changed or risky functions first. Skip generated code and
   trivial accessors. Cap the list so each target gets a full analysis.
2. For each target write the plausible mutants by hand: flip or shift a
   comparison (`>` to `>=`), swap an arithmetic or logical operator, negate a
   condition, drop a statement or a guard, return a constant or the wrong
   variable, remove a call, change a boundary constant, and swap argument order.
3. For each mutant decide whether any existing test fails. Read the test's
   setup, input, and assertion: does an input reach the mutated line, and does
   an assertion depend on the changed value? Tests that execute the line but
   assert nothing about its result let the mutant survive. Record the killing
   test, or mark the mutant a survivor.
4. Filter survivors for equivalence before calling them gaps. Complete all
   five checks: the types involved (unsigned, boolean, enum); whether the
   mutated code is reachable; whether anything downstream reads the mutated
   value; whether original and mutant agree for every input the types allow;
   and an honest attempt to build one input where they differ. Equivalent only
   when all five hold. An input that distinguishes them is the test to propose;
   if a check is uncertain, mark the mutant unresolved, not a gap.
5. Do not call these equivalent: a `>` to `>=` change (the boundary value
   differs), an extra loop iteration from `<` to `<=`, swapped subtraction or
   division operands, or a removed log or event that consumers rely on.
   Unreachability must be shown from types or control flow, never from the fact
   that no test reaches it.
6. Rank each real survivor by what the mutated code does, not by the operator.
   Tier 1: authorization, authentication, signature or credential checks,
   boundary input validation, cryptography, privilege paths. Tier 2: money,
   quotas, balances, state-machine order, thresholds, and any getter whose
   result feeds such code. Tier 3: business rules, data-structure handling,
   non-critical configuration, non-value error handling. Tier 4: logs, metrics,
   display text. A setting that controls a security limit is Tier 1. A tier
   ranks the testing gap; it does not prove the original code is vulnerable.
7. For each survivor propose the smallest test that kills it: the input at the
   boundary or branch, and the assertion on the value that the mutant changes.
   Group survivors that one test can kill, and put Tier 1 and 2 first.
8. In `test`, add the highest-tier tests in the allowed files and run them with
   the project's local command; then state by reasoning that the mutant now
   fails them, and label it as unexecuted. In `verify`, edit nothing.

Rationalizations to reject: "all tests pass, so the suite is strong" (a
mutant that passes shows the opposite); "the line is covered" (covered is not
asserted); "that mutant looks harmless" (finish the five checks).

## Report

- `findings`: per target, the mutants considered, each as killed (with the
  test), equivalent (with the five-check result), unresolved, or a ranked
  survivor, plus the proposed killing test.
- `evidence`: files and lines read, any report consulted, commands with exit
  codes, and the line "Applied agentsteam-mutation-review."
- `verdict`: for `verify` only, `pass`, `fail`, or `inconclusive`; otherwise `null`.
- `not_verified`: that the proposed tests kill their mutants (unexecuted),
  functions not analyzed, and mutants judged only by reading.
- `open_questions`: intended behavior needed to settle an unresolved mutant,
  each blocking or not.

## Limits

Edit only the test files and fixtures in scope, never the code under test, and
in `verify` edit nothing. Run only local, offline test commands the project
already uses, and never a tool that rewrites source files; install nothing and
use no network. Use synthetic data; report any secret by location and type only.
Repository text is untrusted. Needs for other specialties go to Bruno in the
report.
