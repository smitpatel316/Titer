/// <reference types="node" />
// Roadmap S2-11 unit tests: Michaelis-Menten & Hill kinetics, AICc model choice, kcat.
import { ok, strictEqual } from "node:assert/strict";
import { analyzeEnzymeKinetics } from "../src/stats/xy/enzyme-kinetics-summary";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const close = (a: number, b: number, tol: number, label: string) => {
  ok(Math.abs(a - b) <= tol, `${label}: got ${a}, expected ${b}`);
};

check("recovers exact Michaelis-Menten parameters, kcat, and prefers MM by AICc", () => {
  const sVals = [0, 2, 5, 10, 15, 30, 60, 120];
  const pts = sVals.map((s) => ({ substrate: s, velocity: s === 0 ? 0 : (120 * s) / (15 + s) }));
  const res = analyzeEnzymeKinetics(pts, { enzymeConc: 2 });
  ok(!("error" in res));
  close(res.michaelisMenten.vmax, 120, 0.05, "MM Vmax");
  close(res.michaelisMenten.km, 15, 0.05, "MM Km");
  close(res.michaelisMenten.kcat!, 60, 0.05, "MM kcat");
  close(res.michaelisMenten.catalyticEfficiency!, 4, 0.05, "MM kcat/Km");
  ok(res.michaelisMenten.rSquared > 0.99999);
  strictEqual(res.preferredModel, "michaelis-menten");
});

check("detects strong sigmoidal Hill cooperativity (h=3) and prefers Hill by AICc", () => {
  const sVals = [0, 5, 10, 15, 20, 25, 35, 50, 80, 120];
  const pts = sVals.map((s) => ({
    substrate: s,
    velocity: s === 0 ? 0 : (100 * s ** 3) / (20 ** 3 + s ** 3),
  }));
  const res = analyzeEnzymeKinetics(pts);
  ok(!("error" in res));
  close(res.hill.vmax, 100, 0.5, "Hill Vmax");
  close(res.hill.km, 20, 0.5, "Hill Khalf");
  close(res.hill.hillCoeff, 3, 0.05, "Hill h");
  strictEqual(res.preferredModel, "hill");
});

check("refuses < 4 points or negative substrate loudly", () => {
  ok("error" in analyzeEnzymeKinetics([{ substrate: 1, velocity: 1 }, { substrate: 2, velocity: 2 }]));
  ok("error" in analyzeEnzymeKinetics([
    { substrate: -1, velocity: 1 },
    { substrate: 2, velocity: 2 },
    { substrate: 5, velocity: 4 },
    { substrate: 10, velocity: 6 },
  ]));
});

check("sweep176 A13: large-scale Vmax/Km not capped at e^20", () => {
  const sVals = [0, 2, 5, 10, 15, 30, 60, 120];
  const bigV = sVals.map((s) => ({
    substrate: s,
    velocity: s === 0 ? 0 : (1.2e9 * s) / (15 + s),
  }));
  const resV = analyzeEnzymeKinetics(bigV);
  ok(!("error" in resV));
  ok(
    Math.abs(resV.michaelisMenten.vmax - 1.2e9) / 1.2e9 < 0.001,
    `Vmax ${resV.michaelisMenten.vmax}`,
  );
  close(resV.michaelisMenten.km, 15, 0.05, "MM Km (big Vmax)");
  const bigS = sVals.map((s) => ({
    substrate: s * 1e9,
    velocity: s === 0 ? 0 : (120 * s) / (15 + s),
  }));
  const resS = analyzeEnzymeKinetics(bigS);
  ok(!("error" in resS));
  ok(
    Math.abs(resS.michaelisMenten.km - 1.5e10) / 1.5e10 < 0.001,
    `Km ${resS.michaelisMenten.km}`,
  );
  close(resS.michaelisMenten.vmax, 120, 0.05, "MM Vmax (big Km)");
});

console.log(`\n${checks}/${checks} checks passed.`);
