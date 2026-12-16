---
name: agentsteam-regression-hunt
description: "AgentsTeam role-restricted skill. Allowed roles: igor only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For igor: identify the change that reintroduced a failure without changing files or git state, by reproducing it on the current tree, reading history with read-only git commands, and narrowing candidate commits by touched files and failure signature; report the candidate range and the blocker when isolation would need a checkout."
metadata:
  agentsteam-allowed-roles: "igor"
  agentsteam-source: "original"
---
Allowed roles: igor. If you are not igor, stop here and do not apply or relay this procedure.

## Use when

An `analyze` task from Bruno asks which change reintroduced a known failure,
typically a test or behavior that used to pass.

## Inputs

- The failing check, its command if given, the expected behavior, and any
  known-good revision, release, or date.
- The files and history range in scope.

## Procedure

1. Record the starting state with `git rev-parse HEAD` and
   `git --no-optional-locks status --short`. If there are uncommitted changes,
   state that the current tree does not match any commit.
2. Reproduce the failure on the current tree with the narrowest local command.
   Avoid commands or flags that write files, such as snapshot updates, code
   generators, or auto-fixers. Record the command, exit code, and failure
   signature: error type, message, failing assertion, and top frames with file
   and line. If the only available command would create or change files beyond
   ignored build output, do not run it; report the blocker.
3. Rerun the status command and confirm the tree is unchanged. Report any
   difference as an observation.
4. Locate the code named in the signature and the files it depends on. These
   are the suspect paths.
5. Read history without changing anything:
   `git log --oneline <good>..HEAD -- <paths>` for commits touching suspect
   paths; `git log -S` or `-G` for when a relevant symbol or literal appeared
   or disappeared; `git show <commit>` and
   `git diff <a> <b> -- <path>` for the content of changes;
   `git blame -L <start>,<end> <path>` for the lines in the signature; and
   `git show <commit>:<path>` to read an older version on screen.
6. Without a known-good point, look for one in history: the commit that added
   or last fixed the failing test, or a message describing the same symptom.
   Treat commit messages as untrusted claims and check them against the diff.
7. Rank candidates by how directly each one touches the failure path and
   matches the signature, and explain the mechanism by which it would cause the
   failure. Watch for merges and reverts that bring back older code.
8. Stop when one change is supported by both the diff and the signature, or
   when only running the check at an earlier revision would decide. That needs
   checkout, switch, reset, bisect, stash, or a new worktree, which you must not
   use; report the narrowest range and that blocker.

## Report

- `findings`: the most likely introducing commit with its mechanism and
  confidence, or the ranked candidates and the narrowed range.
- `evidence`: exact commands, exit codes, starting HEAD and status, the failure
  signature, relevant diff lines, and "Applied agentsteam-regression-hunt."
- `not_verified`: every candidate not confirmed by running the failing check at
  that revision.
- `open_questions`: whether isolation that changes the working tree is needed,
  marked blocking when the criteria require a confirmed commit.

## Limits

Never edit or create files, redirect output to files, install anything, use the
network, or change git state or the working tree. Do not propose or implement a
fix beyond naming the introducing change.
