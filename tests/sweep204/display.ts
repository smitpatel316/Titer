// Sweep 204 pins (UNRUN at filing; drain runs): odds probability display
// must stay strictly below 1 for finite odds (never display certainty).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeOfpProbability } from "../../src/lib/odds-from-probability-check-calc";

const r = computeOfpProbability({ odds: 1000000000000 });
assert.ok(r.ok && r.probability < 1);
assert.ok(r.ok && Number(r.tableData.rows[0][1]) < 1, "table probability must not display as 1");
assert.ok(r.ok && Number(r.tableData.rows[0][1]) > 0.99999999999);
const dialog = readFileSync("src/components/odds-from-probability-check-dialog.tsx", "utf8");
assert.ok(dialog.includes("r1.probability.toPrecision(15)"), "dialog probability formats at 15 sig figs");
assert.ok(r.ok && Number(r.probability.toPrecision(15)) < 1 && Number(r.probability.toPrecision(15)) > 0.99999999999, "dialog displayed probability strictly below 1");
console.log("ok   sweep204 display tests passed");
