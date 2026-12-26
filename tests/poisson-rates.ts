import assert from "node:assert/strict";
import {
  comparePoissonRates,
  computeSinglePoissonRate,
} from "../src/stats/contingency/poisson-rates";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Garwood exact CI brackets observed single Poisson rate and handles k=0", () => {
  const r = computeSinglePoissonRate({ events: 10, exposure: 100 });
  assert.ok(!("error" in r));
  assert.equal(r.rate, 0.1);
  assert.ok(r.ciLow < 0.1 && r.ciHigh > 0.1);

  const zero = computeSinglePoissonRate({ events: 0, exposure: 50 });
  assert.ok(!("error" in zero));
  assert.equal(zero.ciLow, 0);
  assert.ok(zero.ciHigh > 0.05);
});

check("exact conditional IRR detects elevated rate and refuses invalid inputs", () => {
  const cmp = comparePoissonRates({ eventsA: 24, exposureA: 100, eventsB: 10, exposureB: 100 });
  assert.ok(!("error" in cmp));
  assert.ok(Math.abs((cmp.irr ?? 0) - 2.4) < 1e-9);
  assert.ok(cmp.pExact < 0.05);
  assert.equal(cmp.significant, true);
  assert.ok((cmp.irrCiLow ?? 0) > 1);

  const empty = comparePoissonRates({ eventsA: 0, exposureA: 10, eventsB: 0, exposureB: 10 });
  assert.ok(!("error" in empty));
  assert.equal(empty.pExact, 1);
  assert.equal(empty.irr, null);

  assert.ok("error" in computeSinglePoissonRate({ events: -1, exposure: 10 }));
  assert.ok("error" in comparePoissonRates({ eventsA: 1, exposureA: 0, eventsB: 1, exposureB: 1 }));
});

console.log(`\n${passed}/2 checks passed.`);
