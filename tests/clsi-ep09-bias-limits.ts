import assert from "node:assert/strict";
import { computeClsiEp09BiasLimits, parseEp09PairsText } from "../src/stats/xy/clsi-ep09-bias-limits";

const p = parseEp09PairsText("ref,test\n50,51\n80,82\n100,103\n125,127\n160,165\n200,204");
assert.ok(p.ok);
const r = computeClsiEp09BiasLimits({ ref: p.ref, test: p.test, mdl: 125, cvPct: 3, teaPct: 15 });
assert.ok(r.ok && r.pass && r.biasPct > 1 && r.sigma > 3);
assert.ok(!parseEp09PairsText("NaN,1\n2,3\n4,5\n6,7").ok);
console.log("1/1 clsi-ep09-bias-limits tests passed.");
