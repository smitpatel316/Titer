import assert from "node:assert/strict";
import { computeClsiEp10PrelimEval, parseEp10RunsText } from "../src/stats/column/clsi-ep10-prelim-eval";

const raw = "50.1 100.2 10.1 50.0 49.9 10.0 9.9 100.1 99.8 50.2\n50.0 99.9 10.2 50.1 50.2 9.8 10.0 100.0 100.3 49.8";
const p = parseEp10RunsText(raw);
assert.ok(p.ok);
const r = computeClsiEp10PrelimEval({ runs: p.runs, lowTarget: 10, midTarget: 50, highTarget: 100 });
assert.ok(r.ok && r.nRuns === 2 && Math.abs(r.carryoverLow - 0.2) < 1e-9 && r.repeatabilitySd > 0 && r.repeatabilitySd < 0.5);
assert.ok(!parseEp10RunsText("1 2 3 4 5").ok);
assert.ok(!computeClsiEp10PrelimEval({ runs: p.runs, lowTarget: 50, midTarget: 50, highTarget: 100 }).ok);
console.log("1/1 clsi-ep10-prelim-eval tests passed.");
