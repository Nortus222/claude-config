import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Effect } from 'effect';
import { capture } from '../src/commands/capture.ts';
import { openCheckout } from '../src/machine.ts';
import { cliEnv, git, installerCalls, machine, pushUpstream, readJson, runCli, syncedMachine, type Machine } from './support/cli.ts';

// `nortuscc keep-local`: a machine keeps its own copy of a managed file. The case it exists for is a
// machine whose CLAUDE.md and AGENTS.md carry machine-only rules while the repo's copies move on.

const read = (path: string) => readFileSync(path, 'utf8');
const LOCAL_RULES = '# shared rules\n\n## machine-only\n';

// Both instruction files changed here and in the repo since the last apply: two conflicts.
const diverge = (m: Machine) => {
  writeFileSync(join(m.claude, 'CLAUDE.md'), LOCAL_RULES);
  writeFileSync(join(m.codex, 'AGENTS.md'), LOCAL_RULES);
  writeFileSync(join(m.repo, 'claude', 'CLAUDE.md'), '# shared rules, revised\n');
  writeFileSync(join(m.repo, 'codex', 'AGENTS.md'), '# shared rules, revised\n');
  git(m.repo, 'commit', '-qam', 'revise the shared rules');
};

test('kept-local files no longer stop apply --install, and keep this machine\'s copy', async () => {
  const m = machine();
  assert.equal((await runCli(m, ['apply'])).code, 0);
  diverge(m);

  const kept = await runCli(m, ['keep-local', 'claude:CLAUDE.md', 'codex:AGENTS.md']);
  assert.equal(kept.code, 0, kept.stdout + kept.stderr);
  assert.match(kept.stdout, /CLAUDE\.md\s+kept-local/);

  const result = await runCli(m, ['apply', '--install', '--yes', '--no-skills', '--no-hooks', '--no-mcp']);
  assert.equal(result.code, 0, result.stdout + result.stderr);
  assert.doesNotMatch(result.stdout, /conflict/);
  assert.match(result.stdout, /CLAUDE\.md\s+kept-local/);
  assert.ok(installerCalls(m).some((c) => c.cmd === 'claude' && c.args.join(' ') === 'plugin install dart-flutter@dart-flutter'));
  assert.equal(read(join(m.claude, 'CLAUDE.md')), LOCAL_RULES);
  assert.equal(read(join(m.codex, 'AGENTS.md')), LOCAL_RULES);
});

test('capture --take-local and push never copy a kept-local file into the repo', async () => {
  const m = machine();
  assert.equal((await runCli(m, ['apply'])).code, 0);
  diverge(m);
  assert.equal((await runCli(m, ['keep-local', 'claude:CLAUDE.md'])).code, 0);

  const captured = await runCli(m, ['capture', '--take-local']);
  assert.equal(read(join(m.repo, 'claude', 'CLAUDE.md')), '# shared rules, revised\n', captured.stdout + captured.stderr);
  assert.match(captured.stdout, /CLAUDE\.md\s+kept-local/);
  // AGENTS.md is not kept local, so --take-local still resolves its conflict.
  assert.equal(read(join(m.repo, 'codex', 'AGENTS.md')), LOCAL_RULES);
});

test('a capture that read overrides before keep-local ran captures nothing', async () => {
  const m = machine();
  assert.equal((await runCli(m, ['apply'])).code, 0);
  diverge(m);
  const env = process.env;
  process.env = cliEnv(m);
  try {
    const opened = await Effect.runPromise(openCheckout());
    assert.equal((await runCli(m, ['keep-local', 'claude:CLAUDE.md'])).code, 0);
    const run = capture(opened, { targets: ['claude'], takeLocal: true, allowShrink: true, manageConfig: true, signal: new AbortController().signal });
    assert.equal((await Effect.runPromise(run.pipe(Effect.provide(opened.layer)))).code, 1);
  } finally {
    process.env = env;
  }
  assert.equal(read(join(m.repo, 'claude', 'CLAUDE.md')), '# shared rules, revised\n');
});

test('status reports a kept-local file in agreement, and says when the repo\'s copy changed since', async () => {
  const m = machine();
  await syncedMachine(m);
  diverge(m);
  assert.equal((await runCli(m, ['keep-local', 'claude:CLAUDE.md', 'codex:AGENTS.md'])).code, 0);

  const quiet = await runCli(m, ['status']);
  assert.equal(quiet.code, 0, quiet.stdout + quiet.stderr);
  assert.match(quiet.stdout, /CLAUDE\.md\s+kept-local\s+this machine keeps its own copy/);
  assert.match(quiet.stdout, /everything is in agreement/);

  writeFileSync(join(m.repo, 'claude', 'CLAUDE.md'), '# shared rules, revised again\n');
  git(m.repo, 'commit', '-qam', 'revise again');
  const changed = await runCli(m, ['status']);
  assert.equal(changed.code, 0, changed.stdout + changed.stderr);
  assert.match(changed.stdout, /CLAUDE\.md\s+kept-local\s+the repo's copy changed since you kept yours; merge by hand, then nortuscc keep-local claude:CLAUDE\.md/);
  assert.match(changed.stdout, /AGENTS\.md\s+kept-local\s+this machine keeps its own copy/);

  // Keeping it again records the repo's current copy as seen.
  assert.equal((await runCli(m, ['keep-local', 'claude:CLAUDE.md'])).code, 0);
  assert.match((await runCli(m, ['status'])).stdout, /CLAUDE\.md\s+kept-local\s+this machine keeps its own copy/);
});

test('status compares a kept-local file with the checkout\'s copy, even while it is held at an older one', async () => {
  const m = machine();
  await syncedMachine(m);
  const first = git(m.repo, 'rev-parse', 'HEAD');
  diverge(m);
  assert.equal((await runCli(m, ['keep-local', 'claude:CLAUDE.md'])).code, 0);
  mkdirSync(m.state, { recursive: true });
  writeFileSync(join(m.state, 'sync.json'), JSON.stringify({ version: 1, held: { 'file:claude:CLAUDE.md': first } }) + '\n');
  assert.match((await runCli(m, ['status'])).stdout, /CLAUDE\.md\s+kept-local\s+this machine keeps its own copy/);
  writeFileSync(join(m.repo, 'claude', 'CLAUDE.md'), '# shared rules, revised again\n');
  git(m.repo, 'commit', '-qam', 'revise again');
  assert.match((await runCli(m, ['status'])).stdout, /CLAUDE\.md\s+kept-local\s+the repo's copy changed/);
});

test('sync keeps a kept-local file, and shows its incoming change as a conflict with the override', async () => {
  const m = machine();
  await syncedMachine(m);
  writeFileSync(join(m.claude, 'CLAUDE.md'), LOCAL_RULES);
  assert.equal((await runCli(m, ['keep-local', 'claude:CLAUDE.md'])).code, 0);
  pushUpstream(m, { 'claude/CLAUDE.md': '# upstream rules\n' });

  const synced = await runCli(m, ['sync', '--yes']);
  assert.equal(synced.code, 0, synced.stdout + synced.stderr);
  assert.match(synced.stdout, /file:claude:CLAUDE\.md\s+conflict\s+overridden by keepLocal\.claude:CLAUDE\.md/);
  assert.equal(read(join(m.claude, 'CLAUDE.md')), LOCAL_RULES);
  assert.equal(read(join(m.repo, 'claude', 'CLAUDE.md')), '# upstream rules\n');
  assert.match((await runCli(m, ['status'])).stdout, /CLAUDE\.md\s+kept-local\s+the repo's copy changed/);
});

test('keep-local --release manages the file from the repo again', async () => {
  const m = machine();
  assert.equal((await runCli(m, ['apply'])).code, 0);
  diverge(m);
  assert.equal((await runCli(m, ['keep-local', 'claude:CLAUDE.md'])).code, 0);

  const released = await runCli(m, ['keep-local', '--release', 'claude:CLAUDE.md']);
  assert.equal(released.code, 0, released.stdout + released.stderr);
  assert.match(released.stdout, /CLAUDE\.md\s+released/);
  assert.equal(readJson(join(m.state, 'overrides.json')).keepLocal, undefined);
  const refused = await runCli(m, ['apply', '--target', 'claude']);
  assert.equal(refused.code, 1);
  assert.match(refused.stdout, /CLAUDE\.md\s+refused\s+conflict/);
});

test('keep-local refuses an unknown file, a file not kept, and no file, changing nothing', async () => {
  const m = machine();
  assert.equal((await runCli(m, ['apply'])).code, 0);
  for (const args of [['keep-local', 'claude:NOPE.md'], ['keep-local', '--release', 'claude:CLAUDE.md'], ['keep-local']]) {
    const result = await runCli(m, args);
    assert.equal(result.code, 2, `${args.join(' ')}: ${result.stdout}${result.stderr}`);
  }
  assert.match((await runCli(m, ['keep-local', 'claude:NOPE.md'])).stderr, /claude:CLAUDE\.md/);
  assert.equal(existsSync(join(m.state, 'overrides.json')) && 'keepLocal' in readJson(join(m.state, 'overrides.json')), false);
});

test('uninstall leaves a kept-local file as this machine has it, even forced', async () => {
  const m = machine();
  assert.equal((await runCli(m, ['apply'])).code, 0);
  diverge(m);
  assert.equal((await runCli(m, ['keep-local', 'claude:CLAUDE.md'])).code, 0);

  const result = await runCli(m, ['uninstall', '--yes', '--force']);
  assert.equal(result.code, 0, result.stdout + result.stderr);
  assert.equal(read(join(m.claude, 'CLAUDE.md')), LOCAL_RULES);
  assert.doesNotMatch(result.stdout, /CLAUDE\.md/);
});
