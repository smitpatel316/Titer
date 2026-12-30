import assert from "node:assert/strict";
import {
  computeDoseForTargetCss,
  computeNonlinearCss,
  computeVmaxKmTwoDose,
} from "../src/lib/pk-michaelis-menten-nonlinear-calc";

const css = computeNonlinearCss({ doseRateMgDay: 300, vmaxMgDay: 500, kmMgL: 4 });
assert.ok(css.ok && Math.abs(css.cssMgL - 6) < 1e-6);
assert.ok(!computeNonlinearCss({ doseRateMgDay: 550, vmaxMgDay: 500, kmMgL: 4 }).ok);

const dose = computeDoseForTargetCss({ targetCssMgL: 6, vmaxMgDay: 500, kmMgL: 4 });
assert.ok(dose.ok && Math.abs(dose.doseRateMgDay - 300) < 1e-6);

const fit = computeVmaxKmTwoDose({ r1MgDay: 300, css1MgL: 6, r2MgDay: 400, css2MgL: 16 });
assert.ok(fit.ok && Math.abs(fit.vmaxMgDay - 500) < 1e-4 && Math.abs(fit.kmMgL - 4) < 1e-4);
console.log("1/1 pk-michaelis-menten-nonlinear-calc tests passed.");
