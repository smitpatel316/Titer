import assert from "node:assert/strict";
import {
  bwsAsymptoticCdf,
  computeBaumgartnerWeissSchindler,
  parseBwsGroupsText,
} from "../src/stats/column/baumgartner-weiss-schindler";

// Asymptotic calibration pins against published BWS (1998) / Anderson-Darling critical values
const p05 = 1 - bwsAsymptoticCdf(2.493);
const p01 = 1 - bwsAsymptoticCdf(3.880);
assert.ok(Math.abs(p05 - 0.05) < 0.002, `expected p≈0.05 at B=2.493, got ${p05}`);
assert.ok(Math.abs(p01 - 0.01) < 0.002, `expected p≈0.01 at B=3.880, got ${p01}`);

const p = parseBwsGroupsText("1.2 1.8 2.1 2.4 2.9 3.1\n3.5 4.0 4.4 4.9 5.2 5.8");
assert.ok(p.ok);
const r = computeBaumgartnerWeissSchindler(p);
assert.ok(r.ok && r.bStat > 3.5 && r.pValue < 0.02);

assert.ok(!parseBwsGroupsText("1 2 3\n4 5 6").ok);
assert.ok(!parseBwsGroupsText("NaN 2 3 4\n5 6 7 8").ok);
console.log("1/1 baumgartner-weiss-schindler tests passed.");
