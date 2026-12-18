# Workspace extension candidate · TITER-753 and TITER-754

December 16–17, 2026 · macOS 27.3 arm64 · Node 26.13.1 · [Operator and developer guide](../docs/workspace-extensions.md)

## Integration scope

The application under test was `e7a6b6c4`. Its base is `staging/2.6.4` at `ee2a4a92`. The branch includes the CSV and release-source lane at `74c929c4` and publisher attestation and project guards from PR 132 at `0114811d`. Preserve these dependencies when integrating. The shared operation changes at `8cb05819` move parameter resolution, freshness checks and table creation behind common entry points while retaining the existing store. The panel uses the same project and permission checks. The installer can take a pinned offline package. Flow QC exercises the panel without a LabForge account.

## Checks on the development branch

| Area | Evidence |
| --- | --- |
| Titer application | Lint, type checking and production web build passed. All 2,240 core checks passed. |
| Authorization and operations | 38 plugin security checks and 61 gate132 checks passed. The extension companion suite passed, including stale capture, permission withdrawal, the managed grant ceiling and Flow QC. |
| Analysis | Equivalence, workflows, reference results, package checks, sample size and stale MCP result checks passed. The 4PL test includes an excluded point and checks the UI, MCP and workflow paths at relative tolerance 1e-9. |
| File handling | Prism reading, graph regeneration, Prism writing and PZFX writing passed. |
| MCP and native tests | MCP coverage passed. The stdio bridge exchanged tool calls with a test server. Rust tests included HTTP MCP smoke coverage. 539 passed with the live Box provider test ignored by the upstream suite. |
| Chromium | All 25 tests passed across the headless suite, plugin import and extension workspace. The browser used a simulated desktop bridge. Switching from a sheet to a sample exposed stale menu entries in the test bridge. The fixture now applies removals, additions and resource cleanup when rebuilding a menu. |
| Server round trip | LabForge 0.1.19 at `355aeda` used the Titer browser host with a synthetic project and test identity. Its in-process Rust router received the multipart preview, upload, retry and run queries. All 96 readings matched. Dropping the first successful upload reply produced a retry with the same key, a single stored run and a single **My work** entry. The source digest survived. The run reached **Plan ready**. |

## Reproduce the browser checks

```sh
npm run test:e2e:headless -- tests/ui/plugin-import.spec.ts tests/ui/extension-workspace.spec.ts --workers=2
```

The Flow QC test uses the repository's synthetic 10,000-event FCS fixture. It loads the example's actual manifest and script, checks the exact metadata response and channel list, verifies a table read is denied, and returns to the sheet. Both the dock and its contextual action must disappear. Follow the companion repository's plugin guide for the separate Rust router check.

## Reference data

The initial parity check stopped because the public corpus variable was unset. The retry used a temporary copy of the 66 public files in `3f837f0:test-corpus-prism10` via `PRISM_TEST_CORPUS_PRISM10`. No private files or skip setting were used.

The same sweep on an isolated copy of the unmodified staging commit `ee2a4a92` produced the same results and coverage counts. All 1,272 compared values across five files were within tolerance. Of these, 154 took the residual sum of squares comparison and none had a worse residual. The other 61 files had no supported analysis available for comparison. Both runs reported 20 datasets that Titer could not fit where the reference had fitted, one alternate fit error, six incomplete reference fits and three survival analyses without saved results. These gaps remain outside the passing comparisons.

## Remaining release evidence

Run the shared gate once on the integrated batch tip. Use a signed desktop build on a disposable profile for the platform-specific work. Verify install, updates, project switching, native dialogs, file persistence after reopening, review handoff, offline rollback and permission withdrawal. Exercise live MCP discovery and a permitted and denied operation against that desktop. The browser test uses an example package ID, simulated pairing and a synthetic method listing. It does not establish production signing trust, worker execution, human review or scientific acceptance.
