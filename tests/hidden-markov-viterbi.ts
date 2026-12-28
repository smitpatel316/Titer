import assert from "node:assert/strict";
import { decodeGaussianHmm2 } from "../src/stats/xy/hidden-markov-viterbi";

let passed = 0;

// 1. Decodes 2-regime switching signal with >= 90% accuracy and exact switch count
const obs = [0.1, -0.3, 0.2, 0.0, -0.2, 0.3, 5.1, 4.9, 5.3, 4.8, 5.2, 5.0, 0.2, -0.1, 0.0, 0.3];
const trueStates = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0];
const res = decodeGaussianHmm2({
  observations: obs,
  mu0: 0,
  sd0: 0.6,
  mu1: 5,
  sd1: 0.6,
  p00: 0.9,
  p11: 0.9,
});
assert.equal(res.ok, true);
if (res.ok) {
  const matches = res.states.filter((s, i) => s === trueStates[i]).length;
  assert.ok(matches / obs.length >= 0.9);
  assert.equal(res.switches, 2);
}
passed++;

// 2. Finite logLik, state counts sum to n, valid TableData
if (res.ok) {
  assert.ok(Number.isFinite(res.logLik));
  assert.equal(res.state0Count + res.state1Count, obs.length);
  assert.deepEqual(res.tableData.columns, ["t", "Observation", "Decoded State"]);
  assert.equal(res.tableData.rows.length, obs.length);
}
passed++;

// 3. Rejects <6 obs, sd<=0, p00/p11 outside (0,1), mu0==mu1, non-finite
assert.equal(decodeGaussianHmm2({ observations: [0, 1, 2, 3, 4], mu0: 0, sd0: 1, mu1: 5, sd1: 1, p00: 0.9, p11: 0.9 }).ok, false);
assert.equal(decodeGaussianHmm2({ observations: obs, mu0: 0, sd0: 0, mu1: 5, sd1: 1, p00: 0.9, p11: 0.9 }).ok, false);
assert.equal(decodeGaussianHmm2({ observations: obs, mu0: 0, sd0: 1, mu1: 5, sd1: 1, p00: 1.0, p11: 0.9 }).ok, false);
assert.equal(decodeGaussianHmm2({ observations: obs, mu0: 2, sd0: 1, mu1: 2, sd1: 1, p00: 0.9, p11: 0.9 }).ok, false);
assert.equal(decodeGaussianHmm2({ observations: [0, NaN, 1, 2, 3, 4], mu0: 0, sd0: 1, mu1: 5, sd1: 1, p00: 0.9, p11: 0.9 }).ok, false);
passed++;

console.log(`hidden-markov-viterbi: ${passed}/3 checks passed`);
