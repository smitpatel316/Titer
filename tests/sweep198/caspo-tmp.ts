// Sweep198 fix lane F2 pins (M1, M5, LM1, L2-caspo, L4-TMP) — UNRUN in lane,
// drain chains into test:sweep198. No builds/tests run by the fix lane.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeCaspofunginAdultDose } from "../../src/lib/caspofungin-pk-dosing-calc";
import { computeTmpSmxTablets, computeTmpSmxWeightDose } from "../../src/lib/trimethoprim-smx-pk-calc";
let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("M1 caspo >80kg raises maint to 70 in CP-A (EU SmPC rule applied)", () => {
  const heavy = computeCaspofunginAdultDose({ childPugh: "A", weightKg: 90 });
  assert.ok(heavy.ok && heavy.maintMg === 70 && heavy.escalationApplied);
  const light = computeCaspofunginAdultDose({ childPugh: "A", weightKg: 80 });
  assert.ok(light.ok && light.maintMg === 50 && !light.escalationApplied);
  const justOver = computeCaspofunginAdultDose({ childPugh: "A", weightKg: 80.1 });
  assert.ok(justOver.ok && justOver.maintMg === 70);
});
check("M1 caspo rifampin/other inducer raises maint to 70 in CP-A", () => {
  const rif = computeCaspofunginAdultDose({ childPugh: "A", weightKg: 70, inducer: "rifampin" });
  assert.ok(rif.ok && rif.maintMg === 70 && rif.escalationApplied);
  const other = computeCaspofunginAdultDose({ childPugh: "A", weightKg: 70, inducer: "other" });
  assert.ok(other.ok && other.maintMg === 70 && other.escalationApplied);
  assert.equal(computeCaspofunginAdultDose({ childPugh: "A", weightKg: -1 }).ok, false);
  assert.equal(computeCaspofunginAdultDose({ childPugh: "A", inducer: "bogus" as never }).ok, false);
});
check("M1/L2 caspo B/C keep hepatic 35 with escalation + source rows disclosed, not combined", () => {
  for (const cp of ["B", "C"] as const) {
    const r = computeCaspofunginAdultDose({ childPugh: cp, weightKg: 95, inducer: "rifampin" });
    assert.ok(r.ok && r.maintMg === 35 && !r.escalationApplied);
    assert.ok(r.note.includes("NOT combined"));
    const text = JSON.stringify(r.tableData.rows);
    assert.ok(text.includes("EU SmPC") && text.includes("Rifampin (US label)") && text.includes("Other enzyme inducers"));
  }
  const c = computeCaspofunginAdultDose({ childPugh: "C" });
  assert.ok(c.ok && c.note.includes("no clinical experience in severe hepatic impairment"));
  const bare = computeCaspofunginAdultDose({ childPugh: "A" });
  assert.ok(bare.ok && bare.maintMg === 50 && bare.note.includes(">80 kg"));
});
check("M1 caspo dialog exposes weight + inducer inputs wired to calc and shows note", () => {
  const src = readFileSync(new URL("../../src/components/caspofungin-pk-dosing-dialog.tsx", import.meta.url), "utf8");
  assert.ok(src.includes('data-testid="caspo-wt"') && src.includes('data-testid="caspo-inducer"'));
  assert.ok(src.includes("weightKg: v") && src.includes("inducer") && src.includes("aRes.note"));
});
check("M5 TMP renal factor combined with weight dose; absence disclosed", () => {
  const full = computeTmpSmxWeightDose({ weightKg: 64, indication: "pjp", crclMlMin: 45 });
  assert.ok(full.ok && full.dailyTmpMg === 960 && full.renalFactorPct === 100 && full.adjustedDailyTmpMg === 960);
  const half = computeTmpSmxWeightDose({ weightKg: 64, indication: "pjp", crclMlMin: 20 });
  assert.ok(half.ok && half.renalFactorPct === 50 && half.adjustedDailyTmpMg === 480 && half.adjustedPerDoseTmpMg === 160);
  const avoid = computeTmpSmxWeightDose({ weightKg: 64, indication: "pjp", crclMlMin: 10 });
  assert.ok(avoid.ok && avoid.renalFactorPct === 0 && avoid.adjustedDailyTmpMg === 0 && avoid.note.includes("avoid or HD"));
  const noCrcl = computeTmpSmxWeightDose({ weightKg: 64, indication: "pjp" });
  assert.ok(noCrcl.ok && noCrcl.renalFactorPct === null && noCrcl.adjustedDailyTmpMg === null && noCrcl.note.includes("NOT applied"));
  assert.ok(JSON.stringify(half.tableData.rows).includes("Renal adjustment"));
});
check("M5 TMP tablets derive from current weight/indication/CrCl, no stale 960 state in dialog", () => {
  const src = readFileSync(new URL("../../src/components/trimethoprim-smx-pk-dialog.tsx", import.meta.url), "utf8");
  assert.ok(!src.includes('useState("960")') && !src.includes('data-testid="tmp-dose"'));
  assert.ok(src.includes("adjustedDailyTmpMg") && src.includes("dosesPerDay: wRes.dosesPerDay"));
  // 40 kg SSTI + CrCl 20: 8*40=320, renal 50% => 160 mg/day => 1 DS tab/day.
  const w = computeTmpSmxWeightDose({ weightKg: 40, indication: "ssti", crclMlMin: 20 });
  assert.ok(w.ok && w.adjustedDailyTmpMg === 160);
  const t = computeTmpSmxTablets({ dailyTmpMg: w.ok ? (w.adjustedDailyTmpMg ?? -1) : -1, tabletStrength: "ds", dosesPerDay: w.ok ? w.dosesPerDay : undefined });
  assert.ok(t.ok && t.tabletsPerDay === 1 && t.tabletsPerDose === 0.5);
});
check("LM1 TMP uncapped actual-weight disclosure + SMX component, no invented cap", () => {
  const big = computeTmpSmxWeightDose({ weightKg: 200, indication: "pjp", crclMlMin: 60 });
  assert.ok(big.ok && big.dailyTmpMg === 3000 && big.dailySmxMg === 15000);
  assert.ok(big.note.includes("No cap applied") && big.note.includes("actual vs adjusted"));
  assert.ok(JSON.stringify(big.tableData.rows).includes("Cap / dosing weight"));
});
check("L4 TMP fractional tablets show exact + nearest half-tablet rounding", () => {
  const t = computeTmpSmxTablets({ dailyTmpMg: 1000, tabletStrength: "ds", dosesPerDay: 3 });
  assert.ok(t.ok && Math.abs(t.tabletsPerDay - 6.25) < 1e-9 && t.nearestHalfTabletsPerDose === 2 && t.nearestHalfTabletsPerDay === 6); // sweep199: daily derived from per-dose (2 x 3), was 6.5 contradicting per-dose
  assert.ok(t.tabletsPerDose !== null && Math.abs(t.tabletsPerDose - 6.25 / 3) < 1e-9);
  assert.ok(t.roundingNote.includes("nearest half-tablet") && t.roundingNote.includes("not directly dispensable"));
  const exact = computeTmpSmxTablets({ dailyTmpMg: 960, tabletStrength: "ds" });
  assert.ok(exact.ok && exact.tabletsPerDay === 6 && exact.nearestHalfTabletsPerDay === 6 && exact.tabletsPerDose === null);
});
console.log(`sweep198 caspo-tmp: ${passed} checks passed`);
