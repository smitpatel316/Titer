/// <reference types="node" />
import assert from "node:assert/strict";
import { computeAreaSafetyFactor, computeFluxPressureDrop, computeVmaxSizing } from "../src/lib/sterile-filter-vmax-calc";

const vm = computeVmaxSizing({ time1Min: 5, vol1Ml: 200, time2Min: 15, vol2Ml: 450, testAreaCm2: 10, batchVolL: 100 });
assert.equal(vm.ok, true);
if (vm.ok) assert.ok(vm.vMaxLM2 > 500 && vm.minAreaCm2 > 0);
const sf = computeAreaSafetyFactor({ batchVolL: 100, vMaxLM2: 800, safetyFactor: 1.5 });
assert.equal(sf.ok && sf.designAreaCm2, 1875);
const fl = computeFluxPressureDrop({ flowRateLMin: 2, areaM2: 0.2, deltaPBar: 1.5 });
assert.equal(fl.ok && fl.fluxLMH, 600);
assert.equal(computeAreaSafetyFactor({ batchVolL: 100, vMaxLM2: 800, safetyFactor: 0.5 }).ok, false);
console.log("1/1 sterile-filter-vmax-calc tests passed.");
