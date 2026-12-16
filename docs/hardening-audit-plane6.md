# Hardening audit R4–R5 surfaces — Plane 6 lane G verdicts

Snapshot: `origin/main` @ `bc400c17` (re-fetched at lane start; disk 2.0 GiB
free at start, so no cargo builds this round — Rust legs deferred by name
per surface). Every PR below was still open at audit time (#156–#175;
#176, lane E docs, appeared during the round and is out of this lane's
scope). Each surface was probed adversarially against its head branch;
lane pins were re-run on heads. Confirmed defects got minimal
fix-forward PRs (FAIL-on-base pin, PASS-on-head); clean surfaces are
pinned with the evidence stated. Ordinary results bit-identical claim
checked per surface. The do-not-fix list (Friedman Dunn tie,
fci/xci [0,0] truncation, etaCI header typo, pzfx comma-decimal
heuristic) was respected — none touched.

## Verdict table

| PR | Surface | Verdict | Evidence |
|---|---|---|---|
| #156 | tables-sort fix | **Fixed in stacked #181** | Sort refusal sound (sole gate `rowOrderForSort`); hex guard complete. But `renameGroup`/`renameSubgroup` left `integerColumns` keyed by old names (probe: `{"A:Y1":true}` stale after A→Alpha), silently disarming the integer guard. Fix + pin in #181. Minor: alert picks the linked-paste wording when bands also stand (refusal still correct). |
| #157 | inset-dense | Clean, pinned | Dedup by full-trace identity matches `vectorTraces`/`exportShapeCount` convention (shared object from the dense layer). Export inset holds full in-window points. Pins pass on head. |
| #158 | hardening pins | Clean | Pins call real helpers (behavior, not mirrors); mutation-sensitive boundaries (anchor insert/delete, zero-budget undo). Main-only by design. |
| #159 | cancel-candidates | Clean, pinned | Conversion notes cover issues + unsupported analyses + graphs-not-transferred (layouts excluded by design: method apply never carried layouts). OLE2 refuses with one alert on both GUI paths (drop and picker). Welcome Learn keys (`guide`/`statistics`/`curve-fitting`) exist in the shell link table. Pins pass. |
| #160 | partials | Clean, pinned | `survivalBandColor` present in every layer (types/project-file/layouts/MCP/builder/panel/match); `fitWidth` rides the required-options path; `OPTIONAL_OPTIONS … satisfies` enforces project-file exhaustiveness. GH k=2 oracle is the Welch-t identity (Python betacf, 2.6e-7); n=2 computes, n=1/identical refused by name. MCP grouped-summary nudge residual stands as disclosed in the PR. Pins 29/29 on head. |
| #161 | visual fixes | Clean, pinned | Overlap sanitized (finite >0 else 1.4) before the range math; top clears peak slot+overlap+0.5 at extremes and single-series (analytic). UI spec non-vacuous (peak bands, inside/top, zero page errors). Range pin update disclosed in-diff. |
| #162 | postland legs | Clean, pinned (cargo deferred) | Library: invalid saves refused with named issues; corrupt store reads empty (disclosed); drop-on-read is documented. Import hookup: slow workflows delay the import job, timeout names it. Rust arg validation not re-run live this round (disk) — #162's own cargo pins stand. Lane pins 30/30. |
| #163 | CIF dedupe | Clean, confirmed stronger | Extended sweep beyond the 200-set pin: **2000 seeded sets (fractional times, forced ties, single-cause, all-censored) bit-identical** to the #145 recurrence (maxDiff 0, 6000/6000 values). Empty+causes zeros; invalid throws (loud). Pins 9/9. |
| #164 | CIF deletion | Clean for engine-reachable inputs | Same op order, bit-identical on finite inputs. One drift: an Infinity time cell passes the engine's `<= 0` check then throws in the canonical validator (previously computed). Loud either way; named, no fix. Engine pins pass. |
| #165 | integration map | Accurate | Spot-checked live: 7/7 head tips match the doc table; every stacked base matches `gh`. Snapshot is dated Plane 5 by construction and will stale as the stack lands. |
| #166 | thumbnail revoke | Clean, pinned | StrictMode: dispose + ref-null, fresh cache on remount. Generation counter revokes in-flight landings after evict/dispose. Residual (visual only): a revoked URL can still be handed to a cancelling preview. Pins pass. |
| #167 | OLE2 spec pins | Clean by design | Mutation sensitivity is at magic level, stated honestly in the spec; fields past the magic are untestable until a reader exists (spec names the fixture a future lane needs). Pins pass. |
| #168 | raincloud/slopegraph | Clean, probed live | Jitter deterministic (classic hash + expanded golden-ratio; two builds byte-equal). Duplicate row titles keep row identity (`customdata` Before#0/#1 distinct; labels display-only). Density XY pools by data-set identity. Pins 15/15. |
| #169 | ln ticks | Clean, pinned | Extremes safe analytically: the ≤1e6/≥1e-6 window gate precedes the power label, so 1e±300 reads e^k; no 3-s.f. collisions inside the window. Note stacking covers same-name notes (the dense screen note uses another name — minor overlap possible). Pins 4/4. |
| #170 | ytitle/paper | **Fixed in stacked #182** | Along-axis clamp was sound; cross-axis centre sat off-sheet for long near-horizontal titles (probe x=1.280, W=200) and the margin reserve exceeded the figure. Fix + pin in #182. Paper precedence verified in code (`paperColor ?? background`) and the panel note fires exactly when transparent+paper both set. |
| #171 | picture bake | Partial — pinned residual | TIFF (undecodable by `createImageBitmap`) falls back whole/unrotated **silently** at user level (documented in code only); fixing needs export-note plumbing, named as remainder. 64 MP guard: exactly 64 MP still bakes (~256 MB canvas) and the decode cost is paid before the guard; tiny crops of huge bitmaps refuse conservatively. Baked PNG placement geometry is sheet-correct. |
| #172 | ln at-risk | Clean, pinned | Loop cap 1200 terminates at float extremes (Infinity comparisons safe); e^k boundaries inclusive via computed powers. Pins 4/4 (hardcoded decimal oracles, not recomputed). |
| #173 | omega CIs | Clean by design, pinned | Negative omega point with CI [0, hi] is deliberate (population ∈[0,1); MBESS-consistent), pinned twice. Total=partial only one-factor (one-way, nested); multifactor total unbounded. GG-df etaCI construction is pre-existing and inherited unchanged; RM-multifactor GG case unpinned (residual). Independent Python noncentral-F oracle in pins; all pass. |
| #174 | tables-MCP | Clean, pinned (cargo deferred) | Refusals throw `jobErr` by name (no silent no-op leaks); integer guard anti-brick: pre-existing same-cell fractions pass, new offenders refuse whole. Cosmetic invalidation exemptions correct (values unchanged). Cargo legs not re-run this round (disk at lane start). Pins pass. |
| #175 | batch dialog | Clean, pinned | Preview is Apply's planner (re-planned live); vanished table/analysis becomes that row's `error:`; invalid defaults refuse in preview and disable Apply. No Playwright run (disclosed in PR). Pins pass. |
| main | linked-block structural edits | **Fixed in this PR** | Interior insert/delete (row/col), block-scattering permutations, and non-anchor block-column drops kept the stale span on main — the same tear class #156 fixed for sort. Link now goes (values stay); at/above/outside edits keep shifted links. Pin FAIL on `bc400c17`, PASS here; checks.ts 2221/2221, tsc/lint clean. |

## What did not run, and why

- **Cargo**: disk was 2.0 GiB free at lane start (< 6 GiB rule), so no Rust
  builds/tests this round. No Rust was touched by the three fixes here.
  #162/#174 Rust legs rest on their PRs' recorded runs; staging gate
  re-runs them.
- **Playwright**: no browser runs (no UI surface changed by the fixes
  beyond placement math pinned headlessly). `mcp/discovery.json`
  untouched.
- **Full `npm test` on stacked fix branches**: targeted pins + tsc +
  eslint + (audit PR) the checks.ts leg (2221/2221). Staging gate owns
  the full suite at landing.

## Fix-forward PRs from this audit

- #181 (`plane6/hardening-tables-rename`, base `plane4/hardening-tables-sort`):
  group/subgroup renames carry `integerColumns`.
- #182 (`plane6/hardening-ytitle`, base `plane5/ytitle-paper`): Y-title
  cross-axis clamp + margin-reserve cap.
- This PR (`plane6/hardening-r4r5`, base `main`): linked-block interior
  structural-edit guards + this verdict map.
