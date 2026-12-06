import { ProjectState, Task, TaskStatus } from '../domain/types.js';
const TERMINAL: TaskStatus[] = ['completed','failed','skipped'];
export class Planner {
  static detectCycles(tasks: Record<string, Task>): string[] {
    const visiting = new Set<string>(), visited = new Set<string>(), cycles: string[] = [];
    const visit = (id: string, stack: string[]) => { if (visiting.has(id)) { cycles.push([...stack, id].join(' -> ')); return; } if (visited.has(id)) return; visiting.add(id); for (const dep of tasks[id]?.dependencies ?? []) if (tasks[dep]) visit(dep, [...stack,id]); visiting.delete(id); visited.add(id); };
    for (const id of Object.keys(tasks)) visit(id, []); return cycles;
  }
  static validatePlan(tasks: Task[], existing: Record<string,Task> = {}): void {
    const ids = new Set<string>();
    for (const task of tasks) { if (!task.id.trim() || ids.has(task.id) || existing[task.id]) throw new Error(`Duplicate or empty task ID: ${task.id}`); ids.add(task.id); }
    const combined = { ...existing, ...Object.fromEntries(tasks.map(t => [t.id,t])) };
    for (const task of tasks) for (const dep of task.dependencies) if (!combined[dep]) throw new Error(`Task ${task.id} depends on missing task ${dep}.`);
    const cycles = this.detectCycles(combined); if (cycles.length) throw new Error(`Plan contains a dependency cycle: ${cycles[0]}`);
  }
  static updateTaskStatuses(state: ProjectState): void {
    for (const task of Object.values(state.tasks)) {
      if (task.status === 'completed' || task.status === 'in_progress' || task.status === 'skipped' || task.status === 'failed') continue;
      const deps = task.dependencies.map(id => state.tasks[id]);
      if (deps.some(d => !d || d.status === 'failed' || d.status === 'skipped' || d.status === 'blocked')) task.status = 'blocked';
      else if (deps.every(d => d.status === 'completed')) task.status = 'ready';
      else task.status = 'pending';
    }
  }
  static addTask(state: ProjectState, task: Task): void { this.validatePlan([task], state.tasks); const next = structuredClone(task); state.tasks[next.id] = next; this.updateTaskStatuses(state); }
  static addPlan(state: ProjectState, input: Task[]): void { this.validatePlan(input, state.tasks); const next = structuredClone(state); for (const task of input) next.tasks[task.id] = task; this.updateTaskStatuses(next); state.tasks = next.tasks; }
  static updateTask(state: ProjectState, id: string, patch: Partial<Omit<Task,'id'|'status'>>): void {
    const current = state.tasks[id]; if (!current) throw new Error(`Task ${id} not found.`);
    const candidate = { ...current, ...patch }; const all = { ...state.tasks, [id]: candidate };
    for (const dep of candidate.dependencies) if (!all[dep]) throw new Error(`Task ${id} depends on missing task ${dep}.`);
    const cycles = this.detectCycles(all); if (cycles.length) throw new Error(`Update creates a dependency cycle: ${cycles[0]}`);
    state.tasks[id] = candidate; this.updateTaskStatuses(state);
  }
  static deleteTask(state: ProjectState, id: string): void {
    if (!state.tasks[id]) throw new Error(`Task ${id} not found.`);
    const dependents = Object.values(state.tasks).filter(t => t.dependencies.includes(id));
    if (dependents.length) throw new Error(`Cannot delete ${id}; referenced by: ${dependents.map(t=>t.id).join(', ')}`);
    delete state.tasks[id]; this.updateTaskStatuses(state);
  }
  static retryTask(state: ProjectState, id: string): void { const task = state.tasks[id]; if (!task) throw new Error(`Task ${id} not found.`); if (task.status !== 'failed' && task.status !== 'skipped') throw new Error(`Only failed or skipped tasks can be retried (current: ${task.status}).`); task.status = 'pending'; delete task.error; delete task.result; this.updateTaskStatuses(state); }
  static startNext(state: ProjectState): Task | undefined { this.updateTaskStatuses(state); const task = Object.values(state.tasks).filter(t=>t.status==='ready').sort((a,b)=>priority(b)-priority(a))[0]; if (task) task.status='in_progress'; return task; }
  static finish(state: ProjectState, id: string, status: 'completed'|'failed', result?: string, error?: string): void { const task=state.tasks[id]; if(!task) throw new Error(`Task ${id} not found.`); if(task.status!=='in_progress') throw new Error(`Task ${id} is ${task.status}; only in_progress tasks can be finished.`); task.status=status; if(result!==undefined) task.result=result; if(error!==undefined) task.error=error; this.updateTaskStatuses(state); }
}
function priority(task: Task): number { return ({ critical:4, high:3, medium:2, low:1 } as const)[task.priority ?? 'medium']; }
