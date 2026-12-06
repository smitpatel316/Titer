# Lane report — seq 94: Guidance v1 (replacement lane)

- **Issue:** Plane seq 94, "Phase 3 - Guidance + Workflows core"
  (`f0563250-2145-4067-8e27-85f6f0a75d6a`): "'Which test should I run?' +
  result explanations; Workflows: record, replay on matching data,
  branching, triggers. Agent can run and draft workflows."
- **Scope built:** Guidance v1 only. Workflows core is DONE on main
  (`src/workflows/`: record, run, binding, serialize, triggers,
  validate, editor, ELISA example) — not touched.
- **Branch:** `fix/seq94-guidance-v1` off origin/main `46244181`
- **Status:** implemented, verified (tsc clean, full `checks.ts`
  1769/1769 green on Hatch). Merged to main via `5a0d86a0`
  ("Staging: merge fix/seq94-guidance-v1 (2cc126c8) for 2.0.25").
  No Plane state changed.

## Prior lane

The first lane (`969c8ace`) left only a recovery note about an
interrupted grep — no branch, code, or report. Its workdir
`~/workspace/.helix-2024-phase3-guidance/` was a clean checkout of
main `0647082d` with zero Guidance code. Nothing was salvageable;
this lane started clean from a fresh network clone of
`github.com/smitpatel316/Titer` at current origin/main `46244181`
(workdir `~/workspace/.helix-2024-phase3-guidance-r2/`).

## What was built

### 1. The advisor — `src/lib/guidance.ts` (new, pure, no R, no UI)

`recommendTests(answers): GuidanceRecommendation[]` — a decision
function over a short question flow. Each recommendation names an
`AnalysisType` (the caller resolves its label from `ANALYSES`), a
plain-words `why`, `caveats`, and an optional `checkFirst`.

Covered goals: compare (1 / 2 / many groups; independent / paired /
repeated; 1–3 factors; continuous / categorical / time-to-event /
count outcomes), associate, predict (1 vs many predictors; binary and
count outcomes), survival, distribution, curve (dose-response /
binding / enzyme), reduce (PCA / k-means / hierarchical).

Safety rules, pinned:
- Never recommends a test its answers contradict (categorical outcome
  never gets a means test; a paired design never gets an
  independent-groups test; two methods on the same subjects get
  Bland-Altman, not a t test).
- Unknown distribution → `checkFirst: "shapiro-wilk"` and the
  rank-based alternative named in the caveats, instead of guessing.
- Every recommended id is verified against the `ANALYSES` registry.
- `GUIDANCE_QUESTIONS` exports the question flow (id / prompt /
  options) so a future dialog — or the MCP layer — can render/ask it
  without re-deriving the questions.

### 2. Result explanations — `src/stats/report/conclusion.ts` (+187)

`conclusionOf` already explained many analyses; 13 test types
returned `undefined`. Added plain-words cases, each reading only the
stat labels its runner writes (every label verified against the
runner source before writing):

- `shapiro-wilk` — per-group Gaussian / lognormal verdict; a
  non-significant result never claims proof.
- `kolmogorov-smirnov` — D and whether the two distributions differ.
- `binomial-test` — observed vs expected proportion, with the exact
  count and the 95% CI.
- `chi-square-gof` — consistent with / differs from expected proportions.
- `mcnemar` — paired proportions differ, with the paired odds ratio.
- `bland-altman` — bias with sign ("Method A reads on average 0.5
  higher than Method B") and the limits of agreement.
- `roc-curve` — AUC band (excellent … little better than chance) plus
  the Youden cutpoint with sensitivity/specificity.
- `compare-slopes` — slopes differ / parallel-but-different /
  one line fits all.
- `deming-regression` — proportional bias (slope CI vs 1) and
  constant bias (intercept CI vs 0), separately.
- `three-way-anova` — which factors/interactions matter, by name
  (mirrors the `multifactor-anova` pattern).
- `nested-t-test`, `nested-anova` — nested means differ or not.
- `cox-proportional-hazards` — joint model significance (likelihood
  ratio) + concordance + event count.

Deliberately NOT covered: data transforms and utilities
(`transform-data`, `normalize`, `transpose`, `select-transform`,
`monte-carlo`, … — they are not tests and need no conclusion),
`mixed-effects` (complex variance-components result; needs its own
read of the runner), curve-fit specials (`dose-response-special`,
`binding-*`, `enzyme-inhibition` — the default dose-response branch
already covers the EC50/IC50 sentence for the common case),
`principal-component-analysis` / `k-means` /
`hierarchical-clustering` (exploratory, no P value to conclude from),
`multiple-logistic-regression` / `poisson-regression` (coefficient
tables; same follow-up shape as mixed-effects).

## Verification

- **Pre-fix FAIL demonstrated:** with the pins added and
  `src/lib/guidance.ts` absent, `CHECK="guidance v1" node --import
  tsx tests/checks.ts` failed at import with
  `ERR_MODULE_NOT_FOUND ... src/lib/guidance`.
- **Pins:** one new check in `tests/checks.ts`,
  "guidance v1 (seq 94): advisor recommendations + conclusion gaps"
  (+478 lines): 30 advisor scenarios (canonical primaries +
  never-contradicts + registry invariant + question-flow coverage)
  and 14 synthetic-result conclusion assertions (one per new case,
  ROC twice). Pre-fix FAIL → post-fix PASS.
- **tsc:** `npx tsc --noEmit` clean (exit 0).
- **Full `checks.ts` on Hatch:** `All 1769 checks pass.` (exit 0,
  ~10.5 min, under the build lock, `NODE_OPTIONS=--max-old-space-size=2048`;
  log: `~/.helix-2024-phase3-guidance-r2-checks-full.log` — note: two
  `/tmp/helix-*-webr-*` worker dirs vanished mid-run from a /tmp wipe;
  no check failed because of it).
- **Diff:** purely additive — `conclusion.ts` +187,
  `checks.ts` +478, new `src/lib/guidance.ts`. (A `prettier --write`
  on `checks.ts` mid-lane reformatted the whole 72k-line file; it was
  reverted immediately and the pins re-applied without prettier. The
  one prettier reflow it made in `conclusion.ts` was also reverted so
  the diff is only the new cases.)

## Still owed / follow-ups (not in this lane)

- **Full 12-leg gate** (reference, parity, prism, workflows, cargo,
  Mac GUI proof) — runs separately at 2.0.24 batch time, per the
  lane brief. This lane verified tsc + the full `checks.ts` leg only.
- **UI:** no "Which test?" dialog was built — the engine +
  `GUIDANCE_QUESTIONS` are dialog-ready, but a dialog needs Mac GUI
  proof, which is a separate lane.
- **MCP:** no `titer_recommend_test` / `titer_explain_result` tools.
  The workflows header notes Phase 3 agent tools call the workflow
  engine later; Guidance belongs in the same tools batch (Rust bridge
  work — out of scope for this TS-only lane).
- **Conclusion gaps left:** `mixed-effects`,
  `multiple-logistic-regression`, `poisson-regression`,
  dose-response-special / binding / enzyme fits, and the exploratory
  analyses listed above.
- **Merge:** 2.0.24 candidate — do not merge before the batch gate.
  Rebase onto the staging tip at batch time if main has moved.

## Workdir notes

- Clone: `~/workspace/.helix-2024-phase3-guidance-r2/` (branch
  `fix/seq94-guidance-v1`, `node_modules` via `npm ci` from the
  lockfile, `webr-repo/` symlinked from `~/workspace/helix/webr-repo`
  per the repo AGENTS.md harness rule — the symlink is untracked and
  intentionally uncommitted).
- Prior lane's workdir `~/workspace/.helix-2024-phase3-guidance/`
  untouched (clean main checkout, no Guidance code).
