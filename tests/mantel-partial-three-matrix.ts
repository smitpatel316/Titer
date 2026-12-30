import assert from "node:assert/strict";
import { computeMantelPartialThreeMatrix, parseThreeMatricesText } from "../src/stats/multiple/mantel-partial-three-matrix";

const raw = [
  "0 1 2 3 4",
  "1 0 1 2 3",
  "2 1 0 1 2",
  "3 2 1 0 1",
  "4 3 2 1 0",
  "",
  "0 1.2 2.1 2.9 4.3",
  "1.2 0 0.8 2.2 3.1",
  "2.1 0.8 0 1.1 1.9",
  "2.9 2.2 1.1 0 0.9",
  "4.3 3.1 1.9 0.9 0",
  "",
  "0 3 1 4 2",
  "3 0 2 1 3",
  "1 2 0 3 1",
  "4 1 3 0 2",
  "2 3 1 2 0",
].join("\n");

const parsed = parseThreeMatricesText(raw);
assert.ok(parsed.ok);
const r = computeMantelPartialThreeMatrix(parsed);
assert.ok(r.ok && r.n === 5 && r.pairs === 10 && r.df === 7 && r.rPartial > 0.9 && r.pValue < 0.01);
assert.ok(!parseThreeMatricesText("0 1\n1 0\n\n0 1\n1 0").ok);
assert.ok(!parseThreeMatricesText(raw.replace("1.2", "NaN")).ok);
console.log("1/1 mantel-partial-three-matrix tests passed.");
