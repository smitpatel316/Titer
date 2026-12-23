# AGENTS.md — Titer repo (minimal)

Titer — free, open-source (GPL-3.0-or-later), local-only alternative to GraphPad Prism.
Tauri 2 desktop app: React + TypeScript frontend, R via webR for statistics,
Rust shell. `main` is the releasable line — every release is Mac + Linux + Windows.

See the [development guide](DEVELOPMENT.md) for the setup, verification, and
landing workflow.

## Working model

Fixes and features land in batches. Targeted tests per change (the
specific UI/feature test plus relevant unit/pins, fast); ONE full
E2E run per release at cut on the staging tip, then one merge, one
tag, one release. Fewer, bigger releases. A lane that introduces a
regression does not merge. Never waive a red gate. See docs/gate.md.

## The bar

Fixes, not waivers. If a fix fails verification, fix it; never waive a
failing check to go green.

MCP is in every lane's definition of done where a feature has an MCP surface.

## Releases

Every release ships Mac + Linux + Windows. Windows is download-only, no proof
gate, and never gates Mac. Linux never gates Mac.

## Hard rules

- Clean-room only. Never decompile Prism, never use cracked/pirated source.
- Mansi's files are NEVER test material. Public corpus only.
- Mac Downloads is PROTECTED — never delete anything there without Smit's
  explicit file-level say-so.
- Never force-push main. Never `git add -A`.
- Delete lane worktrees after merge (verify HEAD is an ancestor of
  origin/main and the tree is clean first).

## Versioning (adopted Dec 14, 2026)

Semver tiers: minor (2.1.0, 2.2.0…) for user-visible capability or a
headline performance jump; patch (2.1.1…) for sweep fixes, stability
and small performance work; major (3.0.0) only for a breaking change
(file-format break, dropped platform, collaboration launch). The
channel build number keeps incrementing monotonically regardless of
the version label; the updater compares the version string. No
retroactive renumbering. The minor-vs-patch call is made at batch
freeze.

## Automated E2E first (Smit, Dec 16, 2026)

Most gating is automated end-to-end tests in a framework — one command
(`npm run test:e2e:headless`), mocked app/bridge, no Mac or agent manual
testing; Mac proof only for native-only legs (DMG, in-place update, real
dialogs, coalition — full checklist in `docs/headless-e2e.md`). Every bug
fix and feature ships new unit + E2E tests as part of the code; a lane PR
without tests is incomplete. Coverage (TS + Rust separately) is measured
and ratcheted — it never drops release over release.

## Mac gate etiquette (Smit, Dec 14, 2026)

The Mac is Smit's machine first, a gate runner second:

- Heavy suites (npm checks, Playwright, cargo) run backgrounded and
  niced (`nice -n 10`), never at full priority against his session.
- GUI proof (E2E/MCP, updater, screenshots) runs in a separate Space
  with a disposable HOME, window minimized/hidden (`open -g -j`),
  batched into short windows, and closed immediately when done.
- Prune disk before gate runs: delete finished lane worktrees/targets
  first (verify HEAD ancestor of origin/main + clean tree; never the
  protected dirs above), so builds don't fill the disk mid-gate.
