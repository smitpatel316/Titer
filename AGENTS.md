# AGENTS.md — Titer repo (minimal)

Titer — free, open-source (GPL-3.0-or-later), local-only alternative to GraphPad Prism.
Tauri 2 desktop app: React + TypeScript frontend, R via webR for statistics,
Rust shell. `main` is the releasable line — every release is Mac + Linux + Windows.

See the [development guide](DEVELOPMENT.md) for the setup, verification, and
landing workflow.

## Working model

Fixes and features land in batches. One staging branch, one full gate on the
staging tip, then one merge, one tag, one release. A lane that introduces a
regression does not merge. Never waive a red gate.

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
