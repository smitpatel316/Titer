# CodeRabbit backlog addendum 13 — Lane R #310 read + paced triggers (Round 22)

Branch `plane22/coderabbit-resume13`, stacked on
`plane21/coderabbit-resume12` ([PR #322](https://github.com/smitpatel316/Titer/pull/322),
itself stacked on `plane20/coderabbit-resume11`
[PR #310](https://github.com/smitpatel316/Titer/pull/310)). This addendum
records the Round 22 Lane R run against `origin/main` `e5b6824b` (2.7.1,
re-fetched at lane start, verified `origin/main` =
`e5b6824b0ebea16cdf1a401c4ba1794622a50f43`): a report-only read of every
`coderabbitai[bot]` comment/review/inline on #310, paced trigger fires on
the held R21 priority set (#317/#318/#320/#321), then the new R22 set
(#323–#330), then check-first refires only if quota clearly allows, and
the consolidated bucket refresh from addendum 12. Bot login
`coderabbitai[bot]`. No Plane texts were read (no Plane CLI on this Mac,
as in addenda 7–12); close-out lists key off #216 rows plus R21/R22 round
keys, for Atlas to apply. `tests/checks.ts` was never edited; no #310
branch was pushed to and no reply was posted on #310 (report-only).
Frozen paths untouched (`~/titer-220-wt`, `~/titer-271-artifacts`).

## Headline outcome

- **Part 1 — #310 bot read (report-only): the only actionable findings
  are two Minor inlines from review `6389045594`, both VALID and already
  FIXED on #310's head in R20 (commit `dd7e90a8`), bot-confirmed
  addressed, and already counted in addenda 11–12.** Filed-for-Atlas
  list with exact thread ids in Part 1 below. No STILL-new,
  no fixed-new arises from #310 in this round.
- **Part 2 — triggers: 12 fired, 1 landed (#317), 11 refused, 0 silent
  at settle.** Each batch after Batch 1 stopped on 2 consecutive
  refusals per the stop rule; every quoted reset lands ≈15:05–15:06Z.
  #317's landed review (9 findings) dispositions in Part 2 — all VALID,
  all fixed FF `389bc425..c4b2218c`. #316/#319/#322 refires skipped:
  quota does not clearly allow (all post-#317 fires refused) and their
  heads are the R21-confirmed fix commits.
- **Part 3 — pre-existing #316/#319/#322 bot findings: all already
  fixed and bot-confirmed in R21** (verified in heads this lane);
  nothing unfixed carried forward. See Part 2 dispositions.
- **Backlog totals:** from addendum 12's 575 keys (202 STILL /
  365 FIXED / 4 INVALID / 4 STALE), Round 22 adds sweep136 A1–A3
  fixed-new (+3) and the three drain-prep gate-wiring fixes labelled
  fixed-new (+3), seq750 §7 narrowing update with no count move,
  coverage characterization and FlowJo-comp extension with x0 defect
  keys, and #310's two findings with no move (already counted).
  Fire-landing dispositions from Part 2 may add round keys; final
  derivations under Part 4.

## Part 1 — #310 bot read (report-only; filed for Atlas)

Method: `gh api` GETs for `issues/310/comments` (3), `pulls/310/comments`
(5), `pulls/310/reviews` (4), filtered to `coderabbitai[bot]`. Heads at
read time: #310 `7b1115be` (base `plane19/coderabbit-resume10`). No
pushes to that branch and no replies on its threads this run (Atlas
owns it); head `7b1115be` is an ancestor of `e5b6824b` (verified
`merge-base --is-ancestor`), so the addendum-11 text reviewed here is
already on main.

| Bot artifact | Exact ids | Content |
|---|---|---|
| Walkthrough issue comment | `7800788179` (2026-12-17T09:01:50Z) | "Review skipped" auto-review form for commit `866b766e` + walkthrough/risk summary. No findings. |
| Bodied review | `6389045594` (COMMENTED, on `866b766e`, 2026-12-17T10:07:03Z) | Actionable-inline index of the 2 Minor findings below. |
| Inline F1 | `4960423580` @ `docs/coderabbit-backlog-addendum-11.md:180` (on `866b766e`) | Minor · Data Integrity & Integration · Heavy lift — "Reconcile the CLOSE-main +39 keys with their earlier Plane buckets" (Med#37 in addendum-6 CLOSE-with-evidence list; Low#106 in addendum-7 CLOSE-on-merge list; restate totals so each key sits in exactly one bucket). |
| Inline F2 | `4960423623` @ `docs/coderabbit-backlog-addendum-11.md:217` (on `866b766e`) | Minor · Functional Correctness · Quick win — "Include the test-file setup for the base pin" (`tests/plane19/g.ts` absent from the `a5307ccc` tree; document copying it into the detached base worktree). |
| Bot follow-up inline | `4960532040` (in reply to `4960423580`, 2026-12-17T10:15:42Z) | Analysis-chain shell + "Review thread resolved" + learning note. No new finding. |
| Empty-body review | `6389181236` (COMMENTED, on head `7b1115be`, 2026-12-17T10:15:42Z) | Empty body. No findings. |

Human thread replies on #310 (for provenance, not bot findings):
`4960504410` (F1 fixed in `dd7e90a8`: 23 rows re-bucketed, totals
323/56/31 = 418) and `4960511940` (F2 fixed in `dd7e90a8`: reproduction
section states the `a5307ccc` absence + copy-into-worktree step).

**Verdicts (verified against the head/main text this lane):**

- **F1 `4960423580` — VALID, already FIXED.** Head and `e5b6824b`
  addendum-11 both restate the reconciliation (Med#37–44 CLOSE-main via
  PR225/addendum-6:460; Low#106–109 et al. CLOSE-on-merge via
  PR243/PR250/addendum-7:417; totals CLOSE-main 323 / CLOSE-on-merge
  56 / OPEN 31 = 418, each key in exactly one bucket). Bot follow-up
  `4960532040` concurred and resolved the thread; the inline itself
  carries "Confirmed as addressed". Already counted FIXED-side in
  addenda 11–12 (addendum 12 Part 2 filed it identically). No move
  this round.
- **F2 `4960423623` — VALID, already FIXED.** Head and `e5b6824b`
  addendum-11 reproduction section state "`tests/plane19/g.ts` is
  absent from the `a5307ccc` tree and was copied into the detached
  base worktree" (115/0 both sides). Inline carries "Confirmed as
  addressed". Already counted in addenda 11–12. No move this round.

**Filed-for-Atlas list (exact thread ids):**

1. #310 F1 inline `4960423580` (review `6389045594`,
   `docs/coderabbit-backlog-addendum-11.md:180`): valid, fixed on
   #310 head `7b1115be` by `dd7e90a8`, lane reply `4960504410`, bot
   follow-up `4960532040` resolved. Atlas: spot-check reconciled
   buckets at drain (already on main via `e5b6824b`); no code action.
2. #310 F2 inline `4960423623` (review `6389045594`,
   `docs/coderabbit-backlog-addendum-11.md:217`): valid, fixed by
   `dd7e90a8`, lane reply `4960511940`. Atlas: spot-check reproduction
   note at drain; no code action.

Invalid/noted with reason: walkthrough `7800788179` (skip-form +
summary, no findings); follow-up `4960532040` (resolution/learning
notice, no new finding); empty review `6389181236` (no body). No other
bot findings exist on #310. Because F1/F2 are valid-but-fixed (not
valid-unfixed), they contribute **0 STILL-new** here, per the brief's
counting rule.

## Part 2 — Pre-existing bot state, triggers, dispositions

Pre-fire bot state (read this lane, 2026-12-17T13:25Z, before any
R22 Lane R fire; heads as listed):

| PR | head | Bot state at read |
|---|---|---|
| #316 | `97d47a50` | Bodied review `6389990996` (11:09:38Z, on predecessor `235ed269`); 3 Major inlines + 2 Minor architecture findings — all fixed in `97d47a50`, bot-confirmed, human replies `4961258378`/`4961266693`/`4961274050` + architecture comment `7804171233`. One inline (`4961191256`) sits on current head `97d47a50`. |
| #317 | `389bc425` | No reviews/inlines. Skip-form walkthrough `7802910374` (10:26:17Z, repo <10 stars auto-review form). Two R21 manual fires (`7802917823` 10:26:35Z, `7803784227` 11:01:32Z) drew no bot response (silent). |
| #318 | `8e285b2b` | No reviews/inlines. Rate-limit refusal `7802920551` (10:26:41Z, "Next included review available in 58 minutes."). R21 manual fires `7802919114`/`7803800650` — first drew that refusal, second silent. |
| #319 | `d72389d1` | Bodied review `6390966378` (12:11:36Z, on predecessor `898743c5`); 2 Minor inlines fixed in `d72389d1`, bot-confirmed, replies `4961976085`/`4961983560`. Title-check pre-merge note fixed by retitle. |
| #320 | `bdcb6a8d` | No reviews/inlines. Skip-form walkthrough `7803214691` (10:38:27Z). R21 manual fires `7803257720`/`7805260133` silent. |
| #321 | `55d3a18a` | No reviews/inlines. Skip-form walkthrough `7803428734` (10:47:04Z). R21 manual fires `7803428819`/`7805275940` silent. |
| #322 | `2392ed92` | Bodied review `6391768405` (13:05:03Z, on predecessor `9449c689`); 1 Minor inline (trigger-log placeholder) fixed in `2392ed92`, bot-confirmed, reply `4962651245`. |
| #323 | `5634db38` | No reviews/inlines. Stacked on #318. Rate-limit refusal `7807171967` (13:16:52Z, "in 44 minutes") on the R22 Lane D manual fire `7807170507`. |
| #324 | `ba1ad1de` | No reviews/inlines, no manual fire yet. Skip-form walkthrough `7807189990` (13:17:33Z, <10 stars form). |
| #325 | `a088d70c` | No reviews/inlines, no manual fire yet. Skip-form walkthrough `7807222585` (13:18:48Z). |
| #326 | `70f20663` | No reviews/inlines, no manual fire yet. Stacked skip-form walkthrough `7807274981` (13:20:43Z, non-default-base form). |
| #327 | `b2d61af9` | No reviews/inlines, no manual fire yet. Stacked skip-form walkthrough `7807279274` (13:20:52Z). |
| #328 | `fa2e1a0e` | No reviews/inlines, no manual fire yet. Stacked skip-form walkthrough `7807284394` (13:21:04Z). |
| #329 | `424cdcace` | No reviews/inlines. Rate-limit refusal `7807317495` (13:22:19Z, "in 38 minutes") on Lane B manual fire `7807315773`. |
| #330 | `6860106a` | No reviews/inlines, no manual fire yet. Skip-form walkthrough `7807378337` (13:24:37Z, <10 stars form). |

Quota mechanics (verbatim pool line from landed reviews): "up to 1
included review per hour; 0 remain after this review". Latest quoted
resets at read: #323 "available in 44 minutes" at 13:16:52Z (≈14:00:52Z);
#329 "in 38 minutes" at 13:22:19Z (≈14:00:19Z). R22 fires therefore
waited for the quoted reset window, per addendum-12 mechanics.

Trigger protocol this run: body exactly `@coderabbitai review`, one
fire per PR per batch, batches of ≤3, intra-batch ≥30 s, batch starts
≥3 min apart, check-first immediately before every batch (skip a PR
whose current head already carries a bodied bot review — non-empty
body — on that head). Priority order per brief: held retries
#317/#318/#320/#321, then new R22 PRs #323–#330 (#323 fired once
despite stacked-skip expectation), then #316/#319/#322 refires only
if quota clearly allows. Stop rule: after 2 consecutive explicit
refusals in a batch, stop that batch, quote the resets, move on; no
re-fire on any accepted/silent fire within this run.

### Trigger log

Waited for the quoted reset window before Batch 1 (last R22-lane
quotes: #323 "available in 44 minutes" at 13:16:52Z ≈14:00:52Z; #329
"in 38 minutes" at 13:22:19Z ≈14:00:19Z; paced bot-state polls
13:33–14:06Z showed no bodied reviews landing meanwhile). Batch 1
fired from 14:06:26Z. Check-first at 14:06:24Z: bodied-on-current-head
0 on every PR (#316/#319/#322 bodied reviews sit on predecessor heads
`235ed269`/`898743c5`/`9449c689`; current heads `97d47a50`/`d72389d1`/
`2392ed92` are their confirmed fix commits — see refire record below).
Heads unchanged since the 13:25Z inventory on all 15 PRs.

| Batch | PR | head | fire (UTC) | trigger comment | outcome at settle |
|---|---|---|---|---|---|
| 1 | #317 | `389bc42` | 14:06:26 | 7808519917 | **bodied review 6393052349 landed 14:17:41Z on `389bc42`** (in-progress flip 14:06:40Z) |
| 1 | #318 | `8e285b2` | 14:07:02 | 7808537176 | **refused — review limit** (flip 14:07:12Z, "available in 59 minutes" ≈15:06:12Z) |
| 1 | #320 | `bdcb6a8` | 14:07:39 | 7808554756 | **refused — review limit** (flip 14:07:48Z, "in 58 minutes" ≈15:05:48Z) |
| 2 | #321 | `55d3a18` | 14:13:33 | 7808721355 | **refused — review limit** (flip 14:13:43Z, "in 52 minutes" ≈15:05:43Z) |
| 2 | #323 | `5634db3` | 14:14:09 | 7808738698 | **refused — review limit** (flip 14:14:20Z, "in 52 minutes" ≈15:06:20Z) |
| 3 | #324 | `ba1ad1d` | 14:18:10 | 7808853593 | **refused — review limit** (flip 14:18:21Z, "in 48 minutes" ≈15:06:21Z) |
| 3 | #325 | `a088d70` | 14:18:47 | 7808870679 | **refused — review limit** (flip 14:18:58Z, "in 47 minutes" ≈15:05:58Z) |
| 4 | #326 | `70f2066` | 14:22:37 | 7808985219 | **refused — review limit** (flip 14:22:48Z, "in 43 minutes" ≈15:05:48Z) |
| 4 | #327 | `b2d61af` | 14:23:14 | 7809003267 | **refused — review limit** (flip 14:23:25Z, "in 43 minutes" ≈15:06:25Z) |
| 5 | #328 | `fa2e1a0` | 14:25:46 | 7809078663 | **refused — review limit** (flip 14:25:55Z, "in 40 minutes" ≈15:05:55Z) |
| 5 | #329 | `424cdca` | 14:26:22 | 7809096357 | **refused — review limit** (flip 14:26:32Z, "in 40 minutes" ≈15:06:32Z) |
| 6 | #330 | `6860106` | 14:28:51 | 7809172035 | **refused — review limit** (flip 14:29:08Z, "in 37 minutes" ≈15:06:08Z) |

Stop-rule engagements: Batch 2 (#321+#323), Batch 3 (#324+#325),
Batch 4 (#326+#327) and Batch 5 (#328+#329) each stopped after 2
consecutive explicit refusals (the batch's remaining PR advanced to
the next batch); Batch 1's #318+#320 refusals followed #317's
acceptance and exhausted the batch; Batch 6 is a single fire. Stacked
PRs #323/#326/#327/#328 drew the same rate-limit flips on manual
trigger (quota gate precedes the stacked-skip form — no skip-form
flip was observed on a manual fire this run; #323 was still fired
once per brief). **Zero silent fires at settle**: every fire resolved
to a landing or an explicit refusal flip at paced polls; no re-fire
was made on any accepted fire. Verbatim reset quotes: #318 "Next
included review available in 59 minutes.", #320 "…in 58 minutes.",
#321 "…in 52 minutes.", #323 "…in 52 minutes.", #324 "…in 48
minutes.", #325 "…in 47 minutes.", #326 "…in 43 minutes.", #327 "…in
43 minutes.", #328 "…in 40 minutes.", #329 "…in 40 minutes.", #330
"…in 37 minutes." Latest quoted reset ≈15:06:32Z (#329 flip +
40 min); all quotes converge on ≈15:05:43–15:06:32Z.

Refires #316/#319/#322: **not fired.** Quota does not clearly allow —
every fire after #317's acceptance was refused — and check-first
substance skips them: each carries a bodied R21 review whose fix
commit is the current head, bot-confirmed addressed on-thread
(#316 `97d47a50`, #319 `d72389d1`, #322 `2392ed92`; see pre-existing
dispositions below). Re-firing would burn the next hour slot
re-reviewing confirmed heads ahead of the 11 refused first-reviews
above, which own that slot by priority.

Seat accounting (attributed sends this run): 12 trigger fires +
6 disposition sends on #317 (5 inline replies + 1 architecture PR
comment) = 18 delivered, plus this addendum PR's single paced fire
at push (recorded in the PR body). No send was made on #310.

### #317 landed review dispositions (6393052349, 14:17:41Z on `389bc42`)

Five inlines (1 Major, 4 Minor) + four architecture rows (3 Minor,
1 Trivial); each verified against head sources before any fix. All
VALID, fixed FF `389bc425..c4b2218c` on `plane21/signing-ceremony`
(verified via `gh pr view` head oid after push). Pin
`tests/plane21/f.ts`: reviewed-head base (pin copied into detached
`389bc42` worktree) **17 passed / 1 failed** (new block: old verifier
exits 0 on properly-signed `9.9.9-rc..1`), fixed head **18/0**;
`tsc --noEmit` clean; `node --check` clean on the verifier. Own
worktree `/tmp/r22r-wt317` removed at close; nothing stashed.

- **I1 Major inline 4963539097 @ signing-ceremony.md:146 — VALID,
  FIXED.** `REQUIRE=false` permits missing signatures only
  (`channel.ts:512` absent-compat; present different-key verifies
  `bad`); refusal path `updates.ts:328-336`. Rule 5 now signs the
  bridge with the old key and covers old-pin clients under both
  flags + manual-download recovery. Reply 4963605788.
- **I2 Minor inline 4963539106 @ signing-ceremony.md:212 — VALID,
  FIXED.** Directory 600 removes search permission; prerequisite now
  directory 700 / file 600. Reply 4963606076.
- **I3 Minor inline 4963539119 @ signing-ceremony.md:331 — VALID,
  FIXED.** Flip step 3 now lists `tests/plane21/f.ts` (line-156
  assert) with plane6/plane17 pins. Reply 4963606468.
- **I4 Minor inline 4963539150 @ verify-manifest-signature.mjs:116 —
  VALID, FIXED (behavioural).** `preOk` accepted empty prerelease
  identifiers that `src/lib/version.ts` rejects. `isSemverShape` now
  mirrors `isValidVersion` (core segs 1–20 digits, non-empty
  identifiers, ≤100 chars), platform versions included; pin rows
  above (properly-signed bad versions refused incl.
  `--allow-unsigned`; `9.9.9-rc.1` control passes). Reply 4963606914.
- **I5 Minor inline 4963539161 @ verify-manifest-signature.mjs:267 —
  VALID, FIXED (behavioural).** Parent `startup` unchecked
  (`enabled:"false"`, null, non-string message all passed). Verifier
  now mirrors `channel.ts:222-226` before platforms; absent startup
  stays valid (pin control). Reply 4963607315.
- **A1 architecture Minor (production digest binding) — VALID,
  FIXED.** Phase 5 production bullet requires fetched sha256 ==
  Phase 3 recorded digest; staging fetch likewise vs signed artifact.
- **A2 architecture Minor (coverage gate) — VALID, FIXED.** Phase 4
  coverage bullet: signed arm64+x64+legacy required; the three
  commands prove present entries only.
- **A3 architecture Minor (staging routing) — VALID, FIXED.**
  Phase 5 now requires a staging-routed client setup (offer + native
  install, incl. legacy); fetch+verify alone is not a passed rehearsal.
- **A4 architecture Trivial (pre-enforcement rollback) — VALID,
  FIXED.** Rollback step 3 splits strict Phase 4 (post-flip) from
  archived-digest + `--allow-unsigned` confirmation (pre-flip
  unsigned restore), announced as such.
  Architecture dispositions posted as PR comment 7808982686.

### Pre-existing #316/#319/#322 findings (read this run; no action owed)

All R21 bot findings on these PRs were already fixed and
bot-confirmed-addressed before this run; head signatures re-verified
this lane (`git show`, Part "Reproduction" below). No new fix, no
re-fire (see refire record): #316 three Major inlines
(`4961191244`/`4961191256`/`4961191263`) + architecture A1/A2 —
fixed `97d47a50`, replies `4961258378`/`4961266693`/`4961274050`,
architecture comment `7804171233`, each inline carries the bot
"Confirmed as addressed" append; #319 two Minor inlines
(`4961918219`/`4961918239`) — fixed `d72389d1`, replies
`4961976085`/`4961983560`, confirmed; #322 one Minor inline
(`4962570189`, trigger-log placeholder) — fixed `2392ed92`
(placeholder absent at head, verified), reply `4962651245`,
confirmed. These were counted at R21 (addendum 12 Parts 3–4); this
run moves nothing on them. CodeQL inline threads on #316/#319 are
CodeQL, not `coderabbitai[bot]`, and ride Atlas's drain notes (#329
§6); untouched here.

## Part 3 — Round 22 round keys (lane-reported, signature-spot-checked)

- **sweep136 A1–A3 (#330, fixed-new ×3):** A1 (MEDIUM) .pzfx writer now
  names line-break collapse in titles and edge-break trimming in data
  cells, and both .pzfx/.prism writers name a renamed row-title
  heading drop; A2 (LOW) `tableTextRows` comma-decimal guard is
  positional (`c !== 0`), so a renamed title column is no longer
  rewritten; A3 (LOW) `escapeXml` in `office-export.ts`, `figure.ts`,
  `drawing-object-export.ts` strips XML-1.0-impossible characters.
  Pin `tests/plane22/a.ts` re-run this lane (own detached worktrees,
  `node_modules` symlinked read-only from the main checkout, links
  removed with the worktrees): base `e5b6824b` with the pin copied in
  **6 passed / 16 failed** (every A-row fails, B-controls pass), head
  **22 passed / 0 failed**. Head signatures also spot-checked
  (warning messages, `rowTitleHeading`, positional `c !== 0` guard).
- **Drain-prep orphan wiring (#326/#327/#328, fixed-new ×3 labelled
  wiring-only):** each stacked PR wires its target head's orphaned
  plane21 pin file (`b.ts` on #316, `seq750.ts` on #318, `c.ts` on
  #319) into `test:plane21` in `package.json` only, turning
  `gate-surface` check 4 from FAIL (exit 1, orphan) on the target head
  to PASS (exit 0) on the stacked head. Re-run this lane: #326 pair
  verified both ways (target `97d47a50` FAIL 1 failure, orphan
  `tests/plane21/b.ts`; stacked head `70f20663` PASS 0 failures, 313
  inventoried); #327/#328 stacked heads PASS 0 failures re-run here,
  their target-head FAILs lane-reported. Labelled
  wiring-only: no production behaviour changes; the interim stacked
  scripts are superseded by the single union script at drain (#329).
- **seq750 §7 narrowing (#323 on #318): no count move.** Docs-only
  narrowing addendum (sweep-134 bisect verdict + 4 new 2.7.1 `.ips`);
  seq750 remains NOT fixed. The single narrowing-instrumentation key
  was already tracked in addendum 12 (+1 at R21); §7 updates its
  evidence (T-A/T-B trigger split) without adding a key.
- **Coverage characterization (#324): fixed-new ×0 defects.** 60
  pass-both-ways hotspot pins over public APIs/seams on `e5b6824b`;
  no in-scope defect reproduced, no FAIL-base rows. Head re-run this
  lane: **60 passed / 0 failed / 0 skipped** (base pass-both-ways
  lane-reported).
  Full-suite re-measure deferred by Lane C on disk (18 GiB < 20 GiB
  threshold) — quoted baselines only there, nothing re-measured here.
- **FlowJo compensation E2E (#325): already-landed verification +
  extension, ×0 defect keys.** Landed `headless-flow.spec.ts` verified
  on main; new runtime-generated `headless-flow-comp.spec.ts` (seeded
  PRNG, independent Cramer-rule oracle) + `tests/plane22/e.ts` pins
  (base 31 pass/1 fail on the FIX exists-check, head 37/0 — both
  re-run this lane).
- **#310 findings: no move** (Part 1 — valid, fixed in R20, already
  counted).
- **#329 drain prep:** docs-only verdict doc; carries no finding keys
  itself (its stacked fixes are the ×3 above).

## Part 4 — Updated cumulative totals (derivations stated)

Findings totals, conserving from addendum 12's 575 keys (202 STILL =
High 4 + Med 56 + Low 140 + 3 unclassified CR keys − 1 BUG17-C1 notation
carried forward; 365 FIXED; 4 INVALID; 4 STALE):

- **6 fixed-new round keys (CLOSE-on-merge via their PRs, cohort
  outside the 418):** sweep136 A1 (MEDIUM) + A2 (LOW) + A3 (LOW) via
  #330; drain-prep gate-wiring ×3 (labelled wiring-only) via
  #326/#327/#328. FIXED 365 + 6 = 371 at this step. STILL unchanged
  at this step (round keys never entered STILL, as sweep135 A1/A2 in
  addendum 12).
- **seq750 §7 narrowing update: not a fix, no count move** (key
  already tracked R21; defect explicitly not fixed).
- **#324 characterization ×0, #325 extension ×0, #310 ×0** (Part 1/3).
- **Trigger-landing findings (#317, 9): no ledger keys.** Five inlines
  + four architecture rows on lane-new code, all VALID and fixed FF
  `c4b2218c` (Part 2). Per addendum-12 precedent (R21 bot fixes on
  #316/#319 carried no keys — they repair the lane PR's own new code,
  they are not #216 rows or round-hunt keys), they move no STILL/FIXED
  count. 0 INVALID (none found invalid), 0 STILL-new (none left
  unfixed). The 11 refusals add no findings (quota notices only).

Final: STILL **202** (High 4, Med 56, Low 140, +3 unclassified CR keys,
−1 BUG17-C1 notation) / FIXED 365 + 6 = **371** / INVALID **4** /
STALE **4**. Total 202 + 371 + 4 + 4 = **581** = 575 + 6 ✓.

## Plane close-out-ready list (refresh for Atlas)

From addendum 12 (CLOSE-main 323 / CLOSE-verify 3 / CLOSE-on-merge 61 /
CLOSE-on-staging-drain 3 / CANCEL 2 rows + 1 sub-scope /
CLOSE-main-production-pending-Atlas-pin-apply 25 / OPEN 1 = 418),
Round 22 makes **no Plane-row move**: the 418 is conserved exactly.
The 6 fixed-new round keys above sit in the cohort outside the 418
(sweep136 A1–A3 close on #330 merge; drain-wiring ×3 close on
#326/#327/#328 merges and dissolve into the single union `test:plane21`
script at drain). Low#64 remains the sole OPEN row (Atlas wiring owed;
interim stacked wiring in #326/#327/#328 does not register the shared
gate). Cohort outside the 418, additions this round: sweep136 A1/A2/A3;
drain-wiring b/seq750/c. Unchanged: CR300-F1…F4, CR132-I1…I6, CR132-A1/A2
OPEN, CR290-F2 OPEN, proportion-ci residual, CR303 union keys,
sweep135 A1/A2, R21 coverage-pin key, seq750-narrowing key (OPEN,
narrowing only, §7 evidence updated by #323).

Counts after refresh: CLOSE-main **323** + CLOSE-verify 3 +
CLOSE-on-merge **61** + CLOSE-on-staging-drain 3 + CANCEL **2** rows +
1 sub-scope + CLOSE-main-production-pending-Atlas-pin-apply **25** +
OPEN **1** = **418** ✓ (conserved; no row moved).

## Reproduction / gates / what was NOT run

- #310 read reproduced this lane from `gh api` (ids/counts in Part 1);
  F1/F2 fix texts verified by `git show` on head `7b1115be` and on
  `e5b6824b` (identical reconciliation/restatement lines).
- Pre-existing #316/#319/#322 fix signatures verified in heads this
  lane (`git show`): #316 `probe-host.js` absent + `index.html` loads
  `./host.js`, `candidate_binary` locals-first staging, `mcookie` +
  `xauth add` (no `xauth generate`), per-start cookie path, mac-gate
  superseded-aside + `leg_fail`; #319 `norm(src("site/stats.html"))` +
  exact Dunnett `B-A`/`C-A` identities; #322 addendum-12 placeholder
  absent at head. (R21 lane pins for #316/#319 themselves were not
  re-run this lane; R22 pins below were.)
- R22 pins re-run this lane in own detached worktrees
  (`node_modules` symlinked read-only from the main checkout, links
  removed before worktree removal, nothing stashed):
  `tests/plane22/a.ts` base `e5b6824b` (pin copied in) 6/16 exit 1,
  head `6860106a` 22/0 exit 0; `tests/plane22/c.ts` head `ba1ad1de`
  60/0/0 exit 0; `tests/plane22/e.ts` base `e5b6824b` (pin copied in)
  31/1, head `a088d70c` 37/0; `tests/plane9/gate-surface.ts` #326
  target `97d47a50` FAIL (1 failure, orphan `b.ts`), #326 head
  `70f20663` PASS (313 inventoried, 0 failures), #327 head `b2d61af9`
  PASS, #328 head `fa2e1a0e` PASS. #317 CR-fix pin
  `tests/plane21/f.ts`: reviewed head `389bc425` (pin copied in)
  17/1, fixed head `c4b2218c` 18/0, `tsc --noEmit` clean,
  `node --check` clean; FF push `389bc425..c4b2218c` verified by
  `gh pr view` head oid. #330 A1–A3 head signatures also
  spot-checked via `git show` (Part 3).
- NOT run this lane: R21 lane pin suites (`plane21/b.ts`, `plane21/c.ts`
  — R21 results carried from addendum 12); the #325 Playwright spec
  itself (pin-level oracle rows re-run here, browser leg
  lane-reported); full `npm test` chain /
  `tests/checks.ts` (shared file untouched); cargo (no Rust touched,
  no CR fix required it; disk guard held); Playwright/e2e (no UI
  surface changed); live WebKit/Xvfb/mac-gate runs (absent hosts, as
  in addenda 11–12); any `release.yml` workflow execution.
- Disk: 19 GiB available at lane start (`df -h` / `/System/Volumes/Data`);
  no heavy builds run; own worktree `/tmp/r22r-wt` created for this
  addendum and removed at close. Frozen paths untouched
  (`~/titer-220-wt`, `~/titer-271-artifacts`, main checkout). `main`,
  `staging/2.7.1`, and tags never pushed; #310 never pushed/replied.
- Next window: recheck this run's silent trigger fires before any
  re-fire (late landings verdicted by `submitted_at`); Atlas drains
  #316–#330 stacks per #329 §1/§2 (union `test:plane21` script,
  Low#64 two-half wiring); first CI execution of amended `release.yml`
  still pending from #316.
