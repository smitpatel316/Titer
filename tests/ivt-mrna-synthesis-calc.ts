/// <reference types="node" />
import assert from "node:assert/strict";
import { computeCapGtpStoich, computeMrnaA260Yield, computeT7IvtMastermix } from "../src/lib/ivt-mrna-synthesis-calc";

const m = computeT7IvtMastermix({ reactionVolUl: 20, templateMassNg: 1000, templateConcNgUl: 250, replicates: 2, overagePct: 10 });
assert.equal(m.ok && m.waterUl === 7, true);
const c = computeCapGtpStoich({ capToGtpRatio: 4, gtpFinalMm: 2, reactionVolUl: 20, capStockMm: 40 });
assert.equal(c.ok && c.predictedCappingPct === 80, true);
const y = computeMrnaA260Yield({ a260: 1.2, dilutionFactor: 20, elutionVolUl: 50, lengthNt: 1500 });
assert.equal(y.ok && y.concNgUl === 960 && y.totalYieldUg === 48, true);
console.log("1/1 ivt-mrna-synthesis-calc tests passed.");
