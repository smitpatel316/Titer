# Conversion regression gate

Atlas runs this against a disposable desktop instance with MCP enabled and
all tool groups granted. Launch the instance with a public `.hlx` fixture
passed as the file argument. Use an app-data directory named
`e2e-home-mcp` or prefixed with that name. Pass the discovery file created
inside that profile. The runner uses the loopback-only client and places
exports and reports in a unique output directory.

```sh
TITER_E2E_EXPECT_LAUNCH_FILE=/absolute/path/to/fixture.hlx \
  npm run test:e2e-conversion -- \
  --profile /absolute/path/to/e2e-home-mcp \
  --discovery /absolute/path/to/e2e-home-mcp/mcp/discovery.json \
  --out-dir /absolute/path/to/lane-output
```

The suite checks conversion, numerical reference values, project state,
cold-start file opening, corrupt-input rejection and deterministic SVG
exports. The agreed visual checks T-18, T-35, A-11, A-14, A-15, T-109 and
T-135 stay manual. Cross-launch isolation and MCP-off-by-default are
separate release-harness checks.

## Screenshot-similarity cases (seq 184, L8 rule)

`e2e/mcp/cases_screenshot.py` (9 cases) compares live graph exports against
the committed references in `qa/reference/<case>/` under the L8 normalized
rule (`e2e/compare.py` — similarity, never byte-equality: PNG ≥95% pixels
identical, 100% of differing px within 1 px of content, 0 isolated, mean
abs RGB ≤ 8/255; SVG identical element counts + text nodes after Plotly-id
normalization, numerics within ±15 px). Every case also asserts geometry
from the export's own pixels (bar bands, bracket runs, curve-vs-points
coverage), so a clipped graph fails even when it is still 95% similar.
`bash e2e/mcp/run-screenshot.sh` launches the debug binary the same way
this suite launches its instance (scratch app-data, all allowlist groups
granted) and runs the cases; `--self-test` runs the offline FAIL-pin proof
(no app, no display) and `--offline` runs only the L8 comparator cases
against the committed Mac-vs-Linux pair. `--capture` writes fresh
`{linux,mac}.{png,svg}` references for the platform it runs on. A case
whose reference is still owed SKIPs its similarity half loudly, never as
a pass. The pins are in `tests/checks.ts` (`CHECK=seq184`).
