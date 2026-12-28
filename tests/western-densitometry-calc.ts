import assert from "node:assert/strict";
import { computeDensitometry, parseLaneText } from "../src/lib/western-densitometry-calc";
let passed = 0;
const parsed = parseLaneText("Ctrl 1, 1200, 1000, control\nCtrl 2, 1100, 950, control\nTreat A, 2400, 1050\nTreat B, 600, 980");
assert.equal(parsed.ok, true);
if (parsed.ok) {
  const r = computeDensitometry({ lanes: parsed.lanes, background: 100 });
  assert.equal(r.ok, true);
  if (r.ok) {
    const treatA = r.lanes.find((l) => l.name === "Treat A")!;
    assert.ok(treatA.foldChange > 1.9 && treatA.foldChange < 2.1);
    const ctrlMeanFold = r.lanes.filter((l) => l.control).reduce((s, l) => s + l.foldChange, 0) / 2;
    assert.ok(Math.abs(ctrlMeanFold - 1) < 1e-12);
  }
}
passed++;
assert.equal(computeDensitometry({ lanes: [{ name: "A", target: 10, loading: 5 }] }).ok, false); // no control
assert.equal(computeDensitometry({ lanes: [{ name: "A", target: 10, loading: 50, control: true }], background: 100 }).ok, false);
assert.equal(parseLaneText("A, x, 5").ok, false);
passed++;

// CodeRabbit #817: non-boolean control from MCP JSON is refused,
// not truthiness-coerced ("false" string marked both lanes control).
assert.equal(computeDensitometry({ lanes: [
  { name: "Ctrl", target: 100, loading: 100, control: true },
  { name: "Treat", target: 200, loading: 100, control: "false" as never },
] }).ok, false);
passed++;
console.log(`western-densitometry-calc: ${passed}/3 checks passed`);
