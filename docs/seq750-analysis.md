# Seq 750 — root-cause analysis (plane21 lane E) — NOT a fix claim

Status: **narrowing + instrumentation only. Seq 750 is NOT fixed.**
No repeated native GUI E2E passes exist, and no post-change `.ips`
absence can be claimed. This document ranks hypotheses from the four
crash reports and the code at base `3219c06a9` (2.7.0), records the
reproduction attempts verbatim, and ships a small trace/ordering
patch whose pin proves the ordering, not the crash.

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
