# Workspace extensions · preview

TITER-753 and TITER-754 · candidate for batch integration · [Verification record](../qa/workspace-extensions.md)

An enabled panel can appear beside the project. Use the extension button next to **Linked Sheets**, or right-click the relevant table or sample and choose **Open** followed by the extension name. If multiple panels are available the button becomes an Extensions menu. The sheet stays editable. Changing project tabs closes the dock. Closing it destroys the frame and any unsaved state it owned. The original marketplace dialog remains available.

## Build one panel

Start with [Flow QC](../src/plugins/examples/flow-qc). Its only input is the selected sample's recorded event count and channel names. It flags empty or repeated labels locally. The example cannot inspect individual events, read source paths, submit data, change gates or make a scientific acceptance decision.

1. In a copy of the example, choose a unique non-reserved ID. Supply a single bundled JavaScript entry and a plugin API 3.0 manifest. Request only the permissions in use.
2. Set `workspacePanel` to `project`, `table` or `flow` to control when the entry appears. Omit it or use `off` for the marketplace dialog alone. A context declaration grants no access. Publisher signatures cover the declaration when present. Legacy signatures keep their previous payload.
3. Build from the repository root. Use a new output path for each build.

```sh
npm run extension:pack -- src/plugins/examples/flow-qc /tmp/flow-qc-1.0.0.zip
```

The packer includes the manifest, the named root JS file and an optional README. It loads the archive through Titer's installer checks and prints its SHA-256. It never signs a package or publishes it. Reserved IDs require a publisher signature even during offline installation.

Use the [type definitions](../src/plugins/workspace-api.ts) for the new methods. Feature-detect each bridge method and handle denials. The iframe runs with a capability boundary. Only enable code from a trusted publisher. An entry that needs the active selection can listen for `message` from `window.parent` with `event.data?.type === "titer-selection-changed"`. This invalidation event contains no table data. Re-read through a granted method. The host can coalesce changes.

| Method | Required grant | Behavior |
| --- | --- | --- |
| `titer.captureTable({action: "capture"})` | `read-table` | Confirms one active table and returns columns, rows, exclusion marks, digest, revision and an opaque snapshot ID. The confirmation shows the table name, size and a short fingerprint, and states that the extension may use or send the copy onwards. Rejects a change during confirmation or hashing, and a table name carrying bidirectional or control characters. |
| `titer.captureTable({action: "check", snapshotId})` | `read-table` | Checks the latest capture in this frame against the same open project and table state. A false answer requires recapture before a new submission. |
| `titer.flowSummary({})` | `read-flow-summary` | Returns the selected flow sample's event count and channel names only. |
| `titer.readColumns({tableId?})` | `read-table` | Returns the table id, a `stateId` snapshot token (below), name and columns. For the importing plugin, a linked table also carries its release reference and local modified flag. |
| `titer.importCsv({action: "target" \| "confirm" \| "commit" \| "status", ...})` | `import-data` | Two-phase verified CSV import. `target` mints the operation id; `confirm` shows the project, table name, server origin, package, version and short CSV fingerprint and needs a valid release reference on a declared origin; `commit` checks the CSV digest and creates at most one table per operation. Starting or resuming a write expires after two minutes, but `done` and `stopped` status receipts never expire — poll `status`, never re-commit blindly, after a lost reply. |
| `titer.importData({path, name?, releaseSource?, operationId?})` | `import-data` | Legacy file-path import. With a `releaseSource`, an optional caller-minted `operationId` (UUID, reused on retry) makes a lost-reply retry return the one table that operation created instead of a second copy; `operationId` without a `releaseSource` is refused. |
| `titer.openLink({url})` | `open-link` | For the signed LabForge companion, a confirmed HTTPS review deep link may open on one of its two declared sites. The native command reconstructs the URL from the approved origin and ID. The browser session supplies its own authorization. |

### Identities are not interchangeable

| Token | Held by | Stable across | Meaning |
| --- | --- | --- | --- |
| `tableId` | extensions | edits and renames of that table | The node's id in the open project. Duplicates get fresh ids. |
| `stateId` (from `readColumns`) | extensions | nothing — any project edit replaces the state and mints a new token | Names the exact project-state snapshot the read came from. Do not cache it as a project identity; re-read instead. (This field was formerly named `projectId`; it never identified a project.) |
| `snapshotId` (from `captureTable`) | the capturing frame | until the next capture or any state change | Lets `check` verify the capture still matches the live table exactly. |
| `operationId` (from `importCsv` `target`, or caller-minted for `importData`) | the importing extension | the life of one import operation | Names one delivery attempt. Receipts reconcile by matching this id plus the exact release reference to exactly one table; duplicates never carry it. |
| `project_id` (job results) | extensions | the life of a saved project file | An echo of the project file path, or `untitled`. It is not a security identity and two unsaved projects share it; the host binds work to the live tab separately. |
| tab binding | the host only, never exposed | — | Which tab a panel session serves. Switching tabs ends the panel's authority; tokens above never cross tabs. |

The table fingerprint (`tableSha256`) is a versioned digest (v2) over the table's semantic fields — values, formulas, variable types, level order, error and summary formats, exclusions — serialized canonically regardless of key order. Presentation-only changes (column widths, decimals, cell colours, renaming the table) do not change it. Digests stored by earlier imports still compare as unmodified. Verify current server approval separately; the local badge only compares local content with the imported digest.

An extension holding `read-table` also has the existing table readers. Capture confirmation applies to the new operation. It does not revoke other granted methods. Tab selection, consent and project state are checked on the host. Consent dialogs (capture, CSV import, review link) share one in-flight gate per panel: duplicate requests for the same intent — same table fingerprint, same CSV digest, same review — coalesce onto one dialog, at most four distinct intents may be pending at once (a fifth is declined without a dialog; ask again after the user answers), and validity is rechecked when the dialog presents, so a request queued behind another never presents after a tab switch or permission revoke. The release badge compares local table content with its imported digest. Verify current approval with the server.

## Deploy a managed workstation

The desktop app accepts one offline extension ZIP per managed launch. Provision these settings together through a trusted launcher on a managed OS account. Protect the launcher, environment, Titer binary and ZIP against unauthorized changes. An unmanaged launch remains possible unless IT controls how the program starts.

| Process environment | Value |
| --- | --- |
| `TITER_MANAGED_ZIP` | Absolute path to the approved archive, at most 8 MiB |
| `TITER_MANAGED_SHA256` | Full lowercase SHA-256 from a trusted release record |
| `TITER_MANAGED_VERSION` | Exact Titer application version, without a leading v |
| `TITER_MANAGED_GRANTS` | Comma-separated permission ceiling. Flow QC needs only `read-flow-summary`. |

On launch, the desktop verifies the archive and host version, parses the package and checks any required publisher signature. Partial configuration or a verification failure prevents marketplace startup. An unknown permission name in `TITER_MANAGED_GRANTS` fails the managed channel loudly instead of being silently dropped, and the failure is shown wherever extensions would appear — not only inside the marketplace dialog. The managed channel reconstructs the record from the approved ZIP (a panel entry larger than the browser install list's 512 KiB persistence cap still launches, up to the 8 MiB ZIP limit) and isolates stored consent by host version, digest and permission ceiling. Changing any of those — an upgrade or a rollback — discards the previous consent, so restoring an earlier bundle always asks the user to confirm again. The normal marketplace installation list stays separate. Enable the approved package after reviewing its permissions. Users can decline or disable access. They cannot refresh the index, unpin, replace or remove this package through the managed marketplace. Offline installation does not make an extension's network actions available offline.

For rollback, stop new assignments, reconcile unfinished runs and deliveries, close Titer, then restore the previous exact application and approved ZIP settings together. Reopen and verify the version, permissions, server origin and package hash. Reconfirm access as needed. Never auto-replay a pending submission or import during rollback. The version check blocks a mismatched host at startup. OS update controls and a qualified server, worker, workflow, R and package profile remain separate operator responsibilities.

## Engineering verification

- Run `npm run gate:scope -- plane17 equiv workflows mcp-coverage checks`. The shared service layer centralizes table creation, parameter resolution and freshness checks. The UI ignores obsolete completions, MCP can retry, and workflows fail stale steps. The existing store owns writes, undo and invalidation.
- Run `npx playwright test tests/ui/plugin-import.spec.ts tests/ui/extension-workspace.spec.ts tests/ui/headless-app.spec.ts`. These tests use a mocked desktop bridge. Run `cargo test --locked` in `src-tauri` for native command and MCP checks.
- In LabForge run the companion smoke check described in the plugin guide. Before release, exercise a genuinely signed ZIP in the installed desktop on a disposable profile. Verify deny, revoke, retry, offline pin mismatch, review links and restore. Record the actual operating system and build hashes. The batch gate and native release proofs remain required.
