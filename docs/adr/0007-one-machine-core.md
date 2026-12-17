# One `@nortuscc/machine` core inspects, plans and executes for the CLI

Every change to a machine goes through one package that the CLI uses in-process. `inspect` produces a report, a pure `plan` produces steps and skipped items with
reasons, and `execute` is the only executor. It holds `<stateRoot>/apply.lock`, backs up to
`<stateRoot>/backups/` before every destructive step, and persists each file step's baseline
before the next runs. All filesystem, process and path access goes through services built once by
`pathsFromEnvironment`, so nothing below it reads the environment or the home directory.

## Considered options

- Per-command logic in the CLI: planning and execution would be duplicated across commands and hard to test.

## Consequences

- The state root is `~/.config/nortuscc` (`%APPDATA%\nortuscc` on Windows).
- A lock left by a dead process is taken over.
- Every CLI command is TypeScript over this core; the `.mjs` commands it replaced are gone (#59).
