import assert from "node:assert/strict";
import { computeBeggMazumdarTrimFill, parseTrimFillText } from "../src/stats/column/begg-mazumdar-trimfill";

const p = parseTrimFillText("effect,se\n0.82,0.30\n0.64,0.26\n0.55,0.22\n0.48,0.20\n0.41,0.18\n0.35,0.16\n0.30,0.15\n0.22,0.14");
assert.ok(p.ok && p.effects.length === 8);
const r = computeBeggMazumdarTrimFill({ effects: p.effects, ses: p.ses });
assert.ok(r.ok && r.originalMu > 0.3 && r.originalMu < 0.5 && r.adjustedLo < r.adjustedMu && r.adjustedMu < r.adjustedHi);
if (r.ok && r.k0 > 0) assert.ok(r.side === "left" && r.adjustedMu < r.originalMu);
const sym = computeBeggMazumdarTrimFill({ effects: [-0.4, -0.2, -0.1, 0.1, 0.2, 0.4], ses: [0.2, 0.2, 0.2, 0.2, 0.2, 0.2] });
assert.ok(sym.ok && sym.k0 === 0 && Math.abs(sym.adjustedMu) < 1e-9);
assert.ok(!parseTrimFillText("0.5,0\n0.4,0.2\n0.3,0.2\n0.2,0.2").ok);
console.log("1/1 begg-mazumdar-trimfill tests passed.");
