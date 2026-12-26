/// <reference types="node" />
// C8-1 regression tests: qPCR ΔΔCt & ELISA Plate QC reference plugins.
// Run: node --import tsx tests/plugin-reference-examples.ts
import { ok, strictEqual } from "node:assert/strict";
import { scanPluginRCodeRuntime } from "../src/plugins/gates";
import {
  computeQpcrDdct,
  QPCR_ANALYSIS_ID,
  registerQpcrDdctPlugin,
} from "../src/plugins/examples/qpcr-ddct";
import qpcrManifest from "../src/plugins/examples/qpcr-ddct/plugin.json";
import {
  computeElisaPlateQc,
  ELISA_QC_ANALYSIS_ID,
  registerElisaQcPlugin,
} from "../src/plugins/examples/elisa-4pl-qc";
import elisaManifest from "../src/plugins/examples/elisa-4pl-qc/plugin.json";
import { readFileSync } from "node:fs";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("both reference plugins pass full install/review/enable lifecycle", () => {
  const q = registerQpcrDdctPlugin();
  ok(!("errors" in q), "errors" in q ? q.errors.join("; ") : "");
  strictEqual(q.analysisId, QPCR_ANALYSIS_ID);
  strictEqual(q.record.status, "enabled");

  const e = registerElisaQcPlugin();
  ok(!("errors" in e), "errors" in e ? e.errors.join("; ") : "");
  strictEqual(e.analysisId, ELISA_QC_ANALYSIS_ID);
  strictEqual(e.record.status, "enabled");
});

check("both reference plugins have 0 findings under scanPluginRCodeRuntime", () => {
  const qFindings = scanPluginRCodeRuntime(qpcrManifest.analyses[0]!.compute.code);
  strictEqual(qFindings.length, 0, JSON.stringify(qFindings));
  const eFindings = scanPluginRCodeRuntime(elisaManifest.analyses[0]!.compute.code);
  strictEqual(eFindings.length, 0, JSON.stringify(eFindings));
});

check("ELISA manifest R returns S/N and %CV with NA guards (sweep 175 C9)", () => {
  const code = elisaManifest.analyses[0]!.compute.code;
  for (const token of ["signal_to_noise", "cv_pos_pct", "cv_neg_pct", "NA_real_", "length(g0) > 1", "abs(mn) > 1e-12"]) {
    ok(code.includes(token), `ELISA R missing ${token}`);
  }
});

check("qPCR Livak 2^-ΔΔCt exact analytical calculation", () => {
  // ΔCt_ctrl = 25 - 20 = 5; ΔCt_treat = 23 - 20 = 3; ΔΔCt = -2; foldChange = 2^2 = 4.0
  const res = computeQpcrDdct({
    targetCtrl: [24.8, 25.0, 25.2],
    refCtrl: [19.9, 20.0, 20.1],
    targetTreat: [22.9, 23.0, 23.1],
    refTreat: [19.9, 20.0, 20.1],
  });
  ok(!("error" in res));
  ok(Math.abs(res.deltaCtCtrl - 5) < 1e-12);
  ok(Math.abs(res.deltaCtTreat - 3) < 1e-12);
  ok(Math.abs(res.deltaDeltaCt - -2) < 1e-12);
  ok(Math.abs(res.foldChange - 4.0) < 1e-12);
  ok("error" in computeQpcrDdct({ targetCtrl: [], refCtrl: [20], targetTreat: [22], refTreat: [20] }));
});

check("ELISA Zhang (1999) Z'-factor exact analytical calculation", () => {
  // Using ddof=0: meanPos=100, sdPos=2; meanNeg=10, sdNeg=1 => Z' = 1 - 3*(3)/90 = 0.9
  const res = computeElisaPlateQc({
    positiveControls: [98, 102],
    negativeControls: [9, 11],
    sampleReplicates: [[50, 52], [49, 51]],
    ddof: 0,
  });
  ok(!("error" in res));
  ok(Math.abs(res.zPrime - 0.9) < 1e-12);
  ok(Math.abs((res.signalToBackground ?? 0) - 10) < 1e-12);
  ok(Math.abs((res.signalToNoise ?? 0) - 90) < 1e-12);
  strictEqual(res.verdict, "excellent");
  ok(res.maxSampleCvPct !== null && res.maxSampleCvPct < 3);

  // Refusal on zero separation and <2 replicates
  ok("error" in computeElisaPlateQc({ positiveControls: [10, 10], negativeControls: [10, 10] }));
  ok("error" in computeElisaPlateQc({ positiveControls: [100], negativeControls: [10, 12] }));
});

check("plugin-sdk doc names every ELISA declarative return key (sweep 176 F5)", () => {
  const doc = readFileSync(new URL("../docs/plugin-sdk.md", import.meta.url), "utf8");
  const code = elisaManifest.analyses[0]!.compute.code;
  const returned = [...code.matchAll(/c\(([^)]*)\)\s*$/g)][0]![1]!
    .split(",")
    .map((part) => part.split("=")[0]!.trim());
  strictEqual(returned.length, 5, JSON.stringify(returned));
  for (const key of returned) {
    ok(doc.includes(`\`${key}\``), `docs/plugin-sdk.md must name returned key ${key}`);
  }
});

console.log(`\n${passed}/${passed} checks passed.`);
