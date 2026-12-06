# Architecture

MENTOR is a workflow and state-management layer around Claude Code. It does not provide a separate code-generation model or execute shell commands independently.

## Components

| Component | Responsibility |
| --- | --- |
| Repository Scanner | Enumerates project files within configured limits and summarizes languages, package managers, test conventions, and configuration |
| Gap Detector | Produces evidence-backed observations and explicitly marked heuristic findings |
| Planner | Validates task IDs and dependencies, detects cycles, and determines which tasks are ready |
| State Store | Persists plans, findings, decisions, checks, and history in the workspace |
| MCP Server | Exposes inspection and workflow operations to compatible clients over stdio |
| CLI | Provides local commands for inspection, planning, status, task start, and validation |
| Claude Code Plugin | Supplies the skill, command, and MCP configuration used by Claude Code |

## Data flow

1. The CLI or MCP client requests a repository inspection.
2. The scanner builds a bounded project summary.
3. The gap detector evaluates available evidence and emits findings.
4. The planner stores an ordered task graph after validating dependencies.
5. Claude Code chooses and performs code changes under its own permission model.
6. MENTOR records task state and verification results in `.mentor/state.json`.

## Boundaries

- MENTOR findings are diagnostic signals, not proof that a vulnerability exists.
- The scanner does not guarantee comprehensive secret detection.
- Claude Code remains the executor; MENTOR does not bypass its permissions.
- A successful local build does not prove that every Claude Code version supports the plugin configuration. Validate against the target version before release.

## Source layout

```text
src/
  core/       Scanner, gap detector, planner
  domain/     Shared domain types
  mcp/        MCP server and tool handlers
  storage/    Persistent state store
  cli.ts      CLI entry point
  version.ts  Shared version source
tests/        Unit and integration tests
plugins/
  claude-code/
    .claude-plugin/
    commands/
    skills/
```
