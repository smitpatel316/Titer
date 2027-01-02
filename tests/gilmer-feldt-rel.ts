import assert from "node:assert/strict";
import { computeGilmerFeldt, parseGilmerMatrixText } from "../src/stats/column/gilmer-feldt-rel";
assert.equal(parseGilmerMatrixText("2 2 3; 2 6 6; 3 6 10").ok, true);
const r = computeGilmerFeldt({ covMatrix: [[2, 2, 3], [2, 6, 6], [3, 6, 10]] });
assert.equal(r.ok, true); assert.ok(Math.abs(r.gilmerFeldt - 0.9) < 1e-12);
assert.equal(computeGilmerFeldt({ covMatrix: [[2, 1], [1, 2]] }).ok, false);
assert.equal(computeGilmerFeldt({ covMatrix: [[2, 1, 3], [9, 6, 6], [3, 6, 10]] }).ok, false);
console.log("ok   gilmer-feldt-rel tests passed");
