import assert from "node:assert/strict";
import { computeHolleyGuilford, parseHolleyGuilfordText } from "../src/stats/column/holley-guilford-g";
assert.equal(parseHolleyGuilfordText("18 2 2 18").ok, true);
const r = computeHolleyGuilford({ a: 18, b: 2, c: 2, d: 18 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.gIndex - 0.8) < 1e-12);
assert.equal(computeHolleyGuilford({ a: 0, b: 0, c: 0, d: 0 }).ok, false);
console.log("ok   holley-guilford-g tests passed");
