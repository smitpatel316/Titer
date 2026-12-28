/// <reference types="node" />
import assert from "node:assert/strict";
import {
  computeImpellerPower,
  computeOtrKla,
  computeScaleUpPv,
} from "../src/lib/bioprocess-kla-otr-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("OTR from kLa and dissolved oxygen driving force", () => {
  const res = computeOtrKla({ klaPerHr: 120, cStarMgL: 7, cLiquidMgL: 2 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.otrMgLHr - 600) < 1e-9);
  assert.ok(Math.abs(res.otrMmolLHr - 600 / 32) < 1e-9);
});

check("impeller power, P/V, and tip speed", () => {
  const res = computeImpellerPower({
    powerNumberNp: 5,
    densityKgM3: 1000,
    rpm: 300,
    impellerDiameterM: 0.1,
    volumeL: 10,
  });
  assert.ok(res.ok);
  // N = 5 rps, P = 5 * 1000 * 125 * 1e-5 = 6.25 W, V = 0.01 m^3 -> P/V = 625 W/m^3
  assert.ok(Math.abs(res.powerW - 6.25) < 1e-9);
  assert.ok(Math.abs(res.pvWM3 - 625) < 1e-9);
  assert.ok(Math.abs(res.tipSpeedMS - Math.PI * 0.5) < 1e-9);
});

check("scale-up conserves P/V or tip speed and rejects invalid criterion", () => {
  const pv = computeScaleUpPv({
    criterion: "constant-pv",
    sourceRpm: 300,
    sourceDiameterM: 0.1,
    targetDiameterM: 0.5,
  });
  assert.ok(pv.ok);
  assert.ok(Math.abs(pv.pvRatio - 1.0) < 1e-9);
  assert.ok(pv.tipSpeedRatio > 1.0);

  const tip = computeScaleUpPv({
    criterion: "constant-tip-speed",
    sourceRpm: 300,
    sourceDiameterM: 0.1,
    targetDiameterM: 0.5,
  });
  assert.ok(tip.ok);
  assert.ok(Math.abs(tip.tipSpeedRatio - 1.0) < 1e-9);
  assert.equal(tip.targetRpm, 60);

  const bad = computeScaleUpPv({
    criterion: "constant-re" as "constant-pv",
    sourceRpm: 300,
    sourceDiameterM: 0.1,
    targetDiameterM: 0.5,
  });
  assert.ok(!bad.ok && bad.error.includes("criterion"));
});

console.log(`\n${passed}/${passed} checks passed.`);
