import assert from "node:assert/strict";
import { runTwoWayAnovaSuite } from "../src/stats/grouped/two-way-anova-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("balanced 2x2 yields exact integer SS and F values", () => {
  const res = runTwoWayAnovaSuite(
    [
      { factorA: "Control", factorB: "Low", values: [10, 11, 12] },
      { factorA: "Control", factorB: "High", values: [12, 13, 14] },
      { factorA: "Treated", factorB: "Low", values: [14, 15, 16] },
      { factorA: "Treated", factorB: "High", values: [24, 25, 26] },
    ],
    { factorAName: "Treatment", factorBName: "Dose" },
  );
  assert.ok(!("error" in res));
  assert.equal(res.balanced, true);
  assert.ok(Math.abs(res.factorA.ss - 192) < 1e-9);
  assert.ok(Math.abs(res.factorB.ss - 108) < 1e-9);
  assert.ok(Math.abs(res.interaction.ss - 48) < 1e-9);
  assert.ok(Math.abs(res.errorSs - 8) < 1e-9);
  assert.ok(Math.abs(res.totalSs - 356) < 1e-9);
  assert.ok(Math.abs(res.factorA.f - 192) < 1e-9);
  assert.ok(Math.abs(res.factorB.f - 108) < 1e-9);
  assert.ok(Math.abs(res.interaction.f - 48) < 1e-9);
  assert.equal(res.interactionPresent, true);
  assert.equal(res.simpleEffectsBWithinA.length, 2);
});

check("unbalanced 2x2 Type III interaction matches closed-form contrast", () => {
  const c00 = [10, 12]; // n=2, mean=11
  const c01 = [13, 15, 14, 14]; // n=4, mean=14
  const c10 = [15, 17, 16]; // n=3, mean=16
  const c11 = [24, 26, 25, 27, 23]; // n=5, mean=25
  const res = runTwoWayAnovaSuite([
    { factorA: "A0", factorB: "B0", values: c00 },
    { factorA: "A0", factorB: "B1", values: c01 },
    { factorA: "A1", factorB: "B0", values: c10 },
    { factorA: "A1", factorB: "B1", values: c11 },
  ]);
  assert.ok(!("error" in res));
  assert.equal(res.balanced, false);
  const d = 11 - 14 - 16 + 25; // +6
  const expectedSsAb = (d * d) / (1 / 2 + 1 / 4 + 1 / 3 + 1 / 5);
  assert.ok(Math.abs(res.interaction.ss - expectedSsAb) < 1e-9);
});

check("2x3 factorial design computes correct degrees of freedom", () => {
  const res = runTwoWayAnovaSuite([
    { factorA: "A1", factorB: "B1", values: [1, 2] },
    { factorA: "A1", factorB: "B2", values: [3, 4] },
    { factorA: "A1", factorB: "B3", values: [5, 6] },
    { factorA: "A2", factorB: "B1", values: [2, 3] },
    { factorA: "A2", factorB: "B2", values: [4, 5] },
    { factorA: "A2", factorB: "B3", values: [8, 9] },
  ]);
  assert.ok(!("error" in res));
  assert.equal(res.factorA.df, 1);
  assert.equal(res.factorB.df, 2);
  assert.equal(res.interaction.df, 2);
  assert.equal(res.errorDf, 6);
  assert.equal(res.totalDf, 11);
});

check("refuses missing cells and zero residual df loudly", () => {
  const missing = runTwoWayAnovaSuite([
    { factorA: "A1", factorB: "B1", values: [1, 2] },
    { factorA: "A1", factorB: "B2", values: [3, 4] },
    { factorA: "A2", factorB: "B1", values: [5, 6] },
  ]);
  assert.ok("error" in missing);

  const noDf = runTwoWayAnovaSuite([
    { factorA: "A1", factorB: "B1", values: [1] },
    { factorA: "A1", factorB: "B2", values: [2] },
    { factorA: "A2", factorB: "B1", values: [3] },
    { factorA: "A2", factorB: "B2", values: [4] },
  ]);
  assert.ok("error" in noDf);
});

check("sweep179 C10: unbalanced table has no Total, sd null at n=1, A-within-B", () => {
  const res = runTwoWayAnovaSuite([
    { factorA: "A1", factorB: "B1", values: [10] },
    { factorA: "A1", factorB: "B2", values: [12, 13, 14] },
    { factorA: "A2", factorB: "B1", values: [14, 15, 16] },
    { factorA: "A2", factorB: "B2", values: [24, 25, 26] },
  ]);
  assert.ok(!("error" in res));
  assert.equal(res.balanced, false);
  assert.ok(!res.table.rows.some((r) => r[0] === "Total"));
  assert.ok(res.table.rows.some((r) => String(r[0]).includes("do not sum")));
  assert.equal(res.cellSummaries[0]!.sd, null);
  assert.equal(res.simpleEffectsAWithinB.length, 2);
  assert.equal(res.marginalMeans.length, 4);
  assert.ok(res.notes.some((n) => n.includes("multiplicity")));
});

console.log(`two-way-anova-suite: ${passed} passed`);
