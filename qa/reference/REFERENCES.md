# Screenshot-test references

Reference images for the screenshot-similarity cases (`e2e/mcp/cases_screenshot.py`,
inventory §4). A case compares the live export against the reference for its
platform under the L8 normalized rule (`e2e/compare.py` — similarity, never
byte-equality). The `.gitignore` allowlist admits ONLY `*.png` / `*.svg`
directly under a `reference/` dir; everything else non-md under `qa/` stays
ignored, so a reference lands only when a lane deliberately puts it there.

Layout: `qa/reference/<case>/{linux,mac}.{png,svg}` — PNG is the 300 DPI
export (2000×1437 for the survival graph), SVG is the 640×460 export.

## Committed

| Case | Files | Platform | Provenance |
|---|---|---|---|
| `l8-survival` | `mac.png`, `mac.svg`, `linux.png`, `linux.svg` | Mac + Linux | Real exports from the L8 --compare lane (Nov 17, 2026): Mac = v1.6.0 GUI export of `survival.pzfx` → Survival Curve (defaults); Linux = headless MCP export of the same file via `titer_build_graph(survival)` + `titer_export_graph`. Hashes verified against `l8-compare.md` §1: PNG Mac `67b6c6c3…`, Linux `7b5cdd25…`; SVG Mac `38728dff…`, Linux `ebcf9488…`. L8 numbers reproduced by `e2e/compare.py`: PNG 95.804% identical, mean abs RGB 5.998, 0 far, 0 isolated; SVG max numeric delta 13 px, 46/46 texts identical. |
| `q20` | `linux.png`, `linux.svg` | Linux | Linux-captured 2026-11-19 (PNG sha `d539de6dd37bc4b0…`; mean-error on ABCD fixture, 300 DPI PNG + SVG); Mac reference owed. |
| `q31` | `linux.png`, `linux.svg` | Linux | Linux-captured 2026-11-19 (PNG sha `5afc6518156627c5…`; xy-scatter, 4 log-X dose points, no curve); Mac reference owed. |
| `q38-box` | `linux.png`, `linux.svg` | Linux | Linux-captured 2026-11-22 from main-tip code (PNG sha `56bbf423ab7dfba9…`; box-violin on q38 fixture); Mac reference owed. |
| `q38-violin` | `linux.png`, `linux.svg` | Linux | Linux-captured 2026-11-22 from main-tip code (PNG sha `630c84c5f68cf444…`; box-violin on q38 fixture); Mac reference owed. |
| `q38-individual` | `linux.png`, `linux.svg` | Linux | Linux-captured 2026-11-19 (PNG sha `7d18660aa9c8e160…`; individual on q38 fixture); Mac reference owed. Identical render to `q61` (same fixture + graph type) — same bytes. |
| `q38-pie` | `linux.png`, `linux.svg` | Linux | Linux-captured 2026-11-19 (PNG sha `3ea7784bd0de640c…`; pie on q38 fixture); Mac reference owed. |
| `q38-donut` | `linux.png`, `linux.svg` | Linux | Linux-captured 2026-11-19 (PNG sha `0b066f323486453f…`; donut on q38 fixture); Mac reference owed. |
| `q39-scatter` | `linux.png`, `linux.svg` | Linux | Linux-captured 2026-11-18 (PNG sha `e3a6c824ab832391…`; xy-scatter on q39 fixture); Mac reference owed. |
| `q39-bar` | `linux.png`, `linux.svg` | Linux | Linux-captured 2026-11-19 (PNG sha `c1c4990cc97f874b…`; xy-bar on q39 fixture); Mac reference owed. |
| `q39-area` | `linux.png`, `linux.svg` | Linux | Linux-captured 2026-11-19 (PNG sha `ef724fa05f300ccc…`; xy-area on q39 fixture); Mac reference owed. |
| `q61` | `linux.png`, `linux.svg` | Linux | Linux-captured 2026-11-19 (PNG sha `7d18660aa9c8e160…`; individual-values on ABCD); Mac reference owed. Identical render to `q38-individual` (same fixture + graph type) — same bytes. |

Ported to main by seq 184 (Dec 4, 2026, base `e212f391`, 2.0.24 candidate)
from `check/e2e-conversion`; every PNG sha above re-verified against the
committed files at port time. Linux references are from Nov 18–22 code; the
live re-render check against current main code is the lane's verification
step — if a reference fails the L8 rule against a current render it is
re-captured with `bash e2e/mcp/run-screenshot.sh --capture`, never hand-edited.

## Owed (no reference committed yet — the case SKIPs its similarity half)

| Case | Linux reference | Mac reference |
|---|---|---|
| `q23` (mean-error + t-test bracket) | none — MCP export never draws significance brackets (documented delta, `src/store/mcp-export.ts`); the bracket check is GUI/device-route only, so there is no MCP reference to capture | owed — Mac slot (GUI/device route) |
| `q20`, `q31`, `q38-box`, `q38-violin`, `q38-individual`, `q38-pie`, `q38-donut`, `q39-scatter`, `q39-bar`, `q39-area`, `q61` | committed (see above) | owed — Mac slot |

The geometry half of every case above runs with NO reference (bar bands,
bracket runs, curve-vs-points coverage are asserted from the live export's
own pixels), so an owed reference costs only the similarity half, never the
whole case. Capture Mac references on the Mac slot with
`bash e2e/mcp/run-screenshot.sh --capture` (it writes `mac.{png,svg}` there;
Linux capture writes `linux.{png,svg}`).
