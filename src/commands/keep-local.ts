import { Effect } from 'effect';
import { acquireApplyLock, OverridesStore } from '@nortuscc/machine';
import { KEPT_LOCAL, repoHash } from '../keep-local.ts';
import { openDesired, refuseInvalidOverrides, runCommand } from '../machine.ts';
import { formatRow, section } from '../report.ts';

const USAGE = 'Usage: nortuscc keep-local <file-id>...\n       nortuscc keep-local --release <file-id>...';

// `nortuscc keep-local`: this machine keeps its own copy of the named managed files. apply, sync
// and setup never write them and capture never reads them; status reports them and says when the
// repo's copy moves on. Keeping a file again records the repo's current copy as seen; --release
// manages it from the repo again. Recorded as keepLocal in overrides.json.
export async function run(args: string[] = []): Promise<number> {
  const release = args[0] === '--release';
  const ids = release ? args.slice(1) : args;
  if (ids.length === 0 || ids.some((id) => id.startsWith('-'))) {
    console.error(USAGE);
    return 2;
  }
  return runCommand(() => Effect.scoped(Effect.gen(function* () {
    const opened = yield* openDesired({ readOnly: true });
    if (refuseInvalidOverrides(opened.overrides)) return 1;
    const unknown = ids.filter((id) => !opened.desired.files.some((f) => f.id === id));
    if (unknown.length > 0) {
      console.error(`nortuscc: ${unknown.join(', ')} ${unknown.length === 1 ? 'is not a managed file' : 'are not managed files'}; `
        + `choose from ${opened.desired.files.map((f) => f.id).join(', ')}`);
      return 2;
    }
    const files = ids.map((id) => opened.desired.files.find((f) => f.id === id)!);
    const kept: Record<string, string> = { ...opened.overrides.value.keepLocal };
    const lines: string[] = [];
    if (release) {
      const notKept = ids.filter((id) => !Object.hasOwn(kept, id));
      if (notKept.length > 0) {
        console.error(`nortuscc: ${notKept.join(', ')} not kept local (kept: ${Object.keys(kept).sort().join(', ') || 'nothing'})`);
        return 2;
      }
      for (const file of files) {
        delete kept[file.id];
        lines.push(formatRow(file.dest, 'released', 'managed from the repo again; nortuscc status shows what it needs'));
      }
    } else {
      for (const file of files) {
        const seen = yield* repoHash(opened, file).pipe(Effect.provide(opened.layer));
        if (seen === undefined) {
          console.error(`nortuscc: ${file.id} is absent from the repo; there is nothing to keep it apart from`);
          return 2;
        }
        kept[file.id] = seen;
        lines.push(formatRow(file.dest, KEPT_LOCAL, 'apply, sync and capture leave it alone'));
      }
    }
    const { keepLocal: _previous, ...rest } = opened.overrides.value;
    const next = Object.keys(kept).length > 0 ? { ...rest, keepLocal: kept } : rest;
    const write = Effect.gen(function* () {
      yield* (yield* OverridesStore).write(next, opened.overrides.value);
    });
    yield* Effect.scoped(Effect.andThen(acquireApplyLock, write)).pipe(Effect.provide(opened.layer));
    process.stdout.write('\n' + section('keep-local', lines));
    return 0;
  })));
}
