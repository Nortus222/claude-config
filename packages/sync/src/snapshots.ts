import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { Effect } from 'effect';
import { loadProfile, nodeFiles, type Input, type MachineOverrides } from '@nortuscc/profile-engine';
import { canonical, Fs } from '@nortuscc/machine';
import { composeDocuments } from './compose.ts';
import { writeDocuments } from './documents.ts';
import type { Snapshot } from './source.ts';
import type { Holds } from './store.ts';

const MARKER = '.snapshot.json';

// Bumped whenever composition changes what a snapshot folder holds, so a new format never reuses
// folders an older one wrote.
export const SNAPSHOT_FORMAT = 2;

// The folder name of a commit with holds: the first 32 hex digits of a sha256 over the format,
// repository/profile identity, the commit and the holds.
export const snapshotKey = (input: { readonly commit: string; readonly held: Holds; readonly repoUrl: string; readonly profile: string }, format: number = SNAPSHOT_FORMAT): string =>
  createHash('sha256').update(canonical({ format, repoUrl: input.repoUrl, profile: input.profile, commit: input.commit, held: input.held })).digest('hex').slice(0, 32);

// A commit with holds, composed from git objects only into <stateRoot>/snapshots/<key>/
// and resolved with `overrides`. Keyed by (format, repo, commit, holds); a fresh one is staged in
// a folder named for its key, `now` and a uuid, and moved into place whole, so a reader never sees half
// a snapshot.
export const snapshotFor = (input: {
  readonly repo: string;
  readonly stateRoot: string;
  readonly commit: string;
  readonly held: Holds;
  readonly overrides: Input<MachineOverrides>;
  readonly now: Date;
}) => Effect.gen(function* () {
  const fs = yield* Fs;
  const root = join(input.stateRoot, 'snapshots');
  const key = snapshotKey({ ...input, repoUrl: input.repo, profile: 'default' });
  const dir = join(root, key);
  const marker = JSON.stringify({ commit: input.commit, held: input.held, repoUrl: input.repo, profile: 'default', usedAt: input.now.toISOString() }, null, 2) + '\n';
  if ((yield* fs.readText(join(dir, MARKER))) === undefined) {
    const staging = join(root, `.staging-${key}-${input.now.getTime()}-${randomUUID()}`);
    yield* writeDocuments(staging, yield* composeDocuments({ repo: input.repo, head: { kind: 'commit', commit: input.commit }, held: input.held }));
    yield* fs.writeTextAtomic(join(staging, MARKER), marker);
    yield* fs.remove(dir);
    yield* fs.move(staging, dir);
  } else {
    yield* fs.writeTextAtomic(join(dir, MARKER), marker);
  }
  const desired = yield* loadProfile(dir, { overrides: input.overrides }).pipe(Effect.provide(nodeFiles));
  const snapshot: Snapshot = { desired, repo: dir };
  return snapshot;
});
