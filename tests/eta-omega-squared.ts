import assert from "node:assert/strict";
import { computeEtaOmega, parseEtaText } from "../src/stats/grouped/eta-omega-squared";
const r = computeEtaOmega({ fStat: 4, df1: 2, df2: 57 });
assert.ok(r.ok && Math.abs(r.partialEtaSq - 8/65) < 1e-12 && r.omegaSq > 0 && r.omegaSq < r.partialEtaSq);
const p = parseEtaText("f,df1,df2\n4,2,57");
assert.ok(p.ok && p.df2 === 57);
assert.ok(!parseEtaText("NaN,2,57").ok);
assert.ok(!computeEtaOmega({ fStat: -1, df1: 2, df2: 57 }).ok);
console.log("1/1 eta-omega-squared tests passed.");
