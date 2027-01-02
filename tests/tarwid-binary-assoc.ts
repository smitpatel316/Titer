import assert from "node:assert/strict";
import { computeTarwidAssoc, parseTarwidText } from "../src/stats/column/tarwid-binary-assoc";
assert.equal(parseTarwidText("18 2 2 18").ok, true);
const r = computeTarwidAssoc({ a: 18, b: 2, c: 2, d: 18 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.tarwid - 2 / 7) < 1e-12);
assert.equal(computeTarwidAssoc({ a: 0, b: 0, c: 0, d: 10 }).ok, false);
console.log("ok   tarwid-binary-assoc tests passed");
