import assert from "node:assert/strict";
import { computeTitrationStainIndex, parseTitrationText } from "../src/stats/column/antibody-titration-stain-index";
const r = computeTitrationStainIndex({ points: [
  {concentration:1,mfiPositive:1000,mfiNegative:100,sdNegative:50},
  {concentration:0.5,mfiPositive:600,mfiNegative:90,sdNegative:30}] });
assert.ok(r.ok && r.optimalConcentration === 1 && r.maxStainIndex === 9);
const p = parseTitrationText("concentration,mfi+,mfi-,sd-\n1,1000,100,50\n0.5,600,90,30");
assert.ok(p.ok && p.points.length === 2);
assert.ok(!parseTitrationText("NaN,1000,100,50\n0.5,600,90,30").ok);
assert.ok(!computeTitrationStainIndex({ points: [
  {concentration:1,mfiPositive:1000,mfiNegative:100,sdNegative:0},
  {concentration:0.5,mfiPositive:600,mfiNegative:90,sdNegative:30}] }).ok);
console.log("1/1 antibody-titration-stain-index tests passed.");
