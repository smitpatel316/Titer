# CodeRabbit backlog addendum 7 — Lane R resume run (Round 16b)

Branch `plane16b/coderabbit-resume7`, stacked on `plane16/coderabbit-resume6`
([PR #267](https://github.com/smitpatel316/Titer/pull/267) lineage, itself stacked on
`plane15/coderabbit-resume5` [PR #256](https://github.com/smitpatel316/Titer/pull/256),
`plane14/coderabbit-resume4` [PR #244](https://github.com/smitpatel316/Titer/pull/244),
`plane13/coderabbit-resume3` [PR #237](https://github.com/smitpatel316/Titer/pull/237),
`plane12/coderabbit-resume2` [PR #230](https://github.com/smitpatel316/Titer/pull/230),
`plane11/coderabbit-resume` [PR #222](https://github.com/smitpatel316/Titer/pull/222),
then `plane11/coderabbit-backlog` [PR #216](https://github.com/smitpatel316/Titer/pull/216)).
This addendum records the Round 16b Lane R run: a baseline sweep since
addendum 6's final sweep (21:03:59Z) over the 95-PR partition left at Round 16
close (95 pending / 0 refused / 0 never-triggered, held
[#185](https://github.com/smitpatel316/Titer/pull/185) still excluded) plus
Rounds 14–16 #238–#250, #256, #258–#264, #267, and the Round 16b lane PRs
#273–#278, read-back dispositions on #258's N4–N9 threads after the parent's
`f71eccc9` fix push, a paced retrigger in the 22:14:01Z window, a bounded
poll, verdicts on any newly landed reviews, and the consolidated Plane
close-out-ready list refreshed for the Round 16b claims. No code was changed
by this lane except a possible follow-up fix PR under the zero-overlap rule
(see Findings); fix lanes own code fixes otherwise.
Bases: `origin/main` `31fd7ca8` (Titer 2.6.3 build 76, re-fetched at lane
start; unchanged through baseline), partition-branch tip
`plane16/coderabbit-resume6` `a8ca4590`. Bot login `coderabbitai[bot]`.
Plane was unavailable on this Mac (verified this session: no Plane CLI, no
`PLANE_*` environment, only MCP server is `titer`); no seq 789–921 texts
were read and no seq↔finding mapping is claimed anywhere below. The filed
source is the [#216 backlog table](coderabbit-backlog-report.md) plus
addenda 2–6; close-out lists are keyed by #216 row (severity#number + source
PR/bot link) for Atlas to apply in Plane.

## Headline outcome

- **Baseline (22:04:45–22:06:05Z): 0 of the 122 checked PRs had a bot formal
  review landed since addendum 6's final sweep (21:03:59Z); partition 0/95
  ever.** The only bot output on the checked set in the gap is on #258:
  four thread replies (21:17:42–21:19:16Z) to the parent's `f71eccc9` fix
  replies — N5 withdrawn by the bot, N6 thread resolved, N7 accepted
  ("Thanks for fixing this"), N8 explicitly **not** marked addressed (new
  pin-strength residual, key N8b below); N4 drew no bot reply. See
  #258-thread dispositions.
- **Trigger run (22:14:05–22:23:50Z, single firing owner): 13 fired — 13
  accepted (all silent at batch settles), 0 chat-refused; no refusal
  batch.** Queue in brief order: Round 16 #259/#261/#262/#263/#264, then
  #258 on its new head `f71eccc9`, #267, then Round 16b #273–#278 (each
  lane-fired once in the prior window and review-limit-refused — re-fired
  here once, see Round 16b lane triggers). One script check-first
  false-skip on #258 (old-head bodied review) was corrected by a per-head
  check-first and a single manual fire at 22:23:50Z in the same window
  (see Trigger log). 13 of 25 window seats used by fires, +1 thread reply
  (N8 disposition, 22:24:25Z) = 14 attributed on the checked set.
  **Formal reviews landed in this run's poll: 0** (the poll spanned the
  ~22:42Z next included slot quoted by the lane refusals; the only bot
  output on the fired set was the bot's 22:25:06Z acknowledgment on the
  N8 thread). Partition bot reviews remain **0/95 ever**.
- **Backlog totals updated for the #258 thread dispositions and the #273
  N9 fix:** 418 STILL EXISTS (High 6, Med 75, Low 336, +1 new key N8b),
  118 ALREADY FIXED, 3 INVALID/BY-DESIGN, 4 STALE. N4/N6/N7 are fixed in
  the unmerged #258 stack (N9 in #273's stack); N8's original slot is
  carried by the verified residual N8b. No follow-up fix PR: N8b sits in
  #258's own diff (`tests/plane16/f.ts` exists only there), so the
  zero-overlap condition fails by construction — tabled urgent for the
  #258 owner (see Findings). Partition trigger state unchanged:
  pending 95 / refused 0 / never 0 / held 1.

## Method and budgets (stated before firing)

- Baseline first (read-only): live `gh api` sweep at 22:04:45–22:06:05Z over
  the 95 partition PRs + #238–#250 + #256 + Round 16 #258–#264 + #267 +
  Round 16b #273–#278 (122 PRs) — bot reviews, bot inline comments, bot
  issue comments, owner `@coderabbitai` comments. Result below.
- Firing delayed to the live window: this lane fired nothing before
  **22:14:01Z**, the hourly `:14:01` reset boundary quoted in every refusal
  since addendum 4 (last quoted reset 21:14:01Z). The preceding window's
  allowance was being consumed on the checked set by the Round 16b lane
  fires (21:55:24–22:03:56Z, all review-limit-refused) and the parent's
  five #258 thread replies (21:17:18–21:17:34Z), so — as in addendum 6 —
  the run waited for the fresh window and ran as single firing owner from
  22:14:01Z. Batches of 5, ≥11 s between comments (14 s used), ≥3 min
  between batch starts, 25 s settle + bot-reply check after each batch;
  stop the whole run on the first chat-rate-limit batch and record it
  verbatim. Classifier: only bot comments created at/after each PR's fire
  time count; silence at batch check = accepted pending. A
  `Review limit reached` reply (free-OSS review quota) is recorded
  verbatim but does not stop the run — it is not a chat refusal (parent
  brief stop rule is the chat-refusal batch, as in addenda 4–6).
  Check-first immediately before each fire: skip if a formal bot review
  with a body has landed **on the current head**, or if a plain
  `@coderabbitai review` trigger from this window already exists on that
  PR from another owner (no double-fire). (Per-head check-first is the
  correction of the script's first-pass any-head check that false-skipped
  #258 — see Trigger log.)
- Trigger order (Round 16b brief): **(1)** Round 16 PRs never formally
  reviewed — #259, #261, #262, #263, #264; **(2)** #258 on new head
  `f71eccc9` (re-review of the fixed code), #267; **(3)** Round 16b PRs
  #273–#278 whose lane triggers drew review-limit refusals in the prior
  window (no double-fire: no bodied review on any current head, no
  this-window trigger). The 95 pending partition PRs were recheck-only
  (baseline + final sweep), no re-fire attempted — choice stated here as
  required: this window's seats go to open PRs first per addendum 6's
  next-window guidance (closed-PR triggers remain 0/95 ever), and the
  leftover seats are held rather than spent on partition re-fires. Held
  #185 excluded throughout; held #132 likewise untouched (not triggered,
  not in queue). Comment body exactly `@coderabbitai review` via
  `gh -R smitpatel316/Titer pr comment`.
- Poll: bounded at 35 minutes over every PR fired this run, ending in a
  final reviews-only corroboration sweep of the full 122-PR checked set.
  Actual times below.
- Classification markers identical to Lanes R/R2/R3/R4/R15/R16 (`Rate Limit
  Exceeded` = chat limit; `Review limit reached` = free-OSS review limit;
  skip notices).

## Baseline sweep (22:04:45–22:06:05Z)

Bot reviews landed since addendum 6's final sweep (21:03:59Z): **0 formal
(bodied) reviews** across all 122 checked PRs. Partition bot reviews still
**0/95** (pending-95 0). Rounds 14–15 #238–#250: 0 formal bot reviews each.
Round 16 #259/#261/#262/#263/#264: 0 formal reviews, 0 inline (heads moved
since addendum 6 — #259 `2d0844c5` 21:45:27Z, #261 `8e993ce0` 21:52:37Z,
lane follow-up pushes; #262/#263/#264 heads unchanged since their Round 16
fires). #267: 0 formal reviews, 0 inline (its 21:14:01Z owner trigger
[7785994315](https://github.com/smitpatel316/Titer/pull/267#issuecomment-7785994315)
remains accepted-pending; the 21:05:00Z PR-open skip notice
[7785750351](https://github.com/smitpatel316/Titer/pull/267#issuecomment-7785750351)
is pre-cutoff and already recorded in addendum 6). Round 16b #273–#278:
0 formal reviews, 0 inline (lane triggers review-limit-refused — next
section).

The only bot output on the checked set since 21:03:59Z is on #258: four
empty-body review shells (6380582448 21:17:42Z, 6380588037 21:18:04Z,
6380600400 21:18:53Z, 6380605850 21:19:16Z) carrying the bot's thread
replies to the parent's five `f71eccc9` fix replies (21:17:18–21:17:34Z,
issue comment
[7786089470](https://github.com/smitpatel316/Titer/pull/258#issuecomment-7786089470)).
Dispositions per thread are in the next section. No other checked PR
produced bot output in the gap.

## Round 16b lane triggers (fired by lanes A–F before this lane fired anything)

Pre-check read owner trigger comments + bot replies on #273–#278 at
baseline (22:04:45Z). Every Round 16b PR carried exactly one lane-fired
trigger, and **every one drew a free-OSS review-limit refusal** (chat
processed — the bot replied to each trigger — but no review slot was
available; never accepted for review):

| PR (lane) | lane trigger (UTC) | bot response |
|---|---|---|
| [#273](https://github.com/smitpatel316/Titer/pull/273) (F, docs/pins) | 21:55:24 [7787035747](https://github.com/smitpatel316/Titer/pull/273#issuecomment-7787035747) | **review-limit** 21:55:29Z [7787037818](https://github.com/smitpatel316/Titer/pull/273#issuecomment-7787037818): "Next included review available in 47 minutes" (→ ~22:42:29Z) |
| [#274](https://github.com/smitpatel316/Titer/pull/274) (E, bridge) | 21:56:23 [7787059969](https://github.com/smitpatel316/Titer/pull/274#issuecomment-7787059969) | **review-limit** 21:56:26Z [7787061259](https://github.com/smitpatel316/Titer/pull/274#issuecomment-7787061259): "Next included review available in 46 minutes" (→ ~22:42:26Z) |
| [#275](https://github.com/smitpatel316/Titer/pull/275) (A, graphs) | 21:57:07 [7787078540](https://github.com/smitpatel316/Titer/pull/275#issuecomment-7787078540) | **review-limit** 21:57:10Z [7787079777](https://github.com/smitpatel316/Titer/pull/275#issuecomment-7787079777): "Next included review available in 45 minutes" (→ ~22:42:10Z) |
| [#276](https://github.com/smitpatel316/Titer/pull/276) (C, flow) | 22:01:48 [7787193885](https://github.com/smitpatel316/Titer/pull/276#issuecomment-7787193885) | **review-limit** 22:01:49Z [7787194517](https://github.com/smitpatel316/Titer/pull/276#issuecomment-7787194517): "Next included review available in 41 minutes" (→ ~22:42:49Z) |
| [#277](https://github.com/smitpatel316/Titer/pull/277) (D, ui-dialogs) | 22:01:50 [7787194952](https://github.com/smitpatel316/Titer/pull/277#issuecomment-7787194952) | **review-limit** 22:01:52Z [7787195900](https://github.com/smitpatel316/Titer/pull/277#issuecomment-7787195900): "Next included review available in 41 minutes" (→ ~22:42:52Z) |
| [#278](https://github.com/smitpatel316/Titer/pull/278) (B, stats) | 22:03:52 [7787246149](https://github.com/smitpatel316/Titer/pull/278#issuecomment-7787246149) | **review-limit** 22:03:56Z [7787247852](https://github.com/smitpatel316/Titer/pull/278#issuecomment-7787247852): "Next included review available in 39 minutes" (→ ~22:42:56Z) |

Verbatim (first refusal, #273 received
[7787037818](https://github.com/smitpatel316/Titer/pull/273#issuecomment-7787037818),
2026-12-16T21:55:29Z; HTML comment markers omitted):

> ## Review limit reached
>
> You've used all free OSS reviews for now. Wait for the free limit to reset to keep reviewing this public repository.
>
> **Next included review available in 47 minutes.**
>
> [Check out review usage here](https://app.coderabbit.ai/dashboard/review-capacity?orgId=152a26cd-af90-4ef4-a9f8-5acdc16b516b).

The other five refusals are identical in form, each quoting its own
countdown to the same ~22:42Z next included slot (22:42:10–22:42:56Z across
the six). All six PRs therefore enter this run's step-(3) re-fire queue
(lane triggers never accepted for review; no double-fire risk from the lane
fires themselves — the check-first in Method still guards the new window).
Note the divergence from #274's own body record, which classified its
21:56:26Z reply as an accepted-pending skip notice: the live reply body is
the review-limit refusal quoted above (read at baseline), so #274 is
treated as review-limit-refused like its siblings. Sweep-132 #268–#272
were not touched by this lane and are outside its queue.

## #258-thread dispositions (bot replies to the `f71eccc9` fix replies)

The parent pushed `f71eccc9` to #258 (N4/N6/N7/N8 fixes; N5 invalid; N9
left backlog) and posted five thread replies at 21:17:18–21:17:34Z
([4953375205](https://github.com/smitpatel316/Titer/pull/258#discussion_r4953375205) N4,
[4953376078](https://github.com/smitpatel316/Titer/pull/258#discussion_r4953376078) N5,
[4953376832](https://github.com/smitpatel316/Titer/pull/258#discussion_r4953376832) N6,
[4953377595](https://github.com/smitpatel316/Titer/pull/258#discussion_r4953377595) N7,
[4953378366](https://github.com/smitpatel316/Titer/pull/258#discussion_r4953378366) N8).
Every bot reply on those threads was read in full at baseline. Per-key
disposition (keys as in addendum 6; severity mapping unchanged):

| key | bot reply (UTC) | disposition |
|---|---|---|
| N4 ([4952780594](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952780594), README byte-for-byte promise) | **none** — no bot reply to the fix reply exists on the thread (only the 20:32:56Z chat-refusal to the older Round 16 verdict reply) | FIXED-IN-STACK (`f71eccc9`), bot silent: neither acknowledged nor re-found. Awaits the #258 re-review fired this run + merge. Stays out of STILL on the strength of the shipped fix + pin (base 7/8 → head 15/15 per the parent record), flagged bot-unacknowledged. |
| N5 ([4952780609](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952780609), VALIDATION.md statement) | [4953379797](https://github.com/smitpatel316/Titer/pull/258#discussion_r4953379797) 21:17:42Z: "You're right. Line 45 already states that no committed `VALIDATION.md` exists. I withdraw the finding; no change is needed." + thread resolved | INVALID — bot-withdrawn. Closed. |
| N6 ([4952780623](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952780623), Mac Roman decode) | [4953394531](https://github.com/smitpatel316/Titer/pull/258#discussion_r4953394531) 21:18:53Z: "Review thread resolved." + learning recording the lossless Mac Roman transcode and the preserved leading `?` | RESOLVED — bot-accepted. Closed on #258 merge. |
| N7 ([4952780633](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952780633), failed `mv` deletes backup) | [4953384304](https://github.com/smitpatel316/Titer/pull/258#discussion_r4953384304) 21:18:04Z: "Thanks for fixing this." + learning on guarding backup operations | ACCEPTED-FIXED — bot-acknowledged. Closed on #258 merge. |
| N8 ([4952780645](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952780645), pin asserts ordering only) | [4953399331](https://github.com/smitpatel316/Titer/pull/258#discussion_r4953399331) 21:19:16Z: "The script now guards the removal, but the test does not yet detect the original regression… Please force only `mv` to fail while keeping the directory writable, then check that the backup remains intact. I am not marking the finding as addressed." | **STILL-REAL residual — new key N8b (Minor).** Verified independently this lane against the shipped pin: `tests/plane16/f.ts` Low6 `runBlock` chmods the temp dir to `0o500`, which blocks unlink as well as `mv`, so the pre-fix unconditional `rm -f` would also leave the backup intact — the pin passes with the guard removed. Fix spec + urgent table in Findings; Lane R disposition reply posted on the thread ([4954159746](https://github.com/smitpatel316/Titer/pull/258#discussion_r4954159746), 22:24:25Z); bot acknowledged at 22:25:06Z ([4954167239](https://github.com/smitpatel316/Titer/pull/258#discussion_r4954167239): "Acknowledged. I am not marking the finding as addressed." + learning restating the mv-only-fail requirement) — no new finding, residual stands. |
| N9 (architecture row, `.prev-*` retention) | no thread (review-body row) | FIXED-IN-STACK on open [#273](https://github.com/smitpatel316/Titer/pull/273) (retention cap, pin `tests/plane16b/f.ts`; #273 body: "CLOSE: N9"). Closed on #273 merge. |

No bot reply on any N-thread raised a new finding beyond N8b. N4's silence
is recorded as silent-pending-re-review, not acceptance.

## Trigger log (Lane R run, 2026-12-16 UTC)

All 13 `gh pr comment` calls exited 0. Batch order follows the Method
section; "silent" = no new bot reply within the 25 s settle (the
accepted-pending signature — refusal replies, when they come, land in
~5 s). Check-first before each fire re-read that PR's bot reviews **on its
current head** and this-window owner triggers.

| batch | step | PRs | fired (UTC) | outcome at batch check |
|---|---|---|---|---|
| 1 | (1) R16 never-reviewed | 259, 261, 262, 263, 264 | 22:14:07–22:15:11 | silent ×5 |
| 2 | (2)+(3) | 267, 273, 274, 275 (258 script-skipped, below) | 22:18:25–22:19:13 | silent ×4 |
| 3 | (3) R16b | 276, 277, 278 | 22:22:27–22:23:01 | silent ×3 |
| 2b | (2) #258 new head | 258 | 22:23:50 | silent ×1 (25 s settle, no bot reply) |

Batch starts are ≥3 min apart (22:14:05, 22:18:22, 22:22:25); intra-batch
spacing 14–16 s. Run completed 22:24:17Z with **no refusal batch** — no
chat-refusal and no review-limit reply was received on any fire at its
batch check. 13 fires + 1 thread reply (N8, 22:24:25Z) = 14 chat seats
attributed on the checked set in the 22:14 window.

#258 correction, stated plainly: the firing script's first-pass
check-first ("any bodied bot review ever") false-skipped #258 at 22:18:23Z
because of the 20:32:17Z review on the *old* head `cb4ccdb5`. A per-head
recheck at 22:23:45Z showed no bodied formal review of current head
`f71eccc9` (only the four empty-body thread-reply shells of 21:17–21:19Z
pinned to that commit), so #258 was fired once manually at 22:23:50Z
([7787737686](https://github.com/smitpatel316/Titer/pull/258#issuecomment-7787737686)),
silent at settle. No PR was double-fired: check-first found no landed
bodied review on any current head and no this-window trigger from another
owner on any queued PR. Skipped with reasons: none (the #258 script skip
was corrected in-window, above). Not attempted: pending-95 partition
(recheck-only choice, Method). Held, never triggered this lane: #185
(parent hold); #132 likewise untouched.

Trigger comments: #259
[7787499305](https://github.com/smitpatel316/Titer/pull/259#issuecomment-7787499305),
#261
[7787505754](https://github.com/smitpatel316/Titer/pull/261#issuecomment-7787505754),
#262
[7787512416](https://github.com/smitpatel316/Titer/pull/262#issuecomment-7787512416),
#263
[7787519049](https://github.com/smitpatel316/Titer/pull/263#issuecomment-7787519049),
#264
[7787525648](https://github.com/smitpatel316/Titer/pull/264#issuecomment-7787525648),
#267
[7787606167](https://github.com/smitpatel316/Titer/pull/267#issuecomment-7787606167),
#273
[7787612678](https://github.com/smitpatel316/Titer/pull/273#issuecomment-7787612678),
#274
[7787619112](https://github.com/smitpatel316/Titer/pull/274#issuecomment-7787619112),
#275
[7787625512](https://github.com/smitpatel316/Titer/pull/275#issuecomment-7787625512),
#276
[7787703642](https://github.com/smitpatel316/Titer/pull/276#issuecomment-7787703642),
#277
[7787710512](https://github.com/smitpatel316/Titer/pull/277#issuecomment-7787710512),
#278
[7787717317](https://github.com/smitpatel316/Titer/pull/278#issuecomment-7787717317),
#258
[7787737686](https://github.com/smitpatel316/Titer/pull/258#issuecomment-7787737686).

This lane's own addendum PR (this branch, stacked on #267) is triggered
once by this lane after opening, in the next live window if required —
see the PR body for the fired comment id and outcome. Any late landing on
it belongs to the next addendum by `submitted_at`.

## Refusals, this run (verbatim)

This lane's own 22:14-window run drew **no chat refusals and no
review-limit replies** (13/13 silent at batch checks — see Trigger log),
so there is no own-run refusal to quote verbatim and no new reset from
this run. The only refusals quoted in this addendum are the Round 16b lane
review-limit refusals above (next included review slot ~22:42:10–22:42:56Z,
quoted in that section), which this lane waited out before firing.

## Poll result

Cycles every ~110 s, **22:24:27–23:01:06Z (18 cycles against the stated
35-minute budget — the budget check runs at cycle start, so the final
cycle and the closing sweep completed past 35 minutes; no cycle was
started after the budget; total elapsed 36m39s, final sweep ending
23:02:14Z)** over the 13 fired PRs (#258, #259, #261–#264, #267,
#273–#278). **No formal (bodied) bot review landed on any watched PR.**
The only bot output in the poll was on #258: the empty-body thread-reply
shell review 6381518240 (22:25:06Z, head `f71eccc9`) carrying inline
[4954167239](https://github.com/smitpatel316/Titer/pull/258#discussion_r4954167239)
— the bot's acknowledgment of this lane's N8 disposition reply (see
#258-thread dispositions; no new finding). The poll spanned the free-OSS
next included slot quoted by the Round 16b lane refusals (~22:42:10–22:42:56Z)
with no conversion on any fired PR by poll end — bounded observation:
whether the silent 22:14-window fires queued behind the slot or were
dropped at it is not derivable from PR comments, and any landing with
`submitted_at` after 23:02:14Z is a late landing for the next addendum.

Final corroboration sweep (**23:02:14Z**, reviews-only over all 95
partition PRs + #238–#250 + #256 + Round 16 #258–#264 + #267 + Round 16b
#273–#278 = 122 PRs): hits only on #258 (the 22:25:06Z empty-body shell);
partition hits **0**; Rounds 14–15 hits **0** (#238–#250); Round 16 hits
**0 formal** (#258 shell only); Round 16b hits **0**.

## New findings verdicts

No formal bot review landed this run, so there are no new review findings
to verdict. Every bot comment on every fired PR was read (poll inventory:
#258's 22:25:06Z acknowledgment is the only bot output since 22:14:01Z on
the fired set — 0 reviews/inline/replies on the other 12). The one live
finding carried into this run is the #258 N8 residual, now keyed **N8b**:

| key | sev (bot) | location | verdict | evidence |
|---|---|---|---|---|
| N8b (ex-N8) | Minor | `tests/plane16/f.ts` Low6 pin [4952780645](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952780645) → bot [4953399331](https://github.com/smitpatel316/Titer/pull/258#discussion_r4953399331) | STILL-REAL | Verified independently against the shipped pin at `origin/plane16/cr-docs-pins`: `runBlock`'s failed-move case `chmodSync(dir, 0o500)` blocks unlink as well as `mv`, so the pre-fix unconditional `rm -f "$PROOF_BACKUP"` also leaves the backup intact for a non-privileged user — the pin passes with the N7 guard removed. **Urgent (Lane F / #258 owner).** Fix spec: force only `mv` to fail while the directory stays writable (e.g. a failing `mv` shell-function stub in the harness — the block is extracted verbatim, so a function definition ahead of it intercepts the call), then assert flag=1 and ORIGINAL-BYTES intact; that fails on the unguarded block and passes on the guarded one. Disposition replied on-thread ([4954159746](https://github.com/smitpatel316/Titer/pull/258#discussion_r4954159746)); bot acknowledged without marking addressed ([4954167239](https://github.com/smitpatel316/Titer/pull/258#discussion_r4954167239)). No follow-up fix PR: `tests/plane16/f.ts` exists only in #258's diff (absent on main) and the #258 branch is in the do-not-touch #256–#268 set, so the zero-overlap condition fails by construction — the fix must ride the #258 stack. |

Severity mapping note: bot Minor badge recorded verbatim; no forced
mapping onto the #216 High/Med/Low scale. Updated backlog totals: **418
STILL EXISTS** (High 6, Med 75, Low 336, +1 new key N8b Minor), 118
ALREADY FIXED, 3 INVALID/BY-DESIGN, 4 STALE (see Updated cumulative
totals). #231's N1–N3 (addendum 3) remain Lane F/Atlas-owned and excluded
here, untouched. No High/Medium-band findings to table beyond the urgent
N8b row; no Lows backlog additions this run (no review landed).

## Updated cumulative totals (96-PR trigger set + R14/R15/R16/R16b)

| category | count | PRs |
|---|---|---|
| partition review landed after triggering (any run) | 0 | — |
| accepted, still pending (95) | 95 | unchanged from addendum 6 (Round 15 pending-88 + spill 7; recheck-only this run, baseline + final sweep both 0 reviews) |
| latest attempt chat-refused, never accepted (0) | 0 | — |
| never triggered in any run (0) | 0 | — |
| held, excluded (parent hold) | 1 | 185 |
| **96-PR trigger-set total** | **96** | |
| Round 14 PRs reviewed (formal) | 0 of 7 | — (#238 walkthrough only; not re-fired this run — reviewed-head skip logic of addenda 5–6 stands) |
| Round 15 PRs reviewed (formal) | 0 of 6 | — (#245 walkthrough only; not re-fired this run) |
| Round 16 PRs reviewed (formal) | 1 of 6 | #258 (review 6379826791, 20:32:17Z, old head `cb4ccdb5` — keys N4–N9, dispositions above); #258 re-fired on `f71eccc9` this run, 0 bodied reviews of the new head at poll snapshot |
| Round 16 PRs accepted, awaiting bot | 6 of 6 | 258 (re-fired 22:23:50Z), 259, 261–264 (re-fired 22:14:07–22:15:11Z), all silent |
| Round 16b PRs reviewed (formal) | 0 of 6 | #273–#278 lane triggers review-limit-refused 21:55–22:03Z; re-fired silently 22:18:41–22:23:01Z; 0 formal reviews in this run's poll (spanning the ~22:42Z slot) |

Cross-checks: 95 + 0 + 0 + 1 = 96 ✓. Partition bot reviews = 0/95 checked
(the held #185 unchecked by design) at baseline and final sweep ✓.
This run's partition queue was empty by choice (recheck-only): fired 0,
accepted 0, refused 0. Chat-refused unique partition PRs across all runs
remains 20 (unchanged set; no new refusals this run).

Backlog findings totals (conserving update from addendum 6's 422):
**418 STILL EXISTS** (High 6, Med 75, Low 336, +1 new key N8b Minor),
118 ALREADY FIXED, 3 INVALID/BY-DESIGN, 4 STALE. Movement: N4, N6, N7
fixed in the unmerged #258 stack and N9 fixed in #273's stack leave STILL
(−4); N8's slot is carried by residual N8b (+0 net). Fixed-in-stack keys
awaiting bot re-review/merge: N4 (bot silent), N6 (bot resolved), N7 (bot
accepted), N9 (#273). The #216 417-table itself is unchanged
(417/118/2/4 before new keys); the Plane close-out derivation below is an
overlay on those 417 rows, refreshed only for Round 16b latest claims.

## Plane close-out-ready list (consolidated refresh — for Atlas)

This section refreshes addendum 6's derivation with only the Round 16b
latest claims (PR bodies #273–#278, read in full this lane); every bucket
not named below stands exactly as in addendum 6. Sweep-132 #268–#272
bodies were **not** re-derived this run (their claims are cited by lanes
#274/#276/#277/#278 and await Atlas's derivation at drain; no bucket moves
for their rows here). Counts after refresh: CLOSE-main 187 (unchanged) +
CLOSE-verify 3 (unchanged) + CLOSE-on-merge **46** (+1) + CANCEL 1 (+1
sub-scope, unchanged) + OPEN **180** (−1) = **417** ✓. OPEN 180 = Low 168
(including held-flagged Low#207) + Med 10 + High 2. Manual overrides from
addendum 6 all stand (Low#319 CLOSE-on-merge #259 wide sub-case + CANCEL
long sub-scope — #275 re-verified PIN-STILL and **keeps the cancel
verdict**, unchanged; Low#18 OPEN Atlas wiring; Low#207 OPEN held-flagged;
Low#272/Low#273 OPEN conflict-flagged — #277 restates them OPEN per
addendum 6, unchanged; Low#88/Low#91 OPEN fix-at-wiring — #273/#276
re-probe production correct, fixture patch text Atlas-owned, unchanged).

Deltas this run (latest claim wins, addendum 6's rule):

- **Low#104: OPEN (conflict) → CLOSE-on-merge PR240.** Addendum 6 kept it
  OPEN because #263's remaining claim outranked earlier already-fixed
  claims. #276 (latest claim, PR276 > PR263) records "Low104/Low277 —
  fixed by open #240 (per #249; close when #240 lands)". Under the
  latest-claim rule the row resolves CLOSE-on-merge #240. Flagged for
  Atlas re-verification against #240's evidence before closing (the
  conflict history is exactly why addendum 6 held it open).
- **Low#277: CLOSE-on-merge final claim PR262 → PR240** (same #276 line;
  bucket unchanged, row stays CLOSE-on-merge).
- **Low#105/Low#112/Low#113: CLOSE-on-merge final claim PR264 → PR243**
  (#278: "Still open but claimed by open PR #243: Low#105–#109, Low#112,
  Low#113 — cited as already-fixed-claimed"). Bucket unchanged; Med#54/
  Med#57 keep final claim PR264 per addendum 6 (#278 cites #250/#264 for
  those, no move).
- **No other #216 row moves.** #274: no row moved (Low#70 rides #261,
  Low#18/Low#207 OPEN restated). #275: three fresh hunt defects, no #216
  rows; Low#319 disposition unchanged. #276: seeds + four fresh defects
  are new keys with no #216 rows; Low#153/Low#88/Low#91 restated (Low#153
  closes when #248 lands — already CLOSE-main final claim PR263 in
  addendum 6; standing). #277: "No #216 rows change disposition in this
  PR" (explicit; five round-2 fixes are new hunt items, no rows). #278:
  queued-40/Med#54/Med#57/Low#105–#113 re-cited to #250/#243/#264 as
  above; three bug-hunt families are new keys, no rows.

### CLOSE with evidence on main (187 rows; final claim PR per row)

Unchanged from addendum 6 (full per-PR list there). No Round 16b PR merged
in this run's window, so no row enters this bucket from Round 16b claims.

### CLOSE-verify (3 rows; Atlas verify landing before closing)

Unchanged: PR227 Med#28, Med#55, Med#56.

### CLOSE on merge of the cited open PR (46 rows)

Addendum 6's 45 rows, with final-claim updates: PR240 gains Low#104 and
Low#277 (was PR262); PR243 gains Low#105/Low#112/Low#113 as final claim
(were PR264). Per-PR final-claim list:

- PR240: Low#56, Low#57, Low#58, Low#59, Low#60, Low#69, Low#104, Low#277
- PR241: Low#226, Low#227, Low#228, Low#229, Low#230
- PR243: Low#46, Low#65, Low#212, Low#279, Low#280, Low#105, Low#112, Low#113
- PR250: Med#49, Low#89, Low#106, Low#107, Low#108, Low#109, Low#114, Low#116, Low#117, Low#118, Low#122, Low#190, Low#191, Low#192, Low#194, Low#195, Low#196, Low#204, Low#205, Low#206, Low#243, Low#250
- PR259: Low#319 (wide sub-case only)
- PR262: (Low#277 moved to PR240 above)
- PR264: Med#54, Med#57

### CANCEL with reason (417-table rows)

Unchanged from addendum 6: Low#71 (full row, #258-documented
invalid-by-design) and the Low#319 long-format sub-scope only (#275
re-verified PIN-STILL this round; cancel verdict stands).

### Cohort rows outside the 417 (close/cancel candidates, #216 verdicts)

Unchanged from addendum 6 (118 ALREADY FIXED cohort rows with Appendix C
bot-comment ids; PR78 BY-DESIGN and Friedman-tie CANCELs; PR125 STALE
CANCEL; held PR132 STALE rows + Low#207 HELD; standing do-not-fix four).
New keys N4–N9 are not #216 rows: N5 INVALID (bot-withdrawn, closed);
N4/N6/N7 CLOSE on #258 merge (N4 bot-silent, flagged); N9 CLOSE on #273
merge; N8b OPEN urgent for the #258 owner (see Findings).

### OPEN 180 (refresh delta only)

Addendum 6's OPEN 181 minus Low#104. Composition otherwise unchanged
(Low 168 including held-flagged Low#207, Med 10, High 2 — High#3/#4 still
carry no captured claim in any #217–#278 body under their keys). The five
addendum-6 conflict rows are now four (Low#88, Low#91, Low#272, Low#273);
Low#104's resolution is a latest-claim move flagged above for Atlas
re-verification, not a majority vote.

## Interpretation (bounded) and next-window guidance

Two cycles after addendum 6's clean window, the binding constraint
reasserts itself in a new shape: the 22:14 window attributed 13/13
silent accepts on the checked set (plus one thread reply answered within
a minute), yet **zero** formal reviews landed in a 37-minute poll that
spanned the ~22:42Z slot the Round 16b lane refusals quoted. Contrast
Round 16, where #258's trigger converted ~9 minutes after its slot freed.
The bounded readings, stated without overclaiming: (1) silent-pending at
the 25 s settle means chat-accepted, not review-queued — a trigger fired
*before* its review slot may be dropped at the slot rather than queued
for it (the Round 16b lane triggers, fired minutes before 22:42Z drew
explicit review-limit refusals; this lane's 22:14–22:23Z fires drew
silence, then nothing converted when the slot freed inside the poll);
(2) conversion lag on open PRs can simply exceed a 35-minute poll.
Either way, seats spent firing *after* a quoted slot frees convert better
than seats spent firing into a known-closed slot — next-window order
should check the live refusal quote first and time fires to it. The
#258 thread round-trip is the run's one complete exchange: fix replies
processed in the 21:14 window drew withdraw/resolve/thanks/not-addressed
verdicts within two minutes each (N5/N6/N7 closed or accepted, N4 silent,
N8 → verified residual N8b with a concrete fix spec replied on-thread and
acknowledged). Thread replies remain the highest-value chat spend when
they draw verdicts; trigger fires remain bookkeeping until a slot
converts them.

This lane followed the Round 16b brief's order literally: baseline +
#258-thread dispositions first, then #259/#261/#262/#263/#264, #258 on
`f71eccc9`, #267, then the review-limit-refused Round 16b PRs #273–#278,
with partition-95 recheck-only (choice in Method; baseline and final
sweep both 0/95). One correction is recorded openly: the firing script's
any-head check-first false-skipped #258, corrected same-window by a
per-head check-first + single manual fire (Trigger log) — future scripts
must key the skip on bodied reviews **of the current head**.

Next window (reset quoted pattern **:14:01** hourly; last quoted
21:14:01Z, this run fired from 22:14:01Z clean): keep a **single
coordinated firing owner**, delayed to the :14:01 reset if the window is
already exhausted — and, per this run's bounded observation, prefer
firing after any live quoted review slot frees. Order: **(0)** recheck
the 95 pending + #258–#278 first (do not re-fire blind; check for late
landings after 23:02:14Z — the 22:14-window fires may still convert);
**(1)** any new-round open PRs whose lane triggers were refused and any
parent-directed fires (e.g. #238 `full review`, docs-stack PRs
#230/#237/#244/#256/#267 and this addendum's PR); **(2)** pending-95
re-fires only if quota remains after (0)–(1) with still 0 reviews on
closed PRs — choice to state in the next addendum (this lane's choice was
again recheck-only). Lane F / the #258 owner owns the N8b pin-strength
fix in the #258 stack (urgent table above); #273 owns N9's close on
merge; held #185 (and #132) stay excluded until the parent lifts the
hold. Expect the free-OSS review quota (1/hr included), not chat, to bind
open-PR reviews; closed-PR triggers consume the same chat allowance
regardless.

## Reproduction

All reads are `gh api` GETs filtered to `user.login == coderabbitai[bot]`:
`repos/smitpatel316/Titer/pulls?state=all` (live states),
`.../pulls/N/reviews`, `.../issues/N/comments`, `.../pulls/N/comments`
(inline findings check), `.../pulls/N` (bodies/heads for the derivation).
Triggers are `gh -R smitpatel316/Titer pr comment N --body "@coderabbitai review"`.
This lane's scripts/logs (on this Mac under `/tmp/`, not committed —
docs-only lane): `cr16b_baseline.py` → `cr16b-baseline.txt` +
`cr16b-baseline.json` (baseline sweep 22:04:45–22:06:05Z, 122 PRs),
`cr16b_comments.py` → `cr16b-comments.txt` (bot/owner comments since
21:03:59Z on the target set), `cr16b_trigger.py` → `cr16b-trigger.log` +
`cr16b-trigger.json` (22:14 window run, paced batches of 5, 14 s
intra-batch, ≥3 min between batch starts, 25 s settle; #258 corrected
manually per-head, see Trigger log), `cr16b_poll.py` → `cr16b-poll.json`
(bounded poll + final 122-PR sweep). Re-running the baseline sweep
re-derives every count above; any bot review on a watched PR with
`submitted_at` after this lane's final sweep is a late landing for the
next addendum to verdict.
