// Sweep 210 pins (UNRUN at filing; drain runs test:sweep210): dialog
// second inputs reach their engines, mix overage is disclosed/editable,
// and omitting a primary field errors instead of fabricating a default.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeCfxNtmDose, computeCfxSafetyGate } from "../../src/lib/cefoxitin-ntm-pk-dosing-calc";
import { computeCptSafetyGate } from "../../src/lib/ceftaroline-pk-dosing-calc";
import { computePtmSafetyGate } from "../../src/lib/pentamidine-pk-dosing-calc";
import { computePyrCbcGate } from "../../src/lib/pyrimethamine-pk-dosing-calc";
import { computeAtqDdiGate } from "../../src/lib/atovaquone-pk-dosing-calc";
import { computeDmsProbeMix } from "../../src/lib/dms-mapseq-qc-calc";
import { computeBnzWtDose, computeBnzToxGate, computeBnzEtohGate } from "../../src/lib/benznidazole-pk-dosing-calc";
import { computeGotInjMix, computeGotFacsQc, computeGotSnvQc } from "../../src/lib/gotis-offtarget-qc-calc";
import { computeUdiTn5Mix, computeUdiSvQc, computeUdiUmiQc } from "../../src/lib/uditas-edit-qc-calc";
import { computeNfxWtDose, computeNfxNeuroGate, computeNfxContraGate } from "../../src/lib/nifurtimox-pk-dosing-calc";
import { computeCstLmpcrMix, computeCstHotQc, computeCstSensQc } from "../../src/lib/cast-seq-offtarget-qc-calc";
import { computeTcbWtDose, computeTcbQtcGate, computeTcbBiliaryGate } from "../../src/lib/triclabendazole-pk-dosing-calc";
import { computePemExtMix, computePemRatioQc, computePemRmbQc } from "../../src/lib/pem-seq-dsb-qc-calc";
import { computePrmWtDose, computePrmUlcerGate, computePrmRenalGate } from "../../src/lib/paromomycin-pk-dosing-calc";

// A: second inputs change the verdict (defaults keep the old view).
const cfxQ8 = computeCfxNtmDose({ weightKg: 60, divider: "q8h" });
assert.ok(cfxQ8.ok && cfxQ8.dailyMg === 12000 && cfxQ8.perDoseMg === 4000, "cefoxitin q8h 12000/3");
const cfxQ6 = computeCfxNtmDose({ weightKg: 60, divider: "q6h" });
assert.ok(cfxQ6.ok && cfxQ6.perDoseMg === 3000, "cefoxitin q6h 12000/4");
const cfxAlt = computeCfxSafetyGate({ ancKUl: 2.8, altUln: 6 });
assert.ok(cfxAlt.ok && cfxAlt.status.startsWith("HOLD"), "cefoxitin ALT 6xULN holds");
const cptAnc = computeCptSafetyGate({ durationDays: 7, ancKUl: 0.8 });
assert.ok(cptAnc.ok && cptAnc.status.startsWith("HOLD"), "ceftaroline ANC 0.8 holds");
const ptmQtc = computePtmSafetyGate({ glucoseMgDl: 98, qtcMs: 510 });
assert.ok(ptmQtc.ok && ptmQtc.status.startsWith("HOLD"), "pentamidine QTc 510 holds");
const pyrPlt = computePyrCbcGate({ ancKUl: 2.6, pltKUl: 40 });
assert.ok(pyrPlt.ok && pyrPlt.status.startsWith("HOLD"), "pyrimethamine platelets 40 holds");
const atqRif = computeAtqDdiGate({ coMed: "rifampin", altUln: 1.2 });
assert.ok(atqRif.ok && atqRif.status.startsWith("AVOID"), "atovaquone rifampin avoid");
const atqTet = computeAtqDdiGate({ coMed: "tetracycline", altUln: 1.2 });
assert.ok(atqTet.ok && atqTet.status.startsWith("CAUTION"), "atovaquone tetracycline caution");

// A wiring: labelled second inputs exist and are passed through.
for (const [file, needles] of [
  ["cefoxitin-ntm-pk-dosing-dialog.tsx", ['data-testid="cfx-divider"', "divider: div", 'data-testid="cfx-alt"', "altUln: a"]],
  ["ceftaroline-pk-dosing-dialog.tsx", ['data-testid="cpt-anc"', "ancKUl: a"]],
  ["pentamidine-pk-dosing-dialog.tsx", ['data-testid="ptm-qtc"', "qtcMs: q"]],
  ["pyrimethamine-pk-dosing-dialog.tsx", ['data-testid="pyr-plt"', "pltKUl: pl"]],
  ["atovaquone-pk-dosing-dialog.tsx", ['data-testid="atq-comed"', "coMed, altUln: v"]],
] as const) {
  const src = readFileSync(`src/components/${file}`, "utf8");
  for (const needle of needles) assert.ok(src.includes(needle), `${file} wires ${needle}`);
}

// B: overage scales the mix (4 samples x 1.1 x 100 uL = 440; x2.2 = 880).
const dmsDefault = computeDmsProbeMix({ nSamples: 4, overage: 1.1 });
assert.ok(dmsDefault.ok && Math.abs(dmsDefault.totalUl - 440) < 1e-9, "dms mix default overage total");
const dmsDouble = computeDmsProbeMix({ nSamples: 4, overage: 2.2 });
assert.ok(dmsDouble.ok && Math.abs(dmsDouble.totalUl - 880) < 1e-9, "dms mix doubled overage total");

// B wiring: every mix dialog discloses an editable overage (default 1.1).
for (const [file, prefix] of [
  ["dms-mapseq-qc-dialog.tsx", "dms"], ["paris-duplex-qc-dialog.tsx", "par"],
  ["kethoxal-rna-qc-dialog.tsx", "ket"], ["hiclip-rna-qc-dialog.tsx", "hic"],
  ["bless-dsb-qc-dialog.tsx", "bls"], ["guide-seq-offtarget-qc-dialog.tsx", "gds"],
  ["digenome-seq-qc-dialog.tsx", "dig"], ["circle-seq-qc-dialog.tsx", "cir"],
  ["discover-seq-qc-dialog.tsx", "dis"], ["site-seq-offtarget-qc-dialog.tsx", "sit"],
  ["sbliss-dsb-qc-dialog.tsx", "sbl"], ["htgts-transloc-qc-dialog.tsx", "htg"],
  ["dsbcapture-seq-qc-dialog.tsx", "dsc"], ["break-seq-dsb-qc-dialog.tsx", "brk"],
  ["gotis-offtarget-qc-dialog.tsx", "got"], ["uditas-edit-qc-dialog.tsx", "udi"],
  ["cast-seq-offtarget-qc-dialog.tsx", "cst"], ["pem-seq-dsb-qc-dialog.tsx", "pem"],
] as const) {
  const src = readFileSync(`src/components/${file}`, "utf8");
  assert.ok(src.includes(`data-testid="${prefix}-overage"`), `${file} overage input`);
  assert.ok(src.includes('const [overage, setOverage] = useState("1.1")'), `${file} overage default 1.1`);
  assert.ok(src.includes("overage: ov"), `${file} passes overage`);
  assert.ok(src.includes("<span>Overage factor</span>"), `${file} overage label`);
}

// C: omitting the primary field errors; secondary defaults still apply.
for (const [name, res] of [
  ["bnzWt", computeBnzWtDose({})], ["bnzTox", computeBnzToxGate({})], ["bnzEtoh", computeBnzEtohGate({})],
  ["gotMix", computeGotInjMix({})], ["gotFacs", computeGotFacsQc({})], ["gotSnv", computeGotSnvQc({})],
  ["udiMix", computeUdiTn5Mix({})], ["udiSv", computeUdiSvQc({})], ["udiUmi", computeUdiUmiQc({})],
  ["nfxWt", computeNfxWtDose({})], ["nfxNeuro", computeNfxNeuroGate({})], ["nfxContra", computeNfxContraGate({})],
  ["cstMix", computeCstLmpcrMix({})], ["cstHot", computeCstHotQc({})], ["cstSens", computeCstSensQc({})],
  ["tcbWt", computeTcbWtDose({})], ["tcbQtc", computeTcbQtcGate({})], ["tcbBiliary", computeTcbBiliaryGate({})],
  ["pemMix", computePemExtMix({})], ["pemRatio", computePemRatioQc({})], ["pemRmb", computePemRmbQc({})],
  ["prmWt", computePrmWtDose({})], ["prmUlcer", computePrmUlcerGate({})], ["prmRenal", computePrmRenalGate({})],
] as const) assert.equal(res.ok, false, `${name} {} must error, not fabricate a default`);
const bnzSecondary = computeBnzWtDose({ weightKg: 60 });
assert.ok(bnzSecondary.ok && bnzSecondary.dailyMg === 300, "benznidazole mgPerKgDay secondary default 5");
const pemSecondary = computePemRatioQc({ editPct: 50 });
assert.ok(pemSecondary.ok && Math.abs(pemSecondary.translocPer100Edits - 1) < 1e-9, "pem translocPct secondary default 0.5");
const gotSecondary = computeGotInjMix({ nSamples: 4 });
assert.ok(gotSecondary.ok && Math.abs(gotSecondary.totalUl - 44) < 1e-9, "gotis overage secondary default 1.1");
console.log("ok   sweep210 dialog-inputs tests passed");
