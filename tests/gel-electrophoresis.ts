import assert from "node:assert/strict";
import {
  computeAgaroseGelRecipe,
  computeSdsPageRecipe,
  fitGelLadder,
} from "../src/lib/gel-electrophoresis";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  
check("sweep179 D12: PI label follows alpha; slope-sign and distance sanity; missing unknowns", () => {
  const ladder = [
    { distanceMm: 10, size: 100 }, { distanceMm: 20, size: 50 },
    { distanceMm: 30, size: 25 }, { distanceMm: 40, size: 12.5 },
  ];
  const res = fitGelLadder({ ladder, unknowns: [25], alpha: 0.1 });
  assert.ok(!("error" in res));
  assert.ok(res.table.columns.some((c) => c.includes("90% PI")));

  assert.ok(
    "error" in fitGelLadder({
      ladder: ladder.map((b) => ({ distanceMm: b.distanceMm, size: 200 - b.size })),
      unknowns: [25],
    }),
  );
  assert.ok("error" in fitGelLadder({ ladder, unknowns: [-5] }));
  const noUnknowns = fitGelLadder({ ladder, unknowns: undefined as unknown as number[] });
  assert.ok(!("error" in noUnknowns));
  assert.equal(noUnknowns.predictions.length, 0);
});

console.log(`ok   ${name}`);
  passed++;
}

check("log-linear ladder predicts 25 mm -> 35.355 kDa and flags extrapolation", () => {
  const res = fitGelLadder({
    ladder: [
      { distanceMm: 10, size: 100 },
      { distanceMm: 20, size: 50 },
      { distanceMm: 30, size: 25 },
      { distanceMm: 40, size: 12.5 },
    ],
    unknowns: [25, 45],
    unit: "kDa",
  });
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.rSquared - 1) < 1e-12);
  assert.ok(Math.abs(res.predictions[0]!.predictedSize - 100 * Math.pow(0.5, 1.5)) < 1e-6);
  assert.equal(res.predictions[0]!.extrapolated, false);
  assert.equal(res.predictions[1]!.extrapolated, true);
});

check("SDS-PAGE Laemmli 10% / 10 mL recipe and over-ceiling refusal", () => {
  const sds = computeSdsPageRecipe({ targetPct: 10, volumeMl: 10, stockPct: 30 });
  assert.ok(!("error" in sds));
  assert.ok(Math.abs(sds.acrylamideMl - 10 / 3) < 1e-9);
  assert.ok(Math.abs(sds.tris15MMl - 2.5) < 1e-9);
  assert.ok(Math.abs(sds.waterMl - (10 - 10 / 3 - 2.5 - 0.1 - 0.1 - 0.004)) < 1e-9); // TEMED in balance
  assert.ok(Math.abs(sds.temedUl - 4) < 1e-9);

  assert.ok("error" in computeSdsPageRecipe({ targetPct: 25, volumeMl: 10, stockPct: 30 }));
});

check("agarose 1% / 50 mL recipe and fragment recommendation", () => {
  const ag = computeAgaroseGelRecipe({ agarosePct: 1.0, bufferVolumeMl: 50, targetFragmentBp: 1500 });
  assert.ok(!("error" in ag));
  assert.ok(Math.abs(ag.agaroseGrams - 0.5) < 1e-9);
  assert.ok(Math.abs(ag.tae50xMl - 1.0) < 1e-9);
  assert.ok(Math.abs(ag.dye10000xUl - 5.0) < 1e-9);
  assert.equal(ag.recommendedPctRange, "1.0–1.2%");
});

console.log(`gel-electrophoresis: ${passed} passed`);
