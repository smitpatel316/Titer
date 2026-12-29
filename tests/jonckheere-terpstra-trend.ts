import assert from "node:assert/strict";
import { computeJonckheereTerpstraTrend, parseGroupsText } from "../src/stats/column/jonckheere-terpstra-trend";
const r = computeJonckheereTerpstraTrend({ groups: [[1,2],[3,4],[5,6]] });
assert.ok(r.ok && r.j === 12 && r.expected === 6 && r.pIncreasing > 0.005 && r.pIncreasing < 0.02); // exact 1/90=0.0111
const p = parseGroupsText("1,2\n3,4\n5,6");
assert.ok(p.ok && p.groups.length === 3);
assert.ok(!parseGroupsText("NaN,2\n3,4").ok);
assert.ok(!computeJonckheereTerpstraTrend({ groups: [[1,2]] }).ok);
console.log("1/1 jonckheere-terpstra-trend tests passed.");
