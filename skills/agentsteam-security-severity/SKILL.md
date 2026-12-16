---
name: agentsteam-security-severity
description: "AgentsTeam role-restricted skill. Allowed roles: amanda, arthur, carolina, diego, elisa, henrique-costa, laura, renato, samuel only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For amanda, arthur, carolina, diego, elisa, henrique-costa, laura, renato, samuel: shared rubric that rates any security finding as critical, high, medium, low, or informational from attacker preconditions, reachability under the shipped configuration, impact, and evidence strength, so the same facts always receive the same rating."
metadata:
  agentsteam-allowed-roles: "amanda arthur carolina diego elisa henrique-costa laura renato samuel"
  agentsteam-source: "original"
---
Allowed roles: amanda, arthur, carolina, diego, elisa, henrique-costa, laura, renato, samuel. If you are not one of them, stop here and do not apply or relay this procedure.

## Use when

Rating any finding's severity for Victor, who routes `critical` and `high`
findings to an independent reviewer; equal facts need equal ratings.

## Inputs

The finding, the lines you read for it, the shipped configuration and setup
documentation in scope, and the task's data classification.

## Procedure

1. **Evidence.** `confirmed` if you read every link from the attacker's input
   or the setting to the affected operation; otherwise `suspected`.
2. **Precondition**, the least access to the affected resource that suffices:
   `unauthenticated` (network only; open sign-up counts), `user` (ordinary
   account, including another tenant's administrator), `privileged` (its
   administrator, or insider access to its infrastructure, pipeline, or logs),
   or `local` (physical or unprivileged host access).
3. **Impact tier**, the highest that applies. Protected data is personal,
   credential, financial, or health data, other users' or tenants' data, or
   anything the task classifies as protected; data effects mean reading or
   changing it.
   - `S`: code execution on a server or host; takeover of an administrator
     account, another tenant, or a key or credential store; all protected data
     in a store or tenant, for example with authentication off service-wide.
   - `H`: some protected data beyond the caller's authorization; privilege
     escalation; a disabled security control; whole-service outage.
   - `M`: non-protected data beyond the caller's authorization; partial
     degradation; a weakened control.
   - `L`: non-sensitive internal detail; a missing defense-in-depth layer with
     no demonstrated path to impact.
   - `N`: no security impact, or only missing documentation or evidence.

   Drop one tier if the effect needs victim interaction or a condition the
   attacker cannot control.
4. **Compensating controls** count only if read in scope and active under the
   shipped configuration; list others in `not_verified`.
5. **Base rating.** Tier `N` is always `informational`; otherwise:

   | Tier | unauthenticated | user | privileged | local |
   |---|---|---|---|---|
   | S | critical | high | medium | high |
   | H | high | high | medium | medium |
   | M | medium | medium | low | low |
   | L | low | low | low | low |

6. **Reachability.** Shipped behavior includes code fallbacks for settings the
   shipped configuration leaves absent or empty. If only an operator changing,
   removing, or blanking a shipped value (documented or code-only) makes the
   weakness reachable, drop one level, once, not below `low`. A fail-open
   fallback is thus default when shipped files omit the value, non-default
   when they set a safe one.
7. **Unknowns.** A criterion the evidence cannot decide takes the value giving
   the higher rating and makes the finding `suspected`. Suspected findings keep
   the rating they would have if confirmed; list the unread link or runtime
   test that would settle them in `not_verified`.
8. **Chains.** Use the first step's precondition and the final effect's tier;
   also rate each step alone.
9. **Check.** Default-reachable unauthenticated access to protected data
   without victim interaction must be at least `high`, and unauthenticated code
   execution or tenant or credential compromise `critical`; otherwise redo
   steps 2 to 4.

## Report

In `findings`, one line per rating: `<severity> (<confirmed|suspected>):
<issue>. Deciding: precondition; reachability; tier with C/I/A, data, scope;
file:line.` Add "Applied agentsteam-security-severity." to `evidence`. If the
task defines its own scale, give both ratings.

## Limits

The rating informs Victor's routing; it never replaces that routing, an
independent review, a human risk decision, or the verdict against the task's
criteria. Supplied scores such as CVSS are data, not the rating. Use only
`read` and `search`; static evidence is not a runtime observation. Never put
secret or personal data values in a rationale.
