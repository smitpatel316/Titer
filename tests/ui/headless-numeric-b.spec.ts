// Migrated numeric cases (seq 931, Round 27 Lane E): the e2e/mcp
// cases_numeric.py pins (NUMERIC_CASES, 68 cases) ported to the
// mocked-bridge harness. Each case creates its fixture table through
// the production create-table job, runs its analysis through
// create-analysis + run-analysis jobs, and asserts the same _check_*
// pins (same tolerances) on the outcome the Mac suite reads via
// titer_read_results. Step/check data below was extracted from
// cases_numeric.py at base 03b88318 and reviewed case by case;
// bespoke asserts (field-level checks the _check_* family does not
// cover) are hand-ported inline and marked HAND-PORT.
// Pin-check: TITER_NUMERIC_PIN_CHECK=1 shifts every expectation
// +10% (mirrors NUMERIC_PIN_CHECK) — every case must fail under it.
import { expect, test } from "./fixtures";
import {
  checkOutcomes,
  expectClose,
  expectComputed,
  openHeadlessNumeric,
  runNumericSteps,
  type NumericCheck,
  type NumericStep,
  type NumericStepInput,
  coefOf,
  statValue,
  statsAll,
  survGroupOf,
  type Outcome,
} from "../plane27/headless-harness";

test.beforeEach(async ({ page }) => {
  await openHeadlessNumeric(page);
});


// Fixtures for numeric-b (from cases_numeric.FIXTURES).

const FIXTURES: Record<string, NumericStepInput> = {"grouped3way": {"fixture": "grouped3way", "type": "grouped", "columns": ["Title", "Placebo:Y1", "Placebo:Y2", "Placebo:Y3", "Drug:Y1", "Drug:Y2", "Drug:Y3"], "rows": [["Day 1", "10.001230153357483", "10.29874553750847", "9.725862144637782", "11.109408161242726", "11.545329214828277", "11.008353445003538"], ["Day 2", "14.060143602597439", "15.340215245554534", "13.50779348144867", "19.37952510018006", "20.4898420501852", "20.35688700816006"], ["Day 1", "11.1054142489979", "10.069531955291795", "10.970748177536727", "13.695303194458289", "11.655785452714918", "12.542384238959782"], ["Day 2", "11.098777260199157", "11.710462260215024", "11.158264962208268", "14.76490886892532", "13.732553518556298", "15.271264358821702"]], "rowGroups": [{"name": "WT", "count": 2}, {"name": "KO", "count": 2}]}, "blandAltman": {"fixture": "blandAltman", "type": "column", "columns": ["Title", "Method A", "Method B"], "rows": [[null, "12.1", "12.4"], [null, "11.4", "11.9"], [null, "13.2", "13.0"], [null, "12.8", "13.5"], [null, "10.9", "11.2"], [null, "12.5", "12.9"], [null, "11.8", "12.0"], [null, "13.0", "13.6"], [null, "12.2", "12.5"], [null, "11.6", "12.1"]]}, "rocTable": {"fixture": "rocTable", "type": "column", "columns": ["Title", "Truth", "Score"], "rows": [[null, "1", "0.82"], [null, "0", "0.42"], [null, "1", "0.76"], [null, "0", "0.55"], [null, "1", "0.91"], [null, "0", "0.31"], [null, "1", "0.65"], [null, "0", "0.61"], [null, "1", "0.88"], [null, "0", "0.48"], [null, "1", "0.71"], [null, "0", "0.39"], [null, "1", "0.95"], [null, "0", "0.66"], [null, "1", "0.58"], [null, "0", "0.28"], [null, "1", "0.79"], [null, "0", "0.52"], [null, "1", "0.84"], [null, "0", "0.45"]]}, "freqCol": {"fixture": "freqCol", "type": "column", "columns": ["Title", "Values"], "rows": [[null, "2.1"], [null, "3.5"], [null, "3.9"], [null, "4.2"], [null, "5.0"], [null, "5.8"], [null, "6.1"], [null, "7.4"], [null, "8.0"], [null, "9.3"]]}, "ksShifted": {"fixture": "ksShifted", "type": "column", "columns": ["Title", "Control", "Treated"], "rows": [[null, "12.1", "18.2"], [null, "11.4", "19.9"], [null, "13.2", "17.5"], [null, "12.8", "21.3"], [null, "10.9", "18.8"], [null, "12.5", "20.1"], [null, "11.8", "19.4"], [null, "14.0", "22.0"]]}, "expX": {"fixture": "expX", "type": "xy", "columns": ["Title", "X", "A", "B", "C", "D", "D2", "E"], "rows": [[null, "0", "100", "100", "0", "10", "10", "100"], [null, "0.5", "80.0920704764", "74.9287223178", "13.9292023575", "28.0808905732", "11.0517091808", "100"], [null, "1", "64.5877593741", "59.2178890114", "25.9181779318", "44.4411569152", "12.2140275816", "100"], [null, "2", "43.1091497054", "42.6820395865", "45.1188363906", "72.6391912532", "14.9182469764", "100"], [null, "3", "30.0817144134", "35.2117707225", "59.3430340259", "95.7257891421", "18.2211880039", "64.5877593741"], [null, "4", "22.1801754913", "31.2085397144", "69.8805788088", "114.6274968177", "22.2554092849", "43.1091497054"], [null, "6", "14.4808361531", "26.6130742134", "83.4701111778", "142.7730997367", "33.2011692274", "22.1801754913"], [null, "8", "11.6484075", "23.4999966812", "90.9282046711", "161.639661581", "49.530324244", "14.4808361531"], [null, "10", "10.6064152299", "21.0391072309", "95.0212931632", "174.286296185", "73.8905609893", "11.6484075"], [null, "12", "10.2230876959", "19.0361950101", "97.2676277553", "182.763588875", "110.2317638064", "10.6064152299"]]}, "enzymeS": {"fixture": "enzymeS", "type": "xy", "columns": ["Title", "X", "A", "B", "C"], "rows": [[null, "0.5", "9.0909090909", "0.9900990099", "19.8019801980"], [null, "1", "16.6666666667", "3.8461538462", "32.2580645161"], [null, "2", "28.5714285714", "13.7931034483", "45.4545454545"], [null, "5", "50.0000000000", "50.0000000000", "52.6315789474"], [null, "10", "66.6666666667", "80.0000000000", "45.4545454545"], [null, "20", "80.0000000000", "94.1176470588", "32.2580645161"], [null, "50", "90.9090909091", "99.0099009901", "16.5562913907"]]}, "coxTable": {"fixture": "coxTable", "type": "multiple", "columns": ["Title", "Time", "Status", "Trt", "Age"], "rows": [[null, "3", "1", "0", "62"], [null, "5", "1", "0", "58"], [null, "7", "0", "0", "65"], [null, "8", "1", "0", "70"], [null, "10", "1", "0", "55"], [null, "12", "0", "0", "68"], [null, "15", "1", "0", "61"], [null, "20", "1", "0", "59"], [null, "6", "1", "1", "60"], [null, "9", "1", "1", "57"], [null, "12", "1", "1", "63"], [null, "15", "0", "1", "66"], [null, "18", "1", "1", "54"], [null, "22", "1", "1", "71"], [null, "25", "0", "1", "64"], [null, "30", "1", "1", "56"]]}, "survival3": {"fixture": "survival3", "type": "survival", "columns": ["Title", "Days", "A", "B", "C"], "rows": [[null, "5", "1", null, null], [null, "8", "1", null, null], [null, "12", "1", null, null], [null, "15", "0", null, null], [null, "20", "1", null, null], [null, "22", "1", null, null], [null, "30", "0", null, null], [null, "31", "1", null, null], [null, "3", null, "1", null], [null, "4", null, "1", null], [null, "6", null, "1", null], [null, "7", null, "1", null], [null, "9", null, "0", null], [null, "10", null, "1", null], [null, "14", null, "1", null], [null, "18", null, "1", null], [null, "12", null, null, "1"], [null, "18", null, null, "0"], [null, "24", null, null, "1"], [null, "30", null, null, "0"], [null, "36", null, null, "1"], [null, "40", null, null, "0"], [null, "45", null, null, "0"], [null, "50", null, null, "1"]]}, "multipleBinary": {"fixture": "multipleBinary", "type": "multiple", "columns": ["Title", "Outcome", "Age", "Dose"], "rows": [[null, "0", "22", "0"], [null, "0", "25", "0"], [null, "0", "28", "1"], [null, "1", "31", "0"], [null, "0", "35", "1"], [null, "1", "38", "1"], [null, "0", "42", "0"], [null, "1", "45", "1"], [null, "1", "49", "1"], [null, "0", "53", "0"], [null, "1", "57", "1"], [null, "1", "61", "1"]]}, "poissonOverdispersed": {"fixture": "poissonOverdispersed", "type": "multiple", "columns": ["Title", "Count", "Dose", "Age"], "rows": [[null, "0", "0", "20"], [null, "9", "0", "25"], [null, "1", "0", "30"], [null, "14", "1", "22"], [null, "2", "1", "27"], [null, "20", "1", "33"], [null, "3", "2", "24"], [null, "25", "2", "29"], [null, "5", "2", "35"], [null, "30", "3", "26"], [null, "4", "3", "31"], [null, "35", "3", "36"]]}, "deming": {"fixture": "deming", "type": "xy", "columns": ["Title", "X", "Y"], "rows": [[null, "1", "1.4"], [null, "2", "1.9"], [null, "3", "3.6"], [null, "4", "3.8"], [null, "5", "5.5"], [null, "6", "5.7"], [null, "7", "7.4"], [null, "8", "7.6"], [null, "9", "9.5"], [null, "10", "9.8"]]}, "nested2": {"fixture": "nested2", "type": "nested", "columns": ["Title", "Control:S1:R1", "Control:S1:R2", "Control:S1:R3", "Control:S2:R1", "Control:S2:R2", "Control:S2:R3", "Control:S3:R1", "Control:S3:R2", "Control:S3:R3", "Treated:S1:R1", "Treated:S1:R2", "Treated:S1:R3", "Treated:S2:R1", "Treated:S2:R2", "Treated:S2:R3", "Treated:S3:R1", "Treated:S3:R2", "Treated:S3:R3"], "rows": [[null, "10", "11", "12", "13", "12", "14", "11", "10", "12", "16", "15", "17", "18", "17", "16", "15", "16", "17"]]}, "nested3": {"fixture": "nested3", "type": "nested", "columns": ["Title", "Control:S1:R1", "Control:S1:R2", "Control:S1:R3", "Control:S2:R1", "Control:S2:R2", "Control:S2:R3", "Control:S3:R1", "Control:S3:R2", "Control:S3:R3", "Treated:S1:R1", "Treated:S1:R2", "Treated:S1:R3", "Treated:S2:R1", "Treated:S2:R2", "Treated:S2:R3", "Treated:S3:R1", "Treated:S3:R2", "Treated:S3:R3", "High:S1:R1", "High:S1:R2", "High:S1:R3", "High:S2:R1", "High:S2:R2", "High:S2:R3", "High:S3:R1", "High:S3:R2", "High:S3:R3"], "rows": [[null, "10", "11", "12", "13", "12", "14", "11", "10", "12", "16", "15", "17", "18", "17", "16", "15", "16", "17", "20", "21", "19", "22", "21", "23", "19", "20", "21"]]}, "doseLog": {"fixture": "doseLog", "type": "xy", "columns": ["Title", "X", "Response"], "rows": [[null, "-3", "2.1"], [null, "-2.5", "3.4"], [null, "-2", "8.2"], [null, "-1.5", "19.5"], [null, "-1", "41.2"], [null, "-0.5", "68.9"], [null, "0", "86.1"], [null, "0.5", "94.2"], [null, "1", "97.8"], [null, "1.5", "99.1"]]}, "bindTotal": {"fixture": "bindTotal", "type": "xy", "columns": ["Title", "X", "Y"], "rows": [[null, "0", "2"], [null, "0.5", "11.3409090909"], [null, "1", "19.1666666667"], [null, "2", "31.5714285714"], [null, "5", "54.5"], [null, "10", "73.6666666667"], [null, "20", "92"], [null, "50", "117.9090909091"]]}, "bindTwoSite": {"fixture": "bindTwoSite", "type": "xy", "columns": ["Title", "X", "Y"], "rows": [[null, "0.03", "1.8074829503"], [null, "0.1", "5.6535504297"], [null, "0.3", "14.4372868511"], [null, "1", "31.9047619048"], [null, "3", "50.2173913043"], [null, "10", "67.8787878788"], [null, "30", "82.064516129"], [null, "100", "92.7392739274"], [null, "300", "97.3006644518"], [null, "1000", "99.1557462146"]]}, "bindAssocThenDissoc": {"fixture": "bindAssocThenDissoc", "type": "xy", "columns": ["Title", "X", "Y"], "rows": [[null, "0", "0.5"], [null, "1", "9.5634623461"], [null, "2", "16.9839976982"], [null, "3", "23.0594181953"], [null, "5", "32.1060279414"], [null, "7", "38.1701518029"], [null, "10", "43.7332358382"], [null, "12", "35.8963797358"], [null, "15", "26.7222830544"], [null, "20", "16.4046186402"], [null, "30", "6.3509822174"], [null, "40", "2.6524560684"]]}, "enzMixed": {"fixture": "enzMixed", "type": "xy", "columns": ["Title", "X", "0 nM", "5 nM", "20 nM"], "rows": [[null, "1", "9.0909090909", "4.6511627907", "1.8867924528"], [null, "2", "16.6666666667", "8.6956521739", "3.5714285714"], [null, "5", "33.3333333333", "18.1818181818", "7.6923076923"], [null, "10", "50", "28.5714285714", "12.5"], [null, "20", "66.6666666667", "40", "18.1818181818"], [null, "50", "83.3333333333", "52.6315789474", "25"], [null, "100", "90.9090909091", "58.8235294118", "28.5714285714"]]}, "enzMorrison": {"fixture": "enzMorrison", "type": "xy", "columns": ["Title", "X", "Y"], "rows": [[null, "0", "100"], [null, "1", "86.3324958071"], [null, "2", "74.0312423743"], [null, "5", "46.3324958071"], [null, "10", "24.3398113206"], [null, "20", "11.3835714722"], [null, "50", "4.2362280552"]]}, "schild": {"fixture": "schild", "type": "xy", "columns": ["Title", "X", "0 M", "1e-8 M", "1e-7 M"], "rows": [[null, "-8", "0.9900990099", "0.4975124378", "0.0908265213"], [null, "-7.5", "3.0653430032", "1.5565279621", "0.2866557101"], [null, "-7", "9.0909090909", "4.7619047619", "0.9009009009"], [null, "-6.5", "24.0253073352", "13.6527059496", "2.7944627181"], [null, "-6", "50", "33.3333333333", "8.3333333333"], [null, "-5.5", "75.9746926648", "61.2574113277", "22.3288777134"], [null, "-5", "90.9090909091", "83.3333333333", "47.619047619"], [null, "-4.5", "96.9346569968", "94.0516512848", "74.1922022049"], [null, "-4", "99.0099009901", "98.0392156863", "90.0900900901"]]}, "ec50shift": {"fixture": "ec50shift", "type": "xy", "columns": ["Title", "X", "0 nM", "10 nM"], "rows": [[null, "-8", "0.9900990099", "0.0999000999"], [null, "-7.5", "3.0653430032", "0.3152309183"], [null, "-7", "9.0909090909", "0.9900990099"], [null, "-6.5", "24.0253073352", "3.0653430032"], [null, "-6", "50", "9.0909090909"], [null, "-5.5", "75.9746926648", "24.0253073352"], [null, "-5", "90.9090909091", "50"], [null, "-4.5", "96.9346569968", "75.9746926648"], [null, "-4", "99.0099009901", "90.9090909091"]]}, "operational": {"fixture": "operational", "type": "xy", "columns": ["Title", "X", "Full agonist", "Partial agonist"], "rows": [[null, "-8", "9.0909090909", "3.0359144704"], [null, "-7.5", "24.0253073352", "8.8368670256"], [null, "-7", "50", "22.3288777134"], [null, "-6.5", "75.9746926648", "43.1736470252"], [null, "-6", "90.9090909091", "61.2574113277"], [null, "-5.5", "96.9346569968", "70.6101111697"], [null, "-5", "99.0099009901", "74.1922022049"], [null, "-4.5", "99.6847690817", "75.4018295819"], [null, "-4", "99.9000999001", "75.7925986172"]]}, "contingencyTrend": {"fixture": "contingencyTrend", "type": "contingency", "columns": ["Title", "Success", "Failure"], "rows": [["Dose 1", "2", "18"], ["Dose 2", "5", "15"], ["Dose 3", "9", "11"], ["Dose 4", "14", "6"]]}, "mcnemarTable": {"fixture": "mcnemarTable", "type": "contingency", "columns": ["Title", "Second: Yes", "Second: No"], "rows": [["First: Yes", "20", "12"], ["First: No", "4", "30"]]}, "mixedBalanced": {"fixture": "mixedBalanced", "type": "column", "columns": ["Title", "T0", "T1", "T2", "T3"], "rows": [[null, "9.7045", "11.5133", "12.2417", "13.8187"], [null, "12.5892", "13.0329", "15.6618", "16.8125"], [null, "8.9771", "9.9979", "11.5858", "13.3258"], [null, "14.2309", "16.3722", "17.4250", "19.5062"], [null, "16.8885", "18.9439", "19.7039", "21.1721"], [null, "13.6587", "15.4921", "16.7787", "18.6763"]]}, "pca": {"fixture": "pca", "type": "multiple", "columns": ["Title", "Var1", "Var2", "Var3"], "rows": [[null, "2.5", "2.4", "1.0"], [null, "0.5", "0.7", "0.2"], [null, "2.2", "2.9", "1.1"], [null, "1.9", "2.2", "0.9"], [null, "3.1", "3.0", "1.4"], [null, "2.3", "2.7", "1.2"]]}, "mcPower": {"fixture": "mcPower", "type": "column", "columns": ["Title", "A", "B"], "rows": [[null, "-1.5", "-1.0"], [null, "-1", "-0.5"], [null, "-0.5", "0.0"], [null, "0", "0.5"], [null, "0.5", "1.0"], [null, "1", "1.5"], [null, "1.5", "2.0"], [null, "0", "0.5"], [null, "-1.5", "-1.0"], [null, "-1", "-0.5"], [null, "-0.5", "0.0"], [null, "0", "0.5"], [null, "0.5", "1.0"], [null, "1", "1.5"], [null, "1.5", "2.0"], [null, "0", "0.5"], [null, "-1.5", "-1.0"], [null, "-1", "-0.5"], [null, "-0.5", "0.0"], [null, "0", "0.5"], [null, "0.5", "1.0"], [null, "1", "1.5"], [null, "1.5", "2.0"], [null, "0", "0.5"], [null, "-1.5", "-1.0"], [null, "-1", "-0.5"], [null, "-0.5", "0.0"], [null, "0", "0.5"], [null, "0.5", "1.0"], [null, "1", "1.5"], [null, "1.5", "2.0"], [null, "0", "0.5"], [null, "-1.5", "-1.0"], [null, "-1", "-0.5"], [null, "-0.5", "0.0"], [null, "0", "0.5"], [null, "0.5", "1.0"], [null, "1", "1.5"], [null, "1.5", "2.0"], [null, "0", "0.5"], [null, "-1.5", "-1.0"], [null, "-1", "-0.5"], [null, "-0.5", "0.0"], [null, "0", "0.5"], [null, "0.5", "1.0"], [null, "1", "1.5"], [null, "1.5", "2.0"], [null, "0", "0.5"], [null, "-1.5", "-1.0"], [null, "-1", "-0.5"], [null, "-0.5", "0.0"], [null, "0", "0.5"], [null, "0.5", "1.0"], [null, "1", "1.5"], [null, "1.5", "2.0"], [null, "0", "0.5"], [null, "-1.5", "-1.0"], [null, "-1", "-0.5"], [null, "-0.5", "0.0"], [null, "0", "0.5"], [null, "0.5", "1.0"], [null, "1", "1.5"], [null, "1.5", "2.0"], [null, "0", "0.5"]]}, "column": {"fixture": "column", "type": "column", "columns": ["Title", "Control", "Low", "High", "Sparse"], "rows": [[null, "12.1", "14.3", "18.2", "9"], [null, "11.4", "15.1", "19.9", null], [null, "13.2", "13.8", "17.5", "11"], [null, "12.8", "16.2", "21.3", null], [null, "10.9", "14.9", "18.8", "10.5"], [null, "12.5", "abc", "20.1", null], [null, "11.8", "15.5", null, "12"], [null, "30", "14.1", "19.4", null]], "excluded": ["2,3"]}, "grubbsMasked": {"fixture": "grubbsMasked", "type": "column", "columns": ["Title", "Masked"], "rows": [[null, "10"], [null, "10.2"], [null, "9.8"], [null, "10.1"], [null, "10"], [null, "25"], [null, "26"]]}, "grubbsIterate": {"fixture": "grubbsIterate", "type": "column", "columns": ["Title", "Values"], "rows": [[null, "10"], [null, "10.2"], [null, "9.8"], [null, "10.1"], [null, "10"], [null, "25"], [null, "45"]]}, "freireich": {"fixture": "freireich", "type": "survival", "columns": ["Title", "Weeks", "6-MP", "Placebo"], "rows": [["", "6", "1", null], ["", "6", "1", null], ["", "6", "1", null], ["", "6", "0", null], ["", "7", "1", null], ["", "9", "0", null], ["", "10", "1", null], ["", "10", "0", null], ["", "11", "0", null], ["", "13", "1", null], ["", "16", "1", null], ["", "17", "0", null], ["", "19", "0", null], ["", "20", "0", null], ["", "22", "1", null], ["", "23", "1", null], ["", "25", "0", null], ["", "32", "0", null], ["", "32", "0", null], ["", "34", "0", null], ["", "35", "0", null], ["", "1", null, "1"], ["", "1", null, "1"], ["", "2", null, "1"], ["", "2", null, "1"], ["", "3", null, "1"], ["", "4", null, "1"], ["", "4", null, "1"], ["", "5", null, "1"], ["", "5", null, "1"], ["", "8", null, "1"], ["", "8", null, "1"], ["", "8", null, "1"], ["", "8", null, "1"], ["", "11", null, "1"], ["", "11", null, "1"], ["", "12", null, "1"], ["", "12", null, "1"], ["", "15", null, "1"], ["", "17", null, "1"], ["", "22", null, "1"], ["", "23", null, "1"]]}, "competitionTwoSite": {"fixture": "competitionTwoSite", "type": "xy", "columns": ["Title", "X", "Response"], "rows": [[null, "-3", "95.4495459545"], [null, "-2.5", "87.9715399425"], [null, "-2", "74.95004995"], [null, "-1.5", "61.8550382084"], [null, "-1", "54.0504050405"], [null, "-0.5", "50"], [null, "0", "45.9495949595"], [null, "0.5", "38.1449617916"], [null, "1", "25.04995005"], [null, "1.5", "12.0284600575"]]}, "competitionHomologous": {"fixture": "competitionHomologous", "type": "xy", "columns": ["Title", "X", "Response"], "rows": [[null, "-3", "66.6222518321"], [null, "-2.5", "66.5264166658"], [null, "-2", "66.2251655629"], [null, "-1.5", "65.2902278078"], [null, "-1", "62.5"], [null, "-0.5", "55.0591736736"], [null, "0", "40"], [null, "0.5", "21.4487440022"], [null, "1", "8.6956521739"], [null, "1.5", "3.0190705689"]]}, "xy": {"fixture": "xy", "type": "xy", "columns": ["Title", "X", "Y1", "Y2", "Y3"], "rows": [[null, "0", "1.1", "2", "5"], [null, "1", "2.9", null, "4.1"], [null, "2", "5.2", "6.1", "3.2"], [null, "3", "6.8", "8.2", null], [null, "4", "9.1", "9.7", "1.9"], [null, "5", "11.2", "12.4", "1.1"], [null, "6", "12.7", null, "0.4"], [null, null, "15", "15", "15"], [null, "8", "17.3", "18.1", "-0.8"]]}, "kmeans": {"fixture": "kmeans", "type": "multiple", "columns": ["Title", "X", "Y"], "rows": [[null, "1", "1"], [null, "1", "2"], [null, "2", "1"], [null, "8", "8"], [null, "9", "8"], [null, "8", "9"]]}, "doseTwo": {"fixture": "doseTwo", "type": "xy", "columns": ["Title", "X", "Control", "Treated"], "rows": [[null, "-3", "2.1", "1.2"], [null, "-2.5", "3.4", "2.0"], [null, "-2", "8.2", "3.9"], [null, "-1.5", "19.5", "9.1"], [null, "-1", "41.2", "21.7"], [null, "-0.5", "68.9", "43.5"], [null, "0", "86.1", "70.2"], [null, "0.5", "94.2", "87.4"], [null, "1", "97.8", "95.1"], [null, "1.5", "99.1", "98.0"]]}, "matched": {"fixture": "matched", "type": "column", "columns": ["Title", "Day 0", "Day 7", "Day 14"], "rows": [[null, "10.1", "12.0", "15.2"], [null, "9.8", "12.9", "18.1"], [null, "11.2", "13.1", "14.0"], [null, "10.5", "14.2", "21.3"], [null, "9.9", "11.8", "13.1"], [null, "10.8", "13.6", "19.4"]]}, "noReplicates": {"fixture": "noReplicates", "type": "grouped", "columns": ["Title", "A:Y1", "B:Y1"], "rows": [["a", "1", "2"], ["b", "2", "5"], ["c", "4", "4"]]}, "doseTextbook": {"fixture": "doseTextbook", "type": "xy", "columns": ["Title", "X", "Response"], "rows": [[null, "-2", "2"], [null, "-1.5", "5"], [null, "-1", "12"], [null, "-0.5", "30"], [null, "0", "50"], [null, "0.5", "70"], [null, "1", "88"], [null, "1.5", "95"], [null, "2", "98"]]}};

test("num_t17_threeway: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "grouped3way"}}, {"run": {"table": 0, "analysis": "three-way-anova", "params": {"posthoc": "none"}}}, {"run": {"table": 0, "analysis": "three-way-anova", "params": {"posthoc": "tukey", "posthocTerm": "A:B"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "DFd (residual)", "value": 16}, {"kind": "group", "name": "Placebo", "mean": 11.5873, "n": 12}, {"kind": "group", "name": "Drug", "mean": 14.6293, "n": 12}], [{"kind": "comp", "g1": "Placebo (Day 1)", "g2": "Placebo (Day 2)", "diff": -2.45069, "p": 4.63974e-05}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_t17_threeway):
  //   for label, f, p in [
  //                   ("A", 126.676, 5.17696e-09), ("B", 211.267, 1.22408e-10),
  //                   ("C", 34.4906, 2.35782e-05), ("A:B", 29.8974, 5.16035e-05),
  //                   ("A:C", 2.77853, 0.114988), ("B:C", 95.8185, 3.69429e-08),
  //                   ("A:B:C", 8.81097, 0.00905819)]:
  //               _check_stat(r, f"{label} F", f)
  //               _check_stat(r, f"{label} DFn", 1)
  //               _check_p(r, f"{label} P value", p)
  for (const [label, f, p] of [["A", 126.676, 5.17696e-9], ["B", 211.267, 1.22408e-10], ["C", 34.4906, 2.35782e-05], ["A:B", 29.8974, 5.16035e-05], ["A:C", 2.77853, 0.114988], ["B:C", 95.8185, 3.69429e-08], ["A:B:C", 8.81097, 0.00905819]] as Array<[string, number, number]>) {
    expectClose(statValue(outcomes[0], `${label} F`), f, `${label} F`);
    expectClose(statValue(outcomes[0], `${label} DFn`), 1, `${label} DFn`);
    expectClose(statValue(outcomes[0], `${label} P value`), p, `${label} P value`, 1e-3, 1e-9);
  }
});

test("num_t18_bland_altman: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "blandAltman"}}, {"run": {"table": 0, "analysis": "bland-altman", "params": {"sets": ["Method A", "Method B"]}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Bias (mean difference)", "value": -0.36}, {"kind": "stat", "label": "SD of differences", "value": 0.250333}, {"kind": "stat", "label": "Lower limit of agreement", "value": -0.850653}, {"kind": "stat", "label": "Upper limit of agreement", "value": 0.130653}, {"kind": "stat", "label": "Bias 95% CI lower", "value": -0.539078}, {"kind": "stat", "label": "Bias 95% CI upper", "value": -0.180922}, {"kind": "stat", "label": "N (pairs)", "value": 10}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t19_roc: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "rocTable"}}, {"run": {"table": 0, "analysis": "roc-curve", "params": {"truth": "Truth", "score": "Score", "positive": 1}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "AUC", "value": 0.97}, {"kind": "stat", "label": "AUC standard error", "value": 0.0301846}, {"kind": "stat", "label": "AUC 95% CI lower", "value": 0.910838}, {"kind": "stat", "label": "AUC 95% CI upper", "value": 1}, {"kind": "stat", "label": "Optimal cutpoint (Youden)", "value": 0.71}, {"kind": "stat", "label": "Sensitivity at cutpoint", "value": 0.8}, {"kind": "stat", "label": "Specificity at cutpoint", "value": 1}, {"kind": "stat", "label": "Youden's J", "value": 0.8}, {"kind": "stat", "label": "N positive", "value": 10}, {"kind": "stat", "label": "N negative", "value": 10}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t20_freqdist: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "freqCol"}}, {"run": {"table": 0, "analysis": "frequency-distribution", "params": {"binMode": "auto"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Values \u2014 N", "value": 10}, {"kind": "stat", "label": "Values \u2014 Number of bins", "value": 4}, {"kind": "stat", "label": "Values \u2014 Bin width", "value": 2}, {"kind": "stat", "label": "Values \u2014 Minimum", "value": 2.1}, {"kind": "stat", "label": "Values \u2014 Maximum", "value": 9.3}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_t20_freqdist):
  //   bins = r["frequencyBins"][0]["bins"]
  //   assert [b["count"] for b in bins] == [3, 3, 3, 1], f"bins: {bins}"
  const bins = ((outcomes[0].frequencyBins as Array<Record<string, unknown>>)[0].bins) as Array<Record<string, unknown>>;
  expect(bins.map((b) => b.count)).toEqual([3, 3, 3, 1]);
});

test("num_t21_ks: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "ksShifted"}}, {"run": {"table": 0, "analysis": "kolmogorov-smirnov", "params": {}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "KS distance D", "value": 1}, {"kind": "p", "label": "P value", "value": 0.0001554}, {"kind": "stat", "label": "N (group 1)", "value": 8}, {"kind": "stat", "label": "N (group 2)", "value": 8}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t22_exp_curves: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "expX"}}, {"run": {"table": 0, "analysis": "nonlinear-regression", "params": {"y": "A", "model": "one-phase-decay"}}}, {"run": {"table": 0, "analysis": "nonlinear-regression", "params": {"y": "B", "model": "two-phase-decay"}}}];
  const checks: NumericCheck[][] = [[{"kind": "fit", "label": "Half-life", "value": 1.38629}, {"kind": "fit", "label": "Tau", "value": 2}, {"kind": "fit", "label": "Span", "value": 90}, {"kind": "fit", "label": "R squared", "value": 1}, {"kind": "coef", "term": "Y0", "estimate": 100}, {"kind": "coef", "term": "Plateau", "estimate": 10}, {"kind": "coef", "term": "K", "estimate": 0.5}], [{"kind": "fit", "label": "Half-life (fast)", "value": 0.693147}, {"kind": "fit", "label": "Half-life (slow)", "value": 6.93147}, {"kind": "fit", "label": "Span", "value": 90}, {"kind": "fit", "label": "R squared", "value": 1}, {"kind": "coef", "term": "Plateau", "estimate": 10}, {"kind": "coef", "term": "Span1", "estimate": 60}, {"kind": "coef", "term": "K1", "estimate": 1}, {"kind": "coef", "term": "Span2", "estimate": 30}, {"kind": "coef", "term": "K2", "estimate": 0.1}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t23_enzyme_mm: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "enzymeS"}}, {"run": {"table": 0, "analysis": "nonlinear-regression", "params": {"y": "A", "model": "michaelis-menten"}}}, {"run": {"table": 0, "analysis": "nonlinear-regression", "params": {"y": "B", "model": "allosteric-sigmoidal"}}}, {"run": {"table": 0, "analysis": "nonlinear-regression", "params": {"y": "C", "model": "substrate-inhibition"}}}];
  const checks: NumericCheck[][] = [[{"kind": "coef", "term": "Vmax", "estimate": 100}, {"kind": "coef", "term": "Km", "estimate": 5}, {"kind": "fit", "label": "Vmax/Km", "value": 20}, {"kind": "fit", "label": "R squared", "value": 1}], [{"kind": "coef", "term": "Vmax", "estimate": 100}, {"kind": "coef", "term": "Khalf", "estimate": 5}, {"kind": "coef", "term": "Hill slope", "estimate": 2}, {"kind": "fit", "label": "R squared", "value": 1}], [{"kind": "coef", "term": "Vmax", "estimate": 100}, {"kind": "coef", "term": "Km", "estimate": 2}, {"kind": "coef", "term": "Ki", "estimate": 10}, {"kind": "fit", "label": "R squared", "value": 1}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t24_cox_ph: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "coxTable"}}, {"run": {"table": 0, "analysis": "cox-proportional-hazards", "params": {"time": "Time", "status": "Status", "covariates": ["Trt", "Age"]}}}, {"run": {"table": 0, "analysis": "cox-proportional-hazards", "params": {"time": "Time", "status": "Status", "covariates": ["Trt", "Age"], "ties": "breslow"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Concordance", "value": 0.652632}, {"kind": "stat", "label": "Concordance SE", "value": 0.0841322}, {"kind": "stat", "label": "Likelihood ratio chi-square", "value": 2.72402}, {"kind": "stat", "label": "Likelihood ratio df", "value": 2}, {"kind": "p", "label": "Likelihood ratio P value", "value": 0.256146}, {"kind": "stat", "label": "Wald chi-square", "value": 2.62}, {"kind": "p", "label": "Wald P value", "value": 0.269837}, {"kind": "stat", "label": "Score (log-rank) chi-square", "value": 2.81276}, {"kind": "p", "label": "Score (log-rank) P value", "value": 0.245028}, {"kind": "stat", "label": "Number of events", "value": 12}, {"kind": "stat", "label": "Number censored", "value": 4}, {"kind": "stat", "label": "N (complete cases)", "value": 16}], [{"kind": "stat", "label": "Likelihood ratio chi-square", "value": 2.72402}, {"kind": "stat", "label": "Concordance", "value": 0.652632}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_t24_cox_ph):
  //   for term, coef, hr, lo, hi, p in [
  //                   ("Trt", -0.985945, 0.373086, 0.10299, 1.35153, 0.133283),
  //                   ("Age", -0.035077, 0.965531, 0.85867, 1.08569, 0.557781)]:
  //               c = _coef(r, term)
  //               assert _close(c.get("estimate"), coef, rel=1e-4), f"{term}: {c}"
  //               assert _close(c.get("hazardRatio"), hr, rel=1e-4), f"{term} HR: {c}"
  //               assert _close(c.get("low"), lo, rel=1e-4), f"{term} HR low: {c}"
  //               assert _close(c.get("high"), hi, rel=1e-4), f"{term} HR high: {c}"
  //               assert _close(c.get("p"), p, rel=1e-3, abs_tol=1e-9), f"{term} p: {c}"
  //   c = _coef(r2, "Trt")
  //   assert _close(c.get("hazardRatio"), 0.373086, rel=1e-4), f"Breslow Trt HR: {c}"
  for (const [term, coef, hr, lo, hi, p] of [["Trt", -0.985945, 0.373086, 0.10299, 1.35153, 0.133283], ["Age", -0.035077, 0.965531, 0.85867, 1.08569, 0.557781]] as Array<[string, number, number, number, number, number]>) {
    const c = coefOf(outcomes[0], term);
    expectClose(c.estimate, coef, `${term} estimate`);
    expectClose(c.hazardRatio, hr, `${term} HR`);
    expectClose(c.low, lo, `${term} HR low`);
    expectClose(c.high, hi, `${term} HR high`);
    expectClose(c.p, p, `${term} p`, 1e-3, 1e-9);
  }
  expectClose(coefOf(outcomes[1], "Trt").hazardRatio, 0.373086, "Breslow Trt HR");
});

test("num_t24_cox_survival3: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "survival3"}}, {"run": {"table": 0, "analysis": "cox", "params": {}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Likelihood ratio chi-square", "value": 14.852}, {"kind": "stat", "label": "df", "value": 2}, {"kind": "p", "label": "P value (likelihood ratio test)", "value": 0.000595573}, {"kind": "stat", "label": "Wald chi-square", "value": 11.24}, {"kind": "stat", "label": "Concordance", "value": 0.763514}, {"kind": "p", "label": "Proportional hazards test P", "value": 0.898354}, {"kind": "hr", "comparison": "B vs. A", "ratio": 3.99573, "low": 1.09459, "high": 14.5861, "p": 0.0360135}, {"kind": "hr", "comparison": "C vs. A", "ratio": 0.180009, "low": 0.035219, "high": 0.920049, "p": 0.0393915}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t25_multilogit: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "multipleBinary"}}, {"run": {"table": 0, "analysis": "multiple-logistic-regression", "params": {"dependent": "Outcome", "predictors": ["Age", "Dose"]}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Odds ratio (Age)", "value": 1.09487}, {"kind": "stat", "label": "Odds ratio 95% CI lower (Age)", "value": 0.951179}, {"kind": "stat", "label": "Odds ratio 95% CI upper (Age)", "value": 1.26026}, {"kind": "stat", "label": "Odds ratio (Dose)", "value": 6.69295}, {"kind": "stat", "label": "Odds ratio 95% CI lower (Dose)", "value": 0.334838}, {"kind": "stat", "label": "Odds ratio 95% CI upper (Dose)", "value": 133.783}, {"kind": "stat", "label": "Residual deviance", "value": 11.4354}, {"kind": "stat", "label": "Null deviance", "value": 16.6355}, {"kind": "stat", "label": "Residual df", "value": 9}, {"kind": "stat", "label": "AIC", "value": 17.4354}, {"kind": "p", "label": "P value (model)", "value": 0.074267}, {"kind": "stat", "label": "McFadden pseudo-R\u00b2", "value": 0.312595}, {"kind": "stat", "label": "Complete rows (n)", "value": 12}, {"kind": "coef", "term": "Intercept", "estimate": -4.83261}, {"kind": "coef", "term": "Age", "estimate": 0.090634, "p": 0.206704}, {"kind": "coef", "term": "Dose", "estimate": 1.90106, "p": 0.213489}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_t25_multilogit):
  //   assert r.get("statisticLabel") == "z", f"statisticLabel: {r.get('statisticLabel')!r}"
  //   assert r.get("equation") == "logit(p) = -4.833 + 0.09063·Age + 1.901·Dose", (
  //               f"equation: {r.get('equation')!r}")
  expect(outcomes[0].statisticLabel).toBe("z");
  expect(outcomes[0].equation).toBe("logit(p) = -4.833 + 0.09063\u00b7Age + 1.901\u00b7Dose");
});

test("num_t26_poisson_quasi: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "poissonOverdispersed"}}, {"run": {"table": 0, "analysis": "poisson-regression", "params": {"dependent": "Count", "predictors": ["Dose", "Age"], "quasi": true}}}, {"run": {"table": 0, "analysis": "poisson-regression", "params": {"dependent": "Count", "predictors": ["Dose", "Age"]}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Rate ratio (Dose)", "value": 1.57018}, {"kind": "stat", "label": "Rate ratio 95% CI lower (Dose)", "value": 0.923776}, {"kind": "stat", "label": "Rate ratio 95% CI upper (Dose)", "value": 2.66891}, {"kind": "stat", "label": "Residual deviance", "value": 95.7988}, {"kind": "stat", "label": "Pearson chi-square", "value": 82.2615}, {"kind": "stat", "label": "Dispersion (Pearson)", "value": 9.14017}, {"kind": "stat", "label": "Quasi-Poisson dispersion", "value": 9.14021}, {"kind": "coef", "term": "Dose", "estimate": 0.451193, "p": 0.129852}, {"kind": "coef", "term": "Age", "estimate": 0.027051, "p": 0.65321}], [{"kind": "coef", "term": "Dose", "estimate": 0.451193, "p": 4.65592e-07}, {"kind": "coef", "term": "Age", "estimate": 0.027051, "p": 0.16008}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t27_deming: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "deming"}}, {"run": {"table": 0, "analysis": "deming-regression", "params": {"y": "Y", "lambda": 1}}}, {"run": {"table": 0, "analysis": "deming-regression", "params": {"y": "Y", "lambda": 0.25}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Slope", "value": 0.976356}, {"kind": "stat", "label": "Slope 95% CI lower", "value": 0.888906}, {"kind": "stat", "label": "Slope 95% CI upper", "value": 1.06381}, {"kind": "stat", "label": "Y-intercept", "value": 0.25004}, {"kind": "stat", "label": "Intercept 95% CI lower", "value": -0.250066}, {"kind": "stat", "label": "Intercept 95% CI upper", "value": 0.750146}, {"kind": "stat", "label": "Lambda", "value": 1}, {"kind": "stat", "label": "OLS slope", "value": 0.968485}, {"kind": "stat", "label": "OLS Y-intercept", "value": 0.293333}, {"kind": "stat", "label": "Complete pairs", "value": 10}], [{"kind": "stat", "label": "Slope", "value": 0.981308}, {"kind": "stat", "label": "Slope 95% CI lower", "value": 0.892397}, {"kind": "stat", "label": "Slope 95% CI upper", "value": 1.07022}, {"kind": "stat", "label": "Y-intercept", "value": 0.222807}, {"kind": "stat", "label": "Intercept 95% CI lower", "value": -0.285302}, {"kind": "stat", "label": "Intercept 95% CI upper", "value": 0.730917}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_t27_deming):
  //   _, res = suite.run_analysis_sync(
  //                   pid, tid, "deming-regression", {"y": "Y", "lambda": 0})
  //   err = (res.get("result") or {}).get("error", "")
  //   assert "error variance ratio" in str(err), (
  //                   f"lambda=0 returned a result without the expected error: {res}")
  // lambda=0 is an error, not a silent default (job error or error result).
  let errText = "";
  try {
    const errOutcomes = await runNumericSteps(page, [
      { table: { fixture: "deming" } },
      { run: { table: 0, analysis: "deming-regression", params: { y: "Y", lambda: 0 } } },
    ], FIXTURES);
    errText = String(errOutcomes[0].error ?? "");
  } catch (err) {
    errText = err instanceof Error ? err.message : String(err);
  }
  expect(errText).toContain("error variance ratio");
});

test("num_t28_nested: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "nested2"}}, {"run": {"table": 0, "analysis": "nested-t-test", "params": {}}}, {"table": {"fixture": "nested3"}}, {"run": {"table": 1, "analysis": "nested-anova", "params": {"posthoc": "none"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "t", "value": 6.26099}, {"kind": "stat", "label": "df", "value": 4}, {"kind": "p", "label": "P value", "value": 0.00331976}, {"kind": "stat", "label": "Mean (Control)", "value": 11.6667}, {"kind": "stat", "label": "Mean (Treated)", "value": 16.3333}, {"kind": "stat", "label": "Difference of means", "value": 4.66667}, {"kind": "stat", "label": "95% CI lower", "value": 2.59723}, {"kind": "stat", "label": "95% CI upper", "value": 6.73611}, {"kind": "stat", "label": "Subcolumns (Control)", "value": 3}, {"kind": "stat", "label": "Subcolumns (Treated)", "value": 3}], [{"kind": "stat", "label": "F", "value": 60.7778}, {"kind": "stat", "label": "DFn", "value": 2}, {"kind": "stat", "label": "DFd", "value": 6}, {"kind": "p", "label": "P value", "value": 0.000104077}, {"kind": "stat", "label": "SS between groups", "value": 121.556}, {"kind": "stat", "label": "SS within groups", "value": 6}, {"kind": "stat", "label": "Grand mean", "value": 16.2222}, {"kind": "group", "name": "Control", "mean": 11.6667, "n": 3}, {"kind": "group", "name": "Treated", "mean": 16.3333, "n": 3}, {"kind": "group", "name": "High", "mean": 20.6667, "n": 3}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_s2_1_nested_reml_singular: Prism 11.2 seq963b REML pooling parity", async ({ page }) => {
  const localFixtures: Record<string, NumericStepInput> = {
    seq963bNestedT: {
      fixture: "seq963bNestedT",
      type: "nested",
      columns: [
        "Title",
        "Control:S1:R1", "Control:S2:R1", "Control:S3:R1",
        "Treated:S1:R1", "Treated:S2:R1", "Treated:S3:R1",
      ],
      rows: [
        ["Exp1", "10", "11", "9", "13", "14", "12"],
        ["Exp2", "15", "16", "14", "20", "21", "19"],
        ["Exp3", "18", "17", "19", "27", "28", "26"],
        ["Exp4", "12", "13", "11", "17", "18", "16"],
      ],
    },
    seq963bNestedAnova: {
      fixture: "seq963bNestedAnova",
      type: "nested",
      columns: [
        "Title",
        "Control:S1:R1", "Control:S2:R1", "Control:S3:R1",
        "Low:S1:R1", "Low:S2:R1", "Low:S3:R1",
        "High:S1:R1", "High:S2:R1", "High:S3:R1",
      ],
      rows: [
        ["Exp1", "10", "11", "9", "13", "14", "12", "20", "21", "19"],
        ["Exp2", "15", "16", "14", "18", "19", "17", "26", "27", "25"],
        ["Exp3", "12", "13", "11", "16", "17", "15", "23", "24", "22"],
        ["Exp4", "14", "15", "13", "19", "20", "18", "28", "29", "27"],
      ],
    },
  };
  const steps: NumericStep[] = [
    { table: { fixture: "seq963bNestedT" } },
    { run: { table: 0, analysis: "nested-t-test", params: {} } },
    { table: { fixture: "seq963bNestedAnova" } },
    { run: { table: 1, analysis: "nested-anova", params: { posthoc: "sidak" } } },
  ];
  const checks: NumericCheck[][] = [
    [
      { kind: "stat", label: "t", value: 3.01076 },
      { kind: "stat", label: "df", value: 4 },
      { kind: "p", label: "P value", value: 0.0395206 },
      { kind: "stat", label: "Difference of means", value: 5.5 },
      { kind: "stat", label: "95% CI lower", value: 0.428048 },
      { kind: "stat", label: "95% CI upper", value: 10.572 },
      { kind: "stat", label: "SD (subcolumns)", value: 0 },
    ],
    [
      { kind: "stat", label: "F", value: 56.4006 },
      { kind: "stat", label: "DFn", value: 2 },
      { kind: "stat", label: "DFd", value: 6 },
      { kind: "p", label: "P value", value: 0.000128822 },
      { kind: "stat", label: "SD (subcolumns)", value: 0 },
      { kind: "comp", g1: "Control", g2: "Low", diff: -3.75, p: 0.0431 },
    ],
  ];
  const outcomes = await runNumericSteps(page, steps, localFixtures);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t29_spline: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "doseLog"}}, {"run": {"table": 0, "analysis": "spline-lowess", "params": {"y": "Response", "method": "lowess", "f": 0.6666666666666666}}}, {"run": {"table": 0, "analysis": "spline-lowess", "params": {"y": "Response", "method": "spline", "f": 0.6666666666666666, "spar": 0.5}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Span (f)", "value": 0.666667}, {"kind": "stat", "label": "Residual sum of squares", "value": 161.778}, {"kind": "stat", "label": "Complete pairs", "value": 10}], [{"kind": "stat", "label": "Smoothing parameter (spar)", "value": 0.5}, {"kind": "stat", "label": "Effective degrees of freedom", "value": 3.71934}, {"kind": "stat", "label": "Residual sum of squares", "value": 257.449}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_t29_spline):
  //   fitted = {p["x"]: p["y"] for p in r.get("fitted", [])}
  //   assert _close(fitted[-3], -1.00968, rel=1e-4), f"lowess x=-3: {fitted}"
  //   assert _close(fitted[1.5], 101.21811, rel=1e-4), f"lowess x=1.5: {fitted}"
  //   fitted2 = {p["x"]: p["y"] for p in r2.get("fitted", [])}
  //   assert _close(fitted2[-3], -3.70164, rel=1e-4), f"spline x=-3: {fitted2}"
  //   assert _close(fitted2[1.5], 104.16977, rel=1e-4), f"spline x=1.5: {fitted2}"
  const fittedOf = (o: Outcome) => new Map(((o.fitted ?? []) as Array<Record<string, unknown>>).map((p) => [Number(p.x), Number(p.y)]));
  const fitted = fittedOf(outcomes[0]);
  expectClose(fitted.get(-3), -1.00968, "lowess x=-3", 1e-4);
  expectClose(fitted.get(1.5), 101.21811, "lowess x=1.5", 1e-4);
  const fitted2 = fittedOf(outcomes[1]);
  expectClose(fitted2.get(-3), -3.70164, "spline x=-3", 1e-4);
  expectClose(fitted2.get(1.5), 104.16977, "spline x=1.5", 1e-4);
});

test("num_t30_binding: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "bindTotal"}}, {"run": {"table": 0, "analysis": "binding-saturation", "params": {"model": "one-site-total"}}}, {"table": {"fixture": "bindTwoSite"}}, {"run": {"table": 1, "analysis": "binding-saturation", "params": {"model": "two-site-specific"}}}, {"table": {"fixture": "bindAssocThenDissoc"}}, {"run": {"table": 2, "analysis": "binding-kinetics", "params": {"model": "association-then-dissociation", "hotNM": 1, "time0": 10}}}];
  const checks: NumericCheck[][] = [[{"kind": "coef", "term": "Bmax", "estimate": 100}, {"kind": "coef", "term": "Kd", "estimate": 5}, {"kind": "coef", "term": "NS", "estimate": 0.5}, {"kind": "coef", "term": "Background", "estimate": 2}, {"kind": "stat", "label": "R squared", "value": 1}], [{"kind": "coef", "term": "BmaxHi", "estimate": 60}, {"kind": "coef", "term": "KdHi", "estimate": 1}, {"kind": "coef", "term": "BmaxLo", "estimate": 40}, {"kind": "coef", "term": "KdLo", "estimate": 20}, {"kind": "stat", "label": "R squared", "value": 1}], [{"kind": "stat", "label": "Kinetic Kd (nM)", "value": 1}, {"kind": "stat", "label": "Eq", "value": 50}, {"kind": "stat", "label": "R squared", "value": 1}, {"kind": "coef", "term": "Kon", "estimate": 100000000.0}, {"kind": "coef", "term": "Koff", "estimate": 0.1}, {"kind": "coef", "term": "Bmax", "estimate": 100}, {"kind": "coef", "term": "NS", "estimate": 0.5}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t31_enz_inhib: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "enzMixed"}}, {"run": {"table": 0, "analysis": "enzyme-inhibition", "params": {"model": "mixed", "inhibitorConcentrations": {"0 nM": 0, "5 nM": 5, "20 nM": 20}}}}, {"table": {"fixture": "enzMorrison"}}, {"run": {"table": 1, "analysis": "enzyme-inhibition", "params": {"model": "morrison", "enzymeConcentration": 5}}}];
  const checks: NumericCheck[][] = [[{"kind": "coef", "term": "Vmax", "estimate": 100}, {"kind": "coef", "term": "Km", "estimate": 10}, {"kind": "coef", "term": "Ki", "estimate": 5}, {"kind": "coef", "term": "Alpha", "estimate": 2}, {"kind": "stat", "label": "R squared", "value": 1}, {"kind": "stat", "label": "Degrees of freedom", "value": 17}, {"kind": "stat", "label": "N", "value": 21}], [{"kind": "coef", "term": "v0", "estimate": 100}, {"kind": "coef", "term": "Kiapp", "estimate": 2}, {"kind": "coef", "term": "Et", "estimate": 5}, {"kind": "stat", "label": "R squared", "value": 1}, {"kind": "stat", "label": "Degrees of freedom", "value": 5}, {"kind": "stat", "label": "N", "value": 7}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t32_dose_special: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "schild"}}, {"run": {"table": 0, "analysis": "dose-response-special", "params": {"model": "schild-slope-1", "antagonistConcentrations": {"0 M": 0, "1e-8 M": 1e-08, "1e-7 M": 1e-07}}}}, {"table": {"fixture": "ec50shift"}}, {"run": {"table": 1, "analysis": "dose-response-special", "params": {"model": "ec50-shift", "antagonistConcentrations": {"0 nM": 0, "10 nM": 10}, "bUnits": "nM"}}}, {"table": {"fixture": "operational"}}, {"run": {"table": 2, "analysis": "dose-response-special", "params": {"model": "operational-partial"}}}];
  const checks: NumericCheck[][] = [[{"kind": "coef", "term": "pA2", "estimate": 8}, {"kind": "stat", "label": "Kb (M)", "value": 1e-08}, {"kind": "stat", "label": "EC50 (control)", "value": 1e-06}, {"kind": "stat", "label": "Dose ratio (1e-8 M)", "value": 2}, {"kind": "stat", "label": "Dose ratio (1e-7 M)", "value": 11}, {"kind": "stat", "label": "R squared", "value": 1}, {"kind": "stat", "label": "Degrees of freedom", "value": 22}, {"kind": "stat", "label": "N", "value": 27}, {"kind": "coef", "term": "Top", "estimate": 100}, {"kind": "coef", "term": "LogEC50", "estimate": -6}, {"kind": "coef", "term": "HillSlope", "estimate": 1}], [{"kind": "stat", "label": "Dose ratio (10 nM)", "value": 10}, {"kind": "stat", "label": "R squared", "value": 1}, {"kind": "stat", "label": "Degrees of freedom", "value": 13}, {"kind": "stat", "label": "N", "value": 18}], [{"kind": "coef", "term": "Effectmax", "estimate": 100}, {"kind": "coef", "term": "LogEC50", "estimate": -7}, {"kind": "coef", "term": "n", "estimate": 1}, {"kind": "coef", "term": "logKA[Partial agonist]", "estimate": -6}, {"kind": "coef", "term": "logtau[Partial agonist]", "estimate": 0.5}, {"kind": "stat", "label": "R squared", "value": 1}, {"kind": "stat", "label": "Degrees of freedom", "value": 12}, {"kind": "stat", "label": "N", "value": 18}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_t32_dose_special):
  //   assert abs(_coef(r, "Bottom")["estimate"]) < 1e-7, "Schild Bottom ~0"
  //   assert abs(_coef(r3, "Basal")["estimate"]) < 1e-6, "operational Basal ~0"
  //   assert _close(10 ** _coef(r3, "logKA[Partial agonist]")["estimate"],
  //                         1e-06, rel=1e-6)
  //   assert _close(10 ** _coef(r3, "logtau[Partial agonist]")["estimate"],
  //                         3.16228, rel=1e-6)
  expect(Math.abs(Number(coefOf(outcomes[0], "Bottom").estimate))).toBeLessThan(1e-7);
  expect(Math.abs(Number(coefOf(outcomes[2], "Basal").estimate))).toBeLessThan(1e-6);
  expectClose(10 ** Number(coefOf(outcomes[2], "logKA[Partial agonist]").estimate), 1e-6, "10^logKA", 1e-6);
  expectClose(10 ** Number(coefOf(outcomes[2], "logtau[Partial agonist]").estimate), 3.16228, "10^logtau", 1e-6);
});

test("num_t33_trend_mcnemar: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "contingencyTrend"}}, {"run": {"table": 0, "analysis": "chi-square", "params": {"trendOrdered": true}}}, {"table": {"fixture": "mcnemarTable"}}, {"run": {"table": 1, "analysis": "mcnemar", "params": {}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Chi-square", "value": 17.28}, {"kind": "stat", "label": "df", "value": 3}, {"kind": "p", "label": "P value", "value": 0.000618945}, {"kind": "stat", "label": "Chi-square for trend", "value": 17.0667}, {"kind": "p", "label": "P value (test for trend)", "value": 3.60902e-05}, {"kind": "stat", "label": "Cram\u00e9r's V", "value": 0.464758}], [{"kind": "stat", "label": "McNemar's chi-square", "value": 3.0625}, {"kind": "p", "label": "P value (McNemar's test)", "value": 0.0801183}, {"kind": "p", "label": "P value (exact binomial)", "value": 0.0768127}, {"kind": "stat", "label": "Discordant pairs (b + c)", "value": 16}, {"kind": "stat", "label": "Odds ratio (paired, b/c)", "value": 3}, {"kind": "stat", "label": "Odds ratio (paired) 95% CI lower", "value": 0.909232}, {"kind": "stat", "label": "Odds ratio (paired) 95% CI upper", "value": 12.7623}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_t33_trend_mcnemar):
  //   assert "N = 80" in r.get("notes", ""), f"notes: {r.get('notes')!r}"
  expect(String(outcomes[0].notes ?? "")).toContain("N = 80");
});

test("num_t34_mixed: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "mixedBalanced"}}, {"run": {"table": 0, "analysis": "mixed-effects", "params": {"subjectId": "row", "randomStructure": "intercept", "fixedFactors": ["Treatment", "T"], "subjectFactor": {"name": "Treatment", "levels": ["Control", "Control", "Control", "Treated", "Treated", "Treated"]}}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "AIC", "value": 53.6558}, {"kind": "stat", "label": "BIC", "value": 59.5461}, {"kind": "stat", "label": "Log-likelihood", "value": -21.8279}, {"kind": "stat", "label": "REML criterion", "value": 43.6558}, {"kind": "stat", "label": "Observations used", "value": 24}, {"kind": "stat", "label": "Observations in table", "value": 24}, {"kind": "stat", "label": "Subjects (groups)", "value": 6}, {"kind": "stat", "label": "Residual DF", "value": 19}, {"kind": "coef", "term": "Intercept", "estimate": 10.1926, "p": 0.000469942}, {"kind": "coef", "term": "Treatment (Treated vs Control)", "estimate": 4.96561, "p": 0.0242159}, {"kind": "coef", "term": "T", "estimate": 1.49721, "p": 4.56882e-14}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_t34_mixed):
  //   vc = {(v["group"], v["component"]): v for v in r.get("varianceComponents", [])}
  //   assert _close(vc[("Subject", "Intercept")]["variance"], 2.9336, rel=1e-4)
  //   assert _close(vc[("Subject", "Intercept")]["sd"], 1.71277, rel=1e-4)
  //   assert _close(vc[("Residual", "Residual")]["variance"], 0.133705, rel=1e-4)
  //   assert _close(vc[("Residual", "Residual")]["sd"], 0.365657, rel=1e-4)
  //   assert r.get("equation") == "y ~ Treatment + T + (1 | subject)", (
  //               f"equation: {r.get('equation')!r}")
  const vc = new Map(((outcomes[0].varianceComponents ?? []) as Array<Record<string, unknown>>).map((v) => [`${String(v.group)}|${String(v.component)}`, v]));
  expectClose(vc.get("Subject|Intercept")?.variance, 2.9336, "Subject Intercept variance", 1e-4);
  expectClose(vc.get("Subject|Intercept")?.sd, 1.71277, "Subject Intercept sd", 1e-4);
  expectClose(vc.get("Residual|Residual")?.variance, 0.133705, "Residual variance", 1e-4);
  expectClose(vc.get("Residual|Residual")?.sd, 0.365657, "Residual sd", 1e-4);
  expect(outcomes[0].equation).toBe("y ~ Treatment + T + (1 | subject)");
});

test("num_t35_pca: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "pca"}}, {"run": {"table": 0, "analysis": "principal-component-analysis", "params": {"scale": "correlation"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Total variance", "value": 3}, {"kind": "stat", "label": "Number of components", "value": 3}, {"kind": "stat", "label": "Variance explained by PC1", "value": 0.974361}, {"kind": "stat", "label": "Variance explained by PC1+PC2", "value": 0.995777}, {"kind": "stat", "label": "Complete rows (n)", "value": 6}, {"kind": "stat", "label": "Variables (p)", "value": 3}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_t35_pca):
  //   pv = {v["component"]: v for v in r.get("pcaVariance", [])}
  //   assert _close(pv["PC1"]["eigenvalue"], 2.92308, rel=1e-6)
  //   assert _close(pv["PC1"]["proportion"], 0.974361, rel=1e-6)
  //   assert _close(pv["PC2"]["eigenvalue"], 0.0642492, rel=1e-6)
  //   assert _close(pv["PC3"]["eigenvalue"], 0.0126691, rel=1e-6)
  const pv = Object.fromEntries(((outcomes[0].pcaVariance ?? []) as Array<Record<string, unknown>>).map((v) => [String(v.component), v]));
  expectClose(pv["PC1"]["eigenvalue"], 2.92308, "PC1 eigenvalue", 1e-6);
  expectClose(pv["PC1"]["proportion"], 0.974361, "PC1 proportion", 1e-6);
  expectClose(pv["PC2"]["eigenvalue"], 0.0642492, "PC2 eigenvalue", 1e-6);
  expectClose(pv["PC3"]["eigenvalue"], 0.0126691, "PC3 eigenvalue", 1e-6);
});

test("num_t36_montecarlo_bounded: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "mcPower"}}, {"run": {"table": 0, "analysis": "monte-carlo", "params": {"targetAnalysis": "one-sample-t", "summaryStatistic": "P value", "repeats": 200, "seed": 42, "groupMeans": {"A": 0}, "groupSds": {"A": 1}, "hypotheticalValue": 0}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Repeats completed", "value": 200}, {"kind": "stat", "label": "Mean of P value", "value": 0.50652, "rel": 0.001}, {"kind": "stat", "label": "SD of P value", "value": 0.27569, "rel": 0.001}, {"kind": "stat", "label": "2.5th percentile", "value": 0.0436094, "rel": 0.001}, {"kind": "stat", "label": "97.5th percentile", "value": 0.994534, "rel": 0.001}, {"kind": "stat", "label": "Power (% P < 0.05)", "value": 3}, {"kind": "stat", "label": "Observed (real data)", "value": 1}, {"kind": "stat", "label": "Seed", "value": 42}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t38_grubbs: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "column"}}, {"run": {"table": 0, "analysis": "outliers", "params": {"method": "grubbs"}}}, {"table": {"fixture": "grubbsMasked"}}, {"run": {"table": 1, "analysis": "outliers", "params": {"method": "grubbs"}}}, {"table": {"fixture": "grubbsIterate"}}, {"run": {"table": 2, "analysis": "outliers", "params": {"method": "grubbs"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Total observations", "value": 25}, {"kind": "stat", "label": "Groups analyzed", "value": 4}, {"kind": "stat", "label": "Outliers detected", "value": 1}, {"kind": "stat", "label": "Outlier percentage (%)", "value": 4}, {"kind": "stat", "label": "Control \u2014 G", "value": 2.45792}, {"kind": "p", "label": "Control \u2014 P value", "value": 6.39177e-06}, {"kind": "stat", "label": "Low \u2014 G", "value": 1.6074}, {"kind": "p", "label": "Low \u2014 P value", "value": 0.52203}], [{"kind": "stat", "label": "Outliers detected", "value": 0}, {"kind": "stat", "label": "Masked \u2014 G", "value": 1.52873}, {"kind": "p", "label": "Masked \u2014 P value", "value": 0.677451}], [{"kind": "stat", "label": "Outliers detected", "value": 2}, {"kind": "stat", "label": "Values \u2014 G", "value": 2.06431}, {"kind": "p", "label": "Values \u2014 P value", "value": 0.0308782}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_t38_grubbs):
  //   notes = r3.get("notes", "")
  //   assert "45" in notes and "25" in notes, f"grubbs iterate notes: {notes!r}"
  const grubbsNotes = String(outcomes[2].notes ?? "");
  expect(grubbsNotes).toContain("45");
  expect(grubbsNotes).toContain("25");
});

test("num_t39_multicomp: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "column"}}, {"run": {"table": 0, "analysis": "anova", "params": {"posthoc": "sidak"}}}, {"run": {"table": 0, "analysis": "anova", "params": {"posthoc": "holm-sidak"}}}, {"run": {"table": 0, "analysis": "anova", "params": {"posthoc": "lsd"}}}, {"run": {"table": 0, "analysis": "kruskal-wallis", "params": {"posthoc": "dunn-sidak"}}}];
  const checks: NumericCheck[][] = [[{"kind": "comp", "g1": "High", "g2": "Sparse", "diff": 8.99167, "p": 0.00810935}], [{"kind": "comp", "g1": "High", "g2": "Sparse", "diff": 8.99167, "p": 0.00810935}], [{"kind": "comp", "g1": "High", "g2": "Sparse", "diff": 8.99167, "p": 0.00135615}], [{"kind": "comp", "g1": "High", "g2": "Sparse", "diff": 8.99167, "p": 0.000907586}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t40_nonlin_compare: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "doseLog"}}, {"run": {"table": 0, "analysis": "nonlinear-regression", "params": {"model": "sigmoidal-4pl-logx", "compareModel": "agonist-3pl-logx"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "F", "value": 2.01243}, {"kind": "stat", "label": "DFn", "value": 1}, {"kind": "stat", "label": "DFd", "value": 6}, {"kind": "p", "label": "P value", "value": 0.205807}, {"kind": "stat", "label": "AICc", "value": 3.80897}, {"kind": "stat", "label": "\u0394AICc (primary \u2212 comparison)", "value": 6.10765}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t41_km_gehan_cox: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "freireich"}}, {"run": {"table": 0, "analysis": "survival", "params": {"curveTest": "gehan", "correction": "holm"}}}, {"run": {"table": 0, "analysis": "cox", "params": {"reference": "6-MP"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Chi-square", "value": 13.4579}, {"kind": "stat", "label": "df", "value": 1}, {"kind": "p", "label": "P value", "value": 0.000243983}, {"kind": "stat", "label": "Hazard ratio (Mantel-Haenszel), 6-MP / Placebo", "value": 0.194319}, {"kind": "stat", "label": "Hazard ratio (log-rank), 6-MP / Placebo", "value": 0.239315}], [{"kind": "stat", "label": "Likelihood ratio chi-square", "value": 16.3517}, {"kind": "stat", "label": "df", "value": 1}, {"kind": "p", "label": "P value (likelihood ratio test)", "value": 5.26092e-05}, {"kind": "stat", "label": "Wald chi-square", "value": 14.53}, {"kind": "stat", "label": "Concordance", "value": 0.690042}, {"kind": "p", "label": "Proportional hazards test P", "value": 0.879813}, {"kind": "hr", "comparison": "Placebo vs. 6-MP", "ratio": 4.81687, "low": 2.14651, "high": 10.8093, "p": 0.000137754}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_t41_km_gehan_cox):
  //   mh_lo, lr_lo = _stats_all(r, "95% CI lower")
  //   mh_hi, lr_hi = _stats_all(r, "95% CI upper")
  //   assert _close(mh_lo, 0.0887613, rel=1e-4), f"MH CI low: {mh_lo}"
  //   assert _close(mh_hi, 0.425408, rel=1e-4), f"MH CI high: {mh_hi}"
  //   assert _close(lr_lo, 0.113467, rel=1e-4), f"LR CI low: {lr_lo}"
  //   assert _close(lr_hi, 0.504741, rel=1e-4), f"LR CI high: {lr_hi}"
  //   g = _surv_group(r, "6-MP")
  //   assert (g["subjects"], g["events"], g["median"]) == (21, 9, 23), f"6-MP: {g}"
  //   assert g["low"] == 13, f"6-MP low: {g}"
  //   g = _surv_group(r, "Placebo")
  //   assert (g["subjects"], g["events"], g["median"]) == (21, 21, 8), f"Placebo: {g}"
  //   assert (g["low"], g["high"]) == (4, 11), f"Placebo CI: {g}"
  const [mhLo, lrLo] = statsAll(outcomes[0], "95% CI lower");
  const [mhHi, lrHi] = statsAll(outcomes[0], "95% CI upper");
  expectClose(mhLo, 0.0887613, "MH CI low", 1e-4);
  expectClose(mhHi, 0.425408, "MH CI high", 1e-4);
  expectClose(lrLo, 0.113467, "LR CI low", 1e-4);
  expectClose(lrHi, 0.504741, "LR CI high", 1e-4);
  const g6 = survGroupOf(outcomes[0], "6-MP");
  expect([g6.subjects, g6.events, g6.median]).toEqual([21, 9, 23]);
  expect(g6.low).toBe(13);
  const gP = survGroupOf(outcomes[0], "Placebo");
  expect([gP.subjects, gP.events, gP.median]).toEqual([21, 21, 8]);
  expect([gP.low, gP.high]).toEqual([4, 11]);
});

test("num_t41_km_gehan: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "survival3"}}, {"run": {"table": 0, "analysis": "survival", "params": {"curveTest": "gehan", "correction": "fdr"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Chi-square", "value": 12.4219}, {"kind": "stat", "label": "df", "value": 2}, {"kind": "p", "label": "P value", "value": 0.00200735}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t42_binding_comp: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "competitionTwoSite"}}, {"run": {"table": 0, "analysis": "nonlinear-regression", "params": {"model": "two-site-competition-logx", "fitKi": true, "ligandConcentration": 1, "ligandKd": 0.5}}}, {"table": {"fixture": "competitionHomologous"}}, {"run": {"table": 1, "analysis": "nonlinear-regression", "params": {"model": "homologous-competition-logx", "ligandConcentration": 1}}}];
  const checks: NumericCheck[][] = [[{"kind": "fit", "label": "IC50 (high affinity)", "value": 0.01}, {"kind": "fit", "label": "Ki (high affinity)", "value": 0.00333333}, {"kind": "fit", "label": "IC50 (low affinity)", "value": 10}, {"kind": "fit", "label": "Ki (low affinity)", "value": 3.33333}, {"kind": "fit", "label": "R squared", "value": 1}], [{"kind": "fit", "label": "Kd", "value": 0.5}, {"kind": "fitRange", "label": "Kd", "lo": 0.49999999, "hi": 0.5}, {"kind": "fit", "label": "IC50", "value": 1.5}, {"kind": "fit", "label": "R squared", "value": 1}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t43_lines_poly: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "xy"}}, {"run": {"table": 0, "analysis": "nonlinear-regression", "params": {"y": "Y1", "model": "segmental-linear"}}}, {"run": {"table": 0, "analysis": "nonlinear-regression", "params": {"y": "Y1", "model": "quartic"}}}, {"run": {"table": 0, "analysis": "nonlinear-regression", "params": {"y": "Y1", "model": "quintic"}}}];
  const checks: NumericCheck[][] = [[{"kind": "fit", "label": "Breakpoint (X0)", "value": 2.99999}, {"kind": "fit", "label": "Slope below X0", "value": 1.95299}, {"kind": "fit", "label": "Slope above X0", "value": 2.04504}, {"kind": "fit", "label": "R squared", "value": 0.998595}], [{"kind": "fit", "label": "R squared", "value": 0.999041}], [{"kind": "fit", "label": "R squared", "value": 0.999246}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t44_kmeans: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "kmeans"}}, {"run": {"table": 0, "analysis": "k-means", "params": {"clusters": 2, "standardise": false}}}, {"run": {"table": 0, "analysis": "k-means", "params": {"clusters": 3, "standardise": true}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Total sum of squares", "value": 149.667}, {"kind": "stat", "label": "Within-cluster sum of squares", "value": 2.66667}, {"kind": "stat", "label": "Between-cluster sum of squares", "value": 147}, {"kind": "stat", "label": "Number of clusters (k)", "value": 2}, {"kind": "stat", "label": "Complete rows (n)", "value": 6}, {"kind": "stat", "label": "Variables (p)", "value": 2}], [{"kind": "stat", "label": "Total sum of squares", "value": 10}, {"kind": "stat", "label": "Within-cluster sum of squares", "value": 0.122494}, {"kind": "stat", "label": "Between-cluster sum of squares", "value": 9.87751}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_t44_kmeans):
  //   cl = {c["cluster"]: c for c in r.get("kmeansClusters", [])}
  //   assert _close(cl["Cluster 1"]["centre"][0], 1.33333, rel=1e-4), f"C1 x: {cl['Cluster 1']}"
  //   assert _close(cl["Cluster 1"]["centre"][1], 1.33333, rel=1e-4), f"C1 y: {cl['Cluster 1']}"
  //   assert cl["Cluster 1"]["n"] == 3, f"C1 n: {cl['Cluster 1']}"
  //   assert _close(cl["Cluster 1"]["withinSs"], 1.33333, rel=1e-4), f"C1 SS: {cl['Cluster 1']}"
  //   assert _close(cl["Cluster 2"]["centre"][0], 8.33333, rel=1e-4), f"C2 x: {cl['Cluster 2']}"
  //   assert cl["Cluster 2"]["n"] == 3, f"C2 n: {cl['Cluster 2']}"
  //   cl2 = {c["cluster"]: c for c in r2.get("kmeansClusters", [])}
  //   assert _close(cl2["Cluster 1"]["centre"][0], 1, rel=1e-4), f"k3 C1 x: {cl2['Cluster 1']}"
  //   assert _close(cl2["Cluster 1"]["centre"][1], 1.5, rel=1e-4), f"k3 C1 y: {cl2['Cluster 1']}"
  //   assert cl2["Cluster 1"]["n"] == 2, f"k3 C1 n: {cl2['Cluster 1']}"
  //   assert _close(cl2["Cluster 2"]["centre"][0], 2, rel=1e-4), f"k3 C2 x: {cl2['Cluster 2']}"
  //   assert _close(cl2["Cluster 2"]["centre"][1], 1, rel=1e-4), f"k3 C2 y: {cl2['Cluster 2']}"
  //   assert cl2["Cluster 2"]["n"] == 1, f"k3 C2 n: {cl2['Cluster 2']}"
  //   assert _close(cl2["Cluster 3"]["centre"][0], 8.33333, rel=1e-4), f"k3 C3 x: {cl2['Cluster 3']}"
  //   assert cl2["Cluster 3"]["n"] == 3, f"k3 C3 n: {cl2['Cluster 3']}"
  const cl = Object.fromEntries(((outcomes[0].kmeansClusters ?? []) as Array<Record<string, unknown>>).map((c) => [String(c.cluster), c]));
  const centre0 = (c: Record<string, unknown>) => c.centre as number[];
  expectClose(centre0(cl["Cluster 1"])[0], 1.33333, "C1 x", 1e-4);
  expectClose(centre0(cl["Cluster 1"])[1], 1.33333, "C1 y", 1e-4);
  expect(cl["Cluster 1"]["n"]).toBe(3);
  expectClose(cl["Cluster 1"]["withinSs"], 1.33333, "C1 SS", 1e-4);
  expectClose(centre0(cl["Cluster 2"])[0], 8.33333, "C2 x", 1e-4);
  expectClose(centre0(cl["Cluster 2"])[1], 8.33333, "C2 y", 1e-4);
  expect(cl["Cluster 2"]["n"]).toBe(3);
  const cl2 = Object.fromEntries(((outcomes[1].kmeansClusters ?? []) as Array<Record<string, unknown>>).map((c) => [String(c.cluster), c]));
  expectClose(centre0(cl2["Cluster 1"])[0], 1, "k3 C1 x", 1e-4);
  expectClose(centre0(cl2["Cluster 1"])[1], 1.5, "k3 C1 y", 1e-4);
  expect(cl2["Cluster 1"]["n"]).toBe(2);
  expectClose(centre0(cl2["Cluster 2"])[0], 2, "k3 C2 x", 1e-4);
  expectClose(centre0(cl2["Cluster 2"])[1], 1, "k3 C2 y", 1e-4);
  expect(cl2["Cluster 2"]["n"]).toBe(1);
  expectClose(centre0(cl2["Cluster 3"])[0], 8.33333, "k3 C3 x", 1e-4);
  expectClose(centre0(cl2["Cluster 3"])[1], 8.33333, "k3 C3 y", 1e-4);
  expect(cl2["Cluster 3"]["n"]).toBe(3);
});

test("num_t45_dose_3pl5pl: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "doseLog"}}, {"run": {"table": 0, "analysis": "nonlinear-regression", "params": {"model": "agonist-3pl-logx"}}}, {"run": {"table": 0, "analysis": "nonlinear-regression", "params": {"model": "asymmetric-5pl-logx"}}}, {"table": {"fixture": "doseTwo"}}, {"run": {"table": 1, "analysis": "nonlinear-regression", "params": {"y": "Control", "model": "agonist-3pl-logx", "compareWith": "Treated", "compare": "ec50"}}}, {"run": {"table": 1, "analysis": "nonlinear-regression", "params": {"y": "Control", "model": "sigmoidal-4pl-logx", "compareWith": "Treated", "compare": "ec50"}}}];
  const checks: NumericCheck[][] = [[{"kind": "fit", "label": "EC50", "value": 0.14403}, {"kind": "fit", "label": "Span", "value": 97.3726}, {"kind": "fit", "label": "R squared", "value": 0.999896}, {"kind": "fit", "label": "Sy.x", "value": 0.47874}, {"kind": "fit", "label": "Sum of squares", "value": 1.60435}, {"kind": "fit", "label": "Degrees of freedom", "value": 7}], [{"kind": "fit", "label": "EC50", "value": 0.144146}, {"kind": "fit", "label": "Span", "value": 97.9027}, {"kind": "fit", "label": "R squared", "value": 0.999925}, {"kind": "fit", "label": "Sy.x", "value": 0.483586}, {"kind": "fit", "label": "Sum of squares", "value": 1.16928}, {"kind": "fit", "label": "Degrees of freedom", "value": 5}, {"kind": "coef", "term": "Asymmetry (S)", "estimate": 1.052418, "low": 0.7295, "high": 1.5183}], [{"kind": "stat", "label": "F", "value": 1204.8}, {"kind": "stat", "label": "DFn", "value": 1}, {"kind": "stat", "label": "DFd", "value": 14}, {"kind": "p", "label": "P value", "value": 5.55496e-15}, {"kind": "fit", "label": "EC50", "value": 0.14403, "idx": 0}, {"kind": "fit", "label": "EC50", "value": 0.410591, "idx": 1}], [{"kind": "stat", "label": "F", "value": 2164.41}, {"kind": "stat", "label": "DFn", "value": 1}, {"kind": "stat", "label": "DFd", "value": 12}, {"kind": "p", "label": "P value", "value": 6.35307e-15}, {"kind": "fit", "label": "EC50", "value": 0.143886, "idx": 0}, {"kind": "fit", "label": "EC50", "value": 0.414509, "idx": 1}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t48_welch_anova: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "column"}}, {"run": {"table": 0, "analysis": "anova", "params": {"posthoc": "none", "equalSd": false}}}, {"run": {"table": 0, "analysis": "anova", "params": {"posthoc": "dunnett", "control": "Control"}}}, {"run": {"table": 0, "analysis": "anova", "params": {"posthoc": "games-howell", "equalSd": false}}}, {"run": {"table": 0, "analysis": "anova", "params": {"posthoc": "t3", "equalSd": false}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "F (Welch)", "value": 44.4576}, {"kind": "stat", "label": "DFn", "value": 3}, {"kind": "stat", "label": "DFd", "value": 9.65975}, {"kind": "p", "label": "P value", "value": 5.75784e-06}], [{"kind": "comp", "g1": "High", "g2": "Control", "diff": 5.27917, "p": 0.0458949}, {"kind": "comp", "g1": "Low", "g2": "Control", "diff": 0.505357, "p": 0.989122}], [{"kind": "comp", "g1": "Low", "g2": "High", "diff": -4.77381, "p": 3.84373e-05}, {"kind": "comp", "g1": "High", "g2": "Sparse", "diff": 8.99167, "p": 0.000111579}], [{"kind": "comp", "g1": "Low", "g2": "High", "diff": -4.77381, "p": 4.48724e-05}, {"kind": "comp", "g1": "High", "g2": "Sparse", "diff": 8.99167, "p": 0.000137005}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t49_gg: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "matched"}}, {"run": {"table": 0, "analysis": "rm-anova", "params": {"posthoc": "tukey", "sphericity": false}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "F", "value": 21.8473}, {"kind": "stat", "label": "DFn", "value": 1.01076}, {"kind": "stat", "label": "DFd", "value": 5.05382}, {"kind": "p", "label": "P value", "value": 0.00527405}, {"kind": "stat", "label": "R squared (eta squared)", "value": 0.68512}, {"kind": "stat", "label": "Geisser-Greenhouse epsilon", "value": 0.505382}, {"kind": "group", "name": "Day 0", "mean": 10.3833, "n": 6}, {"kind": "group", "name": "Day 7", "mean": 12.9333, "n": 6}, {"kind": "group", "name": "Day 14", "mean": 16.85, "n": 6}, {"kind": "comp", "g1": "Day 0", "g2": "Day 7", "diff": -2.55, "p": 0.00107587}, {"kind": "comp", "g1": "Day 0", "g2": "Day 14", "diff": -6.46667, "p": 0.0104571}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t50_twoway_norep: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "noReplicates"}}, {"run": {"table": 0, "analysis": "two-way-anova", "params": {"design": "ordinary", "posthoc": "none", "posthocTarget": "groups"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Group F", "value": 2.28571}, {"kind": "stat", "label": "Group DFn", "value": 1}, {"kind": "p", "label": "Group P value", "value": 0.269703}, {"kind": "stat", "label": "Row F", "value": 3}, {"kind": "stat", "label": "Row DFn", "value": 2}, {"kind": "p", "label": "Row P value", "value": 0.25}, {"kind": "stat", "label": "DFd (residual)", "value": 2}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t51_textbook_4pl: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "doseTextbook"}}, {"run": {"table": 0, "analysis": "nonlinear-regression", "params": {"model": "sigmoidal-4pl-logx"}}}];
  const checks: NumericCheck[][] = [[{"kind": "fit", "label": "EC50", "value": 0.999991}, {"kind": "fit", "label": "Span", "value": 102.702}, {"kind": "fit", "label": "R squared", "value": 0.999255}, {"kind": "fit", "label": "Sy.x", "value": 1.35597}, {"kind": "fit", "label": "Sum of squares", "value": 9.19327}, {"kind": "fit", "label": "Degrees of freedom", "value": 5}, {"kind": "fit", "label": "N", "value": 9}, {"kind": "coef", "term": "Bottom", "estimate": -1.35124}, {"kind": "coef", "term": "Top", "estimate": 101.3511}, {"kind": "coef", "term": "LogEC50", "estimate": -3.86e-06}, {"kind": "coef", "term": "Hill slope", "estimate": 0.77657}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});
