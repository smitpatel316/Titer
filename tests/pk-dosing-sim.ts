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


// Sweep 178 B4 pins (hand-computed): oral R = Css,max / single-dose Cmax.
check("B4: oral accumulation/loading/t90 correct incl. flip-flop ka < ke", () => {
  const flipFlop = simulatePkDosing({
    route: "oral", doseMg: 100, bioavailability: 0.8, vdL: 20, clLPerHr: 2,
    kaPerHr: 0.05, tauHr: 12, nDoses: 6,
  });
  assert.ok(!("error" in flipFlop));
  // Single-dose Cmax = 1.00 at tmax=13.86h; Css,max = 3.4327384303.
  assert.ok(Math.abs(flipFlop.cssMaxMgL - 3.4327384303) < 1e-9);
  assert.ok(Math.abs(flipFlop.accumulationRatio - 3.4327384303) < 1e-9);
  assert.ok(Math.abs(flipFlop.loadingDoseMg - 343.2738430322) < 1e-6);
  assert.ok(Math.abs(flipFlop.timeTo90PctSsHr - 46.0517018599) < 1e-9); // ln10/ka

  const kaEqKe = simulatePkDosing({
    route: "oral", doseMg: 100, bioavailability: 0.8, vdL: 20, clLPerHr: 2,
    kaPerHr: 0.1, tauHr: 12, nDoses: 6,
  });
  assert.ok(!("error" in kaEqKe));
  assert.ok(Math.abs(kaEqKe.accumulationRatio - 2.400309604) < 1e-9);

  const standard = simulatePkDosing({
    route: "oral", doseMg: 100, bioavailability: 0.8, vdL: 20, clLPerHr: 2,
    kaPerHr: 1.2, tauHr: 12, nDoses: 6,
  });
  assert.ok(!("error" in standard));
  assert.ok(Math.abs(standard.accumulationRatio - 1.4784032009) < 1e-9);
  assert.ok(Math.abs(standard.timeTo90PctSsHr - Math.log(10) / 0.1) < 1e-9);
});

check("B6: derived overflow/underflow and NaN stepsPerDose error loudly", () => {
  assert.ok("error" in simulatePkDosing({
    route: "iv-bolus", doseMg: 100, vdL: 1e-308, clLPerHr: 2, tauHr: 12, nDoses: 5,
  }));
  assert.ok("error" in simulatePkDosing({
    route: "iv-bolus", doseMg: 100, vdL: 1e308, clLPerHr: 1e-308, tauHr: 12, nDoses: 5,
  }));
  assert.ok("error" in simulatePkDosing({
    route: "oral", doseMg: 100, vdL: 20, clLPerHr: 2, kaPerHr: 1,
    tauHr: 12, nDoses: 5, stepsPerDose: Number.NaN,
  }));
});

console.log(`\n${passed}/5 checks passed.`);
