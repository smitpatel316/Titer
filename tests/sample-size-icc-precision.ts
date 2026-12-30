import assert from "node:assert/strict";
import { computeSampleSizeIccPrecision } from "../src/stats/column/sample-size-icc-precision";

const r = computeSampleSizeIccPrecision({ iccTarget: 0.8, kRaters: 3, ciWidth: 0.2, iccNull: 0.5 });
assert.ok(r.ok && r.nRequired > 20 && r.nRequired < 60 && r.powerVsNullPct > 70);
assert.ok(!computeSampleSizeIccPrecision({ iccTarget: 0.5, kRaters: 3, ciWidth: 0.2, iccNull: 0.6 }).ok);
console.log("1/1 sample-size-icc-precision tests passed.");
