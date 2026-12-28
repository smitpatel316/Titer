/// <reference types="node" />
import assert from "node:assert/strict";
import { computeGgCycleEfficiencyPlan, computeGgMultipartStoichiometry, computeGgReactionMasterMix } from "../src/lib/golden-gate-assembly-calc";

const st = computeGgMultipartStoichiometry({ backboneBp: 4000, backboneConcNgUl: 100, targetFmol: 50, insertRatio: 2, insertBps: [800, 1200], insertConcsNgUl: [50, 60] });
assert.equal(st.ok, true);
if (st.ok) assert.equal(st.parts.length, 3);
const mm = computeGgReactionMasterMix({ enzymeName: "BsaI-HFv2", reactionVolUl: 20, totalDnaVolUl: 5, replicates: 2, overagePct: 10 });
assert.equal(mm.ok && mm.waterUl, 11);
const cy = computeGgCycleEfficiencyPlan({ partCount: 8, enzymeName: "BsmBI-v2" });
assert.equal(cy.ok && cy.digestTempC, 42);
assert.equal(computeGgCycleEfficiencyPlan({ partCount: 1, enzymeName: "BbsI" }).ok, false);
console.log("1/1 golden-gate-assembly-calc tests passed.");
