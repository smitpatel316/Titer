/// <reference types="node" />
import assert from "node:assert/strict";
import { computeBatemanTmax, computeFlipFlopCheck, computeWagnerNelson, parseTimeConcText } from "../src/lib/bioavailability-flip-flop-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Bateman oral PK (distinct and ka=ke limit), flip-flop check & Wagner-Nelson", () => {
  const b1 = computeBatemanTmax({ doseMg: 100, fBio: 0.8, vdL: 20, kaPerH: 1.2, kePerH: 0.2 });
  assert.ok(b1.ok && Math.abs(b1.tMaxH - Math.log(6) / 1.0) < 1e-12 && Math.abs(b1.auc0InfMgHPerL - 20) < 1e-12);
  const bEq = computeBatemanTmax({ doseMg: 100, fBio: 1, vdL: 10, kaPerH: 0.5, kePerH: 0.5 });
  assert.ok(bEq.ok && Math.abs(bEq.tMaxH - 2) < 1e-12);

  const ff = computeFlipFlopCheck({ lambdaZOralPerH: 0.08, keIvPerH: 0.2, mrtOralH: 15, mrtIvH: 5 });
  assert.ok(ff.ok && ff.isFlipFlop === true && ff.matH === 10);

  const p = parseTimeConcText("time,conc\n0,0\n0.5,4.2\n1,7.0\n2,9.5\n4,8.0\n8,4.0\n12,1.9");
  assert.ok(p.ok);
  const wn = computeWagnerNelson({ kePerH: 0.2, points: p.points });
  assert.ok(wn.ok && wn.fAbsLastPct > 90 && wn.t50AbsH !== null);
});

console.log(`\n${passed}/${passed} checks passed.`);
