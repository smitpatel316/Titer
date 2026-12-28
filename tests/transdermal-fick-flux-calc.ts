/// <reference types="node" />
import assert from "node:assert/strict";
import { computeFickSteadyFlux, computeLagTimeDiffusivity, computePottsGuyKp } from "../src/lib/transdermal-fick-flux-calc";

const f = computeFickSteadyFlux({ amountSlopeMgH: 0.3, areaCm2: 1.5, donorConcMgMl: 10 });
assert.equal(f.ok, true);
if (f.ok) assert.ok(Math.abs(f.fluxJss - 0.2) < 1e-12 && Math.abs(f.kpCmH - 0.02) < 1e-12);
const pg = computePottsGuyKp({ mwDa: 300, logP: 2.5, satSolubilityMgMl: 1 });
assert.equal(pg.ok, true);
if (pg.ok) assert.ok(Math.abs(pg.logKpCmH - (-2.775)) < 1e-9);
const lg = computeLagTimeDiffusivity({ thicknessCm: 0.002, lagTimeH: 2, kpCmH: 0.005 });
assert.equal(lg.ok && lg.diffusivityCm2H > 0 && lg.partitionK > 0, true);
console.log("1/1 transdermal-fick-flux-calc tests passed.");
