import fs from 'node:fs/promises';
import path from 'node:path';
import ignore from 'ignore';

export interface ScanOptions { maxFiles?: number; maxDepth?: number; maxFileBytes?: number; }
export interface ScanResult { files: string[]; totalFiles: number; truncated: boolean; languages: Record<string, number>; packageManagers: string[]; configFiles: string[]; testFiles: string[]; ciFiles: string[]; todoCount: number; packageJson?: unknown; tsConfig?: unknown; }
const DEFAULTS = { maxFiles: 5000, maxDepth: 20, maxFileBytes: 1024 * 1024 };
const SECRET = /(^|\/)(\.env(?:\..*)?|.*\.(pem|key|p12|pfx|crt|cer)|id_rsa|id_ed25519|credentials(?:\.json)?|secrets?\.ya?ml)$/i;
const SKIP_DIRS = ['node_modules', '.git', 'dist', 'build', 'coverage', '.next', '.nuxt', '.mentor', 'vendor'];
const EXT: Record<string, string> = { '.ts':'TypeScript','.tsx':'TSX','.js':'JavaScript','.jsx':'JSX','.mjs':'JavaScript','.cjs':'JavaScript','.py':'Python','.go':'Go','.rs':'Rust','.java':'Java','.kt':'Kotlin','.cs':'C#','.cpp':'C++','.c':'C','.h':'C/C++','.rb':'Ruby','.php':'PHP','.swift':'Swift','.vue':'Vue','.svelte':'Svelte' };
export class Scanner {
  constructor(private root: string, private options: ScanOptions = {}) {}
  async scan(): Promise<ScanResult> {
    const root = await fs.realpath(this.root); const opts = { ...DEFAULTS, ...this.options };
    // TypeScript 6 resolves the package's CommonJS typings as a module namespace
    // under NodeNext. The runtime default export is still the ignore factory.
    const createIgnore = ignore as unknown as () => {
      add(patterns: string | string[]): void;
      ignores(path: string): boolean;
    };
    const ig = createIgnore();
    try { ig.add(await fs.readFile(path.join(root, '.gitignore'), 'utf8')); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error(`Cannot read .gitignore: ${(e as Error).message}`); }
    ig.add(SKIP_DIRS);
    const files: string[] = []; let totalFiles = 0; let truncated = false;
    const walk = async (dir: string, rel: string, depth: number): Promise<void> => {
      if (depth > opts.maxDepth || files.length >= opts.maxFiles) { truncated = true; return; }
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (files.length >= opts.maxFiles) { truncated = true; break; }
        const relPath = rel ? `${rel}/${entry.name}` : entry.name;
        if (SECRET.test(relPath) || ig.ignores(relPath) || (entry.isDirectory() && SKIP_DIRS.includes(entry.name))) continue;
        const full = path.join(dir, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) await walk(full, relPath, depth + 1);
        else if (entry.isFile()) { totalFiles++; files.push(relPath); }
      }
    };
    await walk(root, '', 0);
    const languages: Record<string, number> = {}; for (const file of files) { const ext = path.extname(file).toLowerCase(); if (EXT[ext]) languages[EXT[ext]] = (languages[EXT[ext]] ?? 0) + 1; }
    const readJson = async (name: string): Promise<unknown> => { try { const st = await fs.stat(path.join(root, name)); if (st.size > opts.maxFileBytes) return undefined; return JSON.parse(await fs.readFile(path.join(root, name), 'utf8')); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw new Error(`Cannot parse ${name}: ${(e as Error).message}`); } };
    const packageJson = files.includes('package.json') ? await readJson('package.json') : undefined;
    const tsConfig = files.includes('tsconfig.json') ? await readJson('tsconfig.json') : undefined;
    const packageManagers = ['package-lock.json','pnpm-lock.yaml','yarn.lock','bun.lockb','bun.lock','poetry.lock','Pipfile.lock','Cargo.lock','go.sum','Gemfile.lock'].filter(f => files.includes(f));
    return { files, totalFiles, truncated, languages, packageManagers, configFiles: files.filter(f => /(^|\/)(tsconfig[^/]*\.json|eslint[^/]*|\.eslintrc.*|prettier[^/]*|\.prettierrc.*|pyproject\.toml|Cargo\.toml|go\.mod)$/.test(f)), testFiles: files.filter(isTestFile), ciFiles: files.filter(f => f.startsWith('.github/workflows/') || f === '.gitlab-ci.yml' || f === 'azure-pipelines.yml' || f === '.circleci/config.yml'), todoCount: 0, packageJson, tsConfig };
  }
}
export function isTestFile(file: string): boolean { const base = path.basename(file).toLowerCase(); return /(^|\/)(__tests__|tests?|specs?)(\/|$)/i.test(file) || /\.(test|spec)\.[^.]+$/i.test(base) || /(?:^|_)test\.(py|go)$/i.test(base) || /_test\.go$/i.test(base) || /^test_.*\.py$/i.test(base); }
