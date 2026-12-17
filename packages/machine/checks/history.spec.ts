import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Effect, Layer } from 'effect';
import { HistoryStore, historyStore, machinePaths, nodeFs, type HistoryInput } from '../src/index.ts';

// A temp state root; `dates` are handed out one per append, the last one repeating.
const setup = (dates: ReadonlyArray<string> = ['2026-10-06T12:00:00.000Z']) => {
  const root = mkdtempSync(join(tmpdir(), 'machine-history-'));
  const stateRoot = join(root, 'state');
  const paths = {
    repo: root, claude: root, codex: root, codexOpenRouter: root, agentsSkills: root, stateRoot, backups: join(stateRoot, 'backups'),
  };
  let next = 0;
  const now = () => new Date(dates[Math.min(next++, dates.length - 1)]!);
  const layer = historyStore(now).pipe(Layer.provide(Layer.mergeAll(machinePaths(paths), nodeFs)));
  const append = (event: HistoryInput) => Effect.runPromise(HistoryStore.use((h) => h.append(event)).pipe(Effect.provide(layer)));
  const dir = join(stateRoot, 'history');
  const lines = (name: string) => readFileSync(join(dir, name), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
  return { dir, append, lines };
};

const decided = (itemId: string): HistoryInput =>
  ({ kind: 'decided', actor: 'cli', setupId: 'local', itemId, revision: null, commit: 'a'.repeat(40), decision: 'accept' });

test('each event is one stamped line in its month file', async () => {
  const { dir, append, lines } = setup();
  await append(decided('integration:hk'));
  assert.deepEqual(readdirSync(dir), ['2026-10.jsonl']);
  const text = readFileSync(join(dir, '2026-10.jsonl'), 'utf8');
  assert.ok(text.startsWith('{"v":1,"at":"2026-10-06T12:00:00.000Z","kind":"decided"'));
  assert.equal(text.split('\n').length, 2);
  assert.deepEqual(lines('2026-10.jsonl'), [{ v: 1, at: '2026-10-06T12:00:00.000Z', ...decided('integration:hk') }]);
});

test('events roll over into the next month file', async () => {
  const { dir, append, lines } = setup(['2026-09-30T23:59:59.000Z', '2026-10-01T00:00:00.000Z']);
  await append(decided('integration:a'));
  await append(decided('integration:b'));
  assert.deepEqual(readdirSync(dir), ['2026-09.jsonl', '2026-10.jsonl']);
  assert.deepEqual([...lines('2026-09.jsonl'), ...lines('2026-10.jsonl')].map((e) => e.itemId), ['integration:a', 'integration:b']);
});

test('after a torn last line the next event still lands on its own line', async () => {
  const { dir, append } = setup();
  mkdirSync(dir, { recursive: true });
  const torn = '{"v":1,"at":"2026-10-06T11:30';
  writeFileSync(join(dir, '2026-10.jsonl'), torn);
  await append(decided('integration:hk'));
  const [first, second] = readFileSync(join(dir, '2026-10.jsonl'), 'utf8').split('\n');
  assert.equal(first, torn);
  assert.equal(JSON.parse(second!).itemId, 'integration:hk');
});
