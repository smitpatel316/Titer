# AGENTS.md — Titer repo

Read this first. One page to orient any coding agent (human lanes, Atlas's
coordinators, or Codex). Do not guess paths or commands — they are listed
here. If this file and a live claim disagree, the live state wins; the
sources of truth are listed at the bottom.

See the [development guide](DEVELOPMENT.md) for the setup, verification, and
landing workflow.

## What this is

**Titer** — free, open-source (GPL-3.0), local-only alternative to GraphPad
Prism. Tauri 2 desktop app: React + TypeScript frontend, R 4.6 via webR
(WebAssembly) for statistics, Plotly for graphs, Rust shell. Fork of
mickaphd/Helix. Product name `Titer`, bundle ID `net.smitpatel.helix`,
support email `smit@muse.ai`. Current version 2.0.19 (`package.json`).
`main` is the releasable line — every release is Mac + Linux + Windows.

Working model: fixes and features land in **batches**. One staging branch
(`check/2.x-batch`), lanes build in parallel into it, **one full gate**
runs on the staging tip, then one merge, one tag, one release. A lane that
introduces a regression does not merge. A defective item is dropped and the
rest re-gated — never waive a red gate.

## Layout

| Path | What lives there |
|---|---|
| `src/` | Frontend: `stats/` (R runners + TS checks), `lib/` (`.pzfx`/`.prism` import, `.prism` writer, converter, `param-choices.ts`), `views/` (analyses, graphs), `plugins/` (plugin host: `host-fetch.ts`, `isolation.ts`, `registry.ts`), `store/`, `menus.ts` |
| `src-tauri/` | Rust shell (`src/main.rs`, `tauri.conf.json`, `Cargo.toml`). Menu + file commands live here |
| `tests/` | The suite: `checks.ts` (1726 checks), `reference.ts` (553 expected values), `parity.ts`, `packages.ts`, `cloud.ts`, `prism.ts`, `prism-write.ts`, `pzfx-write.ts`, `sample-size-power.ts`, `mcp-coverage.ts`; fixtures in `tests/testdata/` |
| `scripts/` | `setup-linux.sh` (Linux `-dev` deps), `build-webr-repo.sh` (bundled R packages), `build-mac-dmg.sh` (Mac DMG — run ON the Mac) |
| `feedback-server/` | Rust service that files in-app feedback as Plane issues |
| `broker/` | Box OAuth broker (BYO credentials now; broker next) |
| `plugins/` | Example plugin (`examples/hello-analysis/`); real plugins live in the marketplace index repo, not here |
| `docs/` | Design notes, incl. `open-format-nudge.md` (save-prompt friction audit + no-dark-patterns rule) |
| `qa/` | QA evidence (proof notes, retest reports). **Gitignored** — exists only in the main Hatch checkout, not in fresh worktrees or clones |
| `samples/`, `screenshots/` | Sample projects, README screenshot |

## Build / test / verify loop

1. **After every container replacement** (or on a fresh box): run
   `scripts/setup-linux.sh` first (reinstalls system `-dev` packages:
   libwebkit2gtk-4.1-dev, libgtk-3-dev, libsoup-3.0-dev, libdbus-1-dev,
   xdotool, patchelf). Cargo lives at `~/.cargo/bin/cargo` — it is NOT on
   PATH in non-login shells.
2. `npm run check` — `tsc --noEmit`. Must be clean.
3. `npm test` — the legs: `checks.ts`, `cloud.ts`, `prism.ts`,
   `prism-write.ts`, `pzfx-write.ts`, `reference.ts`, `parity.ts`,
   `packages.ts`, `sample-size-power.ts`, `mcp-coverage.ts`. All must be
   green. The full gate runs these as 12 legs under the build lock (see
   below); run the gate script, not ad-hoc suites, when verifying a batch.
4. `cargo check` / `cargo test` — Rust side. Slow (minutes); run before
   claiming a release build works.
5. **GUI-proof builds MUST use `npm run build:linux`**
   (`build-webr-repo.sh` + `tauri build --no-bundle`). Bare
   `cargo build --release` does NOT embed the frontend (black webview).
   Verify binary path/size/sha before any GUI proof; never run a stale
   binary. Headless runs go under Xvfb (`DISPLAY=127.0.0.1:98`).
6. **Worktrees:** a fresh worktree needs `node_modules` AND top-level
   `webr-repo/` symlinked from `~/workspace/helix` (the test harness
   serves the package repo from the worktree's top-level `webr-repo/`;
   without it, checks fail). Exception: `check/e2e-conversion` needs its
   OWN `node_modules` (`npm ci`). Use a lane-specific `TMPDIR` under
   `~/workspace` — never `/tmp` (512 MB tmpfs, gets wiped) and never a
   shared one (lanes race each other). Never put a work clone in `/tmp`.
7. **Rust builds are memory-gated** (the box is 1.5 CPU / ~6 GB; the
   final LTO link peaks ~4.6 GB RSS and concurrent rustc builds OOM-kill
   each other): ALL Hatch cargo goes through the heavy-build claim —
   `CLAIM_OWNER=<lane> ~/workspace/claim-cargo-run.sh <workdir> <cargo
   args...>` — never bare cargo, never hand-rolled claim code. The claim
   is one per box (`~/workspace/.helix-heavy-build-claim/claim.json`).
   A cargo window needs available memory ≥3 GB + ≤2 rustc running; count
   rustc with `pgrep -c 'rustc --crate-nam[e]'` (the `e]` bracket keeps
   pgrep from matching your own shell). If the Hatch window never opens,
   a Mac cargo verdict (cargo check + test green on the Mac checkout) is
   an accepted substitute. When a batch's Rust tree is byte-identical to
   an already cargo-gated tip (only version strings differ), the existing
   verdict covers it — verify with
   `git diff <gated-tip> <batch-tip> -- src-tauri/` first.
8. **Full npm suites OOM under multi-lane contention** — serialize via
   the build lock `~/workspace/.helix-fix-battery-bugs/build.lock` with
   `NODE_OPTIONS=--max-old-space-size=2048`. A gate script is
   regenerated from `~/workspace/.helix-bugsweep/gate-template.sh` for
   each batch; never hand-edit a staged gate script.
9. **Mac DMG is built ON the Mac** (`scripts/build-mac-dmg.sh`), never
   here. Never plain `git pull` on the Mac clone (fetch + `reset --hard`
   to the branch tip). Mac GUI proofs go through the device route, never
   `open -a` from SSH. Never launch the Titer binary with `--version`
   as a probe (it starts the full GUI and leaves it running).
10. **Version bumps touch 5 files** — `package.json`, `Cargo.toml`,
    `Cargo.lock`, `CITATION.cff`, and the What's New entry
    (`src/.../whats-new.ts`). Miss one and the version-tracking checks
    fail. `.zenodo.json` carries no version field. A release is not done
    until the in-app version matches its tag.

## The bar for a fix

- Every fix ships with a **pre-fix FAIL pin + post-fix PASS pin** in
  `tests/checks.ts` (demonstrate the failure on the old code, then the
  pass on the fix). Pins live next to the code they cover.
- **Fixes, not waivers.** If a fix fails verification, fix it; never
  waive a failing check to go green.
- Bug sweeps run continuously (cycles in
  `~/workspace/.helix-bugsweep/investigations.md`); the bug ledger
  `BUG-REPORT.md` was removed Dec 4, 2026 at 0 active (all 145 entries
  fixed; audit logs kept in `~/workspace/.helix-bugsweep/bugreport/`).
  New findings get filed in Plane, never just noted in a chat.
- **MCP is in every lane's definition of done** where a feature has an
  MCP surface. The stdio bridge never filters `tools/list` — the
  server-side allowlist is the real gate. All tools are on by default
  for Antigravity and must auto-update as tools are added.

## Releases

- Every release ships Mac + Linux + Windows. **Windows is
  download-only** (CI builds the NSIS installer), no proof gate, and
  never gates Mac. **Linux never gates Mac.** Split-ship is the rule:
  Mac + Windows first, Linux when built — and the Linux waiter starts
  IN PARALLEL with the Mac build, never serialized behind it.
- Publish from a staging dir with only real artifacts
  (`~/workspace/helix-release/publish-v1.2.py`); the channel manifest
  is written LAST. The site is built per version and deployed with the
  matching script. After publishing: the post-publish in-place install
  check on the Mac (old version → new version, in place), then close
  any Titer/Keynote windows left open on the Mac.
- Mac builds are unsigned (no Apple Developer Program). DMGs stay
  unsigned by decision.

## Feature areas (current state)

- **Parity vs Prism:** 94.5% fully covered (444 of 470). The remainder
  is tracked in Plane; parity work builds in parallel with the rest.
- **FlowJo:** opt-in module, off by default. F2a shipped 2.0.5, F2b +
  F2c shipped 2.0.6. v1 = FCS import → compensate → gate → stats →
  export, plus a FlowJo v10 workspace bridge. Clean-room: files only,
  never decompile FlowJo.
- **Marketplace / plugins:** plugins are FREE only, no paid plugins,
  no marketplace cut. Index repo: `github.com/smitpatel316/titer-marketplace`
  (public). The LabForge plugin (`titer.labforge`) is the first real
  plugin; the Titer ↔ LabForge integration shipped in 2.0.7 and the
  host multipart-fetch fix in 2.0.9.
- **Feedback:** in-app feedback auto-files Plane issues titled
  `[feedback] ...`; they are triaged into the pipeline promptly.
- **What's New dialog:** shows only entries newer than the
  previously-installed version, most recent first, capped at 3.

## Hard rules

- **Clean-room only.** Never decompile Prism, never use cracked/pirated
  source. Format work is files Prism wrote, never Prism's program.
  Boundary: `~/workspace/helix-vault/Legal/Clean-room boundary.md`.
- **Mansi's files are NEVER test material.** Public corpus only
  (`tests/testdata/`, `~/workspace/helix/test-corpus/`).
- **Never force-push main. Never `git add -A`** (`git add -u` +
  explicit files). `git stash` is SHARED across worktrees — never blind
  `git stash pop` while other lanes are alive.
- **Verify "pushed / merged / done" claims** with `git ls-remote` +
  the diff before repeating them. Subagent claims have been wrong.
- **Merge jobs check `ls-remote` immediately before pushing**; if main
  moved, redo the merge on the new tip and fully re-gate.
- **Keep it clean.** No lingering markdown, no orphaned status dumps.
  Status lives in `TRACKING.md`; evidence lives in `qa/`.
- **Mac Downloads is PROTECTED** (evidence, passport scans, financial
  statements) — never delete anything there without Smit's explicit
  file-level say-so. Same for anything outside the Helix dirs on the
  Mac.
- **Delete lane worktrees after merge** (verify HEAD is an ancestor of
  origin/main and the tree is clean first).

## Sources of truth (outside this repo, on the Hatch box)

- **Status truth:** `~/workspace/helix-vault/Plans/Implementation/TRACKING.md`
  — one row per plan/fix, updated on every landing. If it and a claim
  disagree, the file wins.
- **Bug list:** retired — `BUG-REPORT.md` removed Dec 4, 2026 at 0 active
  (all 145 entries fixed); new findings go to Plane.
- **Batch queues + gate logs:** `~/workspace/.helix-bugsweep/logs-2NN-batch/`
  (e.g. `2.0.9-queue.md`, `gate-summary.log`, `STATUS.md`).
- **Sweep log:** `~/workspace/.helix-bugsweep/investigations.md`.
- **Release tooling:** `~/workspace/helix-release/` (publish, site,
  channel); release notes: `~/workspace/.helix-v110-release/RELEASE-2.x.md`.
- **Scope:** `~/workspace/helix-vault/Plans/` (v1.0 scope frozen;
  v2 rolling backlog; v3 roadmap). **Methods:** `METHODS.md`.
  **File format:** `FILE-FORMAT.md`. **Parity proof:** `VALIDATION.md`.
  **Dev setup:** `DEV-SETUP.md` (Hatch Linux VM; re-run
  `scripts/setup-linux.sh` after every container replacement).
