import assert from "node:assert/strict";
import { computeFirstPassFhFg, computeParallelTubeClh, computeWellStirredClh } from "../src/lib/pk-hepatic-well-stirred-calc";

const ws = computeWellStirredClh({ qhMlMinKg: 21, fuBlood: 0.25, clIntMlMinKg: 45 });
const pt = computeParallelTubeClh({ qhMlMinKg: 21, fuBlood: 0.25, clIntMlMinKg: 45 });
assert.ok(ws.ok && pt.ok && pt.clHepatic > ws.clHepatic);
const fp = computeFirstPassFhFg({ eh: 0.4, fa: 0.9, fg: 0.85 });
assert.ok(fp.ok && Math.abs(fp.fh - 0.6) < 1e-6);
assert.ok(!computeWellStirredClh({ qhMlMinKg: 21, fuBlood: 1.5, clIntMlMinKg: 45 }).ok);
console.log("1/1 pk-hepatic-well-stirred-calc tests passed.");
