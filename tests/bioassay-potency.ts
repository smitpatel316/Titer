import assert from "node:assert/strict";
import {
  computeParallelLinePotency,
  parseBioassayArm,
} from "../src/stats/xy/bioassay-potency";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("positive-slope and negative-slope 2x potent assays both recover exact RP=2.0", () => {
  const doses = [1, 3, 10, 30];
  const pos = computeParallelLinePotency({
    standard: doses.map((dose) => ({ dose, response: 10 + 50 * Math.log10(dose) })),
    test: doses.map((dose) => ({ dose, response: 10 + 50 * Math.log10(2 * dose) })),
  });
  assert.ok(pos.ok);
  assert.ok(Math.abs(pos.relativePotency - 2.0) < 1e-10);
  assert.ok(Math.abs(pos.pParallelism - 1.0) < 1e-10);
  assert.equal(pos.overallValid, true);

  const neg = computeParallelLinePotency({
    standard: doses.map((dose) => ({ dose, response: 100 - 40 * Math.log10(dose) })),
    test: doses.map((dose) => ({ dose, response: 100 - 40 * Math.log10(2 * dose) })),
  });
  assert.ok(neg.ok);
  assert.ok(Math.abs(neg.relativePotency - 2.0) < 1e-10);
  assert.equal(neg.overallValid, true);
});

check("non-parallel slopes fail parallelism validity; noisy parallel yields bounded Fieller CI", () => {
  const doses = [1, 3, 10, 30];
  const nonPar = computeParallelLinePotency({
    standard: doses.flatMap((dose) => [
      { dose, response: 10 + 40 * Math.log10(dose) - 0.5 },
      { dose, response: 10 + 40 * Math.log10(dose) + 0.5 },
    ]),
    test: doses.flatMap((dose) => [
      { dose, response: 10 + 10 * Math.log10(dose) - 0.5 },
      { dose, response: 10 + 10 * Math.log10(dose) + 0.5 },
    ]),
  });
  assert.ok(nonPar.ok);
  assert.equal(nonPar.parallelismValid, false);
  assert.equal(nonPar.overallValid, false);

  const noisy = computeParallelLinePotency({
    standard: [
      { dose: 1, response: 19.5 },
      { dose: 1, response: 20.6 },
      { dose: 3, response: 38.6 },
      { dose: 3, response: 39.8 },
      { dose: 10, response: 59.3 },
      { dose: 10, response: 60.8 },
      { dose: 30, response: 78.4 },
      { dose: 30, response: 79.8 },
    ],
    test: [
      { dose: 1, response: 26.8 },
      { dose: 1, response: 27.4 },
      { dose: 3, response: 45.6 },
      { dose: 3, response: 46.7 },
      { dose: 10, response: 66.5 },
      { dose: 10, response: 67.6 },
      { dose: 30, response: 85.4 },
      { dose: 30, response: 86.7 },
    ],
  });
  assert.ok(noisy.ok && noisy.potencyCi !== null);
  assert.ok(noisy.fiellerG < 1);
  assert.ok(noisy.potencyCi[0] < 1.5 && 1.5 < noisy.potencyCi[1]);
});

check("rejects dose<=0, <3 points, constant doses, and blank inputs", () => {
  assert.equal(parseBioassayArm("0, 10\n1, 20\n10, 30").ok, false);
  assert.equal(parseBioassayArm("1, 10\n10, 30").ok, false);
  assert.equal(parseBioassayArm("1, \n10, 30\n30, 40").ok, false);
  assert.equal(
    computeParallelLinePotency({
      standard: [
        { dose: 5, response: 10 },
        { dose: 5, response: 11 },
        { dose: 5, response: 12 },
      ],
      test: [
        { dose: 1, response: 10 },
        { dose: 5, response: 20 },
        { dose: 10, response: 30 },
      ],
    }).ok,
    false,
  );
});

console.log(`bioassay-potency: ${passed} passed`);
