# Titer (Helix) Bug Report — Round 2 (Recheck 5 at `ad3fe0d0`)

Review of `smitpatel316/Helix` (Titer) originally at `HEAD` `d44c1da` (67 findings), rechecked at `b8a2528` (`#68`–`#81`), at `8c877d8` (`#82`–`#97`), at `d4b45130` (`#98`–`#111`), at `c54f5954` (`#112`–`#115`), and at `HEAD` `ad3fe0d0` (`v2.0.6`) across the 65 commits in `2aab5466..ad3fe0d0` (+30 findings `#116`–`#145`).

## Recheck Status at `ad3fe0d0`

This file now lists **active items only**. On Nov 27, 2026 the **76 entries marked Fixed** at Recheck 5 were removed from both the summary table and the detail sections; the full removal audit (entry number, title, and fix evidence for each) is in `BUG-REPORT-cleanup-2026-11-27.md` (committed alongside this file; canonical copy at `~/workspace/.helix-bugsweep/bugreport/BUG-REPORT-cleanup-2026-11-27.md`). Nothing marked Partial, Open, or New was touched. On Nov 30, 2026 the **6 entries fixed in 2.0.13** (#6, #7, #11, #24, #28, #29) were removed from both the summary table and the detail sections; the removal audit (entry number, title, and fix evidence for each) is in `BUG-REPORT-cleanup-2.0.13-2026-11-30.md` (committed alongside this file; canonical copy at `~/workspace/.helix-bugsweep/bugreport/BUG-REPORT-cleanup-2.0.13-2026-11-30.md`). On Nov 30, 2026 the **54 entries fixed in 2.0.14** were removed from both the summary table and the detail sections; the removal audit (entry number, title, and fix evidence for each) is in `BUG-REPORT-cleanup-2.0.14-2026-11-30.md` (committed alongside this file; canonical copy at `~/workspace/.helix-bugsweep/bugreport/BUG-REPORT-cleanup-2.0.14-2026-11-30.md`).

- **Round 1 (`85f6c91`, 28 issues)**: **28 of 28** fixed — no active items, none listed here.
- **Round 2 (`d44c1da`, #1–#67)**: **0 Partially Fixed** (all 15 fixed in 2.0.14 and removed Nov 30, 2026: `#9`, `#10`, `#17`, `#19`, `#20`, `#25`, `#33`, `#37`, `#45`, `#46`, `#47`, `#50`, `#52`, `#57`, `#60`), **1 Open** (`#4`).
- **Recheck 1 (`b8a2528`, #68–#81)**: **0 Partially Fixed** (both fixed in 2.0.14 and removed Nov 30, 2026: `#72`, `#73`), **0 Open**.
- **Recheck 2 (`8c877d8`, #82–#97)**: **0 Partially Fixed** (all 4 fixed in 2.0.14 and removed Nov 30, 2026: `#82`, `#89`, `#90`, `#95`), **0 Open**.
- **Recheck 3 (`d4b45130`, #98–#111)**: **0 Partially Fixed** (all 9 fixed in 2.0.14 and removed Nov 30, 2026: `#98`, `#99`, `#100`, `#101`, `#103`, `#105`, `#107`, `#108`, `#110`), **0 Open** (`#100` moved Open → Partial at `ad3fe0d0`; `#111` residual NaN-safe guard cleaned up in `b4f6bc07`).
- **Recheck 4 (`c54f5954`, #112–#115)**: **0 active** — all 4 fixed and removed Nov 27, 2026 (note `#112`'s fix `f511dd4e` introduced cross-scale Games–Howell regression `#120`, fixed in 2.0.10 and removed Nov 28, 2026).
- **New in `2aab5466..ad3fe0d0` (#116–#145)**: **0 New** (all 24 fixed in 2.0.14 and removed Nov 30, 2026: `#121`, `#122`, `#123`, `#124`, `#125`, `#127`, `#128`, `#129`, `#130`, `#131`, `#132`, `#133`, `#134`, `#135`, `#136`, `#137`, `#138`, `#139`, `#140`, `#141`, `#142`, `#143`, `#144`, `#145`).
- **Active Total**: **1 Active** (**1 High**, **0 Medium**, **0 Low**).

---

## Summary of Findings

| # | Severity | Status | Area | Issue Title |
| :- | :--- | :--- | :--- | :--- |
| 4 | **High** | Open | Plugins / Security | Plugin permission UI spoofing in `permissionChoices`: non-canonical permission order swaps checkbox labels and grants the wrong capability |

---

## High-Severity Issues

### Issue 4: Plugin permission UI spoofing in `permissionChoices`: non-canonical permission order swaps checkbox labels and grants the wrong capability
- **Severity**: High
- **Files**:
  - `src/plugins/review.ts:30-40`
  - `src/plugins/manifest.ts:54-56, 176`
  - `src/plugins/review-view.tsx:53, 89-94`
- **Explanation**:
  `describePermissions(manifest.permissions)` (`src/plugins/manifest.ts:54-56`) filters `KNOWN_PERMISSIONS` in canonical allowlist order (`read-table`, `run-analysis`, `write-analysis`, `save-file`, `open-link`, `network`). However, `validatePluginManifest` (`src/plugins/manifest.ts:176`) preserves `manifest.permissions` in the manifest's original order, and `permissionChoices` (`src/plugins/review.ts:34-39`) zips `manifest.permissions` by array index `i` against `descriptions[i]`:
  ```ts
  const descriptions = describePermissions(manifest.permissions);
  return manifest.permissions.map((permission, i) => ({
    permission,
    description: descriptions[i] ?? permission,
    granted: granted.includes(permission),
  }));
  ```
  Whenever a plugin lists permissions in any order other than `KNOWN_PERMISSIONS` order (even alphabetical order), descriptions attach to the wrong permissions in `PluginEnableReview`.
- **Minimal Reproduction**:
  Pass a valid `plugin.json` with `"permissions": ["network", "read-table"]` to `permissionChoices` / `PluginEnableReview`. Checkbox 1 displays `"Read the open table (only the tables and columns you pass it)"` — ticking it grants `"network"`; Checkbox 2 displays `"Access the network (off unless you approve it)"` — leaving it unticked denies `"read-table"`.
- **Suggested Fix**:
  Iterate over `KNOWN_PERMISSIONS.filter((p) => manifest.permissions.includes(p))` and look up `PERMISSION_DESCRIPTIONS[permission]` directly by key instead of zipping two differently ordered arrays by index.
