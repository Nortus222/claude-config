import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Effect, Layer } from 'effect';
import {
  addCommand, additionLockEntry, agentSkillsDirs, installedSkillNames, machinePaths, nodeFs, Processes, readExposure, readSkillLock,
  installerFailure, matchSkillName, removeCommand, runInstaller, skillExposure, updateCommand, type Command,
} from '../src/index.ts';

const skillsMachine = () => {
  const home = mkdtempSync(join(tmpdir(), 'machine-skills-'));
  const paths = {
    repo: join(home, 'repo'), claude: join(home, '.claude'), codex: join(home, '.codex'),
    codexOpenRouter: join(home, '.codex-openrouter'), agentsSkills: join(home, '.agents', 'skills'),
    stateRoot: join(home, 'state'), backups: join(home, 'state', 'backups'),
  };
  const layer = Layer.mergeAll(machinePaths(paths), nodeFs);
  const run = <A, E>(effect: Effect.Effect<A, E, any>) => Effect.runPromise(effect.pipe(Effect.provide(layer)) as Effect.Effect<A, E>);
  return { home, paths, layer, run };
};

test('a missing, unparseable or misshapen lock reads as empty', async () => {
  const { paths, run } = skillsMachine();
  assert.deepEqual(await run(readSkillLock), { skills: {} });
  mkdirSync(join(paths.agentsSkills, '..'), { recursive: true });
  for (const text of ['{nope', '[]', '{"skills": 3}']) {
    writeFileSync(join(paths.agentsSkills, '..', '.skill-lock.json'), text);
    assert.deepEqual(await run(readSkillLock), { skills: {} });
  }
  writeFileSync(join(paths.agentsSkills, '..', '.skill-lock.json'), '{"skills":{"a":{"source":"o/r"}}}');
  assert.deepEqual(await run(readSkillLock), { skills: { a: { source: 'o/r' } } });
});

test('installed names are the store directories and links, sorted', async () => {
  const { home, paths, run } = skillsMachine();
  assert.deepEqual(await run(installedSkillNames), []);
  mkdirSync(join(paths.agentsSkills, 'b'), { recursive: true });
  mkdirSync(join(paths.agentsSkills, 'a'));
  writeFileSync(join(paths.agentsSkills, 'README'), 'not a skill');
  symlinkSync(join(home, 'elsewhere'), join(paths.agentsSkills, 'c'));
  assert.deepEqual(await run(installedSkillNames), ['a', 'b', 'c']);
});

test('Claude loads from its own directory, Codex from the store and its own', () => {
  const { paths } = skillsMachine();
  assert.deepEqual(agentSkillsDirs(paths, 'claude'), [join(paths.claude, 'skills')]);
  assert.deepEqual(agentSkillsDirs(paths, 'codex'), [paths.agentsSkills, join(paths.codex, 'skills')]);
});

test('exposure follows links, ignores dot entries and counts the store for Codex', async () => {
  const { paths, run } = skillsMachine();
  mkdirSync(join(paths.agentsSkills, 'tdd'), { recursive: true });
  mkdirSync(join(paths.claude, 'skills'), { recursive: true });
  symlinkSync(join(paths.agentsSkills, 'tdd'), join(paths.claude, 'skills', 'tdd'));
  symlinkSync(join(paths.agentsSkills, 'removed'), join(paths.claude, 'skills', 'removed'));
  mkdirSync(join(paths.codex, 'skills', '.system'), { recursive: true });
  assert.deepEqual(await run(readExposure(['claude', 'codex'])), { list: { claude: ['tdd'], codex: ['tdd'] }, errors: [] });
});

test('a copied skill counts as exposed; an agent never given a skill exposes none', async () => {
  const { paths, run } = skillsMachine();
  mkdirSync(join(paths.claude, 'skills', 'copied'), { recursive: true });
  assert.deepEqual(await run(readExposure(['claude', 'codex'])), { list: { claude: ['copied'], codex: [] }, errors: [] });
});

test('a skill only in the store is exposed to Codex but not Claude', async () => {
  const { paths, run } = skillsMachine();
  mkdirSync(join(paths.agentsSkills, 'x'), { recursive: true });
  const { list } = await run(readExposure(['claude', 'codex']));
  assert.deepEqual(list, { claude: [], codex: ['x'] });
});

test('an unreadable agent directory is an error, never an empty list', async (t) => {
  if (process.platform === 'win32') return t.skip('Windows chmod does not deny directory access');
  if (process.getuid?.() === 0) return t.skip('permissions are not enforced for root');
  const { paths, run } = skillsMachine();
  mkdirSync(join(paths.claude, 'skills'), { recursive: true });
  chmodSync(join(paths.claude, 'skills'), 0o000);
  try {
    const result = await run(readExposure(['claude']));
    assert.deepEqual(result.list, {});
    assert.match(result.errors[0]!, /could not read the skill directory for claude-code/);
  } finally {
    chmodSync(join(paths.claude, 'skills'), 0o755);
  }
});

test('a stray file where the skills directory should be is an error, not a throw', async () => {
  const { paths, run } = skillsMachine();
  mkdirSync(paths.claude, { recursive: true });
  writeFileSync(join(paths.claude, 'skills'), 'oops');
  const result = await run(readExposure(['claude']));
  assert.deepEqual(result.list, {});
  assert.equal(result.errors.length, 1);
});

test('skillExposure splits exposed, partial and missing', () => {
  assert.deepEqual(skillExposure({ names: ['a', 'b', 'c'], targets: ['claude', 'codex'], list: { claude: ['a', 'b'], codex: ['a'] } }),
    { exposed: ['a'], partial: [{ name: 'b', missing: ['codex'] }], missing: ['c'] });
  assert.deepEqual(skillExposure({ names: [], targets: ['codex'], list: { codex: ['x'] } }), { exposed: [], partial: [], missing: [] });
  assert.deepEqual(skillExposure({ names: ['a'], targets: ['claude'], list: {} }), { exposed: [], partial: [], missing: ['a'] });
  // An agent outside the selection never makes a skill partial.
  assert.deepEqual(skillExposure({ names: ['a'], targets: ['claude'], list: { claude: ['a'], codex: [] } }), { exposed: ['a'], partial: [], missing: [] });
});

test('skillExposure finds a name an agent lists in another case', () => {
  assert.deepEqual(skillExposure({ names: ['TDD'], targets: ['claude'], list: { claude: ['tdd'] } }), { exposed: ['TDD'], partial: [], missing: [] });
});

test('matchSkillName prefers an exact name, folds case otherwise, and finds none for an ambiguous fold', () => {
  assert.equal(matchSkillName(['tdd', 'want'], 'TDD'), 'tdd');
  assert.equal(matchSkillName(['tdd', 'TDD'], 'TDD'), 'TDD');
  assert.equal(matchSkillName(['tdd', 'TDD'], 'Tdd'), undefined);
  assert.equal(matchSkillName(['want'], 'TDD'), undefined);
});

test('installer argv: variadic names, explicit agents, global and non-interactive', () => {
  assert.deepEqual(addCommand({ source: 'o/r', skills: ['a', 'b'], targets: ['claude', 'codex'] }).args,
    ['-y', 'skills', 'add', 'o/r', '--skill', 'a', 'b', '--agent', 'claude-code', 'codex', '--global', '--yes']);
  assert.deepEqual(addCommand({ source: 'o/r', skills: ['a'], targets: ['claude'] }).args,
    ['-y', 'skills', 'add', 'o/r', '--skill', 'a', '--agent', 'claude-code', '--global', '--yes']);
  assert.deepEqual(updateCommand(['a', 'b']).args, ['-y', 'skills', 'update', 'a', 'b', '--global', '--yes']);
  assert.deepEqual(removeCommand(['a']).args, ['-y', 'skills', 'remove', 'a', '--global', '--yes']);
  assert.equal(addCommand({ source: 'o/r', skills: ['a'], targets: [] }).cmd, 'npx');
});

test('runInstaller reports a non-zero exit as a failed result', async () => {
  const seen: Command[] = [];
  const fake = Layer.succeed(Processes, { run: (c) => Effect.sync(() => { seen.push(c); return { code: 3, stdout: '' }; }) });
  const result = await Effect.runPromise(runInstaller(updateCommand(['a'])).pipe(Effect.provide(fake)));
  assert.deepEqual(result, { ok: false, note: 'npx exited with 3' });
  // Teed: the output is still shown, and its tail explains a failure.
  assert.equal(seen[0]!.output, 'tee');
  const ok = Layer.succeed(Processes, { run: () => Effect.succeed({ code: 0, stdout: '' }) });
  assert.deepEqual(await Effect.runPromise(runInstaller(updateCommand(['a'])).pipe(Effect.provide(ok))), { ok: true, note: '' });
});

test('installerFailure names skills a source no longer has, from styled installer output', () => {
  const output = '\x1b[36m┌\x1b[39m  skills\n│\n\x1b[31m■\x1b[39m  No matching skills found for: resolving-merge-conflicts\n●  Available skills:\n│    - ask-matt\n│    - tdd\n└\n';
  assert.deepEqual(installerFailure(1, output, 'mattpocock/skills'), { missing: ['resolving-merge-conflicts'],
    note: "mattpocock/skills no longer has resolving-merge-conflicts. Remove it from your profile's skills, then apply again." });
  assert.deepEqual(installerFailure(1, '■  No matching skills found for: a, b\n', 'o/r').missing, ['a', 'b']);
  assert.match(installerFailure(1, '■  No matching skills found for: a, b\n', 'o/r').note, /^o\/r no longer has a, b\. Remove them /);
  // Names split on commas and whitespace alike, as they are requested; quotes and a closing stop are dropped.
  assert.deepEqual(installerFailure(1, "No matching skills found for: 'a',b  c.\n", 'o/r').missing, ['a', 'b', 'c']);
  assert.equal(installerFailure(1, '■  No matching skills found for: gone\n', 'o/r', 'c'.repeat(40)).note,
    "o/r at ccccccc doesn't have gone. Move the pin to a commit that has it, or remove it from your profile's skills, then apply again.");
});

test('addCommand refuses a skill name the installer would split, join ambiguously or read as a flag', () => {
  for (const name of ['two words', 'a,b', '-x', '--skill', 'tab\there', ''])
    assert.throws(() => addCommand({ source: 'o/r', skills: ['ok', name], targets: ['claude'] }), /can't be installed/);
});

test('installerFailure otherwise keeps the last error line, bounded, with the exit code', () => {
  assert.deepEqual(installerFailure(1, 'Cloning…\n\x1b[31mError: fatal: repository not found\x1b[0m\nDone\n'), { missing: [], note: 'Error: fatal: repository not found (npx exited with 1)' });
  assert.equal(installerFailure(2, 'just one line\n').note, 'just one line (npx exited with 2)');
  assert.equal(installerFailure(3, '').note, 'npx exited with 3');
  assert.equal([...installerFailure(1, `error ${'x'.repeat(1000)}`).note].length <= 320, true);
});

test('runInstaller notes why the installer failed from its captured output', async () => {
  const fake = Layer.succeed(Processes, { run: () => Effect.succeed({ code: 1, stdout: '', stderr: 'npm ERR! code E404\nnpm ERR! 404 Not Found - skills@9\n' }) });
  assert.deepEqual(await Effect.runPromise(runInstaller(updateCommand(['a'])).pipe(Effect.provide(fake))), { ok: false, note: 'npm ERR! 404 Not Found - skills@9 (npx exited with 1)' });
});

test('native selector lock identity differs from folder name and rejects ambiguous sanitized aliases', () => {
  const meta = { source: 'fixture/source' };
  assert.deepEqual(additionLockEntry({ skills: { 'Design Review': meta } }, 'design-review'), { selectorName: 'Design Review', meta });
  assert.equal(additionLockEntry({ skills: { 'Design Review': meta, 'Design-Review': meta } }, 'design-review'), undefined);
});
