import assert from "node:assert/strict";
import { computeLentiVolumeMoi, computePoissonVcnSingle, computePuromycinKillSplit } from "../src/lib/lentivirus-transduction-moi-calc";

const v = computeLentiVolumeMoi({ cellCount: 1e6, targetMoi: 0.3, titerTuPerMl: 1e7 });
assert.ok(v.ok && Math.abs(v.virusVolUl - 30) < 1e-6);
const p = computePoissonVcnSingle({ moi: 0.3 });
assert.ok(p.ok && p.singleCopyPct > p.multiCopyPct && p.transducedPct > 20 && p.transducedPct < 30);
const s = computePuromycinKillSplit({ targetConcUgMl: 2, mediaVolMl: 10 });
assert.ok(s.ok && Math.abs(s.stockVolUl - 2) < 1e-6);
assert.ok(!computeLentiVolumeMoi({ cellCount: -1, targetMoi: 0.3, titerTuPerMl: 1e7 }).ok);
console.log("1/1 lentivirus-transduction-moi-calc tests passed.");