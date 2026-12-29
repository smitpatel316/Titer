// Sweep 188 lane D pins (UNRUN at authoring: code-reading lane, no builds).
import assert from "node:assert/strict";
import { computeFrapRecovery } from "../../src/lib/frap-recovery-diffusion-calc";
import { computeCalciumSnr } from "../../src/lib/calcium-imaging-dff-calc";
import { computeSolventOption1Limit, computeSolventDoseLimit, computeSolventExposure } from "../../src/lib/residual-solvent-pde-limit-calc";
import { computeExosomeConcentration, computeExosomeRecovery, computeExosomePurity } from "../../src/lib/exosome-isolation-yield-calc";

// FRAP recovery curve: same ordering/non-negative bounds as mobile fraction.
assert.ok(!computeFrapRecovery({ timeS: 10, fInfinity: -50 }).ok);
assert.ok(!computeFrapRecovery({ timeS: 10, fInfinity: 110 }).ok);
assert.ok(!computeFrapRecovery({ timeS: 10, fInfinity: 10 }).ok);
assert.ok(!computeFrapRecovery({ timeS: 10, fPre: 20, fPost: 20, fInfinity: 20 }).ok);
const fr = computeFrapRecovery({ timeS: 10, halfTimeS: 10 });
assert.ok(fr.ok && Math.abs(fr.fluorescence - 50) < 1e-9);

// Calcium SNR: deltaF/F0 floor is -1 (F >= 0); signed dips at/above it stay valid.
assert.ok(!computeCalciumSnr({ peakDff: -1.01 }).ok);
const snr = computeCalciumSnr({ peakDff: -1 });
assert.ok(snr.ok && snr.snr === -20);

// Residual solvent: measured ppm cannot exceed 100% w/w; limits above it warn.
assert.ok(!computeSolventExposure({ measuredPpm: 1_000_001 }).ok);
assert.ok(computeSolventExposure({ measuredPpm: 1_000_000 }).ok);
const o1 = computeSolventOption1Limit({ pdeMgDay: 20000 });
assert.ok(o1.ok && o1.limitPpm === 2_000_000
  && o1.tableData.rows.some((r) => r[0] === "Warning"));
const dl = computeSolventDoseLimit({ dailyDoseG: 0.001, pdeMgDay: 5 });
assert.ok(dl.ok && dl.limitPpm === 5_000_000
  && dl.tableData.rows.some((r) => r[0] === "Warning"));
const dlOk = computeSolventDoseLimit({ dailyDoseG: 2, pdeMgDay: 5 });
assert.ok(dlOk.ok && !dlOk.tableData.rows.some((r) => r[0] === "Warning"));

// Exosome: zero numerator counts are valid endpoints (blank / failed isolation).
const c0 = computeExosomeConcentration({ measuredPerMl: 0 });
assert.ok(c0.ok && c0.particlesPerMl === 0);
const r0 = computeExosomeRecovery({ recoveredParticles: 0 });
assert.ok(r0.ok && r0.recoveryPct === 0);
const p0 = computeExosomePurity({ proteinUgMl: 50, particlesPerMl: 0 });
assert.ok(p0.ok && p0.particlesPerUg === 0);
assert.ok(!computeExosomeRecovery({ recoveredParticles: 0, inputParticles: 0 }).ok);
assert.ok(!computeExosomePurity({ proteinUgMl: 0 }).ok);

console.log("sweep188 lab-d pins passed.");
