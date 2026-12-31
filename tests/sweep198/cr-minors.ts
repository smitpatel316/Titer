// CodeRabbit minors from #1014/#1016, addressed at 2.49.0 drain:
// underflow extremes (Cole/Forbes/Gilbert/Sokal-Sneath-3/5),
// ethionamide/prothionamide supply consistency with the finalized
// whole-tablet dose, and visible labels on the second inputs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeColeAssoc } from "../../src/stats/column/cole-assoc-index";
import { computeForbesAssoc } from "../../src/stats/column/forbes-assoc-index";
import { computeGilbertSkill } from "../../src/stats/column/gilbert-skill-index";
import { computeSokalSneath3 } from "../../src/stats/column/sokal-sneath3-sim";
import { computeSokalSneath5 } from "../../src/stats/column/sokal-sneath5-sim";
import { computeEthTabCount, computeEthWeightDose } from "../../src/lib/ethionamide-pk-dosing-calc";
import { computeProTabCourse, computeProWeightDose } from "../../src/lib/prothionamide-pk-dosing-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const near = (x: number, y: number, eps = 1e-9) => Math.abs(x - y) <= eps;

check("cole underflow extreme a=1,b=0,c=1e200,d=1 gives C7=1", () => {
  const r = computeColeAssoc({ a: 1, b: 0, c: 1e200, d: 1 });
  assert.ok(r.ok && near(r.coleC7, 1, 1e-12), JSON.stringify(r));
  const neg = computeColeAssoc({ a: 0, b: 1, c: 1, d: 1e200 });
  assert.ok(neg.ok && near(neg.coleC7, -1, 1e-12), JSON.stringify(neg));
  const mid = computeColeAssoc({ a: 40, b: 10, c: 10, d: 40 });
  assert.ok(mid.ok && near(mid.coleC7, 0.6, 1e-12));
});

check("forbes underflow extreme a=1,b=c=0,d=1e200 gives F=1e200", () => {
  const r = computeForbesAssoc({ a: 1, b: 0, c: 0, d: 1e200 });
  assert.ok(r.ok && Math.abs(r.forbesF / 1e200 - 1) < 1e-12, JSON.stringify(r));
  const mid = computeForbesAssoc({ a: 40, b: 10, c: 10, d: 40 });
  assert.ok(mid.ok && near(mid.forbesF, 1.6, 1e-12));
});

check("gilbert ETS cancellation case gives ~2/3, not 1/2", () => {
  const r = computeGilbertSkill({ a: 9007199254740984, b: 0, c: 1, d: 2 });
  assert.ok(r.ok && near(r.ets, 2 / 3, 1e-9), JSON.stringify(r));
  const mid = computeGilbertSkill({ a: 40, b: 10, c: 10, d: 40 });
  // a_ref=25, ETS=(40-25)/(60-25)=15/35
  assert.ok(mid.ok && near(mid.ets, 15 / 35, 1e-12) && near(mid.aRef, 25, 1e-9));
});

check("sokal-sneath3 MAX_VALUE ratio stays finite", () => {
  const r = computeSokalSneath3({ a: Number.MAX_VALUE, b: 1, c: 0, d: 0 });
  assert.ok(r.ok && r.ss3Ratio === Number.MAX_VALUE, JSON.stringify(r));
  assert.ok(r.ok && r.log2MatchRatio !== null && near(r.log2MatchRatio, 1024, 1e-9));
  const mid = computeSokalSneath3({ a: 40, b: 10, c: 10, d: 40 });
  assert.ok(mid.ok && mid.ss3Ratio !== null && near(mid.ss3Ratio, 4, 1e-12));
});

check("sokal-sneath5 underflow extremes give 0.5 and 0", () => {
  const r = computeSokalSneath5({ a: 1, b: 1, c: 1, d: 1e200 });
  assert.ok(r.ok && near(r.ss5Sim, 0.5, 1e-12), JSON.stringify(r));
  const z = computeSokalSneath5({ a: 0, b: 1, c: 1, d: 1e200 });
  assert.ok(z.ok && z.ss5Sim === 0, JSON.stringify(z));
  const mid = computeSokalSneath5({ a: 40, b: 10, c: 10, d: 40 });
  assert.ok(mid.ok && near(mid.ss5Sim, 0.64, 1e-12));
});

check("ethionamide supply matches finalized whole-tablet dose", () => {
  const w = computeEthWeightDose({ weightKg: 35, mgPerKg: 15 }); // 525 target, Tabs=2
  assert.ok(w.ok && w.dailyMg === 525 && w.tabs250 === 2 && w.roundedMg === 500);
  const s = computeEthTabCount({ dailyMg: 525, days: 180 });
  assert.ok(s.ok && s.totalTabs === 360, JSON.stringify(s)); // not ceil 540
  const s300 = computeEthTabCount({ dailyMg: 300, days: 180 });
  assert.ok(s300.ok && s300.totalTabs === 180);
});

check("prothionamide supply matches finalized whole-tablet dose", () => {
  const w = computeProWeightDose({ weightKg: 35, mgPerKg: 15 });
  assert.ok(w.ok && w.tabs250 === 2);
  const s = computeProTabCourse({ dailyMg: 525, days: 180 });
  assert.ok(s.ok && s.totalTabs === 360, JSON.stringify(s));
});

check("second inputs carry visible labels + aria-labels", () => {
  const cases: Array<[string, string, string]> = [
    ["src/components/bis-seq-methyl-qc-dialog.tsx", "bis-tot", "Total reads"],
    ["src/components/bis-seq-methyl-qc-dialog.tsx", "bis-ov", "Overage factor"],
    ["src/components/capreomycin-pk-dosing-dialog.tsx", "cap-k", "Potassium (mEq/L)"],
    ["src/components/capreomycin-pk-dosing-dialog.tsx", "cap-aud", "Auditory shift (dB)"],
    ["src/components/cycloserine-pk-dosing-dialog.tsx", "cyc-mgkg", "Target dose (mg/kg/day)"],
    ["src/components/ethionamide-pk-dosing-dialog.tsx", "eth-mgkg", "Target dose (mg/kg/day)"],
    ["src/components/ethionamide-pk-dosing-dialog.tsx", "eth-tsh", "TSH (mIU/L)"],
    ["src/components/gro-seq-runon-qc-dialog.tsx", "gro-tot", "Total reads"],
    ["src/components/gro-seq-runon-qc-dialog.tsx", "gro-ov", "Overage factor"],
    ["src/components/chip-exo-peak-dialog.tsx", "exo-bg", "Background reads"],
    ["src/components/damid-seq-enrich-dialog.tsx", "dam-ctrl", "Control signal"],
    ["src/components/dip-seq-5hmc-dialog.tsx", "dip-inp", "Input %"],
    ["src/components/dnam-mod-enrichment-dialog.tsx", "dnm-inp", "Input %"],
    ["src/components/glc-seq-5hmc-dialog.tsx", "glc-tot", "Total reads"],
    ["src/components/smf-seq-footprint-dialog.tsx", "smf-tot", "Total reads"],
  ];
  for (const [path, testid, label] of cases) {
    const src = readFileSync(path, "utf8");
    assert.ok(src.includes(`data-testid="${testid}" aria-label="${label}`),
      `${path} ${testid} missing aria-label ${label}`);
    assert.ok(src.includes(`>${label}`) || src.includes(`>${label.split(" (")[0]}`),
      `${path} ${testid} missing visible label ${label}`);
  }
  const eth = readFileSync("src/components/ethionamide-pk-dosing-dialog.tsx", "utf8");
  assert.ok(eth.includes("wRes.roundedMg") && eth.includes("wRes.roundedWarning"),
    "ethionamide dialog must display roundedMg + rounding warning");
});

console.log(`sweep198 cr-minors: ${passed} checks passed`);
