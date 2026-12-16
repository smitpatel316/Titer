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

TBD-POLL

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

TBD-TRIGGER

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

TBD-REFUSALS

## Poll result

TBD-POLL

## New findings verdicts

TBD-FINDINGS

## Updated cumulative totals (96-PR trigger set + R14/R15/R16)

TBD-TOTALS

Cross-check target: pending + refused + never + held = 96, with held #185
unchecked by design. Backlog findings totals from
[coderabbit-backlog-report.md](coderabbit-backlog-report.md) stand unless
new findings landed this run (see Findings): 417 STILL EXISTS (High 6, Med
75, Low 336), 118 ALREADY FIXED, 2 INVALID/BY-DESIGN, 4 STALE. The Plane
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

TBD-INTERP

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
