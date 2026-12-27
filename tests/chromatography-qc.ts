import assert from "node:assert/strict";
import { computeChromatographyPeak, computeInjectionRsd, computePeakResolution } from "../src/lib/chromatography-qc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("USP plate count (half-height & tangent), k', and tailing factor", () => {
  const peak = computeChromatographyPeak({
    tR: 10.0,
    t0: 1.0,
    widthMethod: "half-height",
    width: 0.2,
    frontWidth05: 0.2,
    tailWidth05: 0.24,
    columnLengthMm: 150,
  });
  assert.ok(!("error" in peak));
  assert.ok(Math.abs(peak.theoreticalPlates - 13850) < 1e-6);
  assert.ok(Math.abs((peak.capacityFactor ?? 0) - 9.0) < 1e-9);
  assert.ok(Math.abs((peak.uspTailingFactor ?? 0) - 1.1) < 1e-9);

  const tan = computeChromatographyPeak({
    tR: 10.0,
    widthMethod: "tangent",
    width: 0.4,
  });
  assert.ok(!("error" in tan));
  assert.ok(Math.abs(tan.theoreticalPlates - 10000) < 1e-6);
});

check("peak resolution Rs = 2.36 and selectivity α", () => {
  const res = computePeakResolution({
    t0: 1.0,
    tR1: 8.0,
    w50_1: 0.2,
    tR2: 8.8,
    w50_2: 0.2,
  });
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.resolution - 2.36) < 1e-9);
  assert.ok(Math.abs((res.selectivity ?? 0) - 7.8 / 7.0) < 1e-9);
  assert.ok(res.grade.includes("Baseline resolved"));
});

check("injection %RSD pass/fail and validation guards", () => {
  const pass = computeInjectionRsd({ values: [1002, 998, 1005, 995, 1000, 1000] });
  assert.ok(!("error" in pass));
  assert.equal(pass.pass, true);

  const fail = computeInjectionRsd({ values: [100, 120, 80, 115], maxRsdPct: 2.0 });
  assert.ok(!("error" in fail));
  assert.equal(fail.pass, false);

  assert.ok("error" in computeChromatographyPeak({ tR: 1, t0: 2, widthMethod: "half-height", width: 0.1 }));
  assert.ok("error" in computePeakResolution({ tR1: 9, w50_1: 0.2, tR2: 8, w50_2: 0.2 }));
  assert.ok("error" in computeInjectionRsd({ values: [100, 101] }));
});

check("sweep179 C11/C16/C18: selectivity needs t0, grade bands, enum guards", () => {
  const noT0 = computePeakResolution({ tR1: 8, w50_1: 0.2, tR2: 8.8, w50_2: 0.2 });
  assert.ok(!("error" in noT0));
  assert.equal(noT0.selectivity, null);
  const rs16 = computePeakResolution({ t0: 1, tR1: 8, w50_1: 0.2, tR2: 8 + (1.6 * 0.4) / 1.18, w50_2: 0.2 });
  assert.ok(!("error" in rs16));
  assert.ok(rs16.grade.includes("Baseline resolved"));
  assert.ok("error" in computeChromatographyPeak({ tR: 10, widthMethod: "bogus" as never, width: 0.2 }));
  assert.ok(
    "error" in computeChromatographyPeak({ tR: 10, widthMethod: "half-height", width: 0.2, frontWidth05: 0.2 }),
  );
});

console.log(`chromatography-qc: ${passed} passed`);
