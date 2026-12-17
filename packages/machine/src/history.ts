import { join } from 'node:path';
import { Context, Effect, Layer } from 'effect';
import type { FsFailed } from './errors.ts';
import { Fs } from './fs.ts';
import { MachinePaths } from './paths.ts';

// Owners call pending before a possible effect and committed after observing completion.
export type MutationObserver = {
  readonly pending: (key: string) => Effect.Effect<void, unknown>;
  readonly committed: (key: string) => Effect.Effect<void, unknown>;
};

// What a writer supplies; the store stamps `v` and `at`. Only `nortuscc sync` writes History.
export type HistoryInput = {
  readonly kind: 'decided'; readonly actor: 'cli'; readonly setupId: string; readonly itemId: string;
  readonly revision: number | null; readonly commit: string | null; readonly decision: 'accept' | 'skip';
};

// Append-only History.
export class HistoryStore extends Context.Service<
  HistoryStore,
  {
    readonly append: (event: HistoryInput) => Effect.Effect<void, FsFailed>;
  }
>()('machine/HistoryStore') {}

// <stateRoot>/history/<YYYY-MM>.jsonl, one line per event. `now` stamps events and picks the month.
export const historyStore = (now: () => Date = () => new Date()) =>
  Layer.effect(
    HistoryStore,
    Effect.gen(function* () {
      const paths = yield* MachinePaths;
      const fs = yield* Fs;
      const dir = join(paths.stateRoot, 'history');
      return {
        append: (input: HistoryInput) =>
          Effect.gen(function* () {
            const at = now().toISOString();
            const path = join(dir, `${at.slice(0, 7)}.jsonl`);
            const before = yield* fs.readText(path);
            // A torn last line is ended first, so this event never lands glued onto it.
            const lead = before !== undefined && before !== '' && !before.endsWith('\n') ? '\n' : '';
            yield* fs.appendText(path, `${lead}${JSON.stringify({ v: 1, at, ...input })}\n`);
          }),
      };
    }),
  );
