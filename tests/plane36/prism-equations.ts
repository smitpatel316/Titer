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
  const tokens = new Set((e.definition ?? "").match(/[A-Za-z][A-Za-z0-9_]*/g) ?? []);
  return !(e.parameters ?? []).every((param) => tokens.has(param));
});
check("definition mentions every parameter", badDefs.length === 0,
  badDefs.map((e) => e.name).join(", ") || "all present");


const byName = new Map(equations.map((e) => [e.name, e]));
const beta = byName.get("Beta growth then decay");
check("beta Te/Tm start distinct", !!beta && beta.initialValueRules!.Te.value !== beta.initialValueRules!.Tm.value,
  `Te=${JSON.stringify(beta?.initialValueRules?.Te)} Tm=${JSON.stringify(beta?.initialValueRules?.Tm)}`);
const logn = byName.get("Lognormal");
check("lognormal GeoSD does not start at 1*YMAX", !!logn && logn.initialValueRules!.GeoSD.value !== 1.0,
  `GeoSD=${JSON.stringify(logn?.initialValueRules?.GeoSD)}`);
if (failures) process.exit(1);
console.log(`plane36 prism-equations: ${MODELS.length} models OK`);
