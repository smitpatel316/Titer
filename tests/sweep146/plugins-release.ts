/// <reference types="node" />
// Sweep 146 pins (release digest legacy scope): window fd4c2e1f..ce7d2c66.
// Run: node --import tsx tests/sweep146/plugins-release.ts
import assert from "node:assert/strict";
import { sha256, tableMatchesDigest } from "../../src/lib/release-source";

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn(); passed++; console.log(`ok   ${name}`);
}

await test("legacy v1 digest matches untouched table, not one edited in uncovered fields", async () => {
  // Legacy preimage for {columns:["A"],rows:[["1"]]} type "column":
  // [type, columns, rows, excluded, then 7 absent fields] (plain JSON).
  const preimage = JSON.stringify([
    "column", ["A"], [["1"]], [], ...Array(7).fill(null),
  ]);
  const legacy = await sha256(new TextEncoder().encode(preimage));
  const base = { columns: ["A"], rows: [["1"]] } as never;
  assert.equal(await tableMatchesDigest("column" as never, base, legacy), true);
  // Each edit class the v1 digest does not cover must read as edited,
  // exactly as sweep 144 pinned for the prior-v2 digest.
  for (const edit of [
    { calculated: [{ name: "B", formula: "A*2" }] },
    { variableTypes: { A: { type: "continuous", manual: true } } },
    { labelVariable: "A" },
    { levelOrder: { A: ["1"] } },
    { errorFormat: "sd" },
    { xConversion: { units: "days" } },
    { summaryFormat: "mean-sd-n" },
    { integerColumns: { A: true } },
    { cellFormulas: { "0,0": "=1" } },
    { linkedPaste: { file: "x.csv" } },
    { simulation: { seed: 1 } },
  ]) {
    const edited = { columns: ["A"], rows: [["1"]], ...edit } as never;
    assert.equal(
      await tableMatchesDigest("column" as never, edited, legacy),
      false,
      `edit ${Object.keys(edit)[0]} must not match the legacy digest`,
    );
  }
  // Empty containers are semantically absent and keep matching.
  const emptied = {
    columns: ["A"], rows: [["1"]],
    calculated: [], variableTypes: {}, levelOrder: {}, integerColumns: {},
  } as never;
  assert.equal(await tableMatchesDigest("column" as never, emptied, legacy), true);
});

console.log(`sweep146 plugins-release: ${passed} passed`);
