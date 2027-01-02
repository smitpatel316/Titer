// Sweep cycle 189 pins: Batches 112-115 (hub 400 -> 416) wiring is
// set-equal, every new MCP example computes, mode typos fail loudly,
// caps/finite guards hold, and the sweep188 fixes stay in place.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKBENCH_TOOLS } from "../../src/lib/lab-workbench-registry";
import {
  runWorkbenchCalculator,
  WORKBENCH_MCP_EXAMPLES,
} from "../../src/lib/workbench-calculator";
import { computeMendelianRandomization } from "../../src/stats/column/mendelian-randomization-ivw";
import { parseCountMatrixText } from "../../src/stats/column/deseq-median-ratio";
import { computeDieboldMariano } from "../../src/stats/column/diebold-mariano-forecast";
import { computePercistThreshold } from "../../src/lib/pet-suv-percist-calc";
import { WHAT_S_NEW } from "../../src/lib/whats-new";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

const NEW_TOOLS = [
  "ljung-box-arch", "dna-methylation-beta-mvalue",
  "usp905-content-uniformity", "child-pugh-meld",
  "chow-structural-break", "variant-allele-frequency",
  "carr-hausner-flow", "anion-osmolal-gap",
  "diebold-mariano-forecast", "copy-number-log2ratio",
  "tablet-friability-qc", "corrected-electrolytes",
  "hartung-knapp-meta", "atac-chip-frip",
  "moisture-water-activity", "aa-gradient-pf-ratio",
];

check("registry = hub dispatch = MCP cases/examples (1004, kind-consistent)", () => {
  const ids = WORKBENCH_TOOLS.map((t) => t.id);
  assert.equal(ids.length, 1004);
  assert.equal(new Set(ids).size, 1004);
  const hub = src("src/components/lab-workbench-dialog.tsx");
  const panelCases = [...hub.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
  const dialogMounts = [...hub.matchAll(/openDialogId === "([^"]+)"/g)].map((m) => m[1]);
  assert.equal(panelCases.length, 451, "hub panel cases");
  assert.equal(dialogMounts.length, 553, "hub dialog mounts");
  const calc = src("src/lib/workbench-calculator.ts");
  const mcpCases = [...calc.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
  assert.equal(mcpCases.length, 1004, "MCP adapter cases");
  assert.equal(Object.keys(WORKBENCH_MCP_EXAMPLES).length, 1004, "MCP examples");
  const panelIds = WORKBENCH_TOOLS.filter((t) => t.kind === "panel").map((t) => t.id);
  const dialogIds = WORKBENCH_TOOLS.filter((t) => t.kind === "dialog").map((t) => t.id);
  assert.deepEqual([...panelCases].sort(), [...panelIds].sort(), "hub panel cases set-equal registry panels");
  assert.deepEqual([...dialogMounts].sort(), [...dialogIds].sort(), "hub dialog mounts set-equal registry dialogs");
  assert.deepEqual([...mcpCases].sort(), [...ids].sort(), "MCP cases set-equal registry");
  assert.deepEqual(Object.keys(WORKBENCH_MCP_EXAMPLES).sort(), [...ids].sort(), "MCP examples set-equal registry");
  for (const id of NEW_TOOLS) {
    const tool = WORKBENCH_TOOLS.find((t) => t.id === id);
    assert.ok(tool, `registered ${id}`);
    if (tool.kind === "panel") assert.ok(panelCases.includes(id), `hub panel ${id}`);
    else assert.ok(dialogMounts.includes(id), `hub dialog ${id}`);
    assert.ok(mcpCases.includes(id), `MCP case ${id}`);
    const r = runWorkbenchCalculator(id, WORKBENCH_MCP_EXAMPLES[id]) as { error?: string; ok?: boolean };
    assert.ok(!r.error && r.ok !== false, `${id} example computes: ${r.error}`);
  }
});

check("mode typos in Batches 112-115 dialogs fail loudly", () => {
  const modeBearing = NEW_TOOLS.filter(
    (id) => "mode" in (WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>),
  );
  assert.equal(modeBearing.length, 8, "8 mode-bearing new examples");
  for (const id of NEW_TOOLS) {
    const example = WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>;
    if (!("mode" in example)) continue;
    const bad = runWorkbenchCalculator(id, { ...example, mode: "sweep189-nope" }) as { error?: string };
    assert.ok(bad.error && bad.error.includes("mode"), `${id} mode typo must error`);
  }
});

check("sweep188 fixes and new caps hold", () => {
  const flipped = computeMendelianRandomization({ variants: [
    { bx: -0.1, by: -0.04, sy: 0.02 }, { bx: 0.2, by: 0.11, sy: 0.03 },
    { bx: 0.3, by: 0.14, sy: 0.04 }] });
  const oriented = computeMendelianRandomization({ variants: [
    { bx: 0.1, by: 0.04, sy: 0.02 }, { bx: 0.2, by: 0.11, sy: 0.03 },
    { bx: 0.3, by: 0.14, sy: 0.04 }] });
  assert.ok(flipped.ok && oriented.ok
    && Math.abs(flipped.eggerIntercept - oriented.eggerIntercept) < 1e-12,
    "MR-Egger allele orientation");
  assert.ok(!parseCountMatrixText("NaN,10,10\n10,20,30\n5,5,5\n8,8,8").ok,
    "DESeq corrupt first row is not a header");
  const atThreshold = computePercistThreshold({ lesionSulPeak: 2.65, liverSulMean: 1.5, liverSulSd: 0.2 });
  assert.ok(atThreshold.ok && atThreshold.measurable, "PERCIST >= threshold");
  assert.ok(!computeDieboldMariano({ values: Array(20).fill(0.2) }).ok,
    "DM constant differential refused");
});

check("sweep188 stays wired and sweep189 is chained", () => {
  const pkg = JSON.parse(src("package.json")) as { scripts: Record<string, string> };
  assert.ok(pkg.scripts["test:sweep188"].includes("tests/sweep188/wiring-claims.ts"), "sweep188 wiring chained");
  assert.ok(pkg.scripts.test.includes("test:sweep189"), "sweep189 in npm test chain");
});


// Sweep 189 lane A (wiring/claims): the 2.40.0 roll updated the
// visible-entries pin input to seen 2.38.0 -> [2.40.0, 2.39.0] but
// left its failure message naming seen 2.36.0 (skipped 2.37.0), so a
// failure would misdiagnose which upgrade path broke. Pin the
// message to the input it labels.
check("visible-entries pin message names the seen version it tests", () => {
  const checks = src("tests/checks.ts");
  // Derive from the newest whats-new entries so each release roll
  // keeps this pin honest instead of hardcoding one release pair.
  const [, prev, prev2] = WHAT_S_NEW.map((e) => e.version);
  assert.ok(
    checks.includes(`visibleWhatsNewEntries("${prev2}")`) &&
      checks.includes(
        `"seen ${prev2} (skipped ${prev}): both missed entries show, newest first"`,
      ),
    `seen-${prev2} pin message must name ${prev2}/${prev}`,
  );
  assert.ok(
    !checks.includes("seen 2.36.0 (skipped 2.37.0)"),
    "stale seen-2.36.0 pin message must not return",
  );
});

console.log(`${passed}/5 sweep189 checks passed.`);
