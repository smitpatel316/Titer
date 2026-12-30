import assert from "node:assert/strict";
import { computeClsiEp20ErrorBudget } from "../src/stats/column/clsi-ep20-error-budget";

const r = computeClsiEp20ErrorBudget({ teaPct: 10, cvPct: 2, biasPct: 1.5, preAnalyticPct: 1 });
assert.equal(r.ok, true);
assert.ok(Math.abs(r.totalErrorPct - 5.8) < 1e-9);
assert.ok(Math.abs(r.remainingMarginPct - 4.2) < 1e-9);
assert.ok(Math.abs(r.sigmaMetric - 4.25) < 1e-9);
assert.equal(r.verdict, "Pass (Within TEa)");
assert.equal(computeClsiEp20ErrorBudget({ teaPct: 0, cvPct: 2, biasPct: 1 }).ok, false);
console.log("ok   clsi-ep20-error-budget tests passed");
