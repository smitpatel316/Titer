# BUG-REPORT.md cleanup — 2026-11-28 (2.0.10 batch)

Five entries fixed in the 2.0.10 batch (`check/2.0.10-batch`) were removed from
both the summary table and the detail sections. Verification (same method as
the Nov 27 cleanup): the active set before was 69 entries (table rows ==
detail headers, byte-identical lists); after removal it is 64 entries, and
the removed set is exactly the five below. Zero `Status: Fixed` lines remain.
Header counts updated: `30 New (15 High, 14 Medium, 1 Low)` → `25 New
(10 High, 14 Medium, 1 Low)`; `69 Active (40 High, 26 Medium, 3 Low)` →
`64 Active (35 High, 26 Medium, 3 Low)`. The Note bullet's `#116` / `#117` /
`#120` examples were dropped, and the Recheck 4 bullet now records `#120`
as fixed in 2.0.10. Remaining mentions of the five numbers are historical
only (title range, Recheck 5 section header, Recheck 4 note).

## Removed

| # | Title | Fix evidence |
|---|-------|--------------|
| 116 | Tauri 2 `camelCase` vs `snake_case` IPC mismatch breaks every Flow Tauri command | `bugfix/210-116-flow-ipc` @ `efaff3d6`, merged to staging @ `ce290a89`; pre-fix FAIL → post-fix PASS pins in `tests/checks.ts`; full gate green on staging @ `952b20a5` |
| 117 | `applyTransform` mutates raw `sample.columns` instead of compensated columns | `bugfix/210-117-apply-transform` @ `68b6b0c1`, merged to staging @ `34ee82cf`; Rust delta (`flow_store.rs`, `flow_transform.rs`) covered by the Mac cargo verdict (cargo check + test PASS, 198 passed, 0 failed); pins in `tests/checks.ts`; full gate green on staging @ `952b20a5` |
| 118 | Split-brain `isFlowEnabled` / `setFlowEnabled` keeps MCP flow executors locked off | `bugfix/210-118-flow-enabled` @ `bc8f25ca`, merged to staging @ `535ec2ec`; pins in `tests/checks.ts`; full gate green on staging @ `952b20a5` |
| 120 | Two-way ANOVA Games–Howell regression (`f511dd4e` cross-scale `var(b)` collapse) | `bugfix/210-120-games-howell` @ `2522d6f5`, merged to staging @ `2342eb69`; pins in `tests/checks.ts` (1e13 vs `[0, 1e-4, 2e-4]` repro); full gate green on staging @ `952b20a5` |
| 126 | `parseSpilloverCsv` strips leading `\t`, breaking every FlowJo TSV matrix | `bugfix/210-126-spillover` @ `ba7ddb7a`, merged to staging @ `4b19d524`; pins in `tests/checks.ts`; full gate green on staging @ `952b20a5` |

## Not removed

- Panel-598 (LabForge plugin panel frame never renders after restart) was
  never an entry in BUG-REPORT.md — it is tracked only as Plane seq 598 and
  was fixed in the same batch (`bugfix/210-plugin-panel-entry-source` @
  `49cb5458`, merged to staging @ `952b20a5`).
- All Partial / Open / New entries not listed above stay untouched.
