import assert from "node:assert/strict";
import { fitGeeExchangeable, parseGeeRows, type GeeRow } from "../src/stats/grouped/gee-exchangeable-suite";

// Check 1: Clustered positive-ICC data recovers slope ~ 2.0, alpha > 0.3
const clustered: GeeRow[] = [
  { cluster: "C1", x: 0, y: 12.1 }, { cluster: "C1", x: 1, y: 14.0 }, { cluster: "C1", x: 2, y: 16.2 },
  { cluster: "C2", x: 0, y: 8.2 }, { cluster: "C2", x: 1, y: 10.1 }, { cluster: "C2", x: 2, y: 11.9 },
  { cluster: "C3", x: 0, y: 10.0 }, { cluster: "C3", x: 1, y: 12.2 }, { cluster: "C3", x: 2, y: 14.1 },
  { cluster: "C4", x: 0, y: 14.1 }, { cluster: "C4", x: 1, y: 16.0 }, { cluster: "C4", x: 2, y: 17.9 },
  { cluster: "C5", x: 0, y: 6.1 }, { cluster: "C5", x: 1, y: 8.0 }, { cluster: "C5", x: 2, y: 10.2 },
  { cluster: "C6", x: 0, y: 11.2 }, { cluster: "C6", x: 1, y: 13.0 }, { cluster: "C6", x: 2, y: 15.1 },
];
const rc = fitGeeExchangeable(clustered);
assert.equal(rc.ok, true);
assert.ok(Math.abs(rc.slope - 2) < 0.1, `slope=${rc.slope}`);
assert.ok(rc.workingAlpha > 0.3, `alpha=${rc.workingAlpha}`);
assert.ok(rc.robustSeSlope > 0);

// Check 2: Independent clusters give low |alpha|
const indep: GeeRow[] = [
  { cluster: "A", x: 0, y: 1.0 }, { cluster: "A", x: 1, y: 4.5 }, { cluster: "A", x: 2, y: 2.5 },
  { cluster: "B", x: 0, y: 3.5 }, { cluster: "B", x: 1, y: 1.5 }, { cluster: "B", x: 2, y: 6.0 },
  { cluster: "C", x: 0, y: 0.5 }, { cluster: "C", x: 1, y: 3.0 }, { cluster: "C", x: 2, y: 2.0 },
  { cluster: "D", x: 0, y: 2.5 }, { cluster: "D", x: 1, y: 5.0 }, { cluster: "D", x: 2, y: 4.0 },
  { cluster: "E", x: 0, y: 1.5 }, { cluster: "E", x: 1, y: 2.5 }, { cluster: "E", x: 2, y: 5.5 },
  { cluster: "F", x: 0, y: 4.0 }, { cluster: "F", x: 1, y: 2.0 }, { cluster: "F", x: 2, y: 3.0 },
];
const ri = fitGeeExchangeable(indep);
assert.equal(ri.ok, true);
assert.ok(Math.abs(ri.workingAlpha) < 0.25, `indep alpha=${ri.workingAlpha}`);

// Check 3: Validation guards
assert.equal(fitGeeExchangeable(clustered.slice(0, 9)).ok, false);
assert.equal(
  fitGeeExchangeable(clustered.map((r) => ({ ...r, x: 1 }))).ok,
  false,
);
assert.equal(parseGeeRows("A, bad, 1").ok, false);

console.log("gee-exchangeable-suite: 3/3 checks passed");
