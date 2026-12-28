/// <reference types="node" />
import assert from "node:assert/strict";
import { computeNcaExtrapQc, computeNcaLinLog, computeNcaSteadyState, parsePkTimeConcText } from "../src/lib/pk-noncompartmental-mrt-calc";

const p = parsePkTimeConcText("time,conc\n0,100\n1,75\n2,56\n4,32\n8,10\n12,3.2");
assert.equal(p.ok, true);
if (p.ok) {
  const nca = computeNcaLinLog({ points: p.points, dose: 100, route: "iv-bolus", terminalPoints: 3 });
  assert.equal(nca.ok, true);
  if (nca.ok) {
    assert.ok(nca.aucInf > nca.aucLast && nca.mrt > 0 && nca.vss !== null);
    assert.ok(nca.tHalf > 2 && nca.tHalf < 3);
  }
  const ev = computeNcaLinLog({ points: p.points, dose: 100, route: "extravascular", terminalPoints: 3 });
  assert.equal(ev.ok && ev.vss, null);
}
const ss = computeNcaSteadyState({ aucTau: 360, cMaxSs: 60, cMinSs: 12, tau: 12, dose: 100, tHalf: 4 });
assert.equal(ss.ok, true);
if (ss.ok) assert.ok(ss.rAc > 1 && ss.cAvg === 30);
const qc = computeNcaExtrapQc({ aucExtrapPct: 25, tStart: 4, tLast: 12, tHalf: 2.5, adjR2: 0.99 });
assert.equal(qc.ok, true);
if (qc.ok) assert.equal(qc.passFdaEma, false);
assert.equal(parsePkTimeConcText("0,10\n1,20\n2,40").ok, true);
assert.equal(computeNcaLinLog({ points: [{ time: 0, conc: 10 }, { time: 1, conc: 20 }, { time: 2, conc: 40 }], dose: 100, route: "iv-bolus" }).ok, false);
console.log("1/1 pk-noncompartmental-mrt-calc tests passed.");
