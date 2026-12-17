import { join } from 'node:path';
import { Effect } from 'effect';
import type { ResolvedFile } from '@nortuscc/profile-engine';
import { contentHash, Fs } from '@nortuscc/machine';
import type { Opened } from './machine.ts';

export const KEPT_LOCAL = 'kept-local';

// The hash of the repo's copy of `file` as apply would write it, or undefined when the repo lacks it.
export const repoHash = (opened: Opened, file: ResolvedFile) =>
  Effect.map(Fs.use((fs) => fs.readText(join(opened.paths.repo, file.src))), (text) => contentHash(file, text));

// A kept-local file's row: quiet while the repo's copy is the one keep-local recorded, and a
// prompt to merge by hand once it has moved on. Undefined for a file this machine does not keep.
export const keptLocalRow = (opened: Opened, file: ResolvedFile) =>
  Effect.gen(function* () {
    const kept = opened.overrides.value.keepLocal ?? {};
    if (!Object.hasOwn(kept, file.id)) return undefined;
    const note = (yield* repoHash(opened, file)) === kept[file.id]
      ? 'this machine keeps its own copy'
      : `the repo's copy changed since you kept yours; merge by hand, then nortuscc keep-local ${file.id}`;
    return { dest: file.dest, state: KEPT_LOCAL, note };
  });
