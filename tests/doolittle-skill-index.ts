import assert from "node:assert/strict";
import { computeDoolittleSkill, parseDoolittleSkillText } from "../src/stats/column/doolittle-skill-index";
assert.equal(parseDoolittleSkillText("18 2 2 18").ok, true);
const r = computeDoolittleSkill({ a: 18, b: 2, c: 2, d: 18 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.css - 0.8) < 1e-12);
assert.equal(computeDoolittleSkill({ a: 0, b: 0, c: 2, d: 18 }).ok, false);
console.log("ok   doolittle-skill-index tests passed");
