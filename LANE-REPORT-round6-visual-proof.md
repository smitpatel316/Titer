# Lane report — Plane Round 6, Lane C: visual proof of Round 5 surfaces

- **Base:** `origin/main` `bc400c17` (fetched this session). Feature branches
  rendered from their own tips in disposable worktrees; none edited.
- **Surfaces:** raincloud/slopegraph + density/ridgeline on XY/MV from
  `plane5/graph-types-main` (#168, `fda3a570`); eyedropper from
  `plane2/graph-text-legend` (#143, `adada757`); picture crop/rotate export
  from `plane5/graph-picture` (#154 + #171, `8ce19912`).
- **Method:** synthetic data only; Vite + headless Chromium renders;
  screenshots inspected as images; figure traces read from the live Plotly
  elements; picture export verified by sampling baked pixels, not screens.

## What I saw, per surface

**Raincloud (ties).** The half-violin sits right of each category, the box
and jittered points left. With 14 of 20 values tied at 5, the tied points
spread along the box's bottom edge (standard beeswarm offsets) and none
spill across the category line or past the box band; the one-value series
draws its lone point with the "fewer than 2 values" note. The explicitly
`classic`-style render is pixel-identical (classic is the default);
the standard style's ±0.15 band is verified by code read + the band
assertion rather than a separate screenshot. Clean.

**Slopegraph, 100 clustered items — defect.** Before values packed into
10–16 for 100 items: both endpoint label columns printed straight over
each other as unreadable blobs, while the lines themselves were fine.
The shipped guard counts items (500), so clustered data defeats it.

**Slopegraph, 8 items with ties — defect (minor).** The two items tied at
Before=10 (and two at After=19) had their same-side labels on top of each
other; everything else read cleanly.

**Ridgeline on XY — defect.** The top ridge's crown was clipped flat at
the plot top on every render, including defaults. Every ridge peaks at
slot + overlap (1.4 default); the y range allowed only half a slot above
the top slot.

**Density on XY with grouped replicates — clean.** Replicates Y1 (near 0)
and Y2 (near 10) pooled into one bimodal A curve with humps at both
clusters; B stayed single-humped. Pooling matches Titer's set reading.

**Density on MV — clean.** Only the chosen variable (Resp) drew, as one
curve labelled Resp; the Dose decoy never became a series.

**Eyedropper (#143) — clean under a disclosed mock.** Headless Chromium's
real picker needs a human OS gesture, so only `EyeDropper.open()` was
mocked. Present: the colour menu gains separator + "Pick Color from
Screen…", and the mocked hex `#12a34a` reached the swatch callback
verbatim. Absent (`EyeDropper` deleted): no separator, no item,
`supported=false`, pick `null`. Cancel and non-hex answers apply nothing.

**Picture crop/rotation export (#154/#171) — pixels correct, one defect.**
Sampling the baked pixels of the synthetic quadrant picture: crop-only
kept the left-half content (red over blue); +90° turned quadrants
clockwise (blue/red/yellow/green), −90° counter-clockwise; crop+90° put
red right and blue left in both the bake and the merged export layout;
30° baked to the 224×187 bounding box. Defect: a 200×100 turn at exactly
90° baked 101px wide (`cos(90°)≈6e-17` defeating the `ceil`), leaving a
transparent sliver column stretched into the box.

## Outcomes

- #180 (stacked on #168): ridgeline range-top fix + slopegraph label
  de-overlap/omission. Pins `tests/plane6/graph-types.ts` 6/6 (1–4 fail
  on `fda3a570`); Playwright 6/6; plane5 pins 15/15; `checks.ts` failure
  set identical to base (58 pre-existing webr-repo env failures).
- #184 (stacked on #143): eyedropper regression spec only, 3/3.
- #186 (stacked on #171): bake `ceil` epsilon + pixel spec; 6/6 with
  #171's own spec; plane5 picture pins 5/5; tsc/lint clean.

Screenshots (inspected; ~0.9 MB total): `/tmp/plane6-shots/168-*.png`,
`/tmp/plane6-shots/171-crop-rot90.png`, `/tmp/plane6-{raincloud,slope100,
slope8,ridgelinexy,densityxy,densitymv}.png`,
`/tmp/plane6-eyedropper-{present,absent}.png`,
`/tmp/plane6-graph-picture.png`.

Residuals: log-scale slopegraphs keep plain at-value labels (pre-existing);
de-overlap spacing estimates plot height/autorange padding; the native
EyeDropper dialog itself remains unproven headlessly (wiring proven with
the disclosed mock).
