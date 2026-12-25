# Headless E2E — gating without a Mac

Standing rule (Smit, Dec 16 2026): most gating is automated end-to-end
tests in a framework — one command, mocked app/bridge, no Mac or agent
manual testing. Mac proof is only for native-only legs. **Every bug fix
and feature ships new unit + E2E tests as part of the code; a lane PR
without tests is incomplete.** Test cases expand as bugs/features land,
and coverage (TS + Rust, separately) is measured and ratcheted — it
never drops release over release.

## One command

```sh
npm run test:e2e:headless          # headless batch (mocked Tauri bridge)
npm run test:e2e:headless:all      # whole Playwright UI suite, headless
npm run test:coverage              # whole suite + TS coverage + ratchet check
npm run test:e2e:headless -- --coverage   # batch + coverage report (no ratchet: baseline is whole-suite)
```

Runs on Hatch, XPS, macOS, and CI (`.github/workflows/ui-smoke.yml`
already runs the full Playwright suite on every PR, which includes the
`headless-*.spec.ts` batch). No GUI session, no disposable HOME, no
discovery.json. Deterministic: scripted dialog answers, in-memory FS,
no network (telemetry POSTs are faked in-spec), parallel-safe
(Playwright workers; each test gets a fresh page/profile).

## The mock app

- `tests/ui/tauri-internals-mock.ts` — the mocked Tauri bridge. Must be
  a fixture's **first import** (the app reads `isNative` at load).
  Routes `invoke` for the commands the app calls: file read/write/move
  on an in-memory FS, native dialogs from a scripted answer queue, the
  seq-750 process dialog gate backed by the real `SharedProcessGate`
  (cross-window pins run production gate logic), clipboard, updater
  channel/download/apply, MCP bookkeeping, backups, and the event
  system (`plugin:event|listen` + `emitEvent` into the app). Unknown
  commands are recorded in `mock.unhandled` and warned — new native
  surface must teach the mock and add a case.
- `tests/ui/headless-app-fixture.tsx` / `headless-app.html` — the real
  `AppShell` (same tree `src/main.tsx` mounts) on the mock bridge,
  exposing `window.__TITER_E2E_APP__` driver handles (native dialog
  fns, dialog gate, project-file serializer, telemetry consent/flush).
- `tests/ui/headless-helpers.ts` — `openHeadlessApp(page)` + `e2e(page,
  fn)` evaluate driver. **Adding a case is trivial:** copy a
  `headless-*.spec.ts`, drive DOM locators for user flows or `e2e()`
  for bridge scenarios, expose one more handle in the fixture if
  needed. Per-lane spec files only — never a shared `tests/checks.ts`.

## Audit: the 102 Mac GUI E2E/MCP cases (Dec 16, main 63e5e2906)

Suite: `e2e/mcp/suite.py` (11 core) + `cases_numeric.py` (68) +
`cases_state.py` (21) + `cases_plotly_determinism.py` (2) = **102**.
Classification: **A** runs headless today · **B** runs headless with
the mocked bridge (this harness) · **C** truly needs native Mac.

| Group | Cases | A | B | C | Notes |
|---|---:|---:|---:|---:|---|
| Core (import/round-trip/negative/invalid/tools/CLI) | 11 | 1 | 9 | 1 | `tools_list` already covered by cargo MCP tests (A). `state_q77_cli_arg` is a native launch-arg path (C; its parse logic is unit-testable in cargo). Import/round-trip/negative/invalid are format logic + bridge FS (B). |
| Numeric analyses | 68 | 0 | 68 | 0 | MCP dispatch + webR run in Chromium; value pins largely duplicate node reference/parity suites, but the case-as-flow needs the bridge mock + dispatch harness (B). Largest migration batch. |
| State/dialog | 21 | 1 | 18 | 2 | `state_q34_hlx_schema` is pure format (A-adjacent, counted A). `state_q42_clean_quit` + `state_q76_launch_isolation` are real quit/launch behavior (C). `state_m10_open_dedupe`, `state_m11_closed_window_jobs`, `state_u02_first_launch` are B with a native half kept as Mac smoke. Rest: cancel paths, table types, batch/duplicate/clone/summary/error-format/search — all B. |
| Plotly determinism | 2 | 0 | 2 | 0 | Chromium Plotly export; the native save-dialog half is the seq-750 Mac leg. |
| **Total** | **102** | **2** | **97** | **3** | **99/102 (97%) headless-able; 3 cases stay Mac.** |

Gate legs beyond the 102: node checks/plane suites — headless today;
Playwright UI suite — headless today (CI); cargo check/test — headless
on Linux/XPS (Mac cargo only proves macOS `cfg` paths); Windows
installer — native XPS build, download-only, never a gate; Linux
AppImage — CI. The only legs that inherently need the Mac are the
native-only checklist below.

## Migrated so far (batch 1, this harness)

| Spec | Cases | Mac original |
|---|---:|---|
| `headless-dialogs.spec.ts` | 5 | seq-750 dialog serialization/cross-window (was GUI-only crash repro; gate logic now pinned headless, incl. another window's render span blocking this window's dialog, FIFO, forgetWindow, save-picker extension) |
| `headless-telemetry.spec.ts` | 3 | telemetry consent/queue/flush (default OFF posts nothing; opted-in flush drains once; failed POST keeps payload queued) |
| `headless-project.spec.ts` | 4 | `roundtrip_hlx_demo` shape (duplicate table names kept, cell-identical), `negative_control_truncated`, `invalid_file_rejects`, `move_file` collision |
| `headless-updater.spec.ts` | 2 | updater prompt wording, macOS installable + Windows manual-download (.exe/SmartScreen; Windows is the biggest user base) |
| `headless-flow.spec.ts` | 1 | the whole FlowJo flow in one test: mock-Fortessa FCS import → compensation → gating → population stats (known 30/20/10% recovered) → stats table → Plotly graph SVG → Gating-ML export; fixture generated by `scripts/generate-flow-e2e-fcs.py` (no usable public Fortessa/comp-controls set; real-instrument quirks remain the residual gap) |
| `headless-app.spec.ts` | 2 | app shell mounts on the bridge; unhandled-command guard; clipboard round-trip |

17 headless cases (batch 1). Since landed (seq 931/932/935, pinned per
case in `tests/plane27/e2e-headless.ts`):

| Spec | Cases | Mac original |
|---|---:|---|
| `headless-numeric-a.spec.ts` + `headless-numeric-b.spec.ts` | 68 | all `num_q*`/`num_t*` — fixture table + analysis run through the production `create-table`/`create-analysis`/`run-analysis` jobs (`headless-numeric-fixture.tsx` driver over `executeJob`), same `_check_*` pins/tolerances as `cases_numeric.py` (pin-shift mode `TITER_NUMERIC_PIN_CHECK=1`) |
| `headless-core.spec.ts` | 8 | `import_prism_demo`, `roundtrip_hlx_demo`, `import_pzfx_survival`, `logrank_pin`, `roundtrip_prism_survival`, `roundtrip_pzfx_survival`, `negative_control_mutated_pzfx`, `invalid_file_rejects` (full) — `import-prism`/`save-project` jobs over the mock FS seeded with `tests/testdata` |
| `headless-state.spec.ts` | 17 tests | 12 state cases full (`q15 q67 d02 d03 q34 q78 t96 t100 t103 t104 t107 t112`) + 5 partial halves (`q16` frontend cancel, `q35` leg d, `m09` legs 1–4+explicit export, `u02` in-session, `t99` file half) |
| `headless-plotly.spec.ts` | 2 | `plotly_svg_ids_deterministic`, `plotly_figure_svg_deterministic` — graph/figure jobs, byte-identical repeat SVG |
| `headless-flowjo-chain31.spec.ts` | 3 | Round 31 Lane D joined chain on seeded synthetic FCS (simulated bridge): drag-drop -> compensate -> nested gates -> histogram export (Cramer-oracle pinned), plus Open Recent (Welcome) FCS routing module-on and module-off (never damaged) |
| `headless-fcs-lane-a.spec.ts` | 2 | FCS lane A (Smit QA Dec 18): UI import → parameters/compensation → Gating-tree Add population + sub-gate → dot-plot X/Y pickers + axis titles → rectangle gate drawn on the plot → stats/% of parent → gated sub-plot → save/reopen; synth-spill/int-gating/export-golden fixtures, five builders, gated FCS export + reimport (simulated bridge) |
| `headless-flow-chain.spec.ts` | 1 | FlowJo job-level chain (new): `import-fcs` → `apply-flow-compensation` → `flow-population-stats` → `flow-histogram` export via MCP jobs (handle-level chain already batch-1 `headless-flow`; gating UI in `flow-gating.spec.ts`) |

Disposition of all 102: 90 migrated full this lane + 5 partial halves
+ 5 native residue (`state_q77_cli_arg`, `state_q42_clean_quit`,
`state_m10_open_dedupe`, `state_m11_closed_window_jobs`,
`state_q76_launch_isolation`) + 2 preexisting (`tools_list` cargo pin,
`negative_control_truncated` batch 1). Fixture-side bridge extensions
(menu tree, base64 byte reads, flow base columns) live in
`headless-numeric-fixture.tsx` because this lane must not edit the
shared mock — fold into `tauri-internals-mock.ts` at drain. Assertions preserved vs the Mac originals for the
project cases (duplicate-name multiset, truncation rejection, foreign
file rejection); dialog/telemetry pins are new headless coverage for
paths that previously had only GUI repro + source pins. Sweep-131 bug
paths: dialog FIFO/destroy + telemetry consent/queue are the class-B
(cross-window/state) shapes from the sweep-131 gate RCA; the
remaining sweep-131 pins land with their fix PRs (#251–#255) and must
each add a headless case here when the path is bridge-visible.

## Reduced Mac checklist (native-only legs)

Mac proof shrinks to what only a real Mac can prove. Everything else
must be a headless case first:

1. DMG build + install + launch from the mounted image (coalition /
   bundle id `net.smitpatel.titer`, Gatekeeper posture).
2. In-place update from the prior version (download → quit → swap →
   relaunch; cancelled quit keeps the old version).
3. Real native dialog presentation (sheet over export churn — the
   seq-750 crash shape; one figure-export + dialog pass per release).
4. Keychain access (AI provider keys, legacy fallback) and the
   session gate (managed-Mac launch).
5. First-launch identity migration from the legacy bundle id.
6. Native menus, TCC folder prompts, quit/close-all with unsaved
   windows, CLI/Finder file-open (`state_q77_cli_arg`,
   `state_q76_launch_isolation`, `state_q42_clean_quit`).
7. macOS-`cfg` cargo verdict when Rust platform code changed.

The 102-case MCP suite stays as the migration source of truth for
the residue subset; do not delete a Mac case until its headless
replacement asserts the same pins. `scripts/mac-gate.sh` leg 7 runs
only the residue subset (`suite.py --only`: the 5 native cases plus
the Rust halves of `state_q16_cancel_job`, `state_q35_cancel_paths`,
`state_m09_fresh_reads`, `state_u02_first_launch` — 9 cases), pinned
in `tests/plane27/e2e-headless.ts`; legs 1–6 (incl. the Playwright
headless batch) and the DMG leg are unchanged. The full 102-case
suite remains runnable directly (`python3 e2e/mcp/suite.py ...`
without `--only`) for Mac-side verification.

## Coverage

- **TS:** `npm run test:coverage` collects Chromium JS coverage across
  the whole Playwright suite (`TITER_COVERAGE=1`, wired in
  `tests/ui/fixtures.ts`), maps served `src/**` modules back through
  Vite sourcemaps, and reports served-module line % plus overall %
  against all `src` lines (never-served files count uncovered and top
  the hotspot list). `scripts/coverage-report.mjs --check` enforces
  the ratchet in `tests/coverage-baseline.json` (fail below baseline
  −0.5pp run variance); `--update-baseline` only raises it. Baseline (Dec 16, CI full suite): **served-module 28.05%, overall 18.93%**
  (460/504 src files served; UI-suite only — node suites cover more,
  not yet merged into this number). Recorded in
  `tests/coverage-baseline.json` and in every release report.
- **Rust:** `cargo llvm-cov` (cargo-llvm-cov + llvm-tools) on XPS/Mac
  where the toolchain lives; Hatch has `llvm-cov`/`llvm-profdata` in
  the 1.99 toolchain but no cargo-llvm-cov wrapper and cargo runs go
  through the shared claim. Rust baseline + ratchet land with the
  first XPS/Mac coverage run (Plane-tracked); the baseline file's
  `rust` block is the record.
- Hotspots first: dialog/telemetry/flow/stats paths from sweep 131,
  then the report's top-uncovered list. Coverage bought with
  source-string pins does not count — cases must execute the code.

## Effectiveness audit (Dec 22 2026, 411 tests / 102 files)

Policy: targeted tests per change, the full suite once per release —
so the one full run must catch what users hit. Workflow map at audit
time (spec files / tests): analyses+numeric 68 migrated pins
(headless-numeric-a/b) + wizard/state; Prism import/export round-trip
headless-core (8, via MCP jobs); graphs/figures ~55 files touching
graph surfaces; MCP jobs headless-core/state/numeric/flow-chain;
telemetry headless-telemetry + telemetry-consent10; updater
headless-updater + forced-update; FCS gating→plotting
headless-flow*/fcs-* (the deepest matrix); extensions
extension-* + plugin-import; collaboration is extension/companion
consent only (seq 174 P2P is design-stage, nothing to E2E yet).

Gaps found and closed in this lane:

- **Entry paths for non-FCS types had no E2E.** `.hlx`/`.pzfx`/`.csv`/
  unknown reached the app only through MCP jobs or internal calls.
  `headless-entry-paths.spec.ts` (10) and
  `headless-entry-paths2.spec.ts` (6, in the headless batch)
  drive drag-drop, Open With
  (open-in-tab), and launch opening per type, incl. multi-file drop
  naming skipped files, mixed known+unknown drop, tab dedupe, and
  missing-file wording. Open Recent was already pinned for FCS
  (headless-flowjo-chain31); Recent for `.hlx` rides the same
  open-projects → open-in-tab route now pinned here.
- **Updater flow had no E2E** — only dialog copy via a direct
  `askToUpdate` call, and the mock's `setChannelManifest` was never
  called. `headless-updater.spec.ts` now drives `checkForUpdates`
  through manifest fetch → decide → prompt → download → apply → quit
  (macOS), Later, up-to-date, and the Windows manual-download path.
- **Mock shell fidelity:** the mocked bridge accepted every file
  extension on every read command and invented its own missing-file
  wording, so a `.pzfx` handed to the project opener "opened" as a
  damaged project in E2E while the real shell refuses the read and
  the app points at Import/Convert (FF-F15), and a missing `.hlx`
  read as damaged instead of couldn't-be-found (FF-F11). The mock now
  enforces the shell's per-command extension allowlists and error
  prefixes (`file_io.rs`), and `open_projects` emits `open-in-tab`
  for seeded files like the shell does. A mock that is kinder than
  the shell proves a shell that does not exist. Sweep 167 closed
  the remaining gaps: `open_projects` rejects `{kind:"gone"}` for
  an unseeded path (opening nothing), `read_*_bytes` return base64
  with the shell's caps and `read_image_bytes` containment, and
  text reads mirror the strict-UTF-8 / data-decode split.
  `test.only` is forbidden locally too, not just in CI — a local
  gate must never PASS on a focused subset.
- **Parallel lanes/shards:** the Vite port was hardcoded (4178), so a
  second lane's suite on one box died instantly. `TITER_E2E_PORT`
  overrides it (default unchanged):
  `TITER_E2E_PORT=4187 npx playwright test … --workers=2`. A
  non-default port also gets its own failure-diagnostics dir
  (`test-results-<port>`, or `TITER_E2E_OUTPUT_DIR`) and its own
  coverage raw dir (`coverage/raw-<port>`, or
  `TITER_COVERAGE_RAW_DIR`), so parallel runs cannot delete or mix
  each other's traces or coverage. The runner only ever
  recursively deletes `coverage/raw` / `coverage/raw-<port>` under
  the repo (no symlink components) — a traversal-shaped raw dir or
  port is refused before anything is deleted (sweep 167).
  `TITER_E2E_OUTPUT_DIR` gets the same guard (sweep 171): only
  `test-results` / `test-results-<port>` under the repo, no
  symlink — Playwright deletes it at startup.
- Fixed sleeps: status-live's 6.5 s auto-dismiss sleep is now a fake
  clock fast-forward; eyedropper6's 500 ms waits are observable-state
  polls and its unasserted /tmp screenshots are gone. Most remaining
  `waitForTimeout` uses are negative-proof windows (cancel imports
  nothing, stranger frame messages never land) where no observable
  state exists to poll — keep those bounded and commented. One is an
  outstanding readiness sleep, not a negative proof:
  `pinned-followups8.spec.ts` waits 500 ms to settle after
  clicking a tab. (Sweep 171: `terminal.spec.ts` no longer waits
  300 ms — it polls the mock transport's running state, false
  before Enter; the `pinned-followups8` 2 s wait is gone.)

Still open (named, not hidden): Open Recent click-through for
`.hlx`/`.csv` (route pinned, Welcome click only pinned for FCS);
`.pzm` method apply and `.pzt` template open entry paths; graph
export formats (PNG/PDF/TIFF…) through the UI save path (Plotly SVG
determinism is pinned, format allowlist is node-pinned); MCP
tools/list surface (cargo-pinned, not Playwright); AI-chat provider
round-trip with a fake provider. The numeric pins duplicate node
reference values by design (migration pins) — they prove the job
path, not the math, and are the first candidates to thin if wall
time forces it.
