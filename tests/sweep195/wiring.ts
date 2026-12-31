// Sweep cycle 195 lane A pins (wiring / claims / release). UNRUN
// in-lane (code-reading only); drain wires test:sweep195 (or chains
// into an existing sweep script), the scoped-gate leg, and
// checks.ts dirScripts, removes the duplicate test:sweep193 leg
// from the npm test chain (package.json is drain-owned), then runs
// these plus the gate (FAIL-on-base / PASS-after-drain).
//
// Window e1a659f8..7566515e (Batches 146-158, hub 536 -> 588;
// sweep190 + sweep194 drain merges; release 2.43.0 at f4c68f69 /
// 572 tools, Batches 155-158 post-release on main). Registry = hub
// = MCP cases = MCP examples held set-equal at 588, but the union
// merge 7566515e left two residues: (1) tests/sweep194/
// audit-fixes.ts kept its staging-side exact pin (572) and a
// count-sed-garbled header, so test:sweep194 fails at the tip;
// (2) the npm test chain runs test:sweep193 twice (both parents
// had it once; b1c2b6db had deduped it). Counts below are floors
// where the registry grows every batch; exact-count pins are the
// sweep180-193 files' job.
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

// Batches 146-158: 26 panels + 26 dialogs, registry order.
const NEW_TOOLS = [
  "cochran-c-outlier-var", "clsi-ep27-error-grid",
  "histology-paraffin-fixation", "carbamazepine-autoinduction-pk",
  "wilcoxon-pratt-zero", "clsi-ep23-qc-plan-risk",
  "emsa-gel-shift-kd-calc", "valproate-free-fraction-pk",
  "hartley-fmax-variance", "clsi-ep37-commutable-rm",
  "ribosome-profiling-rpkm", "tacrolimus-trough-pk",
  "buishand-range-changepoint", "clsi-c28-partition-harris",
  "single-cell-multiplet-poisson", "cyclosporine-c0-c2-pk",
  "sn-qn-rousseeuw-scale", "clsi-ep32-metrological-trace",
  "yeast-tetrad-dissection-calc", "heparin-anti-xa-dosing",
  "tukey-trimean-midhinge", "o-brien-rank-sum",
  "phage-lambda-packaging-calc", "warfarin-inr-maintenance",
  "klotz-normal-scores-scale", "clsi-ep30-commutable-cal",
  "dna-footprinting-dnase-calc", "sirolimus-everolimus-pk",
  "spearman-footrule-rank", "clsi-ep29-traceability",
  "crispr-prime-peg-rna-calc", "voriconazole-cyp2c19-pk",
  "abbe-von-neumann-ratio", "blomqvist-beta-medial",
  "cut-and-run-tag-calc", "busulfan-auc-conditioning",
  "doornik-hansen-normality", "clsi-ep39-surrogate-sample",
  "long-read-n50-nanopore", "linezolid-tdm-pk",
  "kendall-tau-a-exact", "clsi-ep31-verification",
  "in-situ-hybridization-ish", "mycophenolate-mpa-auc",
  "lilliefors-ks-normal", "clsi-ep16-uncertainty",
  "clip-seq-crosslink-calc", "amikacin-interval-pk",
  "kolmogorov-smirnov-two", "clsi-ep19-method-eval",
  "hi-c-contact-matrix-calc", "meropenem-extended-infusion",
];

check("registry = hub dispatch = MCP cases/examples (set-equal, >= 588, kind-consistent)", () => {
  const ids = WORKBENCH_TOOLS.map((t) => t.id);
  assert.ok(ids.length >= 588, "registry holds the 588 window-end tools");
  assert.equal(new Set(ids).size, ids.length, "no duplicate registry ids");
  const hub = src("src/components/lab-workbench-dialog.tsx");
  const panelCases = [...hub.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
  const dialogMounts = [...hub.matchAll(/openDialogId === "([^"]+)"/g)].map(
    (m) => m[1],
  );
  const panels = WORKBENCH_TOOLS.filter((t) => t.kind === "panel").map(
    (t) => t.id,
  );
  const dialogs = WORKBENCH_TOOLS.filter((t) => t.kind === "dialog").map(
    (t) => t.id,
  );
  assert.deepEqual([...panelCases].sort(), [...panels].sort(), "hub panel cases");
  assert.deepEqual(
    [...dialogMounts].sort(),
    [...dialogs].sort(),
    "hub dialog mounts",
  );
  const adapter = src("src/lib/workbench-calculator.ts");
  const mcpCases = [
    ...adapter.slice(adapter.indexOf("switch (toolId)")).matchAll(/case "([^"]+)":/g),
  ].map((m) => m[1]);
  assert.deepEqual([...mcpCases].sort(), [...ids].sort(), "MCP adapter cases");
  assert.deepEqual(
    Object.keys(WORKBENCH_MCP_EXAMPLES).sort(),
    [...ids].sort(),
    "MCP examples",
  );
  for (const id of NEW_TOOLS) assert.ok(ids.includes(id), `missing ${id}`);
});

check("every Batch 146-158 MCP example computes; mode typos fail loudly", () => {
  for (const id of NEW_TOOLS) {
    const r = runWorkbenchCalculator(
      id,
      WORKBENCH_MCP_EXAMPLES[id],
    ) as { ok?: boolean; error?: string };
    assert.notEqual(r.ok, false, `${id} example must compute: ${r.error ?? ""}`);
    assert.equal(r.error, undefined, `${id} example errored`);
    if ("mode" in WORKBENCH_MCP_EXAMPLES[id]) {
      const bad = runWorkbenchCalculator(id, {
        ...WORKBENCH_MCP_EXAMPLES[id],
        mode: "sweep195-typo",
      }) as { error?: string };
      assert.ok(
        bad.error && bad.error.includes("input.mode must be one of"),
        `${id} mode typo must fail loudly, got ${JSON.stringify(bad)}`,
      );
    }
  }
});

check("sweep194 audit-fixes pin is a floor and its header is historical", () => {
  const audit = src("tests/sweep194/audit-fixes.ts");
  assert.ok(
    audit.includes("audit of Batches 124-143 (hub 464 -> 528)"),
    "sweep194 header historical count restored",
  );
  assert.ok(
    !/assert\.equal\(WORKBENCH_TOOLS\.length, \d+\)/.test(audit),
    "no exact hub-count pin in sweep194 audit-fixes (goes stale every batch)",
  );
});

check("npm test chain runs each script leg at most once", () => {
  const pkg = JSON.parse(src("package.json"));
  const legs = [...pkg.scripts.test.matchAll(/npm run ([\w:-]+)/g)].map(
    (m) => m[1],
  );
  const dupes = legs.filter((leg, i) => legs.indexOf(leg) !== i);
  assert.deepEqual(dupes, [], `duplicate npm test legs: ${dupes.join(", ")}`);
  assert.ok(legs.includes("test:sweep190"), "sweep190 chained");
  assert.ok(legs.includes("test:sweep194"), "sweep194 chained");
});

check("whats-new newest entry never overclaims the registry; MCP counts honest", () => {
  const whatsNew = src("src/lib/whats-new.ts");
  const firstEntry = whatsNew.indexOf('version: "');
  const secondEntry = whatsNew.indexOf('version: "', firstEntry + 1);
  const newest = whatsNew.slice(0, secondEntry);
  const titleCount = newest.match(/(?:grows to|stays at) (\d+) tools/);
  const hubCount = newest.match(/hub of (\d+) tools/);
  assert.ok(titleCount && hubCount, "newest whats-new hub count claim missing");
  assert.equal(Number(hubCount[1]), Number(titleCount[1]));
  assert.ok(
    Number(hubCount[1]) <= WORKBENCH_TOOLS.length,
    "newest whats-new claims more hub tools than the registry has",
  );
  const mcp = src("src-tauri/src/mcp/tools_analyses.rs");
  assert.ok(
    !mcp.includes("31 workbench") && !mcp.includes("31 tools"),
    "MCP description must not regress to the sweep194 31-tools claim",
  );
});

console.log(`\n${passed}/${passed} sweep195 wiring checks passed.`);
