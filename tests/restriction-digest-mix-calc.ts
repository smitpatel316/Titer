/// <reference types="node" />
import assert from "node:assert/strict";
import { computeDigestMasterMix, computeFragmentPmolEnds, computeGlycerolStarCheck } from "../src/lib/restriction-digest-mix-calc";

const mix = computeDigestMasterMix({ dnaMassNg: 1000, dnaConcNgUl: 200, enzyme1Units: 10, enzyme1StockUUl: 20, reactionVolUl: 20, replicates: 4, overagePct: 10 });
assert.equal(mix.ok, true);
if (mix.ok) assert.ok(mix.waterVolUl > 10 && Math.abs(mix.totalScaleFactor - 4.4) < 1e-9);
const glyBad = computeGlycerolStarCheck({ enzyme1VolUl: 2, enzyme2VolUl: 1, reactionVolUl: 20, stockGlycerolPct: 50 });
assert.equal(glyBad.ok && glyBad.safe, false);
const end = computeFragmentPmolEnds({ vectorMassNg: 50, vectorBp: 5000, insertBp: 1500, molarRatio: 3 });
assert.equal(end.ok, true);
if (end.ok) assert.ok(Math.abs(end.insertMassNgNeeded - 45) < 1e-6);
console.log("1/1 restriction-digest-mix-calc tests passed.");
