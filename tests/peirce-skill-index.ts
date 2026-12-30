import assert from "node:assert/strict";
import { computePeirceSkill, parsePeirceSkillText } from "../src/stats/column/peirce-skill-index";
assert.equal(parsePeirceSkillText("18 2 2 18").ok, true);
const r = computePeirceSkill({ a: 18, b: 2, c: 2, d: 18 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.pss - 0.8) < 1e-12);
assert.equal(computePeirceSkill({ a: 0, b: 2, c: 0, d: 18 }).ok, false);
console.log("ok   peirce-skill-index tests passed");
