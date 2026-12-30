import assert from "node:assert/strict";
import { computeHeidkeSkill, parseHeidkeSkillText } from "../src/stats/column/heidke-skill-index";
assert.equal(parseHeidkeSkillText("18 2 2 18").ok, true);
const r = computeHeidkeSkill({ a: 18, b: 2, c: 2, d: 18 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.hss - 0.8) < 1e-12);
assert.equal(computeHeidkeSkill({ a: 10, b: 0, c: 0, d: 0 }).ok, false);
console.log("ok   heidke-skill-index tests passed");
