# Seq 750 — root-cause analysis (plane21 lane E) — NOT a fix claim

Status: **narrowing + instrumentation only. Seq 750 is NOT fixed.**
No repeated native GUI E2E passes exist, and no post-change `.ips`
absence can be claimed. This document ranks hypotheses from the four
crash reports and the code at base `3219c06a9` (2.7.0), records the
reproduction attempts verbatim, and ships a small trace/ordering
patch whose pin proves the ordering, not the crash. Round 22
(§7) re-verifies this patch against `e5b6824b` (2.7.1), records
the sweep-134 focus bisect and four new `.ips` files, and ships
no code. Round 23 (§8) re-counts `.ips` (zero new since `034908`)
and assesses the two §7 residual candidates — both held with
reasons; no code shipped.

## 1. What the four `.ips` files prove

All four headers: `macOS 27.3 (26C62)`, app `titer`.

| File | App | Termination | Faulting frame (main thread) | Dialog evidence elsewhere |
|---|---|---|---|---|
| `titer-2026-12-16-165347.ips` | 2.6.4 | `EXC_BAD_ACCESS` SIGSEGV, `KERN_INVALID_ADDRESS at 0x10` | `WebKit::RemoteLayerTreeDrawingAreaProxyMac::didCommitLayerTree` imageOffset 11787216 | 1 tokio worker in `dialog_gate::dialog_message` → `blocking_show_with_result` → `MessageDialogResult::recv`; 1 spawned `tauri_plugin_dialog::desktop::show_message_dialog` thread parked in `rfd::message_dialog` |
| `titer-2026-12-16-215722.ips` | 2.6.5 | same SIGSEGV 0x10 | same symbol, imageOffset 11787216 | same single pair |
| `titer-2026-12-17-002525.ips` | 2.7.0 | same SIGSEGV 0x10 | same symbol, imageOffset 11787216 | **two** such workers **and two** spawned presentation threads (see H3) |
| `titer-2026-12-17-010103.ips` | 2.7.0 | `EXC_BREAKPOINT` / SIGKILL, termination `FOUNDATION` code 1 | frame 0 `<deduplicated_symbol>` (offset 1099160) inside `RemoteLayerTreeDrawingAreaProxy::commitLayerTree` (offset 11410884) | same single message-dialog pair |

Faulting-thread shape (first three, identical): frames 0–1
`didCommitLayerTree`, 2 `commitLayerTree`, 3 `didReceiveMessage`,
4–8 IPC dispatch / `WTF::RunLoop::performWork`, then
`CFRunLoop` → `HIToolbox` → `AppKit _DPSNextEvent` → `NSApplication run`
→ tao/wry `EventLoop::run` → `titer::main`. `far = 0x10`: a null `this`
plus 0x10 dereference inside WebKit's UI-process proxy. No `titer`
symbols appear above the run loop; the fault is inside OS WebKit
(`RemoteLayerTreeDrawingAreaProxyMac` is the remote-layer-tree
drawing-area proxy), not inside app code.

Equally important negatives:

- **No file-panel symbols in any thread of any crash** (no
  `NSSavePanel`/`NSOpenPanel`/`rfd::FileDialog`). The dialog parked at
  every fault is a **native message dialog**
  (`dialog_gate::dialog_message`, `src-tauri/src/dialog_gate.rs:719-745`
  at base: `gate.acquire(...)` at 730, `builder.blocking_show_with_result()`
  at 742, `gate.release_id(...)` at 743), not the export save panel.
  The lane brief's "native dialog open during Plotly SVG export"
  therefore narrows: the parked dialog is a *message* dialog; whether
  an export span was simultaneously active cannot be read from an
  `.ips` (export work runs in the web content process; the UI process
  only sees the layer-tree IPC). Only the stderr `[titer/dialog]`
  trace can prove overlap, and it is not part of these reports.
- The main thread sits in the ordinary event loop servicing IPC, not
  in an identifiable AppKit modal frame. That is consistent with a
  sheet presentation (AppKit sheet modal still pumps
  `_DPSNextEvent`) and also with the crash landing in the
  grant/presentation race window. The reports alone do not separate
  those two instants — which is exactly what the new
  `showing`/`shown` trace lines (below) bracket next time.
- `010103` is a **different termination** (`EXC_BREAKPOINT`, not
  SIGSEGV at 0x10) on the same `commitLayerTree` entry path. It may
  be a WebKit assertion trap or a watchdog kill while wedged in the
  same commit; the evidence does not justify merging it into the
  SIGSEGV claim. It is kept as same-trigger-family, separate
  failure mode.

## 2. Ranked hypotheses

### H1 — Residual ungated layer commits while a sheet is presented (strongest code-level cause)

The process gate (PR #223 per-window, then the Rust twin in
`dialog_gate.rs`, sweeps 131–133) serializes dialogs only against
**registered** render spans and other dialogs. Registered spans are
the export paths: `figure-raster/svg/pdf`
(`src/views/figures/figure-export.ts:249,454,558` at base),
`graph-toImage` (`src/views/graphs/graph-export.ts:176`),
`mcp-graph` (`src/store/mcp-export.ts:444`), `script-graph[-page]`
(`src/views/graphs/script-graph-export.ts:295,325`). Everything else
that commits WebKit layers is outside the gate:

- Live display rendering: `Plotly.react` in
  `src/views/graphs/graph-view.tsx:1525`,
  `src/views/figures/panel-plot.tsx:74`,
  `src/views/graphs/match-preview.tsx:68`,
  `src/components/sample-size-power-dialog.tsx:179` — none of these
  files imports `dialogGate` (verified by grep at base).
- Detached-div purges on unmount: `graph-view.tsx:1612,1617`,
  `panel-plot.tsx:95`, `match-preview.tsx:87,92`,
  `sample-size-power-dialog.tsx:219`, all fire-and-forget.
- Ordinary React re-renders in every window (store updates, resize,
  hover) commit layer trees continuously.

Trigger condition: any of the above commits a layer tree at the
moment a native message sheet is presenting/presented in any window
→ `didCommitLayerTree` faults. Heavy export churn in the original
repro maximizes commit rate; it does not need to be the span that
commits at the fault instant.

One concrete sub-gap this patch closes: the three offscreen
exporters ended their span with the purge still floating —
`void loadPlotly().then((Plotly) => Plotly.purge(el)); el.remove();`
in a `finally` (base: `figure-export.ts:201`,
`script-graph-export.ts:135`, `mcp-export.ts:522`). Span end (the
awaited backend `dialog_gate_end`) can therefore complete before
the purge's commits land; a dialog granted in that gap then
presents over a late commit from an export that has already
"ended". `loadPlotly()` is normally cached, so the window is
small, but it is unbounded whenever the chunk load is slow.

### H2 — Upstream WebKit bug on this OS build (strongest fault-locality evidence)

The three SIGSEGVs fault at the **identical** WebKit imageOffset
(11787216) across three app versions (2.6.4, 2.6.5, 2.7.0) on the
same OS build, `macOS 27.3 (26C62)` — a beta-channel OS. The app
binary differs between crashes; the fault offset does not. The
null-plus-0x10 dereference is inside
`RemoteLayerTreeDrawingAreaProxyMac::didCommitLayerTree`. If H1
supplies the trigger, H2 is very likely the defect that makes the
trigger fatal: a layer-tree commit arriving while the drawing area
is mid-teardown/recreation for sheet presentation dereferences a
null proxy. The app cannot patch WebKit; it can only avoid the
trigger conditions (H1) or move off the presentation mechanism
(see mitigations). This needs an upstream report with the `.ips`
files attached; it cannot be closed from this repo alone.

### H3 — `forget_window` orphan: a freed slot whose sheet is still up (explains 002525's double pair)

`002525` contains **two** tokio workers parked in
`MessageDialogResult::recv` inside `dialog_message` **and two**
spawned `show_message_dialog` presentation threads. A single
`blocking_show_with_result` accounts for one pair each, so two
message dialogs were simultaneously inside physical presentation
in 2.7.0 — after the process gate. The gate's `acquire`
(`dialog_gate.rs:381-433`) grants only at the FIFO head with
`showing.is_none()` and zero busy, under one lock; the only code
path that frees a `showing` slot without the dialog returning is
`forget_window` (`dialog_gate.rs:598-602` at base), which drops the
slot when its window is destroyed. An in-flight
`blocking_show_with_result` (parked in `recv` at line 742) cannot
be cancelled from there — the plugin thread keeps presenting — so
the next grant (dialog or picker via `pump`) can present a second
sheet over the orphaned first. This matches 002525 uniquely; the
other three crashes have single pairs, so H3 is **not required**
for them and must not be claimed as the general cause. The JS twin
(`SharedProcessGate.forgetWindow`, `src/lib/dialog-gate.ts:266+`)
has the same shape. Whether a window destruction actually preceded
002525 cannot be proven from the `.ips` (no window labels in the
stacks); the new orphan trace line marks it next time.

### H4 — Same-window exempt spans (latent, currently unreachable)

Rust `begin_wait` registers a span immediately when the showing
dialog belongs to the same window (`dialog_gate.rs:328-331`), and
JS `ctx.withRender` passes `exempt: true`
(`src/lib/dialog-gate.ts:675-676`). A span started from a dialog's
own show callback therefore runs Plotly work under its own sheet —
by design, for spans the dialog itself needs. Grep at base shows
**no caller uses `ctx.withRender`** (only the definition), so this
path is unreachable today; recorded so a future
preview-inside-dialog feature does not silently re-open seq 750.

### H5 — 010103 is a distinct failure mode (do not merge)

`EXC_BREAKPOINT`/SIGKILL (`FOUNDATION`, code 1) with frame 0 a
deduplicated WebKit symbol at offset 1099160 inside
`commitLayerTree`. Plausible readings: a WebKit `RELEASE_ASSERT`
trap in the same commit path, or an external/watchdog kill while
the main thread was wedged in commit. Either way the termination
mechanism differs from the 0x10 SIGSEGV; treat its `.ips` as a
companion report for upstream, not as a fourth instance of the
identical fault.

## 3. Reproduction attempts (verbatim outcomes)

Headless mocked-bridge first, per lane rules. The mock
(`tests/ui/tauri-internals-mock.ts:267-281`) answers
`dialog_message` from a scripted queue after an instant
acquire/release — there is no `WKWebView`, no remote layer tree,
and no AppKit sheet, so this path **cannot reach**
`didCommitLayerTree`. The existing headless spec
(`tests/ui/headless-dialogs.spec.ts`, "dialog requested during a
render span queues until the span ends") proves gate *logic*
headlessly; its own header states the native sheet leg remains
Mac-only. It was **NOT re-run** in this lane (Playwright browser
budget under a 16 GiB disk floor); the logic control was instead
exercised directly in the pin below.

GUI attempt: not driven. Accessibility trust on this host,
verbatim from a bounded Swift probe (`AXIsProcessTrusted()`):

```
false
```

(exit 0). Without AX trust the sheet cannot be driven
programmatically (same blocker recorded by `tests/plane14/crash750.ts:3-4`
for plane14). A disposable-HOME GUI run was therefore not burned:
the concrete hypotheses above all require a real presented sheet,
which is precisely what cannot be produced here. Disk also barred
builds: `df` showed 24 GiB at lane start, 20 GiB after worktree
creation (concurrent Atlas gate activity), 16 GiB at close —
above the 15 GiB STOP floor, so no Tauri build was attempted.

Pin evidence (this lane, `tests/plane21/seq750.ts`, run with the
repo tsx binary; exact gate numbers):

- Base `3219c06a9` (detached worktree, pin copied in):
  `plane21 seq750: 2 passed, 9 failed`, `BASE_EXIT=1`
  (the 2 passes are the SharedProcessGate controls).
- Head (this branch): `plane21 seq750: 11 passed, 0 failed`,
  `HEAD_EXIT=0`.
- Regression, existing pin on head:
  `tests/plane14/crash750.ts` → `13 passed, 0 failed`,
  `PLANE14_EXIT=0`.
- TypeScript: `./node_modules/.bin/tsc --noEmit -p tsconfig.json`
  on head → `TSC_EXIT=0` (via a temporary symlink to the main
  checkout's `node_modules`, removed after; main's tree untouched).
- Rust: `cargo test/check` **NOT-run** (disk floor, above).
  `rustfmt --edition 2021 --check` parsed the edited
  `dialog_gate.rs` (exit 1 is pre-existing formatting diffs at
  line 112 etc.; no diff hunk touches the new lines).
- Playwright headless-dialogs spec: **NOT-run** this lane.
- GUI/native repro: **NOT-run** (AX untrusted, above).

## 4. What shipped in this PR (narrowing, honestly labelled)

Branch `plane21/seq750`, base `3219c06a9`. Not in #309–#315
(verified per-PR file lists + #314's `src/ui/dialog.tsx` diff,
which is focus/candidate logic only; none touch
`dialog_gate.rs`, the three exporters' purge sites, or this pin).

1. **Purge awaited inside the span** in all three offscreen
   exporters (`figure-export.ts` `drawFigureImage`,
   `script-graph-export.ts`, `mcp-export.ts`): the `finally` now
   does `await loadPlotly().then(purge).catch(() => {})` before
   `el.remove()`. `Plotly.purge` returns synchronously, so awaiting
   orders the purge *call* inside the span — it does not wait for
   WebKit to process any layer-tree commits the purge set in
   motion, and the `catch` lets cleanup continue if the purge
   itself fails. Whether late commits can still land after span
   end is unverified (no GUI proof); the proven change is call
   ordering only. Success-path behavior is unchanged except
   ordering; error path is guarded exactly as the floating
   version's rejection was previously unhandled.
2. **Presentation trace bracket** in Rust `dialog_message`:
   `[titer/dialog] xwindow showing "<label>" (window=…, id=…)`
   before `blocking_show_with_result()`, and `xwindow shown …`
   after it returns — same `eprintln!` pattern as grants/releases.
   The bracket records call entry/exit: `showing` is logged before
   `blocking_show_with_result()` is entered and `shown` after it
   returns, so a pending call appears in the trace before its
   sheet is physically visible. A future crash log therefore shows
   whether a presentation call was in flight at the fault — it
   does not by itself prove sheet visibility or physical overlap
   (the H3 signature still needs GUI observation).
3. **Orphan note** in Rust `forget_window`: the freed-showing
   line now states the in-flight presentation cannot be cancelled
   and may still be on screen.
4. `tests/plane21/seq750.ts` pin (above) + this document.

No live-view gating, no exempt narrowing, no WebKit/wry change:
those are mitigations below, each needing its own proof.

## 5. Mitigation options, ranked by risk (low → high)

1. **This patch** (await export purges; bracket presentations in
   trace). Risk: minimal. Closes one proven ordering gap (H1
   sub-gap); trace lines make the next crash diagnosable. Does
   not close H1 generally.
2. **Gate the live `Plotly.react` sites** (`graph-view`,
   `panel-plot`, `match-preview`) behind `dialogGate.withRender`,
   and route unmount purges through the gate as well. Risk:
   medium. Live views would freeze-replot while any window's
   sheet is up (acceptable behind a modal sheet, but effect
   timing/cleanup flags need rework, and a span parked behind a
   dialog in a *destroyed* window must withdraw cleanly — the
   gate already handles the Rust side; needs its own pin +
   trusted-AX GUI proof).
3. **Post-span settling delay before granting a dialog** (require
   a short idle beat after the last span ends). Risk:
   low-medium. Cheap, but arbitrary, adds dialog latency, and
   still cannot stop ungated commits *during* the sheet (H1) —
   it only shrinks the grant-instant race. If adopted, the delay
   belongs inside the Rust gate, not per-caller sleeps.
4. **Replace native message sheets with in-webview dialogs** for
   non-critical prompts (`src/ui/dialog.tsx` already exists).
   Risk: medium-high. Removes the AppKit modal entirely for
   those paths, but changes focus/modality semantics app-wide
   (updater, rollback, save/discard prompts) and needs parity
   work per prompt class.
5. **Upstream route**: file the WebKit bug with all four `.ips`
   files (filing is free; do it regardless of 1–4), and evaluate
   wry/tauri upgrades or `WKWebView` configuration changes only
   against a repro. Risk: upgrade churn with no repro to verify
   against today; if H2 is the whole story, only an OS/WebKit
   fix truly closes seq 750.

## 6. What would prove a fix

Per lane standard, seq 750 may be called fixed only after:

- repeated native GUI E2E on a trusted-AX host (disposable HOME),
  driving the sheet-plus-export-overlap loop (including the
  002525 double-dialog and window-destroy variants) many times,
  with **zero new `.ips` files** in `DiagnosticReports` across the
  run, on the same OS/WebKit build that produced these crashes;
- the `[titer/dialog]` trace from those runs showing no
  overlapping in-flight show calls and no orphaned in-flight
  presentation at fault (call-bracket evidence only — sheet
  visibility itself is established by the GUI run, not the trace);
- the headless gate pins (plane21 + plane14 + headless-dialogs
  spec) green at that commit.

Until then: **seq 750 is narrowed and instrumented, not fixed.**

## 7. Round 22 addendum (plane22 lane D) — still NOT a fix

This addendum is docs-only. It re-verifies the plane21 patch
against current main `e5b6824b` (2.7.1, which merged sweep 134
via staging/2.7.1), sharpens §1–§2 with four new crash reports,
and records why no further code was taken this round. §6's
proof bar is unchanged and unmet.

### 7.1 Sweep-134 focus bisect: interaction verdict

Dialog history `3219c06a..e5b6824b` (`src/ui/dialog.tsx` only):
`af806529` added a controlled-close focus fallback (focus the
invoker synchronously after `dialog.close()` when native
restore landed on `<body>`), `236a1d04` deferred it via
`requestAnimationFrame`, then `e32f5b85` **removed it** — Atlas
bisect evidence recorded in that commit and in an in-situ
comment on main: the fallback reproduced the
`didCommitLayerTree` SIGSEGV 3/3 GUI gate runs on staging/2.7.1
(steps 13/32/62 of 102) vs 102/102 on v2.7.0 and 102/102 with
the fallback removed; rAF deferral did not cure it.

Interaction with this patch:

- **No focus-after-close was reintroduced.** On `e5b6824b`,
  `grep -n '\.focus()' src/ui/dialog.tsx` returns exactly one
  site — line 210, the unmount cleanup (§7.5). The
  controlled-close block is `dialog.close()` plus the removal
  comment, with no focus call. The other sweep-134 dialog
  changes (broader Enter-target selector in
  `shouldRunDialogDefault`; hidden/inert/aria-hidden rejection
  in `isLiveFocusCandidate`) route Enter and judge focus
  eligibility; neither focuses anything after a close.
- **Files are disjoint.** `3219c06a..e5b6824b` over this
  patch's files changes only `src/ui/dialog.tsx` (12+/1−).
  The three exporters and `dialog_gate.rs` are unchanged —
  the floating `void loadPlotly().then((Plotly) =>
  Plotly.purge(el)); el.remove();` still sits at
  `mcp-export.ts:522`, `figure-export.ts:201`,
  `script-graph-export.ts:135` on main, i.e. the sub-gap §2
  H1 closes is still open on main and this patch still
  applies at identical anchors.

### 7.2 Compose proof vs `e5b6824b` (exact, this lane)

Detached worktree at `e5b6824b`, `node_modules` symlinked from
the main checkout for the pin runs only (removed with the
worktree; main's tree untouched):

- Pin copied in pre-patch: `plane21 seq750: 2 passed,
  9 failed`, exit 1 — reproduces the plane21 base result on
  current main, so the narrowing is still missing upstream.
- `git cherry-pick --no-commit 8e285b2b`: exit 0, clean (the
  same six files, no conflicts).
- Post-cherry-pick: `tests/plane21/seq750.ts` →
  `11 passed, 0 failed`, exit 0; `tests/plane14/crash750.ts`
  → `13 passed, 0 failed`, exit 0; `tsc --noEmit` → exit 0.
- NOT-run this lane: cargo test/check (18 GiB free at every
  decision point — deferred under the lane disk rule, same as
  plane21); Playwright headless-dialogs spec; native GUI.

Verdict: the plane21 purge-await + trace narrowing **still
composes cleanly with current dialog code** and remains
correct as far as it goes. It does not address the §7.3
trigger split beyond the purge sub-gap.

### 7.3 Four new `.ips` files (2.7.1): the trigger splits

`~/Library/Logs/DiagnosticReports` now holds eight `titer`
reports. The four new ones (`ls` 2026-12-17 05:15 PST) are all
app 2.7.1, `EXC_BAD_ACCESS` SIGSEGV `KERN_INVALID_ADDRESS at
0x10`, faulting at the identical WebKit imageOffset 11787216
in `RemoteLayerTreeDrawingAreaProxyMac::didCommitLayerTree`:

| File | Parked message-dialog pair |
|---|---|
| `titer-2026-12-17-024419.ips` (02:44:19) | **none** — zero occurrences of `blocking_show` / `message_dialog` / `MessageDialog` / `show_message` in the raw report; tokio workers idle-generic |
| `titer-2026-12-17-031718.ips` (03:17:18) | single pair, indistinguishable from §1 singles |
| `titer-2026-12-17-032307.ips` (03:23:07) | single pair, same |
| `titer-2026-12-17-034908.ips` (03:49:08) | single pair, same |

No report after 034908 as of the `ls` above. Absence is
consistent with the post-removal clean gate runs but proves
nothing alone (no run manifest exists in the reports).

Hypothesis update:

- **H2 unchanged and strengthened**: seven SIGSEGVs now share
  the fault offset across four app versions (2.6.4–2.7.1) on
  macOS 27.3 (26C62). The defect is in OS WebKit; app code
  supplies trigger conditions only.
- **Triggers split into two families sharing the H2 fault.**
  T-A: layer commits while a native message sheet is parked
  (the §1 SIGSEGVs plus 031718/032307/034908). T-B: HTML
  `<dialog>` teardown/focus layer commits with **no native
  sheet required** — established for the controlled-close
  fallback by the Atlas bisect (3/3 crash, 102/102 clean
  without it, rAF no cure). `024419` is *consistent* with T-B
  (same fault, nothing parked) but a `.ips` cannot attribute
  a JS-side cause, so this lane states consistency, not
  attribution. Mapping individual new reports to individual
  gate runs is likewise not claimed.
- **H1 narrowed**: ungated commits (live `Plotly.react`,
  floating purges, ordinary re-renders) remain T-A trigger
  candidates, and the purge-await still closes its proven
  sub-gap. But §5 mitigation 2 (gate live views behind the
  parked-dialog slot) is **demoted as a general mitigation**:
  `024419` faulted with nothing parked, so parked-gating
  cannot prevent the T-B class however it is built.
- **H3 unchanged**: no new report shows the 002525 double
  pair. **H4/H5 unchanged.**

### 7.4 `dialog_gate` showing-slot lifecycle (re-read on main)

Unchanged since `3219c06a`; sharpening only:

- `acquire` grants the **slot** (FIFO head, `showing` none,
  busy 0, under one lock) and `dialog_message` presents
  *after* it returns (`blocking_show_with_result`, then
  `release_id`). `granted` ≠ sheet on screen — exactly the
  observability gap this patch's `showing`/`shown` bracket
  closes. Still absent on main.
- `release_id` frees only on id match; a stale release (the
  `forget_window` orphan returning late) logs and is ignored
  without pumping, so it cannot free a successor's slot.
  Orphan overlap therefore requires the `forget_window` path
  alone: it frees `Showing` unconditionally
  (`dialog_gate.rs:598-602` on main) while that dialog's
  `blocking_show_with_result` thread stays parked presenting,
  then `pump()` can grant/present a successor over it. The
  mechanism is intact on main; this patch only makes it
  visible in trace. The JS twin (`forgetWindow`) has the same
  shape (covered by the plane14 pin, §7.2).

### 7.5 Why no code change in round 22 (held, with reasons)

- **Unmount-path focus — flagged, not removed.** The sole
  remaining `.focus()` in `dialog.tsx` (line 210, unmount
  cleanup) is byte-identical in v2.7.0, `3219c06a`, and
  `e5b6824b`: it coexisted with the clean v2.7.0 gate and
  with the post-removal 102/102 runs, its shape differs from
  the proven T-B trigger (no preceding `dialog.close()`
  commit; the element leaves the DOM modal-open), and no
  `.ips` attributes a fault to it specifically. Removing it
  would trade a proven accessibility restore (owner renders
  null on close, e.g. RenameDialog) for an unproven crash
  gain. It is now the **first suspect site** if T-B recurs
  on 2.7.1, and the only focus-after-teardown left in the
  file — recorded here so that decision is deliberate.
- **Live-view gating — not taken.** Demoted in §7.3, medium
  risk, unprovable headless (§7.6).
- **Proof bar (§6) held.** Repeated trusted-AX GUI E2E with
  zero new `.ips` plus overlap-free `showing`/`shown` trace
  remains the only path to calling seq 750 fixed.

### 7.6 Headless repro re-verification (verbatim)

No headless path to the fault exists, re-verified this lane:

- Mock bridge (`tests/ui/tauri-internals-mock.ts:267ff` on
  `e5b6824b`): `dialog_message` is a scripted-answer queue
  behind an instant acquire/release; `grep` for `WKWebView` /
  `WebKit` / `AppKit` in the mock returns nothing. There is
  no remote layer tree to fault.
- Accessibility trust on this host, verbatim (ctypes probe
  this lane; Swift probe in §3 agrees):

```
False
```

GUI repro therefore remains **NOT-run** in round 22, exactly
as in plane21. Until then: **seq 750 is narrowed and
instrumented, not fixed.**

## 8. Round 23 addendum (plane23 lane D) — still NOT a fix

Docs-only again. Stack base is §7's tip `5634db38`
(`plane22/seq750-22`, PR #323 — still OPEN, base
`plane21/seq750`/PR #318, also OPEN; §8.5). No code was taken:
both §7 residual candidates were assessed against the "narrow
further only with code proof" bar and both are held (§8.3–§8.4).
§6's proof bar is unchanged and unmet.

### 8.1 `.ips` state: zero new since round 22 close

`ls` of `~/Library/Logs/DiagnosticReports` this lane
(2026-12-17 07:04 PST): **8 `titer` reports, newest
`titer-2026-12-17-034908.ips` (03:49)** — the same file round 22
closed on. No `titer-*.ips` exists after `034908`. (The ninth
`*.ips` in the directory,
`PrismThumbnailExtension-2026-12-17-022057.ips`, is unrelated
and pre-dates `034908`.)

Frame/dialog recount this lane (raw-text counters, all 8 files):

| File | `didCommitLayerTree` / offset 11787216 | `dialog_message` hits | `blocking_show…`+`show_message_dialog` hits |
|---|---|---|---|
| `…-165347` | present | 2 | 19 |
| `…-215722` | present | 2 | 19 |
| `…-002525` | present | 4 | 38 |
| `…-010103` | absent (separate termination, §2 H5) | 2 | 19 |
| `…-024419` | present | 0 | 0 |
| `…-031718` | present | 2 | 19 |
| `…-032307` | present | 2 | 19 |
| `…-034908` | present (`11787216` grep count 1) | 2 | 19 |

Hypothesis deltas: **none.** H2 unchanged (no new fault-offset
evidence either way). No new zero-dialog report, so the
pre-registered §7.5 condition for promoting the line-210 site
("first suspect **if T-B recurs** on 2.7.1") is not met this
round. No double-pair report since `002525`, so H3 is
unchanged. Caveat, stated plainly: absence proves nothing
alone — the reports carry no run manifest, and GUI activity
between 03:49 and this lane's `ls` is unknown. Zero-new is
consistency with the post-removal clean runs (§7.1), not proof
that any remaining site is safe.

### 8.2 Headless repro re-verification (verbatim)

Mock bridge on `e5b6824b`: `grep -c 'WKWebView\|WebKit\|AppKit'
tests/ui/tauri-internals-mock.ts` → `0`. Its `dialog_message`
case (`:267ff` on `e5b6824b`) is a scripted-answer queue behind
an instant acquire/release — no remote layer tree exists
headlessly, so this path still cannot reach
`didCommitLayerTree`. Accessibility trust on this host,
verbatim (ctypes `find_library('ApplicationServices')` →
`AXIsProcessTrusted()`, this lane; Swift probe in §3 and
round 22's probe agree):

```
AXIsProcessTrusted: False
```

GUI repro therefore remains **NOT-run** in round 23. No GUI
burn was spent this lane.

### 8.3 Candidate 1 — unmount-cleanup focus (`dialog.tsx:210`): held

The sole remaining `.focus()` on `e5b6824b`
(`src/ui/dialog.tsx:210`; `:199` on this stack's older tree —
line content byte-identical, this lane verified; the
main↔stack delta in this file is sweep 134's 12+/1− elsewhere).
Options assessed:

- **Remove the focus.** Proven accessibility cost, unproven
  crash gain. The in-situ comment (`dialog.tsx:202-205` on
  main) records why it exists: a dialog unmounted while open
  (owner renders null on close, e.g. `RenameDialog`) never
  gets `dialog.close()`, the element leaves the DOM
  modal-open, and focus falls to `<body>`; this restores it.
  Its shape differs from the proven T-B trigger (no preceding
  `dialog.close()` commit), it coexisted with the clean
  v2.7.0 gate and the post-removal 102/102 runs (§7.1/§7.5),
  and no `.ips` since `034908` faults with it in place (§8.1 —
  consistency, not exoneration).
- **`dialog.close()` then focus in cleanup.** Rejected
  outright: it replicates the proven T-B shape (close commit
  + synchronous focus; 3/3 GUI crashes in §7.1). This is
  exactly the focus-after-close vector this lane was told not
  to reintroduce.
- **Deferred or body-gated focus** (rAF/microtask/timeout,
  optionally only when `document.activeElement` is `<body>`).
  Still a post-teardown focus in the same family; rAF
  deferral did not cure the controlled-close trigger (§7.1);
  no headless observable can prove the deferred instant is
  commit-safe; and a deferred restore can race intervening
  user focus moves. Unproven benefit against a real (if
  small) focus-steal risk.
- **Keep, with the §7.5 pre-registered trigger.** The
  recurrence condition was not met in round 23 (§8.1).

Verdict: no accessibility-safe alternative is provable from
code alone — every variant trades a proven a11y restore for
an unproven crash gain, and one variant is affirmatively the
proven vector. **Held.** (`dialog.tsx` is absent from the
staging/2.7.2 diff, verified this lane; proof, not staging,
is the blocker.)

### 8.4 Candidate 2 — `forget_window` orphan sequencing: held

Mechanism on main, re-read this lane: `forget_window` frees
the showing slot unconditionally
(`dialog_gate.rs:598-602`; trace line `:600`), then `pump()`
can grant and present a successor while the orphaned
`blocking_show_with_result` thread may still be presenting
the destroyed window's sheet — the §2 H3 double-present,
seen only in `002525` (§8.1 recount: every later report is a
single pair or, for `024419`, zero pairs). The existing
release path is already orphan-safe in one direction:
`release_id` (`:436-455`) is id-matched, and a late orphan
release logs and is ignored without pumping, so it cannot
free a successor's slot.

Fix shape considered: retain the slot as orphaned (suppress
`pump()` grants) until the orphan's own `release_id(id)`
returns, which then frees and pumps cleanly. Its failure
mode is the mirror image: if the orphaned sheet — attached
to a destroyed window — is no longer dismissable and
`blocking_show_with_result` never returns, the retained slot
wedges every later dialog and picker process-wide. Which
side of that tradeoff is real is not decidable headlessly:
the mock has no AppKit sheet (§8.2), and the `.ips` stacks
show the orphan thread parked, not its future.

The JS twin (`SharedProcessGate.forgetWindow`,
`src/lib/dialog-gate.ts:270-297`, showing free `:289-292`)
has the same shape, but `git grep forgetWindow` on
`e5b6824b` finds **no production `src` caller** — only the
mock bridge export and tests. Both `.ips` presentation
pairs are Rust `dialog_message` threads. A JS-only change
would alter headless/mock semantics without touching the
mechanism in any crash report; rejected as theatre.

Blockers to shipping either variant this round (each alone
sufficient): (1) a Rust pin (`tests/plane23/seq750.ts` is
the JS-side shell; the slot-retention assert belongs in
`dialog_gate.rs` tests) run FAIL-base/PASS-head needs cargo,
and the lane disk rule bars cargo below 20 GiB free — `df`
read 17 GiB at lane start and 17 GiB again at this writing,
so cargo was **NOT-run**; (2) the wedge-vs-overlap tradeoff
needs the §6 trusted-AX GUI proof, including a
window-destroyed-during-sheet variant showing the orphan
returns and nothing wedges with the slot retained (AX probe
`False`, §8.2); (3) staging: `dialog_gate.rs` *is* in the
staging/2.7.2 diff, but this lane verified its staging hunks
are exactly #318's (forget-trace wording at `:597-606` on
the stack tree, plus the `showing`/`shown` bracket at
`:742ff`) — a future hunk composes textually on #318, so
compose is not the blocker; proof is.

Verdict: **held**, with the proof requirements above recorded
for the round that has ≥20 GiB free and a trusted host.

### 8.5 Stack, staging, and review state (this lane)

- PR #318 (`plane21/seq750` → `main`) and PR #323
  (`plane22/seq750-22` → `plane21/seq750`) are both still
  OPEN. This lane verified both tips are ancestors of
  `origin/staging/2.7.2` (`merge-base --is-ancestor`: YES/YES)
  — their content already sits in staging via branch merges
  while the PRs remain open against main-line bases. This
  addendum stacks on #323, the smallest still-open base
  carrying §7. Staging files were not touched.
- CodeRabbit on #318 and #323, read this lane: on each PR the
  only `coderabbitai` comment is the rate-limit notice
  ("Review limit reached"); review lists are empty (0/0). No
  actionable findings existed to address. (Retrieval this
  lane used the `repos/…/pulls/…/reviews` API, which takes no
  `--repo` flag; PR reads used `--repo smitpatel316/Titer`.)
- NOT-run this lane, honestly: cargo test/check (disk rule,
  §8.4); Playwright headless specs and `tsc` (docs-only diff,
  no code touched); native GUI (§8.2). No run manifest for
  the 03:49→07:04 window exists, so §8.1's zero-new claim is
  bounded accordingly.

Until then: **seq 750 is narrowed and instrumented, not
fixed.**
