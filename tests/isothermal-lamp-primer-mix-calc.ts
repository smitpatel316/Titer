import assert from "node:assert/strict";
import {
  computeLampBstReactionSetup,
  computeLampColorimetricLod,
  computeLampPrimerMastermix,
  parseStrictFinite,
} from "../src/lib/isothermal-lamp-primer-mix-calc";

assert.equal(parseStrictFinite("10"), 10);
assert.equal(parseStrictFinite(""), null);
const pm = computeLampPrimerMastermix({ nReactions: 10, overagePct: 10 });
assert.ok(pm.ok && Math.abs(pm.fipBipUl - 4.4) < 1e-9 && Math.abs(pm.f3B3Ul - 0.55) < 1e-9);
const bst = computeLampBstReactionSetup({ nReactions: 10, overagePct: 10 });
assert.ok(bst.ok && Math.abs(bst.totalUl - 275) < 1e-9);
const lod = computeLampColorimetricLod({ targetCopiesPerRxn: 100, stockCopiesPerUl: 1e6, templateUl: 2 });
assert.ok(lod.ok && Math.abs(lod.stockDilutionFactor - 20000) < 1e-6);
assert.ok(!computeLampPrimerMastermix({ nReactions: 1.5 }).ok);
assert.ok(!computeLampColorimetricLod({ targetCopiesPerRxn: 1e8, stockCopiesPerUl: 100 }).ok);
console.log("1/1 isothermal-lamp-primer-mix-calc tests passed.");
