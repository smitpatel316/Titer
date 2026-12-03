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
