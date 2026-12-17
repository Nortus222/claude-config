# claude-config

Portable agent configuration for **Claude Code and Codex**, kept in agreement
across machines by `nortuscc` — one CLI that reports drift instead of letting it
go silent.

## New machine

PowerShell:

```powershell
npx.cmd --yes github:Nortus222/claude-config setup
```

macOS or Linux:

```bash
npx --yes github:Nortus222/claude-config setup
```

The command opens an interactive setup. No extra arguments are needed:

1. Choose skills alone, or skills with Claude configuration, Codex configuration,
   or both. Select neither row for skills alone. Claude includes `CLAUDE.md` and
   owned settings; Codex includes `AGENTS.md` and the OpenRouter provider files.
2. Review prerequisites. Missing Git, Node.js/npm/npx, GitHub CLI, Claude Code CLI,
   and Codex CLI each get a separate installation prompt. Installed tools are
   not reinstalled. GitHub CLI, Claude Code and Codex each get an optional
   account setup prompt. Authentication stays with the tool that owns it.
3. Review the integrations and skills, then confirm installation. The five
   Nortus skills, `deploy-mobile-apps`, `emws-api`, `explain`, `share-artifacts`,
   and `telemetry-review`, are
   unchecked by default. Select them explicitly to install them.

Setup saves the configuration choice before copying any agent files. Later
`apply`, `capture`, `pull`, and `status` respect it, including when only one
agent's configuration is selected. Skills alone also declines integrations for
that setup run. The integration and skill picker still lets you review individual
items when configuration is selected.

The command clones the repo to `~/claude-config`, installs `nortuscc` from that
checkout, and migrates any older machine state. Pass `--dir PATH` to choose a
different checkout location. Restart the affected agent afterwards to load the
rules. Cancelling the initial configuration picker writes no configuration.

Prerequisite installation uses Homebrew on macOS and WinGet on Windows. If the
package manager is missing, setup prints its installation link. Declining an
optional tool continues setup; a selected installation or account setup that
fails reports the failure and stops before copying configuration. Linux keeps
interactive selection and provides manual prerequisite installation links.

Use `npx.cmd` in PowerShell so Windows runs npm's command wrapper directly.
This works when PowerShell's execution policy blocks `npx.ps1`. The installed
command is `nortuscc` on macOS, Linux, and Command Prompt; in PowerShell use
`nortuscc.cmd`.

### Without Node.js or Git

Download the bootstrap script, then run it from a terminal. It asks before
installing Node.js with npm and npx, and before installing Git. Each has its
own prompt. The script then opens the same interactive setup.

macOS:

```bash
curl -fsSL https://raw.githubusercontent.com/Nortus222/claude-config/main/setup.sh -o /tmp/nortuscc-setup.sh
bash /tmp/nortuscc-setup.sh
```

Windows PowerShell:

```powershell
Invoke-WebRequest https://raw.githubusercontent.com/Nortus222/claude-config/main/setup.ps1 -OutFile "$env:TEMP\nortuscc-setup.ps1"
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:TEMP\nortuscc-setup.ps1"
```

The PowerShell execution-policy override applies only to this bootstrap process.
The Node-based setup uses command wrappers or application executables directly.
If Homebrew or WinGet is missing, the script prints official installation links.

### Scripted setup

Without a terminal, `setup` exits 2 before copying configuration. Pass `--yes`
to use the saved configuration choice, or both agents on a new machine. It
accepts default-selected integrations and skills but never installs prerequisites,
starts authentication, or selects optional Nortus skills.

Existing automation flags remain supported:

```bash
npx --yes github:Nortus222/claude-config setup --yes --skills-only --no-hooks --no-mcp --no-plugins
```

`--skills-only` records that configuration is unmanaged. `--with-config` syncs
all requested agent configuration for one run without changing the saved choice;
`--no-skills-only` restores configuration management for both agents.
`--no-hooks`, `--no-mcp`, `--no-plugins`, and `--no-skills` decline categories.

If `--dir` already exists, it must be a nortuscc git checkout. Setup refuses an
interrupted clone or unrelated checkout rather than saving an unusable path.

## Targets

Every command takes `--target claude|codex|all`. The default is `all`.

```bash
nortuscc status --target codex   # report only what Codex owns
nortuscc apply  --target claude  # write ~/.claude/CLAUDE.md and nothing else
```

An invalid or repeated `--target` exits 2 before anything is read or written.

`--target` picks *which* agent, never *whether*. To manage no agent configuration
at all — this repo's skills, your own rules — see
[Scripted setup](#scripted-setup):

```bash
nortuscc apply --skills-only     # record it; instruction and provider files are left alone
nortuscc apply --with-config     # sync them for this run only
nortuscc apply --no-skills-only  # record it off again
```

## Daily use

```bash
nortuscc status              # reports; only ever writes if you accept its update prompt
nortuscc pull                # git pull, then bring this machine up to date
nortuscc push -m "rules: ..." # share local edits
```

Use `nortuscc.cmd` instead of `nortuscc` for these commands in PowerShell.

`status` exits non-zero when something declared needs attention. Undeclared
items — things installed but never named in `integrations.json` — are
reported but do not affect the exit code unless `--strict` is passed, so it
can still gate a shell prompt or a scheduled check without failing the day
this ships.

## Commands

| Command | Effect |
| --- | --- |
| `setup [--repo URL] [--dir PATH]` | Choose configuration, review prerequisites, clone if absent, then install selected items |
| `status [--strict] [--versions]` | Report: cli, config, integrations, skills, undeclared. `--strict` exits non-zero on undeclared items; `--versions` shows each plugin's installed version. Offers to update nortuscc when behind |
| `apply [--install] [--take-repo] [--skills-only]` | Repo → machine. `--install` also offers missing integrations and skills |
| `update [--check] [--yes]` | Refresh installed skills, then reconcile agent exposure |
| `capture` | Machine → repo, including regenerating the skills manifest |
| `pull` | `git pull --ff-only`; reinstalls the runtime dependencies when `package-lock.json` changed, then applies. Reports new integrations; installs them only with `--install` |
| `push -m MSG` | Capture, then commit and push only what changed |
| `keep-local <file-id>...` | Keep this machine's own copy of a managed file; `--release` manages it from the repo again (see below) |
| `uninstall --yes [--force]` | Restore or remove managed configuration, then switch the machine to skills-only mode |

Conflict resolution: `apply --take-repo` discards the local version;
`capture --take-local` keeps it. Each command only understands the flag that
matches its own direction — `apply --take-local` and `capture --take-repo`
would silently do nothing useful, so both are refused outright with a message
pointing at the command that actually supports them.

### Keeping a machine's own copy of a file

A machine whose `CLAUDE.md` or `AGENTS.md` intentionally differs from the
shared one — extra machine-only rules, say — keeps its own copy instead of
resolving the conflict every time:

```bash
nortuscc keep-local claude:CLAUDE.md codex:AGENTS.md
```

From then on `apply`, `pull`, `sync` and `setup` never write those files and
never count them as conflicts, so `apply --install` goes on to install what is
missing; `capture` and `push` never copy them into the repo, even with
`--take-local`. `status` lists each as `kept-local` and stays in agreement.
When the repo's copy changes, `status` says so (and `sync` shows it as a
conflict with your `keepLocal` override): merge the shared changes into your
copy by hand, then run `nortuscc keep-local <file-id>` again to record the
repo's current copy as seen. `nortuscc keep-local --release <file-id>` manages
the file from the repo again; `status` then shows what it needs, usually a
conflict for `apply --take-repo` or `capture --take-local`. File ids are the
`id`s in `packages/profile-engine/src/files.json`.

`apply --skills` still works as a deprecated alias for installing missing
skills; it prints one warning and points at `--install`.

## Undoing configuration setup

```bash
nortuscc uninstall --yes
```

`uninstall` reverses the configuration part of setup. A file that existed
before nortuscc was first applied is restored from its original backup. A file
that nortuscc created is removed. The command restores only nortuscc-owned keys
in `~/.claude/settings.json`, and it preserves Codex project trust tables in
`~/.codex-openrouter/config.toml`.

Before changing a current file, uninstall backs it up under
`<state>/backups/nortuscc-<stamp>/<agent>/uninstall/`. If a managed value changed
after the last apply, the whole command refuses before changing anything. Pass
`--force` to preserve those current files in the uninstall backup and continue.

The machine is recorded as skills-only in `overrides.json` before anything is
restored, so a later
`apply` does not reinstall the configuration. Integrations and skills stay
installed because nortuscc does not record whether setup installed them or
they were already present. The repository checkout also stays in place; remove
it separately if it was created only for nortuscc. Configuration management is
machine-wide, so `uninstall` accepts only the default `--target all`.

## What is synced, and what is not

| Path | Target | Mode |
| --- | --- | --- |
| `claude/CLAUDE.md` | Claude | copy |
| `codex/AGENTS.md` | Codex | copy |
| `codex/openrouter-glm/config.toml` | Codex via OpenRouter | copy to `~/.codex-openrouter/config.toml` |
| `codex/openrouter-glm/models-static.json` | OpenRouter model allowlist | copy to `~/.codex-openrouter/models-static.json` |
| `skills-manifest.txt` | both | one shared skill set |
| `integrations.json` | both | declarations only, never machine state |

**Not synced, and never written by this tool:** credentials, Codex sessions,
history, caches, machine-local provider state, and any
machine-specific MCP argument. Those files are yours. Two exceptions are
narrow and explicit: a hook you select is registered by adding *only* that
entry to a backed-up `settings.json`, leaving every other key untouched; and
the keys named below are kept in sync the same way.

The committed OpenRouter config is the narrow exception for Codex configuration:
`nortuscc` copies it to a separate `~/.codex-openrouter` home when configuration
management is enabled. It contains the GLM model slug and the name of
`OPENROUTER_API_KEY`, never its value. On each machine, add that variable as a
sensitive value to a T3 Code Codex provider named `Codex · GLM Flash` whose
`CODEX_HOME path` is `~/.codex-openrouter`, then restart T3 Code.

The local `[projects]` tables, including `[projects."/path"]` trust entries, stay
machine-local. Status and the install picker ignore them when comparing the
OpenRouter config. Apply preserves them, including with `--take-repo`; changes to
the remaining settings still use the usual conflict checks. This exception applies
only to `~/.codex-openrouter/config.toml`.

The accompanying static catalog limits the picker to the configured OpenRouter models
used here and avoids Codex replacing a failed remote catalog refresh with its
built-in OpenAI model list. Update `codex/openrouter-glm/models-static.json` to
change that shared allowlist.

### Key-level settings sync

`claude/settings.keys.json` names the keys the repo owns, and their values;
every other key in `~/.claude/settings.json` is left exactly as found.
Today that is `effortLevel`, `tui`, `theme`, and `worktree`.

`permissions` and `enabledPlugins` stay user-owned — the latter because
`integrations.json` already covers plugins. `hooks` is deliberately not
owned either: `integrations.json` already registers hooks, a second writer
here would let `apply` undo what `apply --install` just registered, and
`status` already reports undeclared hooks on its own.

The repo file's key set *is* the allowlist — nothing anywhere enumerates a
machine's own keys — and, like `integrations.json`, it is refused outright
if a key name or value looks like a credential.

Drift is reported and resolved per key exactly as it is for a whole file:
`nortuscc apply --take-repo` discards the local value, `nortuscc capture
--take-local` keeps it. Removing a key from the repo file stops it being
managed — deletions are not synced, and each machine keeps the value it
last had.

A local `settings.json` that fails to parse is reported apart from a
conflict, since neither `--take-repo` nor `--take-local` can fix invalid
JSON: `apply` and `capture` both refuse and leave it for you to fix by
hand.

Earlier versions copied all of `settings.json` and symlinked `claude/bin` and
`claude/hooks`. Those are retired. Existing copies on a machine are left alone —
they simply stop being managed.

Copied files carry a content hash in the state file, recorded at the last sync.
Comparing it against both sides gives four states: `clean`, `repo-ahead`,
`local-ahead`, and `conflict`. A conflict is refused and backed up, never
guessed.

Everything destructive backs up first, under
`<state>/backups/nortuscc-<stamp>/<agent>/`.

## Machine state

State lives outside every agent directory, because nortuscc configures more
than one agent:

- `~/.config/nortuscc/state.json` on Unix-like systems
- `%APPDATA%\nortuscc\state.json` on Windows

It is written atomically (temp file plus rename), so an interrupted write can
never leave a half-parsed file that makes every managed file look unsynced.

`state.json` holds bookkeeping only: where the repo lives and a baseline hash per
synced file or settings key.

This machine's choices live beside it in `overrides.json`: whether configuration
is managed (`manageConfig`), for which agents (`configTargets`), and which files
it keeps as its own (`keepLocal`, written by `nortuscc keep-local`). Setup's picker,
`--skills-only`, `--no-skills-only` and `uninstall` write it; `--with-config` never
does. A `state.json` from an older release that still carries `skillsOnly` or
`configTargets` is honoured, and the first state write moves those choices into
`overrides.json` unless that file already exists. `skillsOnly` is read strictly:
anything but a literal `true` means configuration is managed.

On first use, the older `~/.claude/.nortuscc-lock.json` is imported once: the
recorded repo and the `CLAUDE.md` baseline come across as `claude:CLAUDE.md`,
and the retired `settings.json` / `bin` / `hooks` entries are dropped. **The old
lock is never modified or deleted.**

`NORTUSCC_STATE_DIR` overrides the whole state root; `NORTUSCC_CLAUDE_DIR` and
`NORTUSCC_CODEX_DIR` override the agent directories.

## Integrations

`integrations.json` declares the plugins, marketplaces, hooks and MCP servers a
machine should have. It is validated before anything runs, and a manifest with
any error installs nothing at all — unknown types, duplicate ids, unsupported
targets, missing referenced files, and fields that look like secret values are
all refused.

**This file is public.** It may name an environment variable; it may never
carry the value. MCP servers are Codex's, so each must target `codex`. One whose
`requiresEnv` is unset is reported as blocked, with the variable named, and its
installer never runs. A server Codex already lists in `codex mcp list` is
reported as installed; only its name is read, never its environment values.

Installation order is hooks, marketplaces, plugins, then MCP servers, so
prerequisites land first. Each item's failure is its own — the rest of the run
continues, and any failed or blocked selected item makes the run exit non-zero.

Native installers own their own layouts and updates: nortuscc runs
`claude plugin install`, `codex mcp add` and friends as argument arrays, and
never edits `config.toml` or a plugin cache itself.

`capture` never reads local integrations back into the repo. Adding one is an
edit to `integrations.json`, deliberately.

`integrations.json` may also carry a top-level `allow` object, keyed by the
same categories `status`'s undeclared section reports (`agents`, `plugins`,
`marketplaces`, `hooks`, `skills`). Each value is a list of ids to accept as
known extras rather than flag as undeclared — ids only, never a value, the
same convention the rest of this file keeps (for `hooks`, that id is the full
registered command, e.g. `node /Users/you/.claude/hooks/thing.mjs`, not a
short name — it's the same string `status` prints in an undeclared hook row's
note column, so it's copyable from there). An unrecognised category key is
refused like any other manifest error. **Because this file is committed, an
`allow` entry accepts that extra on every machine that checks out the repo,
not just this one.**

## Skills

Skill content is never vendored here. `skills-manifest.txt` records which skills
belong on every machine and which repo each installs from; `nortuscc` drives
`npx skills` to fetch them into the shared store at `~/.agents/skills`, which is
where Codex looks natively and where Claude's installation points.

### Optional skills

The `optional` source marker keeps the Nortus group unchecked in setup and
`apply --install`. `--yes` skips it. Missing optional skills appear as
informational rows in `status` and do not make the command fail. Once installed,
these skills still participate in updates and exposure checks. Capture retains
optional declarations even when the skills are absent locally.

```text
[Nortus222/agent-skills] optional
deploy-mobile-apps
emws-api
explain
share-artifacts
telemetry-review
```

A source may combine `exact optional` to limit discovery and require opt-in.

### Exact sources

By default `update` lists a source repo and offers everything in it that is not
installed yet, which is how a new skill upstream gets noticed. That is the wrong
default for a monorepo: `cursor/plugins` holds 82 skills and this machine wants
one of them. Marking the source **exact** limits it to the skills named under it:

```
[cursor/plugins] exact
unslop
```

An exact source is still checked for updates — the tree SHA of each named skill
is still compared — but the repo is never listed, so the other 81 are neither
offered nor paid for. A source without `exact` keeps being scanned. The
`optional` marker independently controls default selection; unknown markers
are ignored. `capture` carries the marker across when it rewrites the file.

There is **one** shared store, and installs name their agents explicitly:

```bash
npx -y skills add owner/repo --skill one two --agent claude-code codex --global --yes
```

So "installed" and "usable by this agent" are separate questions — but not
equally so for both agents, and the difference decides where `status` looks:

| agent | loads from | so a store skill is |
| --- | --- | --- |
| Codex | `~/.agents/skills` — the store itself | already loadable |
| Claude | `~/.claude/skills`, and nowhere else | loadable only once linked there |

The installer says as much per skill, reporting `universal: Codex` alongside
`symlink → Claude Code`. Claude is therefore the only agent a skill can be
installed for and still be unloadable by, and `~/.codex/skills` holds just
Codex's built-in `.system` set. Checking that directory for shared skills
reports every one of them as missing from Codex forever — a `status` that can
never come back clean and an `update` that reinstalls on every run, since
installing again cannot change which directory Codex reads.

`status` reports a skill that exists in the store but is invisible to a selected
agent as **partial**, and names the agent that cannot see it; one no selected
agent can load is **unlinked**. A directory that cannot be read is reported as
unknown rather than as an empty one — treating a failed read as "no skills"
would drive a reinstall of everything.

Skills present on a machine but absent from the manifest are reported and never
removed — that is how a machine carries the shared set plus its own extras. Run
`nortuscc capture` to fold a locally installed skill into the shared set. Skills
with no recorded source are hand-authored and are never written to the manifest,
since nothing could install them.

### `NORTUSCC_AGENTS_DIR` does not sandbox the installer

`NORTUSCC_AGENTS_DIR` redirects only what **nortuscc reads**: the installed
skill list and the sibling `.skill-lock.json`. It does not reach the installer.
`npx skills add ... --global` writes into the real `~/.agents` regardless of
what that variable is set to.

The test suite never spawns a real installer: the acceptance tests put fake
`claude`, `codex` and `npx` executables on `PATH` inside an empty temporary
home, and every other test injects its own runner. Keep it that way.

### Staying current

`update` and `pull` update different things, and neither implies the other:

| | updates | leaves alone |
| --- | --- | --- |
| `nortuscc update` | the installed **skills**, from their own source repos | this repo, and so the CLI |
| `nortuscc pull` | this **repo** (`git pull --ff-only`), then applies it | installed skills |

`update` clones each *skill* source into a temp directory to compare tree SHAs;
it never touches the claude-config checkout. So a machine running the CLI from a
checkout — `--dir`, or an `npm link` — is still on the code it had before, and
`nortuscc pull` is what moves it forward, reinstalling the runtime dependencies
when `package-lock.json` changed. Running the CLI through
`npx github:Nortus222/claude-config` runs the same checkout: `setup` clones one,
and every other command hands off to the checkout setup recorded.

Order matters when a release changes both: `pull` first, then `update`, so the
skill pass runs on the newer code and against the newer `skills-manifest.txt`.

You do not have to remember to check. `status` compares this checkout against
the remote on every run and offers the update:

```
cli
  nortuscc         behind       origin/main is at 7f098e9

Update nortuscc now? [y/N]
```

Accepting runs `pull` and then stops, telling you to re-run — every later line
of a report would come from the modules the process already loaded, and a report
you cannot trust is worse than one you have to run twice. Declining exits
non-zero and names `nortuscc pull`, because the prompt is gone by then.

The check asks `git ls-remote`, never `fetch`: a fetch writes refs into `.git`,
and `status` must not change the repo it reports on. It asks "do we already have
the remote's tip?" rather than counting commits — a checkout that is *ahead* by
unpushed commits has the tip and is correctly left alone.

Nothing is asked where nothing can answer: with no terminal, `status` reports
and exits non-zero rather than blocking a scheduled run on a prompt. An
unreachable remote is reported as `unknown` and does **not** fail the run —
being offline is ordinary and offers nothing to act on, unlike an exposure read
that failed against local files. Running via `npx github:…` hands `status` to
the checkout setup recorded, so the section compares that checkout.

`nortuscc update` refreshes the skills a machine already has, then re-checks
agent exposure and asks the installer to re-expose anything a selected agent
cannot see. It never creates symlinks by hand.

```bash
nortuscc update --check   # report only; exits non-zero if a skill is gone, unreachable or off-pin
nortuscc update           # report, confirm, back up, then update
```

Every skill lands in one of seven states: `current`, `outdated`, `off-pin` (not
at its pinned commit, or still at a ref after its pin was removed), `gone` (the
folder no longer exists upstream), `unreachable` (the source repo could not be
cloned), `local` (hand-authored, with no source anything could update from), and
`available` (offered upstream by a source you already use, but not installed).

Outdated skills, and off-pin skills that have a pin, are copied into the backup
directory before the updater runs, and the closing report is built by re-reading
the lock afterwards, so it describes what happened rather than what was
intended. A pinned off-pin skill is reinstalled at its pin and verified against
it; if verification fails the skill is removed (its backup is kept), its row
reads `failed`, and the run exits 1. An off-pin skill whose pin was removed is
reinstalled at upstream latest, which drops the recorded ref.

Without a TTY and without `--yes`, `update` refuses and exits 2 rather than
blocking a scheduled run on a prompt nothing will answer.

Run without `--check` and it becomes one interactive pass over every pending
decision:

```
  update (8)
  ❯ ◉ ask-matt                  c7d5778 -> c9c83b1   mattpocock/skills

  remove (3)
    ◯ to-issues                 gone upstream        mattpocock/skills

  add (14)
    ◯ wizard                    available            mattpocock/skills

  ↑↓ move · space toggle · a all in group · A all · n none in group · N none
  enter confirm · esc cancel
```

Outdated and off-pin skills start ticked; removing and adopting are opt-in. `--add
wizard,wait-what` pre-ticks those rows; with `--yes` it acts on them without
asking. There is deliberately no flag that adopts a whole repo. `--prune`
pre-ticks every skill deleted upstream.

Adopting or pruning rewrites `skills-manifest.txt` from what is installed
afterwards. A shrink larger than the number pruned is refused — that means this
machine is missing skills the shared manifest lists, and writing it would drop
them for every other machine.

## Adding a synced path

Add one entry to `packages/profile-engine/src/files.json`, tagged with the agent
it belongs to. Every command reads that table; nothing else needs to change.

## Development

```bash
npm ci              # once per checkout; installs every workspace
npm test            # the CLI suite (node --test)
npm run test:packages
npm run typecheck
```

Windows support was verified on 2026-08-12 with a full `setup` run. State
resolved through `%APPDATA%`, and backup filenames worked without colons.

## Experimental desktop fixture app

[`apps/desktop`](apps/desktop/README.md) contains an isolated Tauri 2 feasibility app with a React dashboard, an Effect backend, and a bundled Bun runtime. It inspects sample settings and runs cancellable operations in temporary directories. It does not manage real agent configuration. It is an npm workspace: install with `npm ci` at the repository root.

## Skills Manager library and presets

This repository declares desired skills in `skills-manifest.txt`. The private
[Nortus222/skills-manager-backup](https://github.com/Nortus222/skills-manager-backup)
repository holds Skills Manager's managed copies, source metadata, and presets.
Do not use `claude-config` as the Skills Manager Git Backup remote.

Presets are additive: Core, Development, Design and planning, Knowledge and
communication, and Work apps. Membership organizes skills; deploying a preset
exposes it to the explicitly selected agent. Keep machine deployment state and
credentials out of both repositories.

Use the `manage-skills` skill and the app-published `skills-manager-cli` for
library changes. Run `skills check --all` before updates and preview deployments
with `--dry-run`. The manifest remains the portable desired list for nortuscc.

Share the general-purpose [Nortus development preset](presets/README.md) with others.
It recreates the group from public upstream sources without access to the private backup.
