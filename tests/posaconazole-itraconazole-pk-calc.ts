import assert from "node:assert/strict";
import { computeItraconazoleSum, computePosaconazoleDoseAdj, computePosaconazoleTrough } from "../src/lib/posaconazole-itraconazole-pk-calc";

const tr = computePosaconazoleTrough({ cminMgL: 1.2, indication: "treatment" });
assert.equal(tr.ok, true);
assert.equal(tr.status, "Therapeutic");
assert.ok(Math.abs(tr.marginMgL - 0.2) < 1e-9);

const sub = computePosaconazoleTrough({ cminMgL: 0.5, indication: "prophylaxis" });
assert.equal(sub.ok && sub.status, "Subtherapeutic");

const adj = computePosaconazoleDoseAdj({ doseMg: 300, cminMgL: 1.2, targetMgL: 1.0 });
assert.equal(adj.ok && Math.abs(adj.suggestedDoseMg - 250) < 1e-9, true);

const sum = computeItraconazoleSum({ itraMgL: 0.8, hydroxyMgL: 1.4 });
assert.equal(sum.ok, true);
assert.ok(Math.abs(sum.activeSumMgL - 2.2) < 1e-9);
assert.equal(sum.status, "Treatment Target Met");

assert.equal(computePosaconazoleTrough({ cminMgL: -1 }).ok, false);
assert.equal(computePosaconazoleDoseAdj({ doseMg: 300, cminMgL: 0, targetMgL: 1 }).ok, false);
assert.equal(computeItraconazoleSum({ itraMgL: -0.1, hydroxyMgL: 1 }).ok, false);
console.log("ok   posaconazole-itraconazole-pk-calc tests passed");
