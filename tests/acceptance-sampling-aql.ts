import assert from "node:assert/strict";
import { computeAcceptanceSamplingAql } from "../src/stats/contingency/acceptance-sampling-aql";

const r = computeAcceptanceSamplingAql({ n: 80, c: 2, aqlPct: 1.0, ltpdPct: 6.5, defectsObserved: 2 });
assert.ok(r.ok);
assert.ok(r.producerAlpha > 0 && r.producerAlpha < 0.2);
assert.ok(r.consumerBeta > 0 && r.consumerBeta < 0.2);
assert.ok(r.aoqlPct > 1 && r.aoqlPct < 5);
assert.equal(r.lotAccepted, true);
assert.ok(!computeAcceptanceSamplingAql({ n: 10, c: 10, aqlPct: 1, ltpdPct: 5 }).ok);
assert.ok(!computeAcceptanceSamplingAql({ n: 80, c: 2, aqlPct: 5, ltpdPct: 2 }).ok);
console.log("1/1 acceptance-sampling-aql tests passed.");