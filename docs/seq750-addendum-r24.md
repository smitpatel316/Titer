# Seq 750 — Round 24 addendum (plane24 lane D) — NOT a fix

Status: **the narrowing patch has landed on main; seq 750 is
still NOT fixed.** Base `origin/main` `28e12d3c` (2.7.2),
re-fetched this lane. Prior record: `docs/seq750-analysis.md`
§1–§7 on main (471 lines, ends at §7); §8 (round 23) lives in
frozen PR #332 (`plane23/seq750-23`, tip `ca04f14b`, read this
lane via `git show origin/plane23/seq750-23:docs/seq750-analysis.md`;
PR untouched). This file is standalone — deliberately not an
append to `seq750-analysis.md` — so it cannot collide with
#332's §8 append while the frozen snapshot drains. If Atlas
folds rounds into the one document, order is §8 (PR #332)
then this addendum as §9. §6's proof bar is unchanged and
unmet (§R24.7). No code was taken: both §8 residual candidates
were re-assessed on 2.7.2 and both remain held
(§R24.4–§R24.5), and the new-angle search found no further
headless-provable narrowing (§R24.6).

## R24.1 `.ips` state: still zero new titer reports since `034908`

`ls` of `~/Library/Logs/DiagnosticReports` this lane
(2026-12-17 08:58 PST): **8 `titer` reports, newest
`titer-2026-12-17-034908.ips` (03:49)** — identical to round 23
close (§8.1, 07:04). No `titer-*.ips` exists after `034908`.
The directory now holds 12 `*.ips` in total; the 4 non-titer
files are `PrismThumbnailExtension-*` (newest 07:06),
unrelated to this app.

Recount this lane (raw-text occurrence counters,
`grep -o <term> <file> | wc -l`, summed where stated; method
recorded so the numbers reproduce):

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

Every row matches §8.1 exactly. Hypothesis deltas: **none.**
H2 unchanged (seven of the eight files share the fault offset;
`010103` differs — see the analysis table; no new evidence
either way). The §7.5 pre-registered condition for
promoting the line-210 site ("first suspect **if T-B
recurs** on 2.7.1") is still not met: no new zero-dialog
report exists — `024419` remains the only zero-pair file.
H3 unchanged (no double-pair report since `002525`).
Caveat carried from §8.1, stated plainly: the reports carry
no run manifest and GUI activity between 03:49 and this
lane's `ls` is unknown, so zero-new is consistency with the
post-removal clean runs (§7.1), not proof that any remaining
site is safe.

## R24.2 New since §8: the narrowing patch is ON main (2.7.2)

At §8 writing, PRs #318/#323 were OPEN with tips already
ancestors of staging (§8.5). This lane verified the next
step: their content is now on `origin/main` itself.

- `git log e5b6824b..origin/main` over the seq750 files lists
  `8e285b2b` (purge-await + presentation bracket, the #318
  patch) and `5634db38` (§7 docs, the #323 content), reached
  main through the staging/2.7.2 merges (`3f4cbfc2` "Merge
  PR #323 into staging/2.7.2"; `28e12d3c` merge to main).
  §7.2/§7.4's "still absent on main" is superseded.
- Purge awaited inside the span at all three sites on main,
  each under its "(seq 750 narrowing)" comment:
  `figure-export.ts:201-204`, `script-graph-export.ts:135-138`,
  `mcp-export.ts:522-525`. Sweep-136 commit `6860106a` touched
  `mcp-export.ts` elsewhere in the file; the awaited purge at
  `:522-525` is intact (grep this lane).
- Presentation bracket on main: `dialog_gate.rs:749`
  `xwindow showing`, `:751` `xwindow shown`, around
  `blocking_show_with_result()` at `:750`.
- `src-tauri/src/dialog_gate.rs` was last touched by
  `8e285b2b` itself — no later change on main.
  `src/ui/dialog.tsx`: `git log e5b6824b..origin/main` over
  the file is **empty** — byte-unchanged on 2.7.2, so §8.3's
  line-210 analysis carries at identical lines (§R24.4).

This section records landing only. Landing the narrowing is
not new crash-safety evidence: no post-landing GUI run
manifest exists (§R24.1 caveat applies unchanged).

## R24.3 Headless repro + AX trust (verbatim, this lane)

- Mock bridge, on main: `git grep -c "WKWebView\|WebKit\|AppKit"
  origin/main -- tests/ui/tauri-internals-mock.ts` → no
  output, exit 1 (**0 matches**). `dialog_message` remains a
  scripted-answer queue behind an instant acquire/release —
  no remote layer tree exists headlessly, so this path still
  cannot reach `didCommitLayerTree`. (File read-only this
  lane; Lane E owns it.)
- Accessibility trust, Swift probe this lane (bounded,
  no prompt):

```
AXIsProcessTrusted() = false
AXIsProcessTrustedWithOptions(prompt:false) = false
```

- Corroboration, ctypes probe this lane
  (`find_library('ApplicationServices')`):

```
AXIsProcessTrusted: False
```

GUI repro therefore remains **NOT-run** in round 24. Per the
lane rule, no GUI time was burned: no disposable HOME was
created and no app process was launched by this lane, so
`mcp/discovery.json` was untouched here.

## R24.4 Candidate 1 — unmount-cleanup focus (`dialog.tsx:210`): still held

Re-verified on `28e12d3c` this lane. The sole `.focus()` in
`src/ui/dialog.tsx` is still line 210:

```ts
if (isOpenRef.current && target instanceof HTMLElement) target.focus();
```

inside the unmount cleanup (`:204-215`), with its rationale
comment at `:201-203` (owner renders null on close, e.g.
`RenameDialog`; element leaves DOM modal-open; focus would
fall to `<body>`). The controlled-close block (`:189-198`) is
`dialog.close()` (`:190`, "restores focus to the invoker
natively") plus the sweep-134 removal comment (`:192-197`);
no focus follows it. The file is byte-unchanged since
`e5b6824b` (§R24.2), so §8.3's option assessment carries
without modification:

- **Remove the focus** — proven accessibility cost, unproven
  crash gain; shape differs from the proven T-B trigger (no
  preceding `dialog.close()` commit; gated on `isOpenRef`).
- **`dialog.close()` then focus in cleanup** — rejected
  outright: it replicates the proven T-B shape (3/3 GUI
  crashes, §7.1). Focus-after-close is never reintroduced.
- **Deferred/body-gated focus** — same post-teardown family;
  rAF deferral did not cure the controlled-close trigger
  (§7.1); no headless observable proves a deferred instant
  commit-safe; deferred restore can race user focus moves.
- **Keep, with the §7.5 pre-registered trigger** — recurrence
  condition still unmet (§R24.1).

Verdict: **held**, same as §8.3. No accessibility-safe
alternative is provable from code alone.

## R24.5 Candidate 2 — `forget_window` orphan sequencing: still held

Mechanism re-read on main this lane (line numbers shifted by
the landed #318 hunks; shape unchanged from §7.4/§8.4):
`forget_window` (`dialog_gate.rs:550`) frees the destroyed
window's `showing` slot unconditionally (`:598-605`; trace at
`:603` states the in-flight presentation cannot be cancelled
and may still be on screen), then `pump()` (`:622`; def
`:629`) can grant and present a successor while the orphaned
`blocking_show_with_result` thread may still be presenting —
the §2 H3 double-present, seen only in `002525` (§R24.1
recount). `release_id` (`:436-457`) remains id-matched
(`:440`); a stale orphan release logs (`:449`) and returns
(`:451`) without pumping, so it cannot free a successor's
slot. JS twin re-grepped on 2.7.2: `git grep forgetWindow
origin/main -- src/` returns only the definition
(`src/lib/dialog-gate.ts:270`) — still no production `src`
caller. H4 re-grepped likewise: `ctx.withRender` occurs only
in comments (`dialog-gate.ts:54,72`); production spans call
non-exempt `dialogGate.withRender` (the exporters). This
search found no current production preview caller of the
exempt path — but the path is live, not unreachable: the gate
constructs `ctx.withRender` with `{ exempt: true }`
(`dialog-gate.ts:675`), `tests/sweep131/ui-dialogs.ts` exercises
it (ctx and synchronously nested), and a synchronously nested
`dialogGate.withRender` is exempt too.

Blockers to shipping the slot-retention variant (§8.4),
updated: (1) a Rust pin run FAIL-base/PASS-head needs cargo;
`df` read **17 GiB** free at lane start and 17 GiB again at
the decision point — below the 20 GiB lane rule, so cargo
was **NOT-run**. (2) The wedge-vs-overlap tradeoff (retained
slot wedges all later dialogs if the orphaned sheet never
returns, vs successor presenting over a live orphan) needs
the §6 trusted-AX GUI proof, including a
window-destroyed-during-sheet variant; AX is `false`
(§R24.3). (3) §8.4's staging-compose blocker is now **moot**:
the `dialog_gate.rs` hunks landed on main (§R24.2), so a
future fix composes on main directly. Proof, not compose,
blocks. Verdict: **held**.

## R24.6 New-angle search beyond the §7/§8 residuals: none with proof

This lane searched for narrowing angles past the two held
candidates. Scope and negative results, each verified on
`28e12d3c` this lane:

- **Sweep drift in seq750 files.** Logs in §R24.2: `dialog.tsx`
  untouched since `e5b6824b`; `dialog_gate.rs` untouched
  since `8e285b2b`; sweep-136's `mcp-export.ts` hunk left the
  purge-await intact. No new focus/teardown shape landed in
  2.7.2.
- **Other close+focus (T-B-shaped) sites in `dialog.tsx`.**
  `git grep -n "\.focus()"` → only `:210`; `\.close()` → only
  `:190` plus comments (`:193,202`). No second site exists.
- **Exempt-span regression (H4).** `ctx.withRender` is
  comment-only (§R24.5). No preview-inside-dialog caller
  appeared in 2.7.2, so H4 needs no new narrowing.
- **JS `forgetWindow` caller.** None in `src/` (§R24.5). A
  JS-only change would still be theatre (§8.4): both `.ips`
  presentation pairs are Rust `dialog_message` threads.
- **Frozen-snapshot overlap.** File lists for PRs #331–#342
  were read this lane: only #332 touches
  `docs/seq750-analysis.md`; none touches `dialog.tsx`,
  `dialog_gate.rs`, or the exporter purge sites (closest are
  #342's `converter-dialog.tsx` / `dirty-confirm.ts` and
  #340's Rust updater files — different mechanisms). This
  addendum's R24 facts (recount, AX probes, landed status)
  appear in none of #331–#342, and §8/R24 content is not on
  main (main doc ends at §7). Nothing here duplicates frozen
  or landed work.

No headless-provable narrowing beyond the landed patch was
found, so this lane ships docs only. That is a bounded
negative: the search covered the dialog/gate/exporter files
and greps named above, not the whole tree.

## R24.7 NOT-run + proof bar (held)

NOT-run this lane, honestly: cargo test/check and full
coverage (disk rule — 17 GiB free at every decision point,
below the 20 GiB bar; no same-command prune was attempted
because a docs diff needs no build); `tsc` (docs-only diff,
no code touched); Playwright headless specs (docs-only; the
headless *path* was re-verified by grep only, §R24.3);
native GUI (§R24.3, AX untrusted). No pin file was added —
a docs-only lane ships no code, so no FAIL-base/PASS-head
pin exists to run; prior pins `tests/plane21/seq750.ts` and
`tests/plane14/crash750.ts` were not touched.

The §6 proof bar is unchanged and unmet: repeated native
GUI E2E on a trusted-AX host (disposable HOME) driving the
sheet-plus-export-overlap loop — including the `002525`
double-dialog and window-destroy variants — many times with
**zero new `.ips`** files, a
`showing`/`shown` trace with no overlap **and no orphaned
presentation** (§6 requires both; a destroyed window can
leave an orphaned sheet with no successor), and headless
gate pins green, on the same OS/WebKit
build that produced these crashes. Seq 750 is **NOT fixed**
without that bar; focus-after-dialog-close is never
reintroduced in the meantime.

Until then: **seq 750 is narrowed (landed on main in 2.7.2)
and instrumented, not fixed.**
