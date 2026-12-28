/// <reference types="node" />
import assert from "node:assert/strict";
import { computeBigDyeDilution, computeSangerPremix, computeSangerTilingCoverage } from "../src/lib/sanger-sequencing-prep-calc";

const pre = computeSangerPremix({ templateType: "plasmid", ampliconOrPlasmidBp: 5000, templateConcNgUl: 100, primerStockUm: 10 });
assert.equal(pre.ok && pre.recommendedTemplateNg, 400);
const bd = computeBigDyeDilution({ reactions: 10, bigDyeUlPerRxn: 0.5, overagePct: 10 });
assert.equal(bd.ok, true);
if (bd.ok) assert.ok(Math.abs(bd.bigDyeUl - 5.5) < 1e-9);
const til = computeSangerTilingCoverage({ regionBp: 2400, usableReadBp: 750, overlapBp: 150 });
assert.equal(til.ok && til.primersNeeded, 4);
assert.equal(computeSangerTilingCoverage({ regionBp: 500, usableReadBp: 100, overlapBp: 200 }).ok, false);
console.log("1/1 sanger-sequencing-prep-calc tests passed.");
