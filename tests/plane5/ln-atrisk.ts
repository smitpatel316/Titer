/// <reference types="node" />
// Plane 5 lane B pins (stacked on plane3/survival-small-format, PR #151),
// standalone: `node --import tsx tests/plane5/ln-atrisk.ts`.
// FAIL on the stacked base (fe3305c6): `atRiskLogTicks` is not exported and
// an "ln" scale falls through to base-10 ticks (1/2/5×10ᵏ) — misaligned
// with the ln axis's eᵏ major ticks (PR #149). PASS on head.
// Expected ln ticks are the known powers of e (hardcoded decimals, 1e-9
// relative), not recomputed through the implementation's own formula.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { atRiskLogTicks } from "../../src/views/graphs/survival";

let n = 0;
const check = (name: string, fn: () => void) => {
  fn();
  n++;
  console.log(`ok ${n} - ${name}`);
};
const nearList = (got: number[], want: number[], what: string) => {
  strictEqual(got.length, want.length, `${what}: ${got.length} ticks, want ${want.length} (${got.join(",")})`);
  got.forEach((v, i) => ok(Math.abs(v - want[i]) <= 1e-9 * Math.abs(want[i]), `${what}[${i}]: got ${v}, want ${want[i]}`));
};

const E = Math.E;
check("ln ticks are the powers of e in range (never 1/2/5×10ᵏ)", () => {
  nearList(atRiskLogTicks(1, E ** 4, "ln"), [1, 2.71828182846, 7.38905609893, 20.0855369232, 54.5981500331], "ln [1, e^4]");
  nearList(atRiskLogTicks(E ** -3, E ** 2, "ln"), [0.049787068368, 0.135335283237, 0.367879441171, 1, 2.71828182846, 7.38905609893], "ln [e^-3, e^2]");
  ok(!atRiskLogTicks(1, 1000, "ln").includes(2), "no base-10 mantissa ticks on ln");
  ok(!atRiskLogTicks(1, 1000, "ln").some((v) => Math.abs(v - 10) < 1e-12), "10 itself is not an ln tick");
});

check("ln wide ranges thin to at most eight columns, starting at the first tick", () => {
  const ticks = atRiskLogTicks(E ** -2, E ** 10, "ln");
  ok(ticks.length <= 8, `thinned to ${ticks.length}`);
  strictEqual(ticks.length, 7, "13 powers, stride 2");
  nearList(ticks, [0.135335283237, 1, 7.38905609893, 54.5981500331, 403.428793493, 2980.95798704, 22026.4657948], "ln thinned");
});

check("log10 and log2 ticks unchanged (bit-identical lists)", () => {
  deepStrictEqual(atRiskLogTicks(1, 100, "log10"), [1, 2, 5, 10, 20, 50, 100]);
  deepStrictEqual(atRiskLogTicks(1, 16, "log2"), [1, 2, 4, 8, 16]);
  deepStrictEqual(atRiskLogTicks(3, 90, "log10"), [5, 10, 20, 50]);
});

check("degenerate ranges stay empty", () => {
  deepStrictEqual(atRiskLogTicks(0, 10, "ln"), [], "lo must be positive");
  deepStrictEqual(atRiskLogTicks(10, 1, "ln"), [], "hi below lo");
  deepStrictEqual(atRiskLogTicks(1, Number.POSITIVE_INFINITY, "ln"), [], "hi must be finite");
  deepStrictEqual(atRiskLogTicks(2, 2.5, "ln"), [], "a range holding no power of e");
});

console.log(`\n${n} plane5 ln-atrisk pins passed`);
