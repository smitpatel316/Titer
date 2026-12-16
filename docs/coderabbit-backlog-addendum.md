# CodeRabbit backlog addendum — Lane R resume run (Round 11 Step 5)

Branch `plane11/coderabbit-resume`, stacked on `plane11/coderabbit-backlog`
([PR #216](https://github.com/smitpatel316/Titer/pull/216), itself stacked on
`plane11/coderabbit-inventory`, [PR #215](https://github.com/smitpatel316/Titer/pull/215)).
This addendum records the Lane R trigger-resume run against the 96-PR trigger set
defined in [coderabbit-inventory.md](coderabbit-inventory.md): the 25 Phase-1 pending,
the 5 Phase-1 chat-refused, and the 66 never-triggered (the 17 in PRs 166–213 are a
subset of the 66). No code was changed in this lane; fix lanes own code fixes.
Base for all statements: `origin/main` `bbd22e0d` (Titer 2.5.0 build 72), re-fetched
and unchanged at this lane's close. Bot login `coderabbitai[bot]`.

## Headline outcome

- **Reviews landed after triggering: 0** — in Phase 1 (30 triggers, poll to 07:47Z),
  in Lane R baseline re-check (08:02Z, all 96 targets still 0 bot reviews), in Lane R
  poll (24 cycles, 08:23:33–08:59:28Z), and in a final corroboration sweep (08:59:42Z).
- **Lane R trigger run (08:15:02–08:23:23Z): 30 attempted = 25 accepted + 5 chat-refused.**
  The run stopped on the renewed chat rate limit (verbatim below; reset quoted
  **2026-12-16 09:14:01 UTC**). 65 planned triggers were not attempted (quota stop).
- **All 25 accepted Lane R triggers drew no bot reply at all** within 38–44 minutes
  each (no review, no refusal, no walkthrough) — the same silent pattern as Phase 1.
- **New findings to verify: 0.** No new review landed, so there is nothing new to
  verdict against main and nothing to dedupe against the #216 backlog keys.
  **Backlog totals stand unchanged: 417 STILL EXISTS (High 6, Med 75, Low 336),
  118 ALREADY FIXED, 2 INVALID/BY-DESIGN, 4 STALE** ([coderabbit-backlog-report.md](coderabbit-backlog-report.md)).
- Held PR **#185 was not triggered** in this lane (parent hold; Phase 1 had triggered
  it at 07:22:36Z before the hold — recorded here, not repeated).

## Method and budgets (stated before firing)

- Wait: slept until 08:15:00Z, just after the 08:14:01Z chat-quota reset quoted on
  #199–#203 in Phase 1. No triggers were fired before the reset.
- Baseline first (read-only): live `gh api` sweep of all 96 targets at 08:02Z
  (pull states + bot reviews + bot issue comments). Result: 0 PRs had gained a bot
  review or comment since Phase 1's 07:47Z poll end, so every Lane R trigger below
  was fired against a verified still-unreviewed PR.
- Trigger order (open value first, inventory resume order for the tail):
  pending-open (11) → refused-open (1: #203) → never-open (6: #209–#214) →
  pending-merged (13) → refused-merged (4) → never-rest (60, inventory resume order:
  #204, #205, #206, #207, #208, #188, #171, …, #1). Held #185 excluded.
  Comment body exactly `@coderabbitai review` via `gh pr comment`.
- Pace: 11 s between comments, batches of 5 with a 20 s settle plus a bot-reply check
  of the batch; stop the whole run on the first chat-rate-limit reply and record it
  verbatim. Attempt cap 30 (25/hr quota + refused-batch overshoot).
- Poll: every ~90 s for a stated 35-minute budget over all 30 attempted PRs
  (new bot review vs baseline, or bot reply newer than that PR's trigger), stopping
  early only if every PR reached a terminal state. It did not; budget exhausted.
- Classification markers identical to Lane A (`Rate Limit Exceeded` = chat limit;
  `rate limited by coderabbit.ai` / `Review limit reached` = review limit;
  `walkthrough_start`, skip, failure as in the inventory).

## Trigger log (Lane R run, 2026-12-16 UTC)

| PR | group | live state (08:02Z baseline) | triggered (UTC) | trigger comment | outcome |
|---|---|---|---|---|---|
| [174](https://github.com/smitpatel316/Titer/pull/174) | pending-open | open | 2026-12-16T08:15:02Z | [comment](https://github.com/smitpatel316/Titer/pull/174#issuecomment-7763797912) | pending — no bot reply at poll end |
| [175](https://github.com/smitpatel316/Titer/pull/175) | pending-open | open | 2026-12-16T08:15:14Z | [comment](https://github.com/smitpatel316/Titer/pull/175#issuecomment-7763803129) | pending — no bot reply at poll end |
| [177](https://github.com/smitpatel316/Titer/pull/177) | pending-open | open | 2026-12-16T08:15:27Z | [comment](https://github.com/smitpatel316/Titer/pull/177#issuecomment-7763808065) | pending — no bot reply at poll end |
| [178](https://github.com/smitpatel316/Titer/pull/178) | pending-open | open | 2026-12-16T08:15:39Z | [comment](https://github.com/smitpatel316/Titer/pull/178#issuecomment-7763813090) | pending — no bot reply at poll end |
| [180](https://github.com/smitpatel316/Titer/pull/180) | pending-open | open | 2026-12-16T08:15:52Z | [comment](https://github.com/smitpatel316/Titer/pull/180#issuecomment-7763817967) | pending — no bot reply at poll end |
| [181](https://github.com/smitpatel316/Titer/pull/181) | pending-open | open | 2026-12-16T08:16:27Z | [comment](https://github.com/smitpatel316/Titer/pull/181#issuecomment-7763831880) | pending — no bot reply at poll end |
| [182](https://github.com/smitpatel316/Titer/pull/182) | pending-open | open | 2026-12-16T08:16:40Z | [comment](https://github.com/smitpatel316/Titer/pull/182#issuecomment-7763836917) | pending — no bot reply at poll end |
| [184](https://github.com/smitpatel316/Titer/pull/184) | pending-open | open | 2026-12-16T08:16:53Z | [comment](https://github.com/smitpatel316/Titer/pull/184#issuecomment-7763841747) | pending — no bot reply at poll end |
| [186](https://github.com/smitpatel316/Titer/pull/186) | pending-open | open | 2026-12-16T08:17:06Z | [comment](https://github.com/smitpatel316/Titer/pull/186#issuecomment-7763846667) | pending — no bot reply at poll end |
| [189](https://github.com/smitpatel316/Titer/pull/189) | pending-open | open | 2026-12-16T08:17:19Z | [comment](https://github.com/smitpatel316/Titer/pull/189#issuecomment-7763851575) | pending — no bot reply at poll end |
| [196](https://github.com/smitpatel316/Titer/pull/196) | pending-open | open | 2026-12-16T08:17:54Z | [comment](https://github.com/smitpatel316/Titer/pull/196#issuecomment-7763865027) | pending — no bot reply at poll end |
| [203](https://github.com/smitpatel316/Titer/pull/203) | refused-open | open | 2026-12-16T08:18:08Z | [comment](https://github.com/smitpatel316/Titer/pull/203#issuecomment-7763870136) | pending — no bot reply at poll end |
| [209](https://github.com/smitpatel316/Titer/pull/209) | never-open | open | 2026-12-16T08:18:20Z | [comment](https://github.com/smitpatel316/Titer/pull/209#issuecomment-7763875059) | pending — no bot reply at poll end |
| [210](https://github.com/smitpatel316/Titer/pull/210) | never-open | open | 2026-12-16T08:18:33Z | [comment](https://github.com/smitpatel316/Titer/pull/210#issuecomment-7763879769) | pending — no bot reply at poll end |
| [211](https://github.com/smitpatel316/Titer/pull/211) | never-open | open | 2026-12-16T08:18:46Z | [comment](https://github.com/smitpatel316/Titer/pull/211#issuecomment-7763884735) | pending — no bot reply at poll end |
| [212](https://github.com/smitpatel316/Titer/pull/212) | never-open | open | 2026-12-16T08:19:20Z | [comment](https://github.com/smitpatel316/Titer/pull/212#issuecomment-7763897679) | pending — no bot reply at poll end |
| [213](https://github.com/smitpatel316/Titer/pull/213) | never-open | open | 2026-12-16T08:19:33Z | [comment](https://github.com/smitpatel316/Titer/pull/213#issuecomment-7763902507) | pending — no bot reply at poll end |
| [214](https://github.com/smitpatel316/Titer/pull/214) | never-open | open | 2026-12-16T08:19:45Z | [comment](https://github.com/smitpatel316/Titer/pull/214#issuecomment-7763907287) | pending — no bot reply at poll end |
| [173](https://github.com/smitpatel316/Titer/pull/173) | pending-merged | merged | 2026-12-16T08:19:58Z | [comment](https://github.com/smitpatel316/Titer/pull/173#issuecomment-7763912065) | pending — no bot reply at poll end |
| [176](https://github.com/smitpatel316/Titer/pull/176) | pending-merged | merged | 2026-12-16T08:20:10Z | [comment](https://github.com/smitpatel316/Titer/pull/176#issuecomment-7763916799) | pending — no bot reply at poll end |
| [179](https://github.com/smitpatel316/Titer/pull/179) | pending-merged | merged | 2026-12-16T08:20:45Z | [comment](https://github.com/smitpatel316/Titer/pull/179#issuecomment-7763929766) | pending — no bot reply at poll end |
| [183](https://github.com/smitpatel316/Titer/pull/183) | pending-merged | merged | 2026-12-16T08:20:57Z | [comment](https://github.com/smitpatel316/Titer/pull/183#issuecomment-7763934626) | pending — no bot reply at poll end |
| [187](https://github.com/smitpatel316/Titer/pull/187) | pending-merged | merged | 2026-12-16T08:21:10Z | [comment](https://github.com/smitpatel316/Titer/pull/187#issuecomment-7763939532) | pending — no bot reply at poll end |
| [190](https://github.com/smitpatel316/Titer/pull/190) | pending-merged | merged | 2026-12-16T08:21:22Z | [comment](https://github.com/smitpatel316/Titer/pull/190#issuecomment-7763944272) | pending — no bot reply at poll end |
| [191](https://github.com/smitpatel316/Titer/pull/191) | pending-merged | merged | 2026-12-16T08:21:35Z | [comment](https://github.com/smitpatel316/Titer/pull/191#issuecomment-7763949108) | pending — no bot reply at poll end |
| [192](https://github.com/smitpatel316/Titer/pull/192) | pending-merged | merged | 2026-12-16T08:22:09Z | [comment](https://github.com/smitpatel316/Titer/pull/192#issuecomment-7763962252) | refused — chat rate limit ([reply](https://github.com/smitpatel316/Titer/pull/192#issuecomment-7763964052)) |
| [193](https://github.com/smitpatel316/Titer/pull/193) | pending-merged | merged | 2026-12-16T08:22:22Z | [comment](https://github.com/smitpatel316/Titer/pull/193#issuecomment-7763967229) | refused — chat rate limit ([reply](https://github.com/smitpatel316/Titer/pull/193#issuecomment-7763968903)) |
| [194](https://github.com/smitpatel316/Titer/pull/194) | pending-merged | merged | 2026-12-16T08:22:35Z | [comment](https://github.com/smitpatel316/Titer/pull/194#issuecomment-7763972047) | refused — chat rate limit ([reply](https://github.com/smitpatel316/Titer/pull/194#issuecomment-7763973708)) |
| [195](https://github.com/smitpatel316/Titer/pull/195) | pending-merged | merged | 2026-12-16T08:22:47Z | [comment](https://github.com/smitpatel316/Titer/pull/195#issuecomment-7763976901) | refused — chat rate limit ([reply](https://github.com/smitpatel316/Titer/pull/195#issuecomment-7763978701)) |
| [197](https://github.com/smitpatel316/Titer/pull/197) | pending-merged | merged | 2026-12-16T08:23:00Z | [comment](https://github.com/smitpatel316/Titer/pull/197#issuecomment-7763982210) | refused — chat rate limit ([reply](https://github.com/smitpatel316/Titer/pull/197#issuecomment-7763983916)) |

All 30 `gh pr comment` calls exited 0. Batch checks after attempts 5/10/15/20/25 found no
bot reply on any batch PR; the check after attempt 30 found chat-limit replies on all five
PRs of the last batch (#192, #193, #194, #195, #197) and the run stopped. Exactly the first
25 triggers were processed and the next five refused, corroborating the quoted 25/hr
whole-allowance hourly reset in a second independent window.

Not attempted (quota stop), in planned order: 198, 199, 200, 201, 202, 204, 205, 206, 207,
208, 188, 171, 170, 169, 168, 167, 166, 165, 164, 163, 162, 161, 160, 159, 158, 157, 156,
155, 114, 105, 100, 99, 97, 92, 91, 82, 74, 64, 63, 54, 40, 39, 37, 36, 35, 30, 29, 28, 27,
26, 19, 18, 17, 15, 13, 12, 11, 10, 9, 7, 5, 4, 3, 2, 1 (65 PRs). Held, never triggered
this lane: #185 (parent hold).

Poll result (24 cycles, 08:23:33–08:59:28Z): every cycle read `pending ×25,
refused_chat ×5` — no accepted trigger ever gained a bot review or bot reply.
Final corroboration sweep (08:59:42Z, same 30 PRs): 0 bot reviews everywhere; the only
changes vs the 08:02Z baseline are the five chat-refusal comments above. Each accepted
PR's latest bot comment is still its pre-trigger notice (00:32–07:28Z).

## Refusals (verbatim, Lane R window)

Last refused trigger #197 received ([7763983916](https://github.com/smitpatel316/Titer/pull/197#issuecomment-7763983916),
2026-12-16T08:23:05Z; HTML comment markers omitted):

> ### Rate Limit Exceeded
>
> `@smitpatel316` have exceeded the limit for the number of chat messages per hour. Please wait **50 minutes and 55 seconds** before sending another message.
>
> CodeRabbit didn't process this message and won't process it later. Send it again after **2026-12-16 09:14:01 UTC**.
>
> You can send 25 chat messages an hour in repositories owned by `smitpatel316`. The whole allowance comes back at once each hour, and a burst of messages within a few seconds pauses chat for about a minute. [Chat rate limits](https://docs.coderabbit.ai/guide/chat#chat-rate-limits)

Same body on #192 ([7763964052](https://github.com/smitpatel316/Titer/pull/192#issuecomment-7763964052), 08:22:15Z),
#193 ([7763968903](https://github.com/smitpatel316/Titer/pull/193#issuecomment-7763968903), 08:22:27Z),
#194 ([7763973708](https://github.com/smitpatel316/Titer/pull/194#issuecomment-7763973708), 08:22:39Z),
#195 ([7763978701](https://github.com/smitpatel316/Titer/pull/195#issuecomment-7763978701), 08:22:52Z)
— all "Send it again after **2026-12-16 09:14:01 UTC**", 25 chat messages/hour, waits
decreasing ~12 s per reply in step with the trigger pace.

## Merged-PR trigger behavior (first observation)

Phase 1 left this unobserved (#185 held aside, its 13 pending PRs merged mid-poll).
Lane R fired triggers on merged PRs within quota: #173, #176, #179, #183, #187, #190,
#191 were **accepted as chat messages** (attempts 19–25, no merged-specific refusal),
and #192–#195, #197 were refused only by the hourly chat quota (verbatim above — a
quota refusal, not a merged-PR refusal). No accepted trigger — merged or open —
produced any bot reply in-window, so whether CodeRabbit would ever post a review on a
merged PR remains unobserved; what is now observed is that it does **not** refuse
merged-PR triggers on sight, and that they consume the same 25/hr chat allowance
(they occupied slots 19–25 of this window). Do not read this as "merged PRs get
reviewed" — zero reviews landed anywhere in this run.

## New findings verdict table

None. Zero bot reviews landed in this lane (poll + final sweep), so there are zero new
inline or review-body findings to verdict STILL/FIXED/INVALID/STALE against
`origin/main` `bbd22e0d`, and no new dedupe keys to add to or merge into the #216
backlog. The 25 accepted-but-pending PRs (18 re-triggered Phase-1 pending, #203, and
#209–#214) were never in the 545 verified findings — #209–#214 and #203 had no bot
review before this lane — so if their reviews land in a later window, their findings
enter as **new** backlog keys in a future addendum, not as merges. Backlog totals
therefore stand exactly as in [coderabbit-backlog-report.md](coderabbit-backlog-report.md):
417 STILL EXISTS (High 6, Med 75, Low 336), 118 FIXED, 2 INVALID/BY-DESIGN, 4 STALE.

## Updated cumulative totals (96-PR trigger set, both runs)

Categories partition the 96 by each PR's latest trigger state:

| category | count | PRs |
|---|---|---|
| review landed after triggering | 0 | — |
| accepted, still pending (latest trigger Lane R, no bot reply) | 25 | 173, 174, 175, 176, 177, 178, 179, 180, 181, 182, 183, 184, 186, 187, 189, 190, 191, 196, 203, 209, 210, 211, 212, 213, 214 |
| pending since Phase 1, not re-attempted (quota stop before #198) | 1 | 198 |
| latest attempt chat-refused, never accepted | 9 | 192, 193, 194, 195, 197 (Lane R), 199, 200, 201, 202 (Phase 1) |
| never triggered in either run | 60 | 204, 205, 206, 207, 208, 188, 171, 170, …, 2, 1 (inventory resume order) |
| held, excluded this lane (parent hold) | 1 | 185 |
| **total** | **96** | |

Cross-checks: 50 accepted trigger comments across both runs (25 + 25) on 32 unique PRs
including held #185 (18 PRs accepted in both runs; #203 and #209–#214 accepted first in
Lane R; #185, #192–#195, #197, #198 accepted only in Phase 1). Zero of those 50 drew a
bot reply within its poll window (Phase 1: ~20–30 min per PR; Lane R: 38–44 min).
Chat-refused unique PRs across runs: 10 (#192–#195, #197, #199–#203); #203 has since
been accepted (Lane R) and sits in the pending row above.

## Interpretation (bounded) and next-window guidance

Observed twice now: chat quota accepts 25 triggers/hour, then refuses verbatim; but
accepted triggers produce **no reply at all** — not even a review-limit notice — while
almost every pre-trigger bot notice on #173–#198 is a review-limit notice citing
free-OSS review exhaustion ("You've used all free OSS reviews for now…"; exceptions in
the final sweep: #173 walkthrough-no-actionable, #178 failure). Inference, labeled as such: the binding
constraint on landed reviews is the separate review quota, and chat triggers accepted
without review capacity are silently dropped rather than queued with a notice. This
lane cannot distinguish "dropped" from "queued beyond 44 minutes"; either way, no
review capacity was consumed observably in two windows.

Next window (chat reset quoted 2026-12-16 09:14:01 UTC): **re-check the 25 pending
before firing anything** — do not burn the hourly 25 re-triggering PRs whose Lane R
trigger may still be queued. Fire not-yet-accepted PRs first, in this order:
#198 (Phase-1 pending, never re-triggered), #199–#202 (Phase-1 refused), #192–#195
and #197 (Lane R refused), then the 60 never-triggered in inventory resume order
(#204, #205, #206, #207, #208, #188, #171, …, #1). Held #185 stays excluded until the
parent lifts the hold. Even at full chat quota that is ≥3 more hourly windows for
chat alone (65 PRs + retries), and review quota may still bind regardless — poll a
single accepted open PR (e.g. #209) for landing before spending a whole window.

## Reproduction

All reads are `gh api` GETs filtered to `user.login == coderabbitai[bot]`:
`repos/smitpatel316/Titer/pulls?state=all` (live states),
`.../pulls/N/reviews` (bot reviews), `.../issues/N/comments` (bot comments, classified
by the markers above). Triggers are `gh pr comment N --body "@coderabbitai review"`.
This lane's scripts and raw logs (kept on this Mac under `/tmp/`, not committed —
docs-only lane): `cr_laneR_baseline.py` → `cr-laneR-baseline.json` (08:02Z, 96 PRs),
`cr_laneR_trigger.py` → `cr-laneR-triggers.jsonl` (30 attempts, stop record),
`cr_laneR_poll.py` → `cr-laneR-poll.json` (24 cycles), `cr_laneR_final.py` →
`cr-laneR-final.json` (08:59:42Z corroboration), `cr_laneR_tables.py` (trigger table
above). Re-running the baseline + final sweeps at any later time re-derives every
count in this addendum; any bot review with `submitted_at` after 2026-12-16T08:59:42Z
on a PR above is a late landing for the next addendum to verdict.


