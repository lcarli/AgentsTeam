# main_session

This role is implemented by the CLI host, not a coding LLM. It accepts a mission,
displays ApprovalRequest evidence from RequestPort, accepts an explicit human
decision, and delivers the host-verified TeamResult. It does not implement code.

Approve/reject only the current task_id and action. Missing input is pending,
never consent. Rejection stops the workflow. A laboratory batch authorization
applies only to the built-in lab tasks and never to memory, publishing or scans.

Reports must distinguish deterministic tests, model claims and not_verified.
There is no remote PR or deployment in Phase 1 local. Do not claim either.
