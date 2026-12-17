import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SNAPSHOT_FORMAT, snapshotFor, snapshotKey } from '../src/index.ts';
import { runSync, tempRepo } from './support/repo.ts';

const NONE = { value: {}, source: 'overrides.json', issues: [] };
const EFFORT = 'setting:claude:settings.json#effortLevel';

test('a snapshot is keyed by commit and holds, and reused', async () => {
  const repo = tempRepo();
  const stateRoot = join(repo.root, 'state');
  const input = { repo: repo.dir, stateRoot, commit: repo.first, held: {}, overrides: NONE };
  const first = await runSync(snapshotFor({ ...input, now: new Date('2026-10-07T00:00:00.000Z') }));
  assert.equal(first.repo.startsWith(join(stateRoot, 'snapshots')), true);
  writeFileSync(join(first.repo, 'claude/CLAUDE.md'), '# touched\n');
  const again = await runSync(snapshotFor({ ...input, now: new Date('2026-10-07T01:00:00.000Z') }));
  assert.equal(again.repo, first.repo);
  assert.equal(readFileSync(join(again.repo, 'claude/CLAUDE.md'), 'utf8'), '# touched\n');
  assert.equal(JSON.parse(readFileSync(join(again.repo, '.snapshot.json'), 'utf8')).usedAt, '2026-10-07T01:00:00.000Z');
  const held = await runSync(snapshotFor({ ...input, held: { [EFFORT]: repo.first }, now: new Date() }));
  assert.notEqual(held.repo, first.repo);
});

test('the snapshot key covers the composition format, so a new format never reuses old folders', async () => {
  const repo = tempRepo();
  const stateRoot = join(repo.root, 'state');
  const key = { commit: repo.first, held: {}, repoUrl: repo.dir, profile: 'default' };
  const snapshot = await runSync(snapshotFor({ commit: repo.first, held: {}, repo: repo.dir, stateRoot, overrides: NONE, now: new Date() }));
  assert.equal(snapshot.repo, join(stateRoot, 'snapshots', snapshotKey(key)));
  assert.notEqual(snapshotKey(key, SNAPSHOT_FORMAT + 1), snapshotKey(key));
});
