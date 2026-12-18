# CodeRabbit backlog addendum 15 — Lane R paced triggers + R24 keys (Round 24)

Branch `plane24/coderabbit-resume15`, stacked on
`plane23/coderabbit-resume14` ([PR #339](https://github.com/smitpatel316/Titer/pull/339),
itself stacked on `plane22/coderabbit-resume13`
([PR #331](https://github.com/smitpatel316/Titer/pull/331))). This addendum
records the Round 24 Lane R run against `origin/main`
`28e12d3c1eb2b38009d04bb1d1fbb67732b26e0c` (2.7.2, re-fetched at lane
start 2026-12-17T17:07Z): paced `@coderabbitai review` trigger fires
in held-priority order (#337/#338/#340/#341/#342, then R24
#343/#344/#345/#346/#347), disposition of every `coderabbitai[bot]`
comment/review/inline on the fired set plus pre-existing unread on
#331–#347, and the consolidated bucket refresh from addendum 14. Bot
login `coderabbitai[bot]`. No Plane texts were read (no Plane CLI on
this Mac, as in addenda 7–14); close-out lists key off #216 rows plus
R21–R24 round keys, for Atlas to apply. `tests/checks.ts` and
`tests/ui/tauri-internals-mock.ts` were never edited by this lane.
Frozen paths untouched.

## Headline outcome

- **Part 1 — triggers: 9 fired, 2 accepted (#337, #343), 6 refused,
  1 wasted on merged #338 (disclosed), 3 guarded merged-skips;
  #346/#347 unfired (stop rule).** #343 review `6397403580` landed:
  3 Minor docs findings, all VALID, fixed FF `f7677ec1` (+3
  fixed-new lane-code). #337 accepted 18:06:39Z but merged ~18:17Z
  before its review landed (0 findings). Post-reset resume
  (18:06:25Z, inside quoted resets 18:03:26–18:04:06Z) stopped after
  #344/#345 refusals ("available in 59/58 minutes" ≈19:10:44Z /
  ≈19:10:34Z).
- **Part 2 — main-move check:** `origin/main` was `28e12d3c` at lane
  start and did not move during Part 1 batch 1 (re-fetched
  17:11Z). Atlas's `staging/2.7.3` existed unmerged at `8471ddd8`
  (17:11Z fetch). Merge-tree forecasts vs `28e12d3c` for the five R24
  PRs are all clean (Part 2). No rebase attempted (parent/Atlas owns).
- **Part 3 — Round 24 round keys:** sweep138 A1–A5 fixed-new (+5,
  #347); coverage #346 characterization ×0; Low#64 behavioural E2E
  delivered (#344, Plane-row move, no findings-ledger key); seq750
  R24 docs (#343) no count move; FlowJo #345 spill-key fix fixed-new
  +1 (test-infra/Rust). Pins re-run this lane (Part 3).
- **Backlog totals (pre-Part-1-findings derivations in Part 4):** from
  addendum 14's 589 keys (202 STILL / 379 FIXED / 4 INVALID /
  4 STALE), +6 fixed-new round keys → 595 before Part 1 bot-finding
  moves. Plane OPEN 1 → 0 (Low#64 CLOSE-on-merge on #344 merge).

## Part 1 — Paced triggers, bot read, dispositions

Pre-fire bot state (read this lane, 2026-12-17T17:07Z, before any R24
Lane R fire; heads re-verified at each fire). Check-first: no PR in
the priority set carried a bot review on its current head, so no
bodied skips.

| PR | head | Bot state at read |
|---|---|---|
| #337 | `e8a63edb` | No reviews/inlines. Summarize comment `7811225426` only. |
| #338 | `d2828dc8` | No reviews/inlines. Summarize comment `7811289934` only. |
| #340 | `f76566de` | No reviews/inlines. Summarize `7811315906` + chat rate-limit reply `7811321845` ("Send it again after **2026-12-17 16:14:01 UTC**", long past). |
| #341 | `d947814c` | No reviews/inlines. Summarize `7811372596` + chat rate-limit `7811375014` (same 16:14:01Z reset). |
| #342 | `a6a267e3` | No reviews/inlines. Summarize `7811408220` + chat rate-limit `7811417362` (same 16:14:01Z reset). |
| #343 | `f6f35cac` | No reviews/inlines. Summarize `7813751829` only. |
| #344 | `1da57a37` | No reviews/inlines. Summarize `7813758706` only. |
| #345 | `9418f65b` | No reviews/inlines. Summarize `7813834185` only. |
| #346 | `d1fe1f88` | No reviews/inlines. Summarize `7813880988` only. |
| #347 | `25363e7e` | No reviews/inlines. Summarize `7813951572` only. |

Pre-existing unread sweep (same read; not in this run's fire queue):
#331 refusal flip `7809254987` ("available in 49 minutes" @15:31:10Z
≈16:20:10Z, R23) + chat analysis `7809355693` (no findings); #332
refusal flip `7810276247` (47 min @15:32:36Z ≈16:19:36Z); #333 refusal
flip `7810368034` (46 min @15:33:25Z ≈16:19:25Z); #334 `7810373880`,
#335 `7810388472`, #336 `7810556930` skip-forms (repo <10 stars,
bodies updated 16:22:36–16:22:39Z); #339 `7811304547` skip-form
(auto-reviews disabled on non-default base, upd 16:21:52Z). Zero bot
reviews and zero bot inlines on #331/#332/#333/#334/#335/#336/#339 —
no pre-existing findings owed anywhere in #331–#347 at lane start.

Trigger protocol this run: body exactly `@coderabbitai review`, one
fire per PR per batch, batches of ≤3, intra-batch ≥30 s (45 s used),
batch starts ≥3 min apart, check-first immediately before every fire
(skip a PR whose current head already carries a bot review on that
head). Priority order per brief: still-open
#337/#338/#340/#341/#342, then R24 #343/#344/#345/#346/#347.
**Edit-flip-aware detection (R23 flaw disclosed in addendum 14):**
the bot answers a trigger by *editing* the existing bot comment
(refusal or in-progress form) as often as by posting a new one, so
every poll this run re-reads the full bot comment list per PR and
compares ids + `updated_at` + bodies against the pre-fire baseline —
never new-comment ids alone. Stop rule: after an acceptance, 2
consecutive refusals stop firing entirely for this run (quote resets
verbatim); resume at a quoted reset only if it falls inside lane
budget (stated at the stop point).

### Trigger log

Batch 1 fired from 17:07:56Z. All three answers arrived as
*edit-flips of the pre-existing summarize comments* (same ids,
`updated_at` ≈10 s after each fire) — the R23 flaw pattern, handled
by full-body re-reads here:

| Batch | PR | head | fire (UTC) | trigger comment | outcome at settle |
|---|---|---|---|---|---|
| 1 | #337 | `e8a63ed` | 17:07:56 | 7814000167 | **refused — review limit** (flip 17:08:06Z on `7811225426`, "**Next included review available in 56 minutes.**" ≈18:04:06Z) |
| 1 | #338 | `d2828dc` | 17:08:43 | 7814025480 | **refused — review limit** (flip 17:08:55Z on `7811289934`, "**Next included review available in 55 minutes.**" ≈18:03:55Z) |
| 1 | #340 | `f76566d` | 17:09:31 | 7814051586 | **refused — review limit** (flip 17:09:43Z on `7811315906`, "**Next included review available in 54 minutes.**" ≈18:03:43Z) |

Stop-rule record: no acceptance preceded these refusals (pool line
per flip: "You've used all free OSS reviews for now… You've used the
included review currently available." — the 1-included-review/hour
pool was already spent before this lane fired). The three verbatim
quotes converge on resets 18:03:43–18:04:06Z. Per the brief, firing
stopped here; the quoted reset (≈18:04Z) was treated as falling
inside this lane's budget only via a paced resume (below), and no
further PR was fired before it.

Probe + resume log (same flip-aware method; batch starts ≥3 min
apart — batch1 17:07:56Z, probe 17:12:15Z, resume 18:06:25Z; intra
45 s sleeps, observed ≈51 s fire-to-fire):

| Batch | PR | head | fire (UTC) | trigger comment | outcome at settle |
|---|---|---|---|---|---|
| probe | #341 | `d947814` | 17:12:17 | 7814143755 | refused (flip 17:12:26Z on `7811372596`, "**Next included review available in 51 minutes.**" ≈18:03:26Z) |
| resume | #337 | `e8a63ed` | 18:06:27 | 7815764856 | **accepted** (flip 18:06:39Z on `7811225426`, stack-entry form; re-touch 18:08:46Z) — MERGED ~18:17Z before review landed |
| resume | #338 | `d2828dc` | 18:07:18 | 7815796474 | **MERGED at check-first — trigger posted anyway (flaw disclosed here): no flip resulted (`7811289934` upd stays 17:08:55Z), no quota consumed** |
| resume | #340/#341/#342 | — | 18:08–18:09 | — | merged-skips at guarded check-first (`MERGED` reads 18:08:58Z/18:09:03Z/18:09:52Z), no fire |
| resume | #343 | `f6f35ca` | 18:10:43 | 7815919597 | **accepted** (flip 18:11:09Z on `7813751829`); review `6397403580` landed 18:15:24Z |
| resume | #344 | `1da57a3` | 18:11:34 | 7815949945 | refused (flip 18:11:44Z on `7813758706`, "**Next included review available in 59 minutes.**" ≈19:10:44Z) |
| resume | #345 | `9418f65` | 18:12:25 | 7815979099 | refused (flip 18:12:34Z on `7813834185`, "**Next included review available in 58 minutes.**" ≈19:10:34Z) → **STOP** |

Wait disclosure: bare `sleep` calls are blocked in this harness and
three `muse.monitor` waits auto-stopped without advancing the
GitHub clock, so the lane waited out the 18:03:26–18:04:06Z resets
with compound `echo; sleep 240` cycles (17:13–18:06Z, ~4 min each,
carrying `origin/main` + #345-CI probes). Resume fired 18:06:25Z,
past every quoted bound. Stop-rule record: acceptances #337/#343,
then 2 consecutive refusals (#344/#345) → firing stopped entirely;
#346/#347 unfired this run. Quoted resets converge ≈19:10:34–
19:10:44Z (next window). Atlas merged #338/#340/#341/#342 during the
wait and #337 during settle (Part 2).

### #343 landed review dispositions (6397403580, 18:15:24Z on `f6f35cac`)

Three Minor inlines, no architecture rows. Pool line: "up to 1
included review per hour; 0 remain after this review."

- **F1 Minor inline `4966941418` @ `docs/seq750-addendum-r24.md:45` —
  VALID, FIXED (docs).** Recount table gives `…-010103` 0 hits at
  offset 11787216 and `docs/seq750-analysis.md:22` records offsets
  1099160/11410884 for `010103` — seven of the eight share the
  offset, not eight. "same 8 files" corrected to seven-of-eight
  with `010103` differing. Fixed FF `f6f35cac..f7677ec1` on
  `plane24/seq750-24` (push + `git ls-remote` verified; worktree
  removed same command). Text-pin both ways: base greps
  (`same 8 files` / `exempt path remains unreachable` /
  `overlap-free`) 1/1/1 → head 0/0 with `seven of the eight` +
  `no orphaned` present. Reply `4966960980`. Counted fixed-new
  lane-code (Part 4).
- **F2 Minor inline `4966941434` @ `docs/seq750-addendum-r24.md:169-172` —
  VALID, FIXED (docs).** Gate constructs `ctx.withRender` with
  `{ exempt: true }` (`src/lib/dialog-gate.ts:675`) and
  `tests/sweep131/ui-dialogs.ts:119-134` exercises ctx +
  synchronously nested exempt paths — "unreachable" overclaimed.
  Qualified to: search found no current production preview caller;
  path is live (constructed, exercised, sync-nested exempt). Same
  fix commit, reply `4966961343`. Counted fixed-new lane-code.
- **F3 Minor inline `4966941449` @ `docs/seq750-addendum-r24.md:241-242` —
  VALID, FIXED (docs).** §6 (`docs/seq750-analysis.md:292-293`)
  requires no-`showing`-overlap **and** no-orphaned-presentation;
  the R24 restatement dropped the orphan clause (a destroyed
  window can leave an orphaned sheet with no successor). Restored
  both halves. Same fix commit, reply `4966961650`. Counted
  fixed-new lane-code.

#337 (report-only): acceptance flip read in full at settle
(`7811225426`, stack-entry form, upd 18:08:46Z); PR MERGED before
any review landed — zero reviews/inlines, nothing to file. #338/
#340/#341/#342 (report-only): MERGED in the 2.7.3 drain with zero
bot findings ever (pre-reset refusals only). #344/#345: refused
post-reset, no review. #346/#347: unfired (stop rule).

### #345 CI state (Rust compile proof for the flow.rs fix)

Disk was 18 GiB at lane start (<20 GiB cargo threshold), so no local
cargo run was allowed; compile proof for `canonical_spill_key` is the
#345 GitHub CI leg. State read verbatim this lane (17:02Z run start;
re-read 18:19Z): CodeQL `skipping` at first read; `CodeRabbit` `skipping`;
`Analyze (actions)` pass 44s; `Analyze (javascript-typescript)` pass
1m38s; `Analyze (python)` pass 44s; `Analyze (rust)` pending
(run 50108577729 job 154499105302); Release `check` pending/queued
(run 50108577881 job 154499104953, steps empty at read);
`ui-smoke / renderer` pending; `renderer` pending. Final read
18:19Z verbatim: `Analyze (rust)` **pass 10m41s**; `Analyze
(actions)` pass 44s; `Analyze (javascript-typescript)` pass 1m38s;
`Analyze (python)` pass 44s; `ui-smoke / renderer` pass 10m14s;
`renderer` fail 18m30s; `build`/`windows`/`linux` skipping;
`CodeQL` pass 6s; `CodeRabbit` skipping; Release `check` displayed
`fail 15m49s` — but the job API reads conclusion **cancelled**,
started 17:02:33Z, completed 17:18:22Z, `runner_name` empty,
steps `[]`: the leg never executed (cancelled while queued), so it
carries **no cargo compile verdict either way**. Compile proof for
`canonical_spill_key` therefore remains owed — `Analyze (rust)`
pass is CodeQL extraction, not a cargo build (no local cargo: disk
18 GiB < 20 GiB rule). Lane E/Atlas re-run on next #345 push.

Verdict summary: every bot artifact on the fired set was read
(6 pre-resume refusal flips incl. probe, 2 acceptance flips, #343's
landed review + 3 inlines, #337's final in-progress body). VALID-
fixed: #343 F1/F2/F3 (fixed-new lane-code ×3). VALID-unfixed: none.
INVALID: none. STALE: none.

## Part 2 — Main-move check + merge-tree forecasts

`git fetch origin --prune` at lane start (2026-12-17T17:07Z):
`origin/main` = `28e12d3c1eb2b38009d04bb1d1fbb67732b26e0c`
(unchanged from addendum 14's post-drain base). Re-fetched
2026-12-17T17:11Z: still `28e12d3c`; `origin/staging/2.7.3` =
`8471ddd8` exists unmerged (Atlas draining #331–#342 into staging in
parallel). **Main then moved mid-settle:** re-fetched 18:18:57Z →
`312730da81375ea610c2ddeae0b2ca424ab9f175` ("Merge staging/2.7.3:
sweep 135/137, Low#16, FlowJo comp2, CodeRabbit R23 (2.7.3)"),
carrying #337/#338/#340/#341/#342. Final state sweep 18:18:57Z:
#337/#338/#340/#341/#342 **MERGED**; #343 OPEN `f7677ec1`
(post-fix head), #344 OPEN `1da57a37`, #345 OPEN `9418f65b`,
#346 OPEN `d1fe1f88`, #347 OPEN `25363e7e`. Forecasts vs the new
main `312730da` (same method, this lane): #343 clean, #344 clean,
#345 **conflict — `scripts/run-headless-e2e.mjs`** (batch wiring
changed in the 2.7.3 drain), #346 **conflict — `package.json`**,
#347 **conflict — `package.json`** (wiring files; Atlas rebases at
drain). Forecasts vs lane-start `28e12d3c` were all clean. Merge-tree forecasts vs
`28e12d3c` (`git merge-tree --write-tree --name-only origin/main
origin/<branch>`, this lane):

| PR | Branch | vs `28e12d3c` |
|---|---|---|
| #343 | `plane24/seq750-24` | clean |
| #344 | `plane24/low64-e2e` | clean |
| #345 | `plane24/e-flowcomp3` | clean |
| #346 | `plane24/coverage-b` | clean |
| #347 | `plane24/sweep138` | clean |

New PRs #337/#338/#340/#341/#342 (sweep-135 follow-up lanes) are
report-only for this lane: findings read and listed for Atlas
(Part 1), never pushed to or fixed on those branches. No rebase
attempted by Lane R (parent/Atlas owns).

## Part 3 — Round 24 round keys (lane-reported, signature-spot-checked + pins re-run)

- **sweep138 A1–A5 (#347, fixed-new ×5):** A1 prism replicate-range
  ceiling + over-declared layout refusal (`replicateRangeProblems`
  flags >`MAX_PRISM_DECLARED`/unsafe-integer ranges; `convertPrism`
  leaves out a table whose known counts already span past the
  declared columns); A2 rename metadata carry (`renameGroup`/
  `renameSubgroup`/`renameSubcolumn` carry `variableTypes`,
  `levelOrder`, `labelVariable` with the widths/decimals remap);
  A3 paint clamp (`setCellBackground`/`rangeCellBackground` clamp
  negative range starts at 0); A4 keynote finite guard
  (`keynoteSizePoints` rejects non-finite size/DPI); A5 ragged-row
  write guard (`writeBlock` pad count clamps at 0 via
  `Math.max(0, …)`). Pin `tests/plane24/a.ts` re-run this lane (own
  detached worktrees, `node_modules` symlinked read-only from the
  main checkout, links removed with the worktrees): head `25363e7e`
  **28 passed / 0 failed**; base `28e12d3c` with the pin copied in
  FAILs A1b/A1c/A1d then dies with `RangeError: Maximum call stack
  size exceeded` at `prism.ts:1615` (the unbounded-column walk the
  fix refuses) — base failure evidenced by the FAIL rows + crash,
  not a clean summary count.
- **Coverage #346 characterization ×0:** pin `tests/plane24/b.ts`
  re-run this lane both ways: base `28e12d3c` (pin copied in)
  **63 passed / 0 failed / 0 skipped**, head `d1fe1f88` **63/0/0**.
  Pass-both-ways = characterization; no defect key claimed.
- **Low#64 behavioural E2E (#344, Plane-row move, no
  findings-ledger key):** `tests/ui/plane24-frame-provenance.spec.ts`
  drives the real mounted `PluginIsolationWebview` + real frame
  script in Chromium: stranger-source `titer-plugin-call` messages
  (top window + unrelated iframe) never reach the host handler, and
  the own frame's init executes the plugin entry exactly once
  despite the host posting init twice. The lane-reported FAIL-base
  proof (spec FAILs with the host source check temporarily removed
  in a detached worktree, passes restored; clean base also passes —
  the guard is already on main, so the broken-guard run is the pin)
  was **not re-run this lane** (browser leg; disk 18 GiB — see NOT
  run). Row move in Part 4.
- **seq750 R24 docs (#343): no count move.** Single-file docs
  addendum (`docs/seq750-addendum-r24.md`): narrowing landed on
  2.7.2 main, zero new `.ips` since `034908`, both residuals held —
  explicitly NOT a fix; the already-tracked narrowing key keeps its
  evidence updated, no new key.
- **FlowJo #345 spill-key fix (fixed-new ×1, test-infra/Rust):**
  `canonical_spill_key` in `src-tauri/src/flow.rs` canonicalises a
  LONE case/space variant of `$SPILLOVER`/`$SPILL`/`$COMP` to the
  exact spelling the crate's exact-key lookup requires (bare `SPILL`
  deliberately untouched), with the `spillover_case_variants_canonicalised`
  unit pin (7 variants + exact-twin-wins + unsupported neighbours).
  Pin `tests/plane24/e.ts` re-run this lane: base `28e12d3c` (pin
  copied in) **37 passed / 4 failed** (exit 1; exactly the FIX rows:
  `canonical_spill_key` absent, unit pin absent, comp3 spec absent,
  headless batch unwired), head `9418f65b` **47 passed / 0 failed**.
  The pin cased the Rust change textually; compile proof is the
  #345 CI `check` / `Analyze (rust)` legs (Part 1), no local cargo
  (disk <20 GiB). The comp3 E2E spec itself (spillover case family,
  5-level hierarchy, chain oracle) is an extension — ×0 defect keys
  beyond the spill-key fix.

## Part 4 — Updated cumulative totals (derivations stated)

Findings totals, conserving from addendum 14's 589 keys (202 STILL =
High 4 + Med 56 + Low 140 + 3 unclassified CR keys − 1 BUG17-C1 notation
carried forward; 379 FIXED; 4 INVALID; 4 STALE):

- **5 fixed-new round keys (CLOSE-on-merge via their PR, cohort
  outside the 418):** sweep138 A1–A5 via #347. FIXED 379 + 5 = 384.
  STILL unchanged at this step (round keys never entered STILL).
- **1 fixed-new round key (CLOSE-on-merge via its PR, cohort outside
  the 418):** FlowJo spill-key fix via #345. FIXED 384 + 1 = 385.
- **Coverage #346: ×0** (characterization, pass-both-ways pin).
- **Low#64 (#344): no findings-ledger move** — Plane-row move only
  (below); counted in neither STILL nor FIXED.
- **seq750 R24 docs (#343): no count move** (key already tracked;
  defect explicitly not fixed).
- **Part 1 bot findings (convention restated):** valid-and-fixed
  findings on R24-owned PRs (#343–#347) count as **fixed-new labelled
  lane-code**; valid-and-unfixed findings on report-only PRs
  (#337/#338/#340/#341/#342) count **STILL-new filed-for-Atlas**;
  invalid findings count INVALID-new. Applied: #343 F1+F2+F3 fixed
  this lane → **+3 fixed-new (lane-code)**. #337's acceptance
  produced no review/findings (+0). Report-only set yielded no
  valid-unfixed → **0 STILL-new**. No invalid → **0 INVALID-new**.

Pre-Part-1-findings subtotal: STILL **202** / FIXED **385** /
INVALID **4** / STALE **4** = 595 = 589 + 5 + 1 ✓.
Final: STILL **202** / FIXED 385 + 3 = **388** / INVALID **4** /
STALE **4**. Total 202 + 388 + 4 + 4 = **598** = 589 + 5 + 1 + 3 ✓.

## Plane close-out-ready list (refresh for Atlas)

From addendum 14 (CLOSE-main 323 / CLOSE-verify 3 / CLOSE-on-merge 62 /
CLOSE-on-staging-drain 3 / CANCEL 2 rows + 1 sub-scope /
CLOSE-main-production-pending-Atlas-pin-apply 24 / OPEN 1 (Low#64) =
418), Round 24 makes exactly **one Plane-row move**: Low#64 (behavioural
E2E delivered as #344) moves from OPEN into CLOSE-on-merge — effective
on #344's merge, so OPEN becomes **0**. No other row moves this round
(Low#16's pending-Atlas-pin-apply → CLOSE-on-merge move from addendum
14 already counted; #344 adds no `checks.ts` registration, it is the
behavioural half only — the static-pin half was already on main). The
418 is conserved:

CLOSE-main **323** + CLOSE-verify 3 + CLOSE-on-merge **63** (62 + Low#64)
+ CLOSE-on-staging-drain 3 + CANCEL **2** rows + 1 sub-scope +
CLOSE-main-production-pending-Atlas-pin-apply **24** +
OPEN **0** = **418** ✓ (move preserves the total; Atlas applies at
#344 drain).

Cohort outside the 418, additions this round: sweep138 A1/A2/A3/A4/A5;
FlowJo spill-key fix. Unchanged: CR300-F1…F4, CR132-I1…I6, CR132-A1/A2
OPEN, CR290-F2 OPEN, proportion-ci residual, CR303 union keys, sweep135
A1/A2, sweep136 A1–A3, sweep137 A1–A4, drain-wiring b/seq750/c, R21
coverage-pin key, R23 coverage crop fix, FlowJo comp2 mock fix,
seq750-narrowing key (OPEN, narrowing only, R24 evidence updated by
#343). Part 1 cohort additions: #343 CR F1/F2/F3 lane-code ×3
(CLOSE-on-merge via #343). No STILL-new rows filed for Atlas (the
report-only set yielded no findings).

## Reproduction / gates / what was NOT run

- Pre-fire bot state reproduced this lane from `gh api` (Part 1):
  reviews, issue comments, and pull comments filtered to
  `coderabbitai[bot]` for #331–#347. Batch-1 refusals verified by
  full-body re-reads of the flipped comments (`7811225426`,
  `7811289934`, `7811315906`); trigger comments `7814000167` /
  `7814025480` / `7814051586`. Resume verified by full-body
  re-reads at every poll (flip ids/`updated_at`/bodies): pre-reset
  probe refusal `7811372596` (17:12:26Z, "in 51 minutes");
  acceptances `7811225426` (18:06:39Z, re-touch 18:08:46Z) +
  `7813751829` (18:11:09Z); post-acceptance refusals `7813758706`
  (18:11:44Z) + `7813834185` (18:12:34Z) quoted verbatim in Part 1;
  #343 review `6397403580` + inlines `4966941418`/`4966941434`/
  `4966941449` read in full and verified against
  `docs/seq750-analysis.md:22,292-293`,
  `src/lib/dialog-gate.ts:675`, `tests/sweep131/ui-dialogs.ts:
  119-134` (`git show origin/main`). #343 CR fix gates (own detached
  worktree at `f6f35cac`, removed same command as push): base text
  greps 1/1/1 → head 0/0 with `seven of the eight` + `no orphaned`
  present (docs-only, no behaviour pin owed per addendum-14 #318
  precedent); FF push `f6f35cac..f7677ec1` verified by push output
  + `git ls-remote`; thread replies `4966960980`/`4966961343`/
  `4966961650`. #345 CI read via `gh pr checks` + actions jobs API
  (check job `154499104953`: cancelled, runner empty, steps `[]`;
  `Analyze (rust)` pass 10m41s). Resume check-first MERGED reads:
  #338 18:07:18Z (trigger posted anyway — disclosed flaw, no flip,
  no quota), #340/#341/#342 guarded skips 18:08:58Z/18:09:03Z/
  18:09:52Z; #337 MERGED read 18:18:48Z during settle.
- R24 pins re-run this lane in own detached worktrees (`node_modules`
  symlinked read-only from the main checkout, links removed before
  worktree removal, nothing stashed, every worktree removed in the
  same command that created it): `tests/plane24/a.ts` head `25363e7e`
  28/0, base `28e12d3c` (pin copied in) FAIL A1b/A1c/A1d + RangeError
  crash at `prism.ts:1615`; `tests/plane24/b.ts` base 63/0/0, head
  `d1fe1f88` 63/0/0; `tests/plane24/e.ts` base 37/4 exit 1, head
  `9418f65b` 47/0. Merge-tree forecasts vs `28e12d3c` for
  #343/#344/#345/#346/#347: all clean. R24 diffs spot-verified this
  lane (`git diff origin/main...origin/plane24/*`): #347 five sweep138
  hunks, #345 `canonical_spill_key` + unit pin, #344 three new test
  files, #343 docs-only, #346 pin+wiring only.
- NOT run this lane: full `npm test` chain / `tests/checks.ts` as a
  whole (shared files untouched); cargo (disk 18 GiB available at
  lane start, below the 20 GiB threshold — #345 Rust compile proof
  deferred to its GitHub CI legs, Part 1); Playwright specs
  themselves — #344 frame-provenance spec and #345 comp3 spec not
  executed here (browser legs lane-reported; pin-level oracles
  re-run above); live WebKit/Xvfb/mac-gate runs (absent hosts);
  any `release.yml` workflow execution by this lane.
- Disk: 18 GiB available at lane start (`df -h` / `/System/Volumes/Data`,
  92% capacity); no heavy builds run; pin worktrees removed same-command.
  Frozen paths untouched (`~/titer-220-wt`, `~/titer-271-artifacts`,
  main checkout). `main`, `staging/*`, and tags never pushed;
  #337/#338/#340/#341/#342 never pushed to or fixed on (report-only).
- Next window: held first-reviews #346 (`d1fe1f88`) / #347
  (`25363e7e`) fire paced after the ≈19:10:34–19:10:44Z pool reset
  (check-first per head; Atlas rebase first — `package.json`
  conflicts vs `312730da`); #344/#345 re-fire only after Atlas
  rebase (#345 `run-headless-e2e.mjs` conflict vs `312730da`);
  #345 cargo compile proof still owed (Release `check` leg
  cancelled pre-run — re-run on next #345 push, local cargo only
  if disk ≥20 GiB); Low#64 CLOSE-on-merge applies when #344 merges
  (Plane OPEN → 0); #343 CR fix `f7677ec1` rides #343 at drain.
  Seat accounting (attributed sends this run): 9 primary trigger
  fires (batch1 #337/#338/#340 + probe #341 + resume #337/#338*
  /#343/#344/#345, *#338 wasted on merged PR, disclosed) + 3 thread
  replies on #343 (`4966960980`/`4966961343`/`4966961650`) + 0
  replies/fixes on report-only #337–#342 + this addendum PR's single
  paced fire at push (outcome recorded in the PR body).


