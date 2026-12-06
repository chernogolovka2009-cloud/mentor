---
name: mentor
description: Evidence-based repository audit, engineering advice, dependency-aware planning, and checkpointed implementation using MENTOR MCP tools.
---

# MENTOR — Engineering workflow

When `/mentor` is invoked or the user asks for an engineering audit, use the MENTOR MCP tools if available.

1. Call `mentor_inspect_project` and review the summary, paginated file inventory, and findings. Request additional pages only when needed. Treat findings as evidence with confidence levels; validate important claims against source files.
2. Explain the architecture, confirmed problems, heuristic risks, and uncertainty. Do not describe TODO markers as defects without reviewing context.
3. Present viable approaches and trade-offs for material decisions. Recommend the least complex maintainable option.
4. Create a dependency-aware plan with unique IDs, explicit acceptance criteria, and verification steps using `mentor_create_plan`. Dependencies must refer to existing tasks in the same plan or persisted state.
5. Execute one ready task at a time. Use `mentor_start_next_task`, inspect relevant files, implement through normal Claude Code tools, and run the task's checks.
6. Call `mentor_finish_task` only after verifying the criteria. If implementation or verification fails, record the failure honestly. Use `mentor_revise_plan` to retry failed/skipped tasks or update the plan.
7. Record important architectural decisions with `mentor_record_decision`. Update finding dispositions with `mentor_update_finding`.
8. Respect Claude Code permissions. Ordinary reversible changes may proceed within granted permissions. Ask before destructive, irreversible, externally visible, credential-related, or high-impact actions. Never bypass permission prompts.
9. Stop immediately when the user asks. Do not claim tests, builds, or Claude Code integration succeeded unless they were actually run and observed.
10. Finish with a concise report of changed files, checks and results, remaining risks, and tasks not completed.

If MCP tools are unavailable, explain that limitation and do not fabricate tool results. You may still perform a normal repository review using the available Claude Code capabilities.
