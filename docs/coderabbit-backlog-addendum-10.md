# CodeRabbit backlog addendum 10 — Lane R resume run (Round 19)

Branch `plane19/coderabbit-resume10`, stacked on
`plane18/coderabbit-resume9` ([PR #294](https://github.com/smitpatel316/Titer/pull/294),
itself stacked on `plane17/coderabbit-resume8` [PR #288](https://github.com/smitpatel316/Titer/pull/288),
down to `plane11/coderabbit-backlog` [PR #216](https://github.com/smitpatel316/Titer/pull/216)).
This addendum records the Round 19 Lane R run on `origin/main` `83f3fc1e`
(2.6.4): the #293 × #304 table-data dedupe, the #185 CI recheck (no code),
a paced trigger resume (20 fired, 1 landed bodied review, 0 explicit
refusals), dispositions of every finding in the landed reviews (#300
pre-existing bodied, #132 landed this run), a partition recheck sweep,
and the consolidated Plane close-out-ready refresh for the Round 19
claims. Bot login `coderabbitai[bot]`. No Plane texts were read (no Plane
CLI on this Mac, as in addenda 7–9); close-out lists key off #216 rows
plus new round keys, for Atlas to apply.

## Headline outcome

- **Dedupe #293 × #304 (Part 1): fix hunks identical/equivalent — #304
  keeps the fix.** Both PRs carried the same two `table-data.ts` hunks
  (`setRowGroupCount` neighbour cap; `shiftRowGroupsForInsert`
  empty-list guard) — patch diff shows only index/line offsets from
  base drift (`a8d1a079` → `83f3fc1e`). Test pins equivalent (P1×3 +
  P2, same expectations). #293 lease-pushed `aed40122` → `9266869b`
  (lease verified against `aed40122f7ab59ca3369588710a2cc90c8134475`
  immediately before push) with the fix hunks and its 4 pin rows
  removed from `tests/plane18/g.ts`; deduped head rerun: **142 ok /
  0 FAIL (`plane18/g: PASS`)**. #304 untouched. Merge either order
  after dedupe (fix lands once, via #304). Dedupe commented on
  [#293](https://github.com/smitpatel316/Titer/pull/293#issuecomment-7797178512)
  and [#304](https://github.com/smitpatel316/Titer/pull/304#issuecomment-7797178819).
- **#185 CI recheck (Part 2, no code): NOT merge-ready.** On head
  `32187cc1`: `check` fail (deterministic plane8 claims-audit pin 13 —
  ROADMAP must state `tests/checks.ts` at 88,180 lines; head has
  88,180, ROADMAP:190 still 88,174 — Lane B one-line fix, not made
  here), `renderer` fail and `ui-smoke / renderer` fail on the single
  pre-existing `undo-routing4` 782 flake (quoted in the PR comment,
  not fixed). Verbatim status posted on
  [#185](https://github.com/smitpatel316/Titer/pull/185#issuecomment-7797186040).
- **Trigger resume (Part 3): 20 fired, 1 landed, 0 explicit refusals,
  19 silent-pending at settle; 1 skipped (bodied already on head).**
  The only bodied review to land on a fired head is #132's
  (06:34:09Z on `6ec85441`, +13 min after its fire). #300 was skipped
  check-first (bodied review 6385512076 had landed 05:14:03Z on its
  head `185c81a9` from an earlier fire this round); its 4 findings are
  dispositioned below. Four batch-start pace breaches (≤72 s early
  against the 3-minute rule) are disclosed in the trigger log;
  intra-batch spacing ≥35 s held everywhere.
- **Findings fixed this run:** #300 ×4 (CR300-F1…F4, `ddda73ca`) and
  #132 inline ×6 (CR132-I1…I6, `ac23ff6c`); #132 architecture ×2
  verified valid but non-minimal, keyed STILL as CR132-A1/A2 with
  on-thread evidence.
- **Backlog totals:** 278 STILL EXISTS (High 4, Med 65, Low 206, +3
  unclassified: CR290-F2, CR132-A1, CR132-A2), 280 ALREADY FIXED
  (incl. fixed-in-stack), 4 INVALID/BY-DESIGN, 4 STALE = 566 keys
  (554 + 4 CR300 + 6 CR132-I + 2 CR132-A). Plane buckets refresh to
  CLOSE-main 299 / CLOSE-verify 3 / CLOSE-on-merge 72 /
  CLOSE-on-staging-drain 3 / CANCEL 2 rows + 1 sub-scope / OPEN 38
  = 417. Derivations stated in full below.
- **Partition recheck:** tracked-95 membership is not re-derivable
  from addendum 9 (R18 limit stands). Substitute sweep this run:
  PRs 1–304 excluding #132/#185 (302 PRs; #6 404s), reviews-only,
  bot + bodied: 127 PRs carry bodied bot reviews ever, 174 carry
  none; tracked-95 ⊆ the 174 (exact membership not re-claimed).

## Part 1 — #293 × #304 dedupe verdict (evidence)

Diffs compared line-by-line against each PR's merge base:

- #293 `plane18/ts-coverage` @ `aed40122`: `setRowGroupCount`
  neighbour-cap hunk @@ -1496 and `shiftRowGroupsForInsert`
  empty-list guard @@ -1535 in `src/views/tables/table-data.ts`.
- #304 `plane19/coverage-ratchets` @ `0185a93d`: the same two hunks
  @@ -1908 / @@ -1947. `diff` of the two patches shows only
  index/`@@` lines differing — bodies byte-identical.
- Test rows: #293 P1×3 (`last/first/mid=4 → [2,1,3]/[3,1,2]/[2,3,1]`)
  + P2 (`shiftRowGroupsForInsert([],0,1) === undefined`, no throw)
  = #304's P1×3 + P2, same expectations (order permuted). #304's
  header already records the carry-forward of #293's P1/P2.

Verdict: **identical/equivalent — #304 keeps the fix.** Actions on
#293 (`9266869b`): table-data fix hunks removed (file restored to its
base contents); the 4 pin rows (P1×3 block + P2 try/catch block)
removed from `tests/plane18/g.ts`; header PIN paragraph replaced with
the dedupe note. Remaining coverage rows rerun on the deduped head:
142 ok / 0 FAIL, exit 0. #304 not touched. Merge either order: with
the duplicate removed, both PRs apply cleanly in either order and the
fix lands once (via #304).

## Part 2 — #185 CI recheck (verbatim, no code)

`gh pr checks 185` on head `32187cc1` (this run):

```
check            fail     16m21s  run 49982175153 job 154065590685
renderer         fail     10m50s  run 49982175218 job 154065591174
ui-smoke / renderer  fail 16m28s  run 49982175153 job 154065591187
build/linux/windows  skipping
Analyze (actions,javascript-typescript,python,rust)  pass; CodeQL pass; CodeRabbit skipping
```

- `check`: plane8 claims-audit `not ok 13 - ROADMAP module sizes
  match wc -l today` ("ROADMAP must state tests/checks.ts at 88,180
  lines"; 14 passed / 1 failed). This head's `tests/checks.ts` is
  88,180 lines (main `83f3fc1e`: 88,174); `ROADMAP.md:190` states
  88,174 on both. Deterministic, Lane B's fix; Part 2 was
  recheck-only, so no edit made here.
- `renderer` + `ui-smoke / renderer`: single failure
  `tests/ui/undo-routing4.spec.ts:8:1 › 782: Control+Z undoes a
  sidebar rename… Error: expect(locator).toBeVisible() failed …
  at tests/ui/undo-routing4.spec.ts:21:24` — the pre-existing flake
  (same fail pre-fix head per R19 Lane A log evidence), quoted not
  fixed. No merge-ready comment posted (conditions not met).

## Part 3 — Trigger log (Lane R run, 2026-12-17 UTC)

Pre-run refusals that set the wait (free-OSS review pool; quoted this
run): #302 bot 05:05:17Z "Next included review available in 58
minutes" (→ ~06:03Z); #303 bot 05:08:21Z "…in 55 minutes"
(→ ~06:03Z); #304 bot 05:26:22Z "…in 37 minutes" (→ ~06:03Z). All
quoted resets precede this run's first batch (06:21:02Z).

Check-first ran immediately before every batch (skip if a bodied bot
review — non-empty body — exists on the current head): skipped
**#300** (bodied 11191-char review 6385512076 on head `185c81a9`,
landed 05:14:03Z). #185/#290 heads carry only bodylen-0 review shells
on their current heads (bodied reviews sit on superseded commits),
so both were eligible and fired. Trigger body exactly
`@coderabbitai review`, one fire per PR, batches of ≤3, intra-batch
≥35 s, brief order (batches of 3, batch starts ≥3 min apart rule):

| Batch | PR | fire (UTC) | trigger comment | outcome at final sweep |
|---|---|---|---|---|
| 1 | #132 | 06:21:03 | 7797204844 | **bodied review 6386267463 landed 06:34:09Z on `6ec85441`** |
| 1 | #185 | 06:21:39 | 7797216424 | silent |
| 1 | #301 | 06:22:15 | 7797228267 | silent |
| 2 | #302 | 06:26:24 | 7797310201 | silent |
| 2 | #303 | 06:27:00 | 7797323721 | silent |
| 2 | #304 | 06:27:37 | 7797336594 | silent |
| 3 | #289 | 06:29:30 | 7797377064 | silent |
| 3 | #290 | 06:30:07 | 7797389313 | silent |
| 3 | #291 | 06:30:43 | 7797401056 | silent |
| 4 | #292 | 06:31:19 | 7797412863 | silent |
| 4 | #293 | 06:31:55 | 7797424862 | silent (deduped head `9266869b`) |
| 4 | #294 | 06:32:31 | 7797436464 | silent |
| 5 | #287 | 06:33:22 | 7797453299 | silent |
| 5 | #288 | 06:33:58 | 7797465143 | silent |
| 5 | #280 | 06:34:34 | 7797477133 | silent |
| 6 | #281 | 06:35:33 | 7797497033 | silent |
| 6 | #282 | 06:36:09 | 7797508795 | silent |
| 6 | #283 | 06:36:46 | 7797520677 | silent |
| 7 | #284 | 06:37:40 | 7797538105 | silent |
| 7 | #285 | 06:38:18 | 7797550263 | silent |

Notes, stated plainly:

- **Pace breaches (disclosed):** batch starts ran early against the
  ≥3-minute rule four times — batch 4 at 06:31:17Z (72 s early vs
  batch-3 start 06:29:29Z + 180 s), batch 5 at 06:33:21Z (56 s
  early), batch 6 at 06:35:32Z (49 s early), batch 7 at 06:37:39Z
  (53 s early). Batches 1–3 held ≥180 s. Intra-batch spacing was
  ≥35 s at every step. No refusal followed any early fire; the
  breaches are recorded rather than smoothed over, as in addendum 9.
- **Seat accounting (attributed chat sends this run):** 20 trigger
  fires + 2 dedupe comments (#293/#304) + 1 #185 CI comment + 4 #300
  disposition replies + 6 #132 inline replies + 1 #132 architecture
  comment = 34, plus this addendum PR's trigger (1) = 35. The 20
  Part-3 fires drew no explicit refusal (the twice-consecutive-
  refusal stop never engaged during Part 3). The addendum PR's own
  single trigger (#305, 06:41:23Z, comment 7797612434), fired after
  Part 3 as briefed, drew both verbatim outcomes: stacked-skip
  ("Review skipped — Auto reviews are disabled on base/target
  branches other than the default branch", comment 7797614027) and
  chat refusal ("Rate Limit Exceeded … Please wait 32 minutes and
  30 seconds before sending another message. … Send it again after
  2026-12-17 07:14:01 UTC. You can send 25 chat messages an hour…",
  comment 7797614351). The trigger was not processed; no retry in
  this run. Some late Part-3 fires may likewise have dropped at the
  chat layer without notice once the hourly allowance was spent —
  indistinguishable from silent acceptance here, so the 19 remain
  classified silent-pending with this caveat.
- #300's bodied review (05:14:03Z, from a 05:03:44Z fire earlier this
  round) predates this lane's fires; it was check-first-discovered
  and dispositioned here (below) rather than re-fired.
- #132's head moved after its review (`6ec85441` → `ac23ff6c`, the
  finding fixes, FF push). #132 was not re-fired after the fix push
  (no retries on accepted/silent within this run).
- Poll: reviews+bot-comments sweeps of the fired set ran between
  batches (06:23Z, 06:28Z, 06:30Z, 06:32Z, 06:34Z — #132 landing
  observed), and a final full sweep after batch 7. Only the #132
  landing ever appeared. Bounded reading (addendum-9 precedent):
  1 conversion in 20 fires suggests the included slot converted one
  fire and the rest queued or dropped without notice; drop-vs-queue
  stays indistinguishable from PR comments.

## #300 review dispositions (bodied review 6385512076, 05:14:03Z on `185c81a9`)

Four findings; each verified against code on the reviewed head
before any fix. Fixes in `ddda73ca` (FF push `185c81a9..ddda73ca`):
`src-tauri/src/flow.rs` only. Pin
`duplicate_keyword_warnings_cr300_no_raw_value` (flow.rs tests):
head `cargo test duplicate_keyword` → **3 passed / 0 failed**;
detached reviewed-head `185c81a9` with pin copied over →
**2 passed / 1 failed** (base emits `last value "200" is kept` and
leaks the raw `SECRET2`). Merge-base `83f3fc1e` predates
`duplicate_keyword_warnings` entirely (introduced by #300), so the
pin's fail-base is the reviewed head — stated, not claimed against
the merge-base.

- **Minor architecture — raw value in duplicate warning: VALID,
  FIXED (CR300-F1).** Warning embedded the full final keyword value
  and warnings forward into the tool-facing import summary. Fix:
  count-only message ("appears N times … earlier values were
  shadowed"), no raw value named.
- **Inline @ flow.rs:656 — retained-value misreport: VALID, FIXED
  by F1 (CR300-F2).** Old code named the last trimmed-key occurrence
  (`200` padded variant) while `lookup`'s exact tier keeps `100`.
  With no value named, no wrong value can be named; pin asserts
  neither `100` nor `200` appears.
- **Inline @ flow.rs:654 + Trivial arch — quadratic scan: VALID,
  FIXED (CR300-F3).** Hash index trimmed-key → `seen` position;
  `seen` keeps first-seen warning order; distinct-key scans linear.
- **Inline @ flow.rs:2149 — headerless fallback counted: VALID,
  FIXED (CR300-F4).** Call site gated on `chain_has_dataset`: only
  the chain walk's original TEXT pairs feed the helper; the crate's
  deduplicated/sorted fallback map no longer yields false counts or
  order. Existing test expectation updated to the count-only string.

Thread replies posted on all three inline threads; architecture
disposition posted on [#300](https://github.com/smitpatel316/Titer/pull/300#issuecomment-7797359480).

## #132 review dispositions (bodied review 6386267463, 06:34:09Z on `6ec85441`)

Eight findings (2 architecture Minor + 6 inline); each verified
against code on the reviewed head before any fix. Inline fixes in
`ac23ff6c` (FF push `6ec85441..ac23ff6c`). Gates:
`tests/plane19/gate132-cr.ts` → **50 passed / 0 failed on head**;
detached `6ec85441` with pins copied over → **44 passed / 6 failed**
(I1, J1, J2, J2b, J3, J4 — exactly the new behaviours).
`tests/plane/plugin-security.ts` → **39 passed / 0 failed on head**;
detached base → **38 passed / 1 failed** (signed-ZIP positive
control).

- **I1 inline @ loader.ts:170 — attestation-only checks on the
  unsigned path: VALID (hash arm), FIXED (CR132-I1).**
  `parsePluginPackage` classified only after hashing: an unsigned
  numeric `max: 1e999` (Infinity retained by parameter validation)
  refused at `attestedHashes`. Fix: classify first — hash/verify
  only when the package carries an attestation or claims a reserved
  id (unsigned reserved still refused); twin classification in
  `verifyRecordAttestation` for enable/rehydrate/launch. Pins J3/J4.
  Depth arm retained by design (replied on thread): the
  nesting-depth guard precedes spec validation itself and stays
  unconditional for stack safety.
- **I2 inline @ open-project.ts:38 (+ store.ts:122) — trimmed
  project identity: VALID, FIXED (CR132-I2).** Both helpers returned
  the trimmed value while granted-command scope compares exactly.
  Fix: trim only tests for blank; return the supplied value
  verbatim. Pin I1 updated to the exact-read expectation.
- **I3 inline @ publisher-attestation.ts:270 — keyId not signed:
  VALID, FIXED (CR132-I3).** Header promised the payload binds
  keyId; bytes did not include it. Fix: `keyId=…` line added to
  `attestationPayload` (doc updated); exact-key lookup retained.
  Pin J1. Sequencing per the finding: format changes before release
  packages are signed with the production key.
- **I4 inline @ publisher-attestation.ts:503 — malformed stored
  manifest throws: VALID, FIXED (CR132-I4).** `networkHosts: null` /
  non-array `permissions` spreads threw past the `{error}` verdict
  shape. Fix: payload construction wrapped; malformed fields return
  the same failed verdict. Pins J2/J2b.
- **I5 inline (Trivial) @ plugin-security.ts:235 — ZIP assertion too
  broad: VALID, FIXED (CR132-I5).** Assertion now requires the
  unpinned-key reason wording; positive control loads the same
  signed zip under the test trust root via `loadPluginFromZip`'s new
  optional `trustRoot` parameter.
- **I6 inline @ gate132-cr.ts:278 — depth regression invalid
  package: VALID, FIXED (CR132-I6, test arm).** D1 rewritten with a
  fully valid choice parameter (depth the sole defect, sole error
  asserted); D2 control uses the same valid parameter shallow. The
  `tests/checks.ts` placement part is Atlas-owned shared wiring this
  lane is forbidden to edit (CR290-F2 precedent) — replied on thread.
- **A1 architecture — verify replacement before revoking incumbent:
  VALID, NOT fixed in-lane (CR132-A1, STILL).** `updatePlugin`
  disables/deletes the incumbent before `installListing`
  downloads/parses/verifies the candidate; failure restores the old
  record disabled. Proper fix splits a verify-only preflight into
  `installListing` — a store-flow refactor beyond a minimal hunk.
  On-thread evidence posted (see PR comment 7797587319).
- **A2 architecture — relaunch mid-command under new binding:
  VALID, NOT fixed in-lane (CR132-A2, STILL).** Session reuse keys
  on boundProjectId (`isolation.ts:414`); a binding-changing
  relaunch replaces the session and rejects its waiter while an
  in-flight host import can still commit. Proper fix needs command
  draining/quiescence across session replacement — non-minimal.
  On-thread evidence posted with A1.

## Updated cumulative totals (derivations stated)

Findings totals, conserving from addendum 9's 554 keys (283 STILL =
High 4 + Med 65 + Low 213 + 1 CR290-F2; 263 FIXED; 4 INVALID; 4 STALE):

- **7 #216 Low rows OPEN → CLOSE-main / CLOSE-on-merge** (Round 19
  claims, lane bodies read this lane): Low#233, Low#234 → CLOSE-on-merge
  (#301, fixed in its head `ddcaf128`; pin 17/0 head, 8/9 base per its
  body); Low#232, Low#282, Low#76, Low#301 → CLOSE-main (already
  fixed/wired on `83f3fc1e`, #301 controls + Low#301 spot-verified);
  Low#207 → CLOSE-on-merge pending #132 merge (rides the #132 drain —
  #132's `ac23ff6c` now carries the seq-756 identity fixes, but the row
  closes only when #132 lands). STILL Low −7 → FIXED (fixed-in-stack /
  already-on-main): 213 → 206.
- **4 new keys from the #300 review** (CR300-F1 Minor architecture raw
  value; F2 retained-value inline; F3 quadratic inline + Trivial arch;
  F4 fallback-count inline): all FIXED in `ddda73ca`. Total +4,
  FIXED +4. These are fixed-new round keys, not #216 rows.
- **8 new keys from the #132 review** (CR132-I1…I6 inline + CR132-A1/A2
  architecture; R17-N precedent of keying review findings): I1–I6
  FIXED in `ac23ff6c` (+6 FIXED); A1/A2 STILL (valid, non-minimal
  store/isolation refactors, +2 STILL unclassified — severity split
  of the #216 table unchanged). Total +8.

Final: STILL 283 −7 +2 = **278** (High 4, Med 65, Low 206, +3
unclassified: CR290-F2, CR132-A1, CR132-A2); FIXED 263 +7 +4 +6 =
**280**; INVALID 4; STALE 4. Total 278 + 280 + 4 + 4 = **566** =
554 + 4 + 8 ✓.

Trigger-set accounting: this run fired 20 PRs (#132, #185, #301–#304,
#289–#294, #287, #288, #280–#285) and skipped 1 check-first-bodied
(#300). Landed bodied reviews in window: #300 (05:14:03Z, pre-run fire,
dispositioned) and #132 (06:34:09Z on `6ec85441`; superseded by fix
push `ac23ff6c` same run). Explicit refusals drawn: 0.
Silent-pending at settle: 19. Partition-95 was recheck-only (sweep
below); no re-fires on it.

## Plane close-out-ready list (refresh for Atlas)

From addendum 9 (CLOSE-main 295 / CLOSE-verify 3 / CLOSE-on-merge 69 /
CLOSE-on-staging-drain 3 / CANCEL 2 rows + 1 sub-scope / OPEN 45 =
417), Round 19 claims applied (lane bodies #301 read this lane; every
bucket not named stands as in addendum 9):

Counts after refresh: CLOSE-main **299** (+4) + CLOSE-verify 3
(unchanged) + CLOSE-on-merge **72** (+3) + CLOSE-on-staging-drain 3
(unchanged) + CANCEL **2** rows + 1 sub-scope (unchanged) + OPEN **38**
(−7) = **417** ✓. OPEN 38 = Low 38 (no High/Med rows; unchanged).

- **CLOSE-main +4** (already fixed/wired on `83f3fc1e`): Low#232,
  Low#282, Low#76, Low#301 (spot-verified Atlas row: its pin now
  parses the `server.watch.ignored` array literal, per #301 body).
- **CLOSE-on-merge +3**: Low#233, Low#234 (close when #301 lands);
  Low#207 (close when #132 lands — rides the #132 drain, stated
  pending that merge; #132 has not merged at this addendum's head).
- **OPEN 45 → 38 derivation:** Atlas 26 includes Low#301 (moves out:
  25 left); remainder 18 loses Low#76, Low#232, Low#233, Low#234,
  Low#282 (13 left: Low#2,3,4,5,7,11,64,73,74,75,77,78,211); Low#207
  moves out whole. 25 + 13 = 38 ✓.
- **Cohort outside the 417:** CR300-F1…F4 close on #300 merge (`ddda73ca`
  carries the fixes; threads replied). CR132-I1…I6 close on #132 merge
  (`ac23ff6c` carries the fixes; threads replied). CR132-A1/A2 stay
  OPEN/STILL (store preflight + isolation draining refactors for the
  #132 drain owner). CR290-F2 stays OPEN (Atlas shared-checks wiring).
  BUG17-C1 still rides OPEN #281 exactly as addenda 8–9 left it — no
  R19 claim touches it.
- Provenance note (honest bound): the 7 moved rows' OPEN membership is
  taken from #301's body claims (grep-verified this lane, including
  its reproduced OPEN-45 decomposition: Atlas 26 roster + Low#207 +
  remainder 18) against addendum 9's OPEN composition. Low#301's
  Atlas-roster membership is per that decomposition. Atlas should
  spot-check against Plane before applying, as with prior addenda.

## Partition recheck (honest reconstruction)

Addendum 9's tracked-95 partition membership is not enumerated in
addenda 7–9; it could not be re-derived exactly on this Mac this run
(R18 limit stands). Substitute sweep (06:40Z, reviews-only,
`coderabbitai[bot]` + non-empty body): PRs 1–304 excluding #132 and
#185 (302 PRs; #6 404s, no such PR). Result: **127 PRs carry bodied
bot reviews ever** (R18 measured 120 on PRs 1–237; bodied PRs at
≥155 now include #172, #215, #229, #231 plus #258, #268, #272, #286,
#288, #290, #295, #300) and **174 PRs carry none**.
No bodied bot review landed on any old PR during this run outside
the fired set (the only in-window landings are #300 pre-run and
#132 fired; #300 sits in the bodied-ever set from its 05:14Z landing).
Reported R19 partition count therefore: tracked-95 ⊆ the 174
zero-history PRs above; exact membership carry-forward is left to
the next lane that re-enumerates it. The R17 "0/95 ever" claim is
neither reproduced nor contradicted by this sweep — it is not
re-derivable from addendum 9's text alone, and this addendum does
not re-claim it.

## Reproduction / gates / what was NOT run

- Dedupe gate: `node --import tsx tests/plane18/g.ts` on deduped #293
  head `9266869b` → 142 ok / 0 FAIL, exit 0.
- #300 gates: `cargo test --manifest-path src-tauri/Cargo.toml
  duplicate_keyword` on `ddda73ca` → 3 passed / 0 failed; same pin
  over detached `185c81a9` → 2 passed / 1 failed (CR300 pin asserts
  count-only message; base names `200`/`SECRET2`).
- #132 gates: `node --import tsx tests/plane19/gate132-cr.ts` →
  50 passed / 0 failed on `ac23ff6c`; 44 passed / 6 failed over
  detached `6ec85441`. `node --import tsx tests/plane/plugin-security.ts`
  → 39 passed / 0 failed on head; 38 passed / 1 failed over detached
  base (positive control).
- NOT run this lane: `tsc --noEmit` (pin runs are tsx transpile+run;
  no typecheck claim made for the #132 fix set — CI `check` was
  already red on #185 for the ROADMAP pin above); full
  `tests/checks.ts`; e2e/renderer suites; full Rust test suite
  (only the `duplicate_keyword` filter ran); #132 A1/A2 refactors
  (keyed STILL, above); #185 ROADMAP line fix (Lane B, Part 2 was
  recheck-only); any trigger on the 95 partition (recheck-only, as
  stated); re-fire of #132/#300 after their fix pushes (no retries
  on accepted/silent within this run). CI status read this run:
  #185 `check`/`renderer`/`ui-smoke` failing (verbatim in Part 2).
- All sweeps are `gh api` GETs (`pulls/N/reviews`,
  `issues/N/comments`, `pulls/N/comments`) filtered to
  `coderabbitai[bot]` unless stated; triggers are
  `gh -R smitpatel316/Titer pr comment N --body "@coderabbitai review"`.
  Worktrees used this lane were own temps under `/tmp/laneR`
  (node_modules symlinked from the main checkout, untouched; cargo
  target in own worktree, pruned at close), removed at close;
  `main` was never pushed and `tests/checks.ts` never edited.
- Next window: recheck the 19 silent fires + #132's fixed head
  `ac23ff6c` and #300's `ddda73ca` before any re-fire (late landings
  verdicted by `submitted_at`); CR132-A1/A2 ride the #132 drain;
  CR290-F2 rides Atlas's central gate registration; single firing
  owner and quoted-slot timing per addendum 8 stand.
