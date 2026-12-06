<div align="center">

# MENTOR

**Engineering guidance for better software decisions.**

A persistent, evidence-based workflow for Claude Code.

[![CI](https://github.com/chernogolovka2009-cloud/mentorproduction-v1.1.0/actions/workflows/ci.yml/badge.svg)](https://github.com/chernogolovka2009-cloud/mentorproduction-v1.1.0/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-111827.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-111827.svg)](https://nodejs.org/)

</div>

---

MENTOR helps Claude Code approach repository changes like an engineer: understand the codebase, identify evidence-backed risks, compare options, plan dependent work, and verify progress.

Claude Code remains responsible for code execution and keeps its normal permission model. MENTOR does not bypass approvals or run shell commands independently.

> **Project status:** Active development. The scanner, heuristic gap detector, dependency-aware planner, persistent state store, CLI, and MCP tools are implemented. A live Claude Code end-to-end run has not yet been verified by this repository build.

## What MENTOR does

- **Understand** — scan a repository with file limits, ignore rules, symlink avoidance, and common secret-file exclusions.
- **Assess** — report observed evidence separately from heuristic findings.
- **Plan** — create task plans with validated dependencies, priorities, and readiness.
- **Track** — persist tasks, findings, decisions, checks, and history in `.mentor/state.json`.
- **Guide** — expose the workflow to Claude Code through MCP tools and a plugin command.

## Workflow

```text
      INSPECT
         |
         v
       ASSESS
         |
         v
        PLAN
         |
         v
      EXECUTE
         |
         v
       VERIFY
         |
         +------> Re-plan when needed
```

## Architecture

```text
Claude Code
    |
    | plugin command / skill
    v
MCP stdio server  <------>  CLI
    |
    +---- Repository Scanner
    |
    +---- Gap Detector
    |
    +---- Dependency-aware Planner
    |
    +---- Persistent State Store
              |
              v
        .mentor/state.json
```

See [the architecture guide](docs/ARCHITECTURE.md) for module responsibilities and data flow.

## Requirements

- Node.js 20 or newer
- npm
- Claude Code (only for the plugin workflow)

## Install

```bash
git clone https://github.com/chernogolovka2009-cloud/mentorproduction-v1.1.0.git
cd mentorproduction-v1.1.0
npm install
npm run build
npm test
```

To install the CLI globally from the checkout:

```bash
npm install -g .
```

## CLI

Run these commands from the repository you want MENTOR to inspect:

| Command | Purpose |
| --- | --- |
| `mentor inspect` | Scan the current repository and report findings |
| `mentor plan ./plan.json` | Add tasks from a JSON plan |
| `mentor status` | Show saved workflow state |
| `mentor next` | Start the next ready task |
| `mentor validate` | Check dependencies and cycles |

Example plan:

```json
{
  "tasks": [
    {
      "id": "T-1",
      "title": "Add core tests",
      "description": "Cover the planner's critical behavior",
      "dependencies": [],
      "criteria": ["Tests pass"],
      "priority": "high"
    },
    {
      "id": "T-2",
      "title": "Document the API",
      "description": "Explain the MCP tools",
      "dependencies": ["T-1"],
      "criteria": ["API documentation is complete"]
    }
  ]
}
```

## Claude Code

Build and install MENTOR's CLI first:

```bash
npm install -g .
```

The plugin is located in `plugins/claude-code`. Install that directory using the plugin installation flow supported by your Claude Code version.

The plugin contains:

- `.claude-plugin/plugin.json` — plugin metadata
- `.mcp.json` — MCP server configuration
- `skills/mentor/SKILL.md` — workflow guidance
- `commands/mentor.md` — `/mentor:mentor` command

The command is namespaced by Claude Code as `/mentor:mentor`. To use an un-namespaced `/mentor` command in a project, copy `plugins/claude-code/commands/mentor.md` to that project's `.claude/commands/mentor.md`.

The MCP configuration uses the globally installed `mentor-mcp` executable and sets `MENTOR_WORKSPACE` to the active project directory. Installation details can vary between Claude Code releases; consult its current plugin documentation.

MENTOR can guide planning and track checkpoints, but Claude Code performs code changes under its own permissions. Review architectural decisions and confirm sensitive or irreversible operations.

## MCP tools

| Tool | Purpose |
| --- | --- |
| `mentor_inspect_project` | Return a bounded project summary and paginated file paths |
| `mentor_get_state` | Read saved workflow state |
| `mentor_create_plan` | Create a plan after dependency validation |
| `mentor_start_next_task` | Start the highest-priority ready task |
| `mentor_finish_task` | Finish an in-progress task |
| `mentor_revise_plan` | Update, delete, or retry a task |
| `mentor_record_decision` | Save an engineering decision |
| `mentor_update_finding` | Update a finding's disposition |

The server uses the MCP TypeScript SDK v2 over stdio. Diagnostics are written to stderr; stdout is reserved for protocol messages. The implementation includes compatibility paths for legacy and modern protocol eras.

## State and safety

Workflow state is stored in `.mentor/state.json` in the target workspace. Add `.mentor/` to the target project's `.gitignore` if its state contains internal project information.

The scanner avoids symlinks, common generated directories, ignored paths, and common secret filenames. It applies file and depth limits. It does not comprehensively inspect file contents for secrets, and heuristic findings are not a substitute for a security review.

State writes use a temporary file, atomic rename, locking, and revision checks. If a process is forcibly terminated, a stale lock may need to be removed manually after confirming that no MENTOR process is still writing state.

## Development

```bash
npm run typecheck
npm run lint
npm test
npm run mcp
```

Tests use Node's built-in test runner and cover planner behavior, scanner conventions and exclusions, gap markers, state persistence, MCP handlers, and stdio integration. The live Claude Code end-to-end workflow remains environment-dependent and must be verified before a release.

## Roadmap

- Improve cross-process lock recovery and concurrent-write handling.
- Add richer language-aware architecture and security checks with confidence scoring.
- Maintain a tested Claude Code compatibility matrix and automated plugin validation.
- Expand finding lifecycle and execution checkpoint/reporting APIs.

## OpenAI Codex for Open Source

MENTOR is an early-stage open-source project. A polished repository alone does not establish program eligibility. The project should build a track record through real users, releases, issue and pull-request maintenance, security response, and sustained development.

Applications are reviewed individually; acceptance and benefits are not guaranteed. See the [official program page](https://developers.openai.com/community/codex-for-oss).

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before making changes, and review [SECURITY.md](SECURITY.md) for vulnerability reports.

## License

MIT. See [LICENSE](LICENSE).
