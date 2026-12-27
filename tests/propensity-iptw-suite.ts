import assert from "node:assert/strict";
import { fitPropensityIptw, parseIptwRows, type IptwRow } from "../src/stats/multiple/propensity-iptw-suite";

// Check 1: Confounded cohort (true ATE = 2.0) — IPTW cuts SMD and moves estimate closer to 2.0
const confRows: IptwRow[] = [
  { treat: 0, outcome: 7.1, covariates: [-1.6] },
  { treat: 0, outcome: 8.2, covariates: [-1.2] },
  { treat: 0, outcome: 8.8, covariates: [-0.9] },
  { treat: 0, outcome: 9.4, covariates: [-0.7] },
  { treat: 0, outcome: 10.1, covariates: [-0.4] },
  { treat: 0, outcome: 10.9, covariates: [-0.1] },
  { treat: 0, outcome: 11.4, covariates: [0.2] },
  { treat: 0, outcome: 12.1, covariates: [0.5] },
  { treat: 0, outcome: 12.8, covariates: [0.9] },
  { treat: 1, outcome: 10.4, covariates: [-0.8] },
  { treat: 1, outcome: 11.1, covariates: [-0.4] },
  { treat: 1, outcome: 11.9, covariates: [-0.1] },
  { treat: 1, outcome: 12.6, covariates: [0.2] },
  { treat: 1, outcome: 13.3, covariates: [0.5] },
  { treat: 1, outcome: 13.9, covariates: [0.8] },
  { treat: 1, outcome: 14.7, covariates: [1.1] },
  { treat: 1, outcome: 15.3, covariates: [1.4] },
  { treat: 1, outcome: 15.8, covariates: [1.7] },
];
const rc = fitPropensityIptw(confRows, ["age_z"]);
assert.equal(rc.ok, true);
assert.ok(rc.maxSmdAfter < rc.maxSmdBefore, `SMD ${rc.maxSmdBefore} -> ${rc.maxSmdAfter}`);
assert.ok(
  Math.abs(rc.ate - 2.0) < Math.abs(rc.naiveDiff - 2.0),
  `expected IPTW ${rc.ate} closer to 2 than naive ${rc.naiveDiff}`,
);

// Check 2: Balanced cohort gives ate ≈ naiveDiff
const balRows: IptwRow[] = [
  { treat: 0, outcome: 10, covariates: [-1] },
  { treat: 0, outcome: 11, covariates: [-0.5] },
  { treat: 0, outcome: 12, covariates: [0] },
  { treat: 0, outcome: 13, covariates: [0.5] },
  { treat: 0, outcome: 14, covariates: [1] },
  { treat: 1, outcome: 12, covariates: [-1] },
  { treat: 1, outcome: 13, covariates: [-0.5] },
  { treat: 1, outcome: 14, covariates: [0] },
  { treat: 1, outcome: 15, covariates: [0.5] },
  { treat: 1, outcome: 16, covariates: [1] },
];
const rb = fitPropensityIptw(balRows);
assert.equal(rb.ok, true);
assert.ok(Math.abs(rb.ate - rb.naiveDiff) < 1e-6);

// Check 3: Validation guards
assert.equal(fitPropensityIptw(balRows.slice(0, 6)).ok, false);
assert.equal(parseIptwRows("2, 10, 0.5").ok, false);
assert.equal(
  fitPropensityIptw(balRows.map((r) => ({ ...r, treat: 1 }))).ok,
  false,
);

console.log("propensity-iptw-suite: 3/3 checks passed");
