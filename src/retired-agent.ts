import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { stateRootFromEnvironment } from '@nortuscc/machine/paths';

// The local agent was removed. `nortuscc agent install` registered a login service that runs this
// checkout's `bin/nortuscc.mjs agent run`; it can no longer start, so the first nortuscc run after
// the removal unregisters it and deletes the agent's state. A unit that does not run nortuscc.mjs
// belongs to the desktop app and is left alone.

const LAUNCH_AGENT_LABEL = 'com.nortuscc.agent';
const SYSTEMD_UNIT = 'nortuscc-agent.service';
const SCHEDULED_TASK = 'nortuscc-agent';

export type RetireEnvironment = {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly home: string;
  readonly platform: NodeJS.Platform;
  readonly uid: number;
  readonly run: (argv: readonly string[]) => void;
};

const ignoringFailure = (argv: readonly string[]) => {
  spawnSync(argv[0]!, argv.slice(1), { stdio: 'ignore' });
};

// Windows refuses to delete a file a process still holds open; what is left is inert.
const removeState = (stateRoot: string) => {
  try { rmSync(join(stateRoot, 'agent'), { recursive: true, force: true }); } catch {}
};

const unitPath = ({ home, platform }: RetireEnvironment, stateRoot: string): string | undefined => {
  switch (platform) {
    case 'darwin': return join(home, 'Library', 'LaunchAgents', `${LAUNCH_AGENT_LABEL}.plist`);
    case 'linux': return join(home, '.config', 'systemd', 'user', SYSTEMD_UNIT);
    case 'win32': return join(stateRoot, 'agent', `${SCHEDULED_TASK}.xml`);
    default: return undefined;
  }
};

// `self` is true when the leftover service itself is running this process: the step that stops the
// running service then ends this process, so it comes last, and on Windows, where it would come
// before the task is deleted, it is skipped.
export function retireAgentService(self: boolean, input: RetireEnvironment = {
  env: process.env, home: homedir(), platform: process.platform, uid: process.getuid?.() ?? 0, run: ignoringFailure,
}): boolean {
  const stateRoot = stateRootFromEnvironment(input.env, input.home, input.platform);
  const unit = unitPath(input, stateRoot);
  if (unit === undefined || !existsSync(unit)) return false;
  const text = readFileSync(unit).toString(input.platform === 'win32' ? 'utf16le' : 'utf8');
  if (!text.includes('nortuscc.mjs')) return false;
  const { run } = input;
  switch (input.platform) {
    case 'darwin':
      removeState(stateRoot);
      rmSync(unit, { force: true });
      run(['launchctl', 'bootout', `gui/${input.uid}/${LAUNCH_AGENT_LABEL}`]);
      break;
    case 'linux':
      run(['systemctl', '--user', 'disable', SYSTEMD_UNIT]);
      removeState(stateRoot);
      rmSync(unit, { force: true });
      run(['systemctl', '--user', 'daemon-reload']);
      run(['systemctl', '--user', 'stop', SYSTEMD_UNIT]);
      break;
    case 'win32':
      if (!self) run(['schtasks', '/End', '/TN', SCHEDULED_TASK]);
      run(['schtasks', '/Delete', '/TN', SCHEDULED_TASK, '/F']);
      removeState(stateRoot);
      break;
  }
  console.error('nortuscc: removed the retired nortuscc agent login service and its state');
  return true;
}
