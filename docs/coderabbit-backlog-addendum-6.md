# CodeRabbit backlog addendum 6 — Lane R resume run (Round 16)

Branch `plane16/coderabbit-resume6`, stacked on `plane15/coderabbit-resume5`
([PR #256](https://github.com/smitpatel316/Titer/pull/256) lineage, itself stacked on
`plane14/coderabbit-resume4` [PR #244](https://github.com/smitpatel316/Titer/pull/244),
`plane13/coderabbit-resume3` [PR #237](https://github.com/smitpatel316/Titer/pull/237),
`plane12/coderabbit-resume2` [PR #230](https://github.com/smitpatel316/Titer/pull/230),
`plane11/coderabbit-resume` [PR #222](https://github.com/smitpatel316/Titer/pull/222),
then `plane11/coderabbit-backlog` [PR #216](https://github.com/smitpatel316/Titer/pull/216)).
This addendum records the Round 16 Lane R run: a baseline sweep since addendum
5's final sweep (18:59:32Z) over the 95-PR partition left at Round 15 close
(88 pending + 7 latest-refused + 0 never-triggered, held
[#185](https://github.com/smitpatel316/Titer/pull/185) still excluded) plus
Rounds 14–15 #238–#250, #256, and the Round 16 lane PRs #258–#264, a paced
retrigger in the 20:14:01Z window, a bounded poll, verdicts on any newly
landed reviews, and the consolidated Plane close-out-ready list across all
rounds. No code was changed by this lane except a possible follow-up fix PR
under the zero-overlap rule (see Findings); fix lanes own code fixes
otherwise.
Bases: `origin/main` `63e5e290` (Titer 2.6.2 build 75, re-fetched at lane
start; unchanged through baseline), partition-branch tip
`plane15/coderabbit-resume5` `dfec88f1`. Bot login `coderabbitai[bot]`.
Plane was unavailable on this Mac (verified this session: no Plane CLI, no
`PLANE_*` environment, only MCP server is `titer`); no seq 789–921 texts
were read and no seq↔finding mapping is claimed anywhere below. The filed
source is the [#216 backlog table](coderabbit-backlog-report.md) plus
addenda 2–5; close-out lists are keyed by #216 row (severity#number + source
PR/bot link) for Atlas to apply in Plane.

## Headline outcome

- **Trigger run (20:14:03–20:27:11Z, single firing owner): 24 attempted — 24
  accepted (all silent), 0 refused; queue completed with no refusal
  batch.** This is the first clean full-queue completion in the lineage
  (Rounds 13–15 each stopped at a refusal batch): #238–#250 minus the two
  reviewed-head skips (#238, #245), then the spill 7 (195 first
  acceptance ever), then Round 16 #258–#264 (all six lane fires had been
  chat-refused in the 19:14 window). 24/25 seats used; the held seat was
  not spent on a pending re-fire (choice in Method).
  **Formal reviews landed in this run's poll: 1** — #258 at 20:32:17Z
  (keys N4–N9 below; the first formal review on a watched PR since #231).
  Partition bot reviews remain **0/95 ever** (#258 is a Round 16 PR,
  outside the partition). Lane R's five verdict replies on #258's threads
  each drew a chat-refusal reply (reset **21:14:01 UTC**) — thread
  replies consume chat too (see Findings).

- **Baseline (19:46:44–19:47:01Z): 0 of the 115 checked PRs had a bot
  review landed since addendum 5's final sweep (18:59:32Z); partition
  0/95, Rounds 14–15 0/13, Round 16 0/6 formal reviews.** All six Round
  16 lane triggers were chat-refused in the 19:14 window (first refusal
  19:34:01Z on #258 quoting reset 20:14:01 UTC) after only one accepted
  chat (#256's own trigger, 19:14:06Z) on the checked set; the balance of
  that window sits outside the sweep (bounded gap, as in addenda 4–5).

- **Backlog totals updated for the one landed review:** 422 STILL EXISTS
  (High 6, Med 75, Low 336, +5 new Round-16 keys), 118 ALREADY FIXED,
  3 INVALID/BY-DESIGN, 4 STALE. No follow-up fix PR: every still-real
  finding (N4, N6, N7, N8 urgent; N9 Low backlog; N5 invalid) sits inside
  #258's own diff, so the zero-overlap condition fails by construction —
  Lane F owns the fixes in its stack. Partition trigger state:
  pending 95 / refused 0 / never 0 / held 1 — every partition PR except
  held #185 has now been accepted at least once.

## Method and budgets (stated before firing)

- Baseline first (read-only): live `gh api` sweep at 19:46:44–19:47:01Z over
  the 95 partition PRs + #238–#250 + #256 + Round 16 #258–#264 (115 PRs) —
  pull states, bot reviews, bot issue comments, bot inline comments, owner
  `@coderabbitai` comments. Result below.
- Firing delayed to the live window: the 19:14 window's chat allowance was
  already exhausted when this lane started (Round 16 lane triggers
  chat-refused from 19:34:01Z onward, each quoting reset
  **2026-12-16 20:14:01 UTC** — see Round 16 lane states), so this lane
  fired nothing before the quoted reset and ran as single firing owner from
  20:14:01Z. Batches of 5, ≥11 s between comments, ≥3 min between batch
  starts, 25 s settle + bot-reply check after each batch; stop the whole
  run on the first chat-rate-limit batch and record it verbatim.
  Classifier: only bot comments created at/after each PR's fire time count
  (Lane R3 correction); silence at batch check = accepted pending.
  Check-first immediately before each fire: skip if a formal bot review has
  landed, or if a plain `@coderabbitai review` trigger from this window
  already exists on that PR from another owner (no double-fire).
- Trigger order (Round 16 brief): **(1)** #238–#250 check-first, firing
  only PRs with no landed review output for their current head — #238 and
  #245 skipped with reasons (see walkthrough outcomes; both heads already
  reviewed with no actionable findings, so a plain re-fire is a known
  double-fire; `#238 full review` remains a parent call, as in addendum
  5); **(2)** the spill in addendum-5 order (195, 197, 105, 100, 192, 193,
  194); **(3)** Round 16 PRs whose lane triggers were chat-refused
  (#258–#264 — all six; see lane states). The 88 pending were recheck-only
  (baseline + final sweep), no re-fire attempted — choice stated here as
  required: this window's seats go to (1)–(3) first, and any leftover seat
  is held rather than spent on an arbitrary pending re-fire. Held #185
  excluded throughout; held #132 likewise untouched (not triggered, not in
  queue). Comment body exactly `@coderabbitai review` via
  `gh -R smitpatel316/Titer pr comment`. Note: lane record comments that
  merely mention `@coderabbitai` also draw chat replies/refusals (observed
  on #262–#264) — this lane posts no non-trigger comments during the firing
  window.
- Poll: bounded at 35 minutes over every PR fired this run plus #238/#245
  (watch-only) , ending in a final reviews-only corroboration sweep of the
  full 115-PR checked set. Actual times below.
- Classification markers identical to Lanes R/R2/R3/R4/R15 (`Rate Limit
  Exceeded` = chat limit; `Review limit reached` = free-OSS review limit;
  skip notices).

## Baseline sweep (19:46:44–19:47:01Z)

Bot reviews landed since addendum 5's final sweep (18:59:32Z): **0** across
all 115 checked PRs. Partition bot reviews still **0/95** (pending-88 0,
refused-7 0). Rounds 14–15 #238–#250: 0 formal bot reviews each, 0 bot
inline comments each. Round 16 #258–#264: 0 formal reviews, 0 inline (bot
outputs are PR-open review-limit/skip notices plus chat refusals — see lane
states). #256: still 0 formal reviews, 0 inline; its only bot output since
the cutoff is the 19:00:42Z walkthrough already recorded in addendum 5
(comment 7782263211, before the cutoff in any case).

Chat consumption in the 19:14 window on the 115 checked PRs: #256's own
trigger 19:14:06Z (accepted-pending, addendum 5), then the six Round 16
lane triggers (19:32:24–19:42:29Z), **all six chat-refused** (first refusal
19:34:01Z on #258, quoting reset **20:14:01 UTC**). Refusals had already
begun by 19:34:01Z after only one accepted chat on the checked set, so the
balance of that window's 25/hr allowance was again consumed outside this
sweep's set (owner-wide allowance spans repositories; attribution beyond
the checked PRs is not derivable from PR comments and is stated as bounded
here, same gap as addenda 4–5).

## Round 16 lane triggers (fired by lanes A–F before this lane fired anything)

Pre-check read owner trigger comments + bot replies on #258–#264 at
baseline (19:46:44Z). Every Round 16 PR already carried a lane-fired
trigger, and **every one was chat-refused** (never accepted):

| PR (lane) | lane trigger (UTC) | bot response |
|---|---|---|
| [#258](https://github.com/smitpatel316/Titer/pull/258) (F, docs/pins) | 19:32:24 | PR-open attempt review-limited 19:32:29Z ("Next included review available in 49 minutes" → ~20:21:29Z); **chat-refused** 19:34:01Z, reset **20:14:01 UTC** (verbatim in Refusals) |
| [#259](https://github.com/smitpatel316/Titer/pull/259) (A, graphs) | 19:34:31 | PR-open skip notice 19:34:11Z; **chat-refused** 19:34:36Z, reset 20:14:01 UTC |
| [#261](https://github.com/smitpatel316/Titer/pull/261) (E, bridge) | 19:39:21 | PR-open skip notice 19:39:22Z; **chat-refused** 19:39:25Z, reset 20:14:01 UTC |
| [#262](https://github.com/smitpatel316/Titer/pull/262) (C, flow) | 19:40:04 | PR-open skip notice 19:40:09Z; **chat-refused** 19:40:25Z (to trigger) and again 19:40:42Z (to the lane record comment mentioning the bot) |
| [#263](https://github.com/smitpatel316/Titer/pull/263) (D, ui-dialogs) | 19:40:45 | PR-open skip notice 19:40:48Z; **chat-refused** 19:41:10Z (to trigger) and again 19:41:37Z (to the lane record comment) |
| [#264](https://github.com/smitpatel316/Titer/pull/264) (B, stats) | 19:42:29 | PR-open skip notice 19:42:13Z; **chat-refused** 19:42:34Z (to trigger) and again 19:46:07Z (to the lane record comment) |

All six PRs therefore enter this run's step-(3) re-fire queue (lane triggers
never accepted; no double-fire risk from the lane fires themselves — the
check-first in Method still guards the new window). The free-OSS **review**
limit bound first again (#258's PR-open notice at 19:32:29Z quoting ~20:21:29Z;
skip notices on the other five), then the 25/hr **chat** limit. Sweep-131
#251–#255 and unrelated #257/#260 were not touched by this lane and are
outside its queue.

## #238 walkthrough outcome (rechecked at baseline)

#238 still has **0 formal bot reviews and 0 inline bot comments**. Its only
bot outputs remain: the walkthrough summary
[7775908881](https://github.com/smitpatel316/Titer/pull/238#issuecomment-7775908881)
(2026-12-16T15:22:46Z, "No actionable comments were generated in the recent
review") covering head `a8275e3b` (single commit 15:22:22Z — head unchanged
since), a chat-refusal
[7776260893](https://github.com/smitpatel316/Titer/pull/238#issuecomment-7776260893)
(15:32:46Z, reset 16:14:01 UTC — the Round 14 lane's second attempt), and
the "Already reviewed the last commit" reply
[7780987513](https://github.com/smitpatel316/Titer/pull/238#issuecomment-7780987513)
(18:14:13Z) to this lineage's Round 15 retrigger. No formal review or
inline finding has landed since. A plain `@coderabbitai review` re-fire
would draw the same already-reviewed reply (Round 15 batch 1 proved it), so
#238 is skipped in step (1) with that reason stated; the bot's suggested
`@coderabbitai full review` rerun remains a parent call (addendum 5 left it
open; this lane's queue is plain retriggers only).

#245 is skipped on the same evidence: walkthrough
[7779648842](https://github.com/smitpatel316/Titer/pull/245#issuecomment-7779648842)
(17:26:43Z, "No actionable comments were generated in the recent review")
covers its sole head commit `f01c31f8` (17:26:21Z, before the walkthrough);
0 formal reviews, 0 inline at baseline. (Round 15 likewise did not re-fire
#245.)

## Trigger log (Lane R run, 2026-12-16 UTC)

All 24 `gh pr comment` calls exited 0. Batch order follows the Method
section; "silent" = no new bot reply within the 25 s settle (the
accepted-pending signature — refusal replies, when they come, land in
~5 s). Check-first before each fire re-read that PR's bot reviews and
this-window owner triggers; no PR was skipped by check-first (no review
had landed anywhere, and no lane had re-fired inside the window), so the
only skips are the two stated walkthrough skips (#238, #245).

| batch | step | PRs | fired (UTC) | outcome at batch check |
|---|---|---|---|---|
| 1 | (1) #238–#250 | 239, 240, 241, 242, 243 | 20:14:03–20:15:01 | silent ×5 |
| 2 | (1) #238–#250 | 244, 246, 247, 248, 249 | 20:17:03–20:17:59 | silent ×5 (#244's first accepted trigger ever — its Round 14 lane fire was chat-refused) |
| 3 | (1)+(2) spill | 250, 195, 197, 105, 100 | 20:20:03–20:20:59 | silent ×5 |
| 4 | (2)+(3) spill+R16 | 192, 193, 194, 258, 259 | 20:23:02–20:23:59 | silent ×5 |
| 5 | (3) R16 | 261, 262, 263, 264 | 20:26:03–20:26:44 | silent ×4 |

Batch starts are ≥3 min apart (20:14:03, 20:17:03, 20:20:03, 20:23:02,
20:26:03); intra-batch spacing ~14 s. Run completed 20:27:11Z with **no
refusal batch** — the first clean full-queue completion in this lineage
(Rounds 13–15 each stopped at a refusal batch). 24 of 25 window seats
used by this lane; the held 25th seat was not spent on a pending-88
re-fire (choice stated in Method). Skipped with reasons in
step (1): #238, #245 (reviewed heads — see walkthrough outcomes). Not
attempted: pending-88 (recheck-only; baseline + final sweep). Held,
never triggered this lane: #185 (parent hold); #132 likewise untouched.

Trigger comments: #239
[7784301948](https://github.com/smitpatel316/Titer/pull/239#issuecomment-7784301948),
#240
[7784309486](https://github.com/smitpatel316/Titer/pull/240#issuecomment-7784309486),
#241
[7784316401](https://github.com/smitpatel316/Titer/pull/241#issuecomment-7784316401),
#242
[7784323656](https://github.com/smitpatel316/Titer/pull/242#issuecomment-7784323656),
#243
[7784331278](https://github.com/smitpatel316/Titer/pull/243#issuecomment-7784331278),
#244
[7784394676](https://github.com/smitpatel316/Titer/pull/244#issuecomment-7784394676),
#246
[7784401898](https://github.com/smitpatel316/Titer/pull/246#issuecomment-7784401898),
#247
[7784408772](https://github.com/smitpatel316/Titer/pull/247#issuecomment-7784408772),
#248
[7784415769](https://github.com/smitpatel316/Titer/pull/248#issuecomment-7784415769),
#249
[7784422892](https://github.com/smitpatel316/Titer/pull/249#issuecomment-7784422892),
#250
[7784485393](https://github.com/smitpatel316/Titer/pull/250#issuecomment-7784485393),
#195
[7784492476](https://github.com/smitpatel316/Titer/pull/195#issuecomment-7784492476),
#197
[7784499481](https://github.com/smitpatel316/Titer/pull/197#issuecomment-7784499481),
#105
[7784506472](https://github.com/smitpatel316/Titer/pull/105#issuecomment-7784506472),
#100
[7784513142](https://github.com/smitpatel316/Titer/pull/100#issuecomment-7784513142),
#192
[7784574296](https://github.com/smitpatel316/Titer/pull/192#issuecomment-7784574296),
#193
[7784581325](https://github.com/smitpatel316/Titer/pull/193#issuecomment-7784581325),
#194
[7784588378](https://github.com/smitpatel316/Titer/pull/194#issuecomment-7784588378),
#258
[7784595176](https://github.com/smitpatel316/Titer/pull/258#issuecomment-7784595176),
#259
[7784602145](https://github.com/smitpatel316/Titer/pull/259#issuecomment-7784602145),
#261
[7784663599](https://github.com/smitpatel316/Titer/pull/261#issuecomment-7784663599),
#262
[7784670685](https://github.com/smitpatel316/Titer/pull/262#issuecomment-7784670685),
#263
[7784677683](https://github.com/smitpatel316/Titer/pull/263#issuecomment-7784677683),
#264
[7784684670](https://github.com/smitpatel316/Titer/pull/264#issuecomment-7784684670).

This lane's own addendum PR [#267](https://github.com/smitpatel316/Titer/pull/267)
was triggered once at 21:14:02Z
([7785994315](https://github.com/smitpatel316/Titer/pull/267#issuecomment-7785994315)),
fired deliberately after the 21:14:01Z reset as single owner; no bot reply
within the 25 s settle = accepted-pending. The PR-open auto-review had
already posted a review-limit notice at 21:05:00Z
([7785750351](https://github.com/smitpatel316/Titer/pull/267#issuecomment-7785750351));
#267 still had 0 formal bot reviews and 0 inline bot comments at 21:14:33Z.
Any late landing on #267 belongs to the next addendum by `submitted_at`.

## Refusals, this run (verbatim)

First Round 16 lane refusal (#258 received
[7783200681](https://github.com/smitpatel316/Titer/pull/258#issuecomment-7783200681),
2026-12-16T19:34:01Z; HTML comment markers omitted) — the refusal that
exhausted the 19:14 window for this lane's purposes:

> ### Rate Limit Exceeded
>
> `@smitpatel316` have exceeded the limit for the number of chat messages per hour. Please wait **39 minutes and 59 seconds** before sending another message.
>
> CodeRabbit didn't process this message and won't process it later. Send it again after **2026-12-16 20:14:01 UTC**.
>
> You can send 25 chat messages an hour in repositories owned by `smitpatel316`. The whole allowance comes back at once each hour, and a burst of messages within a few seconds pauses chat for about a minute. [Chat rate limits](https://docs.coderabbit.ai/guide/chat#chat-rate-limits)

The other lane refusals (#259 19:34:36Z, #261 19:39:25Z, #262 19:40:25Z,
#263 19:41:10Z, #264 19:42:34Z, plus the record-comment refusals on
#262/#263/#264) are identical in form, each quoting the same
**2026-12-16 20:14:01 UTC** reset.

This lane's own 20:14-window run drew **no chat refusals** (24/25 seats,
all silent at batch checks — see Trigger log), so there is no own-run
refusal to quote verbatim and no reset from this run. The only refusals
quoted in this addendum are the Round 16 lane refusals above (reset
**2026-12-16 20:14:01 UTC**), which this lane waited out before firing.

## Poll result

Cycles every ~110 s, **20:27:16–21:03:59Z (20 cycles against
the stated 35-minute budget — the budget check runs at cycle start, so
the final cycle and the closing sweep completed past 35 minutes; no
cycle was started after the budget; total elapsed 36m51s)** over the 24
fired PRs plus #238/#245 (26 PRs watched; #238/#245 watch-only). One
formal bot review landed: #258 at 20:32:17Z (first seen in the
20:32:46Z cycle), with 5 inline comments at 20:32:18Z. The five later
#258 hits in cycle output (20:32:56Z ×2, 20:32:58Z ×2, 20:33:00Z) are
not reviews of content: they are the bot's chat-refusal replies to this
lane's five verdict replies on #258's inline threads (empty review
bodies; inline refusals quoting reset **21:14:01 UTC** — see Findings).
No other watched PR produced bot output in the poll. The poll spanned
the free-OSS review slot quoted on #258's PR-open notice (~20:21:29Z)
and the slot #258's own trigger converted at 20:32:17Z ("0 remain after
this review" — next included slot ~21:32Z, after this poll).

Final corroboration sweep (**21:03:59Z**, reviews-only over all 95
partition PRs + #238–#250 + #256 + Round 16 #258–#264 = 115 PRs): hits
only on #258 (the 20:32:17Z formal review + five refusal-reply reviews);
partition hits **0** in both groups (pending-88-origin 0,
spill-7-origin 0); Rounds 14–15 hits **0** (#238–#250); Round 16 hits
**1 of 6** (#258). Any bot review on a watched PR with `submitted_at`
after 21:03:59Z is a late landing for the next addendum (next review
slot ~21:32Z may land on still-pending PRs).

## New findings verdicts

One formal bot review landed this run — the first on any watched PR
since #231 (13:42:47Z, addendum 3): [#258](https://github.com/smitpatel316/Titer/pull/258)
review [6379826791](https://github.com/smitpatel316/Titer/pull/258#pullrequestreview-6379826791)
(COMMENTED, 20:32:17Z, head `cb4ccdb5`) with 5 inline comments
(20:32:18Z) and 2 architecture rows in the review body. It consumed the
hour's included review slot ("0 remain after this review" — next slot
~21:32Z, after this poll ends; any further landing is a late landing for
the next addendum). Every bot comment on every fired PR was read
(inventory at 20:32:33Z and final inventory at poll end over all 24
fired PRs: #258 is the only PR with bot output since 20:14:01Z —
0 reviews/inline/replies on the other 23; #258's later items are the
five refusal replies below, read in full). Verdicts against the reviewed
head `cb4ccdb5` (all seven findings sit in PR258's own 10-file diff, so
the zero-overlap condition for a Lane R follow-up fix PR fails by
construction — **no `plane16/cr-newfindings` PR**; valid items are
tabled urgent/backlog for Lane F, each answered on its original thread):

| key | sev (bot) | location | verdict | evidence |
|---|---|---|---|---|
| N4 | Minor | `qa/prism-11/README.md:5` [4952780594](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952780594) | STILL-REAL | Head promises "re-capture locally to reproduce byte-for-byte" while `one-way-reml.tsv` et al. are uncommitted with no contents/hash recorded. Reply [4952788523](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952788523). **Urgent (Lane F).** |
| N5 | Minor | `qa/prism-11/README.md:45` [4952780609](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952780609) | INVALID (already addressed in head) | Line 45 already states "(repository root; no committed VALIDATION.md exists)" — the requested unavailable-document statement is present. Reply [4952788764](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952788764). |
| N6 | Minor | `anova-twoway-mc.utf8.txt:8` [4952780623](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952780623) | STILL-REAL | Original bytes `3f 92 64 87 6b` decode Mac Roman "?ídák's" (verified locally `[b\"?\\x92d\\x87k's…\"].decode('mac_roman')`); committed copy holds the cp1252 decode "?'d‡k's" and `tests/plane16/f.ts:170,193` pins ‡. **Urgent (Lane F).** Reply [4952789055](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952789055). |
| N7 | Minor (+ Trivial arch-context row, same issue) | `scripts/mac-gate.sh:226` [4952780633](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952780633) | STILL-REAL | Head: `mv … || leg_fail 1` (line ~225) then unconditional `rm -f "$PROOF_BACKUP"`; `leg_fail` only sets FAIL. Failed move still deletes the unresolved backup. **Urgent (Lane F).** Reply [4952789277](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952789277). |
| N8 | Minor | `tests/plane16/f.ts:225` [4952780645](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952780645) | STILL-REAL | Pin asserts only `clear > keep` ordering (lines 220–225), which passes on N7's destructive path. **Urgent (Lane F, with N7).** Reply [4952789523](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952789523). |
| N9 | Trivial (architecture) | `scripts/mac-gate.sh` backup lifecycle (review body) | STILL-REAL (Low) | Timestamped `.prev-` archives accumulate with no cleanup/retention bound; copies hold live discovery data. Backlog Low for Lane F; summary comment [7784869055](https://github.com/smitpatel316/Titer/pull/258#issuecomment-7784869055). |

The bot's five follow-up replies to the verdict replies above
([4952789827](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952789827),
[4952789833](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952789833),
[4952790319](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952790319),
[4952790362](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952790362),
[4952790656](https://github.com/smitpatel316/Titer/pull/258#discussion_r4952790656),
20:32:56–20:33:00Z, empty review bodies) are chat refusals — first
verbatim (#258 received 4952789827, 2026-12-16T20:32:18Z inline):

> ### Rate Limit Exceeded
>
> `@smitpatel316` have exceeded the limit for the number of chat messages per hour. Please wait **41 minutes and 4 seconds** before sending another message.
>
> CodeRabbit didn't process this message and won't process it later. Send it again after **2026-12-16 21:14:01 UTC**.

Replying on a bot inline thread consumes chat even without a mention:
this lane's 24 queue fires plus outside-window consumption exhausted
the 20:14 allowance before the first verdict reply (20:32:51Z). The
verdicts stand on the evidence above regardless — the bot did not
process the replies, and no finding changed on reply. Lane F should
expect the same if it answers these threads before 21:14:01Z.

Severity mapping note: bot Minor/Trivial badges are recorded verbatim;
for the cumulative totals they enter as 4 Minor + 1 Trivial STILL-REAL
(N4, N6, N7, N8, N9) and 1 INVALID (N5) — no forced mapping onto the
#216 High/Med/Low scale. Updated backlog totals: **422 STILL EXISTS**
(High 6, Med 75, Low 336, +5 new), 118 ALREADY FIXED, 3 INVALID/BY-DESIGN
(2 prior + N5), 4 STALE. #231's N1–N3 (addendum 3) remain Lane F/Atlas-owned
and excluded here, untouched. No follow-up fix PR (zero-overlap, above);
no High/Medium-band findings to table beyond the urgent Lane F rows
N4/N6/N7/N8.

## Updated cumulative totals (96-PR trigger set + R14/R15/R16)

| category | count | PRs |
|---|---|---|
| partition review landed after triggering (any run) | 0 | — |
| accepted, still pending (95) | 95 | Round 15 pending-88 (173–178, 179, 180, 181, 182, 183, 184, 186, 187, 189, 190, 191, 196, 198, 203, 209–214, 199, 200, 201, 202, 204, 205, 206, 207, 208, 188, 171, 170, 169, 168, 167, 166, 165, 164, 163, 162, 161, 160, 159, 158, 157, 99, 97, 92, 91, 82, 74, 64, 63, 54, 40, 39, 37, 36, 35, 30, 29, 28, 27, 26, 19, 11, 10, 9, 7, 5, 4, 3, 2, 1, 18, 17, 15, 13, 12, 156, 155, 114) + this run's spill 7 (195, 197, 105, 100, 192, 193, 194 — all accepted silently, first acceptance for 195/197) |
| latest attempt chat-refused, never accepted (0) | 0 | — (spill cleared this run) |
| never triggered in any run (0) | 0 | — |
| held, excluded (parent hold) | 1 | 185 |
| **96-PR trigger-set total** | **96** | |
| Round 14 PRs reviewed (formal) | 0 of 7 | — (#238 walkthrough only; #239–#244 re-fired/first-fired this run, 0 in poll) |
| Round 14 PRs accepted, awaiting bot | 7 of 7 | 238 (already-reviewed reply R15; skipped this run), 239, 240, 241, 242, 243 (re-fired silently 20:14:03–20:15:01Z), 244 (first accepted trigger 20:17:03Z) |
| Round 14 PRs never accepted | 0 of 7 | — (#244 cleared this run) |
| Round 15 PRs reviewed (formal) | 0 of 6 | — (#245 walkthrough summary only) |
| Round 15 PRs accepted, awaiting bot | 6 of 6 | 245 (walkthrough/no-actionable; skipped this run), 246–250 (re-fired silently 20:17:17–20:20:03Z) |
| Round 16 PRs reviewed (formal) | 1 of 6 | #258 (review 6379826791, 20:32:17Z — see Findings; keys N4–N9) |
| Round 16 PRs accepted, awaiting bot | 6 of 6 | 258, 259 (20:23:45–20:23:59Z), 261–264 (20:26:03–20:26:44Z), all silent |

Cross-checks: 95 + 0 + 0 + 1 = 96 ✓. Partition bot reviews = 0/95 checked
(the held #185 unchecked by design) at baseline, poll cycles, and final
sweep ✓ (poll/final-sweep outcomes in the Poll result section). This
run's partition queue was the spill 7: fired 7, accepted 7, refused 0,
not-attempted 0. Latest-refused 7 − 7 accepted = 0 ✓. Every partition PR
except held #185 has now been accepted at least once. Chat-refused unique
partition PRs across all runs remains 20 (unchanged set; no new refusals
this run).

Cross-check target: pending + refused + never + held = 96, with held #185
unchecked by design. Backlog findings totals updated for this run's one landed review
(see Findings): **422 STILL EXISTS** (High 6, Med 75, Low 336, +5 new
Round-16 keys N4/N6/N7/N8 Minor + N9 Trivial), 118 ALREADY FIXED,
3 INVALID/BY-DESIGN (2 prior + N5), 4 STALE. Pre-run totals were the
#216 figures (417/118/2/4). The Plane
close-out derivation below is an overlay on the 417 (dispositions claimed
in #217–#264), not a recount of those verdicts.

## Plane close-out-ready list (consolidated, all rounds — for Atlas)

Derivation (this lane, read-only): the 417 #216 rows were matched against
disposition claims in PR bodies #217–#264 (fixed-here / already-fixed /
remaining / invalid / skipped-style sections, keyed by `High|Med|Low#n`
including range expansion, plus source bot-comment-id keys where lanes
keyed by original thread instead; close-out sections in Round 16 bodies
parsed by CLOSE/CANCEL markers). Latest claim by PR number wins per row
(104 rows carried claims of more than one disposition across rounds;
96 resolve to fixed/already-fixed as their final claim, 5 resolve to
remaining after an earlier fixed/already-fixed claim and are kept OPEN
as conflicts (Low#88, Low#91, Low#104, Low#272, Low#273 — the first three
are fix-at-wiring/cross-lane remainders on their final claim lines), the
rest same-direction repeats). Evidence tiers: merged-PR ancestry
against `origin/main` verified by head-sha for every merged PR;
#228's unmerged head lands via staging merge `c041609e` (verified
ancestor); #225/#227 are closed-not-merged with heads not ancestors —
their already-fixed claims still count as main evidence (re-verified by
the claiming lane), their fixed-here claims are tiered CLOSE-verify.
Sweep-131 #251–#255 bodies were excluded from claims (do-not-touch stack;
their rows are sweep findings, cited by their own lanes). Manual overrides
on parser output, each stated: Low#319 → CLOSE-on-merge (#259 wide
sub-case) with long-format sub-scope CANCEL (row cannot take two buckets);
Low#18 → OPEN (Atlas wiring; a "#261 listed it under a cancel heading"
line explicitly says not cancelled); Low#207 → OPEN held-flagged (code
only on held #132; no cancel proposed while held); Low#272/Low#273 → OPEN
conflict-flagged (#242/#247/#248 already-fixed claims vs #263 remaining —
kept open for Atlas re-verification, not closed on majority vote);
Low#88/Low#91 → OPEN fix-at-wiring (#258/#262: production correct, shared
`tests/checks.ts` fixture patch text is Atlas-owned). Counts: CLOSE-main
187 + CLOSE-verify 3 + CLOSE-on-merge 45 + CANCEL 1 (+1 sub-scope) + OPEN
181 = **417** ✓. High rows: #1/#2/#5 already-fixed via #228, #6 fixed by
merged #219; High#3/#4 (PR123 merge-base/snapshot preservation) carry no
captured claim in any #217–#264 body under these keys and stay OPEN
(verify against #219's preservation work by source link before closing).
OPEN 181 = Low 169 (including held-flagged Low#207) + Med 10 + High 2. Per-lane
extraction spot-checks: #234 fixed=13/already=5 and #240 already=31 match
their body counts exactly; range citations are expanded to rows (lane group-counts such as
#250's "fixed 18" expand to more #216 rows — row expansion is deliberate,
Plane items are per #216 row; #250 contributes 28 CLOSE-main rows as
final claim and 22 CLOSE-on-merge rows).

### CLOSE with evidence on main (187 rows; final claim PR per row)
- PR219: High#6, Med#36, Low#147
- PR220: Med#7, Med#17, Med#18, Med#19, Med#25, Med#26
- PR221: Med#22, Med#34, Med#35
- PR224: Med#1, Med#11, Low#210
- PR225: Med#37, Med#38, Med#39, Med#40, Med#41, Med#42, Med#43, Med#44, Med#62
- PR226: Low#144, Low#145
- PR227: Med#20, Med#21, Med#23, Med#48
- PR228: High#1, High#2, High#5, Med#58, Med#66, Med#68, Med#69, Med#70, Med#71, Med#72, Med#73, Med#74, Med#75
- PR232: Low#131, Low#135, Low#136, Low#137, Low#148, Low#162
- PR234: Low#52, Low#80, Low#101, Low#102, Low#130, Low#218, Low#331, Low#332, Low#333
- PR235: Med#8, Med#9, Med#10, Low#10, Low#47, Low#48, Low#66, Low#67, Low#68, Low#258
- PR236: Low#29, Low#37, Low#38, Low#41, Low#42, Low#87
- PR240: Med#2, Med#6, Med#24, Med#27, Med#31, Med#67, Low#8, Low#28, Low#90, Low#149, Low#150, Low#159, Low#160, Low#166, Low#170, Low#171, Low#172, Low#173, Low#174, Low#175, Low#198, Low#248, Low#278
- PR243: Low#82, Low#220, Low#334
- PR247: Med#5, Med#29, Med#30, Med#33, Low#20, Low#55, Low#274, Low#304, Low#305, Low#306, Low#307, Low#308, Low#309, Low#310, Low#311, Low#312, Low#313, Low#314, Low#315, Low#316, Low#317, Low#318, Low#326, Low#328, Low#329, Low#330, Low#336
- PR250: Med#47, Med#50, Med#52, Med#65, Low#79, Low#94, Low#123, Low#167, Low#176, Low#178, Low#179, Low#180, Low#188, Low#189, Low#197, Low#213, Low#237, Low#238, Low#239, Low#244, Low#245, Low#249, Low#256, Low#257, Low#260, Low#283, Low#303, Low#335
- PR258: Low#1, Low#6, Low#17, Low#26, Low#27, Low#45, Low#72, Low#92, Low#165, Low#231
- PR259: Low#320, Low#321, Low#322, Low#323, Low#324, Low#325, Low#327
- PR261: Low#70
- PR263: Med#32, Med#45, Med#46, Med#51, Med#59, Med#60, Med#64, Low#49, Low#134, Low#143, Low#153, Low#168, Low#235, Low#271
- Tier note: Med#58, Med#71, Med#75 (via PR228) landed by staging merge `c041609e` (verified ancestor of `origin/main`); all other rows via merged PR or an already-fixed claim re-verified by the claiming lane against its base.

### CLOSE-verify (3 rows; Atlas verify landing before closing)
- PR227: Med#28, Med#55, Med#56
Fixed-here claims by #227 (closed, not merged; head `9905abb2` is not an ancestor of main — landing, if any, is by squash/staging under another sha; verify by key/source link before closing). #225's fixed-here rows reached CLOSE-main via #250's later already-fixed re-verification, not via #225 itself.

### CLOSE on merge of the cited open PR (45 rows)
- PR240: Low#56, Low#57, Low#58, Low#59, Low#60, Low#69
- PR241: Low#226, Low#227, Low#228, Low#229, Low#230
- PR243: Low#46, Low#65, Low#212, Low#279, Low#280
- PR250: Med#49, Low#89, Low#106, Low#107, Low#108, Low#109, Low#114, Low#116, Low#117, Low#118, Low#122, Low#190, Low#191, Low#192, Low#194, Low#195, Low#196, Low#204, Low#205, Low#206, Low#243, Low#250
- PR259: Low#319
- PR262: Low#277
- PR264: Med#54, Med#57, Low#105, Low#112, Low#113
Low#319 closes on #259 merge for its wide multi-strand sub-case; its long-format sub-scope is a CANCEL candidate below, after which the row closes fully (#259's own disposition).

### CANCEL with reason (417-table rows)
- Low#71 (source PR57, [r4922062450](https://github.com/smitpatel316/Titer/pull/57#discussion_r4922062450)): tests/equiv/fixture.ts:123,127 y1/y2 from separate jittered() draws | `tests/equiv/fixture.ts:62` — invalid-by-design per #258: Y1-only single-series fits are the equiv lanes' deliberate pinned contract (l1/l2 PARAMS, l0/l2 column pins); replicate encoding would silently change every lane's fit. Fixture header now states the decision (#258).
- Low#319 long-format sub-scope only (see CLOSE-on-merge note): blank-row replicate slot in a single-column long table is indistinguishable from a spacer row; any assignment fabricates replicate identity. Cancel the sub-scope; revisit only on a design decision (#259).

### Cohort rows outside the 417 (close/cancel candidates, #216 verdicts)
- CLOSE (ALREADY FIXED at #216 verification, 118 rows): parser-extracted source links in Appendix C; evidence = cohort verdict row + fixing location on main (bbd22e0d), all predating the 417 table. Atlas matches Plane items by source PR + bot comment id; no seq mapping claimed here.
- CANCEL: PR78 close-tab save-on-close (BY-DESIGN, Low, r4923077340 — now documented intentional in Settings text + confirmation label); Friedman Dunn tie counting (BY-DESIGN do-not-fix, PR127 r4927508446 — standing do-not-fix list).
- CANCEL: PR125 omega total-SS finding (STALE, r4927268639 — no omega symbol in two-way-anova.ts on main; re-derive against multifactor-anova.ts before any future fix).
- HELD (no action proposed): 3 STALE rows on held PR132 (r4936113545, r4936113572, r4936113590 — file absent on main because PR132 is held unmerged) and Low#207 (code under review exists only on held #132). #132/#185 untouched by this lane.
- Standing do-not-fix (no #216 rows; keep closed/out of Plane spend): Friedman Dunn tie, fci/xci [0,0], etaCI typo, pzfx comma-decimal.

### Appendix C — cohort ALREADY FIXED rows (118 rows; first bot comment id per row, by cohort file)
- `cr-verify-p1-55.md` (61 inline-id rows + 5 review-body rows (PR49 arch-2/arch-5 review 6341135409; PR42 review 6339828088; PR51-a/b review 6341145893); #216 count 66): r4852189115, r4852189129, r4852189141, r4852189157, r4852189164, r4852189178, r4852189197, r4852189216, r4852189224, r4852189234, r4852189239, r4861705189, r4861705203, r4900560723, r4900560730, r4907063109, r4908972479, r4908972486, r4908972499, r4908972515, r4909497591, r4920787451, r4921158886, r4921158901, r4921158921, r4921158937, r4921158949, r4921158976, r4921158996, r4921159023, r4921331005, r4921331018, r4921391723, r4921391735, r4921391746, r4921391756, r4921391767, r4921391790, r4921391799, r4921391809, r4921391816, r4921391825, r4921391835, r4921391841, r4921391853, r4921391863, r4922411469, r4921415194, r4921522949, r4921522958, r4921522963, r4921522973, r4921522982, r4921542244, r4921542274, r4921542288, r4921610037, r4921610046, r4921610060, r4921610073, r4921610084
- `cr-verify-p111-165.md` (14 rows; #216 count 14): r4926385962, r4926777550, r4926777567, r4935668946, r4936036020, r4936077716, r4936037067, r4936037079, r4936074235, r4936396405, r4937346880, r4937346939, r4938039597, r4938039603
- `cr-verify-p166-213.md` (0 rows; #216 count 0): 
- `cr-verify-p56-110.md` (38 rows; #216 count 38): r4922062461, r4922062475, r4922231988, r4922308704, r4922308714, r4922308740, r4922308751, r4922548294, r4922680206, r4922691016, r4922740618, r4925578170, r4922840083, r4922840117, r4922840120, r4923000925, r4923369077, r4923094373, r4923094376, r4923094381, r4923157412, r4923123598, r4923123609, r4923123613, r4923225536, r4923225571, r4923225578, r4923689294, r4923689317, r4923457859, r4923602559, r4923701672, r4924568840, r4924568848, r4925450854, r4925769987, r4925809452, r4925836021

## Interpretation (bounded) and next-window guidance

A clean window at last, with the usual shape underneath it: delayed to
the quoted :14:01 reset and run as a single paced owner, the 20:14
window attributed 24/24 silent accepts and completed the full queue for
the first time in this lineage — no refusal batch, spill cleared,
#244's and #195/#197's first acceptances recorded. The binding
constraint for formal reviews remains the free-OSS review quota, not
chat: one included review per hour, taken by #258 at 20:32:17Z (~18
minutes after its 20:23:45Z retrigger, ~11 minutes after the ~20:21:29Z
slot its PR-open notice quoted), with the other 25 watched PRs still
pending at poll end. Two refinements to the standing model: (1) replying
on a bot inline thread consumes chat allowance (five verdict replies
refused at 20:32:51Z onward — budget thread replies inside the window
seat count, or post verdicts after the reset); (2) a fresh-window
single-owner run attributed every seat exactly again, while the
preceding multi-lane window (19:14) burned its allowance unattributably
outside the checked set — refusals began after one accepted chat on the
115 checked PRs. The 19:14 attribution gap is stated openly as in
addenda 4–5; no seat in the 20:14 window is unattributed on the checked
set beyond the ≥1 outside consumption implied by the 20:32:51Z refusal
(24 fired here + 5 replies attempted = 29 attempts against 25 seats
owner-wide).

This lane followed the Round 16 brief's order literally: #238–#250
check-first with the two reviewed-head skips stated (#238, #245), then
the spill 7 in addendum-5 order, then the six Round 16 lane-refused
PRs. Consequence vs addendum 5: the refused/never sets are now empty —
the partition has no queue left except optional pending-95 re-fires,
which this lane declined (recheck-only choice, Method). #238's
`full review` question stays open for the parent (bot-suggested rerun;
two plain retriggers have now drawn "already reviewed" / silence). The
one landed review also reframes the queue's value: open PRs with recent
heads convert when a review slot frees (#258 did, 18 min after firing);
the 95 partition PRs are all closed, and whether closed-PR triggers ever
convert remains unobserved (0/95 across five rounds of windows) — future
seats are better spent on open PRs (Rounds 14–16 stacks, sweep-131 when
its lanes fire) than on partition re-fires, if the parent wants reviews
rather than trigger bookkeeping.

Next window (reset quoted **2026-12-16 21:14:01 UTC**): keep a **single
coordinated firing owner**, delayed to the :14:01 reset if the window is
already exhausted. Order: **(0)** recheck the 95 pending + #238–#264
first (do not re-fire blind; check for late landings — next review slot
~21:32Z may land on still-pending open PRs); **(1)** any new-round open
PRs whose lane triggers were chat-refused and any parent-directed fires
(e.g. #238 `full review`, docs-stack PRs #230/#237/#244/#256 and this
addendum's PR); **(2)** pending-95 re-fires only if quota remains after
(0)–(1) with still 0 reviews on closed PRs — choice to state in the next
addendum (this lane's choice was recheck-only). Lane F owns N4/N6/N7/N8
fixes in the #258 stack (urgent table above) and N9 as Low backlog;
held #185 (and #132) stay excluded until the parent lifts the hold.
Expect the free-OSS review quota (1/hr included), not chat, to bind
open-PR reviews; closed-PR triggers consume the same chat allowance
regardless.

## Reproduction

All reads are `gh api` GETs filtered to `user.login == coderabbitai[bot]`:
`repos/smitpatel316/Titer/pulls?state=all` (live states),
`.../pulls/N/reviews`, `.../issues/N/comments`, `.../pulls/N/comments`
(inline findings check), `.../pulls/N` (bodies/heads for the derivation).
Triggers are `gh -R smitpatel316/Titer pr comment N --body "@coderabbitai review"`.
This lane's scripts/logs (on this Mac under `/tmp/`, not committed —
docs-only lane): `cr16_baseline.py` → `cr16-baseline.txt` +
`cr16-baseline.json` (baseline sweep 19:46:44–19:47:01Z, 115 PRs),
`cr16_trigger.py` → `cr16-trigger.log` + `cr16-trigger.json` (20:14 window
run, paced batches of 5, ≥11 s intra-batch, ≥3 min between batch starts,
25 s settle), `cr16_poll.py` → `cr16-poll.json` (bounded poll + final
115-PR sweep), `cr16_derive2.py` → `cr16-closeout4.json` +
`cr16-buckets-final.json` (close-out derivation; overrides applied in the
derivation section above). Re-running the baseline sweep re-derives every
count above; any bot review on a watched PR with `submitted_at` after this
lane's final sweep is a late landing for the next addendum to verdict.
