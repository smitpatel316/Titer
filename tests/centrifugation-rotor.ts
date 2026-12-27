import assert from "node:assert/strict";
import {
  computeRcfRpm,
  computeRotorKFactor,
  computeSucroseGradient,
  parseStrictFinite,
} from "../src/lib/centrifugation-rotor";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("RCF <-> RPM round-trips exactly at 10000 RPM, r_max=10 cm", () => {
  const fwd = computeRcfRpm({ mode: "rpm-to-rcf", value: 10000, radiusMaxCm: 10, radiusMinCm: 5 });
  assert.ok(fwd.ok);
  assert.ok(Math.abs(fwd.rcfMax - 11180) < 1e-9);
  assert.ok(fwd.rcfAvg !== null && Math.abs(fwd.rcfAvg - 8385) < 1e-9);

  const rev = computeRcfRpm({ mode: "rcf-to-rpm", value: fwd.rcfMax, radiusMaxCm: 10 });
  assert.ok(rev.ok);
  assert.ok(Math.abs(rev.rpm - 10000) < 1e-9);
});

check("SW 41 Ti k-factor matches 123.6 and converts run time linearly with k", () => {
  const res = computeRotorKFactor({
    rpm: 41000,
    rMinCm: 6.74,
    rMaxCm: 15.31,
    svedbergs: 80,
    refKFactor: 200,
    refTimeMin: 120,
  });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.kFactor - 123.6) < 0.1);
  assert.ok(res.pelletTimeHours !== null && Math.abs(res.pelletTimeHours - res.kFactor / 80) < 1e-12);
  assert.ok(res.convertedTimeMin !== null && Math.abs(res.convertedTimeMin - 120 * (res.kFactor / 200)) < 1e-12);
});

check("sucrose CRC 20C density matches reference within 0.001 g/mL and guards bad input", () => {
  const refs: [number, number][] = [
    [0, 0.9982],
    [20, 1.081],
    [50, 1.2296],
    [60, 1.2865],
  ];
  for (const [pct, expected] of refs) {
    const res = computeSucroseGradient({ percentWW: pct, finalVolumeMl: 100 });
    assert.ok(res.ok);
    assert.ok(Math.abs(res.densityGPerMl - expected) < 0.001, `${pct}%: got ${res.densityGPerMl}`);
    assert.ok(Math.abs(res.sucroseMassG + res.waterMassG - res.totalMassG) < 1e-12);
  }
  assert.equal(parseStrictFinite(""), null);
  assert.equal(computeRcfRpm({ mode: "rpm-to-rcf", value: 1000, radiusMaxCm: 5, radiusMinCm: 6 }).ok, false);
  assert.equal(computeSucroseGradient({ percentWW: 70, finalVolumeMl: 100 }).ok, false);
  assert.equal(computeRotorKFactor({ rpm: 0, rMinCm: 5, rMaxCm: 10 }).ok, false);
});

console.log(`centrifugation-rotor: ${passed} passed`);
