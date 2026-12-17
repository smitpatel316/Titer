# Seq 750 — Round 25 addendum (plane25 lane D) — NOT a fix

Status: **still narrowed and instrumented, still NOT fixed.**
Base `origin/main` `312730da` (2.7.3), re-fetched this lane.
Prior record: `docs/seq750-analysis.md` §1–§8 on main
(669 lines, ends at §8 — §8 landed via PR #332 merge
`356d93c9` into staging/2.7.3, plus CR qualification
`09e3a534`); round 24 lives in frozen PR #343
(`plane24/seq750-24`, head `f7677ec1`, untouched).
This file is standalone — deliberately not an append to
`seq750-analysis.md` — so it cannot collide with #343's
R24 addendum while the frozen snapshot drains. If Atlas
folds rounds into the one document, order is §8 (on
main), then R24 as §9, then this addendum as §10. §6's
proof bar is unchanged and unmet (§R25.7). No code was
taken: both held candidates were re-assessed on 2.7.3
and both remain held (§R25.4–§R25.5), and the fresh-angle
search on current main found no further headless-provable
narrowing (§R25.6).

## R25.1 `.ips` state: still zero new titer reports since `034908`

`ls` of `~/Library/Logs/DiagnosticReports` this lane
(2026-12-17 11:21 PST): **8 `titer` reports, newest
`titer-2026-12-17-034908.ips` (03:49)** — identical to
rounds 23 (§8.1) and 24 (R24.1, 08:58). No `titer-*.ips`
exists after `034908`. The directory now holds 17
`*.ips` in total; the 9 non-titer files are
`PrismThumbnailExtension-*` (newest 09:02), unrelated
to this app.

Recount this lane (raw-text occurrence counters,
`grep -o <term> <file> | wc -l`, summed where stated;
method recorded so the numbers reproduce):

| File | `didCommitLayerTree` offset 11787216 hits | `dialog_message` hits | `blocking_show` + `show_message_dialog` hits |
|---|---|---|---|
| `…-165347` | 1 | 2 | 10 + 9 = 19 |
| `…-215722` | 1 | 2 | 10 + 9 = 19 |
| `…-002525` | 1 | 4 | 20 + 18 = 38 |
| `…-010103` | 0 | 2 | 10 + 9 = 19 |
| `…-024419` | 1 | 0 | 0 + 0 = 0 |
| `…-031718` | 1 | 2 | 10 + 9 = 19 |
| `…-032307` | 1 | 2 | 10 + 9 = 19 |
| `…-034908` | 1 | 2 | 10 + 9 = 19 |

Every row matches §8.1/R24.1 exactly. Hypothesis deltas:
**none.** H2 unchanged (seven of the eight files share
the fault offset; `010103` differs — see the analysis
table; no new evidence either way). The §7.5
pre-registered condition for promoting the line-210
site ("first suspect **if T-B recurs** on 2.7.1") is
still not met: no new zero-dialog report exists —
`024419` remains the only zero-pair file. H3 unchanged
(no double-pair report since `002525`). Caveat carried
from §8.1/R24.1, stated plainly: the reports carry no
run manifest and GUI activity between 03:49 and this
lane's `ls` is unknown, so zero-new is consistency with
the post-removal clean runs (§7.1), not proof that any
remaining site is safe.

## R25.2 New since R24: §8 is ON main (2.7.3); code is byte-still

- §8 (PR #332, tip `ca04f14b`) reached main through
  staging/2.7.3 (`356d93c9` "Merge PR #332 into
  staging/2.7.3", then `312730da` merge to main).
  Main's `docs/seq750-analysis.md` is now 669 lines
  ending at §8.5. R24's standalone-file caution is
  superseded for §8; this R25 file stays standalone
  only to avoid colliding with frozen #343.
- CR commit `09e3a534` ("limit purge claim to call
  ordering, trace claim to call bracket") is on main:
  `Plotly.purge` is synchronous, so the awaited purge
  orders the *call* inside the span without waiting
  for WebKit layer commits (late-commit risk retained
  as unverified); `showing`/`shown` bracket the
  `blocking_show_with_result()` call, not physical
  sheet visibility/overlap. §6's criterion carries the
  same qualification. R24's looser purge/trace wording
  is superseded by this.
- Code drift since the R24 base (`28e12d3c`, 2.7.2) is
  **empty** over all seq750-relevant files this lane:
  `git log --oneline 28e12d3c..origin/main` over
  `src/ui/dialog.tsx`, `src-tauri/src/dialog_gate.rs`,
  `src/lib/dialog-gate.ts`, `src/views/figures/figure-export.ts`,
  `src/views/graphs/script-graph-export.ts`,
  `src/store/mcp-export.ts`, `src/views/figures/panel-plot.tsx`,
  and `src/views/graphs/graph-view.tsx` printed nothing.
  `dialog_gate.rs` was last touched by `8e285b2b` (the
  #318 patch); `dialog.tsx` log `e5b6824b..origin/main`
  is empty. So §8.3/§8.4/R24.4/R24.5 analyses carry at
  identical lines on 2.7.3.

This section records landing only. Landing §8 or the
narrowing is not new crash-safety evidence: no
post-landing GUI run manifest exists (§R25.1 caveat
applies unchanged).

## R25.3 Headless repro + AX trust (verbatim, this lane)

- Mock bridge, on main: `git grep -c -E "WKWebView|WebKit|AppKit"
  origin/main -- tests/ui/tauri-internals-mock.ts` → no
  output, exit 1 (**0 matches**). `dialog_message`
  remains a scripted-answer queue — no remote layer
  tree exists headlessly, so this path still cannot
  reach `didCommitLayerTree`. (File read-only this
  lane; Lane E owns it.)
- Accessibility trust, Swift probe this lane (bounded,
  no prompt; first spelling failed to compile on the
  dictionary literal, fixed form below is the verbatim
  run):

```
AXIsProcessTrusted() = false
AXIsProcessTrustedWithOptions(prompt:false) = false
```

- Corroboration, ctypes probe this lane
  (`find_library('ApplicationServices')`):

```
AXIsProcessTrusted: False
```

AX is **false on both routes**, so per lane rule no GUI
time was burned: no disposable HOME was created, no
app process was launched, and `mcp/discovery.json` was
untouched by this lane. GUI repro remains **NOT-run**
in round 25.

## R25.4 Candidate 1 — unmount-cleanup focus (`dialog.tsx:210`): still held

Re-verified on `312730da` this lane. The sole `.focus()`
in `src/ui/dialog.tsx` is still line 210:

```ts
if (isOpenRef.current && target instanceof HTMLElement) target.focus();
```

inside the unmount cleanup (`:204-215`), with its
rationale comment at `:201-203`. The controlled-close
block (`:189-198`) is `dialog.close()` (`:190`,
"restores focus to the invoker natively") plus the
sweep-134 removal comment (`:192-197`); no focus
follows it. The file is byte-unchanged since
`e5b6824b` (§R25.2), so §8.3/R24.4's option assessment
carries without modification:

- **Remove the focus** — proven accessibility cost,
  unproven crash gain; shape differs from the proven
  T-B trigger (no preceding `dialog.close()` commit;
  gated on `isOpenRef`).
- **`dialog.close()` then focus in cleanup** — rejected
  outright: it replicates the proven T-B shape (3/3 GUI
  crashes, §7.1). Focus-after-close is never
  reintroduced.
- **Deferred/body-gated focus** — same post-teardown
  family; rAF deferral did not cure the controlled-close
  trigger (§7.1); no headless observable proves a
  deferred instant commit-safe; deferred restore can
  race user focus moves.
- **Keep, with the §7.5 pre-registered trigger** —
  recurrence condition still unmet (§R25.1).

Verdict: **held**, same as §8.3/R24.4.

## R25.5 Candidate 2 — `forget_window` orphan sequencing: still held

Mechanism re-read on main this lane (shape unchanged
from §7.4/§8.4/R24.5): `forget_window`
(`dialog_gate.rs:550`) frees the destroyed window's
`showing` slot unconditionally (`:598-605`; trace at
`:603` states the in-flight presentation cannot be
cancelled and may still be on screen), then `pump()`
can grant and present a successor while the orphaned
`blocking_show_with_result` thread may still be
presenting — the §2 H3 double-present, seen only in
`002525` (§R25.1 recount). `release_id` remains
id-matched; a stale orphan release logs and returns
without pumping, so it cannot free a successor's slot.
JS twin re-grepped on 2.7.3: `git grep forgetWindow
origin/main -- src/` returns only the definition
(`src/lib/dialog-gate.ts:270`) — still no production
`src` caller. H4 re-grepped likewise: `ctx.withRender`
occurs only in comments (`dialog-gate.ts:54,72`); this
search found no current production preview caller of
the exempt path — but the path is live, not
unreachable: the gate constructs `ctx.withRender`
with `{ exempt: true }` (`dialog-gate.ts:676`),
`tests/sweep131/ui-dialogs.ts` exercises it (ctx and
synchronously nested), and a synchronously nested
`dialogGate.withRender` is exempt too.

Blockers to shipping the slot-retention variant (§8.4):
(1) a Rust pin run FAIL-base/PASS-head needs cargo;
`df` read **14 GiB** free at lane start — below the
20 GiB lane rule, so cargo was **NOT-run** (Lane C owns
cargo this round under its prune protocol; Lane D does
not run cargo). (2) The wedge-vs-overlap tradeoff
(retained slot wedges all later dialogs if the orphaned
sheet never returns, vs successor presenting over a
live orphan) needs the §6 trusted-AX GUI proof,
including a window-destroyed-during-sheet variant; AX
is `false` (§R25.3). (3) §8.4's staging-compose blocker
is moot (landed on main, §R25.2). Proof, not compose,
blocks. Verdict: **held**.

## R25.6 Fresh-angle search beyond the §8/R24 residuals: none with proof

This lane searched current main (`312730da`) for
narrowing angles past the two held candidates. Scope
and negative results, each verified this lane:

- **`dialog_gate` showing-slot lifecycle.** Unchanged
  since `8e285b2b` (§R25.2 empty log). Bracket intact
  at `dialog_gate.rs:749` `xwindow showing`, `:750`
  `blocking_show_with_result()`, `:751` `xwindow shown`.
  Per `09e3a534` the bracket is call entry/exit only —
  it cannot prove physical overlap or its absence, and
  no new instrument landed in 2.7.3. No narrowing.
- **Exporter spans vs live Plotly commits.** The
  awaited offscreen purges are intact on main
  (call-ordering only, `09e3a534`):
  `src/views/figures/figure-export.ts:201-204`,
  `src/views/graphs/script-graph-export.ts:135-138`,
  `src/store/mcp-export.ts:522-525`, each under its
  "(seq 750 narrowing)" comment; production spans call
  non-exempt `dialogGate.withRender`
  (`figure-export.ts:253,458,562`,
  `script-graph-export.ts:299,329`,
  `mcp-export.ts:444`). Floating live purges remain
  (`panel-plot.tsx:95`, `graph-view.tsx:1619,1624`,
  `match-preview.tsx:87,92`,
  `sample-size-power-dialog.tsx:219` —
  `void loadPlotly().then((Plotly) => Plotly.purge(el))`
  in unmount cleanups). Gating or awaiting those is a
  new behaviour claim with no headless observable and
  no evidence they run inside a sheet span; shipping
  it on code-reading alone would be theatre of the
  kind §8.4 rejects for the JS twin. No narrowing
  shipped; recorded here so the angle is not re-sold
  as new next round without GUI proof.
- **T-B teardown commits.** `dialog.tsx` empty log
  since `e5b6824b` (§R25.2); `.focus()` → only `:210`;
  `.close()` → only `:190` plus comments (`:193,202`).
  No second site, no new teardown shape in 2.7.3.
- **Frozen-snapshot overlap.** File lists for frozen
  PRs #344–#348 were read this lane (#343 owns
  `docs/seq750-addendum-r24.md` only): #344 UI fixture,
  #345 `flow.rs` + comp3 spec, #346 `plane24/b.ts`,
  #347 sweep138 files, #348 backlog addendum — none
  touches `dialog.tsx`, `dialog_gate.rs`,
  `dialog-gate.ts`, or the exporter purge sites, and
  none contains this lane's R25 facts (recount, AX
  probes, §8-on-main status). This file
  (`docs/seq750-addendum-r25.md`) is not on main and
  not in #343–#348. Nothing here duplicates frozen or
  landed work, and the frozen branches/PRs, staging,
  main, tags, and `~/titer-220-wt` were not touched.

No headless-provable narrowing beyond the landed patch
was found, so this lane ships docs only. That is a
bounded negative: the search covered the dialog/gate/
exporter files and greps named above, not the whole
tree — and the floating-purge angle above is recorded
as considered-and-held, not as disproven.

## R25.7 NOT-run + proof bar (held)

NOT-run this lane, honestly: cargo test/check and full
TS coverage (disk rule — 14 GiB free at lane start,
below the 20 GiB bar; Lane D runs no cargo/heavy
builds, and a docs diff needs no build); `tsc`
(docs-only diff, no code touched); Playwright headless
specs (docs-only; the headless *path* was re-verified
by grep only, §R25.3); native GUI (§R25.3, AX false on
both routes — no disposable HOME burned, no app
launched, `discovery.json` untouched). No pin file was
added — a docs-only lane ships no code, so no
FAIL-base/PASS-head pin exists to run; prior pins
`tests/plane21/seq750.ts` and
`tests/plane14/crash750.ts` were not touched.

The §6 proof bar is unchanged and unmet: repeated
native GUI E2E on a trusted-AX host (disposable HOME)
driving the sheet-plus-export-overlap loop — including
the `002525` double-dialog and window-destroyed
variants — many times with **zero new `.ips`** files,
a `showing`/`shown` trace with no overlapping in-flight
show calls **and no orphaned in-flight presentation**
at fault (call-bracket evidence only — sheet visibility
itself is established by the GUI run, not the trace;
§6 requires both, and a destroyed window can leave an
orphaned sheet with no successor), and headless gate
pins green, on the same OS/WebKit build that produced
these crashes. Seq 750 is **NOT fixed** without that
bar; focus-after-dialog-close is never reintroduced
in the meantime.

Until then: **seq 750 is narrowed (landed on main in
2.7.2, documented through §8 on 2.7.3) and
instrumented, not fixed.**
