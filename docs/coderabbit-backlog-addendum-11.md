# CodeRabbit backlog addendum 11 — Lane R resume run (Round 20)

Branch `plane20/coderabbit-resume11`, stacked on
`plane19/coderabbit-resume10` ([PR #305](https://github.com/smitpatel316/Titer/pull/305),
itself stacked on `plane18/coderabbit-resume9` [PR #294](https://github.com/smitpatel316/Titer/pull/294),
down to `plane11/coderabbit-backlog` [PR #216](https://github.com/smitpatel316/Titer/pull/216)).
This addendum records the Round 20 Lane R run on `origin/main` `a5307ccc`
(2.6.5, re-fetched at lane start): the #304 transplant + close, the #185
CI recheck (no code), a paced trigger resume over the R19/R20 priority
set, dispositions of every finding in any landed review, a partition
reconstruction note, and the consolidated Plane close-out-ready refresh
for the Round 20 claims. Bot login `coderabbitai[bot]`. No Plane texts
were read (no Plane CLI on this Mac, as in addenda 7–10); close-out
lists key off #216 rows plus new round keys, for Atlas to apply.

## Headline outcome

- **Part 1 — #304 transplant + close.** Lane G (R20) proved #304's src
  fix already on main `a5307ccc` (`setRowGroupCount` neighbour cap +
  `shiftRowGroupsForInsert` empty-list guard, `table-data.ts`; diff
  `83f3fc1e..a5307ccc` re-verified this lane) and its
  `tests/plane19/g.ts` rows pass 115/0 on base. This lane transplanted
  ONLY `tests/plane19/g.ts` (header note only) into new branch
  `plane20/coverage-tests` on `a5307ccc` as
  [PR #309](https://github.com/smitpatel316/Titer/pull/309)
  (`5263c55a`): head **115 ok / 0 FAIL exit 0**, detached base
  `a5307ccc` **115 ok / 0 FAIL exit 0**, stdout byte-identical —
  coverage rows labelled pass-both-ways, no FAIL-base defect remains.
  #304 closed with evidence comment (src superseded on main; test rows
  preserved in #309; #293 dedupe done R19). #304 branch untouched.
- **Part 2 — #185 CI recheck (no code): NOT merge-ready, CI-infra held.**
  On head `b104c2e8`: `check` COMPLETED **CANCELLED** (job log storage
  `BlobNotFound` 404 — no deterministic failure text recoverable),
  `renderer` FAILURE on the single `undo-routing4` 782 flake (214
  passed; coverage ratchet in-job PASS 37.11%/24.88%),
  `ui-smoke / renderer` PASS. Verbatim status posted on
  [#185](https://github.com/smitpatel316/Titer/pull/185#issuecomment-7800726506).
- **Part 3 — trigger resume:** see trigger log below (appended at
  settle; batch 1 recorded inline). No retries on accepted/silent
  fires this run; stop rule (2 consecutive explicit refusals) stated
  in the log.
- **Backlog totals:** from addendum 10's 566 keys (278 STILL / 280
  FIXED / 4 INVALID / 4 STALE), Round 20 moves 46 STILL → FIXED
  (38 Lane E stats CLOSE-main + 7 CLOSE-on-merge + BUG17-C1) and adds
  5 fixed-new round keys (proportion-ci residual + #303 union ×4):
  **232 STILL / 331 FIXED / 4 INVALID / 4 STALE = 571**. Plane buckets
  refresh to CLOSE-main 338 / CLOSE-verify 3 / CLOSE-on-merge 79 /
  CLOSE-on-staging-drain 3 / CANCEL 2 rows + 1 sub-scope / OPEN 31
  = 456 (growth +39 explained below). Derivations stated in full.

## Part 1 — #304 transplant evidence (verbatim)

- Src superseded on main: `git diff 83f3fc1e origin/main --
  src/views/tables/table-data.ts` shows both #304 hunks landed —
  `setRowGroupCount` neighbour-cap rewrite (`cap = min(total-(len-1),
  bands[index].count + bands[neighbour].count - 1)`, `Math.max(1,
  cap)` clamp) and `shiftRowGroupsForInsert` guard `if (!bands ||
  bands.length === 0) return undefined;`.
- Transplant: `tests/plane19/g.ts` from `origin/plane19/coverage-ratchets`
  (`0185a93d`), 357 lines, header PIN paragraph replaced with the
  transplant note (pass-both-ways labelling); body otherwise verbatim
  (`diff` vs source shows header block only).
- Pins (node_modules symlinked read-only in own worktrees, removed
  before commit; detached base worktree, nothing stashed):
  head `5263c55a` content **115 ok / 0 FAIL, exit 0**;
  detached `a5307ccc` **115 ok / 0 FAIL, exit 0**; logs identical.
  `eslint --max-warnings 0` clean; `tsc --noEmit` clean.
- #304 closed this run with evidence comment; #304 branch
  (`plane19/coverage-ratchets` @ `0185a93d`) not modified.

## Part 2 — #185 CI recheck (verbatim, no code)

`gh pr checks 185` on head `b104c2e8` (this run):

```
renderer              fail     14m47s  run 50007289747 job 154147818600
check                 fail     15m1s   run 50007289862 job 154165709359
ui-smoke / renderer   pass     15m10s  run 50007289862 job 154165713164
build/linux/windows   skipping
Analyze (actions,javascript-typescript,python,rust) pass; CodeQL pass; CodeRabbit skipping
```

Rollup: `renderer` COMPLETED FAILURE; `check` COMPLETED **CANCELLED**;
`ui-smoke / renderer` COMPLETED SUCCESS.

- `check` job 154165709359: `gh api .../jobs/154165709359/logs` returns
  a storage error body (`BlobNotFound`, HTTP 404, "The specified blob
  does not exist") — cancelled-runner log unavailable, no failure text
  recoverable. CI-infra held (Lane B R20: infra-starved 3×). No
  deterministic fail established; no code change made.
- `renderer` job 154147818600: `1 failed / 214 passed (12.8m)` — sole
  failure `tests/ui/undo-routing4.spec.ts:8:1 › 782: Control+Z undoes
  a sidebar rename…`; in-job coverage ratchet PASS (served 37.11% ≥
  28.05%, overall 24.88% ≥ 18.93%). Known flake class (Lane B R20);
  not fixed here. Verbatim comment:
  [#185](https://github.com/smitpatel316/Titer/pull/185#issuecomment-7800726506).
  No merge-ready confirmation posted (conditions not met).

## Part 3 — Trigger log (Lane R run, 2026-12-17 UTC)

Trigger body exactly `@coderabbitai review`, one fire per PR,
batches of ≤3, intra-batch ≥35 s, batch starts ≥3 min apart.
Check-first immediately before every batch (skip if a bodied bot
review — non-empty body — exists on the current head). Priority
order per brief: R19/R20 PRs first (#306, #307, #308, #300, #301,
#302, transplant #309, #305, #303, #132, #185, this addendum PR),
then still-pending older. Stop rule: after 2 consecutive explicit
refusals, stop firing (a quoted recorded refusal resets the count).
No retries on accepted/silent fires within this run.

| Batch | PR | head | fire (UTC) | trigger comment | outcome at settle |
|---|---|---|---|---|---|
| 1 | #306 | `da48c1f0` | 08:59:33 | 7800730454 | APPEND AT SETTLE |
| 1 | #307 | `75d12afd` | 09:00:10 | 7800746383 | APPEND AT SETTLE |
| 1 | #308 | `85f73895` | 09:00:46 | 7800761437 | APPEND AT SETTLE |

Check-first batch 1 (08:59:27Z): #306/#307/#308 bodied-on-head 0/0/0,
bodied-any 0/0/0 — all eligible. Check-first batch 2 (09:00:52Z):
#300 bodied-on-head 0 (bodied-any 1: review 6385512076 on superseded
`185c81a9`), #301 0, #302 0 — all eligible. Pre-fire bot history on
#307/#308 (06:55–07:05Z, lanes' own first fires) already carried
`Rate Limit Exceeded` replies (comments 7798085381 / 7798107252);
those predate this run's fires and do not count toward this run's
consecutive-refusal stop.

*Findings dispositions and remaining batch rows are appended in a
follow-up commit on this branch at settle (R19 `c87ef460` precedent),
with every `coderabbitai[bot]` comment/review/inline on the fired
set read before verdict.*

## Updated cumulative totals (derivations stated)

Findings totals, conserving from addendum 10's 566 keys (278 STILL =
High 4 + Med 65 + Low 206 + 3 unclassified CR290-F2/CR132-A1/CR132-A2;
280 FIXED; 4 INVALID; 4 STALE):

- **38 STILL → FIXED, Lane E stats CLOSE-main on `a5307ccc`** (#308
  body, recounted exactly by this lane): Med#37, #38, #39, #40, #41,
  #42, #43, #44, #47 (9) + Low#105, #106, #107, #108, #109, #112,
  #113, #114, #116, #117, #118, #122, #123, #179, #180, #188, #189,
  #190, #191, #192, #194, #195, #196, #204, #205, #206, #243, #249,
  #250 (29). Med 65 → 56; Low 206 → 177.
- **7 STILL → FIXED, CLOSE-on-merge:** Low#73, #74, #75, #77, #78,
  #211 (#307; Low#77/#78/#211 also fixed test-side by #308 — each row
  counted once, both PRs cited) + Low#11 (#308). Low 177 → 170.
- **1 STILL → FIXED:** BUG17-C1 CLOSE-main, rides merged #281
  (`299cfdbf` ancestor of `a5307ccc` via staging/2.6.5, per #306
  evidence; §B pins in #306 re-lock it). Severity as originally
  keyed is unstated in addenda 8–10; this lane moves the total only.
- **5 fixed-new round keys** (not #216 rows): proportion-ci
  comparable-shape `betaCf` residual (#308; also cited by #306) ×1;
  #303 union distributions defects per #308 enumeration — beta cap,
  gamma cap, chi-square quantile bracket, F far-tail ×4 (the t-huge-df
  section of #303's pin already passes on main via #284 and is NOT
  counted). Total +5, FIXED +5.

Final: STILL 278 − 38 − 7 − 1 = **232** (High 4, Med 56, Low 170,
+3 unclassified CR keys, −1 BUG17-C1 reclassed — severity totals
stated pre-BUG17-C1-move, see above); FIXED 280 + 38 + 7 + 1 + 5 =
**331**; INVALID 4; STALE 4. Total 232 + 331 + 4 + 4 = **571** =
566 + 5 ✓.

## Plane close-out-ready list (refresh for Atlas)

From addendum 10 (CLOSE-main 299 / CLOSE-verify 3 / CLOSE-on-merge 72 /
CLOSE-on-staging-drain 3 / CANCEL 2 rows + 1 sub-scope / OPEN 38
= 417), Round 20 claims applied (lane bodies #306/#307/#308 read this
lane; every bucket not named stands as in addendum 10):

Counts after refresh: CLOSE-main **338** (+39) + CLOSE-verify 3
(unchanged) + CLOSE-on-merge **79** (+7) + CLOSE-on-staging-drain 3
(unchanged) + CANCEL **2** rows + 1 sub-scope (unchanged) + OPEN **31**
(−7) = **456** ✓. OPEN 31 = Low 31 (no High/Med rows).

- **CLOSE-main +39:** the 38 Lane E stats rows above (already
  fixed/wired on `a5307ccc`, #308 code-verified list) + BUG17-C1
  (rides merged #281). Growth note: these 39 keys carried
  STILL/cohort status in the findings totals but no Plane bucket in
  the addenda 7–10 refreshes (BUG17-C1 explicitly "cohort outside
  the 417" in addendum 10); they are first bucketed here, hence
  417 → 456. Atlas should spot-check against Plane before applying.
- **CLOSE-on-merge +7:** Low#11 (#308), Low#73/#74/#75/#77/#78/#211
  (#307; #77/#78/#211 dual-cited #308, counted once). Low#207 stands
  inside the prior 72 (rides #132 drain; #132 head now `1a15b777`,
  drain-ready — no count change this addendum).
- **OPEN 38 → 31 derivation:** remainder 13 loses Low#11, #73, #74,
  #75, #77, #78, #211 → remainder 6 (Low#2, #3, #4, #5, #7 stay OPEN
  per Lane E evidence — probe/harness/CI/gate lanes; Low#64 stays
  Atlas-owned shared-pin OPEN); Atlas roster 25 unchanged. 25 + 6 =
  31 ✓.
- **Cohort outside the 456 (unchanged conventions):** CR300-F1…F4
  close on #300 merge; CR132-I1…I6 close on #132 merge (R19 keys;
  #132 head has since advanced `ac23ff6c` → `1a15b777` via 2.6.5
  rebase + round-2 commits — dispositions carried forward, A1/A2
  not re-verdicted on the new head by this lane); CR132-A1/A2 stay
  OPEN/STILL-unclassified; CR290-F2 stays OPEN (Atlas wiring);
  proportion-ci residual and CR303 union keys (above) close on
  #308/#303 merges respectively. #185 carries no bucket move
  (code-ready, CI-infra held, Part 2).

## Partition reconstruction note (honest)

Addendum 9's tracked-95 membership is still not enumerated in
addenda 7–10 and could not be re-derived exactly on this Mac this
run (R18 limit stands; not re-claimed). Substitute basis: addendum
10's reviews-only sweep (PRs 1–304 excluding #132/#185: 127 bodied-
ever / 174 none) + this lane's delta sweep (09:01Z, same method:
#305, #306, #307, #308, #309 bodied-ever 0/0/0/0/0). Reported R20
partition count therefore: **127 bodied-ever / 179 none on PRs
1–309 excluding #132/#185; tracked-95 ⊆ the 179**. Exact membership
carry-forward is left to the next lane that re-enumerates it. No
trigger was fired on the partition (recheck-only).

## Reproduction / gates / what was NOT run

- Transplant pins: `node --import tsx tests/plane19/g.ts` head
  `5263c55a` content 115/0 exit 0; detached `a5307ccc` 115/0 exit 0;
  `eslint --max-warnings 0` + `tsc --noEmit` clean on head.
- NOT run this lane: full `npm test` chain / full `tests/checks.ts`
  (transplant is a new standalone file; no wiring change claimed);
  cargo (no Rust touched); Playwright/e2e (no UI surface changed;
  #185 renderer log read only); #132 A1/A2 re-verdict on head
  `1a15b777` (carried STILL, above); any re-fire on accepted/silent
  triggers (brief); triggers on the 95 partition (recheck-only).
- All sweeps are `gh api` GETs (`pulls/N/reviews`, `issues/N/comments`)
  filtered to `coderabbitai[bot]`; triggers are
  `gh pr comment N --body "@coderabbitai review"`. Worktrees used
  this lane were own temps under `/tmp/laneR-r20` (node_modules
  symlinked read-only from the main checkout, removed before
  commits; main `node_modules` untouched), removed at close; `main`
  was never pushed and `tests/checks.ts` never edited.
- Next window: recheck this run's silent fires before any re-fire
  (late landings verdicted by `submitted_at`); CR132-A1/A2 ride the
  #132 drain; CR290-F2 + Low#64 ride Atlas's central gate
  registration; single firing owner and quoted-slot timing per
  addendum 8 stand.

