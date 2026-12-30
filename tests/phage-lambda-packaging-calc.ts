import assert from "node:assert/strict";
import {
  computeLambdaMoiLysatePrep,
  computeLambdaPackagingEfficiency,
  computeLambdaPfuTiter,
  parseStrictFinite,
} from "../src/lib/phage-lambda-packaging-calc";

assert.equal(parseStrictFinite("120"), 120);
assert.equal(parseStrictFinite("  "), null);
const pfu = computeLambdaPfuTiter({ plaques: 120, dilutionFactor: 1e6 });
assert.ok(pfu.ok && Math.abs(pfu.pfuPerMl - 1.2e9) < 1e-3);
const pkg = computeLambdaPackagingEfficiency({ totalPfu: 1.2e9, dnaMassUg: 0.5 });
assert.ok(pkg.ok && Math.abs(pkg.pfuPerUg - 2.4e9) < 1e-3);
const moi = computeLambdaMoiLysatePrep({ hostCells: 1e9, moi: 0.01, stockPfuPerMl: 1e9 });
assert.ok(moi.ok && Math.abs(moi.phageNeeded - 1e7) < 1e-3 && Math.abs(moi.phageVolUl - 10) < 1e-9);
assert.ok(!computeLambdaPfuTiter({ plaques: -1, dilutionFactor: 1e6 }).ok);
assert.ok(!computeLambdaPackagingEfficiency({ totalPfu: 1e9, dnaMassUg: 0 }).ok);
assert.ok(!computeLambdaMoiLysatePrep({ hostCells: 1e9, stockPfuPerMl: 0 }).ok);
console.log("1/1 phage-lambda-packaging-calc tests passed.");
