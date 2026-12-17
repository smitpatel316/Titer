# CodeRabbit backlog addendum 8 — Lane R resume run (Round 17)

Branch `plane17/coderabbit-resume8`, stacked on `plane16b/coderabbit-resume7`
([PR #279](https://github.com/smitpatel316/Titer/pull/279) lineage, itself stacked on
`plane16/coderabbit-resume6` [PR #267](https://github.com/smitpatel316/Titer/pull/267),
`plane15/coderabbit-resume5` [PR #256](https://github.com/smitpatel316/Titer/pull/256),
`plane14/coderabbit-resume4` [PR #244](https://github.com/smitpatel316/Titer/pull/244),
`plane13/coderabbit-resume3` [PR #237](https://github.com/smitpatel316/Titer/pull/237),
`plane12/coderabbit-resume2` [PR #230](https://github.com/smitpatel316/Titer/pull/230),
`plane11/coderabbit-resume` [PR #222](https://github.com/smitpatel316/Titer/pull/222),
then `plane11/coderabbit-backlog` [PR #216](https://github.com/smitpatel316/Titer/pull/216)).
This addendum records the Round 17 Lane R run: a baseline sweep since
addendum 7's final sweep (23:02:14Z) over the 95-PR partition left at Round 16
close (95 pending / 0 refused / 0 never-triggered, held
[#185](https://github.com/smitpatel316/Titer/pull/185) still excluded) plus
Rounds 14–16 #238–#250, #256, #258–#264, #267, #273–#279, and the Round 17
lane PRs #280–#286, the #258 N8b fix-thread outcome, a paced retrigger in the
00:14:01Z window, a bounded poll, verdicts on any newly landed reviews, and
the consolidated Plane close-out-ready list refreshed for the Round 17
claims. No code was changed by this lane except a possible follow-up fix PR
under the zero-overlap rule (see Findings); fix lanes own code fixes
otherwise.
Bases: `origin/main` `31fd7ca8` (Titer 2.6.3 build 76, re-fetched at lane
start; unchanged through baseline — if main moves for 2.6.4 before drain,
parent rebase), partition-branch tip `plane16b/coderabbit-resume7`
`b67d16e3`. Bot login `coderabbitai[bot]`. Plane was unavailable on this Mac
(verified this session: no Plane CLI, no `PLANE_*` environment, only MCP
server is `titer`); no seq 789–921 texts were read and no seq↔finding
mapping is claimed anywhere below. The filed source is the
[#216 backlog table](coderabbit-backlog-report.md) plus addenda 2–7;
close-out lists are keyed by #216 row (severity#number + source PR/bot
link) for Atlas to apply in Plane. Held #132/#185 were never triggered,
read for triggers, or counted in any queue this run.

## Headline outcome

- **Baseline (23:48–23:52Z): 0 formal (bodied) bot reviews had landed since
  addendum 7's final sweep (23:02:14Z) on any checked PR; partition 0/95
  ever.** The bot output in the gap: #279's PR-open auto-review drew a
  free-OSS review-limit refusal (23:02:53Z, next included slot ~23:31:53Z);
  Round 17 lanes #280–#285 each fired once on their own PRs and every one
  drew a review-limit refusal converging on a ~23:42–23:43Z slot; #286's
  lane trigger (fired after that slot freed) was accepted with a
  review-in-progress notice at 23:48:07Z and no formal review yet at
  baseline. On #258, the parent's N8b fix reply (23:15:22Z, head
  `fea8c6f95`) drew **no bot reply** by baseline — the thread remains
  bot-silent; this lane independently re-proved the pin both ways (see
  #258-thread dispositions).
- **Trigger run (00:14 window, single firing owner): 13 fired — 13
  accepted (all silent at batch settles), 0 chat-refused, 0 skipped;
  no refusal batch.** Queue in brief order: #273–#278, #279, then
  Round 17 #280–#285 (lane triggers review-limit-refused, never
  accepted). #286 was **not** fired: check-first by hand at 00:21:44Z
  found its lane-accepted formal review had landed at 23:59:49Z on its
  current head — watch-only, and its four Minor findings are verdicted
  below (fixed via stacked follow-up
  [#287](https://github.com/smitpatel316/Titer/pull/287)). 13 of 25
  window seats used by fires on the checked set, +1 follow-up-PR trigger
  (#287, 00:28:51Z) +3 thread replies (#286 dispositions) +1 own-PR
  trigger (#288, 00:59:47Z) = 18 attributed on the checked set. Per-head check-first skipped **nothing**: no bodied
  review on any queued PR's current head, no this-window trigger.
  **Formal reviews landed in this run's poll: 0 on the fired set**
  (17 cycles, 00:21:57–00:57:11Z, spanning the ~00:42Z next included
  slot; the only bot output was #286's thread acknowledgments — see
  Poll result). Partition bot reviews remain **0/95 ever**.
- **Backlog totals updated for the #258 N8b fix and the Round 17 lane
  claims:** 308 STILL EXISTS (High 4, Med 65, Low 239), 231 ALREADY FIXED,
  4 INVALID/BY-DESIGN, 4 STALE (547 keys = addendum 7's 543 + 4 new
  R17-N1..N4 Minor keys from the #286 review, all fixed in stacked #287).
  N8b is fixed in the unmerged #258 stack (bot silent, pin-strength
  independently re-proved this lane). Plane buckets refresh to CLOSE-main
  287 / CLOSE-verify 3 / CLOSE-on-merge 51 / CLOSE-on-staging-drain 3
  (new) / CANCEL 2 rows + 1 sub-scope / OPEN 71 = 417 (see Plane
  close-out-ready list).

## Method and budgets (stated before firing)

- Baseline first (read-only): live `gh api` sweep at 23:48–23:52Z over the
  95 partition PRs (reviews-only: bot reviews ever) plus bot reviews /
  issue comments / inline comments / owner `@coderabbitai` triggers since
  23:02:14Z on #258–#264, #267, #273–#279, #280–#286. Every bot comment in
  the gap was read in full (see baseline sections). The #258 N8b pin was
  additionally re-run independently by this lane in a detached worktree at
  `fea8c6f95` (guard present 15/15; guard removed in the temp copy only →
  Low6 fails, 14/1).
- Firing delayed to the live window: this lane fired nothing before
  **00:14:01Z**, the hourly `:14:01` reset boundary quoted in every refusal
  since addendum 4. The preceding (23:14) window's seats on the checked
  set were consumed by #279's owner trigger (23:14:05Z), the #258 N8b-fix
  thread reply (23:15:22Z), and the Round 17 lane fires #280–#286
  (23:24:02–23:48:04Z), so — as in addenda 6–7 — the run waited for the
  fresh window and ran as single firing owner from 00:14:01Z. Batches of
  5, ≥11 s between comments (14 s used), ≥3 min between batch starts
  (185 s enforced), 25 s settle + bot-reply check after each batch; stop
  the whole run on the first chat-rate-limit batch and record it verbatim.
  Classifier: only bot comments created at/after each PR's fire time
  count; silence at batch check = accepted pending. A `Review limit
  reached` reply (free-OSS review quota) is recorded verbatim but does not
  stop the run — it is not a chat refusal (parent brief stop rule is the
  chat-refusal batch, as in addenda 4–7). Check-first immediately before
  each fire: skip if a formal bot review with a body has landed **on the
  current head**, or if a plain `@coderabbitai review` trigger from this
  window already exists on that PR from another owner (no double-fire).
  (Per-head check-first is the standing rule since addendum 7's #258
  correction.)
- Trigger order (Round 17 brief): **(1)** Round 16b PRs #273–#278 plus
  #279 (never formally reviewed); **(2)** Round 17 PRs #280–#286 whose
  lane triggers were missed by the lanes (review-limit-refused, never
  accepted) — with one stated exception: #286 is **not** auto-fired,
  because its lane trigger was accepted (review-in-progress on its current
  head at baseline) and check-first is extended for it by hand — if its
  formal review has not landed and no in-progress notice stands on the
  current head at batch time, it fires manually inside batch 3's pacing;
  otherwise it is watch-only in the poll (no double-fire of a live
  review). #258 is not in the queue: it holds the only formal review ever
  on the R16 set (old head), and this run's brief order excludes it; its
  N8b thread is dispositioned below. The 95 pending partition PRs were
  recheck-only (baseline + final sweep), no re-fire attempted — choice
  stated here as required: closed-PR triggers are 0/95 ever across all
  runs, the free-OSS review quota (1/hr included) binds open-PR reviews
  regardless, and leftover seats are held for this lane's own addendum-PR
  trigger and any thread replies rather than spent on partition re-fires.
  Held #185 excluded throughout; held #132 likewise untouched (not
  triggered, not in queue, gate-test pushes by Lane I aside). Comment
  body exactly `@coderabbitai review` via
  `gh -R smitpatel316/Titer pr comment`.
- Poll: bounded at 35 minutes over every PR fired this run, ending in a
  final reviews-only corroboration sweep of the full checked set.
  Actual times below.
- Classification markers identical to Lanes R/R2/R3/R4/R15/R16/R16b
  (`Rate Limit Exceeded` = chat limit; `Review limit reached` = free-OSS
  review limit; skip notices).

## Baseline sweep (23:48–23:52Z)

Bot reviews landed since addendum 7's final sweep (23:02:14Z): **0 formal
(bodied) reviews** across all checked PRs (#258–#264, #267, #273–#279,
#280–#286 — reviews, issue comments, and inline comments all read).
Partition bot reviews still **0/95 ever** (95-PR reviews-only sweep, this
lane). Rounds 14–16 PRs #259/#261–#264/#267: 0 bot output of any kind in
the gap (their 22:14-window fires from addendum 7 remain accepted-pending
with no conversion and no refusal on record). Round 16b #273–#278: 0 bot
output in the gap (same). #258: 0 bot reviews/comments in the gap (see
#258-thread dispositions for the owner N8b-fix reply the bot has not
answered).

## #279 walkthrough outcome

There is no walkthrough: #279's PR-open auto-review (23:02:53Z, issue
comment
[7788634885](https://github.com/smitpatel316/Titer/pull/279#issuecomment-7788634885))
was a **free-OSS review-limit refusal** — "Next included review available
in 29 minutes" (→ ~23:31:53Z), run config CHILL/Advanced, no findings, no
`review in progress` notice. The lane owner then fired the manual trigger
once at 23:14:05Z
([7788886153](https://github.com/smitpatel316/Titer/pull/279#issuecomment-7788886153));
no bot reply of any kind exists on #279 after that fire as of baseline.
Disposition: never accepted for review, never reviewed; enters this run's
batch-1 queue after the fresh window (its 23:14-window fire is
accepted-pending bookkeeping only, per addendum 7's bounded observation
that pre-slot fires may drop at the slot).

## Round 17 lane triggers (fired by lanes A–G before this lane fired anything)

Pre-check read owner trigger comments + bot replies on #280–#286 at
baseline (23:48Z). Every Round 17 PR carried exactly one lane-fired
trigger. Six drew free-OSS review-limit refusals whose countdowns converge
on a single ~23:42–23:43Z next-included slot; the seventh (#286, fired
after that slot) was accepted:

| PR (lane) | lane trigger (UTC) | bot response |
|---|---|---|
| [#280](https://github.com/smitpatel316/Titer/pull/280) (F, docs/pins) | 23:24:02 [7789105345](https://github.com/smitpatel316/Titer/pull/280#issuecomment-7789105345) | **review-limit** 23:24:05Z [7789106723](https://github.com/smitpatel316/Titer/pull/280#issuecomment-7789106723): "Next included review available in 19 minutes" (→ ~23:43:05Z) |
| [#281](https://github.com/smitpatel316/Titer/pull/281) (C, flow) | 23:28:28 [7789201020](https://github.com/smitpatel316/Titer/pull/281#issuecomment-7789201020) | **review-limit** 23:28:32Z [7789202227](https://github.com/smitpatel316/Titer/pull/281#issuecomment-7789202227): "…in 14 minutes" (→ ~23:42:32Z) |
| [#282](https://github.com/smitpatel316/Titer/pull/282) (D, ui-dialogs) | 23:31:08 [7789257859](https://github.com/smitpatel316/Titer/pull/282#issuecomment-7789257859) | **review-limit** 23:31:11Z [7789258919](https://github.com/smitpatel316/Titer/pull/282#issuecomment-7789258919): "…in 12 minutes" (→ ~23:43:11Z) |
| [#283](https://github.com/smitpatel316/Titer/pull/283) (E, bridge) | 23:35:55 [7789361063](https://github.com/smitpatel316/Titer/pull/283#issuecomment-7789361063) | **review-limit** 23:35:57Z [7789361679](https://github.com/smitpatel316/Titer/pull/283#issuecomment-7789361679): "…in 7 minutes" (→ ~23:42:57Z) |
| [#284](https://github.com/smitpatel316/Titer/pull/284) (B, stats) | 23:36:46 [7789379392](https://github.com/smitpatel316/Titer/pull/284#issuecomment-7789379392) | **review-limit** 23:36:46Z [7789379425](https://github.com/smitpatel316/Titer/pull/284#issuecomment-7789379425): "…in 7 minutes" (→ ~23:43:46Z) |
| [#285](https://github.com/smitpatel316/Titer/pull/285) (A, graphs) | 23:37:05 [7789386413](https://github.com/smitpatel316/Titer/pull/285#issuecomment-7789386413) | **review-limit** 23:37:02Z [7789385454](https://github.com/smitpatel316/Titer/pull/285#issuecomment-7789385454) (PR-open auto-trigger, seconds before the lane fire): "…in 6 minutes" (→ ~23:43:02Z) |
| [#286](https://github.com/smitpatel316/Titer/pull/286) (G, rust-coverage) | 23:48:04 [7789616886](https://github.com/smitpatel316/Titer/pull/286#issuecomment-7789616886) | **accepted** — "review in progress" 23:48:07Z [7789618006](https://github.com/smitpatel316/Titer/pull/286#issuecomment-7789618006); 0 formal reviews, 0 inline at baseline |

Verbatim (first refusal this round, #280 received
[7789106723](https://github.com/smitpatel316/Titer/pull/280#issuecomment-7789106723),
2026-12-16T23:24:05Z; HTML comment markers and config details omitted):

> ## Review limit reached
>
> You've used all free OSS reviews for now. Wait for the free limit to reset to keep reviewing this public repository.
>
> **Next included review available in 19 minutes.**
>
> [Check out review usage here](https://app.coderabbit.ai/dashboard/review-capacity?orgId=152a26cd-af90-4ef4-a9f8-5acdc16b516b).

The other five refusals are identical in form, each quoting its own
countdown to the same ~23:42–23:43Z slot. #280 carries one further bot
comment in the gap: the 23:24:58Z chat reply
([7789125880](https://github.com/smitpatel316/Titer/pull/280#issuecomment-7789125880))
to Lane F's trigger-log comment — "Thanks for the update. I won't retry
the review trigger." No finding. #285's lane also posted original-thread
evidence replies on PR144 (Low#272/Low#273, replies 4954893470 /
4954893640) — outside this lane's checked set; counted as Lane A chat
spend in the 23:14 window, not re-dispositioned here (their keys are
carried in the Plane refresh below). PRs #280–#285 therefore enter this
run's step-(2) re-fire queue (lane triggers never accepted for review);
#286 enters watch-only handling per Method.

## #258-thread dispositions (N8b fix outcome)

Addendum 7 left N4 bot-silent, N5 bot-withdrawn, N6 bot-resolved, N7
bot-accepted, and N8b OPEN-urgent with a concrete fix spec. Since then the
#258 owner pushed `fea8c6f95` (23:15:19Z, `tests/plane16/f.ts` only,
+14/−4) and replied on the N8 thread at 23:15:22Z
([4954693021](https://github.com/smitpatel316/Titer/pull/258#discussion_r4954693021)):
the Low6 harness no longer chmod-blocks the directory; it fails **only**
the `mv` via a PATH stub (exit 1) with the directory writable, so `rm`
could unlink if the guard were gone — with both-ways verification claimed
(15/15 with the guard; Low6 fails with the guard temporarily removed).

**Bot outcome: silence.** No bot reply, review, or inline comment exists
on the N8/N8b thread after the owner's 23:15:22Z fix reply (thread read
in full at baseline; last bot word on the thread remains the 22:25:06Z
acknowledgment recorded in addendum 7). This lane posts no duplicate
thread reply: the owner's reply already states the fix and its proof, and
a second Lane R reply would spend a chat seat restating it. Silence is
recorded as bot-unacknowledged, not acceptance.

**Independent verification (this lane, detached worktree at `fea8c6f95`,
node_modules symlinked, worktree removed after):**

- With the shipped code: `tests/plane16/f.ts` → **15 passed, 0 failed**
  (Low6 ok).
- With the N7 guard removed in the temp copy only (the
  `if [ "$PROOF_BACKUP_PRESERVE_FAILED" != "1" ]; then rm -f …` wrapper
  deleted from `scripts/mac-gate.sh`): **14 passed, 1 failed** — Low6
  fails with "failed move must leave the original backup intact",
  exactly the owner's claimed signature.

The residual addendum 7 verified (chmod `0o500` masking the guard) is
gone: the directory stays writable, only `mv` fails, and the harness
asserts flag=1 + backup bytes intact + no preserved file. Per-key
dispositions carried forward (unchanged keys): N4 FIXED-IN-STACK,
bot-unacknowledged (no bot reply to the `f71eccc9` fix reply to date);
N5 INVALID bot-withdrawn, closed; N6 RESOLVED bot-accepted, closed on
#258 merge; N7 ACCEPTED-FIXED bot-acknowledged, closed on #258 merge;
N9 FIXED-IN-STACK on open #273, closed on #273 merge. Updated:

| key | disposition |
|---|---|
| N8b (ex-N8) | FIXED-IN-STACK (`fea8c6f95`), bot-silent. Pin-strength independently re-proved both ways this lane (15/15 → 14/1 guard-removed). Leaves STILL; closed on #258 merge. No follow-up fix PR from this lane (the pin lives only in #258's frozen diff; zero-overlap fails by construction — same reasoning as addendum 7). |

## Trigger log (Lane R run, 2026-12-16/17 UTC)

All 13 `gh pr comment` calls exited 0. Batch order follows the Method
section; "silent" = no new bot reply within the 25 s settle (the
accepted-pending signature — refusal replies, when they come, land in
~5 s). Check-first before each fire re-read that PR's bot reviews **on its
current head** and this-window owner triggers; it skipped nothing (see
per-fire heads in the script log).

| batch | step | PRs | fired (UTC) | outcome at batch check |
|---|---|---|---|---|
| 1 | (1) R16b + #279 group | 273, 274, 275, 276, 277 | 00:14:08–00:15:16 | silent ×5 |
| 2 | (1)+(2) | 278, 279, 280, 281, 282 | 00:17:15–00:18:24 | silent ×5 |
| 3 | (2) R17 lane-refused | 283, 284, 285 | 00:20:25–00:20:59 | silent ×3 |

Batch starts are ≥3 min apart (00:14:06, 00:17:14, 00:20:23 — 188 s and
189 s); intra-batch spacing 14–18 s. Run completed 00:21:40Z with **no
refusal batch** — no chat-refusal and no review-limit reply was received
on any fire at its batch check. Skipped with reasons: #286 only —
check-first by hand at 00:21:44Z (between batch 3 and the poll) found the
bodied formal review 6382603901 for current head `f9ab52ef4` already
landed (23:59:49Z), so firing would have double-triggered a reviewed
head; watch-only in the poll instead, findings verdicted below. Not
attempted: pending-95 partition (recheck-only choice, Method); #258
(brief order excludes it — formally reviewed on an old head; its N8b
thread disposition is above). Held, never triggered this lane: #185
(parent hold); #132 likewise untouched.

Trigger comments: #273
[7790173523](https://github.com/smitpatel316/Titer/pull/273#issuecomment-7790173523),
#274
[7790179508](https://github.com/smitpatel316/Titer/pull/274#issuecomment-7790179508),
#275
[7790185412](https://github.com/smitpatel316/Titer/pull/275#issuecomment-7790185412),
#276
[7790191298](https://github.com/smitpatel316/Titer/pull/276#issuecomment-7790191298),
#277
[7790197150](https://github.com/smitpatel316/Titer/pull/277#issuecomment-7790197150),
#278
[7790239504](https://github.com/smitpatel316/Titer/pull/278#issuecomment-7790239504),
#279
[7790245764](https://github.com/smitpatel316/Titer/pull/279#issuecomment-7790245764),
#280
[7790251547](https://github.com/smitpatel316/Titer/pull/280#issuecomment-7790251547),
#281
[7790257631](https://github.com/smitpatel316/Titer/pull/281#issuecomment-7790257631),
#282
[7790264228](https://github.com/smitpatel316/Titer/pull/282#issuecomment-7790264228),
#283
[7790305806](https://github.com/smitpatel316/Titer/pull/283#issuecomment-7790305806),
#284
[7790311822](https://github.com/smitpatel316/Titer/pull/284#issuecomment-7790311822),
#285
[7790317858](https://github.com/smitpatel316/Titer/pull/285#issuecomment-7790317858).

Follow-up PR triggered by this lane (step 4, outside the 13): #287
(stacked on #286) fired once at 00:28:51Z
([7790485025](https://github.com/smitpatel316/Titer/pull/287#issuecomment-7790485025)),
silent at settle; its PR-open auto-review was skip-noticed (stacked base
≠ default branch). Plus 3 thread replies on #286 (4955362078 /
4955364733 / 4955367262, 00:29:39–00:30:26Z). This lane's own addendum
PR (#288, this branch, stacked on #279) fired once after opening at
00:59:47Z
([7791121103](https://github.com/smitpatel316/Titer/pull/288#issuecomment-7791121103)),
silent at settle (check-first: no bodied review on head, no this-window
trigger; PR-open auto-review skip-noticed on stacked base). Window seats
attributed on the checked set: 13 + 1 (#287) + 3 (replies) + 1 (#288) =
18 of 25. Any late landing on #287/#288 belongs to the next addendum by
`submitted_at`.

## Refusals, this run (verbatim)

This lane's own 00:14-window run drew **no chat refusals and no
review-limit replies** (13/13 silent at batch checks, plus #287 silent),
so there is no own-run refusal to quote verbatim and no new reset from
this run. The only refusals quoted in this addendum are the Round 17 lane
review-limit refusals above (next included slot ~23:42–23:43Z, quoted in
that section), which this lane waited out — twice over: the slot freed
at ~23:42Z and converted #286's 23:48:04Z lane trigger into the run's
only formal review (23:59:49Z); the 00:14 chat window then governed the
retrigger pacing.

## Poll result

Cycles every ~110 s, **00:21:57–00:57:11Z (17 cycles against the stated
35-minute budget — the budget check runs at cycle start, so the final
cycle and the closing sweep completed past 35 minutes; no cycle was
started after the budget; total elapsed 35m14s to poll end)** over the 13
fired PRs (#273–#279, #280–#285) plus watch-only #286 (cutoff its
23:48:04Z lane trigger) and #258 threads (cutoff 23:02:14Z). **No formal
(bodied) bot review landed on any fired PR.** The only bot output in the
poll was on watch-only #286: the three empty-body acknowledgment shells
(6382918315 00:31:17Z, 6382921789 00:31:37Z, 6382922465 00:31:41Z)
carrying this lane's thread-reply dispositions (see New findings
verdicts; no new finding). #258 produced no bot output in the poll (the
N8b thread remains bot-silent). Follow-up #287 (fired 00:28:51Z, outside
the poll script's watch set) was read separately at 00:58:55Z: **0 formal
reviews, 0 bot comments** since its lane trigger — accepted-pending
after a ~30-minute bounded observation spanning most of the poll.

The poll spanned the next included-review slot implied by the pattern
(1/hr included; #286's review consumed the 23:42Z slot at 23:59:49Z with
"0 remain after this review" per the bot, putting the next at ~00:42Z)
with no conversion on any fired PR in the ~15 minutes after it — bounded
observation, same caveat as addendum 7: whether the silent 00:14-window
fires queued behind the slot or were dropped at it is not derivable from
PR comments, and any landing with `submitted_at` after 00:57:11Z is a
late landing for the next addendum.

Final corroboration sweep (**00:57:11Z**, reviews-only over all 95
partition PRs + #258–#264 + #267 + #273–#286 = 116 PRs, bot reviews since
23:02:14Z): hits only on #286 — the 23:59:49Z bodied review 6382603901
and the three 00:31Z empty-body ack shells; partition hits **0 ever**;
Round 16 hits **0 formal**; Round 16b hits **0**; Round 17 hits **1
formal** (#286, landed before this lane fired anything).

## New findings verdicts

One formal review landed in this run's span — on #286, in the baseline
gap: review
[6382603901](https://github.com/smitpatel316/Titer/pull/286#pullrequestreview-6382603901)
(23:59:49Z, head `f9ab52ef4`, bodied, ASSERTIVE profile) carrying **4
Minor inline findings**, all in `scripts/rust-coverage.mjs` (Lane G's new
ratchet script; exists only in #286's diff). Every finding was verified
against the reviewed code this lane (bot-printed fixtures re-probed;
N3/N4 additionally probed end-to-end with a stub `cargo`). **All four are
VALID** and all four are fixed in the stacked follow-up
[#287](https://github.com/smitpatel316/Titer/pull/287) (`4cbbc75b`, base
`plane17/rust-coverage`): zero textual overlap with main or the frozen
set (the fix applies on top of #286's head; merge after #286). Pin
`tests/plane17/r.ts`: on base `f9ab52ef` (detached worktree, pin copied
in) **6 FAIL / 2 ok** — N1 sums 9750/9900 over 3 files, blank/whitespace
`--fail-under` exit 0, dangling `--output` exit 1, N3/N4 exit 2 — and on
#287's head **8/8 PASS**; neighbour `tests/plane17/g.ts` PASS on head;
`tsc --noEmit` + eslint on touched files clean. Disposition replies
posted on all three bot threads (4955362078 / 4955364733 / 4955367262).
The bot acknowledged each reply within two minutes (00:31:17–00:31:41Z,
[4955375917](https://github.com/smitpatel316/Titer/pull/286#discussion_r4955375917)
N1, [4955380521](https://github.com/smitpatel316/Titer/pull/286#discussion_r4955380521)
N2, [4955379732](https://github.com/smitpatel316/Titer/pull/286#discussion_r4955379732)
N3+N4 — each with an analysis-chain inspection of #287): it confirmed
#287 contains each fix, and explicitly did **not** mark the findings
addressed on #286 ("PR #286 still uses substring matching… not marking
addressed until the fix reaches this PR" / "Please land the fix in PR
#286 before merging it") — correct bookkeeping for a stacked fix; the
keys close when the #286→#287 stack merges. No new finding in any ack.
#287's own trigger (00:28:51Z) was silent at settle — accepted pending;
read at final sweep (see Poll result).

| key | sev (bot) | location | verdict | evidence |
|---|---|---|---|---|
| R17-N1 | Minor | `scripts/rust-coverage.mjs:75` [4955100955](https://github.com/smitpatel316/Titer/pull/286#discussion_r4955100955) | VALID → FIXED in #287 | `name.includes(includePrefix)` matched the ancestor segment `src-tauri/src-worktree/…`, pulling `src-tauri/build.rs` (9000/9000) into the sum — bot fixture 9100/9300 vs correct 100/300, false PASS over the floor. Fix: directory-boundary match. Pin N1 fails on base ("got 9750/9900, 3 files"), passes on head. |
| R17-N2 | Minor | `scripts/rust-coverage.mjs:99-103` [4955100961](https://github.com/smitpatel316/Titer/pull/286#discussion_r4955100961) | VALID → FIXED in #287 | Probed on base: `--fail-under ""`/`" "` → `Number(...)===0` → exit 0 false PASS at 10% coverage; dangling `--output` silently defaults (exit 1 = floor verdict, not a rejection). Fix: `operand()` requires a value for every value-taking option; blank rejected pre-conversion; explicit `0` valid (controls pass both sides). |
| R17-N3 | Minor | `scripts/rust-coverage.mjs:124` [4955100974](https://github.com/smitpatel316/Titer/pull/286#discussion_r4955100974) | VALID → FIXED in #287 | Relative `--output` went verbatim to cargo (spawn cwd=REPO_ROOT) but `checkFile` read it under the caller's cwd. Fix: resolve once against caller cwd; same absolute path to both. Stub-cargo pin row N3: base exit 2, head exit 0 + file at caller path. |
| R17-N4 | Minor | `scripts/rust-coverage.mjs:124` (same thread) | VALID → FIXED in #287 | No parent mkdir before the export spawn; cargo-llvm-cov does not create it, so a fresh checkout's default `target/…` export fails after the full suite. Fix: `mkdirSync(dirname(output), {recursive:true})`. Stub-cargo pin row N4 (absolute nested output): base exit 2, head exit 0. |

| key | sev (bot) | location | verdict | evidence |
|---|---|---|---|---|
| N8b (ex-N8) | Minor | `tests/plane16/f.ts` Low6 pin [4952780645](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952780645) → bot [4953399331](https://github.com/smitpatel316/Titer/pull/258#discussion_r4953399331) | FIXED-IN-STACK (bot silent) | Fix `fea8c6f95` verified by diff read + independent both-ways pin run this lane (15/15 with guard; 14/1 with guard removed in temp copy, Low6 failing on the intact-backup assertion). Owner fix reply [4954693021](https://github.com/smitpatel316/Titer/pull/258#discussion_r4954693021) (23:15:22Z) drew no bot reply by baseline. Closed on #258 merge. |

Severity mapping note: bot Minor badges recorded verbatim; no forced
mapping onto the #216 High/Med/Low scale. Updated backlog totals: **308
STILL EXISTS** (High 4, Med 65, Low 239), 231 ALREADY FIXED, 4
INVALID/BY-DESIGN, 4 STALE (547 keys = 543 + 4 new; see Updated
cumulative totals for the conserving movement). #231's N1–N3 (addendum 3)
remain Lane F/Atlas-owned and excluded here, untouched.

## Updated cumulative totals (96-PR trigger set + R14/R15/R16/R16b/R17)

| category | count | PRs |
|---|---|---|
| partition review landed after triggering (any run) | 0 | — |
| accepted, still pending (95) | 95 | unchanged from addendum 7 (Round 15 pending-88 + spill 7; recheck-only this run, baseline + final sweep both 0 reviews) |
| latest attempt chat-refused, never accepted (0) | 0 | — |
| never triggered in any run (0) | 0 | — |
| held, excluded (parent hold) | 1 | 185 |
| **96-PR trigger-set total** | **96** | |
| Round 14 PRs reviewed (formal) | 0 of 7 | — (#238 walkthrough only; not re-fired this run) |
| Round 15 PRs reviewed (formal) | 0 of 6 | — (#245 walkthrough only; not re-fired this run) |
| Round 16 PRs reviewed (formal) | 1 of 6 | #258 (review 6379826791, 20:32:17Z, old head `cb4ccdb5` — keys N4–N9/N8b, dispositions above); 0 bodied reviews of heads `f71eccc9`/`fea8c6f95` at baseline |
| Round 16b PRs reviewed (formal) | 0 of 6 | #273–#278 re-fired this run, 0 landed in poll |
| Round 17 PRs reviewed (formal) | 1 of 7 | #286 (review 6382603901, 23:59:49Z on lane-accepted trigger — keys R17-N1..N4, fixed in stacked #287); #280–#285 re-fired this run, 0 landed in poll; #287 (follow-up) accepted-pending at final sweep |

Cross-checks: 95 + 0 + 0 + 1 = 96 ✓. Partition bot reviews = 0/95 checked
(the held #185 unchecked by design) at baseline and final sweep ✓.
This run's partition queue was empty by choice (recheck-only): fired 0,
accepted 0, refused 0. Chat-refused unique partition PRs across all runs
remains 20 (unchanged set; no new refusals this run — see Refusals).

Backlog findings totals (conserving update from addendum 7's 543 keys):
**308 STILL EXISTS** (High 4, Med 65, Low 239), 231 ALREADY FIXED, 4
INVALID/BY-DESIGN, 4 STALE. Movement, by key class:

- N8b → fixed in the unmerged #258 stack (bot silent): STILL −1 (the
  Minor extra key; High/Med/Low split unchanged by this move). 418 → 417
  restores the #216-scale split (High 6 + Med 75 + Low 336).
- 100 #216 rows verified **already fixed on main** by Round 17 lanes
  (evidence in their PR bodies, spot-carried below): Lane A 55 (#285),
  Lane C 29 (#281), Lane D 14 (#282), Lane B High#3/#4 (#284).
  STILL → ALREADY FIXED: High −2 (6→4), Med −10 (75→65, Lane C's ten),
  Low −88 (336→248).
- 5 #216 rows fixed in open #284: Low#43, Low#44, Low#119, Low#120,
  Low#121. STILL → fixed-in-stack: Low −5 (248→243).
- 3 rows fixed by Atlas staging patches (verified equivalent, awaiting
  the staging/2.6.4 drain): Low#18, Low#88, Low#91. STILL →
  fixed-in-staging: Low −3 (243→240).
- Low#201 → INVALID/BY-DESIGN (Lane C cancel recommendation: Low41
  decided exclusive FlowJo rectangle maxima; bot thread assumes
  inclusive). STILL −1, INVALID +1 (3→4).
- 4 new Minor keys created by the #286 review (R17-N1..R17-N4, §New
  findings), all verified VALID and fixed in stacked #287 the same run:
  FIXED +4. Total keys 543 → 547.

Final: STILL 417 −100 −5 −3 −1 = 308 (High 4, Med 65, Low 239);
ALREADY FIXED 118 +100 +5 +3 +1 (N8b) +4 (R17-N1..N4) = 231; INVALID
3+1 = 4; STALE 4. Total 308+231+4+4 = 547 = 543 + 4 new keys ✓. The severity split attribution follows each
moved row's own severity; High#3/#4 sat in STILL-High uncaptured through
addenda 6–7 (no claim under their keys in any #217–#278 body) and are
carried out on Lane B's `c9c3e91b5` ancestor-of-main evidence. The #216
417-table itself is unchanged; the Plane close-out derivation below is an
overlay on those 417 rows, refreshed for the Round 17 claims.

## Plane close-out-ready list (consolidated refresh — for Atlas)

This section refreshes addendum 7's derivation with the Round 17 latest
claims (PR bodies #280–#286, read in full this lane); every bucket not
named below stands exactly as in addendum 7. Counts after refresh:
CLOSE-main **287** (+100) + CLOSE-verify 3 (unchanged) + CLOSE-on-merge
**51** (+5) + CLOSE-on-staging-drain **3** (new bucket) + CANCEL **2**
rows (+1) + OPEN **71** (−109) = **417** ✓. OPEN 71 = Low 71 + Med 0 +
High 0 (both High rows and all ten Med rows left the bucket this round).
All four addendum-7 conflict rows are resolved: Low#272/Low#273 →
CLOSE-main (#285 settles the #242-vs-#263/#248 conflict by code
evidence); Low#88/Low#91 → CLOSE-on-staging-drain. Manual overrides from
addenda 6–7 otherwise stand (Low#319 CLOSE-on-merge #259 wide sub-case +
CANCEL long sub-scope; Low#207 OPEN held-flagged).

Deltas this run (latest claim wins):

- **#285 (Lane A): 55 rows OPEN → CLOSE-main**, all verified already
  fixed on `31fd7ca8` by code read at the bot-thread anchors (sweeps
  128/129/131, merged lanes #219–#250): Low#81, Low#83, Low#84, Low#85,
  Low#86, Low#128, Low#129, Low#141, Low#142, Low#169, Low#181, Low#182,
  Low#183, Low#184, Low#214, Low#215, Low#216, Low#217, Low#219, Low#221,
  Low#222, Low#223, Low#224, Low#225, Low#251, Low#252, Low#253, Low#254,
  Low#262, Low#263, Low#264, Low#265, Low#267, Low#268, Low#269, Low#272,
  Low#273, Low#275, Low#281, Low#284, Low#285, Low#286, Low#287, Low#288,
  Low#289, Low#290, Low#291, Low#292, Low#293, Low#294, Low#295, Low#296,
  Low#297, Low#298, Low#299. Low#272/Low#273 were the conflict-flagged
  pair; Lane A replied with evidence on the original PR144 threads.
- **#281 (Lane C): 29 rows OPEN → CLOSE-main** (behaviorally probed
  through public APIs on main): Med#3, Med#4, Med#12, Med#13, Med#14,
  Med#15, Med#16, Med#53, Med#61, Med#63, Low#19, Low#30, Low#31, Low#32,
  Low#33, Low#34, Low#35, Low#36, Low#39, Low#40, Low#93, Low#163,
  Low#164, Low#186, Low#199, Low#200, Low#202, Low#203, Low#300.
  **Low#201 OPEN → CANCEL** (new cancel recommendation, reason above).
  Low#88/Low#91 restated (see staging bucket).
- **#282 (Lane D): 14 rows OPEN → CLOSE-main** (code read at
  `31fd7ca8`): Low#126, Low#127, Low#132, Low#133, Low#138, Low#139,
  Low#140, Low#151, Low#152, Low#154, Low#155, Low#156, Low#236, Low#270.
- **#284 (Lane B): High#3/#4 OPEN → CLOSE-main** (fixed by `c9c3e91b5`,
  verified ancestor of main; control pins in `tests/plane17/b.ts` +
  `tests/plane11/fb.ts`). **Low#43, Low#44, Low#119, Low#120, Low#121
  OPEN → CLOSE-on-merge #284** (fixed in that PR; pins fail on base).
- **#280 (Lane F) / #281 / #283: Low#18, Low#88, Low#91 OPEN →
  CLOSE-on-staging-drain** (new bucket; three rows). Atlas applied the
  equivalent patches in staging commit `1c00b15d`; #280 script-checked
  line-for-line equivalence vs the #258-body patch texts and refreshed
  anchors. Close these rows when the frozen staging drain lands; they
  are not on main yet and no lane re-edits `tests/checks.ts`. (#283's
  wording keeps Low#18 described as OPEN/Atlas-owned pre-drain — same
  staging-equivalence evidence, no substantive dissent; bucketed here by
  #280's explicit close-on-drain claim.)
- **#280: 26 shared-checks rows keep OPEN (Atlas wiring)**, roster
  restated: Low#9, Low#12–#16, Low#21–#24, Low#62, Low#63, Low#95–#98,
  Low#103, Low#110, Low#111, Low#115, Low#124, Low#125, Low#146, Low#187,
  Low#255, Low#301. Low#301's watch regex already parses the `ignored`
  array literal on main (#280 spot-check) — flagged for Atlas
  re-verification, may be already-fixed; not moved this run.
- **#283 (Lane E): no row moves.** Low#207 stands OPEN held-flagged
  (code only on held #132); Low#70 keeps final claim PR261 in
  CLOSE-on-merge; Low#18/Low#88/Low#91 staging equivalence cited (above).
- **#286 (Lane G): no #216 rows.** Its Plane 934 close claim (Rust
  coverage baseline) is a seq item outside the 417-table; Atlas applies.

### CLOSE with evidence on main (287 rows; final claim PR per row)

Addendum 7's 187 rows (full per-PR list there, unchanged), plus this
run's 100: PR281 claims Med#3, Med#4, Med#12, Med#13, Med#14, Med#15,
Med#16, Med#53, Med#61, Med#63, Low#19, Low#30, Low#31, Low#32, Low#33,
Low#34, Low#35, Low#36, Low#39, Low#40, Low#93, Low#163, Low#164,
Low#186, Low#199, Low#200, Low#202, Low#203, Low#300; PR282 claims
Low#126, Low#127, Low#132, Low#133, Low#138, Low#139, Low#140, Low#151,
Low#152, Low#154, Low#155, Low#156, Low#236, Low#270; PR284 claims
High#3, High#4; PR285 claims the 55-row list above.

### CLOSE-verify (3 rows; Atlas verify landing before closing)

Unchanged: PR227 Med#28, Med#55, Med#56.

### CLOSE on merge of the cited open PR (51 rows)

Addendum 7's 46 rows (per-PR final-claim list there), plus PR284:
Low#43, Low#44, Low#119, Low#120, Low#121.

### CLOSE on staging drain (3 rows; Atlas closes when staging/2.6.4 lands)

Low#18, Low#88, Low#91 — Atlas patches in staging `1c00b15d`, equivalence
proved by #280 (and cited by #281/#283). Not on main until the drain;
production already correct on main for all three (controls in
`tests/plane17/f.ts` / #281's pin).

### CANCEL with reason (417-table rows)

Low#71 (full row, #258-documented invalid-by-design — standing), plus
**Low#201** (new this run, #281: inclusive-rectangle-maxima assumption
superseded by the decided Low41 exclusive-maxima semantics in
`wsp-reader.ts`/`gating.ts`; cancel rather than re-open boundary
semantics), and the standing Low#319 long-format sub-scope only (#285
carries it unchanged; not an OPEN row).

### Cohort rows outside the 417 (close/cancel candidates, #216 verdicts)

Unchanged from addendum 7 (118 ALREADY FIXED cohort rows with Appendix C
bot-comment ids — note the findings-total FIXED bucket above is a
different accounting that now additionally carries the 100 overlay rows
moved this run; PR78 BY-DESIGN and Friedman-tie CANCELs; PR125 STALE
CANCEL; held PR132 STALE rows + Low#207 HELD; standing do-not-fix four).
New keys N4–N9 are not #216 rows: N5 INVALID (bot-withdrawn, closed);
N4/N6/N7/N8b CLOSE on #258 merge (N4+N8b bot-silent, flagged); N9 CLOSE
on #273 merge. New keys R17-N1..R17-N4 (Minor, #286 review) CLOSE on
merge of stacked #287 (bot confirmed the fixes in #287; threads on #286
stay unmarked-addressed until the stack lands). Round 17 hunt fixes (BUG17-C1 #281, H1–H3 #282, OWED(a)
#283, huge-df family #284, Lane A hidden-axis fixes #285) are new keys with
no #216 rows; Atlas files/closes them as round-17 items on merge.

### OPEN 71 (composition)

Low 71 + Med 0 + High 0. Members: the 26 Atlas shared-checks rows
rostered above (incl. Low#301 flagged may-be-fixed) + Low#207
(held-flagged) + 44 further rows not individually re-derived this run
(named in lane bodies among them: Low#61 plugins/isolation, Low#240–242
batch-analysis, Low#259/Low#266 lib). No Med or High row remains OPEN in
the overlay — the last two High rows (High#3/#4) closed on Lane B's
evidence this round.

## Interpretation (bounded) and next-window guidance

This run supplies the contrast addendum 7 lacked. In Round 16b every
pre-slot fire stayed silent and nothing converted when the slot freed
inside the poll. In Round 17, the one trigger fired **after** the quoted
slot freed — Lane G's 23:48:04Z fire on #286, five minutes after the
~23:43Z slot its sibling lanes had quoted — converted cleanly:
in-progress notice at 23:48:07Z, formal review at 23:59:49Z. Meanwhile
this lane's own 13 fires, timed to the fresh :14 chat window but fired
*before* the next included slot (~00:42Z), again produced zero
conversions in a 35-minute poll spanning that slot. Bounded readings,
stated without overclaiming: (1) the binding constraint for open-PR
reviews is the 1/hr included-review quota and its slot timing, not chat
— triggers fired after a slot frees convert in minutes, triggers fired
before it show no conversion inside a 35-minute poll (drop-at-slot vs
conversion-lag past the poll remains indistinguishable from PR
comments); (2) thread replies remain the highest-value chat spend: three
disposition replies drew three code-inspecting acknowledgments within
two minutes each, correctly distinguishing "fix present in stacked
#287" from "addressed on #286". Fire timing guidance therefore stands
and sharpens: read the live quoted slot first (the window's first fire
reveals it via refusal countdown if the slot is still closed), and prefer
spending trigger seats just after it frees.

This lane followed the Round 17 brief's order literally: baseline +
#258/#279/#286 outcomes first, then #273–#278 + #279, then the
lane-refused Round 17 PRs #280–#285, with #286 check-first-skipped
(reviewed head) and partition-95 recheck-only (choice in Method;
baseline and final sweep both 0/95). The one judgment call beyond the
brief text: all four #286 findings were fixed same-run via stacked #287
rather than tabled urgent, because the file's home PR (#286) is an
unfrozen Round 17 lane PR and a stacked follow-up has zero textual
overlap with main or the frozen set — the condition that forced tabling
for N8b (frozen #258 diff) does not hold here.

Next window (reset pattern **:14:01** hourly; last quoted slot ~00:42Z
implied): keep a **single coordinated firing owner**. Order: **(0)**
recheck #258 threads, the 13 fired PRs, #286/#287 first (do not re-fire
blind; check for late landings after 00:57:11Z — the 00:14-window fires
may still convert, and #287 was accepted-pending at final sweep);
**(1)** time any re-fires to just after the live quoted included slot
frees; **(2)** pending-95 re-fires only if quota remains after (0)–(1)
with still 0 reviews on closed PRs — choice to state in the next
addendum (this lane's choice was again recheck-only). Atlas: apply the
Plane refresh above (CLOSE-main 287 / CLOSE-verify 3 / CLOSE-on-merge 51
/ CLOSE-on-staging-drain 3 / CANCEL 2+sub-scope / OPEN 71), drains
staging before closing Low#18/#88/#91, and merges the #286→#287 stack
to close R17-N1..N4; held #185 (and #132) stay excluded until the parent
lifts the hold.

## Reproduction

All reads are `gh api` GETs filtered to `user.login == coderabbitai[bot]`:
`repos/smitpatel316/Titer/pulls?state=all` (live states),
`.../pulls/N/reviews`, `.../issues/N/comments`, `.../pulls/N/comments`
(inline findings check), `.../pulls/N` (bodies/heads for the derivation).
Triggers are `gh -R smitpatel316/Titer pr comment N --body "@coderabbitai review"`.
The N8b both-ways proof ran in a detached worktree at `fea8c6f95`
(`git worktree add --detach`, node_modules symlinked from the main
checkout, guard removed in the temp copy only, worktree removed after).
This lane's scripts/logs (on this Mac under `/tmp/`, not committed —
docs-only lane): `cr17_trigger.py` → `cr17-trigger.log` +
`cr17-trigger.json` (00:14-window run, paced batches of 5, 14 s
intra-batch, ≥185 s between batch starts, 25 s settle; per-head
check-first before every fire), `cr17_poll.py` → `cr17-poll.log` +
`cr17-poll.json` (17 cycles + final sweep). Baseline sweeps were inline
`gh api` python filters at the times stated. Re-running the baseline sweep
re-derives every count above; any bot review on a watched PR with
`submitted_at` after this lane's final sweep is a late landing for the
next addendum to verdict.
