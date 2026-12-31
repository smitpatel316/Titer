// Sweep cycle 194 lane A pins (wiring / claims). UNRUN in-lane
// (code-reading only); drain wires test:sweep194 script, chain,
// scoped leg, and checks.ts dirScripts, then runs these plus the gate.
//
// Window 50d79ac5..e1a659f8 (Batches 128-145, hub 464 -> 536).
// Registry = hub = MCP cases = MCP examples held set-equal, but two
// claim surfaces drifted: (1) the batches' count sed rewrote the
// sweep193 header's historical "448 -> 464" into "448 -> 536";
// (2) the MCP tool description and server instructions still told
// AI clients the workbench calculator covers only 31 tools, naming
// the first 31 ids, while the registry it dispatches to held 536.
// Counts below are floors, not exact pins: the registry grows every
// batch and exact-count pins are the sweep180-193 files' job.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKBENCH_TOOLS } from "../../src/lib/lab-workbench-registry";
import {
  runWorkbenchCalculator,
  WORKBENCH_MCP_EXAMPLES,
} from "../../src/lib/workbench-calculator";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

// Batches 128-145: 36 panels + 36 dialogs, registry order.
const NEW_TOOLS = [
  "kappas-prevalence-pabak", "kendall-w-concordance",
  "sirna-knockdown-transfect", "cns-mpo-bbb-score",
  "savage-exponential-scores", "clsi-ep09-bias-limits",
  "mammalian-cho-transient", "ligand-efficiency-metrics",
  "hotelling-t2-paired-profile", "sample-size-icc-precision",
  "digestion-trypsin-proteomics", "pk-renal-dialysis-extract",
  "clsi-ep15-verification", "bartlett-box-m-cov",
  "immunoprecipitation-bead-calc", "pk-hepatic-well-stirred",
  "mantel-haenszel-breslow-day", "clsi-ep28-ref-interval",
  "cell-transwell-migration", "enzyme-progress-integrated",
  "mantel-partial-three-matrix", "power-two-rates-poisson",
  "flow-comp-beads-fmo", "pk-oral-flipflop-ka",
  "clsi-ep07-interference-bias", "lepage-location-scale",
  "ultrafiltration-mwco-conc", "pk-biliary-enterohepatic",
  "clsi-ep25-reagent-stability", "cucconi-location-scale",
  "cryostat-section-slide-plan", "pk-brain-kp-uu-unbound",
  "power-noninferiority-means", "conover-squared-ranks",
  "gel-filtration-desalt-calc", "pk-pulmonary-inhaled-fp",
  "bartels-rank-randomness", "clsi-ep21-total-analytical-err",
  "chromatin-sonication-shearing", "pk-urinary-excretion-fe",
  "pettitt-change-point-rank", "clsi-ep34-extended-dilution",
  "atac-seq-tn5-transposase", "pk-michaelis-menten-nonlinear",
  "power-diagnostic-sens-spec", "steel-dwass-all-pairs",
  "liposome-lnp-np-ratio-calc", "vancomycin-auc-sawchuk",
  "cox-stuart-trend-sign", "clsi-ep24-cutoff-utility",
  "immunofluorescence-coloc-calc", "aminoglycoside-hartford-pk",
  "fligner-policello-rank", "clsi-ep35-sample-matrix-eq",
  "yeast-two-hybrid-mating", "phenytoin-sheiner-tozer-pk",
  "power-auc-hanley-mcneil", "baumgartner-weiss-schindler",
  "comet-assay-dna-damage", "digoxin-jelliffe-dosing",
  "epps-singleton-edf", "clsi-ep14-commutability",
  "southern-northern-probe-calc", "lithium-pk-dosing",
  "power-wilcoxon-noether", "clsi-ep26-lot-reagent-verif",
  "pulse-field-gel-pfge-calc", "theophylline-pk-infusion",
  "power-kappa-donner", "clsi-ep10-prelim-eval",
  "isothermal-lamp-primer-mix", "methotrexate-leucovorin-pk",
];

check("registry = hub dispatch = MCP cases/examples (set-equal, >= 536)", () => {
  const ids = WORKBENCH_TOOLS.map((t) => t.id);
  assert.ok(ids.length >= 536, "registry holds the 536 window-end tools");
  assert.equal(new Set(ids).size, ids.length, "no duplicate registry ids");
  const hub = src("src/components/lab-workbench-dialog.tsx");
  const panelCases = [...hub.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
  const dialogMounts = [...hub.matchAll(/openDialogId === "([^"]+)"/g)].map((m) => m[1]);
  const calc = src("src/lib/workbench-calculator.ts");
  const mcpCases = [...calc.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
  const panelIds = WORKBENCH_TOOLS.filter((t) => t.kind === "panel").map((t) => t.id);
  const dialogIds = WORKBENCH_TOOLS.filter((t) => t.kind === "dialog").map((t) => t.id);
  assert.deepEqual([...panelCases].sort(), [...panelIds].sort(), "hub panel cases set-equal registry panels");
  assert.deepEqual([...dialogMounts].sort(), [...dialogIds].sort(), "hub dialog mounts set-equal registry dialogs");
  assert.deepEqual([...mcpCases].sort(), [...ids].sort(), "MCP cases set-equal registry");
  assert.deepEqual(Object.keys(WORKBENCH_MCP_EXAMPLES).sort(), [...ids].sort(), "MCP examples set-equal registry");
  const byCategory = new Map<string, number>();
  for (const tool of WORKBENCH_TOOLS) {
    byCategory.set(tool.category, (byCategory.get(tool.category) ?? 0) + 1);
  }
  assert.equal(
    [...byCategory.values()].reduce((a, b) => a + b, 0),
    ids.length,
    "category counts sum to the registry total",
  );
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

check("mode typos in Batches 128-145 fail loudly, never silent-fallback", () => {
  const modeBearing = NEW_TOOLS.filter(
    (id) => "mode" in (WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>),
  );
  assert.equal(modeBearing.length, 37, "37 mode-bearing new examples (36 dialogs + EP21)");
  for (const id of modeBearing) {
    const example = WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>;
    const bad = runWorkbenchCalculator(id, { ...example, mode: "sweep194-nope" }) as { error?: string };
    assert.ok(bad.error && bad.error.includes("mode"), `${id} mode typo must error`);
  }
});

check("claim surfaces do not understate or rewrite the registry", () => {
  const sweep193 = src("tests/sweep193/wiring-claims.ts");
  assert.ok(
    sweep193.includes("Batches 124-127 (hub 448 -> 464)"),
    "sweep193 header keeps its historical 448 -> 464 window",
  );
  const toolDescription = src("src-tauri/src/mcp/tools_analyses.rs");
  const serverInstructions = src("src-tauri/src/mcp.rs");
  for (const [name, text] of [
    ["MCP tool description", toolDescription],
    ["MCP server instructions", serverInstructions],
  ] as const) {
    assert.ok(!text.includes("31 tools"), `${name} must not claim 31 workbench tools`);
    assert.ok(!text.includes("all 31"), `${name} must not claim all 31 calculators`);
    assert.ok(!text.includes("31 hub engines"), `${name} must not claim 31 hub engines`);
  }
  assert.ok(
    toolDescription.includes('tool_id \\"list\\"'),
    "MCP tool description still routes discovery through tool_id list",
  );
  const pkg = JSON.parse(src("package.json")) as { version: string };
  const whatsNew = src("src/lib/whats-new.ts");
  const newest = whatsNew.match(/version: "([^"]+)"/);
  assert.ok(newest, "whats-new newest entry present");
  assert.equal(newest[1], pkg.version, "whats-new newest entry matches package version");
  const hubClaim = whatsNew.match(/Scientific Workbench (?:grows to|stays at) (\d+) tools/);
  assert.ok(hubClaim, "whats-new hub claim present");
  assert.ok(
    Number(hubClaim[1]) <= WORKBENCH_TOOLS.length,
    "whats-new does not overclaim the registry",
  );
});

console.log(`${passed}/3 sweep194 checks passed.`);
