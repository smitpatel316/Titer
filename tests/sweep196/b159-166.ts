// Sweep196 Lane B pins (batches 159-166). UNRUN at authoring time.
import assert from "node:assert/strict";
import { computeBhattacharyyaDistance } from "../../src/stats/column/bhattacharyya-distance-calc";
import { computeWestgardMultiRuleQc } from "../../src/stats/column/westgard-multi-rule-qc";
import { computeCefepimeFtMic } from "../../src/lib/cefepime-pkpd-ft-mic-calc";
import { computePiptazoFtMic } from "../../src/lib/piperacillin-tazo-pkpd-calc";
import { computeColistinMaintCrcl } from "../../src/lib/colistin-cba-pk-dosing-calc";
import { computePosaconazoleDoseAdj } from "../../src/lib/posaconazole-itraconazole-pk-calc";
import { computeTaroneWareLogrank } from "../../src/stats/column/tarone-ware-logrank";
import { computeWasserstein1dDistance } from "../../src/stats/column/wasserstein-1d-distance";
import { computeGroRunonRxn, computeGroAntisenseRatio } from "../../src/lib/gro-seq-nascent-rna-calc";
import { computeProseqBiotinNtp, computeProseqSpikeinNorm } from "../../src/lib/pro-seq-runon-calc";
import { computeTbWeightBand } from "../../src/lib/isoniazid-rifampin-tdm-calc";
import { computeBowmanShentonNormality } from "../../src/stats/column/bowman-shenton-normality";
import { computeVisiumReadBudget } from "../../src/lib/spatial-visium-spot-calc";
import { computeRnaScopeProbeMix } from "../../src/lib/rna-scope-smfish-calc";
import { computeRiboseqFramePeriodicity } from "../../src/lib/riboseq-codon-periodicity-calc";
import { computeMnaseMonoFraction } from "../../src/lib/mnase-seq-nucleosome-calc";
import { computeMerfishStorage } from "../../src/lib/merfish-seqfish-panel-calc";

// Bhattacharyya: identical distributions => D=0, BC=1 (was D=0.347).
const bh = computeBhattacharyyaDistance({ groupA: [1, 2, 3, 4], groupB: [1, 2, 3, 4] });
assert.ok(bh.ok && Math.abs(bh.distance) < 1e-12 && Math.abs(bh.coefficient - 1) < 1e-12);

// Westgard R_4s needs opposite >2s exceedances, not any >4s jump.
const wg = computeWestgardMultiRuleQc({ zScores: [4.5, 0.4] });
assert.ok(wg.ok && !wg.ruleR4s && wg.rule13s);
const wg2 = computeWestgardMultiRuleQc({ zScores: [2.2, -2.1] });
assert.ok(wg2.ok && wg2.ruleR4s);

// fT>MIC must not credit the sub-MIC infusion rise (old cefepime: ~39%).
const cef = computeCefepimeFtMic({ doseMg: 1000, intervalHr: 8, infusionHr: 3, crclMlMin: 80, weightKg: 70, micMgL: 32 });
assert.ok(cef.ok && cef.ftAboveMicPct < 10, `cefepime fT=${cef.ok && cef.ftAboveMicPct}`);
const pip = computePiptazoFtMic({ doseG: 4.5, intervalHr: 8, infusionHr: 4, crclMlMin: 100, weightKg: 70, micMgL: 32 });
assert.ok(pip.ok && pip.ftAboveMicPct > 45 && pip.ftAboveMicPct < 55, `pip-tazo fT=${pip.ok && pip.ftAboveMicPct}`);

// Colistin maintenance capped at 360 mg CBA/day (raw formula: 960).
const col = computeColistinMaintCrcl({ crclMlMin: 300 });
assert.ok(col.ok && col.rawDailyCbaMg === 960 && col.dailyCbaMg === 360 && col.q12hCbaMg === 180);

// Posaconazole proportional suggestion capped at 300 mg/day (raw: 30,000).
const pos = computePosaconazoleDoseAdj({ doseMg: 300, cminMgL: 0.01, targetMgL: 1.0 });
assert.ok(pos.ok && pos.rawSuggestedDoseMg === 30000 && pos.suggestedDoseMg === 300);

// Tarone-Ware HR undefined (no group-0 events) => null, not fabricated 1.
const tw = computeTaroneWareLogrank({ rows: [
  { time: 2, status: 1, group: 1 }, { time: 4, status: 1, group: 1 },
  { time: 6, status: 0, group: 1 }, { time: 8, status: 0, group: 0 },
  { time: 10, status: 0, group: 0 }, { time: 12, status: 0, group: 0 },
] });
assert.ok(tw.ok && tw.hazardRatio === null);

// Wasserstein normalized undefined for constant groups apart => null, not 0.
const ws = computeWasserstein1dDistance({ groupA: [1, 1, 1], groupB: [3, 3, 3] });
assert.ok(ws.ok && Math.abs(ws.w1 - 2) < 1e-12 && ws.normalizedW1 === null);

// GRO/PRO nucleotide volume scales with reaction volume (200 uL => 5.5 uL).
const gro = computeGroRunonRxn({ nReactions: 1, rxnVolumeUl: 200 });
assert.ok(gro.ok && Math.abs(gro.brUtpUl - 5.5) < 1e-9);
const pro = computeProseqBiotinNtp({ nReactions: 1, rxnVolumeUl: 200 });
assert.ok(pro.ok && Math.abs(pro.biotinNtpUlEach - 5.5) < 1e-9);

// TB dosing mg/kg capped: 25 kg => INH 125 / RIF 250 (was 300 / 450).
const tb = computeTbWeightBand({ weightKg: 25 });
assert.ok(tb.ok && tb.inhMg === 125 && tb.rifMg === 250);
const tb65 = computeTbWeightBand({ weightKg: 65 });
assert.ok(tb65.ok && tb65.inhMg === 300 && tb65.rifMg === 600);

// Bowman-Shenton at 1e308 magnitudes must not overflow the mean.
const bow = computeBowmanShentonNormality({ values: [1e308, -1e308, 5e307, -5e307, 2e307, -2e307, 8e307, -8e307] });
assert.ok(bow.ok && Math.abs(bow.skewness) < 1e-9);

// Fractional counts rejected across sibling calculators.
assert.equal(computeVisiumReadBudget({ spotsUnderTissue: 1.5 }).ok, false);
assert.equal(computeRnaScopeProbeMix({ slides: 1.5 }).ok, false);
assert.equal(computeRiboseqFramePeriodicity({ frame0: 1.5, frame1: 1, frame2: 1 }).ok, false);
assert.equal(computeMnaseMonoFraction({ monoReads: 1.5, totalReads: 10 }).ok, false);
assert.equal(computeMerfishStorage({ totalFrames: 1.5, widthPx: 100, heightPx: 100 }).ok, false);
assert.equal(computeGroAntisenseRatio({ senseCounts: 1.5, antisenseCounts: 2 }).ok, false);
assert.equal(computeProseqSpikeinNorm({ refSpikeReads: 1.5, sampleSpikeReads: 2 }).ok, false);

console.log("ok   sweep196 b159-166 pins passed");
