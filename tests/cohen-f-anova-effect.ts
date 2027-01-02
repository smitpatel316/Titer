import assert from "node:assert/strict";
import { computeCohenFAnova } from "../src/stats/column/cohen-f-anova-effect";

// eta^2 = 0.20 => f^2 = 0.25 => f = 0.50
const e = computeCohenFAnova({ mode: "from-eta2", partialEtaSq: 0.2, totalN: 100 });
assert.equal(e.ok, true);
if (e.ok) {
  assert.ok(Math.abs((e.cohenFSquared as number) - 0.25) < 1e-12);
  assert.ok(Math.abs((e.cohenF as number) - 0.5) < 1e-12);
  assert.ok(Math.abs((e.noncentralityLambda as number) - 25) < 1e-12);
  assert.equal(e.tableData.columns.length, 3);
}

// F=5, df1=2, df2=40 => f^2 = 10/40 = 0.25 => f = 0.50, eta^2 = 0.20
const f = computeCohenFAnova({ mode: "from-f-stat", fStat: 5, df1: 2, df2: 40, totalN: 43 });
assert.equal(f.ok, true);
if (f.ok) {
  assert.ok(Math.abs((f.cohenF as number) - 0.5) < 1e-12);
  assert.ok(Math.abs(f.partialEtaSq - 0.2) < 1e-12);
}

assert.equal(computeCohenFAnova({ mode: "from-eta2", partialEtaSq: 1, totalN: 50 }).ok, false);
assert.equal(computeCohenFAnova({ mode: "bad" as never, partialEtaSq: 0.1, totalN: 50 }).ok, false);
console.log("ok   cohen-f-anova-effect tests passed");
