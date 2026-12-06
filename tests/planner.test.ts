import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Planner } from '../src/core/planner.js';
import { ProjectState, Task } from '../src/domain/types.js';
const state=():ProjectState=>({version:1,revision:0,tasks:{},gaps:[],decisions:{},history:[],checks:[],lastUpdated:''});
const task=(id:string,dependencies:string[]=[]):Task=>({id,title:id,description:'',dependencies,status:'pending',criteria:[]});
describe('Planner',()=>{
 test('rejects missing dependencies without mutating the plan',()=>{const s=state();assert.throws(()=>Planner.addPlan(s,[task('a',['missing'])]),/missing task/);assert.deepEqual(s.tasks,{});});
 test('rejects cycles atomically',()=>{const s=state();assert.throws(()=>Planner.addPlan(s,[task('a',['b']),task('b',['a'])]),/cycle/);assert.deepEqual(s.tasks,{});});
 test('resolves readiness and dependency order',()=>{const s=state();Planner.addPlan(s,[task('a'),task('b',['a'])]);assert.equal(s.tasks.a.status,'ready');assert.equal(s.tasks.b.status,'pending');const next=Planner.startNext(s);assert.equal(next?.id,'a');Planner.finish(s,'a','completed');assert.equal(s.tasks.b.status,'ready');});
 test('blocks dependents of failed tasks and supports retry',()=>{const s=state();Planner.addPlan(s,[task('a'),task('b',['a'])]);Planner.startNext(s);Planner.finish(s,'a','failed',undefined,'bad');assert.equal(s.tasks.b.status,'blocked');Planner.retryTask(s,'a');assert.equal(s.tasks.a.status,'ready');});
 test('supports update and prevents deletion with dependents',()=>{const s=state();Planner.addPlan(s,[task('a'),task('b',['a'])]);assert.throws(()=>Planner.deleteTask(s,'a'),/referenced/);Planner.updateTask(s,'b',{title:'updated'});assert.equal(s.tasks.b.title,'updated');});
 test('supports deletion when unreferenced',()=>{const s=state();Planner.addPlan(s,[task('a')]);Planner.deleteTask(s,'a');assert.equal(Object.keys(s.tasks).length,0);});
});
