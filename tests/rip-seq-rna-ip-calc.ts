import assert from "node:assert/strict";
import { computeRipBeadAntibody, computeRipFoldEnrichment, computeRipPctInput } from "../src/lib/rip-seq-rna-ip-calc";

const fe = computeRipFoldEnrichment({ ipSignal: 80, iggSignal: 10 });
assert.equal(fe.ok, true);
assert.ok(Math.abs(fe.foldEnrichment - 8) < 1e-9);
assert.ok(Math.abs(fe.log2Enrichment - 3) < 1e-9);

const pct = computeRipPctInput({ ctInput: 24, ctIp: 22, dilutionFactor: 10 });
assert.equal(pct.ok, true);
assert.ok(pct.pctInput > 30 && pct.pctInput < 50);

const b = computeRipBeadAntibody({ antibodyUg: 5 });
assert.equal(b.ok, true);
assert.ok(Math.abs(b.beadSlurryUl - 20) < 1e-9);

assert.equal(computeRipFoldEnrichment({ ipSignal: 10, iggSignal: 0 }).ok, false);
console.log("ok   rip-seq-rna-ip-calc tests passed");
