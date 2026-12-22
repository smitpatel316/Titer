# Warm gate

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
