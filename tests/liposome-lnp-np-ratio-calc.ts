import assert from "node:assert/strict";
import {
  computeLipidEthanolMix,
  computeLnpNpRatio,
  computeMicrofluidicFrrMix,
} from "../src/lib/liposome-lnp-np-ratio-calc";

const np = computeLnpNpRatio({ mrnaMassUg: 100, ionizableLipidMassUg: 1200, ionizableLipidMw: 660, aminesPerLipid: 1, avgNtMw: 330 });
assert.ok(np.ok && Math.abs(np.npRatio - 6) < 1e-6);

const eth = computeLipidEthanolMix({ totalLipidNmol: 1000, stockConcMm: 10, finalEthanolVolUl: 250 });
assert.ok(eth.ok && Math.abs(eth.ionizableVolUl - 50) < 1e-6 && Math.abs(eth.ethanolTopUpUl - 150) < 1e-6);
assert.ok(!computeLipidEthanolMix({ totalLipidNmol: 1000, ionizablePct: 80, helperPct: 10, cholPct: 38.5, pegPct: 1.5 }).ok);

const frr = computeMicrofluidicFrrMix({ totalVolUl: 4000, frrAqToEt: 3, totalFlowMlMin: 12 });
assert.ok(frr.ok && Math.abs(frr.aqueousVolUl - 3000) < 1e-6 && Math.abs(frr.ethanolVolUl - 1000) < 1e-6);
console.log("1/1 liposome-lnp-np-ratio-calc tests passed.");
