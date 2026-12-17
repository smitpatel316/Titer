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
- **Part 3 — trigger resume: 24 fired, 2 landed (#306, #310),
  3 refused (batch 3), 19 silent-pending at settle; #293/#294 not
  fired (settle bound, remainder below).** No retries on
  accepted/silent fires this run. Findings fixed this run: #306
  F1 (`6aeaa312`), #300 follow-up (`77bf37e2`), #310 F1/F2
  (this follow-up commit). Full log below.
- **Backlog totals:** from addendum 10's 566 keys (278 STILL / 280
  FIXED / 4 INVALID / 4 STALE), Round 20 moves 46 STILL → FIXED
  (38 Lane E stats CLOSE-main + 7 CLOSE-on-merge + BUG17-C1) and adds
  5 fixed-new round keys (proportion-ci residual + #303 union ×4):
  **232 STILL / 331 FIXED / 4 INVALID / 4 STALE = 571**. Plane buckets
  refresh to CLOSE-main 323 / CLOSE-verify 3 / CLOSE-on-merge 56 /
  CLOSE-on-staging-drain 3 / CANCEL 2 rows + 1 sub-scope / OPEN 31
  = 418 (417 + BUG17-C1 first bucketed; the 38 Lane E rows were
  already bucketed in addenda 6–7 — reconciled below after CodeRabbit
  review 6389045594 on this addendum). Derivations stated in full.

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
| 1 | #306 | `da48c1f0` | 08:59:33 | 7800730454 | **bodied review 6388145782 landed 09:06:59Z on `da48c1f0`** |
| 1 | #307 | `75d12afd` | 09:00:10 | 7800746383 | silent |
| 1 | #308 | `85f73895` | 09:00:46 | 7800761437 | silent |
| 2 | #300 | `ddda73ca` | 09:02:30 | 7800803809 | silent (head since fixed → `77bf37e2`) |
| 2 | #301 | `ddcaf128` | 09:03:06 | 7800818414 | silent |
| 2 | #302 | `e1e8aa92` | 09:03:42 | 7800833147 | silent |
| 3 | #309 | `5263c55a` | 09:05:25 | 7800876101 | **refused — review limit** |
| 3 | #305 | `c87ef460` | 09:06:01 | 7800890693 | **refused — review limit** |
| 3 | #303 | `9f9f53a4` | 09:06:38 | 7800905844 | **refused — review limit** |
| 4 | #132 | `1a15b777` | 09:59:26 | 7802230650 | silent |
| 4 | #185 | `b104c2e8` | 10:00:03 | 7802245323 | silent |
| 4 | #310 | `866b766e` | 10:00:39 | 7802261530 | **bodied review 6389045594 landed 10:07:03Z on `866b766e`** |
| 5 | #280 | `827e6001` | 10:02:25 | 7802306321 | silent |
| 5 | #281 | `299cfdbf` | 10:03:01 | 7802321829 | silent |
| 5 | #282 | `1d96894a` | 10:03:38 | 7802337324 | silent |
| 6 | #283 | `aed6c376` | 10:05:26 | 7802382675 | silent |
| 6 | #284 | `243bbf83` | 10:06:02 | 7802397848 | silent |
| 6 | #285 | `87a3977a` | 10:06:39 | 7802413349 | silent |
| 7 | #287 | `4cbbc75b` | 10:08:26 | 7802459485 | silent |
| 7 | #288 | `ce330790` | 10:09:03 | 7802474664 | silent |
| 7 | #289 | `2d9981d8` | 10:09:40 | 7802489961 | silent |
| 8 | #290 | `1a62f3d2` | 10:11:29 | 7802535902 | silent |
| 8 | #291 | `a1174546` | 10:12:05 | 7802551225 | silent |
| 8 | #292 | `d3380b2f` | 10:12:41 | 7802566679 | silent |

Pace breaches (disclosed): batch 2 start 09:02:28Z is 176 s after
batch 1 start 08:59:32Z (4 s early); batch 3 start 09:05:24Z is
176 s after batch-2 start (4 s early); batch 5 start 10:02:24Z is
179 s after batch-4 start 09:59:25Z (1 s early). Batch 4 start
09:59:25Z is exactly the latest quoted reset (below); batches 6
(181 s), 7 (180 s) and 8 (183 s) held the ≥3-minute rule.
Intra-batch spacing was 36–37 s at every step.

Refusals (verbatim, batch 3 — walkthrough comments flipped in place
to the rate-limited form within ~1 min of each fire; no separate
refusal comments): #309 walkthrough 7800727275 — "Review limit
reached … Next included review available in 54 minutes." (run
`f327b8b7` on `5263c55a`); #305 walkthrough 7797614027 — "…in 53
minutes."; #303 walkthrough 7795840536 — "…in 52 minutes." Three
consecutive explicit refusals engaged the stop rule; firing paused
until the latest quoted reset (≈09:59:25Z), then resumed per
(quote resets). The landed #306 review records the pool mechanics:
"up to 1 included review per hour; 0 remain after this review" —
the single slot converted batch 1's first fire, and #310's landing
(6389045594, same availability note) consumed the post-reset slot.
Post-reset fires (#132/#185, batches 5–8) drew no landing and no
visible refusal at settle (walkthrough lengths unchanged across
paced polls): silent-pending, drop-vs-queue indistinguishable from
PR comments (R19 caveat); the older-set walkthroughs already sat in
rate-limited form from Dec 16 fires, so a re-render flip would have
been visible as a length change and none occurred. No re-fire was
made on any accepted/silent fire this run. **Not fired at settle:
#293, #294** (settle bound after batch 8; check-first verified
eligible — bodied-on-head 0 — and carried to the next window).
Pre-fire bot history on #307/#308 (06:55–07:05Z chat `Rate Limit
Exceeded` replies 7798085381/7798107252, reset 07:14:01Z) predates
this run's fires. #310's fire drew in-progress ("Currently
processing new changes", walkthrough 7800788179 flipped 10:01:11Z)
then the landing above — no stacked-skip text this time.

Check-first: batch 1 (08:59:27Z) #306/#307/#308 bodied-on-head
0/0/0; batch 2 #300 0 (bodied-any 6385512076 on superseded
`185c81a9`), #301 0, #302 0; batch 3 #309/#305/#303 0/0/0;
batch 4 #132/#185/#310 0/0/0 (bodied-any on superseded commits);
batches 5–8 all 0 on current heads (#288/#290 bodied-any on
superseded commits only). Skipped check-first-bodied: none.

Seat accounting (attributed chat sends this run): 24 trigger fires
(batches 1–8) + 1 #185 CI comment (7800726506) + 1 #304 close
comment + 6 disposition thread replies (#306 ×2: 4959803243,
4959809780; #300: 4959816262; #132: 4959823099; #310 ×2: 4960504410, 4960511940)
= 32 delivered. Four first-attempt replies to a wrong endpoint
404'd undelivered (09:14:12–09:15:58Z), retried successfully paced
≥35 s after the 09:14:01Z chat reset — disclosed, not counted.

### #306 landed review dispositions (6388145782, 09:06:59Z on `da48c1f0`)

Two Major inline findings; each verified against code on the
reviewed head before any fix.

- **F1 inline 4959700770 @ dialog.tsx:172 — G3 assertion stale:
  VALID, FIXED (commit `6aeaa312`, FF `da48c1f0..6aeaa312`).**
  `tests/plane16b/d.ts` on the reviewed head: 24 passed / 1 failed
  exit 1, sole failure G3 (literal `(el) => el.isConnected`
  gone). Fix: G3 asserts `(el) => isLiveFocusCandidate(el)`
  capture callbacks; disconnected-skip stays pinned behaviourally
  by the firstConnected rows. Gates: fixed head plane16b/d
  **25/0 exit 0**, plane20/f **17/0**, tsc/eslint clean; detached
  base `a5307ccc` original G3 passes 25/0 — test-maintenance
  update (fail-base is the reviewed head, CR300 precedent, stated
  in the commit). Thread reply 4959803243.
- **F2 inline 4959700778 @ tests/plane20/f.ts:55 — seq-551
  registration: VALID observation, BY-DESIGN deferral.** Wiring
  (test:plane20 mapping/chain/scoped-gate) is coordinator-owned
  at drain, disclosed in #306's Validation (sole checks.ts delta;
  #307/#308 same class); lanes must not edit shared
  tests/checks.ts. Bot follow-up 4959817884 concurs the constraint
  but does not mark addressed (stays OPEN-Atlas-wiring with
  CR290-F2). On-thread evidence reply 4959809780; no code change.

### #310 landed review dispositions (6389045594, 10:07:03Z on `866b766e`)

Two Minor inline findings on this addendum; verified against
addenda 6–7 texts before any fix. Both FIXED in this follow-up
commit; thread replies 4960504410 (F1), 4960511940 (F2).

- **F1 inline 4960423580 — bucket reconciliation: VALID, FIXED.**
  The 38 Lane E rows already carried Plane buckets (addendum 6
  CLOSE-main: Med#37–44 via PR225, Med#47 + Low#123/#179/#180/#188/
  #189/#249 via PR250; addendum 7 CLOSE-on-merge: Low#105/#112/#113
  via PR243, 20 further Low rows via PR250; addenda 8–10 silent on
  these keys, grep-verified). Plane section above restated: 23
  rows re-bucket CLOSE-on-merge → CLOSE-main, 15 stay, BUG17-C1
  first bucketed; totals 323/3/56/3/2+1sub/31 = 418, each key in
  exactly one bucket. Findings totals unchanged.
- **F2 inline 4960423623 — base-pin setup docs: VALID, FIXED.**
  Reproduction section now states `tests/plane19/g.ts` is absent
  from the `a5307ccc` tree and was copied into the detached base
  worktree before the base pin run.

### Pre-existing on-head findings dispositioned (fired set, read this run)

- **#300 follow-up 4958171055 (CR300-F2 thread): VALID, FIXED
  (`77bf37e2`, FF `ddda73ca..77bf37e2`).** Warning still said
  "earlier values were shadowed"; lookup's exact tier can retain
  an early value ($P1R=100 vs padded 200), misreporting the
  winner (bot: "I'm not marking this finding as addressed yet").
  Wording → "some values were shadowed" (message + doc + 5
  expectations). Pin `cargo test duplicate_keyword`: reviewed
  head `ddda73ca` with updated expectations **1 passed / 2
  failed**; fixed head **3 passed / 0 failed** (own cargo target
  pruned same command). Reply 4959816262. Sibling follow-up
  4958167151 is a bot learning shell (concurred stance) — no
  action.
- **#132 inline 4936113545 @ publisher-attestation.ts (2026-12-15):
  ALREADY FIXED on head `1a15b777`.** `canonicalJsonAt` throws
  TypeError on non-finite numbers (:227-229; depth cap :231);
  probe this lane: Infinity throws, -Infinity throws, null
  distinct. Reply 4959823099. Inline 4958204286 (CR132-I1
  classify-first) and 4958204298 (CR132-I3 keyId-in-payload)
  verified present on head (loader.ts:217-244 needsAttestation
  gate; payload `keyId=` :276) — R19 fixes carried by round-2
  commits; 4958272137 is the bot's recorded learning concurring
  the depth-guard arm was intentional. CR132-A1/A2 not
  re-verdicted on `1a15b777` (carried STILL).
- **#185 on-head inline ×6 (review 6378843480 lineage): Lane B
  dispositions verified in code on `b104c2e8`; no Lane R code.**
  4952024715 dead-code wrapper FIXED (`#[cfg(test)]` updater.rs:434);
  4952024733 native prompt FIXED via dialog-gate routing (head
  commit + main.rs:397-406 independent first-launch claim);
  4952024748 cancel-quit disarm FIXED (updater.rs:1233 signal,
  test :3287); 4952024768 ARMED_UPDATE test isolation FIXED
  (test lock :2371; bot "Thanks for fixing" 4957604118);
  4952024806 render-failure backup FIXED (main.tsx:79-88 commit
  signal). 4952024786 Ed25519-on-Ventura VALID but OPEN by owner
  deferral on thread (bot 4957603450 "not marking addressed";
  WebCrypto-only channel.ts:497 unchanged) — keys STILL/deferred,
  Lane B owns. All six threads already carry Lane B replies.
  Bot tip shell 7800734769 on the Part 2 CI comment: no findings,
  no action.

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

Counts after refresh: CLOSE-main **323** (+24) + CLOSE-verify 3
(unchanged) + CLOSE-on-merge **56** (−16 net) + CLOSE-on-staging-drain 3
(unchanged) + CANCEL **2** rows + 1 sub-scope (unchanged) + OPEN **31**
(−7) = **418** ✓. OPEN 31 = Low 31 (no High/Med rows).

Reconciliation (CodeRabbit review 6389045594 F1 on this addendum,
verified this lane): the 38 Lane E rows were NOT bucket-less — they
have carried Plane buckets since addenda 6–7 (addenda 8/9/10 never
mention them, grep-verified this lane, so that membership carried
into addendum 10's 417 unchanged):
Med#37–44 CLOSE-main via PR225 (addendum 6:460), Med#47 + Low#123,
#179, #180, #188, #189, #249 CLOSE-main via PR250 (addendum 6
CLOSE-main list) — 15 rows already in addendum 10's CLOSE-main 299;
Low#105, #112, #113 CLOSE-on-merge via PR243 and Low#106–109, #114,
#116–118, #122, #190–192, #194–196, #204–206, #243, #250
CLOSE-on-merge via PR250 (addendum 7:417) — 23 rows in addendum 10's
CLOSE-on-merge 72. The findings ledger kept all 38 STILL until Lane
E's R20 re-verification on `a5307ccc`; the Plane ledger had them
close-ready since R16/R16b. This refresh reconciles the two: the 23
re-bucket CLOSE-on-merge → CLOSE-main (fixed on main, no longer
merge-gated), the 15 stay, and BUG17-C1 (cohort outside the 417 in
addendum 10) is bucketed for the first time. Net Plane growth is
therefore +1 (417 → 418), not +39; each key sits in exactly one
bucket.

- **CLOSE-main +24:** 23 Lane E Low rows re-bucketed from
  CLOSE-on-merge (list above; already fixed/wired on `a5307ccc` per
  #308) + BUG17-C1 from cohort-outside-417 (rides merged #281). The
  other 15 Lane E rows (Med#37–44, #47, Low#123, #179, #180, #188,
  #189, #249) were already CLOSE-main — no move, findings-ledger
  STILL→FIXED only. Atlas should spot-check against Plane before
  applying, as with prior addenda.
- **CLOSE-on-merge −23 +7 = −16 net (72 → 56):** out: the 23 Lane E
  Low rows above. In: Low#11 (#308), Low#73/#74/#75/#77/#78/#211
  (#307; #77/#78/#211 dual-cited #308, counted once). Low#207 stands
  inside the prior 72 (rides #132 drain; #132 head now `1a15b777`,
  drain-ready — no count change this addendum).
- **OPEN 38 → 31 derivation:** remainder 13 loses Low#11, #73, #74,
  #75, #77, #78, #211 → remainder 6 (Low#2, #3, #4, #5, #7 stay OPEN
  per Lane E evidence — probe/harness/CI/gate lanes; Low#64 stays
  Atlas-owned shared-pin OPEN); Atlas roster 25 unchanged. 25 + 6 =
  31 ✓.
- **Cohort outside the 418 (unchanged conventions):** CR300-F1…F4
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
  `5263c55a` content 115/0 exit 0; detached `a5307ccc` 115/0 exit 0
  (the transplanted `tests/plane19/g.ts` copied into the detached
  base worktree first — the file is absent from the `a5307ccc` tree;
  pin file only, nothing stashed, node_modules symlinked read-only
  and removed before commit); `eslint --max-warnings 0` +
  `tsc --noEmit` clean on head.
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

