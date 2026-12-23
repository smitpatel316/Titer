# Warm gate

Policy (Smit, Dec 22): **targeted tests per change, the full E2E
suite exactly once per release at the cut, fewer/bigger releases.**
The Playwright suite IS the E2E suite — wiring/rendering coverage
lives there — so there is no separate "UI components" run beside it,
and never the same suite whole on both Mac and XPS: shard it.

One command, from a persistent warm worktree:

```sh
# per change (default): phase-1 legs + targeted UI specs for the change
npm run gate -- --specs tests/ui/<area>.spec.ts[,tests/ui/<b>.spec.ts]
npm run gate                 # no --specs: ui leg skipped LOUDLY (not a full pass)

# release cut: full E2E once, plain (no coverage instrumentation)
npm run gate:release                              # one machine, whole
npm run gate:release -- --shard 2/2               # XPS half…
TITER_UI_SHARD=1/2 scripts/mac-gate.sh            # …Mac half (or TITER_SKIP_UI=1)

# nightly / RC only: full E2E + JS coverage + ratchet
npm run gate:coverage
npm run gate:coverage -- --shard 1/2   # sharded: raw only, merge + report (below)

npm run gate -- --release --legs ui   # one leg (targeted ui needs --specs; bare --legs ui fails loud)
npm run gate -- --no-cache   # ignore receipts
npm run gate -- --pin-base origin/main   # is a FAIL-on-base pin run needed?
```

Coverage is deliberately NOT in the per-change or release gate:
instrumentation + raw writes are the expensive, disk-hazardous part
(19 GB of raw crashed the Mac to 384 MiB free, Dec 22). The ratchet
lives in coverage mode (nightly/RC, so it still never drops release
over release); no wiring/rendering E2E coverage is dropped — the
full suite still runs whole, plain, at every release cut. CI
(ui-smoke) keeps its own coverage+ratchet on the same single run;
that is signal, not the gate.

Sharded coverage: each shard collects `coverage/raw` only (a shard
must not ratchet against the whole-suite baseline) and KEEPS it —
raw is deleted only after a whole-suite successful suite+report.
Copy both shards' raw dirs into one merged dir (absolute `--raw-dir`
works; per-test raw filenames carry host+pid+uuid, so same-pid
shards on different hosts cannot overwrite each other in the merge),
then
`node scripts/coverage-report.mjs --check --raw-dir <merged>`.
Raising the baseline additionally requires attesting the raw really
is the whole suite:
`node scripts/coverage-report.mjs --update-baseline --whole-suite --raw-dir <merged>`.
Raw safety: sources are stored once per content hash
(`tests/ui/coverage-raw.ts`), total raw is capped
(`TITER_COVERAGE_RAW_CAP_MB`, default 2048 — exceeding it leaves a
`CAP_EXCEEDED` marker and the report fails loud, never ratchets on
truncated data; a missing source blob also fails loud). The cap is
soft under parallel workers: concurrent workers can overshoot by
roughly workers x one test's raw before the marker lands, so keep
at least that much disk headroom beyond the cap. Raw is deleted
after a whole-suite successful report (`--keep-raw` retains;
shard/subset/failed runs keep it as the merge/debug input).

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
  them in a bounded pool (`--jobs`, default max(2, cores-2), deduplicated leaves). `cargo` stays
  serial internally (test → clippy → mcp-bridge): one target dir has
  one cargo lock, and clippy's artifacts differ from test artifacts,
  so a second target dir would be a cold build, not parallelism.
- **ui** — exactly one Playwright/E2E run, mode-selected (targeted
  specs / full plain / full+coverage), `--fully-parallel`. It
  subsumes the old plain-Playwright and headless-batch legs (strict
  subsets). It runs after phase 1 so cargo/suites CPU contention
  cannot starve the browser suite's per-test timeouts.
- **receipts** — on a clean tree (untracked files count, generated
  `coverage/`/`test-results/`/`webr-repo/` excluded) each passing leg
  is cached in `~/.cache/titer-gate/<fingerprint>/<leg>.json`
  (fingerprint = HEAD + installed lockfile + node/rustc/cargo/
  Playwright versions + allowlisted env, computed after setup; the
  setup stamp is re-verified against the lockfile and a receipt must
  parse and bind its leg+fingerprint). UI receipts are mode+shard
  specific (`ui-targeted-…`, `ui-full`, `ui-coverage`,
  `-shard-i-of-n`): a targeted/plain receipt never satisfies the
  coverage ratchet, one shard never satisfies the other. Dirty tree
  or `--no-cache` disables receipts. Delete the cache dir to
  invalidate everything. Unknown flags/legs, missing values,
  non-positive `--jobs`/`--workers`, conflicting
  `--specs`/`--release`/`--coverage`, and zero-leg selections fail
  loud instead of passing running nothing.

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
changed. `--pin-base <sha>` classifies the diff (an unknown base
fails loud, never SKIPs): docs-only and test/pin-only diffs skip
the base run; anything under `src/`, `src-tauri/`, `converter/`,
`scripts/`, `public/`, `.cargo/`, `index.html`,
`rust-toolchain.toml`, or build config still needs it.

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

The ui leg is the wall and <10 min is NOT reachable on one box by
scheduling alone: 6 workers oversubscribed (load ~19 on 8 cores),
and WSL's 11 GB RAM OOM-killed subset runs at 3-4 workers (11.2 GB
peak) — per-test cost is a full app mount through the Vite dev
server. Serving a prebuilt bundle instead (vite preview, 69 fixture
inputs) OOM-killed the build itself on XPS, with and without inline
sourcemaps.

Gate-design follow-up (this change): the per-change gate no longer
runs the full suite at all (targeted specs), the release gate runs
it once plain — no coverage instrumentation/raw — and sharding
splits that one run across Mac + XPS. Projection from the numbers
above: coverage ui 1894.9s whole on XPS ⇒ ~16 min per shard at the
same pace, plain faster by the instrumentation/raw delta (measure
on the next release gate; do not quote a plain figure until then).
<10 min warm release gate therefore needs plain + shard + phase-1
overlap together, and is a target to verify at the 2.16.0 cut, not
a claim. Remaining levers if it misses: preview-bundle serving
built on the Mac (more RAM) with coverage-report taught to map
asset URLs through sourcemaps; raise WSL memory.
