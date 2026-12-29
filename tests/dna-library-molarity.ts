import assert from "node:assert/strict";
import { computeDnaLibraryMolarityPanel, parseLibraryText } from "../src/stats/column/dna-library-molarity";
const r = computeDnaLibraryMolarityPanel({ libraries: [
  {concNgUl:10,sizeBp:500},{concNgUl:5,sizeBp:250}] });
assert.ok(r.ok && Math.abs(r.meanNm - 100/3.3) < 1e-9 && Math.abs(r.dilutionFactor - (100/3.3)/4) < 1e-9);
const p = parseLibraryText("conc,size\n10,500\n5,250");
assert.ok(p.ok && p.libraries.length === 2);
assert.ok(!parseLibraryText("NaN,500\n5,250").ok);
assert.ok(!computeDnaLibraryMolarityPanel({ libraries: [{concNgUl:10,sizeBp:10}] }).ok);
console.log("1/1 dna-library-molarity tests passed.");
