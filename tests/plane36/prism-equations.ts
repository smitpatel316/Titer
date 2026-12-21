// Seq 289 remainder / ideation post-2.14.0: nonlinear models that already
// round-trip on .prism IMPORT must also WRITE — previously only 10 models
// had a PRISM_EQUATION entry and every other nonlinear analysis was named
// in analysesNotWritten and dropped from the exported file.
import JSZip from "jszip";
import { writePrism } from "../../src/lib/prism-write";

let failures = 0;
function check(name: string, ok: boolean, detail: string) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name} — ${detail}`);
  if (!ok) failures++;
}

const MODELS: [string, string][] = [
  ["cubic", "Third order polynomial (cubic)"],
  ["quartic", "Fourth order polynomial"],
  ["quintic", "Fifth order polynomial"],
  ["sextic", "Sixth order polynomial"],
  ["hyperbola", "Hyperbola (X is concentration)"],
  ["agonist-3pl-logx", "log(agonist) vs. response (three parameters)"],
  ["inhibitor-3pl-logx", "log(inhibitor) vs. response (three parameters)"],
  ["inhibitor-3pl-x", "[Inhibitor] vs. response (three parameters)"],
  ["asymmetric-5pl-logx", "Asymmetric Sigmoidal, 5PL, X is log(concentration)"],
  ["two-phase-decay", "Two phase decay"],
  ["three-phase-decay", "Three phase decay"],
  ["one-phase-association", "One phase association"],
  ["two-phase-association", "Two phase association"],
  ["exponential-growth", "Exponential growth equation"],
  ["logistic-growth", "Logistic growth"],
  ["gompertz-growth", "Gompertz growth"],
  ["michaelis-menten", "Michaelis-Menten"],
  ["allosteric-sigmoidal", "Allosteric sigmoidal"],
  ["substrate-inhibition", "Substrate inhibition"],
  ["pade-11", "Pade (1,1) approximant"],
  ["power-series", "Power series: Y=A*X^B + C*X^D"],
  ["exponential-plateau", "Exponential plateau"],
  ["beta-growth-decay", "Beta growth then decay"],
  ["sum-of-two-gaussians", "Sum of two Gaussians"],
  ["sum-of-two-lorentzians", "Sum of two Lorentzians"],
  ["lognormal", "Lognormal"],
  ["standard-sine-wave", "Standard sine wave"],
  ["agonist-3pl-x", "[Agonist] vs. response (three parameters)"],
  ["damped-sine-wave", "Damped sine wave"],
  ["sinc", "Sinc()"],
  ["line-through-origin", "Line through origin"],
  ["horizontal-line", "Horizontal line"],
  ["asymmetric-5pl-x", "Asymmetric Sigmoidal, 5PL, X is concentration"],
  ["biphasic-logx", "Biphasic, X is log(concentration)"],
  ["biphasic-x", "Biphasic, X is concentration"],
  ["bell-shaped-logx", "Bell-shaped, X is log(concentration)"],
  ["bell-shaped-x", "Bell-shaped, X is concentration"],
  ["absolute-ic50-logx", "Absolute IC50, X is log(concentration)"],
  ["absolute-ic50-x", "Absolute IC50, X is concentration"],
  ["line", "Line"],
  ["quadratic", "Second order polynomial (quadratic)"],
  ["gaussian", "Gaussian"],
  ["lorentzian", "Lorentzian"],
  ["agonist-3pl-normalized-logx", "log(agonist) vs. normalized response"],
  ["agonist-4pl-normalized-logx", "log(agonist) vs. normalized response -- Variable slope"],
  ["agonist-3pl-normalized-x", "[Agonist] vs. normalized response"],
  ["agonist-4pl-normalized-x", "[Agonist] vs. normalized response -- Variable slope"],
  ["inhibitor-3pl-normalized-logx", "log(inhibitor) vs. normalized response"],
  ["inhibitor-4pl-normalized-logx", "log(inhibitor) vs. normalized response -- Variable slope"],
  ["inhibitor-3pl-normalized-x", "[Inhibitor] vs. normalized response"],
  ["inhibitor-4pl-normalized-x", "[Inhibitor] vs. normalized response -- Variable slope"],
  ["lq-fraction-surviving", "Linear quadratic cell death (Y is fraction of cells surviving)"],
  ["lq-percent-surviving", "Linear quadratic survival (Y is percentage)"],
  ["lq-fraction-dead", "Linear quadratic cell death (Y is fraction of dead cells)"],
  ["lq-percent-dead", "Linear quadratic survival (Y is percentage cells dead)"],
  ["lq-count-alive", "Linear quadratic survival (Y is # alive cells)"],
  ["lq-count-dead", "Linear quadratic survival (Y is # dead cells)"],
  ["semilog-line", "Semilog line -- X is log, Y is linear"],
  ["semilog-y-log", "Semilog line -- X is linear,  Y is log"],
  ["log-log-line", "Log-log line -- X and Y both log"],
  ["exponential-growth-log", "Exponential growth with log(population)"],
  ["two-site-competition-logx", "Two site competition"],
];

const nodes: Record<string, unknown> = {
  t_xy: {
    id: "t_xy", type: "table", name: "XY", parentId: null, tableType: "xy",
    data: { columns: ["Title", "X", "Y"], rows: [["r1", "1", "2"], ["r2", "2", "4"], ["r3", "3", "9"]] },
  },
};
const childOrder: Record<string, string[]> = { t_xy: [] };
MODELS.forEach(([model], i) => {
  const id = `a_${i}`;
  nodes[id] = {
    id, type: "analysis", name: `Fit ${model}`, parentId: "t_xy",
    analysisType: "nonlinear-regression", analysisParams: { model },
  };
  childOrder.t_xy.push(id);
  childOrder[id] = [];
});

const written = await writePrism(
  { nodes, rootOrder: ["t_xy"], childOrder, activeNodeId: "t_xy" } as never,
  "2.15.0",
);
check("no nonlinear analysis dropped", written.report.analysesNotWritten.length === 0,
  written.report.analysesNotWritten.join("; ") || `${MODELS.length} models written`);

const zip = await JSZip.loadAsync(written.bytes);
const equations: { name?: string; definition?: string; parameters?: string[]; initialValueRules?: Record<string, { value: number; rule: string }> }[] = [];
for (const p of Object.keys(zip.files)) {
  if (!p.startsWith("analyses/") || !p.endsWith("/parameters.json") || zip.files[p].dir) continue;
  const params = JSON.parse(await zip.file(p)!.async("string")) as {
    content?: { model?: { equation?: (typeof equations)[number] } };
  };
  if (params.content?.model?.equation) equations.push(params.content.model.equation);
}
const names = new Set(equations.map((e) => e.name));
check("every equation name written", MODELS.every(([, n]) => names.has(n)),
  `${equations.length} equations; missing ${MODELS.filter(([, n]) => !names.has(n)).map(([, n]) => n).join(", ") || "none"}`);
const badRules = equations.filter(
  (e) => JSON.stringify(Object.keys(e.initialValueRules ?? {}).sort()) !== JSON.stringify([...(e.parameters ?? [])].sort()),
);
check("initialValueRules cover exactly the parameters", badRules.length === 0,
  badRules.map((e) => e.name).join(", ") || "all exact");
// Whole-token match (CodeRabbit #449): substring includes() would let the
// 5PL parameter S "match" inside HillSlope even if standalone S vanished.
const badDefs = equations.filter((e) => {
  const tokens = new Set((e.definition ?? "").match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []);
  return !(e.parameters ?? []).every((param) => tokens.has(param));
});
check("definition mentions every parameter", badDefs.length === 0,
  badDefs.map((e) => e.name).join(", ") || "all present");
// Reverse: no definition token may be an undeclared name (typo'd parameter
// or invented function). Allowlist is every non-parameter token observed
// across all PRISM_EQUATION definitions: variables X/Y, exp/log/log10/ln/sin,
// and the pi constant.
const ALLOWED_TOKENS = new Set(["X", "Y", "exp", "log", "log10", "ln", "pi", "sin"]);
const badTokens = equations.filter((e) => {
  const tokens = (e.definition ?? "").match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [];
  const params = new Set(e.parameters ?? []);
  return tokens.some((token) => !params.has(token) && !ALLOWED_TOKENS.has(token));
});
check("definition tokens are parameters or known functions/constants", badTokens.length === 0,
  badTokens.map((e) => e.name).join(", ") || "all accounted for");


const byName = new Map(equations.map((e) => [e.name, e]));
const beta = byName.get("Beta growth then decay");
check("beta Te/Tm start distinct", !!beta && beta.initialValueRules!.Te.value !== beta.initialValueRules!.Tm.value,
  `Te=${JSON.stringify(beta?.initialValueRules?.Te)} Tm=${JSON.stringify(beta?.initialValueRules?.Tm)}`);
const logn = byName.get("Lognormal");
check("lognormal GeoSD does not start at 1*YMAX", !!logn && logn.initialValueRules!.GeoSD.value !== 1.0,
  `GeoSD=${JSON.stringify(logn?.initialValueRules?.GeoSD)}`);
const biphasicLogx = byName.get("Biphasic, X is log(concentration)");
check("biphasic logx midpoints at X_AT_YMID, nH1/nH2 start distinct",
  !!biphasicLogx && biphasicLogx.initialValueRules!.LogEC50_1.rule === "X_AT_YMID" && biphasicLogx.initialValueRules!.LogEC50_2.rule === "X_AT_YMID" && biphasicLogx.initialValueRules!.nH1.value !== biphasicLogx.initialValueRules!.nH2.value,
  `LogEC50_1=${JSON.stringify(biphasicLogx?.initialValueRules?.LogEC50_1)} LogEC50_2=${JSON.stringify(biphasicLogx?.initialValueRules?.LogEC50_2)} nH1=${JSON.stringify(biphasicLogx?.initialValueRules?.nH1)} nH2=${JSON.stringify(biphasicLogx?.initialValueRules?.nH2)}`);
const biphasicX = byName.get("Biphasic, X is concentration");
check("biphasic x midpoints at X_AT_YMID, nH1/nH2 start distinct",
  !!biphasicX && biphasicX.initialValueRules!.EC50_1.rule === "X_AT_YMID" && biphasicX.initialValueRules!.EC50_2.rule === "X_AT_YMID" && biphasicX.initialValueRules!.nH1.value !== biphasicX.initialValueRules!.nH2.value,
  `EC50_1=${JSON.stringify(biphasicX?.initialValueRules?.EC50_1)} EC50_2=${JSON.stringify(biphasicX?.initialValueRules?.EC50_2)} nH1=${JSON.stringify(biphasicX?.initialValueRules?.nH1)} nH2=${JSON.stringify(biphasicX?.initialValueRules?.nH2)}`);
const bellLogx = byName.get("Bell-shaped, X is log(concentration)");
check("bell-shaped logx Dip/Plateau/midpoint rules, nH1/nH2 start distinct",
  !!bellLogx && bellLogx.initialValueRules!.Dip.rule === "*YMIN" && bellLogx.initialValueRules!.Plateau1.rule === "*YMAX" && bellLogx.initialValueRules!.Plateau2.rule === "*YMAX" && bellLogx.initialValueRules!.LogEC50_1.rule === "X_AT_YMID" && bellLogx.initialValueRules!.LogEC50_2.rule === "X_AT_YMID" && bellLogx.initialValueRules!.nH1.value !== bellLogx.initialValueRules!.nH2.value,
  `Dip=${JSON.stringify(bellLogx?.initialValueRules?.Dip)} Plateau1=${JSON.stringify(bellLogx?.initialValueRules?.Plateau1)} Plateau2=${JSON.stringify(bellLogx?.initialValueRules?.Plateau2)} LogEC50_1=${JSON.stringify(bellLogx?.initialValueRules?.LogEC50_1)} LogEC50_2=${JSON.stringify(bellLogx?.initialValueRules?.LogEC50_2)} nH1=${JSON.stringify(bellLogx?.initialValueRules?.nH1)} nH2=${JSON.stringify(bellLogx?.initialValueRules?.nH2)}`);
const bellX = byName.get("Bell-shaped, X is concentration");
check("bell-shaped x Dip/Plateau/midpoint rules, nH1/nH2 start distinct",
  !!bellX && bellX.initialValueRules!.Dip.rule === "*YMIN" && bellX.initialValueRules!.Plateau1.rule === "*YMAX" && bellX.initialValueRules!.Plateau2.rule === "*YMAX" && bellX.initialValueRules!.EC50_1.rule === "X_AT_YMID" && bellX.initialValueRules!.EC50_2.rule === "X_AT_YMID" && bellX.initialValueRules!.nH1.value !== bellX.initialValueRules!.nH2.value,
  `Dip=${JSON.stringify(bellX?.initialValueRules?.Dip)} Plateau1=${JSON.stringify(bellX?.initialValueRules?.Plateau1)} Plateau2=${JSON.stringify(bellX?.initialValueRules?.Plateau2)} EC50_1=${JSON.stringify(bellX?.initialValueRules?.EC50_1)} EC50_2=${JSON.stringify(bellX?.initialValueRules?.EC50_2)} nH1=${JSON.stringify(bellX?.initialValueRules?.nH1)} nH2=${JSON.stringify(bellX?.initialValueRules?.nH2)}`);
const absoluteLogx = byName.get("Absolute IC50, X is log(concentration)");
check("absolute IC50 logx HillSlope sign follows the data",
  !!absoluteLogx && absoluteLogx.initialValueRules!.HillSlope.rule === "SIGN(YatXMax - YatXMin)",
  `HillSlope=${JSON.stringify(absoluteLogx?.initialValueRules?.HillSlope)}`);
const absoluteX = byName.get("Absolute IC50, X is concentration");
check("absolute IC50 x HillSlope sign follows the data",
  !!absoluteX && absoluteX.initialValueRules!.HillSlope.rule === "SIGN(YatXMax - YatXMin)",
  `HillSlope=${JSON.stringify(absoluteX?.initialValueRules?.HillSlope)}`);
const asymmetricX = byName.get("Asymmetric Sigmoidal, 5PL, X is concentration");
check("asymmetric 5PL x HillSlope sign follows the data",
  !!asymmetricX && asymmetricX.initialValueRules!.HillSlope.rule === "SIGN(YatXMax - YatXMin)",
  `HillSlope=${JSON.stringify(asymmetricX?.initialValueRules?.HillSlope)}`);
const asymmetricLogx = byName.get("Asymmetric Sigmoidal, 5PL, X is log(concentration)");
check("asymmetric 5PL logx HillSlope sign follows the data",
  !!asymmetricLogx && asymmetricLogx.initialValueRules!.HillSlope.rule === "SIGN(YatXMax - YatXMin)",
  `HillSlope=${JSON.stringify(asymmetricLogx?.initialValueRules?.HillSlope)}`);
const normalizedSlopes: [string, string][] = [
  ["log(agonist) vs. normalized response -- Variable slope", "SIGN(YatXMax - YatXMin)"],
  ["[Agonist] vs. normalized response -- Variable slope", "SIGN(YatXMax - YatXMin)"],
  ["log(inhibitor) vs. normalized response -- Variable slope", "SIGN(YatXMin - YatXMax)"],
  ["[Inhibitor] vs. normalized response -- Variable slope", "SIGN(YatXMin - YatXMax)"],
];
for (const [name, rule] of normalizedSlopes) {
  const eq = byName.get(name);
  check(`${name} HillSlope starts at unit magnitude, not YMAX`,
    !!eq && eq.initialValueRules!.HillSlope.value === 1.0 && eq.initialValueRules!.HillSlope.rule === rule,
    `HillSlope=${JSON.stringify(eq?.initialValueRules?.HillSlope)}`);
}
const midpointRules: [string, string][] = [
  ["Hyperbola (X is concentration)", "Kd"],
  ["Michaelis-Menten", "Km"],
  ["Allosteric sigmoidal", "Khalf"],
  ["Substrate inhibition", "Km"],
];
for (const [name, param] of midpointRules) {
  const eq = byName.get(name);
  check(`${name} ${param} starts at X_AT_YMID, not YMAX`,
    !!eq && eq.initialValueRules![param].rule === "X_AT_YMID",
    `${param}=${JSON.stringify(eq?.initialValueRules?.[param])}`);
}
// Sweep 154: every EC50/IC50/LogEC50/LogIC50 midpoint parameter starts
// at X_AT_YMID (the sigmoidal-4pl precedent), never a Y-scaled value.
const doseMidpoints: [string, string[]][] = [
  ["log(agonist) vs. response (three parameters)", ["LogEC50"]],
  ["log(inhibitor) vs. response (three parameters)", ["LogIC50"]],
  ["[Inhibitor] vs. response (three parameters)", ["IC50"]],
  ["Asymmetric Sigmoidal, 5PL, X is log(concentration)", ["LogEC50"]],
  ["[Agonist] vs. response (three parameters)", ["EC50"]],
  ["Asymmetric Sigmoidal, 5PL, X is concentration", ["EC50"]],
  ["Biphasic, X is log(concentration)", ["LogEC50_1", "LogEC50_2"]],
  ["Biphasic, X is concentration", ["EC50_1", "EC50_2"]],
  ["Bell-shaped, X is log(concentration)", ["LogEC50_1", "LogEC50_2"]],
  ["Bell-shaped, X is concentration", ["EC50_1", "EC50_2"]],
  ["Absolute IC50, X is log(concentration)", ["LogEC50"]],
  ["Absolute IC50, X is concentration", ["EC50"]],
  ["log(agonist) vs. normalized response", ["LogEC50"]],
  ["log(agonist) vs. normalized response -- Variable slope", ["LogEC50"]],
  ["[Agonist] vs. normalized response", ["EC50"]],
  ["[Agonist] vs. normalized response -- Variable slope", ["EC50"]],
  ["log(inhibitor) vs. normalized response", ["LogIC50"]],
  ["log(inhibitor) vs. normalized response -- Variable slope", ["LogIC50"]],
  ["[Inhibitor] vs. normalized response", ["IC50"]],
  ["[Inhibitor] vs. normalized response -- Variable slope", ["IC50"]],
  ["Two site competition", ["LogIC50Hi", "LogIC50Lo"]],
];
for (const [name, params] of doseMidpoints) {
  const eq = byName.get(name);
  for (const param of params) {
    check(`${name} ${param} starts at X_AT_YMID, not YMAX`,
      !!eq && eq.initialValueRules![param].rule === "X_AT_YMID",
      `${param}=${JSON.stringify(eq?.initialValueRules?.[param])}`);
  }
}
// Sweep 155: two-site phases must not start identical (FractionHi
// unidentifiable, biphasic precedent); LQ A/B multipliers are
// per-variant so starts match modelSpec (0.1/0.01) at nominal YMAX;
// log-Y Intercept/Slope start at unit SIGN, never exp(YMAX).
const twoSite = byName.get("Two site competition");
check("two site midpoints start distinct at X_AT_YMID",
  !!twoSite && twoSite.initialValueRules!.LogIC50Hi.rule === "X_AT_YMID" && twoSite.initialValueRules!.LogIC50Lo.rule === "X_AT_YMID" && twoSite.initialValueRules!.LogIC50Hi.value !== twoSite.initialValueRules!.LogIC50Lo.value,
  `LogIC50Hi=${JSON.stringify(twoSite?.initialValueRules?.LogIC50Hi)} LogIC50Lo=${JSON.stringify(twoSite?.initialValueRules?.LogIC50Lo)}`);
const lqMultipliers: [string, number, number][] = [
  ["Linear quadratic cell death (Y is fraction of cells surviving)", 0.1, 0.01],
  ["Linear quadratic survival (Y is percentage)", 0.001, 0.0001],
  ["Linear quadratic cell death (Y is fraction of dead cells)", 0.1, 0.01],
  ["Linear quadratic survival (Y is percentage cells dead)", 0.001, 0.0001],
  ["Linear quadratic survival (Y is # alive cells)", 0.0001, 0.00001],
  ["Linear quadratic survival (Y is # dead cells)", 0.0001, 0.00001],
];
for (const [name, a, b] of lqMultipliers) {
  const eq = byName.get(name);
  check(`${name} A/B multipliers match its Y scale`,
    !!eq && eq.initialValueRules!.A.value === a && eq.initialValueRules!.B.value === b,
    `A=${JSON.stringify(eq?.initialValueRules?.A)} B=${JSON.stringify(eq?.initialValueRules?.B)}`);
}
for (const name of ["Semilog line -- X is linear,  Y is log", "Log-log line -- X and Y both log", "Exponential growth with log(population)"]) {
  const eq = byName.get(name);
  check(`${name} Intercept/Slope start at unit SIGN, not YMAX`,
    !!eq && eq.initialValueRules!.Intercept.rule === "SIGN(YatXMax - YatXMin)" && eq.initialValueRules!.Slope.rule === "SIGN(YatXMax - YatXMin)",
    `Intercept=${JSON.stringify(eq?.initialValueRules?.Intercept)} Slope=${JSON.stringify(eq?.initialValueRules?.Slope)}`);
}
const semilogLine = byName.get("Semilog line -- X is log, Y is linear");
check("semilog line definition uses ln(X), not log(X)",
  !!semilogLine && (semilogLine.definition ?? "").includes("ln(X)") && !(semilogLine.definition ?? "").includes("log(X)"),
  `definition=${semilogLine?.definition}`);
const allosteric = byName.get("Allosteric sigmoidal");
check("allosteric HillSlope starts at unit magnitude, not YMAX",
  !!allosteric && allosteric.initialValueRules!.HillSlope.rule === "SIGN(YatXMax - YatXMin)",
  `HillSlope=${JSON.stringify(allosteric?.initialValueRules?.HillSlope)}`);
// Sweep 155: paired phases must not start identical (unidentifiable spans/
// fractions at a symmetric start) — second-phase rate/center/midpoint
// multipliers differ from the first (nH2/Te precedent).
for (const [name, p1, p2] of [
  ["Two phase decay", "K1", "K2"],
  ["Three phase decay", "K1", "K3"],
  ["Two phase association", "K1", "K2"],
  ["Sum of two Gaussians", "Mean1", "Mean2"],
  ["Sum of two Lorentzians", "Center1", "Center2"],
  ["Biphasic, X is log(concentration)", "LogEC50_1", "LogEC50_2"],
  ["Biphasic, X is concentration", "EC50_1", "EC50_2"],
  ["Bell-shaped, X is log(concentration)", "LogEC50_1", "LogEC50_2"],
  ["Bell-shaped, X is concentration", "EC50_1", "EC50_2"],
  ["Two site competition", "LogIC50Hi", "LogIC50Lo"],
] as const) {
  const eq = byName.get(name);
  check(`sweep155 ${name} ${p1}/${p2} starts distinct`,
    !!eq && eq.initialValueRules![p1].value !== eq.initialValueRules![p2].value,
    eq ? `${p1}=${eq.initialValueRules![p1].value} ${p2}=${eq.initialValueRules![p2].value}` : "missing");
}
// Sweep 156: log-x phase ordering — LogEC50_1 starts below LogEC50_2 at
// negative midpoints (1.1x more negative than 0.9x), never inverted 2.0x.
for (const name of ["Biphasic, X is log(concentration)", "Bell-shaped, X is log(concentration)"]) {
  const eq = byName.get(name);
  check(`sweep156 ${name} LogEC50_1/LogEC50_2 ordered 1.1/0.9`,
    !!eq && eq.initialValueRules!.LogEC50_1.value === 1.1 && eq.initialValueRules!.LogEC50_2.value === 0.9,
    eq ? `LogEC50_1=${eq.initialValueRules!.LogEC50_1.value} LogEC50_2=${eq.initialValueRules!.LogEC50_2.value}` : "missing");
}
// Sweep 157: the 1.1/0.9 ordering above assumes a NEGATIVE midpoint
// (the usual molar-scale log-concentration, e.g. X_AT_YMID = -8:
// 1.1x = -8.8 starts below 0.9x = -7.2). At X_AT_YMID = 0 both starts
// are 0 (identical phases); at a positive midpoint (+2: 2.2 vs 1.8)
// they invert. No multiplier pair orders both signs — pin the sign
// assumption explicitly so the multipliers are never read as a
// sign-independent ordering guarantee (two-site Hi/Lo included).
for (const [name, p1, p2] of [
  ["Biphasic, X is log(concentration)", "LogEC50_1", "LogEC50_2"],
  ["Bell-shaped, X is log(concentration)", "LogEC50_1", "LogEC50_2"],
  ["Two site competition", "LogIC50Hi", "LogIC50Lo"],
] as const) {
  const eq = byName.get(name);
  const m1 = eq?.initialValueRules![p1].value;
  const m2 = eq?.initialValueRules![p2].value;
  check(`sweep157 ${name} ${p1}/${p2} ordered only at negative midpoints (sign assumption)`,
    !!eq && m1 !== undefined && m2 !== undefined &&
      m1 * -8 < m2 * -8 && m1 * 0 === m2 * 0 && m1 * 2 > m2 * 2,
    eq ? `${p1}=${m1} ${p2}=${m2} at X_AT_YMID -8/0/+2` : "missing");
}
if (failures) process.exit(1);
console.log(`plane36 prism-equations: ${MODELS.length} models OK`);
