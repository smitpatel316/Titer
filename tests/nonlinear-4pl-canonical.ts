/// <reference types="node" />
// Variable-slope 4PL canonical orientation (Dec 25, 2026).
//
// The raw-concentration 4PL (sigmoidal-4pl-x) routinely landed on
// the swapped parameterisation: a rising curve with truth
// Bottom 0.05 / Top 2.5 / EC50 3 / HillSlope +1.1 reported
// Bottom 2.5 / Top 0.05 / HillSlope −1.1 — the identical curve, but
// backwards against Prism's convention (Bottom = lower plateau,
// Top = upper, Hill slope sign = direction). The log-X twin landed
// correctly. canonicalizeSigmoidFit refits warm-started from the
// swapped coefficients (port optimizer) when Bottom > Top.
//
// Oracles are the generating values, not Titer's own output.
// Run: node --import tsx tests/nonlinear-4pl-canonical.ts
import { runAnalysis } from "../src/stats";
import { startR } from "../src/stats/webr";
import { fileURLToPath } from "node:url";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) { pass++; console.log(`ok   ${name}`); }
  else { fail++; console.log(`FAIL ${name} ${detail}`); }
};
const near = (name: string, got: number | null | undefined, want: number, tol = 1e-6) =>
  check(name, got != null && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `(got ${got}, want ${want})`);

await startR(fileURLToPath(new URL("../node_modules/webr/dist/", import.meta.url)));

const B = 0.05, T = 2.5, EC = 3, H = 1.1;
const conc = [0, 0.1, 0.3, 1, 3, 10, 30, 100, 300, 1000];
const resp = (x: number, h = H) => (x <= 0 ? (h > 0 ? B : T) : B + (T - B) / (1 + Math.pow(EC / x, h)));
const mk = (xs: number[], ys: number[]) => ({
  columns: ["Title", "X", "Y1"],
  rows: xs.map((x, i) => ["", String(x), String(ys[i])]),
});

async function fit(model: string, xs: number[], ys: number[]) {
  const o = await runAnalysis("nonlinear-regression", mk(xs, ys) as never, { y: "Y1", model } as never);
  if ("error" in o) throw new Error(`${model} fit failed: ${o.error}`);
  const coef = (term: string) => o.coefficients?.find((c) => c.term === term)?.estimate;
  return { Bottom: coef("Bottom"), Top: coef("Top"), Hill: coef("Hill slope"), EC50: coef("EC50"), LogEC50: coef("LogEC50") };
}

// Rising raw-X: the reproduced bug (was Bottom 2.5 / Top 0.05 / Hill −1.1).
{
  const f = await fit("sigmoidal-4pl-x", conc, conc.map((x) => resp(x)));
  near("rising 4pl-x Bottom = lower plateau", f.Bottom, B);
  near("rising 4pl-x Top = upper plateau", f.Top, T);
  near("rising 4pl-x EC50", f.EC50, EC);
  near("rising 4pl-x Hill slope positive", f.Hill, H);
}
// Falling raw-X: Bottom still lower, Hill negative (was swapped too).
{
  const f = await fit("sigmoidal-4pl-x", conc, conc.map((x) => resp(x, -H)));
  near("falling 4pl-x Bottom = lower plateau", f.Bottom, B);
  near("falling 4pl-x Top = upper plateau", f.Top, T);
  near("falling 4pl-x EC50", f.EC50, EC);
  near("falling 4pl-x Hill slope negative", f.Hill, -H);
}
// Log-X twins keep their already-correct orientation.
{
  const lx = [-3, -2, -1, -0.5, 0, 0.5, 1, 2, 3];
  const logResp = (x: number, h: number) => B + (T - B) / (1 + Math.pow(10, (Math.log10(EC) - x) * h));
  const rising = await fit("sigmoidal-4pl-logx", lx, lx.map((x) => logResp(x, H)));
  near("rising 4pl-logx Bottom", rising.Bottom, B);
  near("rising 4pl-logx Top", rising.Top, T);
  near("rising 4pl-logx Hill slope positive", rising.Hill, H);
  const falling = await fit("sigmoidal-4pl-logx", lx, lx.map((x) => logResp(x, -H)));
  near("falling 4pl-logx Bottom", falling.Bottom, B);
  near("falling 4pl-logx Top", falling.Top, T);
  near("falling 4pl-logx Hill slope negative", falling.Hill, -H);
}
// Noisy rising data: orientation holds and values stay near truth.
{
  const ys = conc.map((x, i) => resp(x) * (1 + ((i * 37) % 5 - 2) * 0.02));
  const f = await fit("sigmoidal-4pl-x", conc, ys);
  check("noisy rising Bottom < Top", (f.Bottom ?? 0) < (f.Top ?? 0), JSON.stringify(f));
  check("noisy rising Hill slope positive", (f.Hill ?? 0) > 0, JSON.stringify(f));
  near("noisy rising EC50 near truth", f.EC50, EC, 0.15);
}

// Sweep 173 A15: robust (IRLS) refits re-canonicalise — a rising 4PL
// fitted robustly keeps Bottom < Top and a positive Hill slope.
{
  const ys = conc.map((x, i) => resp(x) * (1 + ((i * 37) % 5 - 2) * 0.02));
  const o = await runAnalysis(
    "nonlinear-regression",
    mk(conc, ys) as never,
    { y: "Y1", model: "sigmoidal-4pl-x", fitMethod: "robust" } as never,
  );
  if ("error" in o) throw new Error(`robust 4pl-x fit failed: ${o.error}`);
  const coef = (term: string) => o.coefficients?.find((c) => c.term === term)?.estimate;
  check("sweep173 robust rising Bottom < Top", (coef("Bottom") ?? 0) < (coef("Top") ?? 0), JSON.stringify(o.coefficients));
  check("sweep173 robust rising Hill slope positive", (coef("Hill slope") ?? 0) > 0, JSON.stringify(o.coefficients));
  // Tukey IRLS optimum on this noise pattern is EC50 3.495 (independent IRLS verified).
  near("sweep173 robust rising EC50 near truth", coef("EC50"), EC, 0.2);
}

console.log(`\nnonlinear-4pl-canonical: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
