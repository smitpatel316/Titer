// Sweep198 lane F3 pins (UNRUN in the fix lane; drain chains this file
// into test:sweep198): clindamycin + doxycycline findings M2, M3, M4,
// LM2, LM3, LM4, L1 from cycle198-laneC.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeClindaDose, computeClindaInfusionRate, computeClindaIvConc } from "../../src/lib/clindamycin-pk-dosing-calc";
import { computeDoxyFaucMic, computeDoxyIvConc, computeDoxyRegimen } from "../../src/lib/doxycycline-pk-dosing-calc";
let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }
const clindaDlg = readFileSync(new URL("../../src/components/clindamycin-pk-dosing-dialog.tsx", import.meta.url), "utf8");
const doxyDlg = readFileSync(new URL("../../src/components/doxycycline-pk-dosing-dialog.tsx", import.meta.url), "utf8");

check("M2 clinda adult not blocked by stale/irrelevant weight (calc)", () => {
  for (const weightKg of [undefined, Number.NaN, -5, 0, Number.POSITIVE_INFINITY]) {
    const r = computeClindaDose({ indication: "adult", weightKg });
    assert.ok(r.ok && r.perDoseMg === 600 && r.dailyMg === 1800 && r.capped === false);
  }
  // Default indication is adult: no weight needed at all.
  const d = computeClindaDose({});
  assert.ok(d.ok && d.dailyMg === 1800);
});

check("LM4 doxy adult not rejected for bad/stale weight (calc, not just dialog)", () => {
  for (const weightKg of [undefined, Number.NaN, -5, 0, Number.POSITIVE_INFINITY]) {
    const r = computeDoxyRegimen({ indication: "adult", weightKg });
    assert.ok(r.ok && r.perDoseMg === 100 && r.dailyMg === 200 && r.capped === false);
  }
});

check("peds still requires a valid weight in both calcs", () => {
  for (const weightKg of [undefined, Number.NaN, -5, 0]) {
    assert.equal(computeClindaDose({ indication: "peds", weightKg }).ok, false);
    assert.equal(computeDoxyRegimen({ indication: "peds", weightKg }).ok, false);
  }
  // Unknown indication still errors explicitly.
  assert.equal(computeClindaDose({ indication: "neonate" as never, weightKg: 3 }).ok, false);
  assert.equal(computeDoxyRegimen({ indication: "neonate" as never, weightKg: 3 }).ok, false);
});

check("LM2 peds cap-hit disclosed (flag + table), uncapped stays clean", () => {
  const c = computeClindaDose({ indication: "peds", weightKg: 100 });
  assert.ok(c.ok && c.dailyMg === 2700 && c.capped === true);
  assert.ok(JSON.stringify(c.tableData.rows).includes("capped at 2700 mg/d"));
  const cOk = computeClindaDose({ indication: "peds", weightKg: 20 });
  assert.ok(cOk.ok && cOk.dailyMg === 600 && cOk.capped === false);
  assert.ok(!JSON.stringify(cOk.tableData.rows).includes("capped at"));
  const d = computeDoxyRegimen({ indication: "peds", weightKg: 60 });
  assert.ok(d.ok && d.perDoseMg === 100 && d.dailyMg === 200 && d.capped === true);
  assert.ok(JSON.stringify(d.tableData.rows).includes("capped at 100 mg/dose"));
  const dOk = computeDoxyRegimen({ indication: "peds", weightKg: 20 });
  assert.ok(dOk.ok && Math.abs(dOk.perDoseMg - 44) < 1e-9 && dOk.capped === false);
  assert.ok(!JSON.stringify(dOk.tableData.rows).includes("capped at"));
});

check("LM3 age floor/band disclosure present in peds tables + dialogs", () => {
  const c = computeClindaDose({ indication: "peds", weightKg: 20 });
  assert.ok(c.ok && JSON.stringify(c.tableData.rows).includes("no age floor/band applied"));
  const d = computeDoxyRegimen({ indication: "peds", weightKg: 20 });
  assert.ok(d.ok && JSON.stringify(d.tableData.rows).includes("no age floor/band applied"));
  assert.ok(clindaDlg.includes("no age floor/band applied"));
  assert.ok(doxyDlg.includes("no age floor/band applied"));
});

check("M3 cap verdicts computed and surfaced in dialog output", () => {
  const conc = computeClindaIvConc({ doseMg: 600, volumeMl: 25 });
  assert.ok(conc.ok && conc.concMgMl === 24 && conc.withinCap === false);
  const rate = computeClindaInfusionRate({ doseMg: 600, durationMin: 10 });
  assert.ok(rate.ok && rate.rateMgMin === 60 && rate.withinCap === false);
  const iv = computeDoxyIvConc({ doseMg: 100, volumeMl: 50 });
  assert.ok(iv.ok && iv.concMgMl === 2 && iv.withinWindow === false);
  const f = computeDoxyFaucMic({ dailyMg: 200, micMgL: 10, clearanceLh: 2.8, fu: 0.1 });
  assert.ok(f.ok && f.targetMet === false);
  // Dialog output strings carry the verdicts (not table-only).
  assert.ok(clindaDlg.includes(">18 EXCEEDS cap") && clindaDlg.includes(">30 EXCEEDS cap"));
  assert.ok(clindaDlg.includes("capped at 2700 mg/d"));
  assert.ok(doxyDlg.includes("OUT OF RANGE 0.1-1.0") && doxyDlg.includes("Below 25"));
  assert.ok(doxyDlg.includes("capped at 100 mg/dose"));
});

check("M4 formerly silent second inputs are real dialog inputs", () => {
  // Clinda conc/rate dose (was silently 600) exposed and passed through.
  assert.ok(clindaDlg.includes('data-testid="clinda-iv-dose"'));
  assert.ok(clindaDlg.includes("computeClindaIvConc({ doseMg: d, volumeMl: v })"));
  assert.ok(clindaDlg.includes("computeClindaInfusionRate({ doseMg: d, durationMin: v })"));
  // Doxy IV dose (was silently 100) + fAUC daily/CL/fu (was 200/2.8/0.1).
  assert.ok(doxyDlg.includes('data-testid="doxy-iv-dose"'));
  assert.ok(doxyDlg.includes('data-testid="doxy-daily"'));
  assert.ok(doxyDlg.includes('data-testid="doxy-cl"'));
  assert.ok(doxyDlg.includes('data-testid="doxy-fu"'));
  assert.ok(doxyDlg.includes("computeDoxyFaucMic({ dailyMg: d, micMgL: m, clearanceLh: c, fu: f })"));
  // fAUC daily dose follows the regimen tab (re-syncs on regimen change).
  assert.ok(doxyDlg.includes("regimenDaily") && doxyDlg.includes("setDailyOverride(null)"));
  // Tables disclose the inputs actually used.
  const conc = computeClindaIvConc({ doseMg: 900, volumeMl: 50 });
  assert.ok(conc.ok && JSON.stringify(conc.tableData.rows).includes("900 mg in 50 mL"));
  const f = computeDoxyFaucMic({ dailyMg: 88, micMgL: 0.25, clearanceLh: 2.8, fu: 0.1 });
  assert.ok(f.ok && JSON.stringify(f.tableData.rows).includes("Daily dose 88 mg, CL 2.8 L/h, fu 0.1"));
});

check("M2/L1 dialog: clinda weight input peds-only, numeric inputs named", () => {
  assert.ok(clindaDlg.includes('ind === "peds" && <input aria-label="Weight (kg)" data-testid="clinda-wt"'));
  for (const label of ['aria-label="Weight (kg)"', 'aria-label="Dose (mg)"', 'aria-label="Volume (mL)"', 'aria-label="Duration (min)"']) {
    assert.ok(clindaDlg.includes(label), `clinda dialog missing ${label}`);
  }
  for (const label of ['aria-label="Weight (kg)"', 'aria-label="Dose (mg)"', 'aria-label="Volume (mL)"', 'aria-label="Daily dose (mg)"', 'aria-label="Clearance CL (L/h)"', 'aria-label="Free fraction fu"', 'aria-label="MIC (mg/L)"']) {
    assert.ok(doxyDlg.includes(label), `doxy dialog missing ${label}`);
  }
  // Every <input in both dialogs carries an aria-label.
  for (const src of [clindaDlg, doxyDlg]) {
    for (const tag of src.match(/<input [^>]*>/g) ?? []) assert.ok(tag.includes("aria-label="), tag);
  }
});

console.log(`sweep198 clinda-doxy: ${passed} checks passed`);
