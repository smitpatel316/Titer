import assert from "node:assert/strict";
import {
  computeLongReadCoverage,
  computeLongReadLibraryPool,
  computeLongReadN50Summary,
  parseStrictFinite,
} from "../src/lib/long-read-n50-nanopore-calc";

assert.equal(parseStrictFinite("90"), 90);
assert.equal(parseStrictFinite(""), null);
const n50 = computeLongReadN50Summary({ lengthsBp: [1000, 2000, 5000, 8000, 12000] });
assert.ok(n50.ok && n50.totalBases === 28000 && n50.n50Bp === 8000 && n50.l50Count === 2 && n50.n90Bp === 2000);
const cov = computeLongReadCoverage({ yieldGb: 90, genomeSizeMb: 3000 });
assert.ok(cov.ok && Math.abs(cov.coverageX - 30) < 1e-9 && Math.abs(cov.requiredGb - 90) < 1e-9);
const pool = computeLongReadLibraryPool({ concNgUl: 10, n50Bp: 8000 });
assert.ok(pool.ok && Math.abs(pool.molarityNm - (10 * 1e6) / (660 * 8000)) < 1e-9);
assert.ok(!computeLongReadN50Summary({ lengthsBp: [] }).ok);
assert.ok(!computeLongReadCoverage({ yieldGb: 0, genomeSizeMb: 3000 }).ok);
assert.ok(!computeLongReadLibraryPool({ concNgUl: 10, n50Bp: 0 }).ok);
console.log("1/1 long-read-n50-nanopore-calc tests passed.");
