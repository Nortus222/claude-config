import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { stateRootFromEnvironment } from '@nortuscc/machine/paths';

// The local agent was removed. `nortuscc agent install` registered a login service that runs this
// checkout's `bin/nortuscc.mjs agent run`; it can no longer start, so nortuscc runs unregister it and
// delete the agent's state. The unit is kept until the service manager no longer knows the service,
// so a failed attempt is retried by the next run. A unit that does not run nortuscc.mjs belongs to
// the desktop app and is left alone.

const LAUNCH_AGENT_LABEL = 'com.nortuscc.agent';
const SYSTEMD_UNIT = 'nortuscc-agent.service';
const SCHEDULED_TASK = 'nortuscc-agent';

export type RetireEnvironment = {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly home: string;
  readonly platform: NodeJS.Platform;
  readonly uid: number;
  // Runs a service-manager command and returns its exit status (null when it could not start).
  readonly run: (argv: readonly string[]) => number | null;
};

const runQuietly = (argv: readonly string[]) => spawnSync(argv[0]!, argv.slice(1), { stdio: 'ignore' }).status;

const unitPath = ({ home, platform }: RetireEnvironment, stateRoot: string): string | undefined => {
  switch (platform) {
    case 'darwin': return join(home, 'Library', 'LaunchAgents', `${LAUNCH_AGENT_LABEL}.plist`);
    case 'linux': return join(home, '.config', 'systemd', 'user', SYSTEMD_UNIT);
    case 'win32': return join(stateRoot, 'agent', `${SCHEDULED_TASK}.xml`);
    default: return undefined;
  }
};

// Windows refuses to delete a file a process still holds open; what is left is inert.
const removeState = (stateRoot: string) => {
  try { rmSync(join(stateRoot, 'agent'), { recursive: true, force: true }); } catch {}
};

// `self` is true when the leftover service itself runs this process (`agent run`). The step that stops
// the running service then ends this process, so the unit and state go first and the stop comes last;
// on Windows, where ending the task would come before deleting it, the task is not ended.
const retire = (self: boolean, input: RetireEnvironment, stateRoot: string, unit: string): boolean => {
  const { run } = input;
  const gone = (check: readonly string[]) => run(check) !== 0;
  const forget = () => {
    removeState(stateRoot);
    rmSync(unit, { force: true });
  };
  switch (input.platform) {
    case 'darwin': {
      const service = `gui/${input.uid}/${LAUNCH_AGENT_LABEL}`;
      if (self) forget();
      run(['launchctl', 'bootout', service]);
      if (self) return true;
      if (!gone(['launchctl', 'print', service])) return false;
      forget();
      return true;
    }
    case 'linux': {
      const systemctl = (...args: string[]) => ['systemctl', '--user', ...args, SYSTEMD_UNIT];
      if (self) {
        run(systemctl('disable'));
        forget();
        run(['systemctl', '--user', 'daemon-reload']);
        run(systemctl('stop'));
        return true;
      }
      run(systemctl('disable', '--now'));
      if (!gone(systemctl('is-enabled')) || !gone(systemctl('is-active'))) return false;
      forget();
      run(['systemctl', '--user', 'daemon-reload']);
      return true;
    }
    case 'win32':
      if (!self) run(['schtasks', '/End', '/TN', SCHEDULED_TASK]);
      run(['schtasks', '/Delete', '/TN', SCHEDULED_TASK, '/F']);
      if (!gone(['schtasks', '/Query', '/TN', SCHEDULED_TASK])) return false;
      removeState(stateRoot);
      return true;
    default:
      return false;
  }
};

// Retires a leftover CLI-installed agent service. Never throws: a problem is a warning and the
// requested command runs.
export function retireAgentService(self: boolean, input: RetireEnvironment = {
  env: process.env, home: homedir(), platform: process.platform, uid: process.getuid?.() ?? 0, run: runQuietly,
}): boolean {
  let unit: string | undefined;
  try {
    const stateRoot = stateRootFromEnvironment(input.env, input.home, input.platform);
    unit = unitPath(input, stateRoot);
    if (unit === undefined || !existsSync(unit)) return false;
    const text = readFileSync(unit).toString(input.platform === 'win32' ? 'utf16le' : 'utf8');
    if (!text.includes('nortuscc.mjs')) return false;
    if (retire(self, input, stateRoot, unit)) {
      console.error('nortuscc: removed the retired nortuscc agent login service and its state');
      return true;
    }
    console.error(`nortuscc: could not unregister the retired nortuscc agent login service; nortuscc tries again next run (unit: ${unit})`);
  } catch (error) {
    console.error(`nortuscc: could not retire the nortuscc agent login service (${unit}): ${error instanceof Error ? error.message : String(error)}`);
  }
  return false;
}
