import assert from "node:assert/strict";
import { computeHarrellCIndex, parseConcordanceRows } from "../src/stats/survival/harrell-c-index";

// Check 1: Perfect, reversed, and tied risk orderings
const perf = [
  { time: 1, event: 1 as const, risk: 5 },
  { time: 2, event: 1 as const, risk: 4 },
  { time: 3, event: 1 as const, risk: 3 },
  { time: 4, event: 1 as const, risk: 2 },
  { time: 5, event: 1 as const, risk: 1 },
];
const rp = computeHarrellCIndex(perf);
assert.equal(rp.ok, true);
assert.equal(rp.cIndex, 1);
assert.equal(rp.somersDxy, 1);

const rev = perf.map((r) => ({ ...r, risk: -r.risk }));
const rr = computeHarrellCIndex(rev);
assert.equal(rr.ok, true);
assert.equal(rr.cIndex, 0);

const tied = perf.map((r) => ({ ...r, risk: 1 }));
const rt = computeHarrellCIndex(tied);
assert.equal(rt.ok, true);
assert.equal(rt.cIndex, 0.5);

// Check 2: Realistic right-censored survival data
const surv = [
  { time: 4, event: 1 as const, risk: 2.8 },
  { time: 7, event: 1 as const, risk: 2.2 },
  { time: 9, event: 1 as const, risk: 1.5 },
  { time: 12, event: 0 as const, risk: 1.9 },
  { time: 15, event: 1 as const, risk: 1.1 },
  { time: 18, event: 1 as const, risk: 0.7 },
  { time: 22, event: 0 as const, risk: 0.9 },
  { time: 25, event: 1 as const, risk: -0.2 },
  { time: 30, event: 1 as const, risk: -0.6 },
  { time: 34, event: 0 as const, risk: -1.1 },
];
const rs = computeHarrellCIndex(surv);
assert.equal(rs.ok, true);
assert.ok(rs.cIndex > 0.75);
assert.ok(rs.se > 0);
assert.ok(rs.pValue < 0.05);

// Check 3: Validation guards
assert.equal(computeHarrellCIndex(perf.slice(0, 4)).ok, false);
assert.equal(
  computeHarrellCIndex(perf.map((r, i) => ({ ...r, event: i === 0 ? 1 : 0 }))).ok,
  false,
);
assert.equal(parseConcordanceRows("1, 2, 3").ok, false);

console.log("harrell-c-index: 3/3 checks passed");
