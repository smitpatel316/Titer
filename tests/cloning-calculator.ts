import assert from "node:assert/strict";
import {
  computeLigationPlan,
  computeTransformationEfficiency,
} from "../src/lib/cloning-calculator";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("computes exact ligation insert mass, pmol, water fill, and warns on overflow", () => {
  const plan = computeLigationPlan({
    vectorBp: 4000,
    vectorMassNg: 50,
    vectorConcNgUl: 50,
    totalVolumeUl: 20,
    inserts: [{ name: "GFP", lengthBp: 1000, molarRatio: 3, concNgUl: 25 }],
  });
  assert.ok(!("error" in plan));
  // Insert mass = 50 * (1000/4000) * 3 = 37.5 ng
  assert.ok(Math.abs(plan.inserts[0]!.massNg - 37.5) < 1e-9);
  assert.ok(Math.abs(plan.vectorVolumeUl! - 1.0) < 1e-9);
  assert.ok(Math.abs(plan.inserts[0]!.volumeUl! - 1.5) < 1e-9);
  assert.ok(Math.abs(plan.waterVolumeUl! - 17.5) < 1e-9);
  assert.equal(plan.warnings.length, 0);
  assert.equal(plan.table.columns.length, 6);

  const overflow = computeLigationPlan({
    vectorBp: 4000,
    vectorMassNg: 100,
    vectorConcNgUl: 10,
    totalVolumeUl: 10,
    inserts: [{ name: "Big", lengthBp: 2000, molarRatio: 3, concNgUl: 10 }],
  });
  assert.ok(!("error" in overflow));
  assert.ok(overflow.warnings.some((w) => w.includes("exceeds total reaction volume")));
});

check("computes transformation efficiency CFU/ug and rejects invalid inputs", () => {
  const tx = computeTransformationEfficiency({
    colonies: 150,
    dnaNg: 0.1,
    recoveryVolUl: 1000,
    platedVolUl: 100,
    dilutionFactor: 1,
  });
  assert.ok(!("error" in tx));
  // dnaPlatedUg = 0.0001 * 0.1 = 1e-5 -> 150 / 1e-5 = 1.5e7 (moderate)
  assert.ok(Math.abs(tx.cfuPerUg - 1.5e7) / 1.5e7 < 1e-9);
  assert.equal(tx.competenceTier, "moderate");

  assert.ok(
    "error" in
      computeTransformationEfficiency({
        colonies: 10,
        dnaNg: 1,
        recoveryVolUl: 100,
        platedVolUl: 200,
      }),
  );
  assert.ok(
    "error" in
      computeTransformationEfficiency({
        colonies: -1,
        dnaNg: 1,
        recoveryVolUl: 1000,
        platedVolUl: 100,
      }),
  );
});


check("sweep178 C6/C7: fractional bp and overflow refused", () => {
  assert.ok(
    "error" in
      computeLigationPlan({
        vectorBp: 4000.5,
        vectorMassNg: 50,
        inserts: [{ name: "GFP", lengthBp: 1000, molarRatio: 3 }],
      }),
  );
  assert.ok(
    "error" in
      computeLigationPlan({
        vectorBp: 4000,
        vectorMassNg: 50,
        inserts: [{ name: "GFP", lengthBp: 0.5, molarRatio: 3 }],
      }),
  );
  assert.ok(
    "error" in
      computeLigationPlan({
        vectorBp: 4000,
        vectorMassNg: 1e308,
        vectorConcNgUl: 0.5,
        totalVolumeUl: 20,
        inserts: [{ name: "GFP", lengthBp: 1000, molarRatio: 3, concNgUl: 1 }],
      }),
  );
});

console.log(`\n${passed}/3 checks passed.`);
