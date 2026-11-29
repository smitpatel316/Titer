# FlowJo v10 `.wsp` workspace writer (F3-wsp)

**Status:** implemented, pinned in `tests/checks.ts` (`flow-f3-wsp`).
**Writer:** `src/flow/workspace.ts` (`buildFlowWorkspace`).
**Tool:** `titer_export_flow_workspace` (`export-flow-workspace` job,
`src/store/mcp-flow.ts` → `src/store/mcp-dispatch.ts` → `src-tauri/src/mcp.rs`).

## What it writes

A FlowJo v10 `.wsp` XML document, single group ("All Samples" unless
the caller names another), experimental:

```
Workspace (version="20.0", flowJoVersion="10.6.2", curGroup="All Samples")
├── Matrices            — one transforms:spilloverMatrix per compensated sample
├── Groups              — one GroupNode ("All Samples") listing every sample
└── SampleList
    └── Sample
        ├── DataSet            — uri="file:<sourcePath>", sampleID
        ├── Transformations    — one GatingML transform element per transform ref
        ├── Keywords           — $TOT, $PAR, $PnN, $CYT, $FIL
        └── SampleNode         — the root population; Subpopulations hold the tree
            ├── Population     — name, count attr, Gate, Subpopulations, Statistics
            ├── AndNode / OrNode / NotNode — boolean gates, with Dependents
            └── ...
```

## Sources (files only, never decompiled FlowJo)

- **FlowKit** (`whitews/FlowKit`, `src/flowkit/_utils/wsp_utils.py`) —
  the element tree, the `ID<sample><n>` gate ids, the `Comp-` dimension
  prefix rule (except FSC-/SSC-/Time), the spilloverMatrix and transform
  shapes, boolean gates as `AndNode`/`OrNode`/`NotNode` with
  `Dependents`/`Dependent name="<path>"` (path = slash-joined population
  names from the sample root), and the group/sample/member layout.
- **Gating-ML 2.0** (ISAC Recommendation, 2015-03-16, Spidlen et al.) —
  the gate grammar under the `gating:` namespace: RectangleGate
  (dimensions with `gating:min`/`gating:max`), PolygonGate (dimensions +
  `vertex`/`coordinate`), EllipsoidGate (dimensions + `mean` +
  `covarianceMatrix` + `distanceSquare`), QuadrantGate (`divider` +
  `value`, `Quadrant` + `position`/`divider_ref`/`location`), BooleanGate
  (`and`/`or`/`not` + `gateReference`).
- **CytoML / flowWorkspace** docs — the group/sample/gate hierarchy and
  the "one gate tree per sample; groups only list members" rule.
- A public real FlowJo 10.0.7r2 `.wsp` — the `Workspace` attributes,
  the Gating-ML namespace URIs and `schemaLocation`, `Population`
  `count` attributes.

## Gate mapping

| Titer predicate | `.wsp` form |
|---|---|
| `range` | 1-D `RectangleGate` (one dimension, `min`/`max` only when bounded) |
| `rect` | 2-D `RectangleGate` (both dimensions `min` + `max`) |
| `polygon` | `PolygonGate` (dimensions + `vertex`/`coordinate` in order) |
| `ellipse` | `EllipsoidGate`: `mean` = centre; covariance = R(θ)·diag(rx², ry²)·R(θ)ᵀ; `distanceSquare` = 1; plus `custom_info a=rx b=ry rotation="θdg"` after the spec's example 19 |
| `quadrant` | `QuadrantGate`: one divider per axis (`value` = threshold), one `Quadrant` child for the selected quadrant; `position` locations sit a small step off the threshold on the right side (any value on that side defines the same quadrant, Gating-ML §5.4.1) |
| `boolean` | FlowJo's `AndNode`/`OrNode`/`NotNode` under `Subpopulations`; operands named by slash-joined path from the root (FlowKit's convention) |

Gate geometry is written in the sample's stored (compensated +
transformed) space — the values the gating lane evaluates and the plot
shows. FlowJo stores gate boundaries untransformed, so a consumer that
re-applies the sample's transforms must invert them first (FlowKit does
exactly this on import).

## Statistics

Each gated population carries its `count` attribute plus a
`<Statistics>` block: `Count`, `% Parent`, `% Grandparent`, `% Total`,
and one `<param> <label>` row per parameter (median, mean, geo mean,
SD, CV %, robust SD, robust CV %, min, max, p10, p25, p75, p90; null
values omitted). The root population's count rides on the `SampleNode`
as a `count` attribute. FlowJo recomputes statistics on load — this
block is Titer's stored record of the values it computed, in full
double precision (`String(n)` round-trips exactly).

Statistics are included only when the executor can compute them: the
stats engine evaluates 1-D range gates only, so a sample whose tree
holds any geometry gate — or whose event columns are not loaded —
exports without statistics and says so in `warnings` instead of failing
the export. The writer itself warns when a gated sample arrives with
no statistics supplied.

## Limits (experimental writer)

- **Hyperlog has no `.wsp` transform form** in FlowKit's supported set
  (linear / log / logicle / biex / fasinh), so a hyperlog transform is
  omitted with a warning — never silently rewritten as logicle. The
  gates are still written in stored space.
- **`log` maps approximately**: Titer's log carries (T, M, base, floor);
  the GatingML `log` element carries (offset, decades), written as
  offset = floor, decades = M.
- **No layout, no graphs**: `<Graph>` / layout elements are out of
  scope; the file carries samples, gates, compensation, transforms,
  keywords and statistics only.
- **No product `.wsp` reader**: the round-trip check uses a test-only
  parser in `tests/checks.ts`. FlowJo compatibility of the emitted
  bytes is by construction from the sources above (FlowKit's exporter
  shape + Gating-ML 2.0), not by opening the file in FlowJo.
- **Single group only**; group-level gates are not written (the
  per-sample trees carry the gates, as FlowKit's exporter does).
- Boolean operands must be siblings sharing one parent, must not be
  the root (it has no gate path) or the boolean population itself;
  population names must be unique within a sample (boolean gates
  reference them by path).

## Golden file

`tests/testdata/flow-workspace-golden.wsp` pins the writer's bytes for
the pin fixture (two synthetic samples, fixed `modDate`). Regenerate
with `CHECK=flow-f3-wsp REGEN_GOLDEN=1 node --import tsx
tests/checks.ts` after an intentional format change — never hand-edit
the golden file.
