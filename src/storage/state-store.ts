import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ProjectState } from '../domain/types.js';

const CURRENT_STATE_VERSION = 1;
function emptyState(): ProjectState { return { version: CURRENT_STATE_VERSION, revision: 0, tasks: {}, gaps: [], decisions: {}, history: [], checks: [], lastUpdated: new Date().toISOString() }; }

export class StateStore {
  private readonly stateFile: string;
  private readonly lockFile: string;
  constructor(workspaceRoot: string) { this.stateFile = path.join(workspaceRoot, '.mentor', 'state.json'); this.lockFile = `${this.stateFile}.lock`; }
  async load(): Promise<ProjectState> {
    try {
      const raw: unknown = JSON.parse(await fs.readFile(this.stateFile, 'utf8'));
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('State must be a JSON object');
      const value = raw as Partial<ProjectState>;
      const legacyVersion = (value as { version?: unknown }).version;
      const parsedVersion = typeof legacyVersion === 'string' ? Number.parseInt(legacyVersion.split('.')[0] ?? '1', 10) : (legacyVersion ?? 1);
      if (typeof parsedVersion !== 'number' || !Number.isInteger(parsedVersion) || parsedVersion < 1) throw new Error('Invalid state version');
      if (parsedVersion > CURRENT_STATE_VERSION) throw new Error(`State version ${legacyVersion} is newer than supported version ${CURRENT_STATE_VERSION}`);
      const revision = value.revision ?? 0;
      if (typeof revision !== 'number' || !Number.isInteger(revision) || revision < 0) throw new Error('Invalid state revision');
      const migrated: ProjectState = { ...emptyState(), ...value, version: CURRENT_STATE_VERSION, revision, tasks: value.tasks ?? {}, gaps: value.gaps ?? [], decisions: value.decisions ?? {}, history: value.history ?? [], checks: value.checks ?? [] };
      return migrated;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyState();
      throw new Error(`Failed to load state at ${this.stateFile}: ${(error as Error).message}`);
    }
  }
  async save(state: ProjectState): Promise<void> {
    const dir = path.dirname(this.stateFile); await fs.mkdir(dir, { recursive: true });
    const lock = await this.acquireLock();
    let temp: string | undefined;
    try {
      try {
        const current = JSON.parse(await fs.readFile(this.stateFile, 'utf8')) as { revision?: number };
        if ((current.revision ?? 0) !== (state.revision ?? 0)) throw new Error('State changed since it was loaded; reload and retry to avoid overwriting another process.');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      state.version = CURRENT_STATE_VERSION; state.revision = (state.revision ?? 0) + 1; state.lastUpdated = new Date().toISOString();
      temp = path.join(dir, `.state.${randomUUID()}.tmp`);
      const handle = await fs.open(temp, 'wx', 0o600);
      try { await handle.writeFile(`${JSON.stringify(state, null, 2)}\n`, 'utf8'); await handle.sync(); } finally { await handle.close(); }
      await fs.rename(temp, this.stateFile); temp = undefined;
      try { const dh = await fs.open(dir, 'r'); try { await dh.sync(); } finally { await dh.close(); } } catch { /* Directory fsync is not supported on every platform. */ }
    } finally { if (temp) await fs.rm(temp, { force: true }); await lock.close(); await fs.rm(this.lockFile, { force: true }); }
  }
  private async acquireLock() {
    const deadline = Date.now() + 5000;
    while (true) {
      try { return await fs.open(this.lockFile, 'wx', 0o600); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; if (Date.now() > deadline) throw new Error('Timed out waiting for state lock; another MENTOR process may be writing state.'); await new Promise(r => setTimeout(r, 50)); }
    }
  }
}
