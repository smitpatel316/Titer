import assert from "node:assert/strict";
import {
  computeAustinFuMic,
  computeMicrosomalClint,
  computeWellStirredCl,
} from "../src/lib/in-vitro-clint-ivive-calc";

// 1. Microsomal CLint
const cl = computeMicrosomalClint({ halfLifeMin: 20, proteinMgMl: 0.5, fuInc: 0.8 });
assert.equal(cl.ok, true);
assert.ok(cl.clintUUlMinMg > cl.clintAppUlMinMg);
assert.equal(computeMicrosomalClint({ halfLifeMin: 20, proteinMgMl: 0.5, fuInc: 1.5 }).ok, false);

// 2. Well-stirred model
const ws = computeWellStirredCl({ clintLiverMlMinKg: 80, fuPlasma: 0.1, rbRatio: 1 });
assert.equal(ws.ok, true);
assert.ok(ws.extractionRatio > 0 && ws.extractionRatio < 1);
assert.ok(Math.abs(ws.fhOral + ws.extractionRatio - 1) < 1e-12);
assert.equal(ws.extractionClass, "Low");

// 3. Hallifax-Houston fu,mic decreases with higher logP
const lowP = computeAustinFuMic({ logP: 1, proteinMgMl: 0.5 });
const hiP = computeAustinFuMic({ logP: 5, proteinMgMl: 0.5 });
assert.equal(lowP.ok, true);
assert.equal(hiP.ok, true);
assert.ok(hiP.fuMic < lowP.fuMic);

console.log("in-vitro-clint-ivive-calc: 3/3 checks passed");
