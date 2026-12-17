# CodeRabbit backlog addendum 9 — Lane R resume run (Round 18)

Branch `plane18/coderabbit-resume9`, stacked on `plane17/coderabbit-resume8`
([PR #288](https://github.com/smitpatel316/Titer/pull/288), itself stacked on
`plane16b/coderabbit-resume7` — PR #279 lineage — down to
`plane11/coderabbit-backlog` [PR #216](https://github.com/smitpatel316/Titer/pull/216)).
This addendum records the Round 18 Lane R run: the Low#61 dedupe between
PR #291 and PR #292, a paced trigger resume after the ~01:59Z free-OSS
review-pool reset (14 fires, 1 landed bodied review, 0 explicit refusals),
dispositions of every finding in the one landed review (#290), a partition
recheck sweep, and the consolidated Plane close-out-ready refresh for the
Round 18 lane claims (#289–#292). Bases: `origin/main` `31fd7ca8`
(unchanged this run); stack tip `plane17/coderabbit-resume8` `ce33079009`.
Bot login `coderabbitai[bot]`. No Plane texts were read (no Plane CLI on
this Mac, as in addenda 7–8); close-out lists key off #216 rows plus new
round keys, for Atlas to apply. Held PRs were not triggered (see Trigger
log for #132/#185, fired once each this run per the Round 18 brief — the
hold that applied in R17 ("held #132/#185 never triggered") was lifted for
this run by the brief, which orders one fire each on their rebased heads).

## Headline outcome

- **Low#61 dedupe (Part 1): #291 subsumes #292.** Both PRs rechecked
  plugin liveness after the args sizing walk and after the result sizing
  walk in `src/plugins/isolation.ts`, and `git merge-tree` showed a
  content conflict there. #291 (plane18/cr-stats) defines one
  `assertSessionLive()` helper and calls it at both walks (with
  live-grants refresh + `requirePluginCommand` after the args walk);
  #292 (plane18/cr-ui-bridge) inlined the identical guards at the same
  two walks, including the same grants refresh. Same walk, same guard,
  same semantics — #292's copy is fully subsumed, so the weaker hunk was
  removed from #292 in `d3380b2f` (lease-pushed over verified
  `b131ecf6`), with its pin section A (A1–A5) removed from
  `tests/plane18/f.ts`; #291 keeps its copy and its pin. Post-dedupe the
  union merges clean (merge-tree tree `e6e4d639`, no conflicts).
  Low#61 is counted **once**, under #291, below. Merge order for the
  pair: either order now applies; #291+#292 land without a textual
  conflict in isolation.ts.
- **Trigger resume (Part 2): 14 fired, 1 landed, 0 refused (explicit),
  13 silent-pending at settle.** Fires ran paced ≥185 s apart (one
  disclosed breach, below) after the pool reset quoted by the pre-run
  refusals (`01:58:39Z`–`01:59:19Z`). The only bodied review to land by
  the final sweep (02:46:30Z) is #290's (02:09:52Z, on head `6d90651e`,
  +7 min 26 s after its fire, with no in-progress notice — silent
  acceptance then conversion). No bot reply of any kind was posted to
  the other 13 fires by settle; per the addendum-7 classifier they are
  accepted-pending (silence), not refusals — the consecutive-refusal
  stop rule never engaged. Late landings after 02:46:30Z belong to the
  next addendum by `submitted_at`.
- **#290 findings (4): 3 fixed same-run, 1 Atlas-owned.** The landed
  review's architecture finding (unify marks overwrite), the
  saved-layouts outlineColor minor, and the prism-write title-fallback
  minor were verified valid in code and fixed in `1a62f3d2` with pins
  CR290-F1/F3/F4 in `tests/plane18/c.ts` (suite 20 passed / 0 failed on
  head; the 3 new rows fail on base `31fd7ca8`). The Major gate-
  registration finding (tests/plane18 dirScripts) is valid in substance
  but is shared-`tests/checks.ts` wiring this lane is forbidden to edit;
  replied on-thread with the Atlas-wiring evidence (see Dispositions).
- **Backlog totals:** 283 STILL EXISTS (High 4, Med 65, Low 213, +1
  unclassified CR290-F2), 263 ALREADY FIXED (incl. fixed-in-stack),
  4 INVALID/BY-DESIGN, 4 STALE = 554 keys (547 + 3 #289 fixed-new +
  4 CR290). Plane buckets refresh to CLOSE-main 295 / CLOSE-verify 3 /
  CLOSE-on-merge 69 / CLOSE-on-staging-drain 3 / CANCEL 2 rows + 1
  sub-scope / OPEN 45 = 417. Derivations stated in full below.
- **Partition recheck:** R17's tracked 95-member pending list is not
  re-enumerated in addendum 8, so membership was not re-derivable this
  run; this lane instead swept PRs 1–237 excluding held #132/#185
  (235 PRs, reviews-only, bot + bodied): 120 PRs carry bodied bot
  reviews ever (all on pre-#155 heads plus #172/#215/#229/#231), 115
  carry none. No new bodied review landed on any old PR this run. The
  tracked-95 are a subset of the zero-history PRs; the exact R18
  partition count is reported as that subset relation, not re-claimed
  as a re-derived 0/95 (see Partition recheck).

## Part 1 — Low#61 dedupe verdict (evidence)

Diffs compared line-by-line against `origin/main` `31fd7ca8`:

- #291 `src/plugins/isolation.ts`: adds `assertSessionLive()` (status +
  active-webview identity check, then `checkEnabled` + teardown) before
  the timeout resolution; calls it after `assertPayloadWithinCap(args)`
  together with `resolveLiveGrantedPermissions` /
  `resolveLiveDeclared` refresh and a second `requirePluginCommand`;
  calls it again after `assertPayloadWithinCap(result)` before
  `session.calls++`.
- #292 same file: inlines the identical two checks after the args walk
  (including the same grants refresh + re-require) and after the result
  walk. No additional walk, guard, or semantic difference.
- Pre-dedupe `git merge-tree origin/plane18/cr-stats
  origin/plane18/cr-ui-bridge` → CONTENT CONFLICT in
  `src/plugins/isolation.ts` (stages `02c8edd3` / `d2666a27` /
  `e1ba29a1`). Post-dedupe merge-tree → single tree `e6e4d639…`, clean.

Verdict: **subsumption, not complementarity** — the task's expected
case. Actions: #292 isolation.ts restored to main contents (the Low#61
hunks were that file's only change in #292); `tests/plane18/f.ts`
section A removed plus its now-unused isolation imports and header
bullet replaced with the dedupe note; lease-push
`b131ecf6..d3380b2f` (`--force-with-lease` against the verified remote
oid); dedupe explained on
[#292](https://github.com/smitpatel316/Titer/pull/292#issuecomment-7791681408)
and the keep noted on
[#291](https://github.com/smitpatel316/Titer/pull/291#issuecomment-7791681772).
Gates for the deduped #292 pin: **29 passed / 0 failed on head**
(`node --import tsx tests/plane18/f.ts`; A1–A5 gone with the hunk);
**18 passed / 11 failed on base** `31fd7ca8` in a detached worktree
(fix rows B3/C1/C2/D1/D2/E1–E4/E8/F1 fail, controls pass) — remaining
Lane F fixes still base-fail demonstrable. `tsc` was NOT run for this
dedupe (isolation.ts is byte-identical to main after the revert; the
pin green run validates f.ts). #291 was not modified by the dedupe.

## Part 2 — Trigger log (Lane R run, 2026-12-17 UTC)

Pre-run refusals that set the wait (all free-OSS review-pool, shared
across the repo; quotes from bot bodies read in full this lane):

- #289 bot 01:05:39Z: "Next included review available in 53 minutes"
  (→ ~01:58:39Z).
- #290 bot 01:09:19Z: "Next included review available in 50 minutes"
  (→ ~01:59:19Z).
- #292 bot 01:24:05Z: "Next included review available in 35 minutes"
  (→ ~01:59:05Z).
- #291 bot 01:11:22Z (chat pool, distinct): "Please wait 2 minutes and
  38 seconds… Send it again after 2026-12-17 01:14:01 UTC" (25 chat
  messages/hour allowance).
- #287 bot 00:28:26Z: "Next included review available in 19 minutes"
  (→ ~00:47:26Z; long past before this run).

This lane fired nothing until after the pool reset. Check-first ran
immediately before every fire (skip if a bodied bot review exists on
the current head): skipped **nothing** — #288/#132/#185 carry bodied
reviews only on superseded commits (`baf3fabf` / `39d552f2` /
`22aa23ec`), never on their current heads. Trigger body exactly
`@coderabbitai review`, one fire per PR, ≥185 s between fires
(batches of 1), in brief order:

| PR | fire (UTC) | trigger comment | outcome at final sweep 02:46:30Z |
|---|---|---|---|
| #289 | 01:59:11 | 7792289588 | silent — no bot reply/review (see note) |
| #290 | 02:02:26 | 7792351152 | **bodied review landed 02:09:52Z on `6d90651e`** |
| #291 | 02:05:46 | 7792417129 | silent |
| #292 | 02:09:01 | 7792483686 | silent (head `d3380b2f` post-dedupe) |
| #287 | 02:12:23 | 7792550384 | silent |
| #288 | 02:13:06 | 7792563832 | silent — **pace breach, see below** |
| #132 | 02:16:19 | 7792625939 | silent (head `0114811d`) |
| #185 | 02:19:43 | 7792690159 | silent (head `238191d9`) |
| #280 | 02:23:06 | 7792754739 | silent |
| #281 | 02:26:24 | 7792819473 | silent |
| #282 | 02:29:44 | 7792881986 | silent |
| #283 | 02:33:05 | 7792946013 | silent |
| #284 | 02:36:25 | 7793009220 | silent |
| #285 | 02:39:49 | 7793072759 | silent |

Notes, stated plainly:

- **Pace breach (disclosed):** #288 fired 43 s after #287 (02:12:23Z →
  02:13:06Z), not ≥3 min. The investigation calls between the fires ran
  in seconds and the background pace timer had not elapsed; the fire
  went out on the check-first result alone. No chat refusal followed
  (bot stayed silent on #288), and every fire after it held ≥185 s.
  The breach is recorded here rather than smoothed over; the 43-second
  pair counts as two attributed seats.
- #289 fired at 01:59:11Z, inside the spread of quoted resets
  (01:58:39Z–01:59:19Z). It drew no reply and no review through settle
  (47 min). Whether it was dropped at the boundary or is still queued
  is indistinguishable from PR comments; it is classified
  accepted-pending-silent like the other 12, with this caveat attached
  to #289 alone.
- #290's head moved after its review (`6d90651e` → `1a62f3d2`, the
  finding fixes). #290 was **not** re-fired this run; the fixed head
  awaits the next round's trigger. Its review findings are verdicted
  below on the reviewed head.
- Seat accounting (attributed chat sends this run): 14 trigger fires +
  2 dedupe comments (#291/#292, pre-reset window) + 4 #290 disposition
  replies = 20. No fire drew a chat or review refusal, so the
  twice-consecutive-refusal stop never engaged and no verbatim reset
  quote was generated this run.
- Poll: reviews+bot-comments sweep of the fired set at 02:12:14Z,
  02:14:31Z, 02:19:34Z, 02:22:55Z, 02:26:16Z, 02:29:35Z, 02:32:55Z,
  02:36:16Z, 02:39:39Z, settle polls 02:43:03Z and 02:46:30Z. Only the
  #290 landing ever appeared. Bounded reading (addendum-8 precedent):
  the single post-reset conversion (#290, +7.5 min) vs 13 silences
  suggests the included slot converted one fire and the rest queued or
  dropped without notice; drop-vs-queue stays indistinguishable here.

## #290 review dispositions (review 6383899476-class, 02:09:52Z on `6d90651e`)

Four findings; each verified against code on the reviewed head before
any fix. Fixes in `1a62f3d2` (FF push `6d90651e..1a62f3d2`), pins
CR290-F1/F3/F4 in `tests/plane18/c.ts`. Suite gates: **20 passed /
0 failed on head**; on base `31fd7ca8` (detached worktree, pin copied
over): **8 passed / 12 failed**, with CR290-F1/F3/F4 failing on their
exact asserted behaviours (peer shape overwritten `square`→`circle`;
point `outlineColor "#ff0000"` surviving grayscale; blank-title
readback wording with no fallback mention).

- **Architecture (Trivial) — grayscale/Unify marks overwrite: VALID,
  FIXED.** `propagateUnifyStyle` applied matched aspects
  `["colors","marks"]` whenever `series` changed, so the grayscale
  preset's color-only series edit copied the edited graph's marks onto
  unified peers positionally. Fix in `src/lib/graph-unify.ts`: forward
  only aspects whose fields changed in this edit (`color` → colors;
  `shape`/`dash`/`pattern` → marks). Disposition posted on
  [#290](https://github.com/smitpatel316/Titer/pull/290#issuecomment-7792589806);
  pin CR290-F1 drives the propagation both ways (color-only preserves
  peer `square`; marks-only preserves peer color).
- **Minor @ `src/lib/saved-layouts.ts:518` — clear per-point
  outlineColor: VALID, FIXED.** Cleanup destructured only `color`,
  leaving `own.outlineColor` to beat the preset's `pointOutlineColor`
  in `plot-helpers.ts`. Fix: destructure `outlineColor` out alongside
  `color` (non-color fields kept). Replied on thread
  (4956218231 → 4956254044); pin CR290-F3.
- **Minor @ `src/lib/prism-write.ts:562` — exclude title fallbacks
  from blank count: VALID, FIXED.** `writtenValues` pooled table name,
  data-set titles, and cells, so a break-only title was reported as
  reading back blank while `prism.ts` substitutes `"Y"` /
  `"Imported table"`. Fix: count blank cells and blank titles
  separately; cells keep the blank-readback sentence, titles report
  the reader fallback explicitly. Replied on thread
  (4956218227 → 4956254193); pin CR290-F4 (break-only data-set title
  and break-only table name).
- **Major @ `tests/plane18/c.ts:4` — register tests/plane18 gates:
  VALID in substance, ATLAS-OWNED (not fixed in-lane).** Evidence:
  (1) this lane's standing rule forbids editing shared
  `tests/checks.ts` (lane-owned pin files only — the same posture as
  #292's Low#64 row); (2) addendum 8 already carries shared-checks
  wiring as Atlas work (26 OPEN rows; Low#64 Atlas-owned); (3) every
  Round 18 lane PR adding `tests/plane18/` files (#289/#291/#292
  included; CI `check` red on #290 and #291 alike this run) carries
  the identical exposure, so `dirScripts`/`test:plane18` registration
  lands once centrally. Replied on thread (4956218237 → 4956254324)
  with this evidence; no code change. Keyed below as CR290-F2 (STILL,
  Atlas wiring) so the finding is not lost.

## Updated cumulative totals (derivations stated)

Findings totals, conserving from addendum 8's 547 keys (308 STILL =
High 4 + Med 65 + Low 239; 231 FIXED; 4 INVALID; 4 STALE):

- **18 #216 Low rows OPEN → CLOSE-on-merge** (fixed in open Round 18
  stack; pins fail on base per lane PRs): #290 Low#54, Low#99, Low#100,
  Low#177, Low#208, Low#209, Low#302 (7); #291 Low#240, Low#241,
  Low#242, Low#259, Low#25, Low#61, Low#247 (7, Low#61 counted once —
  deduped Part 1); #292 Low#53, Low#157, Low#158, Low#161 (4; its
  Low#61 copy removed, not double-counted). STILL Low −18 → FIXED
  (fixed-in-stack, addendum-8 #284 precedent): 239 → 221.
- **8 #216 Low rows OPEN → CLOSE-main** (already fixed on main;
  controls in lane pins): Low#50, Low#51, Low#185, Low#266 (claimed by
  #290/#292, counted once), Low#193, Low#246, Low#261, Low#276 (claimed
  by #291). STILL Low −8 → FIXED: 221 → 213.
- **3 new keys from #289** (E1–E3 fresh fixes, not #216 rows): created
  and fixed-new this round. Total +3, FIXED +3.
- **4 new keys from the #290 review** (CR290-F1 architecture, F2 gate
  Major, F3 outlineColor Minor, F4 prism-title Minor; R17-N precedent
  of keying review findings): F1/F3/F4 FIXED in `1a62f3d2` (+3 FIXED);
  F2 STILL (Atlas-owned shared-checks wiring, +1 STILL unclassified —
  severity split of the #216 table unchanged, addendum-8 N8b
  convention). Total +4.

Final: STILL 308 −18 −8 +1 = **283** (High 4, Med 65, Low 213, +1
CR290-F2); FIXED 231 +18 +8 +3 +3 = **263**; INVALID 4; STALE 4.
Total 283 + 263 + 4 + 4 = **554** = 547 + 3 + 4 ✓.

Trigger-set accounting (96-PR set from addendum 8): this run fired 14
PRs outside the old partition (#289–#292, #287, #288, #132, #185,
#280–#285). Landed bodied reviews on fired heads: 1 (#290 on
`6d90651e`; superseded by fix push `1a62f3d2` same run). Explicit
refusals drawn: 0. Silent-pending at settle: 13. Partition-95 was
recheck-only again (no re-fires); held-#185 exclusion from the sweep
stands, #132 excluded from the sweep set (fired separately above).

## Plane close-out-ready list (refresh for Atlas)

From addendum 8 (CLOSE-main 287 / CLOSE-verify 3 / CLOSE-on-merge 51 /
CLOSE-on-staging-drain 3 / CANCEL 2 + 1 sub-scope / OPEN 71 = 417),
latest Round 18 claims applied (lane bodies #289–#292 read this lane;
every bucket not named stands as in addendum 8):

Counts after refresh: CLOSE-main **295** (+8) + CLOSE-verify 3
(unchanged) + CLOSE-on-merge **69** (+18) + CLOSE-on-staging-drain 3
(unchanged) + CANCEL **2** rows + 1 sub-scope (unchanged) + OPEN **45**
(−26) = **417** ✓. OPEN 45 = Low 45 (no High/Med rows; unchanged).

- **CLOSE-main +8** (already fixed on `31fd7ca8`, control pins):
  Low#50, Low#51, Low#185, Low#266, Low#193, Low#246, Low#261,
  Low#276. (Low#185/Low#266 claimed in both #290 and #292 bodies —
  counted once.)
- **CLOSE-on-merge +18** (fixed in the open stack; close when the cited
  PR lands): #290 — Low#54, Low#99, Low#100, Low#177, Low#208, Low#209,
  Low#302; #291 — Low#240, Low#241, Low#242, Low#259, Low#25, Low#61,
  Low#247; #292 — Low#53, Low#157, Low#158, Low#161. Low#61 closes on
  #291's merge (the kept copy); #292's duplicate was removed unused.
- **Cohort outside the 417:** #289 E1–E3 fixed-new (close on #289
  merge as round-18 items). CR290-F1/F3/F4 close on #290 merge
  (#290's head `1a62f3d2` carries the fixes; threads replied, bot
  acceptance not yet observed). CR290-F2 stays OPEN (Atlas
  shared-checks wiring; closes when `test:plane18`/`dirScripts`
  registration lands centrally). BUG17-C1 still rides OPEN #281
  exactly as addendum 8 left it — no R18 claim touches it.
- Provenance note (honest bound): the 26 moved rows' OPEN membership
  is taken from the lane PR bodies' row claims (grep-verified this
  lane) against addendum 8's OPEN composition, which explicitly names
  Low#61, Low#240–242, Low#259, Low#266 among its 44 non-rostered OPEN
  rows; the remaining 20 rows are not individually re-derived here —
  Atlas should spot-check against Plane before applying, as with prior
  addenda overlays.

## Partition recheck (honest reconstruction)

Addendum 8's 95-member partition is a tracked pending list ("Round 15
pending-88 + spill 7") whose membership is not enumerated in
addenda 7–8; it could not be re-derived exactly on this Mac this run.
Substitute sweep (02:46–02:49Z, reviews-only, `coderabbitai[bot]` +
non-empty body): PRs 1–237 excluding #132 and #185 (235 PRs; #6 404s,
no such PR). Result: **120 PRs carry bodied bot reviews ever** — every
hit is on a pre-#155 head (early-round landings, mostly 1–4 reviews
each) plus #172, #215, #229, #231 — and **115 PRs carry none**. No
bodied bot review landed on any old PR during this run (the only
landing in window is #290, a Round 18 lane PR outside the sweep set).
Reported R18 partition count therefore: tracked-95 ⊆ the 115
zero-history PRs above; exact membership carry-forward is left to the
next lane that re-enumerates it. The R17 "0/95 ever" claim is neither
reproduced nor contradicted by this sweep — it is simply not
re-derivable from addendum 8's text alone, and this addendum does not
re-claim it.

## Reproduction / gates / what was NOT run

- Dedupe gates: `node --import tsx tests/plane18/f.ts` in detached
  worktree at `d3380b2f` → 29 passed / 0 failed; same pin file over
  detached `31fd7ca8` → 18 passed / 11 failed. Merge-tree clean
  post-dedupe (tree `e6e4d639…`).
- #290 fix gates: `node --import tsx tests/plane18/c.ts` at `1a62f3d2`
  → 20 passed / 0 failed; over detached `31fd7ca8` → 8 passed /
  12 failed (CR290-F1/F3/F4 fail on asserted behaviour).
- NOT run this lane: `tsc --noEmit` (pin runs are tsx transpile+run;
  no typecheck claim made for either fix set — CI `check` was already
  red stack-wide on the shared-checks gate before these findings);
  full `tests/checks.ts`; e2e; Rust builds; #291/#289/#292 remaining
  pins beyond the dedupe rerun above (untouched branches, lane-gated
  at their heads when they landed); any trigger on the 95 partition
  (recheck-only, as stated). CI status read this run: #290/#291
  `check`/`renderer`/`ui-smoke` failing (pre-existing shared-gate
  exposure, CR290-F2 evidence), CodeRabbit check passing on #290.
- All sweeps are `gh api` GETs (`pulls/N/reviews`,
  `issues/N/comments`, `pulls/N`) filtered to `coderabbitai[bot]`
  unless stated; triggers are
  `gh -R smitpatel316/Titer pr comment N --body "@coderabbitai review"`.
  Worktrees used this lane were detached temps under `/tmp`
  (node_modules symlinked from the main checkout, untouched), removed
  at close; `main` was never pushed and `tests/checks.ts` never edited.
- Next window: recheck the 13 silent fires + #290's fixed head
  `1a62f3d2` before any re-fire (late landings verdicted by
  `submitted_at`); CR290-F2 rides with Atlas's central
  `tests/plane18` gate registration; single firing owner and quoted-slot
  timing per addendum 8 stand.


