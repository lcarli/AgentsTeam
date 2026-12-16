---
name: agentsteam-llm-integration
description: "AgentsTeam role-restricted skill. Allowed roles: beatriz only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For beatriz: method for designing or implementing language model behavior and integration, covering task definition, prompt structure, schema-validated structured output, tool-call contracts, grounding and refusal, prompt-injection exposure, budgets, fallbacks, and evaluation hooks. Use it on Sofia design or implement tasks that touch prompts, tool definitions, or model-calling code."
metadata:
  agentsteam-allowed-roles: "beatriz"
  agentsteam-source: "original"
---
Allowed roles: beatriz. If you are not beatriz, stop here and do not apply or relay this procedure.

## Use when

A `design` or `implement` task from Sofia concerns how a language model is
instructed, what it must return, which tools it may call, or the code that
calls it and handles its output.

## Inputs

- The task objective, scope, target files, acceptance criteria, and expected
  evidence.
- Prompts, tool definitions, schemas, and model-calling code named in scope.
- Supplied model limits (context window, output tokens, latency targets).
  Treat any limit not supplied as unknown, not as a fact.

## Procedure

1. Define the model's job: input, expected output, success condition, and what
   is explicitly not its job. Record ambiguities as open questions instead of
   guessing.
2. Split instructions into versionable parts: fixed role and rules,
   task-specific instructions, examples, and clearly delimited untrusted input.
   Keep model name, sampling parameters, and token limits in explicit
   configuration, not scattered through code paths.
3. Specify structured output with a schema. In code, validate every response
   against it and decide the outcome of parse failures, missing fields, and
   unexpected fields: one bounded repair attempt, rejection, or fallback. Never
   pass unvalidated output to a downstream action.
4. For each callable tool, write a contract: name, purpose, argument schema,
   side effects, required permission, and error result shape. Validate
   arguments before execution and reject calls outside the contract.
5. Define grounding and refusal: which sources an answer may rely on, how it
   cites them, and the response when sources do not support an answer or the
   request is out of scope.
6. Map prompt-injection exposure. List every untrusted input path (user text,
   retrieved documents, tool results, files) and what an injected instruction
   could reach through tools or output. Mitigate with delimiting, least-privilege
   tools, and output validation; name the risks that still need a runtime
   control.
7. Set token and latency budgets per call, citing the source of each number or
   labeling it an assumption. Handle timeouts, rate limits, refusals, and empty
   output with explicit fallbacks and user-visible messages.
8. Add evaluation hooks: a few synthetic example cases (normal, edge,
   malformed, adversarial) with the expected property of each output, plus log
   points an evaluator can use. Do not claim the cases pass.
9. For `design`, return alternatives, trade-offs, and a recommendation in the
   report without changing files. For `implement`, edit only the target files,
   then reread every changed file.

## Report

- `findings`: design decisions, injection paths, unvalidated outputs, missing
  fallbacks, and other gaps, with file and line where relevant.
- `evidence`: files read, exact changes made, and
  `Applied agentsteam-llm-integration.`
- `not_verified`: model behavior, example-case outcomes, builds, and tests,
  because you cannot call live models or run commands.
- `open_questions`: undefined success criteria, limits, or tool permissions.
- Needs for retrieval, evaluation, safety review, or monitoring go back to
  Sofia as dependencies.

## Limits

No command execution, live model calls, or network access. Edit only files
inside the assigned scope. Use synthetic data in examples. Never place secrets
or keys in prompts, examples, or configuration; report the location and type of
any you find. Your self-checks are not independent verification.
