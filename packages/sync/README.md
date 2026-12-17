# @nortuscc/sync

Machine sync (#43): keeps a machine on the shared setup item by item without losing its overrides.
Decision: [ADR 0017](../../docs/adr/0017-held-items-compose-over-the-checkout.md) (held items).

- **Items.** `itemValues(documents, profile?)` maps every setup item (`setting:`, `file:`, `skill:`, `integration:`)
  to a comparable resolved value before machine overrides, including enablement and referenced bytes.
  `resolvedItemValues(desired, documents)` accepts an already resolved profile; `diffItems` lists changes.
  `parseItemId` splits an item ID into its `ItemRef`.
- **Holds.** `<stateRoot>/sync.json` maps a skipped item to the commit whose value it keeps.
- **Composition.** `desiredFor` reads the documents at head (the working tree, or a commit's git objects
  for a sync snapshot), resolves every held item under the required `profile` at its held commit, and applies machine overrides.
  Holds from commits without the followed profile are ignored. `composeDocumentsWithStaleHolds` and
  `incoming` return their IDs as `staleHolds`, including when head equals the applied commit.
- **Incoming.** `incoming` lists what moved upstream since the applied commit, from this machine's held
  values, and the overrides those items conflict with.
- **Decisions.** `nortuscc sync` prepares and records accept or skip decisions against a `SetupSource`
  over the own checkout; `snapshotFor` materializes a commit under `<stateRoot>/snapshots/`.
