// Sweep cycle 180 lane A pins (wiring / claims / Prism tranche).
// UNRUN at PR time per lane instructions — run before merge/drain.
// Drain wiring owed (sweep-179 precedent, cf. #693 -> #702): add a
// test:sweep180-wiring-claims script, chain it, and add a scoped-gate
// leg when this lands.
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

check("A2: whats-new 2.27.0 does not claim every calculator since 2.25.0", () => {
  const whatsNew = src("src/lib/whats-new.ts");
  assert.ok(!whatsNew.includes("every calculator added since 2.25.0"));
  assert.ok(whatsNew.includes("hub of 63 tools"));
  assert.ok(whatsNew.includes("Correction (sweep 180)"));
});

check("registry = hub dispatch = MCP adapter/examples (63, set-equal)", () => {
  const ids = WORKBENCH_TOOLS.map((t) => t.id);
  assert.equal(ids.length, 63);
  assert.equal(new Set(ids).size, 63);
  const hub = src("src/components/lab-workbench-dialog.tsx");
  const calc = src("src/lib/workbench-calculator.ts");
  for (const id of ids) {
    assert.ok(hub.includes(`"${id}"`), `hub missing ${id}`);
    assert.ok(calc.includes(`case "${id}":`), `MCP adapter missing ${id}`);
    assert.ok(WORKBENCH_MCP_EXAMPLES[id], `MCP example missing ${id}`);
  }
});

check("A3: unknown adapter mode errors instead of falling back", () => {
  // Mode-bearing cases added by the 2.27.0 wiring (the pre-2.27.0
  // cases are the sweep-179 A4 set, fixed in #697/#702).
  const modeTools = [
    "paired-proportions",
    "cloning-calculator",
    "nonparam-rank",
    "reliability-suite",
    "bench-biophysics",
    "correlation-suite",
    "proportion-trend",
    "poisson-rates",
    "chisq-table",
    "microbiology-titer",
    "spectroscopy-optics",
    "hill-schild-pd",
    "chromatography-qc",
    "radioisotope-decay",
  ];
  for (const id of modeTools) {
    const r = runWorkbenchCalculator(id, {
      ...WORKBENCH_MCP_EXAMPLES[id],
      mode: "sweep180-nope",
    }) as { error?: string };
    assert.ok(
      r?.error?.includes("input.mode must be one of"),
      `${id}: unknown mode must error, got ${JSON.stringify(r).slice(0, 200)}`,
    );
  }
  const plate = runWorkbenchCalculator("plate-layout", {
    format: 999,
    assignments: [],
  }) as { error?: string };
  assert.ok(plate?.error?.includes("input.format must be 96 or 384"));
});

check("A4: scoped-gate legs exist for suites #703-#742", () => {
  const gate = src("scripts/scoped-gate.mjs");
  for (const leg of [
    "group-sequential", "count-overdispersion", "centrifugation-rotor",
    "rmst-suite", "exact-ci-suite", "autocorrelation-suite",
    "microscopy-imaging", "wls-heteroscedasticity",
    "variance-homogeneity", "cochran-bowker-suite", "pk-two-compartment",
    "hemocytometer-culture", "ordered-trend-suite", "bioassay-potency",
    "ridge-collinearity", "electrophysiology-patch",
    "distribution-distance", "cosinor-rhythm", "mass-spec-peptide",
    "doe-factorial-suite", "permutation-test-suite", "rsm-quadratic-suite",
    "mediation-analysis", "ngs-sequencing-calc", "segmented-regression",
    "quantile-regression", "krippendorff-alpha-suite",
    "bioprocess-bioreactor", "correlation-compare-suite",
    "calibration-brier-suite", "bayes-ab-beta-suite", "protein-tff-a280",
    "landmark-hazard-suite", "decision-curve-suite", "benford-digit-audit",
    "spr-kinetic-binding", "brunner-munzel-suite", "isotonic-pava-suite",
    "compositional-clr-suite", "pharmacokinetics-allometry",
  ]) {
    assert.ok(
      gate.includes(`["${leg}", [npm, "run", "test:${leg}"]]`),
      `scoped-gate leg missing: ${leg}`,
    );
  }
});

check("A5-A8: Prism seq963d tranche guards are present", () => {
  const prism = src("src/lib/prism.ts");
  // Duplicate-title ambiguity (setsProblem963 parity).
  assert.ok(prism.includes("tableSetNames.filter((m) => m === n).length > 1"));
  // FDR Q inside the engine's 0.01-50 percent range, never silently 5.
  assert.ok(prism.includes("fdrQ >= 0.01 && fdrQ <= 50"));
  // CHI2 expected counts cannot misalign on duplicate/gapped rowIdx.
  assert.ok(prism.includes("rowIdxOk"));
  assert.ok(prism.includes("inputs.length > 2"));
  // PCA variables must be imported columns; no dropped empty titles.
  assert.ok(prism.includes("variables.some((v) => !importedColumns.has(v))"));
  assert.ok(prism.includes("variables.length !== rawVariables.length"));
  assert.ok(prism.includes("Number.isInteger(content.calc.componentCount)"));
});

console.log(`\n${passed}/${passed} checks passed.`);
