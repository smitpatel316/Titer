import assert from "node:assert/strict";
import { computePerreaultLeigh, parsePerreaultLeighText } from "../src/stats/column/perreault-leigh-ir";
assert.equal(parsePerreaultLeighText("36 40 2").ok, true);
const r = computePerreaultLeigh({ matches: 36, total: 40, categories: 2 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.irIndex - Math.sqrt(0.8)) < 1e-12);
const rZero = computePerreaultLeigh({ matches: 10, total: 40, categories: 2 });
assert.equal(rZero.ok, true); assert.equal(rZero.irIndex, 0);
assert.equal(computePerreaultLeigh({ matches: 5, total: 4, categories: 2 }).ok, false);
console.log("ok   perreault-leigh-ir tests passed");
