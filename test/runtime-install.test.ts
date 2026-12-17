import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { RUNTIME_INSTALL } from '../bin/launcher.mjs';

// The runtime install must cover every workspace the CLI loads: npm resolves a `--workspace`
// path to that workspace or every workspace under it, and leaves the rest uninstalled.

const ROOT = join(import.meta.dirname, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && /\.(ts|mjs)$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

// Static, export-from, side-effect and dynamic imports alike; `from` may end a line.
const NORTUSCC_IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*['"](@nortuscc\/[a-z-]+)/g;

function importsIn(dir: string): string[] {
  return sourceFiles(dir).flatMap((file) => [...readFileSync(file, 'utf8').matchAll(NORTUSCC_IMPORT)].map((m) => m[1]!));
}

function workspaceDirs(): Map<string, string> {
  const dirs = new Map<string, string>();
  for (const name of readdirSync(join(ROOT, 'packages'))) {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'packages', name, 'package.json'), 'utf8'));
    dirs.set(pkg.name, `packages/${name}`);
  }
  return dirs;
}

// What bin/ and src/ load, and what each of those workspaces loads from its src/ or declares.
function runtimeWorkspaces(dirs: Map<string, string>): Set<string> {
  const needed = new Set<string>();
  const visit = (name: string) => {
    if (needed.has(name)) return;
    needed.add(name);
    const dir = dirs.get(name);
    if (!dir) return;
    const pkg = JSON.parse(readFileSync(join(ROOT, dir, 'package.json'), 'utf8'));
    for (const dep of Object.keys(pkg.dependencies ?? {})) if (dep.startsWith('@nortuscc/')) visit(dep);
    for (const imported of importsIn(join(ROOT, dir, 'src'))) visit(imported);
  };
  for (const imported of [...importsIn(join(ROOT, 'bin')), ...importsIn(join(ROOT, 'src'))]) visit(imported);
  return needed;
}

test('the runtime install covers every workspace bin/ and src/ load, transitively', () => {
  const selected = RUNTIME_INSTALL.filter((arg) => arg.startsWith('--workspace=')).map((arg) => arg.slice('--workspace='.length));
  const covered = (dir: string) => selected.some((sel) => dir === sel || dir.startsWith(`${sel}/`));
  const dirs = workspaceDirs();
  const needed = runtimeWorkspaces(dirs);
  assert.ok(needed.has('@nortuscc/agent'), 'the scan found the agent import in src/');
  assert.deepEqual([...needed].filter((name) => !dirs.has(name) || !covered(dirs.get(name)!)), []);
});
