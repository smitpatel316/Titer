# CodeRabbit backlog addendum 12 — Lane R dedupe + bot sweep (Round 21)

Branch `plane21/coderabbit-resume12`, stacked on
`plane20/coderabbit-resume11` ([PR #310](https://github.com/smitpatel316/Titer/pull/310),
itself stacked on `plane19/coderabbit-resume10` [PR #305](https://github.com/smitpatel316/Titer/pull/305)).
This addendum records the Round 21 Lane R run on `origin/main` `3219c06a9`
(2.7.0, re-fetched at lane start; main had not moved — the Atlas drain of
#309–#315 was still in flight in parallel): the Low#2/#3/#4/#7 dedupe of
#316/#319, a report-only read of every `coderabbitai[bot]` comment/review/
inline on #309–#315, paced trigger fires on the R21 priority set
(#316–#321 plus this addendum PR), and the consolidated bucket refresh
from addendum 11. Bot login `coderabbitai[bot]`. No Plane texts were read
(no Plane CLI on this Mac, as in addenda 7–11); close-out lists key off
#216 rows plus R21 round keys, for Atlas to apply. `tests/checks.ts` was
never edited; no #309–#315 branch was pushed to.

## Headline outcome

- **Part 1 — #316/#319 dedupe (Low#2/#3/#4/#7): one surviving fix set in
  #316 (final `97d47a50` after CR-fix commits), #319 reduced to its
  unique §B/§R controls (final `d72389d1`).** Region verdicts and pin numbers in Part 1 below. Both
  branches lease-pushed with verified oids; dedupe comments posted on
  [#316](https://github.com/smitpatel316/Titer/pull/316#issuecomment-7803560364)
  and [#319](https://github.com/smitpatel316/Titer/pull/319#issuecomment-7803561056).
  Low#5 (`actions: write` removal) is kept from #316 only; its first CI
  execution is still pending.
- **Part 2 — #309–#315 bot read (report-only, no pushes, no thread
  replies): the only findings in the set are #310's two Minor inlines,
  both already fixed on #310's head in R20.** Filed-for-Atlas list with
  exact thread ids in Part 2 below.
- **Part 3 — triggers: 7 fired, 3 landed (#316, #319, #322), 4 refused
  (#317/#318 batch 1, #320/#321 batch 2 — stop rule engaged twice,
  resumed only at quoted resets), 0 silent at settle.** No retries.
- **Backlog totals:** from addendum 11's 571 keys (232 STILL / 331 FIXED /
  4 INVALID / 4 STALE), Round 21 moves 30 STILL → FIXED (Low#2/#3/#4/#5/#7
  CLOSE-on-merge via deduped #316 + the 25 Atlas-roster production-correct
  rows) and adds 4 fixed-new round keys (sweep135 A1/A2, seq750 narrowing,
  coverage pins): **202 STILL / 365 FIXED / 4 INVALID / 4 STALE = 575**.
  Plane buckets: CLOSE-main 323 (unchanged) / CLOSE-verify 3 /
  CLOSE-on-merge 61 / CLOSE-on-staging-drain 3 / CANCEL 2 rows + 1
  sub-scope / CLOSE-main-production-pending-Atlas-pin-apply 25 (new,
  counted separately) / OPEN 1 (Low#64 only) = 418. Derivations stated
  in full under Part 4.

## Part 1 — #316/#319 dedupe evidence

Overlap verified by diff before any edit: #316 (`e2741eed`, 7 files) and
#319 (`24c63676`, 6 files) both touched the Low#2 fixtures, the Low#3/#4
side-by-side harness, and the Low#7 mac-gate restore — with different
implementations. #316 alone carried Low#5, Low#64's behavioural pin, and
the `probe.swift` header note; #319 alone carried the correct probe-host
driver, the one-byte tamper, and all §B/§R Atlas-25 controls.

| Region | Kept | Evidence |
|---|---|---|
| Low#2 fixtures (`qa/labforge-598/`) | **#316's original design, with #319's one-byte tamper** | Correction on CR review (Part 3, F1): `fixture/host.js` is `const source = "<entry>"` **plus a host-page driver tail** (`querySelector("#plugin")`, posts init with the embedded source) — so #316's page loading `./host.js` was correct, and #319's fetch-whole-file `probe-host.js` (ported in the first dedupe pass) throws in the empty frame document. Final state: `index.html` loads `./host.js` after the iframe, `probe-host.js` deleted, `plugin-modified.html` = #319's hash file with exactly 1 byte tampered (equal length, 1 diff, re-verified). |
| Low#3/#4 `run-linux-side-by-side.sh` | **#316's, as amended by CR F2/F3+A1** | arg-3-or-env `SBS_EXPECTED_SHA256` + `expected_sha256:` in the manifest. CR review forced three amendments now in final #316: candidate hashed in locals, staging globals published only after validation (F2); cookie generated locally via `mcookie` + `xauth add` — `xauth generate` contacts the unstarted display (F3, #319's mechanism adopted); cookie path unique per start `-$$-$RANDOM` (A1). Behaviourally re-probed: wrong sha → rc 1, prior staged run intact; correct → staged; unset → rc 0 + recording-only warning. |
| Low#7 `scripts/mac-gate.sh` | **#316's, as amended by CR A2** | Proof-owned delete only (installed app not running at restore AND mtime ≥ proof-open epoch), else the unverified file is **moved aside** to a timestamped superseded path (+ logged copy-back/toggle guidance) **and** the leg aborts via `leg_fail` — never left in the live path for a retry to back up as the original and PASS with a stale proof endpoint, and never PASSing while displacing it (#319's preserve-aside PASSed). First-pass #316 preserved in place; A2 closed that retry hole. |
| Low#5 `release.yml` | **#316's only** | `actions: write` removed from windows+linux jobs; upload-artifact uses the Actions runtime token. YAML re-parsed this lane: every job `contents: read` only, both uploads retained. **First CI execution of the amended YAML is pending either way** (no workflow run has executed it yet). #319's held Low#5 diff is moot and was stripped with its other §A hunks. |

Amended heads (force-with-lease, verified by `gh pr view` after push):
#316 `e2741eed..235ed269` (dedupe pass), then CR-fix FF `235ed269..97d47a50`;
#319 `24c63676..898743c5` (dedupe pass), then CR-fix FF `898743c5..d72389d1`.
Dedupe pass #319: fixture files deleted, harness/mac-gate reverted to main,
`c.ts` §A block A1–A12 plus its now-unused helpers/imports removed; header
updated. Final diffs vs `origin/main`: #316 = 7 files (`release.yml`,
3 fixture files, `probe.swift`, harness, `mac-gate.sh`, `b.ts` — 8 with
the harness counted; no `probe-host.js`); #319 = `tests/plane21/c.ts` only.
`git merge-tree` vs `origin/main` clean (exit 0) for both dedupe heads and
again for both final heads against new main `e5b6824b` (next paragraph).

Pins (own worktrees under `/tmp/laneR-r21`, detached base `3219c06a9`,
lane pin file copied into the base worktree where absent from that tree,
node_modules symlinked read-only from the main checkout and removed
before commit, nothing stashed):

- `tests/plane21/b.ts` amended (final `97d47a50` asserts): detached base
  **2 passed / 6 failed, exit 1** (Low#64 ×2 pass by design — production
  already correct); head **8 passed / 0 failed, exit 0**. The strengthened
  asserts (host.js-in-host-page, publish-after-mismatch, mcookie/add,
  unique cookie path, superseded-aside) fail on the reviewed head
  `235ed269` by construction (old lines read verbatim).
- `tests/plane21/c.ts` remaining rows (§B/§R controls, §A removed; final
  `d72389d1` asserts): detached base **41 passed / 0 failed, exit 0**;
  head **41 passed / 0 failed, exit 0** — controls pass both ways by
  design, as labelled; CR predicates (normed stats copy, exact posthoc
  pair identities incl. Dunnett B-A/C-A) verified against production
  output in the webR run above.
- `bash -n` clean on both edited shell scripts (both heads);
  `swiftc -parse qa/labforge-598/probe.swift` clean; `tsc --noEmit`
  clean on both amended heads; `release.yml` parses (all job
  `permissions` = `contents: read`).

## Part 2 — #309–#315 bot read (report-only; filed for Atlas)

Method: `gh api` GETs for `issues/N/comments`, `pulls/N/comments`, and
`pulls/N/reviews` on each of #309–#315, filtered to `coderabbitai[bot]`.
No pushes to those branches and no replies on their threads this run
(Atlas owns them). Heads at read time: #309 `5263c55a`, #310 `7b1115be`,
#311 `a494faa2`, #312 `c021b4e1`, #313 `6d5708ef`, #314 `a56f3fe2`,
#315 `4bfd03e7` — heads unchanged at lane close; all seven are now ancestors of new
main `e5b6824b` after the mid-run Atlas drain (see settle note).

| PR | Bot presence (exact ids) | Findings |
|---|---|---|
| #309 | walkthrough issue comment `7800727275` (rate-limited form) | **None.** No inline comments, no reviews. Invalid as findings: rate-limit notice only (length- and keyword-checked; no actionable content). Nothing for Atlas. |
| #310 | walkthrough `7800788179`; review `6389045594` (COMMENTED, on `866b766e`, 10:07:03Z); inline `4960423580` (F1), `4960423623` (F2); bot follow-up inline `4960532040` (in reply to `4960423580`, "Review thread resolved" + learning note); empty-body review `6389181236` on current head `7b1115be` | **F1 `4960423580` — VALID, already FIXED on head** (R20 commit `dd7e90a8`; thread reply `4960504410`; bot follow-up `4960532040` concurred/resolved). Bucket reconciliation for the 38 Lane E rows; restated in addendum 11 (323/56/31 = 418). **F2 `4960423623` — VALID, already FIXED on head** (`dd7e90a8`; thread reply `4960511940`). Base-pin setup docs for `tests/plane19/g.ts`. |
| #311 | walkthrough `7801597319` (rate-limited) | **None.** No inlines/reviews. |
| #312 | walkthrough `7801600898` (rate-limited) | **None.** No inlines/reviews. |
| #313 | walkthrough `7801680715` (rate-limited) | **None.** No inlines/reviews. |
| #314 | walkthrough `7801706796` (rate-limited) | **None.** No inlines/reviews. |
| #315 | walkthrough `7801755859` (rate-limited) | **None.** No inlines/reviews. |

**Filed-for-Atlas drain follow-ups (exact thread ids):**

1. #310 F1 inline `4960423580` (review `6389045594`, `docs/coderabbit-backlog-addendum-11.md`):
   valid, fixed on #310 head `7b1115be` by `dd7e90a8`, lane reply
   `4960504410`, bot follow-up `4960532040` resolved the thread. Atlas:
   spot-check the reconciled buckets at drain; no code action owed.
2. #310 F2 inline `4960423623` (review `6389045594`): valid, fixed on
   #310 head by `dd7e90a8`, lane reply `4960511940`. Atlas: spot-check
   the reproduction note at drain; no code action owed.
3. #309/#311/#312/#313/#314/#315: no bot findings exist to carry — each
   carries only a rate-limit walkthrough (ids in the table). Atlas draws
   no conclusion from their silence (their reviews were quota-refused,
   see the Part 3 reset quotes on their sibling PRs); re-fire at drain
   is Atlas's call, not a filed finding.

Invalid/noted with reason: the six rate-limited walkthroughs above (no
findings content); #310 follow-up `4960532040` (bot learning shell +
resolution notice, no new finding); #310 review `6389181236` (empty body
on `7b1115be`, no findings). No other bot invalid findings were present.

## Part 3 — Trigger log (Lane R run, 2026-12-17 UTC)

Trigger body exactly `@coderabbitai review`, one fire per PR, batches of
≤3, intra-batch ≥30 s (38–40 s used), batch starts ≥3 min apart.
Check-first immediately before every batch (skip if a bodied bot review
— non-empty body — exists on the current head). Priority order per
brief: #316, #317, #318, #319, #320, #321, then this addendum PR #322.
Stop rule (addendum-11 mechanics): after 2 consecutive explicit
refusals, stop firing; firing resumes only at/after the latest quoted
reset (a quoted recorded refusal resets the count). No retries on
accepted/silent fires within this run. Pre-fire bot state (read this
run): #316 skip-form walkthrough `7802837577` on new head, #317
rate-limited `7802910374` ("in 33 minutes" at 10:26:17Z), #318
`7802920551` ("in 33 minutes"), #319 `7803062161` (28 min, superseded
by skip-form on dedupe push), #320 `7803214691` (20 min), #321
`7803428734` (13 min at 10:47:04Z). Batch 1 waited for the latest
batch-1 quoted reset (#318 ≈10:59:41Z; fired from 11:00:52Z).

| Batch | PR | head | fire (UTC) | trigger comment | outcome at settle |
|---|---|---|---|---|---|
| 1 | #316 | `235ed269` | 11:00:52 | 7803767942 | **bodied review 6389990996 landed 11:09:38Z on `235ed269`** (in-progress flip 11:01:05Z) |
| 1 | #317 | `9e969abf` | 11:01:31 | 7803784227 | **refused — review limit** (flip 11:01:40Z, "available in 59 minutes" ≈12:00:40Z) |
| 1 | #318 | `8e285b2b` | 11:02:10 | 7803800650 | **refused — review limit** (flip 11:02:19Z, "in 58 minutes" ≈12:00:19Z) |
| 2 | #319 | `898743c5` | 12:00:59 | 7805243509 | **bodied review 6390966378 landed 12:11:36Z on `898743c5`** (processing flip 12:01:14Z) |
| 2 | #320 | `6a1e28c8` | 12:01:38 | 7805260133 | **refused — review limit** (flip 12:01:48Z, "in 59 minutes" ≈13:00:48Z) |
| 2 | #321 | `ab63df35` | 12:02:18 | 7805275940 | **refused — review limit** (flip 12:02:27Z, "in 58 minutes" ≈13:00:27Z) |
| 3 | #322 | `9449c689` | 13:01:09 | 7806756010 | **bodied review 6391768405 landed 13:05:03Z on `9449c689`** (F1 = this log fill, fixed in the settle follow-up) |

Stop-rule engagements: batch 1's #317+#318 = 2 consecutive refusals
(#316's acceptance preceded them) — firing stopped until the latest
quoted reset 12:00:40Z (#317), resumed 12:00:59Z. Batch 2's
#320+#321 = 2 consecutive refusals — stopped until latest quoted reset
13:00:48Z (#320), resumed 13:01:09Z on #322. Batch 3 is a single fire
(this addendum PR, per brief). Pool mechanics verbatim from landed
#322 review 6391768405: "up to 1 included review per hour; 0 remain
after this review" — each batch's first fire consumed the hour's slot;
every later fire in the batch drew an explicit refusal flip within
~10–15 s (walkthrough `updated_at` + quoted minutes above). **Zero
silent fires at settle**: every fire resolved to a landing or an
explicit refusal flip at paced polls; no re-fire was made on any
accepted fire. Grep-verbatim quotes: #317 "Next included review
available in 59 minutes.", #318 "…in 58 minutes.", #320 "…in 59
minutes.", #321 "…in 58 minutes."

Check-first: batch 1 (11:00:52Z) #316/#317/#318 bodied-on-head 0/0/0;
batch 2 (12:00:59Z) #319/#320/#321 0/0/0; batch 3 (13:01:09Z) #322 0.
Skipped check-first-bodied: none. Seat accounting (attributed chat
sends this run): 7 trigger fires + 5 disposition thread replies
(#316 ×3: 4961258378, 4961266693, 4961274050; #319 ×2: 4961976085,
4961983560) + 3 PR comments (dedupe #316 7803560364 / #319 7803561056;
architecture dispositions #316 7804171233) = 15 delivered, plus this
log-fill reply on #322 F1. (#319's retitle is not a chat send.)

### #316 landed review dispositions (6389990996, 11:09:38Z on `235ed269`)

Three Major inlines + two architecture findings in the review body;
each verified against code on the reviewed head before any fix. All
VALID, fixed FF `235ed269..97d47a50`; pins above (head 8/0, base 2/6).

- **F1 inline 4961191244 @ probe-host.js — VALID, FIXED.** `host.js` is
  `const source = "<entry>"` plus a host-page driver tail; fetching the
  whole file into the frame throws (`frame` null in the empty frame
  document) so the entry never mounts. Fix: `index.html` loads
  `./host.js` in the host page again, `probe-host.js` deleted; this
  reverses the dedupe pass's fixture verdict (stated on-thread and in
  Part 1). Reply 4961258378.
- **F2 inline 4961191256 @ run-linux-side-by-side.sh:65 — VALID, FIXED.**
  Globals published before the hash check let a refused stage leave
  the rejected binary selected under the prior run dir. Fix:
  locals-first publish-after-validate. Behavioural probe: refused B
  leaves A fully intact; valid B replaces. Reply 4961266693.
- **F3 inline 4961191263 @ run-linux-side-by-side.sh:103 — VALID, FIXED.**
  `xauth generate` contacts the unstarted display. Fix: local
  `mcookie` + `xauth add`, fail-closed retained. Reply 4961274050.
- **A1 architecture (cookie isolation) — VALID, FIXED.** Per-start
  unique cookie path `-$$-$RANDOM`. Disposition comment 7804171233.
- **A2 architecture (mac-gate retry poisoning) — VALID, FIXED.**
  Unverified discovery moved aside to a timestamped superseded path +
  leg abort, never left in the live path for a retry to bless.
  Disposition comment 7804171233.

### #319 landed review dispositions (6390966378, 12:11:36Z on `898743c5`)

Two Minor inlines + one pre-merge title check; verified against code
before fixing. Both inlines VALID, fixed FF `898743c5..d72389d1`
(controls stay 41/0 base and head; predicates strictly stronger).

- **F1 inline 4961918219 @ c.ts:289 (B146) — VALID, FIXED.** Stats page
  was checked raw while README was normalized; a line-wrapped claim
  evaded. Fix: `norm(src("site/stats.html"))`. Reply 4961976085.
- **F2 inline 4961918239 @ c.ts:408 (R125) — VALID, FIXED.** Count-only
  pair asserts accepted wrong/duplicate identities. Fix: exact sorted
  pair identities per method (Dunnett control A = `B-A`/`C-A`),
  finite checks retained; verified against production webR output.
  Reply 4961983560.
- **Title check (pre-merge, review body) — VALID observation, FIXED.**
  PR retitled to drop the Low2/3/4/7 fix claim (now in #316): "Round 21
  Lane C: Atlas-25 dispositions — plane21/c controls + Atlas pin texts
  (Low2/3/4/7 in #316)". Round/lane coding kept per repo title convention.

### #322 landed review dispositions (6391768405, 13:05:03Z on `9449c689`)

- **F1 inline 4962570189 @ addendum-12.md:127 — VALID, FIXED** by this
  settle follow-up (headline + Part 3 filled from the fire records
  above, `submitted_at` for every landing included). Thread reply
  recorded on the PR.

## Part 4 — Updated cumulative totals (derivations stated)

Findings totals, conserving from addendum 11's 571 keys (232 STILL =
High 4 + Med 56 + Low 170 + 3 unclassified CR keys − 1 BUG17-C1 reclassed
notation carried from addenda 10–11; 331 FIXED; 4 INVALID; 4 STALE):

- **5 STILL → FIXED, CLOSE-on-merge via deduped #316 (final `97d47a50`):**
  Low#2, Low#3, Low#4, Low#5, Low#7. Low#5 is included because #316's
  `actions: write` removal is kept (Part 1) — first CI execution of the
  amended YAML still pending, stated wherever the row is cited. Low
  170 → 165 at this step.
- **25 STILL → FIXED, CLOSE-main-production-pending-Atlas-pin-apply**
  (bucket wording exact; counted separately below): the Atlas-25 roster
  rows Lane C verdicted **(b) production-correct** in #319 — Low#9, #12,
  #13, #14, #15, #16, #21, #22, #23, #24, #62, #63, #95, #96, #97, #98,
  #103, #110, #111, #115, #124, #125, #146, #187, #255. Production is
  already correct on `3219c06a9` (Lane C §B/§R evidence; this lane
  re-ran the surviving `plane21/c.ts` controls: 41/0 on base and head);
  the weak half is the shared `tests/checks.ts` pin, whose strengthened
  replacement texts are quoted in #319's body for Atlas. These rows are
  **not** claimed Plane-closed until Atlas applies those pin texts at
  drain. Low 165 → 140 at this step.
- **Low#64 stays STILL / OPEN (Atlas-owned):** behavioural pins are now
  delivered in two lane files (`#316` `tests/plane21/b.ts` vm rows,
  pass on base by design; `#319` `tests/plane21/c.ts` Low#64 source
  rows among its 41 controls), but wiring a lane pin into the shared
  gate is Atlas's drain step (`tests/checks.ts` untouched this round).
  No ledger move.
- **4 fixed-new round keys** (not #216 rows): sweep135 A1 (HIGH, clean-step
  annotation remap, #320) + A2 (LOW, Navigator search double-count, #320);
  seq750 narrowing ×1 (#318 — purge-in-span awaits + dialog trace brackets;
  **seq750 is explicitly NOT claimed fixed**, the key tracks the narrowing
  instrumentation only); coverage pins ×1 (#321 — `tests/plane21/d.ts`,
  49 pass-both-ways checks, no in-scope defect reproduced, no FAIL-base
  row). #317 (signing ceremony docs/verifier) adds **0** finding keys.
  Total +4, FIXED +4.

Final: STILL 232 − 5 − 25 = **202** (High 4, Med 56, Low 140,
+3 unclassified CR keys, −1 BUG17-C1 notation carried forward);
FIXED 331 + 5 + 25 + 4 = **365**; INVALID 4; STALE 4.
Total 202 + 365 + 4 + 4 = **575** = 571 + 4 ✓.

## Plane close-out-ready list (refresh for Atlas)

From addendum 11 (CLOSE-main 323 / CLOSE-verify 3 / CLOSE-on-merge 56 /
CLOSE-on-staging-drain 3 / CANCEL 2 rows + 1 sub-scope / OPEN 31 = 418),
Round 21 claims applied (lane bodies #316–#321 read this lane):

Counts after refresh: CLOSE-main **323** (unchanged) + CLOSE-verify 3
(unchanged) + CLOSE-on-merge **61** (+5) + CLOSE-on-staging-drain 3
(unchanged) + CANCEL **2** rows + 1 sub-scope (unchanged) +
CLOSE-main-production-pending-Atlas-pin-apply **25** (new bucket) +
OPEN **1** (−30) = **418** ✓. The 418 is conserved; the 25-row bucket is
counted separately inside it and must not be read as Plane-closed.

- **CLOSE-on-merge +5 (56 → 61):** Low#2, #3, #4, #5, #7 via deduped
  #316 (final `97d47a50`). Low#5's row carries the pending-first-CI-execution
  note above.
- **CLOSE-main-production-pending-Atlas-pin-apply +25 (new):** the
  Atlas-25 (b) list enumerated under Part 4. Production correct on
  `3219c06a9`; Lane C's strengthened pin texts in #319's body are the
  owed Atlas drain step. Until Atlas applies them, these 25 stay in
  this pending bucket — not in CLOSE-main, not in OPEN.
- **OPEN 31 → 1 derivation:** OPEN31 = Atlas-25 + remainder
  (Low#2/#3/#4/#5/#7/#64). The remainder's five production rows move to
  CLOSE-on-merge via #316; the Atlas-25 move to the pending bucket;
  **Low#64 alone remains OPEN** (Atlas wiring owed; lane behavioural
  pins delivered in #316/#319, shared-gate registration outstanding).
  25 + 5 + 1 = 31 ✓.
- **Cohort outside the 418 (conventions unchanged, plus R21):**
  CR300-F1…F4 close on #300 merge; CR132-I1…I6 close on #132 merge;
  CR132-A1/A2 stay OPEN/STILL-unclassified; CR290-F2 stays OPEN (Atlas
  wiring); proportion-ci residual and CR303 union keys close on
  #308/#303 merges respectively; sweep135 A1/A2 close on #320 merge;
  coverage-pin key closes on #321 merge; seq750-narrowing key stays
  OPEN outside the 418 (defect not fixed — narrowing only). #317
  carries no keys. #309–#315 carry no bucket move this addendum (their
  bot state is Part 2; their merges are Atlas's drain).

## Reproduction / gates / what was NOT run

- Dedupe + CR-fix pins: `tests/plane21/b.ts` base `3219c06a9` (detached
  WT, pin file copied in) **2/6 exit 1**, final head `97d47a50` **8/0
  exit 0**; `tests/plane21/c.ts` (remaining rows, final asserts) base
  **41/0 exit 0**, final head `d72389d1` **41/0 exit 0** (node_modules
  symlinked read-only in own worktrees, removed before commits; main
  `node_modules` untouched).
- Live `sbs_stage` probe on amended #316 script (disposable HOME):
  wrong expected sha → rc 1 with no run dir published; correct → rc 0;
  unset → rc 0 + recording-only warning. Probe run dirs cleaned.
- NOT run this lane: live WebKit probe execution (fixture contract
  pinned at asset level; first live run owed on a Mac GUI session);
  live Xvfb display (no Linux/X host here); full mac-gate run (DMG
  gate; Low#7 pinned at source level + `bash -n`); any `release.yml`
  workflow execution (first CI execution pending, Part 1); full
  `npm test` chain / `tests/checks.ts` (lane files only, shared file
  untouched); cargo (no Rust touched — no heavy builds run this lane;
  disk guard held, see below); Playwright/e2e (no UI surface changed).
- Disk: 25 GiB available at lane start and at Part 1 settle (no builds
  run); own worktrees under `/tmp/laneR-r21` removed at close. Frozen
  paths untouched (`~/titer-220-wt`, main `node_modules`, Downloads).
  `main` was never pushed; #309–#315 branches were never pushed to;
  `tests/checks.ts` was never edited.
- Settle note (main moved mid-run): Atlas's drain landed while this
  lane ran — `origin/main` advanced `3219c06a9..e5b6824b` ("Merge
  staging/2.7.1", 2.7.1) and all seven #309–#315 heads
  (`5263c55a`, `7b1115be`, `a494faa2`, `c021b4e1`, `6d5708ef`,
  `a56f3fe2`, `4bfd03e7`) are ancestors of new main (verified
  `merge-base --is-ancestor` this lane). Merge-tree re-forecast for
  final #316 `97d47a50` and #319 `d72389d1` against `e5b6824b`: clean
  (exit 0 both). No bucket moves arise from the drain in this
  addendum (#309–#315 carry none, Part 2). This stacked PR's base tip
  `7b1115be` is on new main; retargeting is Atlas's call.
- Next window: recheck this run's silent trigger fires before any
  re-fire (late landings verdicted by `submitted_at`); first CI
  execution result for amended `release.yml` on #316; Atlas applies
  #319 pin texts (25-row pending bucket) and wires Low#64 at drain.
