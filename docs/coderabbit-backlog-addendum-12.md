# CodeRabbit backlog addendum 12 — Lane R dedupe + bot sweep (Round 21)

Branch `plane21/coderabbit-resume12`, stacked on
`plane20/coderabbit-resume11` ([PR #310](https://github.com/smitpatel316/Titer/pull/310),
itself stacked on `plane19/coderabbit-resume10` [PR #305](https://github.com/smitpatel316/Titer/pull/305)).
This addendum records the Round 21 Lane R run on `origin/main` `3219c06a9`
(2.7.0, re-fetched at lane start; main had not moved — the Atlas drain of
#309–#315 was still in flight in parallel): the Low#2/#3/#4/#7 dedupe of
#316/#319, a report-only read of every `coderabbitai[bot]` comment/review/
inline on #309–#315, paced trigger fires on the R21 priority set
(#316–#321 plus this addendum PR), and the consolidated bucket refresh
from addendum 11. Bot login `coderabbitai[bot]`. No Plane texts were read
(no Plane CLI on this Mac, as in addenda 7–11); close-out lists key off
#216 rows plus R21 round keys, for Atlas to apply. `tests/checks.ts` was
never edited; no #309–#315 branch was pushed to.

## Headline outcome

- **Part 1 — #316/#319 dedupe (Low#2/#3/#4/#7): one surviving fix set in
  #316 (`235ed269`), #319 reduced to its unique §B/§R controls
  (`898743c5`).** Region verdicts and pin numbers in Part 1 below. Both
  branches lease-pushed with verified oids; dedupe comments posted on
  [#316](https://github.com/smitpatel316/Titer/pull/316#issuecomment-7803560364)
  and [#319](https://github.com/smitpatel316/Titer/pull/319#issuecomment-7803561056).
  Low#5 (`actions: write` removal) is kept from #316 only; its first CI
  execution is still pending.
- **Part 2 — #309–#315 bot read (report-only, no pushes, no thread
  replies): the only findings in the set are #310's two Minor inlines,
  both already fixed on #310's head in R20.** Filed-for-Atlas list with
  exact thread ids in Part 2 below.
- **Part 3 — triggers: TRIGGER-LOG-PLACEHOLDER** (filled on settle below).
- **Backlog totals:** from addendum 11's 571 keys (232 STILL / 331 FIXED /
  4 INVALID / 4 STALE), Round 21 moves 30 STILL → FIXED (Low#2/#3/#4/#5/#7
  CLOSE-on-merge via deduped #316 + the 25 Atlas-roster production-correct
  rows) and adds 4 fixed-new round keys (sweep135 A1/A2, seq750 narrowing,
  coverage pins): **202 STILL / 365 FIXED / 4 INVALID / 4 STALE = 575**.
  Plane buckets: CLOSE-main 323 (unchanged) / CLOSE-verify 3 /
  CLOSE-on-merge 61 / CLOSE-on-staging-drain 3 / CANCEL 2 rows + 1
  sub-scope / CLOSE-main-production-pending-Atlas-pin-apply 25 (new,
  counted separately) / OPEN 1 (Low#64 only) = 418. Derivations stated
  in full under Part 4.

## Part 1 — #316/#319 dedupe evidence

Overlap verified by diff before any edit: #316 (`e2741eed`, 7 files) and
#319 (`24c63676`, 6 files) both touched the Low#2 fixtures, the Low#3/#4
side-by-side harness, and the Low#7 mac-gate restore — with different
implementations. #316 alone carried Low#5, Low#64's behavioural pin, and
the `probe.swift` header note; #319 alone carried the correct probe-host
driver, the one-byte tamper, and all §B/§R Atlas-25 controls.

| Region | Kept | Evidence |
|---|---|---|
| Low#2 fixtures (`qa/labforge-598/`) | **#319's, ported into #316** | On main `fixture/host.js` is the LabForge entry *source*, not a host driver — #316's page loaded it as a host-page script and never posted init to the frame. #319's `probe-host.js` fetches `./host.js` verbatim and answers frame-ready with `titer-plugin-init` (the recorded `isolation-view.tsx` contract), source-guarded. `plugin-modified.html`: #319's is the hash file with exactly 1 byte tampered (equal length, 1 diff, re-verified this lane) vs #316's insertion tamper. `probe.swift` comment reworded to name the driver. |
| Low#3/#4 `run-linux-side-by-side.sh` | **#316's** | arg-3-or-env `SBS_EXPECTED_SHA256` enforced before any staging publish + `expected_sha256:` in the manifest + `xauth generate` cookie with `SBS_XAUTH` cleanup in `sbs_stop`. #319 was env-only + mcookie + no cleanup. Behaviourally re-probed this lane in a disposable HOME: wrong sha → rc 1, no run dir; correct → rc 0 staged; unset → rc 0 + recording-only warning. |
| Low#7 `scripts/mac-gate.sh` | **#316's** | Proof-owned delete only (installed app not running at restore AND mtime ≥ proof-open epoch), else file preserved in place + `DMG_PROOF_ABORTED` + `leg_fail`. #319's preserve-aside PASSed the leg while displacing a possibly-live file with no ownership distinction. |
| Low#5 `release.yml` | **#316's only** | `actions: write` removed from windows+linux jobs; upload-artifact uses the Actions runtime token. YAML re-parsed this lane: every job `contents: read` only, both uploads retained. **First CI execution of the amended YAML is pending either way** (no workflow run has executed it yet). #319's held Low#5 diff is moot and was stripped with its other §A hunks. |

Amended heads (force-with-lease, verified by `gh pr view` after push):
#316 `e2741eed..235ed269` (fixture driver/tamper port + `b.ts` Low#2 rows
updated to pin the driver and equal-length tamper); #319
`24c63676..898743c5` (fixture files deleted, harness/mac-gate reverted to
main, `c.ts` §A block A1–A12 plus its now-unused helpers/imports removed;
header updated). Final diffs vs `origin/main`: #316 = 8 files (the union,
incl. `release.yml`, `probe-host.js`, `probe.swift`); #319 = `tests/plane21/c.ts`
only. `git merge-tree` vs `origin/main` clean (exit 0) for both amended
heads.

Pins (own worktrees under `/tmp/laneR-r21`, detached base `3219c06a9`,
lane pin file copied into the base worktree where absent from that tree,
node_modules symlinked read-only from the main checkout and removed
before commit, nothing stashed):

- `tests/plane21/b.ts` amended: detached base **2 passed / 6 failed,
  exit 1** (Low#64 ×2 pass by design — production already correct);
  head `235ed269` **8 passed / 0 failed, exit 0**.
- `tests/plane21/c.ts` remaining rows (§B/§R controls, §A removed):
  detached base **41 passed / 0 failed, exit 0**; head `898743c5`
  **41 passed / 0 failed, exit 0** — controls pass both ways by design,
  as labelled.
- `bash -n` clean on both edited shell scripts (both heads);
  `swiftc -parse qa/labforge-598/probe.swift` clean; `tsc --noEmit`
  clean on both amended heads; `release.yml` parses (all job
  `permissions` = `contents: read`).

## Part 2 — #309–#315 bot read (report-only; filed for Atlas)

Method: `gh api` GETs for `issues/N/comments`, `pulls/N/comments`, and
`pulls/N/reviews` on each of #309–#315, filtered to `coderabbitai[bot]`.
No pushes to those branches and no replies on their threads this run
(Atlas owns them). Heads at read time: #309 `5263c55a`, #310 `7b1115be`,
#311 `a494faa2`, #312 `c021b4e1`, #313 `6d5708ef`, #314 `a56f3fe2`,
#315 `4bfd03e7` — all unchanged at lane close.

| PR | Bot presence (exact ids) | Findings |
|---|---|---|
| #309 | walkthrough issue comment `7800727275` (rate-limited form) | **None.** No inline comments, no reviews. Invalid as findings: rate-limit notice only (length- and keyword-checked; no actionable content). Nothing for Atlas. |
| #310 | walkthrough `7800788179`; review `6389045594` (COMMENTED, on `866b766e`, 10:07:03Z); inline `4960423580` (F1), `4960423623` (F2); bot follow-up inline `4960532040` (in reply to `4960423580`, "Review thread resolved" + learning note); empty-body review `6389181236` on current head `7b1115be` | **F1 `4960423580` — VALID, already FIXED on head** (R20 commit `dd7e90a8`; thread reply `4960504410`; bot follow-up `4960532040` concurred/resolved). Bucket reconciliation for the 38 Lane E rows; restated in addendum 11 (323/56/31 = 418). **F2 `4960423623` — VALID, already FIXED on head** (`dd7e90a8`; thread reply `4960511940`). Base-pin setup docs for `tests/plane19/g.ts`. |
| #311 | walkthrough `7801597319` (rate-limited) | **None.** No inlines/reviews. |
| #312 | walkthrough `7801600898` (rate-limited) | **None.** No inlines/reviews. |
| #313 | walkthrough `7801680715` (rate-limited) | **None.** No inlines/reviews. |
| #314 | walkthrough `7801706796` (rate-limited) | **None.** No inlines/reviews. |
| #315 | walkthrough `7801755859` (rate-limited) | **None.** No inlines/reviews. |

**Filed-for-Atlas drain follow-ups (exact thread ids):**

1. #310 F1 inline `4960423580` (review `6389045594`, `docs/coderabbit-backlog-addendum-11.md`):
   valid, fixed on #310 head `7b1115be` by `dd7e90a8`, lane reply
   `4960504410`, bot follow-up `4960532040` resolved the thread. Atlas:
   spot-check the reconciled buckets at drain; no code action owed.
2. #310 F2 inline `4960423623` (review `6389045594`): valid, fixed on
   #310 head by `dd7e90a8`, lane reply `4960511940`. Atlas: spot-check
   the reproduction note at drain; no code action owed.
3. #309/#311/#312/#313/#314/#315: no bot findings exist to carry — each
   carries only a rate-limit walkthrough (ids in the table). Atlas draws
   no conclusion from their silence (their reviews were quota-refused,
   see the Part 3 reset quotes on their sibling PRs); re-fire at drain
   is Atlas's call, not a filed finding.

Invalid/noted with reason: the six rate-limited walkthroughs above (no
findings content); #310 follow-up `4960532040` (bot learning shell +
resolution notice, no new finding); #310 review `6389181236` (empty body
on `7b1115be`, no findings). No other bot invalid findings were present.

## Part 3 — Trigger log (Lane R run, 2026-12-17 UTC)

TRIGGER-LOG-PLACEHOLDER

## Part 4 — Updated cumulative totals (derivations stated)

Findings totals, conserving from addendum 11's 571 keys (232 STILL =
High 4 + Med 56 + Low 170 + 3 unclassified CR keys − 1 BUG17-C1 reclassed
notation carried from addenda 10–11; 331 FIXED; 4 INVALID; 4 STALE):

- **5 STILL → FIXED, CLOSE-on-merge via deduped #316 (`235ed269`):**
  Low#2, Low#3, Low#4, Low#5, Low#7. Low#5 is included because #316's
  `actions: write` removal is kept (Part 1) — first CI execution of the
  amended YAML still pending, stated wherever the row is cited. Low
  170 → 165 at this step.
- **25 STILL → FIXED, CLOSE-main-production-pending-Atlas-pin-apply**
  (bucket wording exact; counted separately below): the Atlas-25 roster
  rows Lane C verdicted **(b) production-correct** in #319 — Low#9, #12,
  #13, #14, #15, #16, #21, #22, #23, #24, #62, #63, #95, #96, #97, #98,
  #103, #110, #111, #115, #124, #125, #146, #187, #255. Production is
  already correct on `3219c06a9` (Lane C §B/§R evidence; this lane
  re-ran the surviving `plane21/c.ts` controls: 41/0 on base and head);
  the weak half is the shared `tests/checks.ts` pin, whose strengthened
  replacement texts are quoted in #319's body for Atlas. These rows are
  **not** claimed Plane-closed until Atlas applies those pin texts at
  drain. Low 165 → 140 at this step.
- **Low#64 stays STILL / OPEN (Atlas-owned):** behavioural pins are now
  delivered in two lane files (`#316` `tests/plane21/b.ts` vm rows,
  pass on base by design; `#319` `tests/plane21/c.ts` Low#64 source
  rows among its 41 controls), but wiring a lane pin into the shared
  gate is Atlas's drain step (`tests/checks.ts` untouched this round).
  No ledger move.
- **4 fixed-new round keys** (not #216 rows): sweep135 A1 (HIGH, clean-step
  annotation remap, #320) + A2 (LOW, Navigator search double-count, #320);
  seq750 narrowing ×1 (#318 — purge-in-span awaits + dialog trace brackets;
  **seq750 is explicitly NOT claimed fixed**, the key tracks the narrowing
  instrumentation only); coverage pins ×1 (#321 — `tests/plane21/d.ts`,
  49 pass-both-ways checks, no in-scope defect reproduced, no FAIL-base
  row). #317 (signing ceremony docs/verifier) adds **0** finding keys.
  Total +4, FIXED +4.

Final: STILL 232 − 5 − 25 = **202** (High 4, Med 56, Low 140,
+3 unclassified CR keys, −1 BUG17-C1 notation carried forward);
FIXED 331 + 5 + 25 + 4 = **365**; INVALID 4; STALE 4.
Total 202 + 365 + 4 + 4 = **575** = 571 + 4 ✓.

## Plane close-out-ready list (refresh for Atlas)

From addendum 11 (CLOSE-main 323 / CLOSE-verify 3 / CLOSE-on-merge 56 /
CLOSE-on-staging-drain 3 / CANCEL 2 rows + 1 sub-scope / OPEN 31 = 418),
Round 21 claims applied (lane bodies #316–#321 read this lane):

Counts after refresh: CLOSE-main **323** (unchanged) + CLOSE-verify 3
(unchanged) + CLOSE-on-merge **61** (+5) + CLOSE-on-staging-drain 3
(unchanged) + CANCEL **2** rows + 1 sub-scope (unchanged) +
CLOSE-main-production-pending-Atlas-pin-apply **25** (new bucket) +
OPEN **1** (−30) = **418** ✓. The 418 is conserved; the 25-row bucket is
counted separately inside it and must not be read as Plane-closed.

- **CLOSE-on-merge +5 (56 → 61):** Low#2, #3, #4, #5, #7 via deduped
  #316 (`235ed269`). Low#5's row carries the pending-first-CI-execution
  note above.
- **CLOSE-main-production-pending-Atlas-pin-apply +25 (new):** the
  Atlas-25 (b) list enumerated under Part 4. Production correct on
  `3219c06a9`; Lane C's strengthened pin texts in #319's body are the
  owed Atlas drain step. Until Atlas applies them, these 25 stay in
  this pending bucket — not in CLOSE-main, not in OPEN.
- **OPEN 31 → 1 derivation:** OPEN31 = Atlas-25 + remainder
  (Low#2/#3/#4/#5/#7/#64). The remainder's five production rows move to
  CLOSE-on-merge via #316; the Atlas-25 move to the pending bucket;
  **Low#64 alone remains OPEN** (Atlas wiring owed; lane behavioural
  pins delivered in #316/#319, shared-gate registration outstanding).
  25 + 5 + 1 = 31 ✓.
- **Cohort outside the 418 (conventions unchanged, plus R21):**
  CR300-F1…F4 close on #300 merge; CR132-I1…I6 close on #132 merge;
  CR132-A1/A2 stay OPEN/STILL-unclassified; CR290-F2 stays OPEN (Atlas
  wiring); proportion-ci residual and CR303 union keys close on
  #308/#303 merges respectively; sweep135 A1/A2 close on #320 merge;
  coverage-pin key closes on #321 merge; seq750-narrowing key stays
  OPEN outside the 418 (defect not fixed — narrowing only). #317
  carries no keys. #309–#315 carry no bucket move this addendum (their
  bot state is Part 2; their merges are Atlas's drain).

## Reproduction / gates / what was NOT run

- Dedupe pins: `tests/plane21/b.ts` base `3219c06a9` (detached WT, pin
  file copied in) **2/6 exit 1**, head `235ed269` **8/0 exit 0**;
  `tests/plane21/c.ts` (remaining rows) base **41/0 exit 0**, head
  `898743c5` **41/0 exit 0** (node_modules symlinked read-only in own
  worktrees, removed before commits; main `node_modules` untouched).
- Live `sbs_stage` probe on amended #316 script (disposable HOME):
  wrong expected sha → rc 1 with no run dir published; correct → rc 0;
  unset → rc 0 + recording-only warning. Probe run dirs cleaned.
- NOT run this lane: live WebKit probe execution (fixture contract
  pinned at asset level; first live run owed on a Mac GUI session);
  live Xvfb display (no Linux/X host here); full mac-gate run (DMG
  gate; Low#7 pinned at source level + `bash -n`); any `release.yml`
  workflow execution (first CI execution pending, Part 1); full
  `npm test` chain / `tests/checks.ts` (lane files only, shared file
  untouched); cargo (no Rust touched — no heavy builds run this lane;
  disk guard held, see below); Playwright/e2e (no UI surface changed).
- Disk: 25 GiB available at lane start and at Part 1 settle (no builds
  run); own worktrees under `/tmp/laneR-r21` removed at close. Frozen
  paths untouched (`~/titer-220-wt`, main `node_modules`, Downloads).
  `main` was never pushed; #309–#315 branches were never pushed to;
  `tests/checks.ts` was never edited.
- Next window: recheck this run's silent trigger fires before any
  re-fire (late landings verdicted by `submitted_at`); first CI
  execution result for amended `release.yml` on #316; Atlas applies
  #319 pin texts (25-row pending bucket) and wires Low#64 at drain.
