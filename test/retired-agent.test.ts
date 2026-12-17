import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { retireAgentService } from '../src/retired-agent.ts';

const CLI_ARGV = '/usr/bin/node /home/me/claude-config/bin/nortuscc.mjs agent run';

// The fake service manager: every command succeeds, and a query for the service finds nothing
// unless `loaded`.
const QUERIES = /^(launchctl print|systemctl --user is-|schtasks \/Query)/;

function machine(platform: NodeJS.Platform, { loaded = false } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'nortuscc-retired-'));
  const state = join(home, 'state');
  const ran: string[] = [];
  const run = (argv: readonly string[]) => {
    const line = argv.join(' ');
    ran.push(line);
    return QUERIES.test(line) && !loaded ? 1 : 0;
  };
  const input = { env: { NORTUSCC_STATE_DIR: state }, home, platform, uid: 501, run };
  mkdirSync(join(state, 'agent'), { recursive: true });
  writeFileSync(join(state, 'agent', 'state.json'), '{}');
  const writeUnit = (path: string, text: string, encoding: BufferEncoding = 'utf8') => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text, encoding);
    return path;
  };
  return { home, state, ran, input, writeUnit };
}
type Machine = ReturnType<typeof machine>;

const plist = (m: Machine, text = `<string>${CLI_ARGV}</string>`) =>
  m.writeUnit(join(m.home, 'Library', 'LaunchAgents', 'com.nortuscc.agent.plist'), text);
const systemdUnit = (m: Machine) =>
  m.writeUnit(join(m.home, '.config', 'systemd', 'user', 'nortuscc-agent.service'), `ExecStart=${CLI_ARGV}`);

test('macOS: the launch agent is booted out, then its plist and the agent state are removed', () => {
  const m = machine('darwin');
  const unit = plist(m);
  assert.equal(retireAgentService(false, m.input), true);
  assert.equal(existsSync(unit), false);
  assert.equal(existsSync(join(m.state, 'agent')), false);
  assert.deepEqual(m.ran, ['launchctl bootout gui/501/com.nortuscc.agent', 'launchctl print gui/501/com.nortuscc.agent']);
});

test('macOS: run by the service itself, the plist goes before the bootout that ends it', () => {
  const m = machine('darwin', { loaded: true });
  const unit = plist(m);
  assert.equal(retireAgentService(true, m.input), true);
  assert.equal(existsSync(unit), false);
  assert.deepEqual(m.ran, ['launchctl bootout gui/501/com.nortuscc.agent']);
});

test('Linux: the user unit is disabled and stopped, then removed', () => {
  const m = machine('linux');
  const unit = systemdUnit(m);
  assert.equal(retireAgentService(false, m.input), true);
  assert.equal(existsSync(unit), false);
  assert.equal(existsSync(join(m.state, 'agent')), false);
  assert.deepEqual(m.ran, [
    'systemctl --user disable --now nortuscc-agent.service',
    'systemctl --user is-enabled nortuscc-agent.service',
    'systemctl --user is-active nortuscc-agent.service',
    'systemctl --user daemon-reload',
  ]);
});

test('Linux: run by the service itself, the unit goes before the stop that ends it', () => {
  const m = machine('linux', { loaded: true });
  const unit = systemdUnit(m);
  assert.equal(retireAgentService(true, m.input), true);
  assert.equal(existsSync(unit), false);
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
      'schtasks /Query /TN nortuscc-agent',
    ]);
  }
});

test('a service the manager still knows keeps its unit and state, so the next run tries again', () => {
  for (const [platform, write] of [['darwin', plist], ['linux', systemdUnit]] as const) {
    const m = machine(platform, { loaded: true });
    const unit = write(m);
    assert.equal(retireAgentService(false, m.input), false, platform);
    assert.equal(existsSync(unit), true, platform);
    assert.equal(existsSync(join(m.state, 'agent')), true, platform);
  }
});

test('an unreadable unit is a warning, never a failure of the command', () => {
  const m = machine('darwin');
  mkdirSync(join(m.home, 'Library', 'LaunchAgents', 'com.nortuscc.agent.plist'), { recursive: true });
  assert.equal(retireAgentService(false, m.input), false);
  assert.deepEqual(m.ran, []);
});

test("a unit that does not run nortuscc.mjs is the desktop app's and stays", () => {
  const m = machine('darwin');
  const unit = plist(m, '<string>/Applications/Nortuscc.app/bun</string>');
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
        assert.match(e.stderr, new RegExp(`'${verb}' was removed; run 'nortuscc --help'`));
        return true;
      },
    );
  }
});
