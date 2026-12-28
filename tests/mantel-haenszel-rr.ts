/// <reference types="node" />
import assert from "node:assert/strict";
import { computeMantelHaenszelRr, parseMantelStrataText } from "../src/stats/contingency/mantel-haenszel-rr";

const p = parseMantelStrataText("name,a,b,c,d\nSite1,12,38,20,30\nSite2,8,42,15,35\nSite3,15,35,24,26");
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeMantelHaenszelRr({ strata: p.strata });
  assert.equal(r.ok, true);
  if (r.ok) assert.ok(r.rrMh < 0.8 && r.rrCiLo < r.rrMh && r.rrCiHi > r.rrMh);
}
assert.equal(parseMantelStrataText("NaN,1,2,3,4\nS2,1,2,3,4").ok, false);
console.log("1/1 mantel-haenszel-rr tests passed.");
