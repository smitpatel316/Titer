import assert from "node:assert/strict";
import { generateRandomizationPlan } from "../src/lib/randomization-blinding";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("seeded block randomization is deterministic, balanced per stratum, and hides arms in blinded sheet", () => {
  const p1 = generateRandomizationPlan({
    arms: ["Control", "Treated"],
    strata: ["Female", "Male"],
    nPerArm: 6,
    seed: 42,
  });
  const p2 = generateRandomizationPlan({
    arms: ["Control", "Treated"],
    strata: ["Female", "Male"],
    nPerArm: 6,
    seed: 42,
  });
  assert.ok(!("error" in p1) && !("error" in p2));
  assert.deepEqual(p1.assignments, p2.assignments);
  assert.equal(p1.totalSubjects, 24);
  assert.equal(p1.balance.Female!.Control, 6);
  assert.equal(p1.balance.Female!.Treated, 6);
  assert.equal(p1.balance.Male!.Control, 6);
  assert.equal(p1.balance.Male!.Treated, 6);
  assert.equal(new Set(p1.assignments.map((a) => a.blindId)).size, 24);
  assert.deepEqual(p1.blindedSheetTable.columns, ["Blind ID", "Stratum", "Observation"]);
  assert.equal(p1.masterKeyTable.rows.length, 24);
});

check("refuses invalid block sizes, duplicate arms, and <2 arms loudly", () => {
  assert.ok("error" in generateRandomizationPlan({ arms: ["A"], nPerArm: 4, seed: 1 }));
  assert.ok("error" in generateRandomizationPlan({ arms: ["A", "A"], nPerArm: 4, seed: 1 }));
  assert.ok(
    "error" in generateRandomizationPlan({ arms: ["A", "B"], nPerArm: 4, blockSize: 3, seed: 1 }),
  );
});

console.log(`\n${passed}/2 checks passed.`);
