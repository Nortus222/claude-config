import { Data, type Effect } from 'effect';
import type { DesiredConfig, Input, MachineOverrides } from '@nortuscc/profile-engine';
import type { Decision } from '@nortuscc/machine';
import type { Holds } from './store.ts';

// Decisions about the user's own setup.
export const LOCAL_SETUP = 'local';

// A configuration and a directory holding its files. The config domain reads a copied file's
// content from MachinePaths.repo, so a caller points that at `repo` while it inspects and applies.
export type Snapshot = { readonly desired: DesiredConfig; readonly repo: string };

export type Effective = {
  // The applied commit.
  readonly applied: Snapshot & { readonly revision: string };
  // The applied commit plus the accepted items of newer commits.
  readonly effective: Snapshot;
};

export class RevisionUnavailable extends Data.TaggedError('RevisionUnavailable')<{ readonly revision: string; readonly reason: string }> {
  override get message() {
    return `revision ${this.revision} could not be fetched: ${this.reason}`;
  }
}

// The setup a sync decision is prepared against.
export type SetupSource = {
  // The latest offered commit. Never moves the checkout.
  readonly fetch: Effect.Effect<{ readonly head: string }, RevisionUnavailable>;
  readonly load: (revision: string) => Effect.Effect<Snapshot, RevisionUnavailable>;
  // This machine's desired configuration; skipped and undecided items stay at their applied value.
  // Optional choices resolve a tentative decision without persisting overrides or holds.
  readonly effective: (decisions: ReadonlyArray<Decision>, choices?: { readonly overrides: Input<MachineOverrides>; readonly holds: Holds }) => Effect.Effect<Effective, RevisionUnavailable>;
};
