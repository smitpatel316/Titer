# Cross-route equivalence tests

These tests run the same operation through Titer's three routes —
the native UI store actions, MCP dispatch (`src/store/mcp-dispatch.ts`
and its handler modules), and workflows (`src/workflows/run.ts`,
`WorkflowHost`) — and assert the results agree. They exist because a
fix that lands on one route can silently miss another.

## Running

```sh
node --import tsx tests/equiv/<lane>.ts   # one lane
npm run test:equiv                        # all lanes, L0–L6
```

Exit code is the verdict (nonzero on any failure). `npm test` runs
`test:equiv` as its last leg, and the scoped gate offers an `equiv`
leg (`npm run gate:scope -- equiv`), so the lanes execute in CI and
at the gate — a pinned divergence that gets fixed, or a regression
they exist to catch, turns the gate red instead of rotting silently.

## Shared pieces (L0)

- `fixture.ts` — `buildElisaFixture()`: one deterministic synthetic
  ELISA XY table (10 standards × 2 replicates, 4 unknowns × 2
  replicates, one excluded point) generated from a known 4PL truth
  (`EXPECTED_4PL`) with a seeded LCG jitter. Returns the store
  `TableData`, the MCP `create-table` args, and the workflow-host
  args for the same logical table, so every lane starts from
  identical input on every route.
- `normalize.ts` — `normalizeForCompare(value)`: replaces generated
  ids (values, substrings, and object keys) with structural
  placeholders assigned in traversal order, drops exact-named
  timestamp/duration fields, and sorts object keys. Fitted numeric
  values are never altered; meaningful state such as `revision` and
  option fields such as `xElapsedFormat` are compared, not dropped.
- `harness.ts` — `test()` registry, `captureRoute()` (ok/error
  records so failure shapes compare), and `compareRoutes()` /
  `assertRoutesEquivalent()` built on normalize + deep-compare.

## Tolerance policy

Exact for ids (after normalization) and structure. Numbers in the
compared payload — fitted values, params, and counts alike — compare
with a 1e-9 relative tolerance across routes (same engine expected);
lanes assert exact params/counts separately where they matter.
Loosening the tolerance needs a justification in the lane's PR body.

## Divergence protocol

If routes diverge, do not fix production code from an equivalence
lane and do not leave a red test. Pin the divergence as a documented
expected-divergence test instead:

- the test name contains `DIVERGENCE`,
- a comment records the exact current values per route and why,
- assertions check those exact values (suite stays green),
- the lane reports `equivalent: false` with each divergence and its
  exact values.

Known divergence (L0 smoke, pinned as a test): MCP `create-table`
with data drops the `TableData.excluded` marks — UI store keeps
`["4,2"]`, MCP create yields `undefined` — because the create branch
builds fresh data with no place for carried marks. The workflow host
route carries the full `TableData`; a follow-up MCP `write-table`
can set the marks.
