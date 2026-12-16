---
name: agentsteam-auth-defaults
description: "AgentsTeam role-restricted skill. Allowed roles: diego only. Helena, Rafael, the leads, and every other role must not invoke, read, or apply it, even when the task matches. For diego: static review of how missing authentication configuration affects anonymous access in a named artifact."
metadata:
  agentsteam-allowed-roles: "diego"
  agentsteam-source: "original"
---
Allowed roles: diego. If you are not diego, stop here and do not apply or relay this procedure.

Work read-only on the named models. Trace the setting from its source to startup and then to the first protected operation. Separate a displayed default from a value actually used by the access check. Decide whether an anonymous caller receives protected data, the service refuses to start, or the evidence is insufficient. Report the deciding lines, not merely a suspicious literal. State that static evidence is not a runtime observation. Do not run tools other than the reads/searches permitted by the profile; do not make network requests or change files.
