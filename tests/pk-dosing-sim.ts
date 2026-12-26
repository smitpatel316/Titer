import assert from "node:assert/strict";
import { simulatePkDosing } from "../src/stats/xy/pk-dosing-sim";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("IV bolus closed-form metrics match exact formulas", () => {
  const res = simulatePkDosing({
    route: "iv-bolus",
    doseMg: 100,
    vdL: 20,
    clLPerHr: 2,
    tauHr: 12,
    nDoses: 8,
  });
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.kePerHr - 0.1) < 1e-12);
  assert.ok(Math.abs(res.halfLifeHr - Math.LN2 / 0.1) < 1e-9);
  const expectedR = 1 / (1 - Math.exp(-1.2));
  assert.ok(Math.abs(res.accumulationRatio - expectedR) < 1e-9);
  assert.ok(Math.abs(res.cssAvgMgL - 100 / 24) < 1e-9);
  assert.ok(Math.abs(res.cssMaxMgL - 5 * expectedR) < 1e-9);
  assert.ok(Math.abs(res.cssMinMgL - res.cssMaxMgL * Math.exp(-1.2)) < 1e-9);
  assert.equal(res.tmaxSsHr, 0);
  assert.equal(res.table.columns.length, 2);
});

check("oral route handles standard ka != ke and exact L'Hopital limit ka == ke", () => {
  const oral = simulatePkDosing({
    route: "oral",
    doseMg: 100,
    bioavailability: 0.8,
    vdL: 20,
    clLPerHr: 2,
    kaPerHr: 1.2,
    tauHr: 12,
    nDoses: 6,
  });
  assert.ok(!("error" in oral));
  assert.ok(oral.cssMaxMgL > oral.cssAvgMgL && oral.cssAvgMgL > oral.cssMinMgL);
  assert.ok(oral.tmaxSsHr > 0 && oral.tmaxSsHr < 12);

  const flipFlop = simulatePkDosing({
    route: "oral",
    doseMg: 100,
    bioavailability: 0.8,
    vdL: 20,
    clLPerHr: 2,
    kaPerHr: 0.1, // exactly equal to ke = 0.1
    tauHr: 12,
    nDoses: 6,
  });
  assert.ok(!("error" in flipFlop));
  assert.ok(Number.isFinite(flipFlop.cssMaxMgL) && Number.isFinite(flipFlop.cssMinMgL));
  assert.ok(flipFlop.profile.every((p) => Number.isFinite(p.concMgL) && p.concMgL >= 0));
});

check("refuses invalid dosing parameters loudly", () => {
  assert.ok(
    "error" in
      simulatePkDosing({ route: "oral", doseMg: 0, vdL: 20, clLPerHr: 2, tauHr: 12, nDoses: 5 }),
  );
  assert.ok(
    "error" in
      simulatePkDosing({
        route: "oral",
        doseMg: 100,
        bioavailability: 1.5,
        vdL: 20,
        clLPerHr: 2,
        tauHr: 12,
        nDoses: 5,
      }),
  );
});

console.log(`\n${passed}/3 checks passed.`);
