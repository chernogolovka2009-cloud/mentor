#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import { Scanner } from '../core/scanner.js';
import { GapDetector } from '../core/gap-detector.js';
import { StateStore } from '../storage/state-store.js';
import { Planner } from '../core/planner.js';
import { VERSION } from '../version.js';
import type { Task } from '../domain/types.js';

const id = z.string().trim().min(1).max(100);
const text = z.string().max(10000);
const taskInput = z.object({
  id,
  title: z.string().trim().min(1).max(300),
  description: text,
  dependencies: z.array(id).default([]),
  criteria: z.array(z.string().max(1000)).default([]),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  verification: z.array(z.string().max(1000)).default([])
}).strict();

function response(value: unknown) {
  return { content: [{ type: 'text' as const, text: typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? String(value)) }] };
}
function toolError(error: unknown) {
  return { content: [{ type: 'text' as const, text: `MENTOR error: ${error instanceof Error ? error.message : String(error)}` }], isError: true };
}
async function runTool(action: () => Promise<unknown>) {
  try { return response(await action()); } catch (error) { return toolError(error); }
}

export function createMcpServer(workspaceRoot = process.cwd()): McpServer {
  const server = new McpServer({ name: 'mentor', version: VERSION });
  const store = new StateStore(workspaceRoot);

  server.registerTool('mentor_inspect_project', {
    description: 'Inspect the repository. Results are summarized and file paths are paginated.',
    inputSchema: z.object({ offset: z.number().int().min(0).default(0), limit: z.number().int().min(1).max(200).default(100) }).strict()
  }, async ({ offset, limit }) => runTool(async () => {
    const scan = await new Scanner(workspaceRoot).scan();
    const gaps = await new GapDetector(workspaceRoot).detect(scan);
    const state = await store.load(); state.gaps = gaps;
    state.history.push({ at: new Date().toISOString(), action: 'inspect', details: `Inspected ${scan.totalFiles} files; ${gaps.length} findings.` });
    await store.save(state);
    return {
      summary: {
        totalFiles: scan.totalFiles, returnedFiles: scan.files.length, truncated: scan.truncated,
        languages: scan.languages, packageManagers: scan.packageManagers, configFiles: scan.configFiles,
        testFileCount: scan.testFiles.length, ciFiles: scan.ciFiles,
        todoCount: gaps.filter(g => /gap-(todo|fixme|xxx|hack)/.test(g.id)).length, findings: gaps.length
      },
      files: { offset, limit, total: scan.files.length, items: scan.files.slice(offset, offset + limit), hasMore: offset + limit < scan.files.length },
      gaps
    };
  }));

  server.registerTool('mentor_get_state', {
    description: 'Get the persistent project plan, findings, decisions, checks, and history.',
    inputSchema: z.object({}).strict()
  }, async () => runTool(async () => store.load()));

  server.registerTool('mentor_create_plan', {
    description: 'Atomically create a dependency-validated task plan.',
    inputSchema: z.object({ tasks: z.array(taskInput).min(1).max(200) }).strict()
  }, async ({ tasks }) => runTool(async () => {
    const state = await store.load();
    const normalized: Task[] = tasks.map(task => ({ ...task, status: 'pending' as const }));
    Planner.addPlan(state, normalized);
    state.history.push({ at: new Date().toISOString(), action: 'create_plan', details: `Created ${normalized.length} tasks atomically.` });
    await store.save(state);
    return { created: normalized.length, tasks: Object.values(state.tasks) };
  }));

  server.registerTool('mentor_start_next_task', {
    description: 'Start the highest-priority ready task.',
    inputSchema: z.object({}).strict()
  }, async () => runTool(async () => {
    const state = await store.load(); const task = Planner.startNext(state);
    if (task) {
      state.history.push({ at: new Date().toISOString(), action: 'start_task', details: task.id });
      await store.save(state);
    }
    return task ?? { message: 'No ready tasks available.' };
  }));

  server.registerTool('mentor_finish_task', {
    description: 'Finish an in-progress task as completed or failed.',
    inputSchema: z.object({ id, status: z.enum(['completed', 'failed']), result: text.optional(), error: text.optional() }).strict()
  }, async args => runTool(async () => {
    const state = await store.load(); Planner.finish(state, args.id, args.status, args.result, args.error);
    state.history.push({ at: new Date().toISOString(), action: 'finish_task', details: `${args.id}: ${args.status}` });
    await store.save(state); return { id: args.id, status: args.status };
  }));

  server.registerTool('mentor_revise_plan', {
    description: 'Update or delete a task, or retry a failed/skipped task.',
    inputSchema: z.object({
      action: z.enum(['update', 'delete', 'retry']), id,
      patch: z.object({
        title: z.string().trim().min(1).max(300).optional(), description: text.optional(),
        dependencies: z.array(id).optional(), criteria: z.array(z.string().max(1000)).optional(),
        priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
        verification: z.array(z.string().max(1000)).optional()
      }).strict().optional()
    }).strict()
  }, async args => runTool(async () => {
    const state = await store.load();
    if (args.action === 'delete') Planner.deleteTask(state, args.id);
    else if (args.action === 'retry') Planner.retryTask(state, args.id);
    else { if (!args.patch) throw new Error('patch is required for update.'); Planner.updateTask(state, args.id, args.patch); }
    state.history.push({ at: new Date().toISOString(), action: 'revise_plan', details: `${args.action}: ${args.id}` });
    await store.save(state); return { action: args.action, id: args.id };
  }));

  server.registerTool('mentor_record_decision', {
    description: 'Record an engineering decision and rationale.',
    inputSchema: z.object({ key: z.string().trim().min(1).max(200), decision: text }).strict()
  }, async ({ key, decision }) => runTool(async () => {
    const state = await store.load(); state.decisions[key] = decision;
    state.history.push({ at: new Date().toISOString(), action: 'decision', details: key });
    await store.save(state); return { recorded: key };
  }));

  server.registerTool('mentor_update_finding', {
    description: 'Record the disposition of a finding.',
    inputSchema: z.object({ id, status: z.enum(['open', 'resolved', 'accepted']), note: text.optional() }).strict()
  }, async args => runTool(async () => {
    const state = await store.load(); const finding = state.gaps.find(gap => gap.id === args.id);
    if (!finding) throw new Error(`Finding ${args.id} not found.`);
    finding.status = args.status; if (args.note) state.decisions[`finding:${args.id}`] = args.note;
    state.history.push({ at: new Date().toISOString(), action: 'update_finding', details: `${args.id}: ${args.status}` });
    await store.save(state); return { id: args.id, status: args.status };
  }));

  return server;
}

export async function runMcpServer(): Promise<void> {
  const workspaceRoot = process.env.MENTOR_WORKSPACE ?? process.cwd();
  await serveStdio(() => createMcpServer(workspaceRoot));
}

if (process.argv[1]?.endsWith('server.js')) runMcpServer().catch(error => {
  console.error('MENTOR MCP fatal error:', error);
  process.exitCode = 1;
});
