# Integration map — Plane rounds 2–5 open-PR stack (as of Plane 5 lane D)

Snapshot: `origin/main` @ `bc400c17` (Titer 2.3.0, build 70). Every PR below
was re-read live (`gh pr view` number/title/head/base/mergeable/files) at
Plane 5 lane D start and re-verified at close. All 27 pre-existing open PRs
report `MERGEABLE` against their stated base — that flag is GitHub's against
the *base branch*, not against a future merged `main`; it does not predict
sequential-landing conflicts (see hotspots).

Held, do not land: **#132** (`plane/plugin-security`). Its publisher key was
destroyed; a fresh-key ceremony with Smit is pending. Nothing in this map
depends on #132, and no lane should generate a replacement key.

This round adds two PRs from lane D: **#164** (CIF dedupe deletion, stacked
on #145) and **#165** (this document, `plane4/integration-prep`, base `main`).
Other Plane 5 lanes' PRs are added to §1 as they appear; re-verify before
using the map at staging time.

Doc location note: root `*.md` files are curated release docs
(`REBASE-LOG.md` is the landing log). No existing staging-map convention was
found in the repo, so this map lives in `docs/` per the lane brief.

## 1. Topological order (every stacked base respected)

### 1a. Main-based PRs (base = `main`)

| PR | Head branch | Head tip | Behind `main` |
|---|---|---|---|
| #132 HELD | `plane/plugin-security` | `39d552f26` | 39 (base `f9a5c271`) |
| #139 | `plane2/tables-surface` | `d81b9e65e` | 39 (base `f9a5c271`) |
| #140 | `plane2/guidance-workflows` | `c6a720330` | 0 |
| #141 | `plane2/heatmap-mv-grouping` | `5ad7a30bc` | 0 |
| #142 | `plane2/analysis-surface` | `3d278918e` | 0 |
| #143 | `plane2/graph-text-legend` | `adada7573` | 0 |
| #144 | `plane2/navigator-zoom` | `4b1739300` | 0 |
| #145 | `plane2/format-remainders` | `de8c5a807` | 0 |
| #146 | `sweep128/store` | `11a28f710` | 0 |
| #147 | `sweep128/graphs` | `c9b00fb4a` | 0 |
| #148 | `plane3/axis-frame-inspector` | `258c9f7a4` | 0 |
| #149 | `plane3/axis-scales` | `614e3cd2a` | 0 |
| #150 | `sweep128/stats-lib-rust` | `70710998e` | 0 |
| #151 | `plane3/survival-small-format` | `fe3305c68` | 0 |
| #152 | `plane3/bar-xy-appearance` | `cfb5ee400` | 0 |
| #153 | `plane3/xy-lines-envelopes` | `389afbe92` | 0 |
| #154 | `plane3/layout-objects` | `bdfb09184` | 0 |
| #155 | `plane3/remainders-round12` | `49abcc50e` | 0 |
| #158 | `plane4/hardening-pass` | `b7c7f616e` | 0 |
| #159 | `plane4/cancel-candidates` | `47e74bc8f` | 0 |
| #161 | `plane4/visual-proof` | `d531374c3` | 0 |
| #164 (R5-D) | `plane5/cif-dedupe-deletion` | stacked, see §1b | — |
| #165 (R5-D, this doc) | `plane4/integration-prep` | `bc400c17` + doc | 0 by construction |

### 1b. Stacked PRs (base = another PR's branch)

| PR | Head → Base | Base tip it sits on | Retarget when base lands |
|---|---|---|---|
| #156 | `plane4/hardening-tables-sort` → `plane2/tables-surface` (#139) | `d81b9e65e` | → `main` |
| #157 | `plane4/hardening-inset-dense` → `plane3/xy-lines-envelopes` (#153) | `389afbe92` | → `main` |
| #160 | `plane4/partials-completion` → `plane3/bar-xy-appearance` (#152) | `cfb5ee400` | → `main`; **also merged #151 `fe3305c68` + #148 `258c9f7a4` into its branch** — landing #148/#151 first makes its carried hunks duplicates to drop (§3) |
| #162 | `plane4/postland-legs` → `plane2/guidance-workflows` (#140) | `c6a720330` | → `main` |
| #163 | `plane4/cif-dedupe` → `plane3/remainders-round12` (#155) | `49abcc50e` | → `main`; lib hunk may already be applied by #164 — see §4 |
| #164 (R5-D) | `plane5/cif-dedupe-deletion` → `plane2/format-remainders` (#145) | `de8c5a807` | → `main` after #145; before #163 retarget (§4) |

### 1c. Recommended landing sequence

Bases before everything stacked on them; within the main-based tier any
order works mechanically, but landing the §3 hotspot-heavy PRs earlier
surfaces union conflicts while their authors' pins are fresh:

1. Tier 0: #139 (39 behind `main` — rebase first), #140–#155, #158, #159, #161, this doc PR. (#132 held indefinitely.)
2. Tier 1 (after their bases): #156 after #139; #157 after #153; #160 after #152 (+#148/#151 already merged into its branch); #162 after #140; #163 after #155; #164 after #145 and before #163's retarget (§4).
3. Retarget each stacked PR to `main` **as its base lands**, not after all tiers — otherwise its diff grows stale-base noise.

Stale-base warning: #132 and #139 sit on `f9a5c271`, 39 commits behind
`bc400c17`. Expect a real rebase (not just retarget) for #139 before landing;
#156 inherits that rebase.

## 2. Conflict hotspots (files touched by ≥2 open PRs)

From `gh pr view --json files` for #132, #139–#163 plus diff stats.
`tests/checks.ts` dominates: **16 PRs edit it** (§3).

| File | PRs | Count |
|---|---|---|
| `tests/checks.ts` | 140, 141, 142, 143, 145, 146, 147, 148, 149, 150, 151, 153, 155, 159, 160*, 162 | 16 |
| `src/lib/project-file.ts` | 139, 142, 143, 146, 148, 149, 151, 152, 153, 154, 155, 160* | 12 |
| `src/store/types.ts` | 139, 142, 143, 147, 148, 149, 151, 152, 153, 154, 155, 160* | 12 |
| `src/store/mcp-graphs.ts` | 140, 142, 143, 148, 149, 151, 152, 153, 154, 155, 160* | 11 |
| `ROADMAP.md` | 142, 147, 151, 152, 153, 155, 160* | 7 |
| `src/views/graphs/graph-view.tsx` | 142, 143, 144, 148, 149, 152, 160 | 7 |
| `src/lib/saved-layouts.ts` | 143, 147, 148, 149, 151, 152, 160 | 7 |
| `src/views/graphs/format-panel.tsx` | 143, 148, 149, 152, 153, 160 | 6 |
| `src/views/graphs/graph-figure.ts` | 142, 148, 149, 152, 160 | 5 |
| `src/views/graphs/plot-helpers.ts` | 143, 147, 149, 152, 153 | 5 |
| `src-tauri/src/analysis-params-schema.json` | 140, 145, 150, 160* | 4 |
| `src/store/use-project-store.tsx` | 140, 146, 154, 155 | 4 |
| `src/views/graphs/index.ts` (graph registry) | 141, 147, 152, 155 | 4 |
| `src-tauri/src/mcp/args.rs` | 145, 154, 159, 162 | 4 |
| `src/views/graphs/format-sections-style.tsx` | 151, 152, 153, 160 | 4 |

* #160's counts include hunks it merged in from #148/#151 (see §1b); on
retarget those drop out.

Named files checked explicitly: `src/lib/dataset.ts` is touched by **one**
PR (#141) — not a hotspot today. `src/lib/template.ts` by #142+#159;
`src/lib/templates.ts` by #143 only. `src/store/mcp-graphs.ts` (11×) is the
second-worst hotspot after `project-file.ts`/`types.ts`. The graph registry
(`src/views/graphs/index.ts`, 4×) accumulates new graph types — #152 adds
`xy-box`, #155 adds `competing-risks-cif` and moves registry 62→63 keys /
pickers 54→55 / README 59 graph types (54 pickers) → 60 graph types (55);
each landing renumbers the count pins the next PR asserted.

All remaining ≥2-PR files (64 files total touch ≥2 PRs: 41 at 2×, 8 at 3×,
plus the table above) were inventoried during this lane; the staging gate's
sequential merges will surface them in landing order. The 2× pairs most likely to need manual union are the
`#151+#160` format-section files (already resolved inside #160's branch)
and `#147+#161` (`density-plot.ts`, `tests/parity2/graph-types.ts` — #161's
body already discloses its parity-pin change there).

## 3. `tests/checks.ts` exception inventory (complete)

Every PR's disclosed edits, verified against its diff (hunk anchors are
old-side line numbers vs its stated base). PRs with **zero** edits are
listed so the inventory is exhaustive.

**With edits (16):**

- **#140** (3 hunks): `:36420` mixed-DF wizard pin; `:36476` MCP DF forwarding; `:36489` seq-181 DF choice. Also ports `src/stats/types.ts`/`project-file-params.ts` hunks.
- **#141** (2 hunks, 2 pins): `:63775` and `:63839` seq-331 pins updated for seq 359 dummy-coding changes (Sex dummy names, two-level offers).
- **#142** (2 hunks): `:18702` checklist coverage-boundary pin (+14 names, chi-square removed); `:18724` same check. Plus `ROADMAP.md` 1 line.
- **#143** (1 hunk): `:55646` gallery/template pin. Plus `src/lib/templates.ts`.
- **#145** (2 hunks + 2 sibling files): `:37780` + `:37803` one element `"competing-risks"` added to the exact Multiple-Variables offerings list (Cox-wizard check); `tests/checks/ai-mcp-descriptions.ts:72` (`.pzf` in merge list, 61→62 analysis types); `tests/mcp-coverage-180.ts:266` (61→62).
- **#146** (2 hunks): `:262` import for the store-caps pin; `:32864` seq-430 clipboard pin (+26 lines, additive).
- **#147** (3 hunks, all additive): `:24344` thinning-note pin; `:27253` perf pin; `:70844` bug138 pin. Plus `ROADMAP.md` track-15 count 718→722 L.
- **#148** (2 hunks, +2 lines): `:25` import + `:86705` register call for `tests/plane3/axis-frame-inspector.ts`.
- **#149** (1 hunk, one token): `:24456` bogus unknown scale `"ln"` → a still-bogus value, because seq 403 makes `ln` a real scale.
- **#150** (3 hunks): `:27835` + `:27886` seq-551 leg list unioned (`updates`, `parity2`, `stress`) with both assertion blocks kept; `:56212` dev-URL pin.
- **#151** (1 hunk): `:43365` Match-pin significance-keys deep-equal (+`sigEndLength`, `sigLabelPosition`, `sigLabelColor`). Plus `ROADMAP.md` count.
- **#153** (2 hunks): `:87429` dense-export pin; `:87443` fuzz-L8 FINDING pin superseded (seq 371 fixes the stride-thinning it pinned). Plus `ROADMAP.md` count.
- **#155** (4 hunks): `:37812` Cox-wizard offerings list +`"competing-risks-cif"` (same check #145 edits — §4); `:82095`/`:82108` seq-724 menu labels (+“Add Results Panel”); `:82907` README graph-type count 59→60 (54→55 pickers). Plus `README.md`, `ROADMAP.md` (format-sections-data 718→746 L), `tests/reference.json` (+96 lines, 6 new stat rows × 4 goldens).
- **#159** (1 hunk): `:55489` seq-702 pin — ZIP `.pzm` message now says it *can* apply method files (seq 329).
- **#160** (3 hunks vs #152 — **none its own lane's**): `:25`, `:43365`, `:86705` are exactly #148's and #151's hunks carried by its merges. Its own lane made no `checks.ts` edit. On retarget after #148+#151 land, all three drop.
- **#162** (11 hunks vs #140): tool-inventory counts (28/80/108 → 29/82/111; analyses 15→18; chat defaults 31→32) at `:74265`, `:74275`, `:74293`, `:74329`, plus count-bearing lines inside flow checks `:72517`, `:72528`, `:74008`, `:74233`, `:74903`, `:76232`, `:1684`. Plus `tests/checks/ai-mcp-descriptions.ts:51`, `tests/mcp-coverage-180.ts:46,265,784`, `README.md`.

**Zero edits (10):** #132 (but see below), #139, #144, #152 (ROADMAP
count only), #154, #156, #157, #158, #161 (parity pin in
`tests/parity2/graph-types.ts` instead), #163 (no `checks.ts` change; its
diff is the canonical lib + `tests/plane4/cif-dedupe.ts`).

**#132 known gate follow-up (not an edit):** its body reports
`plugin-panel-598-heal-refresh` (`tests/checks.ts:68908` on its base)
fails 2208/2209 because the check builds an *unsigned* fixture the lane
now refuses. Fix is gate-side (Atlas): sign the fixture or update the
expectation. #132 stays held regardless.

**Count drift warning:** checks.ts totals cited in PR bodies (2209 on
`f9a5c271`-era bases, 2221/2223 on `bc400c17` bases) differ because bases
differ, not because pins were added/removed at scale. Sequential landings
will move the total again; judge by named-pin results, not the headline.

## 4. Certain mechanical conflicts (documented, not pre-fixed)

No separate mechanical fix PRs were opened: each conflict below needs its
stack landed (or two specific PRs landed) before it can be resolved
without creating a new speculative conflict. They are mechanical unions
at sequential-merge time.

1. **#145 × #155, Cox-wizard offerings list** (`tests/checks.ts:37780` vs
   `:37812`, same check). Both append one element to the same exact list.
   Resolution: union both elements (`"competing-risks"`,
   `"competing-risks-cif"`). Certain if both land from their current tips.
2. **#163 lib × #164 lib** (`src/lib/competing-risks-cif.ts`). #164 adds
   the file byte-identical to #163's tip. Landing order in #164's body
   avoids a content conflict: #145 → #164 → #163-retargeted (drop lib
   hunk, keep `tests/plane4/cif-dedupe.ts`), or #155+#163 → #164-retargeted
   (drop lib-addition hunk). One identical-add collision either way.
3. **#160 carried hunks** (`:25`, `:43365`, `:86705`). Identical to
   #148/#151. Drop on retarget after those land; keeping them double-applies.
4. **ROADMAP.md line-count pins** (#142, #147, #151, #152, #153, #155,
   #160): each PR pins track-15 line counts to its branch's file lengths.
   Every landing shifts lengths for the next. Mechanical recount per landing.
5. **README graph-type count** (#155: 59→60/54→55; #162 also edits
   `README.md`): sequential count updates at landing.

## 5. What was not verified

- No test merges were attempted. `MERGEABLE` above is GitHub's
  base-relative flag at snapshot time; sequential-landing conflicts beyond
  §4 are the staging gate's to surface.
- Seq texts are not in the repo; scopes here are from PR bodies/diffs only.
- Plane 5 lanes A–C PRs, if opened after this snapshot, are not in §1 —
  re-run the §1 queries at staging time and append them (bases respected
  the same way). #164 and this doc PR are the only R5 additions at close.
