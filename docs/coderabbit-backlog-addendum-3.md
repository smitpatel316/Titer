# CodeRabbit backlog addendum 3 — Lane R3 resume run (Round 13)

Branch `plane13/coderabbit-resume3`, stacked on `plane12/coderabbit-resume2`
([PR #230](https://github.com/smitpatel316/Titer/pull/230) lineage, itself stacked on
`plane11/coderabbit-resume` [PR #222](https://github.com/smitpatel316/Titer/pull/222),
then `plane11/coderabbit-backlog` [PR #216](https://github.com/smitpatel316/Titer/pull/216)).
This addendum records the Round 13 Lane R run: a baseline sweep of the partition
left over from Lane R2 (64 not-attempted: refused 199–202 never retried + the
60 never-triggered, held
[#185](https://github.com/smitpatel316/Titer/pull/185) still excluded, plus the
26 Lane R pending rechecked read-only), the Round 13 PRs' trigger state, a paced
trigger attempt in the 14:14:01Z window, a bounded poll, and verdicts on the one
landed Round 13 review ([#231](https://github.com/smitpatel316/Titer/pull/231)).
No code was changed in this lane; fix lanes own code fixes.
Bases: `origin/main` `6458ce43` (Titer 2.6.1 build 74), partition-branch tip
`plane12/coderabbit-resume2` `0e989be7`. Bot login `coderabbitai[bot]`.

## Headline outcome

- **Trigger run (14:14:34–14:22:35Z, single firing owner): 30 attempted — 25
  accepted silently, 5 chat-refused; run stopped at the first genuine
  refusal batch.** The 25 silent accepts exactly consume the 25/hr chat
  allowance; the next batch (156, 155, 114, 105, 100) drew refusals quoting
  **2026-12-16 15:14:01 UTC** and the run stopped there. 34 partition PRs
  were not attempted (never-60 tail #99…#1). Trigger log below; the run's
  first five fires needed a classifier correction (stale-reply false stop,
  recorded openly in the log). Reviews landed in this run's poll:
  **Reviews landed in this run's poll: 0 new** (17 cycles, 14:22:44–14:59:16Z,
  every cycle identical; final sweep 14:59:23–15:00:16Z corroborates).
  The only Round 13 review that has ever landed remains
  #231's (13:42:47Z): **3 Minor findings, all still-real on the #231 head,
  all deferred to Lane F by the Low-to-backlog rule** (table below).

- **Baseline (13:47:55Z): 0 of the 95 checked partition PRs (refused-9 +
  pending-26 + never-60) had ever received a bot review; landed since Lane
  R2's final sweep (11:39:43Z): 0.** Every partition PR is closed; none is
  open, so the open-first ordering still has nothing to put first.
- **Round 13 PRs: all seven already lane-triggered before this lane fired
  anything — this lane fired none of them.** #231–#236 were triggered by
  their owning lanes at 13:29–13:46Z in the 13:14 window; one review landed
  (#231, 13:42:47Z, 3 Minor findings, verdict-tabled below). The rest drew
  a review-limit notice (#232) or chat refusals quoting reset
  **2026-12-16 14:14:01 UTC** (#233–#236). #230's earlier fires were likewise
  chat-refused (11:40Z, reset 12:14:01 UTC). Per the do-not-double-trigger
  rule and the fire-not-yet-accepted-first ordering, this lane spent its
  single-owner window on the partition, not on re-firing Round 13 PRs.
- **Backlog totals stand unchanged:** 417 STILL EXISTS (High 6, Med 75, Low 336),
  118 ALREADY FIXED, 2 INVALID/BY-DESIGN, 4 STALE
  ([coderabbit-backlog-report.md](coderabbit-backlog-report.md)). The #231
  findings are PR-branch findings (the flawed ownership-transfer code is
  #231's own change, absent on `origin/main`) owned by Lane F, listed for the
  parent, not merged into the #216 keys — same handling as the #229 findings
  in addendum 2.

## Method and budgets (stated before firing)

- Baseline first (read-only): live `gh api` sweep at 13:47:55Z over the 9
  refused + 26 pending + 60 never-triggered + Round 13 #230–#236 — pull
  states, bot reviews, bot issue comments, owner trigger comments. Result
  above: zero partition bot reviews; #231 the only Round 13 review.
- Trigger order (partition first, per addendum-2 guidance and the Round 13
  brief): refused-never-retried #199, #200, #201, #202, then the 60
  never-triggered in inventory resume order (#204, #205, #206, #207, #208,
  #188, #171, …, #1). The 26 pending were recheck-only (no re-fire). Cap 30
  attempts, batches of 5, ≥11 s between comments, 25 s settle + bot-reply
  check after each batch; stop the whole run on the first chat-rate-limit
  batch and record it verbatim. Fire only in the live window: the 13:14
  window's chat allowance was already exhausted by the Round 13 lanes'
  13:43–13:46Z refusals (below), so firing ran at the quoted reset,
  14:14:01Z, with this lane as single firing owner. Comment body exactly
  `@coderabbitai review` via `gh -R smitpatel316/Titer pr comment`.
- Round 13 pre-check (read-only, before any firing): owner trigger comments
  and bot responses on #230–#236 (table below). Fired only on PRs missing a
  lane trigger — there were none.
- Poll: bounded at 35 minutes over every PR triggered this run plus
  #230–#236 bot reviews, ending in a final read-only corroboration sweep of
  the partition. Actual times below.
- Classification markers identical to Lanes R/R2 (`Rate Limit Exceeded` =
  chat limit; `Review limit reached` = free-OSS review limit; skip notices).

## Round 13 PRs: lane triggers already fired (this lane fired none)

Pre-check read owner `@coderabbitai review` comments + bot replies on all
seven. Every PR already carried lane-fired triggers; per the
do-not-double-trigger rule this lane fired **none** of the seven and records
their state instead. All times 2026-12-16 UTC, baseline 13:47:55Z.

| PR (branch) | lane trigger comments (UTC) | bot response at baseline | Lane R3 action |
|---|---|---|---|
| [231](https://github.com/smitpatel316/Titer/pull/231) (plane13/telemetry-e2e) | 13:29:54 | walkthrough_start 13:29:57Z; **review landed 13:42:47Z** (3 Minor findings, table below) | none — already reviewed; do not re-trigger |
| [232](https://github.com/smitpatel316/Titer/pull/232) (plane13/cr-ui-a11y) | 13:41:14 | review-limit notice 13:40:51Z on the PR-open auto-review ("Next included review available in 48 minutes" → ~14:28:51Z) | none — already triggered |
| [233](https://github.com/smitpatel316/Titer/pull/233) (plane13/crash750-xwindow) | 13:42:56, 13:43:16 | review-limit notice 13:42:55Z; chat-refused 13:43:22Z (reset **14:14:01 UTC**, verbatim below) | none — already triggered (refused; next window re-fire candidate) |
| [234](https://github.com/smitpatel316/Titer/pull/234) (plane13/cr-graphs-export) | 13:43:36 | skip notice 13:43:00Z; chat-refused 13:43:42Z (reset **14:14:01 UTC**) | none — already triggered (refused) |
| [235](https://github.com/smitpatel316/Titer/pull/235) (plane13/cr-stats-store) | 13:44:36, 13:46:38 | skip notice 13:43:53Z; chat-refused 13:44:41Z and 13:46:43Z (reset **14:14:01 UTC**) | none — already triggered (twice refused) |
| [236](https://github.com/smitpatel316/Titer/pull/236) (plane13/cr-flow-files) | 13:45:32 | skip notice 13:45:14Z; chat-refused 13:45:40Z (reset **14:14:01 UTC**) | none — already triggered (refused) |
| [230](https://github.com/smitpatel316/Titer/pull/230) (plane12/coderabbit-resume2, stacked) | 11:39:57, 11:42:29 | skip notice 11:40:03Z (non-default base); chat-refused 11:40:22Z and 11:42:33Z (reset 12:14:01 UTC) | none — R12 docs PR, not re-fired |

Bot reviews at baseline: #231 **1** (the 13:42:47Z findings review
`6372361879`, commit `fe76d3d1`); #230, #232–#236 **0** each. Note the two
distinct quotas binding in the same minutes: the free-OSS **review** limit
exhausted by 13:40:51Z (#232's notice; #231's review consumed the last slot,
landing 13:42:47Z), and the 25/hr **chat** limit exhausted by 13:43:22Z
(#233's refusal). An accepted chat trigger therefore still needs review
quota to land a review; the review allowance's next slot was quoted as
~14:28:51Z (48 minutes from 13:40:51Z).

## Refusals (verbatim, Round 13 lanes' 13:14 window)

First refused Round 13 trigger #233 received
([7772743999](https://github.com/smitpatel316/Titer/pull/233#issuecomment-7772743999),
2026-12-16T13:43:22Z; HTML comment markers omitted):

> ### Rate Limit Exceeded
>
> `@smitpatel316` have exceeded the limit for the number of chat messages per hour. Please wait **30 minutes and 38 seconds** before sending another message.
>
> CodeRabbit didn't process this message and won't process it later. Send it again after **2026-12-16 14:14:01 UTC**.
>
> You can send 25 chat messages an hour in repositories owned by `smitpatel316`. The whole allowance comes back at once each hour, and a burst of messages within a few seconds pauses chat for about a minute. [Chat rate limits](https://docs.coderabbit.ai/guide/chat#chat-rate-limits)

Corroborating refusals in the same window: #234 at 13:43:42Z ("30 minutes and
17 seconds", same 14:14:01 reset), #235 at 13:44:41Z ("29 minutes and 19
seconds") and again 13:46:43Z ("27 minutes and 16 seconds"), #236 at
13:45:40Z ("28 minutes and 22 seconds") — one window, one quoted reset:
**2026-12-16 14:14:01 UTC**. The window boundary is hourly at :14:01
(12:14:01 in Lane R2; 14:14:01 now).

## Trigger log (Lane R3 run, 2026-12-16 UTC)

All 30 `gh pr comment` calls exited 0. Batch order follows the Method
section; "silent" = no new bot reply within the 25 s settle (the Lane R/R2
accepted-pending signature — refusal replies, when they come, land in ~5 s).

| batch | PRs | fired (UTC) | outcome at batch check |
|---|---|---|---|
| 1 | 199, 200, 201, 202, 204 | 14:14:34–14:15:24 | silent ×5 (see classifier note) |
| 2 | 205, 206, 207, 208, 188 | 14:16:04–14:16:54 | silent ×5 |
| 3 | 171, 170, 169, 168, 167 | 14:17:23–14:18:11 | silent ×5 |
| 4 | 166, 165, 164, 163, 162 | 14:18:40–14:19:31 | silent ×5 |
| 5 | 161, 160, 159, 158, 157 | 14:19:59–14:20:49 | silent ×5 |
| 6 | 156, 155, 114, 105, 100 | 14:21:18–14:22:07 | **chat-refused ×5 (new replies 14:21:24–14:22:13Z, reset 15:14:01 UTC) — run stopped** |

Trigger comments: #199
[7773673126](https://github.com/smitpatel316/Titer/pull/199#issuecomment-7773673126),
#200
[7773680403](https://github.com/smitpatel316/Titer/pull/200#issuecomment-7773680403),
#201
[7773687925](https://github.com/smitpatel316/Titer/pull/201#issuecomment-7773687925),
#202
[7773695122](https://github.com/smitpatel316/Titer/pull/202#issuecomment-7773695122),
#204
[7773702499](https://github.com/smitpatel316/Titer/pull/204#issuecomment-7773702499),
#205
[7773725620](https://github.com/smitpatel316/Titer/pull/205#issuecomment-7773725620),
#206
[7773732705](https://github.com/smitpatel316/Titer/pull/206#issuecomment-7773732705),
#207
[7773739739](https://github.com/smitpatel316/Titer/pull/207#issuecomment-7773739739),
#208
[7773746704](https://github.com/smitpatel316/Titer/pull/208#issuecomment-7773746704),
#188
[7773753513](https://github.com/smitpatel316/Titer/pull/188#issuecomment-7773753513),
#171
[7773769495](https://github.com/smitpatel316/Titer/pull/171#issuecomment-7773769495),
#170
[7773776494](https://github.com/smitpatel316/Titer/pull/170#issuecomment-7773776494),
#169
[7773783115](https://github.com/smitpatel316/Titer/pull/169#issuecomment-7773783115),
#168
[7773790055](https://github.com/smitpatel316/Titer/pull/168#issuecomment-7773790055),
#167
[7773797019](https://github.com/smitpatel316/Titer/pull/167#issuecomment-7773797019),
#166
[7773812908](https://github.com/smitpatel316/Titer/pull/166#issuecomment-7773812908),
#165
[7773819983](https://github.com/smitpatel316/Titer/pull/165#issuecomment-7773819983),
#164
[7773827309](https://github.com/smitpatel316/Titer/pull/164#issuecomment-7773827309),
#163
[7773835062](https://github.com/smitpatel316/Titer/pull/163#issuecomment-7773835062),
#162
[7773842826](https://github.com/smitpatel316/Titer/pull/162#issuecomment-7773842826),
#161
[7773859981](https://github.com/smitpatel316/Titer/pull/161#issuecomment-7773859981),
#160
[7773867580](https://github.com/smitpatel316/Titer/pull/160#issuecomment-7773867580),
#159
[7773875731](https://github.com/smitpatel316/Titer/pull/159#issuecomment-7773875731),
#158
[7773883553](https://github.com/smitpatel316/Titer/pull/158#issuecomment-7773883553),
#157
[7773891790](https://github.com/smitpatel316/Titer/pull/157#issuecomment-7773891790),
#156
[7773911327](https://github.com/smitpatel316/Titer/pull/156#issuecomment-7773911327)
(refused
[7773915137](https://github.com/smitpatel316/Titer/pull/156#issuecomment-7773915137)),
#155
[7773919824](https://github.com/smitpatel316/Titer/pull/155#issuecomment-7773919824)
(refused
[7773924126](https://github.com/smitpatel316/Titer/pull/155#issuecomment-7773924126)),
#114
[7773928497](https://github.com/smitpatel316/Titer/pull/114#issuecomment-7773928497)
(refused
[7773932702](https://github.com/smitpatel316/Titer/pull/114#issuecomment-7773932702)),
#105
[7773937224](https://github.com/smitpatel316/Titer/pull/105#issuecomment-7773937224)
(refused
[7773941437](https://github.com/smitpatel316/Titer/pull/105#issuecomment-7773941437)),
#100
[7773943601](https://github.com/smitpatel316/Titer/pull/100#issuecomment-7773943601)
(refused
[7773947149](https://github.com/smitpatel316/Titer/pull/100#issuecomment-7773947149)).

**Classifier correction (recorded openly).** The first script version
classified each batch by the *newest existing* bot comment, so after batch 1
fired silently it read the ancient 06:16Z/07:27Z refusals still on those PRs
and stopped the run at 14:15:53Z. The stop was false — no new refusal had
arrived — so the run resumed at #205 with a corrected classifier (only bot
comments created at/after each PR's fire time count; silence = accepted
pending). No PR was double-fired: batch 1's five fires stand as the attempts.
The corrected run then produced the clean 25-silent / 5-refused split above,
which corroborates the correction: exactly the 25/hr allowance accepted,
the 26th–30th messages refused with a genuine new reply each.

Not attempted (quota stop), in planned order: 99, 97, 92, 91, 82, 74, 64,
63, 54, 40, 39, 37, 36, 35, 30, 29, 28, 27, 26, 19, 18, 17, 15, 13, 12, 11,
10, 9, 7, 5, 4, 3, 2, 1 — **34 PRs**. Held, never triggered this lane: #185
(parent hold). The 26 Lane R pending PRs were rechecked at baseline only
(0 reviews) and not re-fired, per the brief.

## Refusals, this run (verbatim)

First refused trigger #156 received
([7773915137](https://github.com/smitpatel316/Titer/pull/156#issuecomment-7773915137),
2026-12-16T14:21:24Z; HTML comment markers omitted):

> ### Rate Limit Exceeded
>
> `@smitpatel316` have exceeded the limit for the number of chat messages per hour. Please wait **52 minutes and 36 seconds** before sending another message.
>
> CodeRabbit didn't process this message and won't process it later. Send it again after **2026-12-16 15:14:01 UTC**.
>
> You can send 25 chat messages an hour in repositories owned by `smitpatel316`. The whole allowance comes back at once each hour, and a burst of messages within a few seconds pauses chat for about a minute. [Chat rate limits](https://docs.coderabbit.ai/guide/chat#chat-rate-limits)

The other four batch-6 refusals (#155 14:21:37Z, #114 14:21:49Z, #105
14:22:04Z, #100 14:22:13Z) are identical in form, each quoting the same
**2026-12-16 15:14:01 UTC** reset. Two independent windows corroborate the
hourly :14:01 boundary this round (13:14 window above; 14:14 window here).

## Poll result

17 cycles every ~90 s, **14:22:44–14:59:16Z (36m32s against the stated
35-minute budget; the last cycle overran by one interval)** over the 25
accepted + 5 refused partition PRs fired this run plus #230–#236. Every
cycle read the same state: bot reviews 0 on all 30 fired PRs and on
#230/#232–#236, 1 on #231 (the known 13:42:47Z review) — **0 new reviews
landed**. The only new bot comments seen all poll were the five known
batch-6 chat refusals (14:21:24–14:22:13Z, recorded on cycle 1). The poll
spanned the free-OSS review slot quoted on #232 (~14:28:51Z) without any
accepted trigger converting to a review.

Final corroboration sweep (**14:59:23–15:00:16Z**, reviews-only over all
95 partition PRs + #230–#236): partition hits **0** in all three groups
(refused-9 0, pending-26 0, never-60 0); Round 13 hits **1** (#231's known
review). Any bot review on a partition PR with `submitted_at` after
15:00:16Z is a late landing for the next addendum.

## New findings verdicts — #231 review (the only landed Round 13 review)

Verification method: each anchored snippet read at the PR head
`origin/plane13/telemetry-e2e` `fe76d3d1` (the reviewed commit) and at
current `origin/main` `6458ce43`. All three findings are **Minor**; per the
Round 13 lane rules Lows always go to the backlog table, and the anchored
files are inside #231's own diff, so this lane fixes nothing here —
disposition belongs to Lane F / the parent. New keys N1–N3 assigned in this
addendum's table (continuing the not-in-#216 series; no #216 key touched).

| key | finding (severity) | verdict | evidence |
|---|---|---|---|
| N1 | [Confirm queue write succeeded before clearing counters (Minor, inline)](https://github.com/smitpatel316/Titer/pull/231#discussion_r4946798471) | **STILL-REAL on #231 head; absent on main** | Head `telemetry-schema.ts:782` `enqueueTelemetryPayload` calls void `saveTelemetryQueueState` (`:754`, swallows quota errors) and returns `true` unconditionally; head `telemetry-flush.ts:68` gates `resetUsageAfterSuccessfulSend()` (`:73`) on that `true`, so a failed queue write still deletes the accumulator with no queued replacement. On main `6458ce43`, `telemetry-flush.ts:63` enqueues with no reset at enqueue (reset only after a successful send), so the flaw is introduced by #231's ownership transfer. Owner: Lane F. |
| N2 | [Queued day holds only copy; position-based delete can remove wrong day (Minor, architecture)](https://github.com/smitpatel316/Titer/pull/231#discussion_r4946798471) | **STILL-REAL on #231 head; absent on main** | Head `telemetry-schema.ts:838` `deleteTelemetryQueueItem(index)` splices by position (`:842`); #231 resets the accumulator at enqueue (`telemetry-flush.ts:73`), so a stale-index delete after an older POST succeeds destroys the queued usage day's only counts. On main the accumulator survives until send, so the same wrong-row delete stays rebuildable. Owner: Lane F. |
| N3 | [Draining past rejected entries extends startup-snapshot authority past opt-out (Minor, architecture)](https://github.com/smitpatel316/Titer/pull/231#discussion_r4946798471) | **STILL-REAL on #231 head (conditional); absent on main** | Head `telemetry-flush.ts:78` snapshots the queue after the single consent check (`:54-55`) and the `invalid-payload` branch (`:84-90`) drops-and-continues, so a later usage day can POST from the snapshot after the user opts out mid-flush. On main the drain breaks on the first non-send outcome (no drop-and-continue). Conditional on a stored invalid entry + working transport. Owner: Lane F. |

Count: 3 findings (0 Major, 3 Minor) — **3 still-real on the #231 head, all
Minor, all deferred to Lane F by the Low-to-backlog rule; 0 on `origin/main`.**
The inline thread link above is the one inline comment; the two architecture
findings ride in the review body (`6372361879`).

## Updated cumulative totals (96-PR trigger set + Round 13 seven)

| category | count | PRs |
|---|---|---|
| partition review landed after triggering (any run) | 0 | — |
| accepted, still pending (Lane R 26 + this run 25) | 51 | 173–178, 179, 180, 181, 182, 183, 184, 186, 187, 189, 190, 191, 196, 198, 203, 209–214, 199, 200, 201, 202, 204, 205, 206, 207, 208, 188, 171, 170, 169, 168, 167, 166, 165, 164, 163, 162, 161, 160, 159, 158, 157 |
| latest attempt chat-refused, never accepted | 10 | 192, 193, 194, 195, 197 (Lane R2 refusals stand; not retried this run), 156, 155, 114, 105, 100 (refused this run) |
| never triggered in any run | 34 | 99, 97, 92, 91, 82, 74, 64, 63, 54, 40, 39, 37, 36, 35, 30, 29, 28, 27, 26, 19, 18, 17, 15, 13, 12, 11, 10, 9, 7, 5, 4, 3, 2, 1 |
| held, excluded (parent hold) | 1 | 185 |
| **96-PR trigger-set total** | **96** | |
| Round 13 PRs reviewed | 1 of 7 | 231 (13:42:47Z; 3 Minor findings, all still-real on head, Lane F's) |
| Round 13 PRs lane-triggered, awaiting bot | 5 of 7 | 232 (review-limit notice), 233–236 (chat-refused 13:14 window) |

Cross-checks: 51 + 10 + 34 + 1 = 96 ✓. Partition bot reviews = 0/95 checked
(the held #185 unchecked by design) at baseline and at final sweep ✓.
This run moved 30 PRs: accepted-silent 25 = #199–#202 (4 formerly refused)
+ #204–#208, #188, #171–#157 (21 formerly never-triggered); chat-refused
5 = #156, #155, #114, #105, #100 (formerly never-triggered).
Never-triggered 60 − 21 − 5 = 34 ✓. Chat-refused unique PRs across all
runs now 15 (192–195, 197, 199–202, 203, 156, 155, 114, 105, 100; of
those, #199–#202 and #203 were later accepted).

## Interpretation (bounded) and next-window guidance

Fourth consecutive window, same shape: chat accepts 25/hr owner-wide,
then refuses verbatim with an hourly :14:01 reset; accepted triggers draw
**no reply at all** meanwhile (this run: 25/25 silent at batch checks, 0
reviews in a 36-minute poll spanning the quoted review-quota slot). The
two windows this round corroborate each other (13:14 window refused the
Round 13 lanes at 13:43–13:46Z quoting 14:14:01; this lane's single-owner
14:14 run accepted exactly 25 then refused quoting 15:14:01 — the clean
25/5 split is the strongest evidence yet that the allowance is exactly 25
and that silent = accepted). The only landed reviews in two rounds remain
#229 (Lane R-era history) and #231 (13:42:47Z, fired 13:29:54Z in a window
whose review quota had a slot). Silence is still not proof of
acceptance-forever-pending; late landings remain possible and belong to
the next addendum by `submitted_at`.

Next window (reset quoted **2026-12-16 15:14:01 UTC**): keep a **single
coordinated firing owner** — this run's clean split came from firing alone
in the window. Order: re-check the 51 pending + #232–#236 first (do not
re-fire blind; check for late landings and for the review-quota state),
then fire the 34 never-triggered tail in resume order (99, 97, 92, …, 1),
then the 10 latest-refused retries (156, 155, 114, 105, 100, 192–195, 197),
then Round 13 refused re-fires (#233–#236) if seats remain. Expect the
free-OSS review quota, not chat, to bind open-PR reviews (cf. #232's
"48 minutes" notice); partition PRs are all closed, and merged/closed-PR
triggers consume the same chat allowance, so budget ≥2 windows for the
34-tail. Held #185 stays excluded until the parent lifts the hold.

No in-round fix branch this run: the only landed Round 13 review (#231)
carried 3 Minor findings, and the Round 13 rules send Lows to the backlog
table; the anchored files are also inside #231's own diff, so the
no-overlap condition for a lane-R fix branch fails regardless. Keys N1–N3
above are the urgent-next-lane items for Lane F (exact scope: propagate
`saveTelemetryQueueState`'s write outcome through
`enqueueTelemetryPayload` and gate the accumulator reset on confirmed
persistence, `src/lib/telemetry-schema.ts:754/782` +
`src/lib/telemetry-flush.ts:68-73`).

## Reproduction

All reads are `gh api` GETs filtered to `user.login == coderabbitai[bot]`:
`repos/smitpatel316/Titer/pulls?state=all` (live states),
`.../pulls/N/reviews`, `.../issues/N/comments`. Triggers are
`gh -R smitpatel316/Titer pr comment N --body "@coderabbitai review"`.
This lane's scripts/logs (on this Mac under `/tmp/`, not committed — docs-only
lane): `cr13_baseline.py` → `cr13-baseline.txt` (13:47:55Z),
`cr13_never.py` → `cr13-never.txt` (never-60 + Round 13 bot replies),
`cr13_detail.py` → `cr13-231.txt` (verbatim refusals + raw #231 review),
`cr13_trigger.py` + `cr13_trigger2.py` → `cr13-trigger.log`,
`cr13-trigger2.log`, `cr-r13-triggers.json` (30 attempts, stop record),
`cr13_poll.py` → `cr13-poll.log`, `cr-r13-poll.json` (17 cycles),
`cr13_final.py` → `cr13-final.txt` (final sweep). Re-running the baseline sweep
re-derives every count above; any bot review on a partition PR with
`submitted_at` after this lane's final sweep is a late landing for the next
addendum to verdict.
