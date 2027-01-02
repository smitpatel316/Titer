// Sweep 210 clinical pins (UNRUN at filing; drain runs test:sweep210):
// hand-worked expected values for the cycle-210 clinical fixes. Existing
// per-tool pins at normal values must still pass, except the two pins that
// encoded the bugs themselves (eflornithine renal 50% scale, melarsoprol
// steroid taper starting Day 10), which the drain must update.
import assert from "node:assert/strict";
import { computeAlbWtDose } from "../../src/lib/albendazole-pk-dosing-calc";
import { computeAlFoodVomitGate } from "../../src/lib/artemether-lumefantrine-pk-dosing-calc";
import { computeBnzWtDose } from "../../src/lib/benznidazole-pk-dosing-calc";
import { computeCfxNtmDose } from "../../src/lib/cefoxitin-ntm-pk-dosing-calc";
import { computeCqMalariaDose } from "../../src/lib/chloroquine-pk-dosing-calc";
import { computeDecFilariaDose } from "../../src/lib/diethylcarbamazine-pk-dosing-calc";
import { computeEflRenalGate } from "../../src/lib/eflornithine-pk-dosing-calc";
import { computeFexMealVomitGate } from "../../src/lib/fexinidazole-pk-dosing-calc";
import { computeIvmWtDose } from "../../src/lib/ivermectin-pk-dosing-calc";
import { computeMaOrganGate, computeMaQtcGate } from "../../src/lib/meglumine-antimoniate-pk-calc";
import { computeMel10dDose, computeMelEncephGate, computeMelSteroidPlan } from "../../src/lib/melarsoprol-pk-dosing-calc";
import { computeNicCestodeDose } from "../../src/lib/niclosamide-pk-dosing-calc";
import { computeNfxWtDose } from "../../src/lib/nifurtimox-pk-dosing-calc";
import { computeNtzAgeDose } from "../../src/lib/nitazoxanide-pk-dosing-calc";
import { computePrmWtDose } from "../../src/lib/paromomycin-pk-dosing-calc";
import { computePtmIvDose } from "../../src/lib/pentamidine-pk-dosing-calc";
import { computePyrHouseholdGate } from "../../src/lib/pyrantel-pk-dosing-calc";
import { computeQnIvSevere, computeQnSafetyGate } from "../../src/lib/quinine-pk-dosing-calc";
import { computeSsgEcgGate } from "../../src/lib/stibogluconate-pk-dosing-calc";
import { computeSurStage1Dose } from "../../src/lib/suramin-pk-dosing-calc";
import { computeTqRadicalCure } from "../../src/lib/tafenoquine-pk-dosing-calc";
import { computeTnzAlcoholGate, computeTnzIndicationDose } from "../../src/lib/tinidazole-pk-dosing-calc";

// 1. Quinine IV caps + non-stacked renal adjustment; glucose 0 computes.
// 100 kg: loading min(1400, 2000)=1400, maintenance min(700, 1000)=700.
const qnCap = computeQnIvSevere({ weightKg: 100, priorQuinineOrMefloquine24h: "no", after48hWithRenalOrSevereDysfunction: "no" });
assert.ok(qnCap.ok && qnCap.loadingDoseSaltMg === 1400 && qnCap.loadingCapHit && qnCap.maintenanceDoseSaltMg === 700 && qnCap.maintenanceCapHit && qnCap.maintenanceIntervalHours === 8);
// 90 kg renal: loading capped 1400; maintenance 900 x 2/3 = 600 keeping q8h (not q12h).
const qnRenal = computeQnIvSevere({ weightKg: 90, priorQuinineOrMefloquine24h: "no", after48hWithRenalOrSevereDysfunction: "yes" });
assert.ok(qnRenal.ok && qnRenal.loadingDoseSaltMg === 1400 && Math.abs(qnRenal.maintenanceDoseSaltMg - 600) < 1e-9 && !qnRenal.maintenanceCapHit && qnRenal.maintenanceIntervalHours === 8 && qnRenal.note.includes("do NOT stack"));
// Normal pin unchanged: 65 kg -> 1300 / 650 q8h, no caps.
const qnNorm = computeQnIvSevere({ weightKg: 65, priorQuinineOrMefloquine24h: "no", after48hWithRenalOrSevereDysfunction: "no" });
assert.ok(qnNorm.ok && qnNorm.loadingDoseSaltMg === 1300 && qnNorm.maintenanceDoseSaltMg === 650 && !qnNorm.loadingCapHit && !qnNorm.maintenanceCapHit);
const qnGlu0 = computeQnSafetyGate({ bloodGlucoseMgDl: 0, qtcfMs: 430, g6pdOrBlackwaterFever: "no" });
assert.ok(qnGlu0.ok && qnGlu0.action.includes("HYPOGLYCEMIA"));

// 2. Melarsoprol gate ignores extra MCP `mode` key; steroid starts before
// and tapers after the last dose; tiny weight shows exact dose, not 0 mg.
const melGate = computeMelEncephGate({ encephalopathySigns: "no", ivExtravasationOrPhlebitis: "no", g6pdDeficiencyOrHemolysis: "no", mode: "gate" } as never);
assert.ok(melGate.ok && melGate.action.startsWith("PROCEED"));
assert.ok(!computeMelEncephGate({ encephalopathySigns: "bad" as never, ivExtravasationOrPhlebitis: "no", g6pdDeficiencyOrHemolysis: "no" }).ok);
// 65 kg: full 40 mg through Day 10, taper 30 / 20 / 10 on Days 11-13.
const melSteroid = computeMelSteroidPlan({ weightKg: 65 });
assert.ok(melSteroid.ok && melSteroid.days1To9DailyMg === 40 && melSteroid.day10Mg === 40 && melSteroid.day11Mg === 30 && melSteroid.day12Mg === 20 && melSteroid.day13Mg === 10 && melSteroid.note.includes("1-2 days before"));
// 0.04 kg: exact 0.088 mg/day displayed (not 0), ampoules still 10.
const melTiny = computeMel10dDose({ weightKg: 0.04 });
assert.ok(melTiny.ok && Math.abs(melTiny.dailyDoseMg - 0.088) < 1e-9 && melTiny.ampoules5MlNeeded === 10 && JSON.stringify(melTiny.tableData.rows).includes("0.088"));

// 3. Ivermectin Stromectol label bands, not nearest rounding.
const ivmTabs = (weightKg: number, indication: string) => { const r = computeIvmWtDose({ weightKg, indication }); return r.ok ? r.tablets3Mg : -1; };
assert.ok(ivmTabs(24, "strongyloidiasis") === 1); // nearest would be 2
assert.ok(ivmTabs(35, "strongyloidiasis") === 2);
assert.ok(ivmTabs(36, "strongyloidiasis") === 3);
assert.ok(ivmTabs(60, "strongyloidiasis") === 4); // existing pin
assert.ok(ivmTabs(79, "strongyloidiasis") === 5);
assert.ok(ivmTabs(90, "strongyloidiasis") === 6); // >=80 nearest: 18/3
assert.ok(ivmTabs(25, "onchocerciasis") === 1);
assert.ok(ivmTabs(44, "onchocerciasis") === 2);
assert.ok(ivmTabs(45, "onchocerciasis") === 3);
assert.ok(ivmTabs(84, "onchocerciasis") === 4);
assert.ok(ivmTabs(100, "onchocerciasis") === 5); // >=85 nearest: 15/3=5

// 4. Nifurtimox child band is <41 kg. 40.5 kg -> 405-810; 41 kg -> 328-410.
const nfx405 = computeNfxWtDose({ weightKg: 40.5 });
assert.ok(nfx405.ok && nfx405.dailyMinMg === 405 && nfx405.dailyMaxMg === 810 && nfx405.tier.includes("< 41 kg"));
const nfx41 = computeNfxWtDose({ weightKg: 41 });
assert.ok(nfx41.ok && nfx41.dailyMinMg === 328 && nfx41.dailyMaxMg === 410 && nfx41.tier.includes(">= 41 kg"));
const nfx50 = computeNfxWtDose({ weightKg: 50 });
assert.ok(nfx50.ok && nfx50.dailyMinMg === 400 && nfx50.dailyMaxMg === 500); // existing pin

// 5. Paromomycin delivered dose after capsule rounding, loudly flagged.
// 10 kg @25: exact 250, 1 cap TID = 750 mg/day = 75 mg/kg/day.
const prmTiny = computePrmWtDose({ weightKg: 10, mgPerKgDay: 25 });
assert.ok(prmTiny.ok && prmTiny.tidCaps250 === 1 && prmTiny.deliveredDailyMg === 750 && prmTiny.deliveredMgPerKgDay === 75 && prmTiny.deliveredWarning.includes("WARNING") && prmTiny.deliveredWarning.includes("OUTSIDE"));
// 60 kg @30: tidMg 500 (existing pin), delivered 1500 mg/day = 25 mg/kg/day,
// >10% below exact 1800 so the warning fires on deviation.
const prm60 = computePrmWtDose({ weightKg: 60, mgPerKgDay: 30 });
assert.ok(prm60.ok && prm60.tidMg === 500 && prm60.deliveredDailyMg === 1500 && prm60.deliveredMgPerKgDay === 25 && prm60.deliveredWarning.includes("WARNING"));

// 6. Niclosamide H. nana pediatric >34 kg: 1500 Day 1, 1000 Days 2-7,
// cumulative 1500 + 6x1000 = 7500 mg = 15 tablets.
const nicBig = computeNicCestodeDose({ species: "hymenolepis-nana", weightKg: 40, patientGroup: "pediatric" });
assert.ok(nicBig.ok && nicBig.day1DoseMg === 1500 && nicBig.followUpDailyMg === 1000 && nicBig.cumulativeMg === 7500 && nicBig.totalTablets500Mg === 15);
const nic25 = computeNicCestodeDose({ species: "hymenolepis-nana", weightKg: 25, patientGroup: "pediatric" });
assert.ok(nic25.ok && nic25.day1DoseMg === 1000 && nic25.followUpDailyMg === 500 && nic25.cumulativeMg === 4000); // existing pin
const nicAdult = computeNicCestodeDose({ species: "hymenolepis-nana", weightKg: 70, patientGroup: "adult" });
assert.ok(nicAdult.ok && nicAdult.followUpDailyMg === 2000 && nicAdult.cumulativeMg === 14000);

// 7. Eflornithine renal gate: no invented numeric scale below CrCl 60.
const efl40 = computeEflRenalGate({ crclMlMin: 40, baselineInfusionMg: 12000 });
assert.ok(efl40.ok && efl40.doseScalePct === null && efl40.adjustedInfusionMg === null && efl40.verdict.includes("SPECIALIST CONSULT") && !efl40.verdict.includes("50%"));
const efl5 = computeEflRenalGate({ crclMlMin: 5, baselineInfusionMg: 12000 });
assert.ok(efl5.ok && efl5.doseScalePct === null && efl5.verdict.startsWith("HOLD"));
const efl80 = computeEflRenalGate({ crclMlMin: 80, baselineInfusionMg: 12000 });
assert.ok(efl80.ok && efl80.doseScalePct === 100 && efl80.adjustedInfusionMg === 12000);

// 8. Cefoxitin exact daily, per-dose nearest mg, delivered disclosed.
const cfx60 = computeCfxNtmDose({ weightKg: 60, divider: "q8h" });
assert.ok(cfx60.ok && cfx60.dailyMg === 12000 && cfx60.perDoseMg === 4000 && cfx60.deliveredDailyMg === 12000); // existing pin
const cfx224 = computeCfxNtmDose({ weightKg: 22.4, divider: "q8h" });
assert.ok(cfx224.ok && Math.abs(cfx224.dailyMg - 4480) < 1e-9 && cfx224.perDoseMg === 1493 && cfx224.deliveredDailyMg === 4479);
const cfx224q6 = computeCfxNtmDose({ weightKg: 22.4, divider: "q6h" });
assert.ok(cfx224q6.ok && cfx224q6.perDoseMg === 1120 && cfx224q6.deliveredDailyMg === 4480);

// 9. Tafenoquine exactly 10.0 kg is rejected, not given the 100 mg band.
assert.ok(!computeTqRadicalCure({ weightKg: 10, ageYears: 4 }).ok);
const tq15 = computeTqRadicalCure({ weightKg: 15, ageYears: 4 });
assert.ok(tq15.ok && tq15.singleDoseMg === 100); // existing pin

// 10. Tinidazole pediatric trichomoniasis rejected; alcohol window honest.
assert.ok(!computeTnzIndicationDose({ indication: "trichomoniasis", patientGroup: "pediatric", weightKg: 30, tabletStrengthMg: 500 }).ok);
const tnzAdultTrich = computeTnzIndicationDose({ indication: "trichomoniasis", patientGroup: "adult", tabletStrengthMg: 500 });
assert.ok(tnzAdultTrich.ok && tnzAdultTrich.dailyDoseMg === 2000 && tnzAdultTrich.durationDays === 1);
const tnzAlc0 = computeTnzAlcoholGate({ hoursSinceLastDose: 0, ethanolPlanned: "no", warfarinOrLithium: "no", strongCyp3a4Inducer: "no" });
assert.ok(tnzAlc0.ok && tnzAlc0.remainingAbstinenceHours === 72 && tnzAlc0.disulfiramAction.includes("STILL INSIDE") && tnzAlc0.disulfiramAction.includes("72.0h remaining") && !tnzAlc0.disulfiramAction.startsWith("CLEAR"));
const tnzAlc80 = computeTnzAlcoholGate({ hoursSinceLastDose: 80, ethanolPlanned: "no", warfarinOrLithium: "no", strongCyp3a4Inducer: "no" });
assert.ok(tnzAlc80.ok && tnzAlc80.disulfiramAction.startsWith("CLEAR"));

// 11. Benznidazole cap-delivered mg/kg flagged below the 5 floor.
const bnz90 = computeBnzWtDose({ weightKg: 90, mgPerKgDay: 7 });
assert.ok(bnz90.ok && bnz90.dailyMg === 400 && Math.abs(bnz90.deliveredMgPerKg - 4.444444444444445) < 1e-9 && bnz90.warning.includes("BELOW"));
const bnz200 = computeBnzWtDose({ weightKg: 200, mgPerKgDay: 5 });
assert.ok(bnz200.ok && bnz200.deliveredMgPerKg === 2 && bnz200.warning.includes("2.00 mg/kg/day"));
const bnz60 = computeBnzWtDose({ weightKg: 60, mgPerKgDay: 5 });
assert.ok(bnz60.ok && bnz60.deliveredMgPerKg === 5 && bnz60.warning === ""); // existing pin values

// 12. Suramin schedule Days 1, 3, 7, 14, 21 (+ Day-0 test), amounts same.
const sur = computeSurStage1Dose({ weightKg: 65, patientGroup: "adult", vialStrengthMg: 1000 });
assert.ok(sur.ok && sur.cumulativeCourseMg === 5100 && sur.note.includes("Days 1, 3, 7, 14, 21") && sur.note.includes("Day-0") && !sur.note.includes("28") && !sur.note.toLowerCase().includes("weekly"));

// 13. DEC loiasis cumulative includes titration; nearest-half floored.
// 60 kg loiasis: daily 540, cumulative 500 + 540x18 = 10220.
const decLoa = computeDecFilariaDose({ indication: "loiasis-21d", weightKg: 60, tabletStrengthMg: 50 });
assert.ok(decLoa.ok && decLoa.dailyDoseMg === 540 && decLoa.cumulativeCourseMg === 10220 && decLoa.nearestHalfTabletsPerDay === 11);
const decLf = computeDecFilariaDose({ indication: "lymphatic-filariasis-12d", weightKg: 65, tabletStrengthMg: 50 });
assert.ok(decLf.ok && decLf.cumulativeCourseMg === 4680); // existing pin
// 1 kg, 500 mg tablets: exact 0.012 tab/day -> floored 0.5 with warning.
const decTiny = computeDecFilariaDose({ indication: "lymphatic-filariasis-1d", weightKg: 1, tabletStrengthMg: 500 });
assert.ok(decTiny.ok && decTiny.nearestHalfTabletsPerDay === 0.5 && decTiny.note.includes("WARNING"));

// 14. Pyrantel non-enterobiasis total is index-patient only, labelled so.
const pyrHook = computePyrHouseholdGate({ patientAgeYears: 8, pregnant: "no", indication: "hookworm", householdMembersCount: 5 });
assert.ok(pyrHook.ok && pyrHook.totalHouseholdDoses === 3 && pyrHook.note.includes("INDEX-PATIENT") && pyrHook.note.includes("NOT included"));
const pyrEnt = computePyrHouseholdGate({ patientAgeYears: 8, pregnant: "no", indication: "enterobiasis", householdMembersCount: 4 });
assert.ok(pyrEnt.ok && pyrEnt.totalHouseholdDoses === 8 && pyrEnt.repeatDay === 14); // existing pin

// 15. Antimonial QTc alignment, meglumine wording, anuric CrCl computes.
const ssg500 = computeSsgEcgGate({ qtcMs: 500, tWaveInversionOrStChange: "no", arrhythmiaPresent: "no" });
assert.ok(ssg500.ok && ssg500.action.startsWith("HOLD"));
const ssg499 = computeSsgEcgGate({ qtcMs: 499, tWaveInversionOrStChange: "no", arrhythmiaPresent: "no" });
assert.ok(ssg499.ok && ssg499.action.includes("470-499"));
const maBorderline = computeMaQtcGate({ qtcfMs: 480, potassiumMmolL: 4.0, magnesiumMgDl: 2.0 });
assert.ok(maBorderline.ok && maBorderline.action.includes("CLOSE ECG MONITORING") && !maBorderline.action.includes("REPLETION"));
const maLowK = computeMaQtcGate({ qtcfMs: 480, potassiumMmolL: 3.0, magnesiumMgDl: 2.0 });
assert.ok(maLowK.ok && maLowK.action.includes("REPLETION"));
const maAnuric = computeMaOrganGate({ lipaseXuln: 1, altXuln: 1, crclMlMin: 0 });
assert.ok(maAnuric.ok && maAnuric.action.startsWith("HOLD") && maAnuric.rationale.includes("anuric"));

// 16. Albendazole no 10 kg floor; nitazoxanide fractional age floors.
const alb5 = computeAlbWtDose({ weightKg: 5 });
assert.ok(alb5.ok && alb5.dailyMg === 75 && alb5.bidMg === 37.5);
assert.ok(!computeAlbWtDose({ weightKg: 0 }).ok);
const ntz115 = computeNtzAgeDose({ ageYears: 11.5 });
assert.ok(ntz115.ok && ntz115.doseMgQ12h === 200);
const ntz39 = computeNtzAgeDose({ ageYears: 3.9 });
assert.ok(ntz39.ok && ntz39.doseMgQ12h === 100);
const ntz12 = computeNtzAgeDose({ ageYears: 12 });
assert.ok(ntz12.ok && ntz12.doseMgQ12h === 500);
assert.ok(!computeNtzAgeDose({ ageYears: 0.9 }).ok);

// 17. Pentamidine cap flag from unrounded raw; chloroquine ceil supply.
const ptm751 = computePtmIvDose({ weightKg: 75.1 });
assert.ok(ptm751.ok && ptm751.capped && ptm751.doseMg === 300); // raw 300.4
const ptm75 = computePtmIvDose({ weightKg: 75 });
assert.ok(ptm75.ok && !ptm75.capped && ptm75.doseMg === 300); // raw exactly 300
const cq10 = computeCqMalariaDose({ weightKg: 10, applyAdultCaps: "yes" });
assert.ok(cq10.ok && cq10.totalBaseMg === 250 && Math.abs(cq10.tablets150MgBaseTotal - 1.6666666666666667) < 1e-9 && cq10.tablets150MgBaseTotalCeil === 2 && cq10.note.includes("fractional"));
const cq65 = computeCqMalariaDose({ weightKg: 65, applyAdultCaps: "yes" });
assert.ok(cq65.ok && cq65.tablets150MgBaseTotal === 10 && cq65.tablets150MgBaseTotalCeil === 10); // existing pin

// 18. Fasted + vomited-late actions carry the subtherapeutic warning.
const fexFastedLate = computeFexMealVomitGate({ takenWithSolidMeal: "no", vomitedAfterDose: "yes", hoursAfterDoseVomited: 3 });
assert.ok(fexFastedLate.ok && fexFastedLate.action.includes("ABSORBED") && fexFastedLate.action.includes("SUBTHERAPEUTIC"));
const fexFedLate = computeFexMealVomitGate({ takenWithSolidMeal: "yes", vomitedAfterDose: "yes", hoursAfterDoseVomited: 3 });
assert.ok(fexFedLate.ok && !fexFedLate.action.includes("SUBTHERAPEUTIC"));
const alFastedLate = computeAlFoodVomitGate({ takenWithFatOrMilk: "no", vomitedMinutesAfterDose: 120, didVomit: "yes" });
assert.ok(alFastedLate.ok && alFastedLate.action.includes("DO NOT REPEAT") && alFastedLate.action.includes("SUBTHERAPEUTIC"));
const alFedLate = computeAlFoodVomitGate({ takenWithFatOrMilk: "yes", vomitedMinutesAfterDose: 120, didVomit: "yes" });
assert.ok(alFedLate.ok && !alFedLate.action.includes("SUBTHERAPEUTIC"));

console.log("ok   sweep210 clinical tests passed");
