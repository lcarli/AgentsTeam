# ADR-006: only main_session delivers

Status: accepted; since ADR-008 main_session is the `main-session` Markdown agent.

Each subagent returns a typed TeamResult and never speaks to the user. The CLI
implements main_session as a deterministic approval/report boundary with no
coding tools. It emits the final report with verified/not_verified distinctions,
keeps role claims labeled, and never claims a remote PR or memory commit.
