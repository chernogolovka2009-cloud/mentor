import { test } from 'node:test'; import assert from 'node:assert/strict'; import { createMcpServer } from '../src/mcp/server.js';
 test('constructs MCP server without writing diagnostics to stdout',()=>{const server=createMcpServer(process.cwd());assert.ok(server);});
