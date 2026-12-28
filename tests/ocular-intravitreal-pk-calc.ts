/// <reference types="node" />
import assert from "node:assert/strict";
import { computeInjectionVolSafety, computeTroughIntervalIc90, computeVitrealThalfMw } from "../src/lib/ocular-intravitreal-pk-calc";

const t = computeVitrealThalfMw({ mwKda: 150, species: "human" });
assert.equal(t.ok && t.tHalfDays > 6 && t.tHalfDays < 10, true);
const i = computeTroughIntervalIc90({ doseMg: 2, tHalfDays: 8, ic90UgMl: 10 });
assert.equal(i.ok && i.intervalWeeks > 4, true);
const v = computeInjectionVolSafety({ injectionVolUl: 50, vitreousVolMl: 4 });
assert.equal(v.ok && v.safe && v.pctOfVitreous === 1.25, true);
console.log("1/1 ocular-intravitreal-pk-calc tests passed.");
