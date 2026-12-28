import assert from "node:assert/strict";
import { computeClsiEp17LobLod, parseLowSamplesText } from "../src/stats/column/clsi-ep17-lob-lod";

const blanks = [0.10, 0.12, 0.08, 0.11, 0.09, 0.13, 0.10, 0.11, 0.09, 0.12, 0.10, 0.14];
const lows = [
  { sample: "L1", value: 0.32 }, { sample: "L1", value: 0.35 }, { sample: "L1", value: 0.31 }, { sample: "L1", value: 0.34 },
  { sample: "L2", value: 0.45 }, { sample: "L2", value: 0.48 }, { sample: "L2", value: 0.44 }, { sample: "L2", value: 0.47 },
];

// 1. LoD > LoB > blank mean
const res = computeClsiEp17LobLod({ blankValues: blanks, lowSamples: lows });
assert.equal(res.ok, true);
assert.ok(res.lobParametric > res.blankMean);
assert.ok(res.lodParametric > res.lobParametric);
assert.ok(res.lodNonparametric > res.lobNonparametric);
assert.equal(res.dfLow, 6);

// 2. Guards
assert.equal(computeClsiEp17LobLod({ blankValues: blanks.slice(0, 5), lowSamples: lows }).ok, false);
assert.equal(computeClsiEp17LobLod({ blankValues: blanks, lowSamples: lows.slice(0, 4) }).ok, false);

// 3. Parser
assert.equal(parseLowSamplesText("sample, value\nL1, 0.3\nL1, 0.4").ok, true);
assert.equal(parseLowSamplesText("L1, NaN\nL1, 0.4").ok, false);

console.log("clsi-ep17-lob-lod: 3/3 checks passed");
