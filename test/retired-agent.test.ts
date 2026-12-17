import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { retireAgentService } from '../src/retired-agent.ts';

const CLI_ARGV = '/usr/bin/node /home/me/claude-config/bin/nortuscc.mjs agent run';

function machine(platform: NodeJS.Platform) {
  const home = mkdtempSync(join(tmpdir(), 'nortuscc-retired-'));
  const state = join(home, 'state');
  const ran: string[] = [];
  const input = { env: { NORTUSCC_STATE_DIR: state }, home, platform, uid: 501, run: (argv: readonly string[]) => { ran.push(argv.join(' ')); } };
  mkdirSync(join(state, 'agent'), { recursive: true });
  writeFileSync(join(state, 'agent', 'state.json'), '{}');
  const writeUnit = (path: string, text: string, encoding: BufferEncoding = 'utf8') => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text, encoding);
    return path;
  };
  return { home, state, ran, input, writeUnit };
}

test('macOS: the CLI-installed launch agent and the agent state are removed, then booted out', () => {
  const m = machine('darwin');
  const unit = m.writeUnit(join(m.home, 'Library', 'LaunchAgents', 'com.nortuscc.agent.plist'), `<string>${CLI_ARGV}</string>`);
  assert.equal(retireAgentService(false, m.input), true);
  assert.equal(existsSync(unit), false);
  assert.equal(existsSync(join(m.state, 'agent')), false);
  assert.deepEqual(m.ran, ['launchctl bootout gui/501/com.nortuscc.agent']);
});

test('Linux: the user unit is disabled and removed, and the running service stopped last', () => {
  const m = machine('linux');
  const unit = m.writeUnit(join(m.home, '.config', 'systemd', 'user', 'nortuscc-agent.service'), `ExecStart=${CLI_ARGV}`);
  assert.equal(retireAgentService(false, m.input), true);
  assert.equal(existsSync(unit), false);
  assert.equal(existsSync(join(m.state, 'agent')), false);
  assert.deepEqual(m.ran, [
    'systemctl --user disable nortuscc-agent.service',
    'systemctl --user daemon-reload',
    'systemctl --user stop nortuscc-agent.service',
  ]);
});

test('Windows: the scheduled task is ended and deleted; run by the task itself, it is not ended', () => {
  for (const self of [false, true]) {
    const m = machine('win32');
    m.writeUnit(join(m.state, 'agent', 'nortuscc-agent.xml'), `﻿<Arguments>${CLI_ARGV}</Arguments>`, 'utf16le');
    assert.equal(retireAgentService(self, m.input), true);
    assert.equal(existsSync(join(m.state, 'agent')), false);
    assert.deepEqual(m.ran, [
      ...(self ? [] : ['schtasks /End /TN nortuscc-agent']),
      'schtasks /Delete /TN nortuscc-agent /F',
    ]);
  }
});

test("a unit that does not run nortuscc.mjs is the desktop app's and stays", () => {
  const m = machine('darwin');
  const unit = m.writeUnit(join(m.home, 'Library', 'LaunchAgents', 'com.nortuscc.agent.plist'), '<string>/Applications/Nortuscc.app/bun</string>');
  assert.equal(retireAgentService(false, m.input), false);
  assert.equal(existsSync(unit), true);
  assert.equal(existsSync(join(m.state, 'agent')), true);
  assert.deepEqual(m.ran, []);
});

test('no unit: nothing runs and the state stays', () => {
  const m = machine('linux');
  assert.equal(retireAgentService(false, m.input), false);
  assert.equal(existsSync(join(m.state, 'agent')), true);
  assert.deepEqual(m.ran, []);
});

test('the removed agent and machines commands exit 2 and say so', () => {
  const bin = join(import.meta.dirname, '..', 'bin', 'nortuscc.mjs');
  const home = mkdtempSync(join(tmpdir(), 'nortuscc-retired-'));
  for (const verb of ['agent', 'machines']) {
    assert.throws(
      () => execFileSync(process.execPath, [bin, verb, 'run'], {
        encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, NORTUSCC_STATE_DIR: join(home, 'state') },
      }),
      (e: { status: number; stderr: string }) => {
        assert.equal(e.status, 2);
        assert.match(e.stderr, new RegExp(`'${verb}' was removed`));
        return true;
      },
    );
  }
});
