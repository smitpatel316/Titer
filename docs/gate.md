# Warm gate

Policy (Smit, Dec 22 2026): targeted tests per change — the specific
UI/feature test plus relevant unit/pins, fast — and ONE full E2E run
per release at cut. Fewer, bigger releases. The UI Playwright leg IS
the E2E suite: exactly one UI/E2E run per gate (no plain +
headless-batch + coverage duplicates; the warm gate merges UI +
coverage into that single run). Full coverage instrumentation is
nightly/RC-grade evidence (ratchet there); plain E2E runs every
release gate. Coverage raw output is ~19 GB for the whole suite and
is deleted by the runner after the report — never leave it on a gate
disk.

One command, from a persistent warm worktree:

```sh
npm run gate                 # all legs, receipts on
npm run gate -- --legs ui    # one leg
npm run gate -- --no-cache   # ignore receipts
npm run gate -- --pin-base origin/main   # is a FAIL-on-base pin run needed?
```

## Why

The Dec 22 2.15.16/2.15.17 gate logs: XPS leg alone ~43 min, of which
the coverage Playwright run was ~40 min (410 tests, 4 workers,
file-serial scheduling — slowest file 10.5 min pinned to one worker).
The same suite also ran on the Mac as the plain Playwright leg, plus
its headless-batch subset as a third run. `npm ci` ran cold on both
machines every gate (~18 s each — small, but pure waste), the ~333
`npm test` leaf suites ran strictly serially, and every leg waited
for the previous one. Cargo warm was never the problem (~2.5 min
test, ~0.5 min clippy, ~0.3 min bridge).

`scripts/gate.mjs` removes duplicate/serial-by-habit work only; every
leg and assertion from the old gate still runs:

- **setup** — `npm ci` only when `package-lock.json` changed since
  the last install in this tree (`node_modules/.gate-lock-hash`).
- **types / lint / vite-build / suites / cargo** concurrently.
  `suites` expands the `npm test` chain to its leaf commands and runs
  them in a bounded pool (`--jobs`, default cores/2). `cargo` stays
  serial internally (test → clippy → mcp-bridge): one target dir has
  one cargo lock, and clippy's artifacts differ from test artifacts,
  so a second target dir would be a cold build, not parallelism.
- **ui** — one Playwright run, whole suite + JS coverage + ratchet
  (`run-headless-e2e.mjs --all --coverage`), `--fully-parallel`
  `--workers cores-2`. It subsumes the old plain-Playwright and
  headless-batch legs (strict subsets). It runs after phase 1 so
  cargo/suites CPU contention cannot starve the browser suite's
  per-test timeouts.
- **receipts** — on a clean tree each passing leg is cached in
  `~/.cache/titer-gate/<fingerprint>/<leg>.json` (fingerprint = HEAD
  + installed lockfile + node runtime). Re-running on the same tree
  reuses receipts; a cached `ui` receipt means the coverage ratchet
  already passed on that exact tree. Dirty tree or `--no-cache`
  disables receipts. Delete the cache dir to invalidate everything.

## Warm trees

Keep one persistent gate worktree per machine and reuse it for every
gate — never a fresh clone per gate:

- XPS WSL: `~/titer-gate-warm` (worktree off `~/titer-2039-gate`,
  sharing its object store; own `node_modules`, own cargo target).
- Mac: `~/titer-21513-wt` already plays this role for the Mac legs.

Per gate: `git fetch origin <staging> && git checkout --detach
origin/<staging>`, then `npm run gate`. `node_modules` and
`src-tauri/target` stay warm between gates; setup reinstalls only on
lockfile change, cargo rebuilds only changed crates.

Disk: `node_modules` ~0.6 GB; cargo target grows to tens of GB over
releases (94 GB observed in the XPS gate tree Dec 22) — prune
`src-tauri/target` at batch close per the cleanup rule, receipts in
`~/.cache/titer-gate` are kilobytes per tree.

## Pin runs

FAIL-on-base pin verification only proves something when behavior
changed. `--pin-base <sha>` classifies the diff: docs-only and
test/pin-only diffs skip the base run; anything under `src/`,
`src-tauri/`, `converter/src/`, `scripts/`, or build config still
needs it.

## Measured (XPS warm tree, Dec 22)

Baseline 2.15.17 XPS gate: ~43 min wall (cargo test 2.5m, clippy
0.5m, bridge 0.3m, npm ci 0.3m, coverage UI 39.6m; 377/410 passed,
ratchet failed on variance). Mac additionally ran the plain
Playwright leg + headless subset + serial npm test.

Warm gate run 1 (this PR, XPS): setup 17.1s (first stamp), lint
53.3s, vite-build 71.8s, types 105.9s, suites 401.1s (334 leaves,
pool 4), ui 1894.9s (375 passed, 6 workers) — wall 38.6 min with
phase 1 fully overlapped. Same-tree receipt re-run of
setup/types/lint/vite-build: 70.8s -> 0.0s.

The ui leg is the wall and <10 min is NOT reachable on this box by
scheduling alone: 6 workers oversubscribed (load ~19 on 8 cores),
and WSL's 11 GB RAM OOM-killed subset runs at 3-4 workers (11.2 GB
peak) — per-test cost is a full app mount through the Vite dev
server. Serving a prebuilt bundle instead (vite preview, 69 fixture
inputs) OOM-killed the build itself on XPS, with and without inline
sourcemaps. Next fixes, in order: (1) shard the ui leg across Mac +
XPS (`--shard`, merge coverage raw) — both machines already gate;
(2) preview-bundle serving built on the Mac (more RAM) with
coverage-report taught to map asset URLs through sourcemaps;
(3) raise WSL memory. Until then the win is: one UI run instead of
three, phase-1 legs overlapped (~7 min instead of serial sum),
receipts for re-runs, and no cold npm ci / clone per gate.
