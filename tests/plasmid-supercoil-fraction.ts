import assert from "node:assert/strict";
import { computeSupercoilFraction, parseTopologyText } from "../src/stats/column/plasmid-supercoil-fraction";
const r = computeSupercoilFraction({ rows: [{supercoiled:80,nicked:15,linear:5},{supercoiled:90,nicked:8,linear:2}] });
assert.ok(r.ok && r.meanSupercoiledPct === 85 && Math.abs(r.sdSupercoiledPct - 7.0710678) < 1e-6);
const p = parseTopologyText("supercoiled,nicked,linear\n80,15,5");
assert.ok(p.ok && p.rows.length === 1);
assert.ok(!parseTopologyText("NaN,15,5").ok);
assert.ok(!computeSupercoilFraction({ rows: [{supercoiled:0,nicked:0,linear:0}] }).ok);
console.log("1/1 plasmid-supercoil-fraction tests passed.");
