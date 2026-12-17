import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lstatSync, readlinkSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { Effect } from 'effect';
import { hashText, StateStore, validMcpRouting } from '../src/index.ts';
import { MCP_ROUTING_BLOCK_ID, MCP_ROUTING_BYTES } from '../src/state.ts';
import { configMachine } from './config-machine.ts';

const id = 'claude:CLAUDE.md' as const;
const key = `config:${id}`;
const local = (m: ReturnType<typeof configMachine>) => join(m.paths.claude, 'CLAUDE.md');
// What the retired app's connect (active) and disconnect did: record the receipt, then add or
// remove the exact owned span.
const routing = async (m: ReturnType<typeof configMachine>, active: boolean) => {
  const receipt = { fileId: id, blockId: MCP_ROUTING_BLOCK_ID, bytes: MCP_ROUTING_BYTES, state: active ? 'active' : 'released' };
  await Effect.runPromise(Effect.flatMap(StateStore, store => store.update(s => ({ ...s, mcpRouting: { version: 1, files: { [id]: receipt } } }))).pipe(Effect.provide(m.layer())));
  const text = m.read(local(m));
  if (active) m.write(local(m), (text ?? '') + MCP_ROUTING_BYTES);
  else if (text?.includes(MCP_ROUTING_BYTES)) m.write(local(m), text.replace(MCP_ROUTING_BYTES, ''));
};
const ownership = (m: ReturnType<typeof configMachine>) => JSON.parse(m.read(join(m.paths.stateRoot, 'state.json'))!).mcpRouting;

test('an owned block keeps the portable baseline through apply and capture', async () => {
  const m = configMachine();
  await m.sync();
  await routing(m, true);
  assert.equal(m.state().files[id]!.hash, hashText('# repo claude\n'));
  assert.equal((await m.report()).items.find(i => i.key === key)!.state, 'clean');
  m.write(local(m), `# edited\r\n${MCP_ROUTING_BYTES}trailing prose\r\n`);
  await m.sync('capture');
  assert.equal(m.read(join(m.paths.repo, 'claude/CLAUDE.md')), '# edited\r\ntrailing prose\r\n');
});

for (const force of [false, true]) test(`apply retires active guidance with force=${force}`, async () => {
  const m = configMachine(); await m.sync(); await routing(m, true);
  m.write(join(m.paths.repo, 'claude/CLAUDE.md'), '# next\n');
  if (force) m.write(local(m), `# local\n${MCP_ROUTING_BYTES}`);
  await m.sync('apply', { force });
  assert.equal(m.read(local(m)), '# next\n');
  assert.equal(m.state().files[id]!.hash, hashText('# next\n'));
  assert.equal(ownership(m).files[id].state, 'released');
});

test('apply retires an active block even when the instructions are otherwise in sync', async () => {
  const m = configMachine(); await m.sync(); await routing(m, true);
  await m.sync('apply');
  assert.equal(m.read(local(m)), '# repo claude\n');
  assert.equal(ownership(m).files[id].state, 'released');
  assert.equal((await m.sync('apply')).plan.steps.length, 0, 'a retired block causes no repeated writes');
});

for (const damage of ['edited', 'duplicate', 'foreign', 'invalid'] as const) {
  test(`${damage} ownership refuses apply, capture and uninstall even forced`, async () => {
    const m = configMachine(); await m.sync(); await routing(m, true);
    if (damage === 'edited') m.write(local(m), m.read(local(m))!.replace('For nortuscc', 'Changed nortuscc'));
    if (damage === 'duplicate') m.write(local(m), m.read(local(m))! + MCP_ROUTING_BYTES);
    if (damage === 'foreign' || damage === 'invalid') {
      const path = join(m.paths.stateRoot, 'state.json'); const state = JSON.parse(m.read(path)!);
      if (damage === 'foreign') delete state.mcpRouting;
      else state.mcpRouting.files[id].bytes = 'untrusted';
      m.write(path, JSON.stringify(state));
    }
    const before = m.read(local(m)); const repo = m.read(join(m.paths.repo, 'claude/CLAUDE.md'));
    for (const kind of ['apply', 'capture', 'uninstall'] as const) {
      const result = await m.sync(kind, { force: true });
      assert.match(result.plan.skipped.find(i => i.key === key)!.reason, /routing/i);
      assert.equal(m.read(local(m)), before); assert.equal(m.read(join(m.paths.repo, 'claude/CLAUDE.md')), repo);
    }
  });
}

test('apply does not invent a missing active block', async () => {
  const m = configMachine(); await m.sync(); await routing(m, true);
  m.write(local(m), '# repo claude\n');
  await m.sync(); assert.equal(m.read(local(m)), '# repo claude\n');
});

for (const kind of ['apply', 'capture', 'uninstall'] as const) test(`${kind} refuses stale exact bytes even when coarse state stays unchanged`, async () => {
  const m = configMachine(); await m.sync(); await routing(m, true);
  m.write(local(m), '# local one\n' + MCP_ROUTING_BYTES);
  const report = await m.report(); const plan = m.plan(report, kind, { force: true });
  m.write(local(m), '# local two\n' + MCP_ROUTING_BYTES);
  const events = await m.execute(plan, report);
  const result = events.find(e => e.type === 'finished' && e.key === key);
  assert.equal(result?.type === 'finished' ? result.outcome : undefined, 'failed');
  assert.equal(m.read(local(m)), '# local two\n' + MCP_ROUTING_BYTES);
});

test('released receipt survives StateStore writes and strips original routing during uninstall', async () => {
  const m = configMachine(); await m.sync(); await routing(m, true); await routing(m, false);
  const original = join(m.paths.backups, 'nortuscc-2026-10-06T00-00-00-000Z', 'claude', 'CLAUDE.md');
  m.write(original, 'original\r\n' + MCP_ROUTING_BYTES + 'tail\r\n');
  await Effect.runPromise(Effect.flatMap(StateStore, store => store.update(s => ({ ...s, repo: m.paths.repo }))).pipe(Effect.provide(m.layer())));
  await m.sync('uninstall');
  assert.equal(m.read(local(m)), 'original\r\ntail\r\n');
  assert.equal(ownership(m).files[id].state, 'released');
});

test('uninstall retires live routing and leaves no active receipt', async () => {
  const m = configMachine(); m.write(local(m), 'original\r\n');
  await m.sync(); await routing(m, true); await m.sync('uninstall');
  assert.equal(m.read(local(m)), 'original\r\n');
  assert.equal(ownership(m).files[id].state, 'released');
});

test('malformed optional ownership is retained and fails closed without marker bytes', async () => {
  const m = configMachine(); await m.sync();
  const path = join(m.paths.stateRoot, 'state.json'); const state = JSON.parse(m.read(path)!);
  state.mcpRouting = { invalid: true }; m.write(path, JSON.stringify(state));
  await Effect.runPromise(Effect.flatMap(StateStore, store => store.update(s => ({ ...s, repo: m.paths.repo }))).pipe(Effect.provide(m.layer())));
  assert.deepEqual(ownership(m), { invalid: true });
  assert.equal(validMcpRouting(ownership(m)), false);
  assert.equal((await m.report()).items.find(i => i.key === key)!.state, 'routing-conflict');
});

test('a released receipt on an edited block blocks the file until the block is gone', async () => {
  const m = configMachine(); await m.sync(); await routing(m, true);
  const edited = m.read(local(m))!.replace('For nortuscc', 'Edited nortuscc');
  m.write(local(m), edited);
  await routing(m, false);
  assert.equal(m.read(local(m)), edited);
  const unmanaged = await m.report({ source: 'overrides.json', issues: [], value: { manageConfig: false } });
  assert.equal(unmanaged.items.find(i => i.key === key)!.disposition, 'blocked');
  assert.equal((await m.sync('apply', { force: true })).plan.steps.some(s => s.key === key), false);
  m.write(local(m), '# repo claude\n' + MCP_ROUTING_BYTES);
  await m.sync();
  assert.equal(m.read(local(m)), '# repo claude\n');
  m.write(join(m.paths.backups, 'nortuscc-2026-10-06T00-00-00-000Z', 'claude', 'CLAUDE.md'), 'old\r\n' + MCP_ROUTING_BYTES);
  await m.sync('uninstall');
  assert.equal(m.read(local(m)), 'old\r\n');
});

test('a released receipt alone never causes repeated uninstall writes', async () => {
  const m = configMachine(); await m.sync(); await routing(m, true); await m.sync('uninstall');
  assert.equal((await m.sync('uninstall')).plan.steps.length, 0);
});

test('routing-only ownership removes its span on uninstall without deleting the unmanaged body', async () => {
  const m = configMachine(); m.write(local(m), 'existing\r\n');
  await routing(m, true); await m.sync('uninstall');
  assert.equal(m.read(local(m)), 'existing\r\n');
});

test('a repo routing marker is foreign, never silently stripped or copied', async () => {
  const m = configMachine(); await m.sync();
  m.write(join(m.paths.repo, 'claude/CLAUDE.md'), '# public\n' + MCP_ROUTING_BYTES);
  assert.match((await m.sync('apply', { force: true })).plan.skipped.find(s => s.key === key)!.reason, /foreign MCP routing/);
  assert.equal(m.read(local(m)), '# repo claude\n');
});

test('forced capture publishes only the body and preserves a whole live-file backup', async () => {
  const m = configMachine(); await m.sync(); await routing(m, true);
  m.write(join(m.paths.repo, 'claude/CLAUDE.md'), '# repo moved\n');
  m.write(local(m), '# local moved\r\n' + MCP_ROUTING_BYTES);
  const result = await m.sync('capture', { force: true });
  assert.equal(m.read(join(m.paths.repo, 'claude/CLAUDE.md')), '# local moved\r\n');
  const done = result.events.find(e => e.type === 'done');
  assert.ok(done?.type === 'done' && done.backups);
  assert.equal(m.read(join(done.backups, 'claude/capture/CLAUDE.md')), '# local moved\r\n' + MCP_ROUTING_BYTES);
});

test('CRLF-only edits remain visible to exact evidence despite normalized portable hashes', async () => {
  const m = configMachine(); await m.sync(); await routing(m, true);
  m.write(join(m.paths.repo, 'claude/CLAUDE.md'), '# next\n');
  const report = await m.report(); const plan = m.plan(report);
  m.write(local(m), '# repo claude\r\n' + MCP_ROUTING_BYTES);
  const events = await m.execute(plan, report);
  assert.ok(events.some(e => e.type === 'finished' && e.key === key && e.outcome === 'failed'));
  assert.equal(m.read(local(m)), '# repo claude\r\n' + MCP_ROUTING_BYTES);
});

test('an original with foreign routing is refused even without a current receipt', async () => {
  const m = configMachine(); await m.sync();
  m.write(join(m.paths.backups, 'nortuscc-2026-10-06T00-00-00-000Z', 'claude', 'CLAUDE.md'), 'original\n' + MCP_ROUTING_BYTES);
  const result = await m.sync('uninstall', { force: true });
  assert.match(result.notes[key]!, /^failed: .*routing conflict/);
  assert.equal(m.read(local(m)), '# repo claude\n');
});

test('uninstall with routing restores an original symlink when its target contains no routing', async () => {
  const m = configMachine();
  const target = join(m.paths.claude, 'original.md'); m.write(target, 'original\r\n');
  symlinkSync('original.md', local(m));
  await m.sync(); await routing(m, true); await m.sync('uninstall');
  assert.ok(lstatSync(local(m)).isSymbolicLink());
  assert.equal(readlinkSync(local(m)), 'original.md');
  assert.equal(m.read(local(m)), 'original\r\n');
});

test('restoration refuses a link target containing released routing instead of resurrecting it', async () => {
  const m = configMachine(); const target = join(m.paths.claude, 'original.md');
  m.write(target, 'original\r\n'); symlinkSync('original.md', local(m));
  await m.sync(); await routing(m, true); await routing(m, false);
  m.write(target, 'original\r\n' + MCP_ROUTING_BYTES);
  const result = await m.sync('uninstall', { force: true });
  assert.match(result.notes[key]!, /^failed: Original backup is a link containing routing/);
  assert.equal(m.read(local(m)), '# repo claude\n');
  assert.equal(m.read(target), 'original\r\n' + MCP_ROUTING_BYTES);
});

test('apply leaves the routing block in a kept-local file alone', async () => {
  const m = configMachine(); await m.sync(); await routing(m, true);
  const before = m.read(local(m));
  const report = await m.report({ source: 'overrides.json', issues: [], value: { keepLocal: { [id]: hashText('# repo claude\n') } } });
  const plan = m.plan(report, 'apply', { force: true });
  assert.equal(plan.steps.some(s => s.key === key), false);
  await m.execute(plan, report);
  assert.equal(m.read(local(m)), before);
  assert.equal(ownership(m).files[id].state, 'active');
});
