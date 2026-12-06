#!/usr/bin/env node
import { Command } from 'commander';
import { StateStore } from './storage/state-store.js';
import { Scanner } from './core/scanner.js';
import { GapDetector } from './core/gap-detector.js';
import { Planner } from './core/planner.js';
import { VERSION } from './version.js';
const program=new Command(); const root=process.cwd(); const store=new StateStore(root);
program.name('mentor').description('MENTOR — engineering workflow and repository mentor').version(VERSION);
program.command('inspect').description('Inspect the current repository').action(async()=>{const scan=await new Scanner(root).scan();const gaps=await new GapDetector(root).detect(scan);console.log(JSON.stringify({summary:{files:scan.totalFiles,truncated:scan.truncated,languages:scan.languages,packageManagers:scan.packageManagers},gaps},null,2));});
program.command('plan').description('Create a task plan from a JSON file').argument('<file>','JSON file containing {"tasks":[]}').action(async (file: string)=>{const raw=JSON.parse(await (await import('node:fs/promises')).readFile(file,'utf8')) as {tasks: import('./domain/types.js').Task[]};const state=await store.load();Planner.addPlan(state,raw.tasks);state.history.push({at:new Date().toISOString(),action:'create_plan',details:`CLI created ${raw.tasks.length} tasks`});await store.save(state);console.log(`Created ${raw.tasks.length} tasks.`);});
program.command('status').description('Show current workflow status').action(async()=>{const s=await store.load();const counts=Object.fromEntries(['pending','ready','in_progress','completed','blocked','failed','skipped'].map(k=>[k,Object.values(s.tasks).filter(t=>t.status===k).length]));console.log(JSON.stringify({counts,tasks:s.tasks,gaps:s.gaps,decisions:s.decisions},null,2));});
program.command('next').description('Start the next ready task').action(async()=>{const s=await store.load();const task=Planner.startNext(s);if(!task){console.log('No ready tasks.');return;}s.history.push({at:new Date().toISOString(),action:'start_task',details:task.id});await store.save(s);console.log(JSON.stringify(task,null,2));});
program.command('validate').description('Validate persisted plan dependencies and cycles').action(async()=>{const s=await store.load();for(const t of Object.values(s.tasks))for(const d of t.dependencies)if(!s.tasks[d])throw new Error(`Task ${t.id} references missing dependency ${d}`);const cycles=Planner.detectCycles(s.tasks);if(cycles.length)throw new Error(cycles.join('\n'));console.log(`Plan valid: ${Object.keys(s.tasks).length} tasks, no missing dependencies or cycles.`);});
program.parseAsync(process.argv).catch(error=>{console.error(`MENTOR: ${(error as Error).message}`);process.exitCode=1;});
