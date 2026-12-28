// Sweep-184 lane C pins — UNRUN (code-reading sweep; drain runs these).
import assert from "node:assert/strict";
import { computeFunnelPublicationBias } from "../../src/stats/column/funnel-egger-bias";
import { computeDemingPassingBablok } from "../../src/stats/multiple/deming-passing-bablok";
import { computeGrimGrimmerAudit } from "../../src/stats/column/grim-sprite-audit";
import { computeClsiEp17LobLod } from "../../src/stats/column/clsi-ep17-lob-lod";
import { computeClsiEp05Precision } from "../../src/stats/grouped/clsi-ep05-precision";
import { computeHurdlePoisson } from "../../src/stats/multiple/hurdle-poisson";
import { computeWeightedKappaGwet } from "../../src/stats/multiple/weighted-kappa-gwet";
import { computeNonparamTost } from "../../src/stats/column/nonparam-equivalence-tost";

// Egger perfect fit: effect = 0.5 + 2*SE => z = 2 + 0.5*p exactly, intercept 2, p ~ 0 (not 1).
const perfect = computeFunnelPublicationBias([0.1, 0.2, 0.25, 0.5, 1].map((se, i) => ({ study: `S${i}`, effect: 0.5 + 2 * se, se })));
assert.equal(perfect.ok, true);
if (perfect.ok) { assert.ok(Math.abs(perfect.eggerIntercept - 2) < 1e-9); assert.equal(perfect.eggerP, 0); }
// Scale invariance: huge and tiny SEs are valid, pooled finite.
const base = [[0.12, 0.08], [0.15, 0.10], [0.22, 0.14], [0.35, 0.20], [0.58, 0.28], [0.72, 0.35], [0.85, 0.42]];
for (const scale of [1e9, 1e-200]) {
  const r = computeFunnelPublicationBias(base.map(([effect, se], i) => ({ study: `S${i}`, effect, se: se * scale })));
  assert.equal(r.ok, true, `scale ${scale}`);
  if (r.ok) assert.ok(Number.isFinite(r.pooledRe) && Number.isFinite(r.eggerIntercept));
}
// Passing-Bablok even m=6: slopes 0,1,5/3,2,2.5,3 => shifted median (5/3+2)/2.
const pb = computeDemingPassingBablok([0, 1, 2, 3], [0, 0, 2, 5]);
assert.equal(pb.ok, true);
if (pb.ok) assert.ok(Math.abs(pb.passingBablokSlope - (5 / 3 + 2) / 2) < 1e-12);
assert.equal(computeDemingPassingBablok(Array.from({ length: 2001 }, (_, i) => i), Array.from({ length: 2001 }, (_, i) => i)).ok, false);
// GRIMMER exact n=2: mean 0 sd 2 impossible (T=4 != 2a^2); sd 1.41 (values -1,1) possible.
const gBad = computeGrimGrimmerAudit({ mean: 0, sd: 2, n: 2, decimals: 2 });
assert.equal(gBad.ok && gBad.grimmerConsistent, false);
const gGood = computeGrimGrimmerAudit({ mean: 0, sd: 1.41, n: 2, decimals: 2 });
assert.equal(gGood.ok && gGood.grimmerConsistent, true);
// GRIM candidate sums complete at large n.
const gMany = computeGrimGrimmerAudit({ mean: 3.45, n: 10000, decimals: 2 });
assert.equal(gMany.ok, true);
if (gMany.ok) assert.equal(gMany.candidateSums.length, 101);
// EP17 skewness uses population m2: nine 0s + one 10 => 72/27 = 2.667.
const ep17 = computeClsiEp17LobLod({ blankValues: [...Array(9).fill(0), 10], lowSamples: [1, 2, 3].map((v) => ({ sample: "L1", value: v })).concat([2, 3, 4].map((v) => ({ sample: "L2", value: v }))) });
assert.equal(ep17.ok, true);
if (ep17.ok) assert.ok(Math.abs(ep17.blankSkewness - 72 / 27) < 1e-9);
// EP05 negative mean still yields %CV; overflow refused.
const ep05 = computeClsiEp05Precision(["D1", "D1", "D2", "D2", "D3", "D3"].map((day, i) => ({ day, value: -100 + i })));
assert.equal(ep05.ok, true);
if (ep05.ok) assert.ok(ep05.cvRepeatPct !== null && ep05.cvRepeatPct > 0);
assert.equal(computeClsiEp05Precision(["D1", "D1", "D2", "D2", "D3", "D3"].map((day, i) => ({ day, value: 1e200 + i * 1e190 }))).ok, false);
// Hurdle large count via lgamma; kappa fractional refused; TOST overflow refused.
const hurdle = computeHurdlePoisson([0, 0, 1000000, 2, 3, 4]);
assert.equal(hurdle.ok, true);
if (hurdle.ok) assert.ok(Number.isFinite(hurdle.logLikHurdle));
assert.equal(computeWeightedKappaGwet([[10.5, 1], [1, 10]]).ok, false);
assert.equal(computeNonparamTost({ groupA: [-1e308, 0, 1, 2], groupB: [1e308, 0, 1, 2], margin: 1 }).ok, false);

// CodeRabbit #837 burn-down pins.
const equalFx = computeFunnelPublicationBias([0.3, 0.3, 0.3, 0.7, 0.7].map((se, i) => ({ study: `S${i}`, effect: 3.947, se })));
assert.equal(equalFx.ok && equalFx.eggerP, 1, "equal effects: roundoff intercept is not significant");
const beggTied = computeFunnelPublicationBias([1.5, 1, 2.2, 1.6, 3.5, 1.8, 1.5, 3.1].map((effect, i) => ({ study: `S${i}`, effect, se: i < 4 ? 1 : 2 })));
assert.ok(beggTied.ok && Math.abs(beggTied.beggP - 0.083265) < 1e-4, `tie-adjusted Begg p ${beggTied.ok && beggTied.beggP}`);
assert.equal(computeFunnelPublicationBias([1, -2, 3, -4, 5].map((x, i) => ({ study: `S${i}`, effect: x * 1e155, se: (i + 1) * 1e200 }))).ok, false, "eggerSe overflow refused");
const ep17Tiny = computeClsiEp17LobLod({ blankValues: Array.from({ length: 10 }, (_, i) => (i % 2 ? 1.3e-108 : -1.3e-108)), lowSamples: [1, 2, 3].map((v) => ({ sample: "A", value: v })).concat([1, 2, 3].map((v) => ({ sample: "B", value: v }))) });
assert.ok(ep17Tiny.ok && Number.isFinite(ep17Tiny.blankSkewness) && Math.abs(ep17Tiny.blankSkewness) < 1e-9, "tiny blank skewness finite");
const grimBig = computeGrimGrimmerAudit({ mean: 50000000.5, sd: 0.71, n: 2, decimals: 2 });
assert.equal(grimBig.ok && grimBig.grimmerConsistent, true, "n=2 large-mean pair achievable");
const grimHugeSd = computeGrimGrimmerAudit({ mean: 0, sd: 1e154, n: 2, decimals: 2 });
assert.equal(grimHugeSd.ok, true, "n=2 huge SD returns (no root-search freeze)");
assert.equal(computeClsiEp05Precision(["D1", "D1", "D2", "D2", "D3", "D3"].map((day, i) => ({ day, value: [-1, 1, -1, 1, -1e-308, -1e-308][i] }))).ok, false, "infinite CV refused");
console.log("sweep184 stats-c pins: ok");
