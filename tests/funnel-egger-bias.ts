import assert from "node:assert/strict";
import { computeFunnelPublicationBias, parseFunnelStudiesText } from "../src/stats/column/funnel-egger-bias";

const studies = [
  { study: "S1", effect: 0.12, se: 0.08 },
  { study: "S2", effect: 0.15, se: 0.10 },
  { study: "S3", effect: 0.22, se: 0.14 },
  { study: "S4", effect: 0.35, se: 0.20 },
  { study: "S5", effect: 0.58, se: 0.28 },
  { study: "S6", effect: 0.72, se: 0.35 },
  { study: "S7", effect: 0.85, se: 0.42 },
];

// 1. Detects strong small-study funnel asymmetry
const res = computeFunnelPublicationBias(studies);
assert.equal(res.ok, true);
assert.ok(res.eggerIntercept > 1.5);
assert.ok(res.eggerP < 0.01);
assert.ok(res.beggTau > 0.7);
assert.ok(res.k0Missing >= 1);
assert.ok(res.adjustedRe < res.pooledRe);

// 2. Guards
assert.equal(computeFunnelPublicationBias(studies.slice(0, 4)).ok, false);
assert.equal(computeFunnelPublicationBias(studies.map((s) => ({ ...s, se: 0.2 }))).ok, false);
assert.equal(computeFunnelPublicationBias([{ study: "X", effect: 0.1, se: 0 }, ...studies.slice(1)]).ok, false);

// 3. Parser
assert.equal(parseFunnelStudiesText("Study, Effect, SE\nS1, 0.1, 0.2").ok, true);
assert.equal(parseFunnelStudiesText("S1, NaN, 0.2").ok, false);

console.log("funnel-egger-bias: 3/3 checks passed");
