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
| `titer.captureTable({action: "capture"})` | `read-table` | Confirms one active table and returns columns, rows, exclusion marks, digest, revision and an opaque snapshot ID. Rejects a change during confirmation or hashing. |
| `titer.captureTable({action: "check", snapshotId})` | `read-table` | Checks the latest capture in this frame against the same open project and table state. A false answer requires recapture before a new submission. |
| `titer.flowSummary({})` | `read-flow-summary` | Returns the selected flow sample's event count and channel names only. |
| `titer.openLink({url})` | `open-link` | For the signed LabForge companion, a confirmed HTTPS review deep link may open on one of its two declared sites. The native command reconstructs the URL from the approved origin and ID. The browser session supplies its own authorization. |

An extension holding `read-table` also has the existing table readers. Capture confirmation applies to the new operation. It does not revoke other granted methods. Tab selection, consent and project state are checked on the host. The release badge compares local table content with its imported digest. Verify current approval with the server.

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
