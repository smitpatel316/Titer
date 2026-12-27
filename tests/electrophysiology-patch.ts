import assert from "node:assert/strict";
import {
  computeCableTheory,
  computeMembraneRC,
  computeVoltageClampError,
  parseStrictFinite,
} from "../src/lib/electrophysiology-patch";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("voltage-clamp computes exact LJP + Rs drop and warns when > 5 mV", () => {
  const res = computeVoltageClampError({
    vCmdMv: -20,
    vLjpMv: 10,
    vRevMv: -80,
    iClampPa: 500,
    rsMOhm: 15,
    compPct: 70,
  });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.vDropMv - 2.25) < 1e-12);
  assert.ok(Math.abs(res.vMemTrueMv - -32.25) < 1e-12);
  assert.ok(res.chordConductanceNs !== null && Math.abs(res.chordConductanceNs - 500 / 47.75) < 1e-9);
  assert.equal(res.clampErrorWarning, false);

  const uncomp = computeVoltageClampError({
    vCmdMv: -20,
    vLjpMv: 10,
    vRevMv: -80,
    iClampPa: 500,
    rsMOhm: 15,
    compPct: 0,
  });
  assert.ok(uncomp.ok);
  assert.equal(uncomp.clampErrorWarning, true);
});

check("membrane RC computes exact tau_m, cutoff f_c, and surface area", () => {
  const rc = computeMembraneRC({
    rmMOhm: 200,
    cmPf: 25,
    rsMOhm: 10,
    specificCmUfPerCm2: 1.0,
  });
  assert.ok(rc.ok);
  assert.ok(Math.abs(rc.tauMembraneMs - 5.0) < 1e-12);
  assert.ok(Math.abs(rc.cutoffHz - 1 / (2 * Math.PI * 0.00025)) < 1e-6);
  assert.ok(Math.abs(rc.surfaceAreaUm2 - 2500) < 1e-10);
});

check("Rall cable theory computes exact lambda, R_inf, attenuation, and guards bad inputs", () => {
  const c = computeCableTheory({
    diameterUm: 2.0,
    rmSpecificOhmCm2: 20000,
    riSpecificOhmCm: 150,
    distanceUm: 200,
  });
  assert.ok(c.ok);
  assert.ok(Math.abs(c.lambdaUm - 816.4966) < 0.01);
  assert.ok(Math.abs(c.rInfMOhm - 389.848) < 0.05);

  const c0 = computeCableTheory({
    diameterUm: 2.0,
    rmSpecificOhmCm2: 20000,
    riSpecificOhmCm: 150,
    distanceUm: 0,
  });
  assert.ok(c0.ok && Math.abs(c0.attenuationPct - 100) < 1e-12);

  assert.equal(parseStrictFinite(""), null);
  assert.equal(
    computeVoltageClampError({ vCmdMv: -20, vLjpMv: 0, vRevMv: -80, iClampPa: 100, rsMOhm: 10, compPct: 99 }).ok,
    false,
  );
  assert.equal(computeMembraneRC({ rmMOhm: 0, cmPf: 25, rsMOhm: 10, specificCmUfPerCm2: 1 }).ok, false);
  assert.equal(computeCableTheory({ diameterUm: 0, rmSpecificOhmCm2: 20000, riSpecificOhmCm: 150, distanceUm: 100 }).ok, false);
});

console.log(`electrophysiology-patch: ${passed} passed`);
