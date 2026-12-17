---
status: accepted
---

# A machine keeps its own copy of a file through an override, not a hold

A machine may intentionally keep machine-only rules in `CLAUDE.md` or `AGENTS.md`. Holds
(`sync.json`) cannot express that: a hold keeps the repo's value at an older commit, so a local edit
still conflicts with it, a hold can only be taken when an incoming change is waiting, and a
non-interactive `sync` accepts and releases it. Overrides already mean "this machine's own value",
show incoming changes they shadow as conflicts in `sync`, and drop with *take theirs*. So
`overrides.json` gains `keepLocal: { <file-id>: <repo content hash> }`, written by
`nortuscc keep-local`: the profile engine resolves a kept file as unmanaged (decided by the machine),
which every apply, setup, sync and capture path already skips, and the recorded hash is the repo copy
the machine last reconciled with, so `status` can say when the shared copy moved on until the person
merges by hand and keeps the file again. A version-1 `overrides.json` stays strict, so an older reader
refuses the file instead of managing a kept file again.
