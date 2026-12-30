import assert from "node:assert/strict";
import { computeGilbertSkill, parseGilbertSkillText } from "../src/stats/column/gilbert-skill-index";
assert.equal(parseGilbertSkillText("18 2 2 18").ok, true);
const r = computeGilbertSkill({ a: 18, b: 2, c: 2, d: 18 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.ets - 2 / 3) < 1e-12);
assert.equal(computeGilbertSkill({ a: 0, b: 0, c: 0, d: 10 }).ok, false);
console.log("ok   gilbert-skill-index tests passed");
