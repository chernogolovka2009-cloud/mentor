import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

function launch(workspace: string) {
  const child = spawn(process.execPath, [path.resolve('dist/src/mcp/server.js')], { cwd: workspace, env: { ...process.env, MENTOR_WORKSPACE: workspace }, stdio: ['pipe','pipe','pipe'] });
  const lines = createInterface({ input: child.stdout });
  const iterator = lines[Symbol.asyncIterator]();
  const receive = async () => { const item = await iterator.next(); if (item.done) throw new Error('MCP server closed stdout unexpectedly'); return JSON.parse(item.value) as any; };
  const send = (message: unknown) => child.stdin.write(`${JSON.stringify(message)}\n`);
  return { child, lines, receive, send };
}
async function initialize(client: ReturnType<typeof launch>) {
  client.send({ jsonrpc:'2.0', id:1, method:'initialize', params:{ protocolVersion:'2025-11-25', capabilities:{}, clientInfo:{name:'mentor-test',version:'1.0.0'} } });
  const initialized = await client.receive(); assert.equal(initialized.id,1); assert.ok(initialized.result?.serverInfo);
  client.send({ jsonrpc:'2.0', method:'notifications/initialized' });
}
async function call(client: ReturnType<typeof launch>, id: number, name: string, args: object = {}) {
  client.send({ jsonrpc:'2.0', id, method:'tools/call', params:{name,arguments:args} });
  const result = await client.receive(); assert.equal(result.id,id); return result.result;
}

test('MCP stdio lifecycle, all tools, validation, and persisted restart', async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'mentor-mcp-'));
  let client = launch(workspace);
  try {
    await initialize(client);
    client.send({ jsonrpc:'2.0', id:2, method:'ping', params:{} });
    assert.equal((await client.receive()).id,2);
    client.send({ jsonrpc:'2.0', id:3, method:'tools/list', params:{} });
    const listed = await client.receive(); assert.equal(listed.id,3);
    const names = listed.result.tools.map((tool: {name:string})=>tool.name);
    for (const name of ['mentor_inspect_project','mentor_get_state','mentor_create_plan','mentor_start_next_task','mentor_finish_task','mentor_revise_plan','mentor_record_decision','mentor_update_finding']) assert.ok(names.includes(name),`missing ${name}`);

    const inspection = await call(client,4,'mentor_inspect_project',{offset:0,limit:10});
    const report = JSON.parse(inspection.content[0].text);
    assert.ok(report.summary.totalFiles >= 0);
    assert.ok(Array.isArray(report.gaps));
    if (report.gaps[0]) {
      const updated = await call(client,5,'mentor_update_finding',{id:report.gaps[0].id,status:'accepted',note:'Reviewed in integration test'});
      assert.equal(updated.isError,undefined);
    }

    const created = await call(client,6,'mentor_create_plan',{tasks:[{id:'A',title:'First',description:'First task',dependencies:[],criteria:['works']},{id:'B',title:'Second',description:'Depends on first',dependencies:['A'],criteria:['done']}]});
    assert.equal(created.isError,undefined);
    const started = await call(client,7,'mentor_start_next_task');
    assert.match(started.content[0].text,/"id": "A"/);
    assert.equal((await call(client,8,'mentor_finish_task',{id:'A',status:'completed',result:'verified'})).isError,undefined);
    assert.equal((await call(client,9,'mentor_revise_plan',{action:'update',id:'B',patch:{title:'Updated second task'}})).isError,undefined);
    const startedB = await call(client,10,'mentor_start_next_task'); assert.match(startedB.content[0].text,/"id": "B"/);
    await call(client,11,'mentor_finish_task',{id:'B',status:'failed',error:'test failure'});
    await call(client,12,'mentor_revise_plan',{action:'retry',id:'B'});
    const retry = await call(client,13,'mentor_start_next_task'); assert.match(retry.content[0].text,/"id": "B"/);
    await call(client,14,'mentor_finish_task',{id:'B',status:'completed',result:'retry passed'});
    assert.equal((await call(client,15,'mentor_record_decision',{key:'test-decision',decision:'Keep the plan dependency-aware.'})).isError,undefined);
    assert.equal((await call(client,16,'mentor_revise_plan',{action:'delete',id:'B'})).isError,undefined);
    const invalid = await call(client,17,'mentor_create_plan',{tasks:[{id:'C',title:'Broken',description:'Missing dependency',dependencies:['NOPE'],criteria:[]}]});
    assert.equal(invalid.isError,true);
  } finally {
    client.child.kill(); client.lines.close();
  }

  // A fresh process must recover the state written by the previous MCP process.
  client = launch(workspace);
  try {
    await initialize(client);
    const state = await call(client,18,'mentor_get_state');
    const persisted = JSON.parse(state.content[0].text);
    assert.equal(persisted.decisions['test-decision'],'Keep the plan dependency-aware.');
    assert.ok(persisted.revision >= 1);
  } finally {
    client.child.kill(); client.lines.close(); await fs.rm(workspace,{recursive:true,force:true});
  }
});

test('MCP modern 2026-07-28 discovery and per-request metadata', async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'mentor-mcp-modern-'));
  const client = launch(workspace);
  const metadata = {
    'io.modelcontextprotocol/protocolVersion': '2026-07-28',
    'io.modelcontextprotocol/clientCapabilities': {},
    'io.modelcontextprotocol/clientInfo': { name: 'mentor-modern-test', version: '1.0.0' }
  };
  try {
    client.send({ jsonrpc:'2.0', id:1, method:'server/discover', params:{_meta:metadata} });
    const discovery = await client.receive(); assert.equal(discovery.id,1); assert.ok(discovery.result?.supportedVersions?.includes('2026-07-28'));
    client.send({ jsonrpc:'2.0', id:2, method:'tools/list', params:{_meta:metadata} });
    const listed = await client.receive(); assert.equal(listed.id,2); assert.ok(listed.result.tools.some((tool: {name:string})=>tool.name==='mentor_get_state'));
    client.send({ jsonrpc:'2.0', id:3, method:'tools/call', params:{name:'mentor_record_decision',arguments:{key:'modern-era',decision:'modern MCP works'},_meta:metadata} });
    const called = await client.receive(); assert.equal(called.id,3); assert.equal(called.result.isError,undefined);
  } finally {
    client.child.kill(); client.lines.close(); await fs.rm(workspace,{recursive:true,force:true});
  }
});
