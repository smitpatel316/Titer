import assert from "node:assert/strict";
import { computeNntArr, parseNntText } from "../src/stats/grouped/nnt-arr";
const r = computeNntArr({ controlRate: 0.2, experimentalRate: 0.1 });
assert.ok(r.ok && Math.abs(r.arr - 0.1) < 1e-12 && r.nnt !== null && Math.abs(r.nnt - 10) < 1e-9);
const p = parseNntText("control,experimental\n0.2,0.1");
assert.ok(p.ok && p.controlRate === 0.2);
assert.ok(!parseNntText("NaN,0.1").ok);
assert.ok(!computeNntArr({ controlRate: 20, experimentalRate: 0.1 }).ok);
console.log("1/1 nnt-arr tests passed.");
