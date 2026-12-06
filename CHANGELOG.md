# Changelog

## 1.1.0 — 2026-12-06

- Added bounded repository scanning, common test naming conventions, broader CI detection, and TODO/FIXME/XXX/HACK discovery.
- Migrated to the official MCP TypeScript SDK v2 with Zod v4; stdio supports both the legacy initialize handshake and modern 2026-07-28 discovery era. Added schema-derived tool validation and paginated inspection output.
- Added atomic plan creation, missing-dependency validation, task update/delete/retry, and priority-aware task selection.
- Added versioned state shape, atomic state writes, CLI commands, and expanded tests/documentation.
- Corrected Claude Code plugin layout by moving MCP configuration to `.mcp.json` and removing unsupported manifest entrypoint metadata.
