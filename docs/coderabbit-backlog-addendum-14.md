# CodeRabbit backlog addendum 14 — Lane R paced triggers + main-move check (Round 23)

Branch `plane23/coderabbit-resume14`, stacked on
`plane22/coderabbit-resume13` ([PR #331](https://github.com/smitpatel316/Titer/pull/331),
itself stacked on `plane21/coderabbit-resume12`
[PR #322](https://github.com/smitpatel316/Titer/pull/322)). This addendum
records the Round 23 Lane R run against `origin/main` `e5b6824b` (2.7.1,
re-fetched at lane start 2026-12-17T15:15Z, verified
`origin/main` = `e5b6824b0ebea16cdf1a401c4ba1794622a50f43`): paced
`@coderabbitai review` trigger fires on the held first-review priority
set (#318/#320/#321/#323–#336, #317 check-first), disposition of every
`coderabbitai[bot]` comment/review/inline on the fired set plus
pre-existing unread, a main-move merge forecast, and the consolidated
bucket refresh from addendum 13. Bot login `coderabbitai[bot]`. No Plane
texts were read (no Plane CLI on this Mac, as in addenda 7–13); close-out
lists key off #216 rows plus R21–R23 round keys, for Atlas to apply.
`tests/checks.ts` was never edited by this lane except as noted under
Part 1 fixes on the #334 branch (Lane B approved hunks only).
Frozen paths untouched (`~/titer-220-wt`, `~/titer-271-artifacts`).

## Headline outcome

- **Part 1 — triggers: 17 fired, 1 landed (#318), 16 refused, 0
  silent at settle; #317 check-first skip (head already reviewed).**
  Landed review `6394329910` dispositions in Part 1 — F1/F2 VALID docs
  fixed FF `f0bb70b6`, F3 VALID fixed-in-stack (#327, +0 keys). #317
  residual VALID fixed FF `198daa94` (+0 keys, precedent). The
  post-reset resume (16:20:30Z) sent zero fires — check-first found
  #320/#321 already merged and #323 closed in the 15:38Z drain.
- **Part 2 — main-move check: `origin/main` was `e5b6824b` at lane
  start, then moved mid-wait.** `staging/2.7.2` merged
  2026-12-17T15:38:07–15:38:08Z → main `28e12d3c`. Forecasts vs
  `e5b6824b` (#326/#327/#328 package.json-only conflicts, rest clean)
  and vs `28e12d3c` for the still-open set (#331/#332/#333/#339 clean;
  #334 checks.ts/scoped-gate/package.json, #335 package.json-only,
  #336 package.json+scoped-gate conflicts) are in Part 2. No rebase
  attempted (parent/Atlas owns).
- **Part 3 — Round 23 round keys:** sweep137 A1–A4 fixed-new (+4,
  #336); coverage #335 crop fix fixed-new (+1); FlowJo #333 mock fix
  fixed-new +1 (test-infra); Low#16 patch #334 moves its Plane row
  OPEN-pending → CLOSE-on-merge (pending Atlas apply, no
  findings-ledger move); seq750 S8 narrowing (#332) no count move;
  #317 CR fixes carry 0 keys (addendum-12/13 precedent, restated).
  All pins re-run this lane (Part 3).
- **Backlog totals (pre-Part-1-findings derivations in Part 4):** from
  addendum 13's 581 keys (202 STILL / 371 FIXED / 4 INVALID / 4 STALE),
  +6 fixed-new round keys → 587 before Part 1 bot-finding moves.

## Part 1 — Paced triggers, bot read, dispositions

Pre-fire bot state (read this lane, 2026-12-17T15:15–15:18Z, before any
R23 Lane R fire; heads re-verified unchanged at 15:18:47Z):

| PR | head | Bot state at read |
|---|---|---|
| #317 | `c4b2218c` | Bodied review `6393052349` (14:17:41Z, on predecessor `389bc425`); 5 inlines (1 Major, 4 Minor) + 4 architecture rows — all fixed in `c4b2218c` (R22), bot follow-up replies 14:23–14:24Z, empty-body review on `c4b2218c` 14:24:30Z. Threads 4/5 resolved pre-lane; fifth (`4963539150` version validation): evidence reply `4964402266` (15:17:09Z) drew bot follow-up `4964430327` (15:18:59Z, "One length mismatch remains… I'm not marking the finding as addressed") + empty review `6394186417` on `c4b2218c`. VALID residual fixed FF `c4b2218c..198daa94` this lane (original-length `isClientVersion` gate + boundary pins; base pin-copied 17/1, head 18/0); evidence reply `4964457166` (15:20:52Z). No refire (head already reviewed; residual fixed on-branch). |
| #318 | `8e285b2b` | No reviews/inlines. Rate-limit refusal `7802920551` (10:26:41Z, "Next included review available in 59 minutes."). |
| #320 | `bdcb6a8d` | No reviews/inlines. Skip-form walkthrough `7803214691` (10:38:27Z). |
| #321 | `55d3a18a` | No reviews/inlines. Skip-form walkthrough `7803428734` (10:47:04Z). |
| #323 | `5634db38` | No reviews/inlines. Stacked on #318. Rate-limit refusal `7807171967` (13:16:52Z, "in 44 minutes"). |
| #324 | `ba1ad1de` | No reviews/inlines. Skip-form walkthrough `7807189990` (13:17:33Z). |
| #325 | `a088d70c` | No reviews/inlines. Skip-form walkthrough `7807222585` (13:18:48Z). |
| #326 | `70f20663` | No reviews/inlines. Stacked on #316. Skip-form walkthrough `7807274981` (13:20:43Z). |
| #327 | `b2d61af9` | No reviews/inlines. Stacked on #318. Skip-form walkthrough `7807279274` (13:20:52Z). |
| #328 | `fa2e1a0e` | No reviews/inlines. Stacked on #319. Skip-form walkthrough `7807284394` (13:21:04Z). |
| #329 | `424cdcac` | No reviews/inlines. Rate-limit refusal `7807317495` (13:22:19Z, "in 38 minutes"). |
| #330 | `6860106a` | No reviews/inlines. Skip-form walkthrough `7807378337` (13:24:37Z). |
| #331 | `7437104e` | No reviews/inlines. Rate-limit refusal `7809254987` (14:31:46Z, "in 34 minutes" ≈15:05:46Z); chat reply `7809355693` (14:35:09Z, analysis chain, no findings). |
| #332 | `ca04f14b` | No reviews/inlines. Stacked on #323. Rate-limit refusal `7810276247` (15:06:05Z, "Next included review available in 34 seconds." ≈15:06:39Z). |
| #333 | `034ec61b` | No reviews/inlines. Skip-form `7810368034` (15:09:04Z, <10 stars form). |
| #334 | `88fe241f` | No reviews/inlines. Skip-form `7810373880` (15:09:16Z, <10 stars form). |
| #335 | `cda98bc6` | No reviews/inlines. Skip-form `7810388472` (15:09:44Z, <10 stars form). |
| #336 | `6d4da79c` | No reviews/inlines. Skip-form `7810556930` (15:15:17Z, repo <10 stars form). |

Quota eligibility at lane start: addendum 13's R22 quotes converge on
resets 15:05:43–15:06:32Z (latest #329 flip + 40 min), corroborated by
#332's "available in 34 seconds" at 15:06:05Z. Lane start 15:15Z is past
every quoted reset, so the held first-reviews are eligible to fire.
Quota mechanics (addendum 12/13 pool line): up to 1 included review per
hour.

Trigger protocol this run: body exactly `@coderabbitai review`, one
fire per PR per batch, batches of ≤3, intra-batch ≥30 s (45 s used,
letting the bot answer), batch starts ≥3 min apart, check-first
immediately before every fire (skip a PR whose current head already
carries a bot review on that head). Priority order per brief: held
first-reviews #318/#320/#321, then #323–#336 in number order (#317
check-first only). Stop rule: after 2 consecutive explicit refusals,
stop and quote resets verbatim; resume at the quoted reset if within
lane budget, else stop and report. No re-fire on any fire within this
run.

### Trigger log

Check-first at 15:16:59Z: #317 skipped (bot review `6394186417`
empty-body on head `c4b2218c` at check time; head has since moved to
`198daa94` by the Part 1 residual fix — bodied review + confirmed
threads stand, no refire). Batch 1 fired from 15:20:07Z (batch-start
pacing measured from the 15:16:59Z check-first pass).

| Batch | PR | head | fire (UTC) | trigger comment | outcome at settle |
|---|---|---|---|---|---|
| 1 | #318 | `8e285b2` | 15:20:07 | 7810705541 | **review in progress** (flip 15:20:25Z on comment `7802920551`; stack-entry form) |
| 1 | #320 | `bdcb6a8` | 15:20:56 | 7810730451 | **refused — review limit** (flip 15:21:10Z, "Next included review available in 59 minutes." ≈16:20:10Z) |
| 1 | #321 | `55d3a18` | 15:21:44 | 7810755296 | **refused — review limit** (flip 15:21:55Z, "Next included review available in 58 minutes." ≈16:19:55Z) |
| 2 | #323 | `5634db3` | 15:23:12 | 7810800031 | refused (flip 15:23:23Z, "available in 56 minutes" ≈16:19:23Z) |
| 2 | #324 | `ba1ad1d` | 15:24:00 | 7810824259 | refused (flip 15:24:11Z, "available in 56 minutes" ≈16:20:11Z) |
| 2 | #325 | `a088d70` | 15:24:50 | 7810849309 | refused (flip 15:24:59Z, "available in 55 minutes" ≈16:19:59Z) |
| 3 | #326 | `70f2066` | 15:26:17 | 7810894914 | refused (flip 15:26:27Z, "available in 53 minutes" ≈16:19:27Z) |
| 3 | #327 | `b2d61af` | 15:27:07 | 7810919681 | refused (flip 15:27:16Z, "available in 53 minutes" ≈16:20:16Z) |
| 3 | #328 | `fa2e1a0` | 15:27:56 | 7810944745 | refused (flip 15:28:07Z, "available in 52 minutes" ≈16:20:07Z) |
| 4 | #329 | `424cdca` | 15:29:22 | 7810987599 | refused (flip 15:29:34Z, "available in 50 minutes" ≈16:19:34Z) |
| 4 | #330 | `6860106` | 15:30:11 | 7811012954 | refused (flip 15:30:21Z, "available in 49 minutes" ≈16:19:21Z) |
| 4 | #331 | `7437104` | 15:31:00 | 7811038641 | refused (flip 15:31:10Z on `7809254987`, "available in 49 minutes" ≈16:20:10Z) |
| 5 | #332 | `ca04f14` | 15:32:27 | 7811084302 | refused (flip 15:32:36Z, "available in 47 minutes" ≈16:19:36Z) |
| 5 | #333 | `034ec61` | 15:33:15 | 7811109715 | refused (flip 15:33:25Z, "available in 46 minutes" ≈16:19:25Z) |
| 5 | #334 | `88fe241` | 15:34:04 | 7811135255 | refused (flip 15:34:15Z, "available in 46 minutes" ≈16:19:15Z) |
| 6 | #335 | `cda98bc` | 15:35:32 | 7811180166 | refused (flip 15:35:44Z, "available in 44 minutes" ≈16:19:44Z) |
| 6 | #336 | `6d4da79` | 15:36:20 | 7811204866 | refused (flip 15:36:31Z, "available in 43 minutes" ≈16:19:31Z) |

Stop-rule record: Batch 1's #320+#321 were 2 consecutive refusals
after #318's acceptance (pool line on the landed review: "up to 1
included review per hour; 0 remain after this review",
`6394329910`). Disclosure: the pacing script detected refusals only
via *new* bot comment ids, but the bot flips refusals by *editing*
the existing response comment — so the script logged PENDING and
continued firing paced batches (all ≤3, intra ≥45 s, batch starts
≥185 s; every post-acceptance fire refused, flips verified this lane
via `updated_at`). No refused fire consumes quota and no PR was
fired twice, so no review slot was lost, but the strict
stop-after-2-consecutive-refusals halt was not machine-enforced past
Batch 1 — recorded here as-run. All 16 refusal quotes converge on
resets 16:19:15–16:20:16Z (latest #327 flip + 53 min). Resume: one
post-reset cycle armed for 16:20:30Z (paced re-fires in held-priority
order #320 → #321 → #323, edit-flip-aware detection this time, stop
after acceptance + 2 consecutive refusals).

**Resume outcome (16:20:30Z, this follow-up commit): zero fires
sent.** Check-first at resume start read #320 `MERGED`, #321
`MERGED`, #323 `CLOSED` — Atlas merged staging/2.7.2 to main
(`28e12d3c`, merges at 15:38:07–15:38:08Z, Part 2) during the wait,
so the held queue's head had already drained and no post-reset
landing was available to Lane R. The ≈16:20Z slot went unused by
this lane. Still-open unreviewed PRs from the held set are
#331/#332/#333/#334/#335/#336 (Part 2 forecasts vs `28e12d3c`); they
fire in the next round in priority order.

### #318 landed review dispositions (6394329910, 15:26:57Z on `8e285b2b`)

Three inlines (1 Major, 2 Minor), no architecture rows. Pool line:
"up to 1 included review per hour; 0 remain after this review."

- **F1 Minor inline `4964547080` @ `docs/seq750-analysis.md:229` —
  VALID, FIXED (docs).** `Plotly.purge` is synchronous; §4.1 now
  limits the guarantee to purge-*call* ordering inside the span,
  notes the `catch` lets cleanup continue on purge failure, and
  retains late layer-commit risk as unverified. Fixed FF
  `8e285b2b..f0bb70b6` on `plane21/seq750` (verified by push output +
  `git ls-remote`; `gh pr view` lagged at reply time). Pin
  `tests/plane21/seq750.ts` unchanged: **11 passed / 0 failed** on the
  fixed head. Reply `4964715995` (15:38Z). Counted fixed-new
  lane-code (Part 4 convention).
- **F2 Minor inline `4964547102` @ `docs/seq750-analysis.md:237` —
  VALID, FIXED (docs).** `showing`/`shown` bracket the
  `blocking_show_with_result()` *call*; §4.2 and the §6 proof
  criterion (was lines 289–290) now claim only in-flight-call
  evidence, with sheet visibility/overlap expressly needing GUI
  observation. Same fix commit `f0bb70b6`, reply `4964716295`.
  Counted fixed-new lane-code (Part 4 convention).
- **F3 Major inline `4964547110` @ `tests/plane21/seq750.ts:20` —
  VALID on the standalone #318 head, FIXED-IN-STACK (no #318 code
  change).** Mechanism verified this lane: gate-surface FAILs (1
  failure, orphan) on #318 head, PASSes (0 failures, 313 inventoried)
  on stacked #327 head `b2d61af9`, which adds `test:plane21` + the
  `npm test` chain link. Repo wiring on #318 would unwind the drain
  design (#327 interim wiring + #329 union script). The remaining
  `tests/checks.ts` registration + scoped-gate leg are Atlas drain
  wiring tracked OPEN as Low#64 (shared `checks.ts` Atlas-held for
  the #334 apply; Lane R made no `checks.ts` edit on #317/#318).
  Evidence reply `4964716594`. Already counted in addendum 13
  (drain-wiring seq750 fixed-new) — **+0 new keys** (Part 4).

Bot follow-ups after the fix replies (read this lane, 16:20Z): F3
`4964730487` (15:39:09Z) concurs #327 fixes the orphan failure in
stack and Low#64 tracking stands ("not marking addressed" = standalone
head still fails by design). F1 `4964743517` (15:39:59Z) and F2
`4964756839` (15:40:50Z, + learning recorded) confirm the `f0bb70b6`
wording addresses each finding; their "still pointed to `8e285b2b`"
notes raced GitHub head-oid lag (push confirmed by `git ls-remote`
`f0bb70b6` at 15:38Z; empty follow-up reviews to 15:40:50Z). No new
residual on #318. **Carry status:** staging/2.7.2 merged at
15:38:08Z from the pre-fix head — neither `f0bb70b6` (doc) nor
`198daa94` (#317 gate) is an ancestor of `origin/staging/2.7.2` by
sha or content (`origin/main` still carries the old "cannot land
after" line and the normalize-first verifier; Atlas's drain
reconcile `c3267720` evolved the #317 pin separately, 21 checks on
main). The fixes stand as lane actions with thread replies; whether
to carry them as post-drain follow-ups is Atlas's call.

### Pre-existing #317 residual (bot follow-up on R22 fix)

Read this lane: bodied review `6393052349` (R22) + 5 inlines verified
against `c4b2218c` (Part 3). One thread (`4963539150`) drew bot
follow-up `4964430327` after this lane's evidence reply — VALID
residual (100-char limit checked after `v`-stripping), fixed FF
`c4b2218c..198daa94` this lane, reply `4964457166`. Counted 0 keys
(addendum-12/13 precedent, Part 3). Pre-existing #316/#319 bot
findings were spot-verified unchanged this lane (bodied reviews on
predecessor heads, R21-fixed + bot-confirmed per addendum 13) — not
in the fired set, no action owed.

Verdict summary: every bot artifact on the fired set was read
(landed review + 3 inlines on #318; #317's 5 inlines + follow-up;
16 refusal flips; skip-forms). VALID-fixed: #318 F1/F2 (fixed-new
lane-code ×2), #318 F3 (fixed-in-stack, already counted), #317
residual (fixed, +0 precedent). VALID-unfixed: none. INVALID: none
found. STALE: none (no finding sat on a superseded head without a
fix path).

## Part 2 — Main-move check + merge-tree forecasts

`git fetch origin --prune` at 2026-12-17T15:15Z:
`origin/main` = `e5b6824b0ebea16cdf1a401c4ba1794622a50f43` (unchanged
from addendum 13's base; 2.7.2 not yet merged).
`origin/staging/2.7.2` = `b263406c489cc37ba0e2a32d4432000194d0771a`
(unmerged; frozen gate worktree untouched). Because main has not moved,
the conditional forecast runs against `e5b6824b` as the current-main
baseline (`git merge-tree --write-tree --name-only origin/main
origin/<branch>` per PR, this lane):

| PR | Branch | vs `e5b6824b` |
|---|---|---|
| #316 | `plane21/cr-security-remainder` | clean |
| #317 | `plane21/signing-ceremony` | clean |
| #318 | `plane21/seq750` | clean |
| #319 | `plane21/cr-atlas25` | clean |
| #320 | `plane21/sweep135` | clean |
| #321 | `plane21/coverage` | clean |
| #322 | `plane21/coderabbit-resume12` | clean |
| #323 | `plane22/seq750-22` (stacked #318) | clean |
| #324 | `plane22/coverage` | clean |
| #325 | `plane22/flowjo-comp-e2e` | clean |
| #326 | `plane22/drain-fix-b` (stacked #316) | **conflict — `package.json` only (mechanical)** |
| #327 | `plane22/drain-fix-seq750` (stacked #318) | **conflict — `package.json` only (mechanical)** |
| #328 | `plane22/drain-fix-c` (stacked #319) | **conflict — `package.json` only (mechanical)** |
| #329 | `plane22/drain-prep` | clean |
| #330 | `plane22/sweep136` | clean |
| #331 | `plane22/coderabbit-resume13` | clean |
| #332 | `plane23/seq750-23` (stacked #323) | clean |
| #333 | `plane23/e-flowcomp2` | clean |
| #334 | `plane23/low16-parse5` | clean |
| #335 | `plane23/coverage` | clean |
| #336 | `plane23/sweep137` | clean |

The three conflicts are the interim drain-wiring edits to the
`test:plane21` script line, expected to dissolve into the single union
script at drain (#329); no other file conflicts. Forecasts against a
future merged 2.7.2 main were not run (main has not moved; Atlas owns
the rebase). #310 is CLOSED (2026-12-17T14:11:38Z, unmerged, head
`7b1115be`); its bot findings were dispositioned report-only in
addendum 13 Part 1 and move nothing here.

**Post-drain update (16:20Z, this follow-up commit): `origin/main`
moved during the resume wait.** `staging/2.7.2` merged at
2026-12-17T15:38:07–15:38:08Z → `origin/main` =
`28e12d3c1eb2b38009d04bb1d1fbb67732b26e0c` ("Merge staging/2.7.2:
sweeps 135-136, CodeRabbit R21-22, coverage (2.7.2)"), re-fetched
16:20:35Z. Merged in that drain: #316/#318/#319/#320/#321/#324/#325/
#329/#330. Closed unmerged (superseded by the staging merge):
#317/#322/#323/#326/#327/#328. Merge-tree forecasts vs the new main
`28e12d3c` for the still-open held set (this lane, same method):

| PR | Branch | vs `28e12d3c` |
|---|---|---|
| #331 | `plane22/coderabbit-resume13` | clean |
| #332 | `plane23/seq750-23` | clean |
| #333 | `plane23/e-flowcomp2` | clean |
| #334 | `plane23/low16-parse5` | **conflict — `package.json` + `tests/checks.ts` + `scripts/scoped-gate.mjs`** (expected: Atlas-held patch vs the 25-pin apply; Atlas rebases/applies at drain per its PR body) |
| #335 | `plane23/coverage` | **conflict — `package.json` only (mechanical)** |
| #336 | `plane23/sweep137` | **conflict — `package.json` + `scripts/scoped-gate.mjs`** (wiring files changed in 2.7.2) |
| #339 | `plane23/coderabbit-resume14` (this addendum) | clean |

New PRs opened around the drain (#337/#338/#340/#341/#342,
sweep-135 follow-up lanes) are outside this lane's brief set and
were not fired or forecast here. No rebase attempted by Lane R
(parent/Atlas owns).

## Part 3 — Round 23 round keys (lane-reported, signature-spot-checked + pins re-run)

- **sweep137 A1–A4 (#336, fixed-new ×4):** A1 categorical level reads
  (`entryLevelKeys`/`categoricalLevels`/`renameLevel`) skip short-row
  `undefined` cells instead of throwing; A2 dup-name refresh identity;
  A3 floating-note search; A4 sparse audit gate. Pin
  `tests/plane23/a.ts` re-run this lane (own detached worktrees,
  `node_modules` symlinked read-only from the main checkout, links
  removed with the worktrees): base `e5b6824b` with the pin copied in
  **10 passed / 11 failed**, head `6d4da79c` **21 passed / 0 failed**.
- **Low#16 parse5 promotion (#334, Plane row move, no findings-ledger
  key):** replaces the three fixed-point strip+regex script-count
  sites in `tests/checks.ts` with original-parse counting
  (`scriptElements16` via parse5) and promotes `parse5` to
  devDependency. Pin `tests/plane23/b.ts` re-run this lane: base
  `e5b6824b` (pin copied in) **6 passed / 2 failed** (both FIX rows),
  head `88fe241f` **8 passed / 0 failed**. Labelled source-contract /
  wiring: the pin proves the counting sites changed and old/new
  counting agree on the real artifacts; production behaviour is
  unchanged. Atlas applies at drain (staging already changed
  `checks.ts` via the 25-pin apply); Lane R touched `checks.ts` on
  this branch only if Part 1 fixes required it (see Part 1).
- **Coverage crop fix (#335, fixed-new ×1):** malformed/full-frame
  crop patches on rects/pictures now refuse loudly in
  `validateDrawingPatch` (+ only-a-picture guard) instead of silently
  dispatching no-ops. Pin `tests/plane23/c.ts` re-run this lane: base
  **72 passed / 3 failed** (exactly FIX E9/E10/E11), head `cda98bc6`
  **75 passed / 0 failed / 0 skipped**. The remaining 72 checks are
  pass-both-ways characterization (×0).
- **FlowJo comp2 mock fix (#333, fixed-new ×1, test-infra):** the
  headless mock's spillover lookup now implements
  `$SPILLOVER > $SPILL > bare SPILL > $COMP` precedence. Pin
  `tests/plane23/e.ts` re-run this lane: base **29 passed / 2 failed**
  (mock-precedence FIX row + spec-exists row), head `034ec61b`
  **37 passed / 0 failed**. The comp2 spec itself is an extension
  (×0 defect keys beyond the mock fix).
- **seq750 §8 narrowing (#332 on #323): no count move.** Zero new
  `.ips` since `034908`; both residuals held; narrowing-not-fix, the
  already-tracked narrowing key keeps its §7 evidence updated (§8).
- **#317 CR fixes (R22 `c4b2218c` + R23 residual `198daa94`): 0 keys**
  (addendum-12/13 precedent: bot fixes on lane-new code carry no
  ledger keys). R23 verified all five R22 inline threads against the
  fix diffs; four were already resolved. The fifth (`4963539150`,
  version validation) drew a VALID residual from the bot's follow-up
  (`4964430327`: 100-char limit checked after `v`-stripping, so a
  101-char v-prefixed version passed offline verification while the
  web client rejects it) — fixed FF `c4b2218c..198daa94` this lane
  (`isClientVersion` original-length gate at both call sites +
  boundary pins; base `c4b2218c` pin-copied 17/1, head 18/0,
  `node --check` clean; evidence reply `4964457166`). Per the
  precedent it moves no STILL/FIXED count (Part 4).

## Part 4 — Updated cumulative totals (derivations stated)

Findings totals, conserving from addendum 13's 581 keys (202 STILL =
High 4 + Med 56 + Low 140 + 3 unclassified CR keys − 1 BUG17-C1 notation
carried forward; 371 FIXED; 4 INVALID; 4 STALE):

- **6 fixed-new round keys (CLOSE-on-merge via their PRs, cohort
  outside the 418):** sweep137 A1–A4 via #336; coverage crop fix via
  #335; FlowJo mock fix via #333 (test-infra). FIXED 371 + 6 = 377.
  STILL unchanged at this step (round keys never entered STILL).
- **Low#16 (#334): no findings-ledger move** — Plane-row move only
  (below); counted in neither STILL nor FIXED.
- **seq750 §8 narrowing update: no count move** (key already tracked;
  defect explicitly not fixed).
- **#317 CR fixes: 0 keys** (Part 3).
- **Part 1 bot findings (convention stated):** valid-and-fixed
  findings on the landed review count as **fixed-new labelled
  lane-code**; valid-and-unfixed would count STILL-new. Applied:
  #318 F1 + F2 fixed this lane → **+2 fixed-new (lane-code)**. Two
  stated exceptions: #318 F3 is valid but its fix (stacked #327
  wiring) was already counted fixed-new in addendum 13 — re-counting
  would double-count, **+0**; the #317 residual is covered by the
  addendum-12/13 precedent (bot fixes on lane-new code carry 0 keys),
  **+0**. No valid-unfixed → **0 STILL-new**.

Final: STILL **202** (High 4, Med 56, Low 140, +3 unclassified CR keys,
−1 BUG17-C1 notation) / FIXED 371 + 6 + 2 = **379** / INVALID **4** /
STALE **4**. Total 202 + 379 + 4 + 4 = **589** = 581 + 6 + 2 ✓.

## Plane close-out-ready list (refresh for Atlas)

From addendum 13 (CLOSE-main 323 / CLOSE-verify 3 / CLOSE-on-merge 61 /
CLOSE-on-staging-drain 3 / CANCEL 2 rows + 1 sub-scope /
CLOSE-main-production-pending-Atlas-pin-apply 25 / OPEN 1 = 418),
Round 23 makes exactly **one Plane-row move**: Low#16 (patch authored
as #334, pending Atlas apply at drain) moves from the
pending-Atlas-pin-apply cohort into CLOSE-on-merge. Low#64 remains the
sole OPEN row (Atlas wiring owed; interim stacked wiring in
#326/#327/#328 does not register the shared gate). The 418 is conserved:

CLOSE-main **323** + CLOSE-verify 3 + CLOSE-on-merge **62** (61 + Low#16)
+ CLOSE-on-staging-drain 3 + CANCEL **2** rows + 1 sub-scope +
CLOSE-main-production-pending-Atlas-pin-apply **24** (25 − Low#16) +
OPEN **1** (Low#64) = **418** ✓.

Post-drain note (16:20Z): staging/2.7.2 merged to main (`28e12d3c`)
during this lane's resume wait, carrying the #316–#330 cohort.
Findings-ledger counts are unaffected by merges (fixed-new keys were
counted at fix time; Part 4 stands). The lane-attributable Plane move
above (Low#16 only) is unchanged; migration of merged-PR rows from
CLOSE-on-merge to CLOSE-main is Atlas's drain bookkeeping and is not
recomputed here (Plane unreachable from this Mac, as in addenda
7–13).

Cohort outside the 418, additions this round: sweep137 A1/A2/A3/A4;
coverage crop fix; FlowJo mock fix. Unchanged: CR300-F1…F4, CR132-I1…I6,
CR132-A1/A2 OPEN, CR290-F2 OPEN, proportion-ci residual, CR303 union
keys, sweep135 A1/A2, sweep136 A1–A3, drain-wiring b/seq750/c, R21
coverage-pin key, seq750-narrowing key (OPEN, narrowing only, §8
evidence updated by #332).

## Reproduction / gates / what was NOT run

- Pre-fire bot state reproduced this lane from `gh api` (Part 1).
  #317's five findings verified against `c4b2218c` diffs this lane
  (`git show`: `isSemverShape` client-parity + parent `startup` gate
  in the verifier; bridge-signing/mode-700/flip-checklist text in the
  ceremony doc; `tests/plane21/f.ts` pin rows). R23 residual fix
  re-verified both ways in own detached worktrees: base `c4b2218c`
  (new rows copied in) 17/1 exit 1, head `198daa94` 18/0,
  `node --check` clean; FF push `c4b2218c..198daa94` verified by
  `gh pr view 317` head oid.
- R23 pins re-run this lane in own detached worktrees (`node_modules`
  symlinked read-only from the main checkout, links removed before
  worktree removal, nothing stashed): `tests/plane23/a.ts` base
  `e5b6824b` (pin copied in) 10/11 exit 1, head `6d4da79c` 21/0;
  `tests/plane23/c.ts` base 72/3 (E9–E11), head `cda98bc6` 75/0/0;
  `tests/plane23/e.ts` base 29/2, head `034ec61b` 37/0;
  `tests/plane23/b.ts` base 6/2, head `88fe241f` 8/0. Merge-tree
  forecasts vs `e5b6824b` for all 21 open swarm PRs (Part 2).
  Part 1 fix gates (own detached worktrees, symlinks removed with
  them, nothing stashed): #317 residual — verifier `node --check`
  clean, `tests/plane21/f.ts` base `c4b2218c` (new rows copied in)
  17/1 exit 1, head `198daa94` 18/0, FF pushes verified by push
  output + `git ls-remote` + `gh pr view` (the #318 `gh pr view`
  lagged the push at reply time; ls-remote confirmed `f0bb70b6`);
  #318 docs — `tests/plane21/seq750.ts` pin unchanged 11/0 on the
  fixed head (docs-only fix, no behaviour change, no FAIL-base row
  expected), gate-surface FAIL 1 on #318 head vs PASS 0 on #327 head
  `b2d61af9` (F3 mechanism both ways). Resume cycle: check-first
  reads at 16:20:30Z (`#320 MERGED`, `#321 MERGED`, `#323 CLOSED`)
  — zero fires sent, no gates owed. Post-drain re-survey (16:20:35Z
  fetch): main `28e12d3c`, merge-tree forecasts vs new main for
  #331/#332/#333/#334/#335/#336/#339 (Part 2), bot follow-up verdict
  lines on #318 read (`4964730487`/`4964743517`/`4964756839`), carry
  grep on `origin/main` (old doc line + normalize-first verifier).
- NOT run this lane: full `npm test` chain / `tests/checks.ts` as a
  whole (shared file untouched by Lane R beyond any Part 1 #334 fix);
  cargo (no Rust touched by any Part 1 fix unless noted; disk guard
  held — if a fix required cargo it ran with same-command prune above
  the 12 GiB floor); Playwright specs themselves (pin-level oracles
  re-run here, browser legs lane-reported); live WebKit/Xvfb/mac-gate
  runs (absent hosts, as in addenda 11–13); any `release.yml` workflow
  execution; full coverage suites (disk: 16 GiB available at lane
  start, below the 20 GiB decision threshold — quoted baselines only).
- Disk: 16 GiB available at lane start (`df -h` / `/System/Volumes/Data`,
  92% capacity); no heavy builds run; every pin worktree removed in
  the same command that created it; addendum worktree `/tmp/r23r-wt`
  removed at close. Frozen paths untouched (`~/titer-220-wt`,
  `~/titer-271-artifacts`, main checkout). `main`, `staging/2.7.2`,
  and tags never pushed; #310 never pushed/replied (report-only;
  closed unmerged 2026-12-17T14:11:38Z).
- Next window: still-open held first-reviews #331/#332/#333/#334/
  #335/#336 fire paced against new main `28e12d3c` (forecasts in
  Part 2; #334/#335/#336 need Atlas rebase/apply first) before any
  re-fire of merged heads; Atlas decides carry of the two R23 lane
  fixes not in the drain (`f0bb70b6` doc, `198daa94` length gate —
  Part 1 carry status); Low#64 two-half wiring incl. checks.ts
  registration + scoped-gate leg and Low#16 #334 apply remain
  Atlas-held; first CI execution of amended `release.yml` still
  pending from #316.
  Seat accounting (attributed sends this run): 17 trigger fires +
  2 evidence replies on #317 (`4964402266` pre-residual +
  `4964457166`) + 3 disposition replies on #318 + 0 resume-cycle
  fires (targets merged/closed at check-first) + this addendum
  PR's single paced fire at push (`7811302255`, refused "available
  in 40 minutes", recorded in the PR body).
