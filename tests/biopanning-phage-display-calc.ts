/// <reference types="node" />
import assert from "node:assert/strict";
import { computeLibraryDiversityCov, computePanningEnrichment, computePhageA269Virions } from "../src/lib/biopanning-phage-display-calc";

const c = computeLibraryDiversityCov({ libraryDiversity: 1e9, inputTiterCfuMl: 1e11, volumeMl: 1 });
assert.equal(c.ok && c.foldCoverage === 100 && c.clarkeCarbonProbPct > 99.9, true);
const e = computePanningEnrichment({ inputPfu: 1e11, outputTargetPfu: 5e5, outputControlPfu: 5e3 });
assert.equal(e.ok && e.enrichmentFactor === 100, true);
const v = computePhageA269Virions({ a269: 0.85, a320: 0.05, dilutionFactor: 10 });
assert.equal(v.ok && v.virionsPerMl > 1e13, true);
console.log("1/1 biopanning-phage-display-calc tests passed.");
