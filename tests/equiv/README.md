# Cross-route equivalence tests

These tests run the same operation through Titer's three routes —
the native UI store actions, MCP dispatch (`src/store/mcp-dispatch.ts`
and its handler modules), and workflows (`src/workflows/run.ts`,
`WorkflowHost`) — and assert the results agree. They exist because a
fix that lands on one route can silently miss another.

## Running

```sh
node --import tsx tests/equiv/<lane>.ts
```

Exit code is the verdict (nonzero on any failure). Lanes are
standalone files; there is no runner that aggregates them yet.

Merge order: the L0 fixture lane (`test/equiv-l0-fixture`) lands
first. L1–L6 build on its `fixture.ts`, `normalize.ts`, and
`harness.ts` and branch from it.

## Shared pieces (L0)

- `fixture.ts` — `buildElisaFixture()`: one deterministic synthetic
  ELISA XY table (10 standards × 2 replicates, 4 unknowns × 2
  replicates, one excluded point) generated from a known 4PL truth
  (`EXPECTED_4PL`) with a seeded LCG jitter. Returns the store
  `TableData`, the MCP `create-table` args, and the workflow-host
  args for the same logical table, so every lane starts from
  identical input on every route.
- `normalize.ts` — `normalizeForCompare(value)`: replaces generated
  ids with structural placeholders, drops timestamp/duration fields,
  and sorts object keys. Fitted numeric values are never altered.
- `harness.ts` — `test()` registry, `captureRoute()` (ok/error
  records so failure shapes compare), and `compareRoutes()` /
  `assertRoutesEquivalent()` built on normalize + deep-compare.

## Tolerance policy

Exact for ids (after normalization), structure, and params. Fitted
numeric values compare with a 1e-9 relative tolerance across routes
(same engine expected). Loosening the tolerance needs a justification
in the lane's PR body.

## Divergence protocol

If routes diverge, do not fix production code from an equivalence
lane and do not leave a red test. Pin the divergence as a documented
expected-divergence test instead:

- the test name contains `DIVERGENCE`,
- a comment records the exact current values per route and why,
- assertions check those exact values (suite stays green),
- the lane reports `equivalent: false` with each divergence and its
  exact values.

Fixed divergence (seq 757): MCP `create-table` used to drop the
`TableData.excluded` marks — UI store kept `["4,2"]`, MCP create
yielded `undefined`, and the 4PL fit silently included the excluded
point (N=10, EC50 3.121 vs UI N=9, EC50 3.164). Create now carries
`excluded` (and `cell_backgrounds`) end to end; L0/L1/L6 pin the
parity instead.
