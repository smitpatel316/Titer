# CodeRabbit backlog addendum 16 — Lane R paced triggers + R25 keys (Round 25)

Branch `plane25/coderabbit-resume16`, stacked on
`plane24/coderabbit-resume15` ([PR #348](https://github.com/smitpatel316/Titer/pull/348),
 itself stacked on `plane23/coderabbit-resume14`
([PR #339](https://github.com/smitpatel316/Titer/pull/339))). This addendum
records the Round 25 Lane R run against `origin/main`
`312730da81375ea610c2ddeae0b2ca424ab9f175` (2.7.3, re-fetched at lane
start 2026-12-17T19:26Z): paced `@coderabbitai review` trigger fires
in held-priority order (still-open #344/#345/#346/#347/#348, then R25
#349/#350/#351/#352/#353), disposition of every `coderabbitai[bot]`
comment/review/inline on the fired set plus pre-existing unread on
#331–#353, the #345 × #352 `canonical_spill_key` overlap check, and
the consolidated bucket refresh from addendum 15. Bot login
`coderabbitai[bot]`. No Plane texts were read (no Plane CLI on this
Mac, as in addenda 7–15); close-out lists key off #216 rows plus
R21–R25 round keys, for Atlas to apply. `tests/checks.ts` and
`tests/ui/tauri-internals-mock.ts` were never edited by this lane.
Frozen paths untouched; #343–#348 never pushed to or fixed on
(report-only).

## Headline outcome

- **Part 1 — triggers: 6 fired, 1 accepted (#347), 5 refused;
  #350/#351/#352/#353 unfired (stop rule).** Batch 1 (#344/#345/#346,
  19:30Z) all refused (resets ≈20:22Z — the pool was spent by
  #349's 19:25:51Z review). Paced resume at 20:23Z (past every
  quoted bound): #347 **accepted** (review `6399681182` landed
  20:32:25Z: 1 Major + 1 Minor inline + 2 Minor architecture rows,
  all frozen/report-only for Atlas), then #348/#349 refused
  ("available in 59/58 minutes" ≈21:22:59Z / 21:22:38Z) → **STOP**.
  #350/#351/#352/#353 never fired this run. This addendum PR's
  single fire was **not** sent: quota does not clearly reset until
  ≈21:22Z, after the stop (exception condition not met, stated
  here and in the PR body).
- **#349 pre-existing review (no fire needed, check-first skip):**
  review `6398578663` on head `60718b28` carried 1 Minor inline,
  VALID, fixed FF `2468bddf` (+1 fixed-new lane-code).
- **#346 pre-existing finding (frozen, report-only):** Major inline
  `4966104297` (register `plane24` in `dirScripts`) verified still
  valid on current head `1bee84426` — filed STILL-new for Atlas
  (shared `tests/checks.ts`, never edited by this lane).
- **Part 2 — #345 × #352 overlap:** identical lone-variant core;
  #352 adds duplicate-collapse + bare-all extensions. Exact union
  guidance in Part 2 + comment `7818173757` on #352. Neither branch
  pushed to for this check.
- **Part 3 — Round 25 round keys:** sweep139 4 fixes fixed-new (+4,
  #353); #350 wsp fixes +2; #352 spill dedupe/bare fix +1 (labelled
  beyond-#345 shapes; lone-variant row rides frozen #345, counted
  once there); #351 stats resolver fix +1; #346/#350
  characterization ×0; seq750 R25 docs (#349) no count move beyond
  its CR fix. Pins re-run this lane (Part 3).
- **Backlog totals (derivations in Part 4):** from addendum 15's
  598 keys (202 STILL / 388 FIXED / 4 INVALID / 4 STALE), +9
  fixed-new (#353 ×4, #350 ×2, #352 ×1, #351 ×1, #349 CR ×1) and
  +5 STILL-new frozen findings (#346 Major ×1, #347 Major/Minor/
  architecture ×4) → **207 STILL / 397 FIXED / 4 INVALID / 4
  STALE = 612**. Plane OPEN 0 (unchanged from addendum 15; Low64
  CLOSE-on-merge on #344 still pending that merge).

## Part 1 — Paced triggers, bot read, dispositions

Pre-fire bot state (read this lane, 2026-12-17T19:26–19:30Z, before
any R25 Lane R fire; heads re-verified at each fire). Check-first:
#349 already carried a bot review on its current head (`60718b28`,
review `6398578663` 19:25:51Z) — bodied skip, no fire. Every other
priority PR (#344/#345/#346/#347/#348/#350/#351/#352/#353) carried
no bot review on its current head.

| PR | head | Bot state at read |
|---|---|---|
| #344 | `1da57a37` | No reviews/inlines. Rate-limit comment `7813758706` (R24 flip 18:11:44Z, "available in 59 minutes" ≈19:10:44Z, long past). |
| #345 | `19ce858e` | No reviews/inlines. Skip-form `7813834185` (commit = current head). |
| #346 | `1bee84426` | Review `6396332671` on OLD head `d1fe1f88` + Major inline `4966104297`; skip/walkthrough comment `7813880988` upd 18:21:28Z (rebase touch). Current head unreviewed. |
| #347 | `631e160d` | No reviews/inlines. Skip-form `7813951572` (commit = current head). |
| #348 | `8328d70d` | No reviews/inlines. Rate-limit `7816235654` (18:20:04Z, "available in 50 minutes" ≈19:10:04Z, long past). |
| #349 | `60718b28` | Review `6398578663` ON current head + 1 Minor inline `4967856476`. **Check-first skip.** |
| #350 | `9458a9b4` | No reviews/inlines. Skip-form `7818028061`. |
| #351 | `0c30fbf5` | No reviews/inlines. Skip-form (19:27:34Z). |
| #352 | `dc0f6ac5` | No reviews/inlines. Skip-form (19:27:51Z). |
| #353 | `5d6c358b` | No reviews/inlines. Skip-form (19:28:38Z). |

Pre-existing unread sweep (same read; #331–#343 carry no unread bot
findings beyond addendum 15's account): #331–#342 zero bot reviews
and zero bot inlines (refusal/skip comment forms only, bodies
re-read this lane); #343 post-fix verification reviews
`6397451341`/`6397458135` (empty bodies, on `f7677ec1`) + inlines
`4966977505`/`4966983072` are "Verified" follow-ups on the R24
fixes — no new findings, no count move. The two genuine
pre-existing findings in #331–#353 at lane start are #346's Major
(frozen) and #349's Minor (R25-owned), dispositioned below.

Trigger protocol this run: body exactly `@coderabbitai review`, one
fire per PR per batch, batches of ≤3, intra-batch ≥30 s (35 s used),
batch starts ≥3 min apart, check-first immediately before every fire
(skip a PR whose current head already carries a bot review on that
head). Priority order per brief: still-open
#344/#345/#346/#347/#348, then R25 #349/#350/#351/#352/#353.
**Edit-flip-aware detection:** every poll re-reads the full bot
comment list per PR and compares ids + `updated_at` + bodies against
the pre-fire baseline — never new-comment ids alone. Stop rule:
after an acceptance, 2 consecutive refusals stop firing entirely
for this run (quote resets verbatim); the sole exception is this
addendum PR's single paced fire if quota has clearly reset by then
(stated in Part 1).

### Trigger log

Batch 1 fired from 19:30:15Z. All three answers arrived as
*edit-flips of the pre-existing bot comments* (≈10 s after each
fire), full bodies re-read:

| Batch | PR | head | fire (UTC) | trigger comment | outcome at settle |
|---|---|---|---|---|---|
| 1 | #344 | `1da57a3` | 19:30:15 | 7818133389 | **refused — review limit** (flip 19:30:26Z on `7813758706`, "**Next included review available in 52 minutes.**" ≈20:22:26Z) |
| 1 | #345 | `19ce858` | 19:30:51 | 7818149029 | **refused — review limit** (flip 19:31:00Z on `7813834185`, "**Next included review available in 51 minutes.**" ≈20:22:00Z) |
| 1 | #346 | `1bee844` | 19:31:27 | 7818164475 | **refused — review limit** (flip 19:31:36Z on `7813880988`, "**Next included review available in 51 minutes.**" ≈20:22:36Z) |

Stop-rule record (batch 1): no acceptance preceded these refusals —
the pool line per flip is "You've used all free OSS reviews for
now… You've used the included review currently available." The
1-included-review/hour pool was spent by #349's review at
19:25:51Z, minutes before this lane fired. Following the R24
precedent (addendum 15: batch-1 refusals → paced resume after the
quoted resets), firing paused until the quoted resets converged
(20:22:00–20:22:36Z) and resumed paced inside this lane's budget.
No PR was fired between batch 1 and the resume.

Resume (fired 20:23:14Z, past every batch-1 quoted bound —
20:22:00–20:22:36Z; batch start ≥3 min after batch 1, intra-batch
35 s sleeps). Check-first immediately before the batch: no PR in
#347/#348/#349 carried a bot review on its current head (#349's
new head `2468bddf` from this lane's CR fix is unreviewed; its
19:25:51Z review sits on superseded `60718b28`). Bot-comment
baselines had moved during the wait (#347 `7813951572` upd
19:54:32Z, #348 `7816235654` upd 20:00:04Z, #349 `7817918935` upd
19:32:10Z — bodies re-read per poll, edit-flip aware):

| Batch | PR | head | fire (UTC) | trigger comment | outcome at settle |
|---|---|---|---|---|---|
| resume | #347 | `631e160` | 20:23:14 | 7819724922 | **accepted** (flip 20:23:29Z on `7813951572`, review-in-progress form); review `6399681182` landed 20:32:25Z |
| resume | #348 | `8328d70` | 20:23:50 | 7819745075 | refused (flip 20:23:59Z on `7816235654`, "**Next included review available in 59 minutes.**" ≈21:22:59Z) |
| resume | #349 | `2468bdd` | 20:24:25 | 7819765469 | refused (flip 20:24:38Z on `7817918935`, "**Next included review available in 58 minutes.**" ≈21:22:38Z) → **STOP** |

Stop-rule record: acceptance #347, then 2 consecutive refusals
(#348/#349) → firing stopped entirely for this run. #350/#351/
#352/#353 unfired (stop rule, disclosed). Quoted resets converge
≈21:22:38–21:22:59Z (next window). No resume at that reset inside
this lane; the addendum PR's single exception fire was not sent
(quota not clearly reset at push — see Headline).

### #349 landed review disposition (6398578663, 19:25:51Z on `60718b28`)

One Minor inline. Issue-comment prose ("Two small wording and
command-accuracy fixes are worth making") carries no second inline;
the review's actionable list has exactly one finding.

- **F1 Minor inline `4967856476` @ `docs/seq750-addendum-r25.md:103`
  — VALID, FIXED (docs).** The recorded mock-bridge command
  `git grep -c "WKWebView|WebKit|AppKit"` uses Git's default basic
  regex, where `|` is literal — the command does not check the
  three terms separately and would miss any one of them later.
  Fixed FF `60718b28..2468bddf` on `plane25/seq750-25` (push +
  `git ls-remote` verified; detached worktree removed same command):
  command now `git grep -c -E …`. Both forms verified 0 matches
  (exit 1) against `origin/main` `tests/ui/tauri-internals-mock.ts`
  today, so the recorded result is preserved. Text-pin both ways:
  naked form 1 → 0, `-E` form 0 → 1. Reply `4967937634`. Counted
  fixed-new lane-code (Part 4).

### #346 pre-existing finding disposition (frozen — report-only for Atlas)

- **Major inline `4966104297` @ `package.json:65` (review
  `6396332671`, 17:15:00Z on old head `d1fe1f88`) — VALID on
  current head `1bee84426`, UNFIXED (frozen).** `npm test`'s first
  leg (`tests/checks.ts` directory scan) requires a `dirScripts`
  entry for `tests/plane24/b.ts`; the map on current head still
  ends at `plane22` (verified this lane: no `plane24` entry in
  `tests/checks.ts` on `origin/plane24/coverage-b`, while
  `package.json` carries `test:plane24`). Fix is one line —
  `plane24: "test:plane24"` in `dirScripts` — in shared
  `tests/checks.ts`, which this lane never edits, on frozen
  #346, which this lane never pushes to. Filed STILL-new for Atlas
  (Part 4). No reply posted on #346 (frozen: read/report only).

### #347 landed review dispositions (6399681182, 20:32:25Z on `631e160d`, FROZEN — report-only)

Four findings, all filed STILL-new for Atlas (no fixes, pushes, or
replies on frozen #347). Verification is read-only against
`origin/plane24/sweep138` this lane; no execution on the frozen
branch.

- **F1 Major inline `4968734634` @ `package.json:65` — VALID,
  UNFIXED (frozen).** Same shared root cause as #346's Major:
  `dirScripts` in `tests/checks.ts` ends at `plane23` (verified
  read-only: map lines 27982–28008 list plane…plane23, no
  `plane24`), while `package.json` carries `test:plane24` →
  `tests/plane24/a.ts`. Deterministic `npm test` first-leg
  failure. **One Atlas line (`plane24: "test:plane24"`) clears
  both #346's and #347's Major** (filed as two findings, one fix).
- **F2 Minor inline `4968734646` @ `src/lib/prism.ts:1420` —
  VALID, UNFIXED (frozen).** Verified in code: `declaredCols =
  numberOfColumns ?? (csv[0]?.length ?? 0)` (≈line 1314) feeds the
  guard `unknownCount === 0 && knownSum > declaredCols` → table
  skipped. With no explicit declaration, the first CSV row's
  width stands in for the declared width, so a wider later row
  (bot's example: range `0~1`, CSV `10\n20,21\n` — base imports
  `21` with a null pad) now loses the table. Bot's suggested
  shape: compare against the widest CSV row when the declaration
  is absent; keep refusal for an explicit too-small declaration.
- **F3 Minor architecture row (review body) — VALID-UNFIXED shape,
  filed for Atlas.** The new table refusal can leave CLI/Converter
  serializing a project whose only table was omitted, which the
  HLX reader then rejects (blank-project fallback applies only
  with no nodes). Mechanism spot-checked read-only: the omission
  `continue` + warning are as F2 above; the reader-rejection half
  is as-filed (not traced end-to-end this lane).
- **F4 Minor architecture row (review body) — VALID-UNFIXED,
  filed for Atlas as-filed.** Graph regeneration may promise a
  rebuild with the table-level format instead of the importer's
  resolved dataset format (planner sees a null count for unsafe
  range endpoints), offering no error bars where the dataset
  carried mean-and-SEM. Planner path not traced this lane
  (frozen, report-only); Atlas to verify at #347 drain.

#344/#345/#346/#348 (frozen): refused pre-/post-reset, no new
reviews landed; #346's standing Major is dispositioned above.
#349's new head `2468bddf` re-fire refused (above) — its CR fix
verification review rides the next window.

Verdict summary: every bot artifact on the fired set was read
(3 batch-1 + #348/#349 refusal flips and #347's acceptance flip
incl. full bodies, #347's landed review + 2 inlines + 2
architecture rows, #349's landed review + inline, #346's standing
review + inline, #343's post-fix verification pair). VALID-fixed:
#349 F1 (fixed-new lane-code ×1). VALID-unfixed frozen: #346
Major ×1 + #347 Major/Minor/architecture ×4 (STILL-new ×5,
Atlas). INVALID: none. STALE: none.

## Part 2 — #345 × #352 overlap check (`canonical_spill_key`)

Both branches add `canonical_spill_key` in `src-tauri/src/flow.rs`
(diffs vs `origin/main` `312730da`, read in full this lane):

- **Helper identical:** same signature
  (`fn canonical_spill_key(key: &str) -> Option<&'static str>`),
  same trim + `eq_ignore_ascii_case` chain
  (`$SPILLOVER`/`$SPILL`/`$COMP`). Only delta: #352 adds one doc
  line, `(Round 25 Lane C carries #345's helper on this branch.)`
- **Lone-variant loop identical:** both canonicalise lone
  case/space variants in `normalise_pairs` and push the same note
  ("Canonicalised spillover keyword spelling(s)…"). Only delta:
  comment tag (R24 Lane E vs R25 Lane C).
- **#352-only extensions:** (1) duplicate-collapse — when a
  canonicalisation ran, duplicate exact keys collapse to the LAST
  value + note; (2) bare-all — every bare `SPILL` variant handled
  (drop all beside a `$` spill key; else rename LAST to `$SPILL`
  and drop earlier + notes), replacing main's first-only bare rule;
  single-bare behaviour/notes unchanged.

**Verdict: identical lone-variant core + #352 dedupe/bare-all
extensions.** Exact union guidance for Atlas (also posted as
comment `7818173757` on #352; neither branch pushed to):

1. Keep **one** `canonical_spill_key` (either copy; #352's extra
   doc line is harmless). Delete the duplicate fn from whichever
   branch merges second — two same-name fns will not compile.
2. Keep **#352's loop form** (canonicalise + dedupe inside
   `spill_renamed > 0`) and **#352's bare-all block**; #345's
   plainer loop/bare handling is superseded.
3. **Tests coexist** (distinct fn names, no collision): #345
   `spillover_case_variants_canonicalised` and #352
   `spillover_case_space_variants_canonicalised_beyond_345` +
   `spillover_duplicate_variants_collapse_to_last` +
   `spillover_bare_case_guards`. #345's test still passes under the
   union: its exact-twin case is settled by the pre-existing
   sweep-118 drop before the loop, and dedupe only runs when a
   canonicalisation happened.
4. Suggested order: merge #345 first (the lone-variant key rides
   there), then replay #352's dedupe + bare-all hunks + its three
   tests; or take #352's `flow.rs` wholesale and port #345's one
   test in. Exactly one helper definition must survive either way.

## Part 3 — Round 25 round keys (lane-reported, signature-spot-checked + pins re-run)

- **sweep139 (#353, fixed-new ×4):** A1 trailing-caret parse-stream
  guard (`joinable()` refuses cells ending in `^`, which fused with
  the next separator's leading `^` into ROW_SEP and over-delivered
  joined rows); A2 fractional/NaN `fillSeries` column refusal (same
  whole-number check the start row already had — base wrote
  expando keys JSON dropped); A3 `moveStep` non-integer position
  refusal (NaN/fractional silently moved/truncated); A4 keynote
  size-before-stage (all `keynoteSizePoints` computed before any
  temp PNG is written). Pin `tests/plane25/a.ts` re-run this lane
  (own detached worktrees, `node_modules` symlinked read-only):
  head `5d6c358b` **17 passed / 0 failed**; base `312730da` (pin
  copied in) **7 passed / 10 failed** (10 §A rows: parse
  over-delivery ×2 verbatim `8197 received, 8194 announced`, series
  column ×3, moveStep ×2, size-after-stage ×3).
- **Coverage #350 wsp fixes (fixed-new ×2):** (1) `unescapeXml`
  one-pass decode (chained passes cascaded `&#x26;#65;` to `A` and
  threw on an escaped surrogate reference); (2) present-but-
  non-numeric/non-finite rectangle bound drops loudly via
  `badBounds` instead of silently widening as an open side. Pin
  `tests/plane25/b.ts` re-run this lane: base `312730da` **38
  passed / 4 failed** (exactly A5/A6/C11/C12), head `9458a9b4`
  **42/0/0**. Remainder of #350 is characterization ×0 (pass-
  both-ways rows pin existing behaviour; no defect key claimed).
- **FlowJo #352 spill dedupe/bare fix (fixed-new ×1, labelled
  beyond-#345):** duplicate lone variants collapse to the last
  value; every bare `SPILL` variant handled (Part 2). The
  lone-variant canonicalisation itself rides frozen #345 and is
  counted **once there** (addendum 15) — this +1 covers only the
  beyond-#345 shapes. TS mirror pin `tests/plane25/c.ts` re-run
  this lane: base **14 passed / 5 failed** (5 source guards), head
  `dc0f6ac5` **19/0**. Rust compile/behaviour proof is Lane C's
  executed cargo run reported on #352; not re-run here (disk
  14 GiB < 20 GiB cargo rule).
- **FlowJo #351 stats resolver fix (fixed-new ×1):**
  `resolvePopulationIndices` now refuses bad boolean arity (NOT
  over ≠1, AND/OR over <2, repeated operands) by the validator's
  own wording instead of a raw `TypeError` / silent degeneration.
  Pin `tests/plane25/e.ts` re-run this lane: base `312730da` **104
  passed / 5 failed** (exactly the 5 DEFECT rows), head `0c30fbf5`
  **109/0**. The comp4 E2E spec (header labels, degenerate
  matrices, 7-level/wide hierarchy) is an extension — ×0 defect
  keys beyond the resolver fix.
- **Coverage #346 characterization ×0** (carry-forward: pass-
  both-ways pin, addendum 15; no new key this round).
- **seq750 R25 docs (#349): no count move** beyond its CR fix
  (Part 1): zero new `.ips` since `034908`, AX false both routes,
  both residuals held — explicitly NOT a fix; the tracked
  narrowing key keeps its evidence updated, no new key.

## Part 4 — Updated cumulative totals (derivations stated)

Findings totals, conserving from addendum 15's 598 keys (202 STILL =
High 4 + Med 56 + Low 140 + 3 unclassified CR keys − 1 BUG17-C1
notation carried forward; 388 FIXED; 4 INVALID; 4 STALE):

- **4 fixed-new round keys (CLOSE-on-merge via their PR, cohort
  outside the 418):** sweep139 A1–A4 via #353. FIXED 388 + 4 = 392.
- **2 fixed-new round keys (CLOSE-on-merge via their PR):** #350
  wsp one-pass decode + loud bound drop. FIXED 392 + 2 = 394.
- **1 fixed-new round key (CLOSE-on-merge via its PR):** #352 spill
  dedupe/bare-all (beyond-#345 shapes only; lone-variant row
  already counted via #345). FIXED 394 + 1 = 395.
- **1 fixed-new round key (CLOSE-on-merge via its PR):** #351 stats
  resolver boolean-arity refusal. FIXED 395 + 1 = 396.
- **Coverage #346 / #350 characterization: ×0** (pass-both-ways
  pins; no defect key).
- **seq750 R25 docs (#349): no count move** (defect explicitly not
  fixed; CR fix counted separately below).
- **Part 1 bot findings (convention restated):** valid-and-fixed
  findings on R25-owned PRs (#349–#353) count as **fixed-new
  labelled lane-code**; valid-and-unfixed findings on frozen PRs
  (#343–#348) count **STILL-new filed-for-Atlas**; invalid
  findings count INVALID-new. Applied: #349 F1 fixed this lane →
  **+1 fixed-new (lane-code)**. Frozen valid-unfixed: #346 Major
  ×1 + #347 Major ×1 + Minor ×1 + architecture ×2 = **+5
  STILL-new** (the two Majors share one Atlas fix line in shared
  `tests/checks.ts`; filed per-PR as the bot filed them).

Pre-Part-1-findings subtotal: STILL **202** / FIXED **396** /
INVALID **4** / STALE **4** = 606 = 598 + 4 + 2 + 1 + 1 ✓.
Final: STILL **207** (202 + 5 STILL-new) / FIXED **397** (396 + 1)
 / INVALID **4** / STALE **4**. Total 207 + 397 + 4 + 4 = **612** =
598 + 8 + 1 + 5 ✓.

## Plane close-out-ready list (refresh for Atlas)

From addendum 15 (CLOSE-main 323 / CLOSE-verify 3 / CLOSE-on-merge
63 / CLOSE-on-staging-drain 3 / CANCEL 2 rows + 1 sub-scope /
CLOSE-main-production-pending-Atlas-pin-apply 24 / OPEN 0 = 418),
Round 25 makes **no Plane-row move**: OPEN stays **0** (Low#64's
CLOSE-on-merge via #344 from addendum 15 still pending that merge;
#344 remains frozen/unmerged at this writing). The 418 is conserved:

CLOSE-main **323** + CLOSE-verify 3 + CLOSE-on-merge **63** +
CLOSE-on-staging-drain 3 + CANCEL **2** rows + 1 sub-scope +
CLOSE-main-production-pending-Atlas-pin-apply **24** +
OPEN **0** = **418** ✓ (no move this round; Atlas applies Low#64
at #344 drain).

Cohort outside the 418, additions this round: sweep139 A1–A4; #350
wsp decode/bound fixes; #352 spill dedupe/bare fix; #351 stats
resolver fix. Unchanged: CR300-F1…F4, CR132-I1…I6, CR132-A1/A2
OPEN, CR290-F2 OPEN, proportion-ci residual, CR303 union keys,
sweep135 A1/A2, sweep136 A1–A3, sweep137 A1–A4, sweep138 A1–A5,
drain-wiring b/seq750/c, R21 coverage-pin key, R23 coverage crop
fix, FlowJo comp2 mock fix, FlowJo #345 spill-key fix,
seq750-narrowing key (OPEN, narrowing only, R25 evidence updated
by #349). Part 1 cohort additions: #349 CR F1 lane-code ×1
(CLOSE-on-merge via #349); #346 CR Major STILL-new ×1 filed for
Atlas (one-line `dirScripts` fix in shared `tests/checks.ts` at
#346 drain — Atlas applies, Lane R never edits that file).
#347 CR F2 (prism declared-width fallback) + architecture rows
F3/F4 ×3 (STILL-new, frozen #347).

## Reproduction / gates / what was NOT run

- Pre-fire bot state reproduced this lane from `gh api` (Part 1):
  reviews, issue comments, and pull comments filtered to
  `coderabbitai[bot]` for #331–#353. Batch-1 refusals verified by
  full-body re-reads of the flipped comments (`7813758706` at
  19:30:26Z "in 52 minutes", `7813834185` at 19:31:00Z "in 51
  minutes", `7813880988` at 19:31:36Z "in 51 minutes"); trigger
  comments `7818133389` / `7818149029` / `7818164475`. #349 review
  `6398578663` + inline `4967856476` read in full and verified
  against `origin/main` (both grep forms 0 matches on the mock,
  exit 1). #346 inline `4966104297` verified still valid on
  current head `1bee84426` (`tests/checks.ts` has no `plane24`
  `dirScripts` entry; `package.json` carries `test:plane24`).
  Resume verified by full-body re-reads at every poll (flip
  ids/`updated_at`/bodies): #347 acceptance `7813951572`
  (20:23:29Z, review-in-progress, commit `631e160` = current
  head); refusals `7816235654` (20:23:59Z, "available in 59
  minutes") + `7817918935` (20:24:38Z, "available in 58 minutes")
  quoted verbatim in Part 1; #347 review `6399681182` (20:32:25Z)
  + inlines `4968734634`/`4968734646` + 2 architecture rows read
  in full and verified read-only against
  `origin/plane24/sweep138` (`dirScripts` ends at `plane23`;
  `declaredCols` fallback + `knownSum > declaredCols` guard).
- #349 CR fix gates (own detached worktree at `60718b28`, removed
  same command as push): base text greps naked 1 / `-E` 0 → head
  0 / 1 (docs-only, no behaviour pin owed per addendum-14/15
  precedent); FF push `60718b28..2468bddf` verified by push output
  + `git ls-remote`; thread reply `4967937634`. Part 2: both
  `flow.rs` diffs vs `312730da` read in full; union comment
  `7818173757` on #352; no push to #345/#352.
- R25 pins re-run this lane in own detached worktrees
  (`node_modules` symlinked read-only from the main checkout,
  links removed before worktree removal, nothing stashed, every
  worktree removed in the same command that created it):
  `tests/plane25/a.ts` head `5d6c358b` 17/0, base `312730da`
  (pin copied in) 7/10; `tests/plane25/b.ts` base 38/4, head
  `9458a9b4` 42/0/0; `tests/plane25/e.ts` base 104/5, head
  `0c30fbf5` 109/0; `tests/plane25/c.ts` base 14/5, head
  `dc0f6ac5` 19/0. All match the lane-reported numbers exactly.
- NOT run this lane: full `npm test` chain / `tests/checks.ts` as a
  whole (shared files untouched); cargo (disk 14 GiB available,
  below the 20 GiB threshold — #352 Rust proof is Lane C's
  reported executed run, #345 compile proof still owed via CI);
  Playwright specs themselves — #351 comp4 spec and #344/#345
  specs not executed here (browser legs lane-reported; pin-level
  oracles re-run above); live WebKit/Xvfb/mac-gate runs (absent
  hosts); any `release.yml` workflow execution by this lane.
- Disk: 14 GiB available at lane start (`df -h` /
  `/System/Volumes/Data`, 93% capacity); no heavy builds run; pin
  worktrees removed same-command. Frozen paths untouched
  (`~/titer-220-wt`, main checkout). `main`, `staging/*`, tags,
  and frozen #343–#348 never pushed to; no replies posted on
  frozen PRs.
- Next window: held first-reviews #350/#351/#352/#353 + #349
  fix-verification re-fire paced after the ≈21:22:38–21:22:59Z
  pool reset (check-first per head); #344/#345/#346/#348 re-fire
  only after that same reset (frozen — Atlas owns any fix push);
  #347 CR findings F1–F4 ride frozen #347 for Atlas (F1 shares
  #346's one-line `dirScripts` fix); #345 cargo compile proof
  still owed its CI leg; Low#64 CLOSE-on-merge applies when #344
  merges (Plane OPEN already 0). Seat accounting (attributed
  sends this run): 6 primary trigger fires (batch 1
  #344/#345/#346 + resume #347/#348/#349) + 1 thread reply on #349
  (`4967937634`) + 1 Part-2 comment on #352 (`7818173757`, no-push
  overlap guidance) + 0 replies/fixes on frozen #343–#348 + this
  addendum PR's single paced fire **not sent** (stop rule met;
  quota resets ≈21:22Z not clearly reached at push — exception
  condition not met, stated in the PR body).
