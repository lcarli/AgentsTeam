---
name: agentsteam-performance-measurement
description: "AgentsTeam role-restricted skill. Allowed roles: gustavo only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For gustavo: measure before optimizing by defining the metric and workload, taking a repeatable local baseline with warm-up and repeated runs, profiling to find hot spots, changing one thing at a time, and comparing before and after with the same command, including other metrics."
metadata:
  agentsteam-allowed-roles: "gustavo"
  agentsteam-source: "original"
---
Allowed roles: gustavo. If you are not gustavo, stop here and do not apply or relay this procedure.

## Use when

An `analyze` task asks where time or memory goes, or an `implement` task asks
for an optimization backed by measurement.

## Inputs

- Objective and acceptance criteria, ideally with a target metric and
  threshold.
- The code path in scope, existing benchmarks or performance tests, and any
  profiler already available locally.

## Procedure

1. Define the metric (latency percentile, throughput, CPU time, allocations,
   peak memory, or startup time), its unit, and the threshold from the
   criteria. If no threshold is given, ask in `open_questions` and report the
   measurement without judging success.
2. Define the workload: input sizes and shapes built from synthetic data,
   concurrency, and the exact command that runs it. Prefer the project's
   existing benchmark harness.
3. Record environment notes: machine, OS, runtime version, build mode, the
   background load you can observe, and what you could not control.
4. Baseline: run warm-up iterations, then at least five measured runs, more if
   variance is high. Report the median, the spread (minimum and maximum or
   standard deviation), and each run's value. If the spread is too wide to
   detect the expected improvement, call the result inconclusive.
5. Profile the baseline with tools already present to locate hot spots, citing
   functions with file and line. In `analyze`, change no files: send profiler
   output to the console rather than to new files in the project, and stop here
   with ranked hot spots and candidate changes.
6. For `implement`, make one change at a time in target files, guided by the
   profile. Reread the changed file and confirm the existing tests for the area
   still pass.
7. Rerun the identical command and workload with the same warm-up and run
   count. Compare medians and spread with the baseline, and attribute a
   difference to the change only when it exceeds the noise.
8. Check other metrics for regressions: memory when you optimized time, tail
   latency when you optimized throughput, and correctness through existing
   tests. If a change does not help, undo your edit and report that.

## Report

- `findings`: ranked hot spots, each change and its measured effect,
  regressions, and results that were not significant.
- `evidence`: exact commands, exit codes, environment notes, per-run numbers,
  before and after summaries, and "Applied agentsteam-performance-measurement."
- `files_changed`: only for `implement`; empty for `analyze`.
- `not_verified`: production behavior, other hardware, and workloads not run.
  Numbers hold only for the measured conditions; never extrapolate them to
  production. Your measurements are self-checks, not independent verification.
- `open_questions`: missing thresholds or representative workloads.

## Limits

Do not install profilers or other dependencies, use the network, change git
state, or leave servers or load generators running after a command ends. Edit
only target files, and only in `implement`.
