# CodeRabbit backlog addendum 2 — Lane R2 resume run (Round 12)

Branch `plane12/coderabbit-resume2`, stacked on `plane11/coderabbit-resume`
([PR #222](https://github.com/smitpatel316/Titer/pull/222) lineage, itself stacked on
`plane11/coderabbit-backlog` [PR #216](https://github.com/smitpatel316/Titer/pull/216)).
This addendum records the Round 12 Lane R2 run: a baseline sweep of the 69-PR
partition left over from Lane R (9 chat-refused + 60 never-triggered in
[coderabbit-backlog-addendum.md](coderabbit-backlog-addendum.md); held
[#185](https://github.com/smitpatel316/Titer/pull/185) still excluded), a paced
trigger attempt, a bounded poll, and the trigger/review state of the seven new
Round 12 PRs ([#223](https://github.com/smitpatel316/Titer/pull/223)–[#229](https://github.com/smitpatel316/Titer/pull/229)).
No code was changed in this lane; fix lanes own code fixes.
Bases: `origin/main` `e50c808d` (Titer 2.6.0 build 73 — the #209–#222 drain had
landed at this lane's start, fetch-confirmed), partition-branch tip
`plane11/coderabbit-resume` `7660cb54`. Bot login `coderabbitai[bot]`.

## Headline outcome

- **Baseline (11:26:49Z): 0 of the 69 partition PRs — and 0 of the 26 Lane R
  pending PRs — had ever received a bot review.** Landed-since-Lane-R (after the
  Lane R final sweep 08:59:42Z): **0**. All 95 are now closed (merged in the
  2.6.0 drain or closed earlier); none is open, so the open-first ordering had
  no open PRs to put first.
- **Trigger run (11:27:24–11:28:47Z): 5 attempted, 5 chat-refused, run stopped
  at the first batch check.** The 11:14:01Z hourly window's chat allowance was
  already exhausted before this lane fired anything: Lane 0/A–F agents fired
  their own Round 12 triggers at 11:15–11:22Z and the window died by 11:22Z
  ([#225](https://github.com/smitpatel316/Titer/pull/225) refusal, verbatim below).
  This lane's first batch drew five refusals quoting
  **2026-12-16 12:14:01 UTC** and the run stopped immediately, per instructions.
  64 partition PRs were not attempted in this run.
- **Reviews landed in this run's poll: 0 new** on the Round 12 PRs (poll section
  below). The only Round 12 review that has ever landed is on
  [#229](https://github.com/smitpatel316/Titer/pull/229) (10:32:30Z, before this
  lane started), verdict-tabled below: **8 of its 9 findings already addressed
  by Lane F's own post-review commit `93ad5022`; 1 still exists on its head,
  deferred by this round's pin-wiring rule.**
- **Round 12 PR triggers: none missing, none fired by this lane.** Every one of
  #223–#229 already carried lane-fired `@coderabbitai review` comments with bot
  responses (skip / refusal / walkthrough+review) at baseline, so per the
  do-not-double-trigger rule this lane fired none of them. Table below.
- **Backlog totals stand unchanged:** 417 STILL EXISTS (High 6, Med 75, Low 336),
  118 ALREADY FIXED, 2 INVALID/BY-DESIGN, 4 STALE
  ([coderabbit-backlog-report.md](coderabbit-backlog-report.md)). No partition
  review landed, so no new findings entered the backlog; the #229 findings are
  PR-branch findings (code not on `origin/main`) owned by Lane F, listed for the
  parent, not merged into the #216 keys.
- Held PR **#185 was not triggered** (hold stands).

## Method and budgets (stated before firing)

- Baseline first (read-only): live `gh api` sweep at 11:26:49Z over the 9
  refused + 60 never-triggered + 26 pending (25 Lane R accepted + #198) + 7 Round
  12 PRs — pull states, bot reviews, bot issue comments. Result above: zero bot
  reviews anywhere except #229.
- Trigger order: refused-9 first in Lane R order (#192, #193, #194, #195, #197,
  #199, #200, #201, #202), then the 60 never-triggered in inventory resume
  order. All 69 are closed, so there was no open tail to prioritize. Cap 30
  attempts, batches of 5, ~11 s between comments, 20 s settle + bot-reply check
  after each batch; stop the whole run on the first chat-rate-limit batch and
  record it verbatim. Comment body exactly `@coderabbitai review` via
  `gh -R smitpatel316/Titer pr comment`.
- Round 12 pre-check (read-only, before any firing): owner trigger comments and
  bot responses on #223–#229 (table below). Fired only on PRs missing a lane
  trigger — there were none.
- Poll: 8 cycles every ~75 s (budget stated up front; the quota stop above meant
  shortening the Lane R-style 35-minute poll was expected) over #223–#229 bot
  reviews + bot comments newer than the 11:14:01Z reset, plus a final
  read-only corroboration sweep of the 69 partition PRs. Actual times below.
- Classification markers identical to Lane R (`Rate Limit Exceeded` = chat limit;
  `rate limited by coderabbit.ai` / review-limit notices; walkthrough/skip).

## Trigger log (Lane R2 run, 2026-12-16 UTC)

| PR | group | live state (11:26:49Z baseline) | triggered (UTC) | trigger comment | outcome |
|---|---|---|---|---|---|
| [192](https://github.com/smitpatel316/Titer/pull/192) | refused | closed | 2026-12-16T11:27:24Z | [comment](https://github.com/smitpatel316/Titer/pull/192#issuecomment-7768998553) | refused — chat rate limit ([reply](https://github.com/smitpatel316/Titer/pull/192#issuecomment-7769000324)) |
| [193](https://github.com/smitpatel316/Titer/pull/193) | refused | closed | 2026-12-16T11:27:36Z | [comment](https://github.com/smitpatel316/Titer/pull/193#issuecomment-7769003390) | refused — chat rate limit (batch check 11:28:47Z) |
| [194](https://github.com/smitpatel316/Titer/pull/194) | refused | closed | 2026-12-16T11:27:48Z | [comment](https://github.com/smitpatel316/Titer/pull/194#issuecomment-7769008255) | refused — chat rate limit (batch check 11:28:47Z) |
| [195](https://github.com/smitpatel316/Titer/pull/195) | refused | closed | 2026-12-16T11:28:00Z | [comment](https://github.com/smitpatel316/Titer/pull/195#issuecomment-7769013178) | refused — chat rate limit (batch check 11:28:47Z) |
| [197](https://github.com/smitpatel316/Titer/pull/197) | refused | closed | 2026-12-16T11:28:13Z | [comment](https://github.com/smitpatel316/Titer/pull/197#issuecomment-7769018147) | refused — chat rate limit (batch check 11:28:47Z) |

All 5 `gh pr comment` calls exited 0. The batch check at 11:28:47Z found a
chat-limit reply on all five PRs; the run stopped there. No further partition
trigger was attempted in this run.

Not attempted (quota stop), in planned order: 199, 200, 201, 202 (refused
rest), then the 60 never-triggered (204, 205, 206, 207, 208, 188, 171, 170, …,
2, 1) — **64 PRs**. Held, never triggered this lane: #185 (parent hold).

## Refusals (verbatim, Lane R2 window)

First refused trigger #192 received ([7769000324](https://github.com/smitpatel316/Titer/pull/192#issuecomment-7769000324),
2026-12-16T11:27:29Z; HTML comment markers omitted):

> ### Rate Limit Exceeded
>
> `@smitpatel316` have exceeded the limit for the number of chat messages per hour. Please wait **46 minutes and 31 seconds** before sending another message.
>
> CodeRabbit didn't process this message and won't process it later. Send it again after **2026-12-16 12:14:01 UTC**.
>
> You can send 25 chat messages an hour in repositories owned by `smitpatel316`. The whole allowance comes back at once each hour, and a burst of messages within a few seconds pauses chat for about a minute. [Chat rate limits](https://docs.coderabbit.ai/guide/chat#chat-rate-limits)

Corroborating refusal earlier in the same window, on
[#225](https://github.com/smitpatel316/Titer/pull/225)
([7768866971](https://github.com/smitpatel316/Titer/pull/225#issuecomment-7768866971),
2026-12-16T11:22:08Z, replying to Lane A's 11:22:03Z trigger): identical body,
"Please wait **51 minutes and 52 seconds**", "Send it again after
**2026-12-16 12:14:01 UTC**". Two independent refusals, one quoted reset:
**2026-12-16 12:14:01 UTC**. The window boundary is hourly at :14:01 (08:14:01,
09:14:01 in Lane R; 11:14:01 on #223 at 11:12:52Z; 12:14:01 now).

## Why the 11:14 window was already dead at 11:27Z (observed)

Round 12 lanes re-fired their own PRs in the new window before this lane
started: #225 at 11:15:17Z, #223 at 11:16:51Z, #227 at 11:18:06Z, #224 at
11:19:00Z, #226 at 11:19:24Z, #228 at 11:20:18Z (owner trigger comments, table
below). #225's second fire at 11:22:03Z drew the 12:14:01Z refusal above, so
the 25-message allowance was gone by 11:22Z — eight minutes into the window,
on at most ~7 visible Round 12 fires. This lane cannot account for the rest of
the spend from GitHub-visible comments (other agents/users on the same owner
allowance are indistinguishable here); what is observed is only the boundary:
accepted-silently fires at 11:15–11:20Z, refused at 11:22:03Z, refused again
for this lane at 11:27:24–11:28:13Z. Next window needs a single firing owner
(see guidance below) or the partition will keep losing the first minutes.

## Round 12 PRs: lane triggers already fired (this lane fired none)

Pre-check read owner `@coderabbitai review` comments + bot replies on all
seven. Every PR already had lane-fired triggers; per the do-not-double-trigger
rule this lane fired **none** of the seven and records their state instead.

| PR (branch) | lane trigger comments (UTC) | bot response at 11:26:49Z baseline | Lane R2 action |
|---|---|---|---|
| [223](https://github.com/smitpatel316/Titer/pull/223) (crash750-dialogs) | 09:21:14, 11:12:44, 11:16:51 | review-limit notice 09:21:17Z; chat-refused 11:12:52Z (reset **11:14:01 UTC**); 11:16:51 fire unreplied at baseline | none — already triggered |
| [224](https://github.com/smitpatel316/Titer/pull/224) (cr-low-d) | 09:33:11, 10:25:36, 11:19:00 | chat-refused 09:33:16Z; later fires unreplied at baseline | none — already triggered |
| [225](https://github.com/smitpatel316/Titer/pull/225) (cr-low-a) | 09:25:13, 11:15:17, 11:22:03 | skip-review notice 09:24:50Z; chat-refused 09:25:19Z and 11:22:08Z (reset **12:14:01 UTC**) | none — already triggered (twice refused) |
| [226](https://github.com/smitpatel316/Titer/pull/226) (cr-low-e) | 09:34:32, 10:25:10, 11:19:24 | chat-refused 09:34:38Z; later fires unreplied at baseline | none — already triggered |
| [227](https://github.com/smitpatel316/Titer/pull/227) (cr-low-b) | 09:38:11, 11:18:06 | only the 09:34:07Z review-limit auto-notice; both lane fires unreplied at baseline (accepted-silently or dropped) | none — already triggered |
| [228](https://github.com/smitpatel316/Titer/pull/228) (cr-low-c) | 09:40:17, 10:25:44, 11:20:18 | chat-refused 09:40:22Z + 09:40:49Z; later fire unreplied at baseline | none — already triggered |
| [229](https://github.com/smitpatel316/Titer/pull/229) (cr-low-f) | 10:22:03 | walkthrough_start 09:41:25Z; **review landed 10:32:30Z** (9 inline findings, table below) | none — already reviewed; do not re-trigger |

Bot reviews at baseline: #223–#228 **0** each; #229 **10** (the 10:32:30Z
findings review `6369317822` plus nine 10:42:48–10:42:58Z bot reviews that are
chat-rate-limit replies — reset **2026-12-16 11:14:01 UTC** — to Lane F's
fix-prompt replies on its own findings threads, not new findings).

## Poll result

8 cycles every ~75 s, **11:29:07–11:38:43Z (9m36s of the ~11-minute stated
budget; shortened from Lane R's 35 minutes because the trigger run stopped on
quota with zero accepted partition triggers)**. Every cycle read the same
state: bot reviews #223 0, #224 0, #225 0, #226 0, #227 0, #228 0, #229 10 —
**0 new reviews landed** on any Round 12 PR, and the only post-reset bot reply
seen was #225's known 11:22:08Z chat refusal. The lanes' 11:15–11:20Z fires on
#223/#224/#226/#227/#228 remained unreplied for the whole poll (18–24 minutes
each at poll end).

Final corroboration sweep (**11:39:43Z**, reviews-only over all 95 partition
PRs + fresh #223–#229 review/comment counts): partition hits **0** in all three
groups (refused 0/9, never 0/60, pending 0/26); Round 12 counts identical to
baseline (no new bot comment on any of #223–#229 since 11:26:49Z). Any bot
review on a partition PR with `submitted_at` after 11:39:43Z is a late landing
for the next addendum.

## New findings verdicts — #229 review (the only landed Round 12 review)

Verification method: each anchored snippet read at the PR's current head
`origin/plane12/cr-low-f` `93ad5022`, plus Lane F's post-review commit
`93ad5022` ("address CodeRabbit review on #229", 8 files) diffed against the
reviewed commit `e3a85002`. Against current `origin/main` (`e50c808d`) the
anchored helper code is Lane F's branch code — none of it is on main — so
these verdicts are **on-#229-head** verdicts; disposition belongs to Lane F /
the parent, and none of the nine joins the #216 backlog as a still-exists key.

| finding (severity) | verdict at #229 head `93ad5022` | evidence |
|---|---|---|
| [cells_returned stale after row reduction (Minor)](https://github.com/smitpatel316/Titer/pull/229#discussion_r4944368750) | ADDRESSED by Lane F | reduction loop recomputes `cells_kept` from retained rows and re-inserts `rows_returned`/`cells_returned` every pass (`ai_chat_tools.rs:668-687`) |
| [truncation note can push payload over cap (Minor)](https://github.com/smitpatel316/Titer/pull/229#discussion_r4944368772) | ADDRESSED by Lane F | completed payload incl. final metadata is serialized and measured; rows keep dropping until it fits (`ai_chat_tools.rs:716-725`) |
| [$TIMESTEP lookup exact-case only (Major)](https://github.com/smitpatel316/Titer/pull/229#discussion_r4944368783) | ADDRESSED by Lane F | fallback now resolves via `lookup`/`parse_timestep` — case-insensitive, space-padded (`flow.rs:2055-2069`) |
| [scaled Time unchecked (inf/0) (Minor)](https://github.com/smitpatel316/Titer/pull/229#discussion_r4944368795) | ADDRESSED by Lane F | scaling guarded: finite-nonzero tick becoming non-finite/zero keeps raw ticks + warning (`flow.rs` diff in `93ad5022`) |
| [activity aggregate cap breaks JSON lines (Minor)](https://github.com/smitpatel316/Titer/pull/229#discussion_r4944368807) | ADDRESSED by Lane F | `activity_payload` drops whole oldest lines to fit instead of mid-line cuts (`mcp/readers.rs:625+`, CR-on-#229 comment) |
| [compressed responses not decoded (Minor)](https://github.com/smitpatel316/Titer/pull/229#discussion_r4944368823) | ADDRESSED by Lane F | reqwest gains `gzip`/`brotli`/`deflate` features (`src-tauri/Cargo.toml` diff in `93ad5022`) |
| [redirect body read before broker follows (Minor)](https://github.com/smitpatel316/Titer/pull/229#discussion_r4944368835) | ADDRESSED by Lane F | redirect hop returns status+Location without reading body (`plugin_fetch.rs:153-166`) |
| [losing apply's download orphaned (Minor)](https://github.com/smitpatel316/Titer/pull/229#discussion_r4944368848) | ADDRESSED by Lane F | loser removes own staging + reclaim unless winner-armed download dir (`updater.rs:985-994`) |
| [tests/plane12/f.ts unregistered, seq551 breaks (Major)](https://github.com/smitpatel316/Titer/pull/229#discussion_r4944368856) | **STILL EXISTS on #229 head — deferred by design this round** | `plane12` grep count 0 in head `package.json` and head `tests/checks.ts` (also 0 on main: no lane has wired yet). Round 12 hard rules forbid editing shared `tests/checks.ts` from lane branches and defer wiring; integration/Atlas owns the coordinated registration. Lane F to confirm at merge time. |

Count: 9 findings (2 Major, 7 Minor) — **8 addressed by the owning lane's
post-review commit, 1 still exists on the PR head (deferred wiring)**. This
lane changed no #229 code, per lane ownership.

## Updated cumulative totals (96-PR trigger set + Round 12 seven)

| category | count | PRs |
|---|---|---|
| partition review landed after triggering (either run) | 0 | — |
| accepted, still pending since Lane R (Phase-1 #198 incl.) | 26 | 173–178, 179, 180, 181, 182, 183, 184, 186, 187, 189, 190, 191, 196, 198, 203, 209–214 |
| latest attempt chat-refused, never accepted | 9 | 192, 193, 194, 195, 197 (re-refused this run), 199, 200, 201, 202 |
| never triggered in any run | 60 | 204, 205, 206, 207, 208, 188, 171, 170, …, 2, 1 (inventory resume order) |
| held, excluded (parent hold) | 1 | 185 |
| **96-PR trigger-set total** | **96** | |
| Round 12 PRs reviewed | 1 of 7 | 229 (10:32:30Z; 8/9 findings addressed, 1 deferred) |
| Round 12 PRs lane-triggered, awaiting bot | 6 of 7 | 223–228 (fires unreplied/refused at baseline; poll below) |

Cross-checks: partition bot reviews = 0/96 at baseline and at final sweep;
partition PRs open = 0 (all closed by 11:26:49Z). This run attempted 5 triggers
(all refused), so no partition PR changed category: the 9 refused are the same
9, the 60 never-triggered are the same 60. Chat-refused unique PRs across all
runs unchanged at 10 (#192–#195, #197, #199–#203; #203 later accepted).

## Interpretation (bounded) and next-window guidance

Third consecutive window confirms the pattern: chat accepts ≤25/hr owner-wide,
then refuses verbatim with an hourly :14:01 reset; accepted triggers still
usually draw **no reply at all** (Lane R: 25/25 silent; this run had no
accepted partition trigger to test, but #227's two lane fires and the
11:15–11:20Z Round 12 fires were likewise unreplied at baseline). The one
counter-example remains #229, whose lane fired at 10:22:03Z in the 10:14
window and got a full review by 10:32:30Z — so landed reviews are possible
when review quota exists; silence is not proof of acceptance-forever-pending.

Next window (reset quoted **2026-12-16 12:14:01 UTC**): fire with a **single
coordinated owner** — this run shows parallel lane re-fires burned the
11:14 window by 11:22Z before the partition lane started. Order: re-check
#223–#228's 11:15–11:20Z fires first (do not re-fire blind), then the 64
remaining partition PRs in Lane R order (199–202, then 192–197 retries, then
the 60 never-triggered). All partition PRs are closed; merged-PR triggers
consume the same chat allowance (Lane R observation), so expect ≥3 windows
for chat alone. Held #185 stays excluded until the parent lifts the hold.

## Reproduction

All reads are `gh api` GETs filtered to `user.login == coderabbitai[bot]`:
`repos/smitpatel316/Titer/pulls?state=all` (live states),
`.../pulls/N/reviews`, `.../issues/N/comments`. Triggers are
`gh -R smitpatel316/Titer pr comment N --body "@coderabbitai review"`.
This lane's scripts/logs (on this Mac under `/tmp/`, not committed — docs-only
lane): `cr_r2_baseline.py` → `cr-r2-baseline.json` (11:26:49Z, 102 PRs),
`cr_r2_trigger.py` → `cr-r2-triggers.json` (5 attempts, stop record),
`cr_r2_poll.py` → `cr-r2-poll.json`, `/tmp/cr-r2-229.json` (raw #229 reviews +
inline comments). Re-running the baseline sweep re-derives every count above;
any bot review on a partition PR with `submitted_at` after this lane's final
sweep is a late landing for the next addendum to verdict.
