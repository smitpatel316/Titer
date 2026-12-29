import assert from "node:assert/strict";
import { computeLjungBoxArch, parseResidualText } from "../src/stats/column/ljung-box-arch";
// Alternating residuals: strong negative lag-1 autocorrelation.
const alt = computeLjungBoxArch({ values: Array.from({ length: 40 }, (_, i) => (i % 2 ? -1 : 1) + (i % 3) * 0.01), lags: 5 });
assert.ok(alt.ok && alt.q > 20 && alt.qP < 0.001);
assert.ok(alt.ok && alt.archLm >= 0 && alt.archP >= 0 && alt.archP <= 1);
const p = parseResidualText("residual\n0.1 -0.2 0.3 -0.1 0.2 -0.3 0.1 0.05 -0.15 0.25 -0.05 0.12 -0.22 0.18 -0.08 0.28 -0.12 0.02 -0.18 0.22");
assert.ok(p.ok && p.values.length === 20);
assert.ok(!parseResidualText("0.1 NaN 0.3").ok);
assert.ok(!computeLjungBoxArch({ values: Array(30).fill(1) }).ok);
console.log("1/1 ljung-box-arch tests passed.");
