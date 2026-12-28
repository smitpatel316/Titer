/// <reference types="node" />
import assert from "node:assert/strict";
import { computeKinactKiHyperbolic, computePresteadyBurstSite, computeTimeDepIc50Shift } from "../src/lib/covalent-kinact-ki-calc";

const k = computeKinactKiHyperbolic({ kInactPerSec: 0.01, kiUm: 0.5, concUm: 1 });
assert.equal(k.ok && Math.abs(k.efficiencyM1S1 - 2e4) < 1e-6, true);
const b = computePresteadyBurstSite({ burstAmplitudeUm: 0.85, nominalEnzymeUm: 1, burstRatePerSec: 2, steadyStateRateUmS: 0.5 });
assert.equal(b.ok && b.activeSiteFracPct === 85, true);
const s = computeTimeDepIc50Shift({ ic50NoPreinc: 1.0, ic50Preinc: 0.2, preincMin: 30 });
assert.equal(s.ok && s.foldShift === 5 && s.timeDependentFlag, true);
console.log("1/1 covalent-kinact-ki-calc tests passed.");
