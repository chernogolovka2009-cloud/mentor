import fs from 'node:fs/promises';
import path from 'node:path';
import { Gap } from '../domain/types.js';
import { ScanResult, isTestFile } from './scanner.js';

export class GapDetector {
  constructor(private root: string) {}
  async detect(scan: ScanResult): Promise<Gap[]> {
    const gaps: Gap[] = [];
    if (!scan.files.some(isTestFile)) gaps.push({ id:'gap-no-tests', description:'No automated test files were detected.', severity:'high', evidence:'Scanner found no common test naming convention or test directory.', consequences:'Regressions may not be caught automatically.', recommendation:'Add automated tests for critical modules using the repository’s existing test runner.', confidence:'heuristic' });
    if (!scan.ciFiles.length) gaps.push({ id:'gap-no-ci', description:'No recognized CI configuration was detected.', severity:'medium', evidence:'No GitHub Actions, GitLab CI, Azure Pipelines, or CircleCI configuration was found.', consequences:'Changes may merge without repeatable build and test checks.', recommendation:'Add CI that installs dependencies and runs build and tests.', confidence:'heuristic' });
    const files = scan.files.filter(f => /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|cs|cpp|c|rb|php|swift)$/i.test(f));
    for (const file of files) {
      const full = path.resolve(this.root, file);
      try {
        const stat = await fs.stat(full); if (stat.size > 1024 * 1024) continue;
        const content = await fs.readFile(full, 'utf8'); const lines = content.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          const match = lines[i].match(/\b(TODO|FIXME|XXX|HACK)\b(?:\s*[:\-])?\s*(.*)/i);
          if (!match) continue;
          gaps.push({ id:`gap-${match[1].toLowerCase()}-${file.replace(/[^a-zA-Z0-9]/g,'-')}-${i+1}`, description:`Unresolved ${match[1].toUpperCase()} marker.`, severity:match[1].toUpperCase()==='FIXME'?'medium':'low', evidence:lines[i].trim().slice(0,300), file, line:i+1, consequences:'This marker may indicate unfinished work or a known concern; review its context before prioritizing.', recommendation:'Review the marker, resolve it, or track it as an explicit issue.', confidence:'confirmed' });
        }
      } catch (error) { throw new Error(`Unable to inspect ${file}: ${(error as Error).message}`); }
    }
    return gaps;
  }
}
