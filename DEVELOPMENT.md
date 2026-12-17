# Titer development guide

Use this guide to take a Titer change from an issue to GitHub `main`. Read
[AGENTS.md](AGENTS.md) for repository rules. Hatch setup is covered in §2 below and
verification in §4. Use the checked-out scripts and workflows for commands, the GitHub
ref for commit state, and the active Hatch queue for batch status.

## 1. Scope the change

- Check the [GitHub issues](https://github.com/smitpatel316/Titer/issues) for related
  work. If you have Hatch access, check Plane and
  `~/workspace/helix-vault/Plans/Implementation/TRACKING.md` before starting. File new
  bug-sweep findings in Plane. Public contributors can use GitHub issues as described in
  [SUPPORT.md](SUPPORT.md).
- Record the issue ID, reproduction, expected behavior, platforms, and affected entry
  points. Check whether the change reaches existing project files, a native command, the
  converter, an MCP tool, or a workflow. If you are assigned a batch lane, get its base SHA
  and staging branch from the active queue before creating the worktree.
- Use public fixtures from [`tests/testdata/`](tests/testdata/) or the public Hatch
  `test-corpus/`, or make a minimal synthetic fixture. Never use Mansi’s files. For Prism
  and FlowJo compatibility, study public documentation and files the applications wrote.
  Keep proprietary application binaries, decompilation, and cracked or pirated source
  outside the work. Hatch contributors can consult
  `~/workspace/helix-vault/Legal/Clean-room boundary.md`.

## 2. Set up an isolated checkout

Use Node.js 24 or newer, npm, stable Rust via rustup, Git, Bash, Python 3, and `curl`. On
macOS, install the Xcode Command Line Tools with `xcode-select --install` if needed. On
supported Debian or Ubuntu environments, run `sudo bash scripts/setup-linux.sh` on a fresh
box and after every Hatch container replacement. See [`scripts/setup-linux.sh`](scripts/setup-linux.sh) for
`APT_UPDATE=1`, package locks, and GUI dependencies. For Windows packaging, follow the
toolchain and webR preparation in the [Release workflow](.github/workflows/release.yml).

These commands start from the canonical GitHub repository. In an existing checkout, start
with `git worktree list` and `git fetch origin main`. For assigned batch work, substitute
the coordinator’s base for `origin/main`.

```sh
git clone https://github.com/smitpatel316/Titer.git
cd Titer
git fetch origin main
git worktree add -b fix/issue-short-description ../titer-issue origin/main
cd ../titer-issue
npm ci
./scripts/build-webr-repo.sh
```

The webR script builds the top-level `webr-repo/` from the
[pinned manifest](scripts/webr-repo-manifest.json). Some package-dependent, parity, and
numeric reference cases skip when that directory is absent. Check that
`webr-repo/MANIFEST.json` exists and inspect test output for missing-repo skips before
reporting coverage. Keep generated packages, binaries, test outputs, and diagnostic
artifacts out of the commit.

On Hatch, use a lane-specific `TMPDIR` under `~/workspace`. Do not put a worktree or build
scratch space in `/tmp`. For a standard lane with compatible dependencies, use the shared
installs in place of `npm ci` and the webR build. Use a lane-local install if a dependency
lockfile changes. The `check/e2e-conversion` lane always uses its own `npm ci`. If the lane
changes the webR package manifest or builder, build its package repo locally before
validating it.

```sh
export PATH="$HOME/.cargo/bin:$PATH"
export TMPDIR="$HOME/workspace/titer-issue-tmp"
mkdir -p "$TMPDIR"
ln -s "$HOME/workspace/helix/node_modules" node_modules
ln -s "$HOME/workspace/helix/webr-repo" webr-repo
```

Use `npm run web` for browser-only renderer development. Use `npm run dev` for the Tauri
app, including native menus, dialogs, and IPC. The [Rust build script](src-tauri/build.rs)
stages the stdio sidecar when needed. On Hatch, coordinate a heavy-build window before
running commands that compile Rust, including Tauri commands. `git stash` is shared across
worktrees. Keep any existing changes in their own checkout and avoid popping a stash from
another lane.

## 3. Find the relevant code and verify each entry point

Titer’s React and TypeScript renderer uses Plotly for graphs. A Tauri Rust shell provides
native commands, and the engine runs R through webR. Most changes start in one of these
areas.

| Area | Start here | Evidence to collect |
| --- | --- | --- |
| Analysis, parameters, or graphs | [`src/stats/`](src/stats/), [`src/views/analyses/`](src/views/analyses/), [`src/views/graphs/`](src/views/graphs/), [`src/lib/param-choices.ts`](src/lib/param-choices.ts) | Numeric or graph reference results, edge cases, and parity evidence. Check how the renderer, stored parameters, and MCP reach the same operation. |
| State, persistence, or import/export | [`src/store/`](src/store/), [`src/lib/project-file.ts`](src/lib/project-file.ts), the Prism/PZFX readers and writers in [`src/lib/`](src/lib/), [`converter/`](converter/) | Open a public fixture, exercise the change, save and reopen. Check preserved data and settings, older files, malformed input, and the converter when it shares the code. |
| Native menus, dialogs, commands, or packaging | [`src/menus.ts`](src/menus.ts), [`src-tauri/src/`](src-tauri/src/), [`tauri.conf.json`](src-tauri/tauri.conf.json), [`capabilities/`](src-tauri/capabilities/) | Cargo verdict and, for user-facing behavior, a native run on the affected platform. Check platform conditionals and Tauri permissions. |
| MCP | [`src-tauri/src/mcp.rs`](src-tauri/src/mcp.rs), [`src/store/mcp-dispatch.ts`](src/store/mcp-dispatch.ts), [`src-tauri/mcp-bridge/`](src-tauri/mcp-bridge/) | Tool discovery and invocation over the affected transport, schema validation, allowlist behavior, and state or output read-back. See the server ([`src-tauri/src/mcp.rs`](src-tauri/src/mcp.rs)) and the bridge ([`src-tauri/mcp-bridge/src/main.rs`](src-tauri/mcp-bridge/src/main.rs)). |
| Flow cytometry and FlowJo | [`src/flow/`](src/flow/), `src-tauri/src/flow*.rs`, the workspace writer ([`src/flow/workspace.ts`](src/flow/workspace.ts)) | Use public or synthetic FCS/workspace fixtures. Check the opt-in path, stored gates or transforms, and the import/export path you touched. |
| Workflows, plugins, or marketplace | [`src/workflows/`](src/workflows/), [`src/plugins/`](src/plugins/), [`src/marketplace/`](src/marketplace/) | Exercise saved workflows or plugin fixtures, permissions and isolation when affected, and the normal install or execution route. See the [example plugin](src/plugins/examples/hello-analysis/). |
| Connected services | [`broker/`](broker/), [`feedback-server/`](feedback-server/), Box integration ([`src-tauri/src/cloud_box.rs`](src-tauri/src/cloud_box.rs)), AI Chat ([`src/components/ai-chat-panel.tsx`](src/components/ai-chat-panel.tsx)) | Use a local fixture or test service and check failure behavior through the app. Keep credentials, tokens, and private data out of fixtures and logs. |

For changes that affect computed results, document the expected values, their source, and
the comparison tolerance. See the reference pins in [`tests/checks.ts`](tests/checks.ts) and [`tests/reference.json`](tests/reference.json).
For persistence changes, consult [`src/lib/project-file.ts`](src/lib/project-file.ts) and check rereads where
data was originally written by an older version.

If you change save prompts or file format choices, review the
[open-format rule](src/lib/prism-nudge.ts) and preserve the user’s ability to choose
the format directly.

MCP coverage is part of the definition of done when a feature has an MCP surface. Keep the
registered tool, argument schema, dispatch, server allowlist, and coverage checks aligned.
If analysis parameters change, review
[`analysis-params-schema.json`](src-tauri/src/analysis-params-schema.json) and its
[generator](scripts/generate-analysis-params-schema.py). The server applies the allowlist.
The stdio bridge passes through `tools/list`. Antigravity’s default coverage includes all
tools and must pick up new tools automatically.

## 4. Test the lane

For a bug fix, add a regression check in the relevant section of
[`tests/checks.ts`](tests/checks.ts). Run the check against the old implementation first and
record the expected failure. Apply the fix, rerun the same check, and record the pass.
Confirm the filter selected the intended check. A filter that matches zero checks exits
successfully.

```sh
CHECK='unique substring of the new check name' node --import tsx tests/checks.ts
npm run check
npm run gate:scope -- --list
npm run gate:scope -- types checks
```

Unset `CHECK` for unfiltered runs. The scoped runner is useful for iteration. Select legs
that cover the code you changed and run the required full batch gate on the integrated
candidate.

| What changed | Useful verification |
| --- | --- |
| TypeScript or shared behavior | `npm run check` and `npm test`. The root [`package.json`](package.json) is the current suite inventory, including workflow, converter and updater tests. |
| Numeric results, algorithms, or plots | `npm run gate:scope -- reference parity packages sample-size`. For an intentional change, review the numeric diff and independently check expected values before running `node --import tsx tests/reference.ts --update` with the bundled webR repo present. Rerun the reference leg after reviewing the updated [`tests/reference.json`](tests/reference.json). |
| File formats or converter | `npm run gate:scope -- prism prism-regen prism-write pzfx-write converter`. Use the [conversion E2E suite](e2e/mcp/) when the desktop/MCP round trip changes. For standalone converter development, use `npm --prefix converter ci` and `npm --prefix converter test`. |
| Renderer interactions | `npx playwright install --only-shell chromium`, then `npm run test:e2e:headless` (mocked-bridge batch) or `npm run test:ui` (whole suite); see [headless E2E](docs/headless-e2e.md) — every fix/feature ships unit + E2E tests, Mac proof is native-only. Use `--with-deps` on Linux if needed. Playwright starts Vite and writes failure traces and screenshots to `test-results/`. |
| Rust or the bridge | Run Cargo checks and tests with the committed lockfiles. If the bridge changes, test its standalone crate and the affected server/bridge operation. Use the Hatch wrapper below on Hatch. |
| MCP tools or dispatch | `npm run gate:scope -- mcp-coverage checks`, plus live `tools/list` and tool calls on a disposable app profile. Check allowlisted and denied behavior when authorization changes. Follow the [conversion E2E setup](e2e/mcp/) or [bridge smoke script](scripts/smoke-test-bridge.py) for the applicable route. |

On a Mac or another native development machine outside Hatch, use these from the repository
root. Run the first two for the app crate and the third when working on the bridge.

```sh
cargo check --locked --tests --manifest-path src-tauri/Cargo.toml
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo test --locked --manifest-path src-tauri/mcp-bridge/Cargo.toml
```

On Hatch, send every Cargo run through the shared heavy-build claim. A window needs at least
3 GB of available memory and no more than two `rustc` processes. Use the wrapper for the
crate and arguments you need. The scoped runner’s native lock is not the Hatch claim.

```sh
pgrep -c 'rustc --crate-nam[e]'
CLAIM_OWNER=titer-issue ~/workspace/claim-cargo-run.sh "$PWD/src-tauri" check --locked --tests
CLAIM_OWNER=titer-issue ~/workspace/claim-cargo-run.sh "$PWD/src-tauri" test --locked
```

Serialize full npm suites on Hatch with `~/workspace/.helix-fix-battery-bugs/build.lock` and
`NODE_OPTIONS=--max-old-space-size=2048`. Use the coordinator’s generated gate for the
batch. If a Hatch Cargo window never opens, a passing Mac `cargo check` and `cargo test` on
the candidate are accepted. If reusing a prior Cargo verdict, inspect
`git diff <gated-tip> <batch-tip> -- src-tauri/` and verify only release version strings
differ, if anything. Record the source SHA and verdict.

### Native GUI proof

- For Linux GUI proof, use `npm run build:linux` in the coordinated build window. It
  prepares webR and the sidecar before Tauri embeds the renderer. A plain Cargo release
  build can launch a black webview. Record the binary path, size, and SHA-256 and verify
  them before launch. The native display needs an Xvfb session with a window manager and
  a D-Bus session on Hatch.
- On macOS, use the device route for GUI proofs on Smit’s Mac. Keep testing in the
  background and stop if Smit starts using the device. On a dedicated clean Mac build
  checkout, fetch and sync to the exact candidate. Follow the Mac build runbook and avoid
  `git pull`, SSH `open -a`, and using the app’s `--version` as a probe.
- Use a disposable profile, a public fixture, and a bounded readiness check. Record the
  commit, platform, binary identity, steps, and observed result. For native file changes,
  open, act, save, and reopen. Keep native proof separate from browser-only test results.

## 5. Land the change

### Public pull request

Push the topic branch to your fork and open a PR against
[`smitpatel316/Titer:main`](https://github.com/smitpatel316/Titer/pulls). If a maintainer
has assigned your work to an active batch, use its integration target and provide the lane
SHA for the coordinator to merge. Include the issue ID, user-visible behavior,
implementation scope, tests and results, regression evidence, and any checks or platforms
still pending.

From the topic worktree, substitute your changed paths, commit subject, and fork URL in this
example. Add the `fork` remote once per clone. The repo forbids `git add -A` and
force-pushing `main`.

```sh
git status --short
git diff --check
git add -- path/to/changed-file path/to/test-file
git diff --cached --check
git diff --cached
git commit -m "Fix issue-short-description"
git remote add fork https://github.com/YOUR-USERNAME/Titer.git
git push -u fork HEAD
```

GitHub [UI smoke](.github/workflows/ui-smoke.yml) runs on PRs and pushes to `main`.
[CodeQL](.github/workflows/codeql.yml) runs on PRs targeting `main`, on `main` pushes, and
on a schedule. The batch gate runs separately from those workflows. Review the actual jobs
associated with your PR or candidate SHA before reporting their results.

### Coordinated batch

1. Hand off the lane SHA, issue ID, diff summary, and evidence to the coordinator. Keep
   cross-lane dependencies visible. On Hatch, the active batch queue and logs are under
   `~/workspace/.helix-bugsweep/logs-2NN-batch/`, with the version in the directory name.
   The tracking file is `~/workspace/helix-vault/Plans/Implementation/TRACKING.md`.
2. Integrate the accepted lanes into the assigned `check/…-batch…` staging branch. The
   coordinator generates the batch gate from `~/workspace/.helix-bugsweep/gate-template.sh`.
   Run that gate under the shared lock on the exact staging tip. Track the verdict by SHA
   and retain the gate log. If a lane causes a failure, fix it or drop it and rerun the gate
   on the resulting candidate. Keep `main` releasable.
3. Immediately before pushing the reviewed, gated integration, run
   `git ls-remote origin refs/heads/main` and compare the result with the main SHA used for
   integration. If it moved, rebuild the integration on the new tip and run the full gate
   again. Push without force. A local PASS or a push command’s success alone is insufficient
   evidence that the intended change reached GitHub.
4. After landing, fetch `origin/main`, check the remote SHA and landed diff, and update
   `TRACKING.md` for the affected plans or fixes. Put proof with the lane’s QA evidence and
   keep temporary logs, screenshots, and private material out of Git. Atlas files new
   findings in Plane. Remove the lane worktree after verifying its HEAD
   is an ancestor of `origin/main` and its working tree is clean. If the change was
   squashed, verify the landed diff and coordinate cleanup for the original lane separately.

```sh
git ls-remote origin refs/heads/main
git fetch origin main
git show --stat origin/main
git merge-base --is-ancestor HEAD origin/main
git status --short
```

On an advanced `main`, look up the landed commit and inspect its patch with
`git show <landed-sha>`. Check ancestry from the lane worktree, then remove that worktree
from a different checkout after review.

## 6. Release handoff

Versioning follows semver tiers (adopted Dec 14, 2026): minor for
user-visible capability or headline performance, patch for sweep /
stability / small performance, major only for breaking changes. The
channel build number increments monotonically; the updater compares
the version string.

The release coordinator cuts the tag from the verified `main` commit. For a version bump,
update [`package.json`](package.json), [`src-tauri/Cargo.toml`](src-tauri/Cargo.toml),
[`src-tauri/Cargo.lock`](src-tauri/Cargo.lock), [`CITATION.cff`](CITATION.cff), and
[`src/lib/whats-new.ts`](src/lib/whats-new.ts). Check the What’s New version pins in
`tests/checks.ts`. `.zenodo.json` has no version field. Verify the Git tag and in-app
version agree.

- Build the shippable unsigned macOS DMG on the Mac with
  [`scripts/build-mac-dmg.sh`](scripts/build-mac-dmg.sh). Install the Rust target for the
  architecture you are building. The script accepts `aarch64` or `x86_64` and builds both by
  default. The [Release workflow](.github/workflows/release.yml) runs on `v*` tags or manual
  dispatch and checks builds. It retains the Windows NSIS installer as a workflow artifact.
  Windows is download-only and has no proof gate.
- Start the Linux build waiter in parallel with the Mac build. Use
  [`scripts/build-linux-appimage.sh`](scripts/build-linux-appimage.sh) for the Linux release
  artifact. Follow the split-ship sequence from `AGENTS.md` with Mac and Windows first and
  Linux when ready. Windows and Linux build failures do not gate Mac.
- Publish from the release staging directory with verified artifacts using the Hatch
  coordinator’s `~/workspace/helix-release/` tooling. The publishing script writes the
  channel manifest last. Deploy the corresponding version of the site, verify the published
  downloads, and check an in-place upgrade from the prior Mac version. Close the Titer and
  Keynote windows opened for release proof. Mac Downloads and paths outside the project
  directories require explicit file-level permission before deleting anything.
