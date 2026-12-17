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

function workspaceDirs(): Map<string, string> {
  const dirs = new Map<string, string>();
  for (const name of readdirSync(join(ROOT, 'packages'))) {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'packages', name, 'package.json'), 'utf8'));
    dirs.set(pkg.name, `packages/${name}`);
  }
  return dirs;
}

function runtimeWorkspaces(dirs: Map<string, string>): Set<string> {
  const needed = new Set<string>();
  const visit = (name: string) => {
    if (needed.has(name) || !dirs.has(name)) return;
    needed.add(name);
    const pkg = JSON.parse(readFileSync(join(ROOT, dirs.get(name)!, 'package.json'), 'utf8'));
    for (const dep of Object.keys(pkg.dependencies ?? {})) visit(dep);
  };
  for (const file of [...sourceFiles(join(ROOT, 'bin')), ...sourceFiles(join(ROOT, 'src'))]) {
    for (const [, name] of readFileSync(file, 'utf8').matchAll(/from '(@nortuscc\/[a-z-]+)/g)) visit(name!);
  }
  return needed;
}

test('the runtime install covers every workspace bin/ and src/ load, transitively', () => {
  const selected = RUNTIME_INSTALL.filter((arg) => arg.startsWith('--workspace=')).map((arg) => arg.slice('--workspace='.length));
  const covered = (dir: string) => selected.some((sel) => dir === sel || dir.startsWith(`${sel}/`));
  const dirs = workspaceDirs();
  const needed = runtimeWorkspaces(dirs);
  assert.ok(needed.has('@nortuscc/agent'), 'the scan found the agent import in src/');
  assert.deepEqual([...needed].filter((name) => !covered(dirs.get(name)!)), []);
});
