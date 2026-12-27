import assert from "node:assert/strict";
import {
  computeIsotopeDecay,
  computeSpecificActivity,
  convertRadioactivity,
} from "../src/lib/radioisotope-decay";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  
check("sweep179 D11: target validation, invalid unit, SA timing and hot-basis stock volume", () => {
  assert.ok(
    "error" in computeIsotopeDecay({
      initialActivity: 10, elapsedHours: 1, halfLifeHours: 10, targetActivity: 10,
    }),
  );
  assert.ok("error" in convertRadioactivity(1, "parsecs" as never));

  const now = computeSpecificActivity({
    stockActivityConcMciPerMl: 1, specificActivityCiPerMmol: 50,
    decayFraction: 0.5, stockConcTiming: "now",
  });
  assert.ok(!("error" in now));
  assert.ok(Math.abs(now.totalMolarityMicroMolar - 40) < 1e-12);
  assert.ok(Math.abs(now.hotMolarityMicroMolar - 20) < 1e-12);

  const hot = computeSpecificActivity({
    stockActivityConcMciPerMl: 1, specificActivityCiPerMmol: 50,
    decayFraction: 0.5, targetNanoMolar: 10000, finalVolumeUl: 1000,
  });
  assert.ok(!("error" in hot));
  assert.ok(hot.stockVolumeNeededUl !== null && Math.abs(hot.stockVolumeNeededUl - 1000) < 1e-9);
});

console.log(`ok   ${name}`);
  passed++;
}

check("decay gives exact 50% at 1 half-life and 200% at -1 half-life", () => {
  const fwd = computeIsotopeDecay({ initialActivity: 10, elapsedHours: 342.432, halfLifeHours: 342.432 });
  assert.ok(!("error" in fwd));
  assert.ok(Math.abs(fwd.activityNow - 5) < 1e-12);
  assert.ok(Math.abs(fwd.remainingPct - 50) < 1e-12);

  const back = computeIsotopeDecay({ initialActivity: 10, elapsedHours: -342.432, halfLifeHours: 342.432 });
  assert.ok(!("error" in back));
  assert.ok(Math.abs(back.activityNow - 20) < 1e-12);
});

check("radioactivity unit converter maps 1 mCi to exact 37 MBq and 2.22e9 dpm", () => {
  const res = convertRadioactivity(1, "mCi");
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.conversions.MBq - 37) < 1e-12);
  assert.ok(Math.abs(res.conversions.dpm - 2.22e9) < 1e-3);
});

check("specific activity computes molarity, SI GBq/umol, and guards invalid inputs", () => {
  const sa = computeSpecificActivity({
    stockActivityConcMciPerMl: 1.0,
    specificActivityCiPerMmol: 50,
    decayFraction: 1.0,
  });
  assert.ok(!("error" in sa));
  assert.ok(Math.abs(sa.totalMolarityMicroMolar - 20) < 1e-12);
  assert.ok(Math.abs(sa.effectiveSpecificActivityGbqPerUmol - 1.85) < 1e-12);

  assert.ok("error" in computeIsotopeDecay({ initialActivity: -1, elapsedHours: 1, halfLifeHours: 10 }));
  assert.ok("error" in computeIsotopeDecay({ initialActivity: 10, elapsedHours: 1, halfLifeHours: 0 }));
  assert.ok(
    "error" in
      computeSpecificActivity({
        stockActivityConcMciPerMl: 1,
        specificActivityCiPerMmol: 50,
        decayFraction: 1.5,
      }),
  );
});

console.log(`radioisotope-decay: ${passed} passed`);
