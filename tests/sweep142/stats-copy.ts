/// <reference types="node" />
// Sweep 142 pins (stats/copy): window 23729c29..87ad73cb.
import assert from "node:assert/strict";
import { methodsSentence } from "../../src/lib/copy-methods";

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn(); passed++; console.log(`ok   ${name}`);
}
const result = (groups: string[], stats: [string, number][], subtitle?: string) =>
  ({ groups: groups.map((name) => ({ name })), stats: stats.map(([label, value]) => ({ label, value })), subtitle }) as never;

await test("duplicate group names quote their own normality rows", () => {
  const text = methodsSentence("shapiro-wilk" as never, undefined, result(["A", "A"], [
    ["A — W", 0.91], ["A — P value", 0.04], ["A — W", 0.99], ["A — P value", 0.8],
  ]));
  assert.ok(text?.includes("W = 0.91"), text);
  assert.ok(text?.includes("W = 0.99"), text);
});

await test("duplicate group names quote their own one-sample KS rows", () => {
  const text = methodsSentence("one-sample-ks" as never, undefined, result(["A", "A"], [
    ["A — KS distance D", 0.2], ["A — P value", 0.03],
    ["A — KS distance D", 0.05], ["A — P value", 0.9],
  ]));
  assert.ok(text?.includes("D = 0.2"), text);
  assert.ok(text?.includes("D = 0.05"), text);
});

await test("chi-square trend survives a missing Cramér's V", () => {
  const text = methodsSentence("chi-square" as never, undefined, result([], [
    ["Chi-square", 9.1], ["df", 2], ["P value", 0.01],
    ["Chi-square for trend", 8.0], ["P value (test for trend)", 0.005],
  ]));
  assert.ok(text?.includes("test for trend"), text);
});

console.log(`sweep142 stats-copy: ${passed} passed`);
