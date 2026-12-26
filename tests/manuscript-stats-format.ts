import assert from "node:assert/strict";
import {
  adjustPValues,
  formatManuscriptStats,
  formatPValue,
} from "../src/lib/manuscript-stats-format";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Holm and BH adjustments match exact closed-form values", () => {
  const raw = [0.01, 0.04, 0.2];
  const holm = adjustPValues(raw, "holm");
  assert.ok(Math.abs(holm[0]! - 0.03) < 1e-9);
  assert.ok(Math.abs(holm[1]! - 0.08) < 1e-9);
  assert.ok(Math.abs(holm[2]! - 0.2) < 1e-9);

  const bh = adjustPValues(raw, "bh");
  assert.ok(Math.abs(bh[0]! - 0.03) < 1e-9);
  assert.ok(Math.abs(bh[1]! - 0.06) < 1e-9);
  assert.ok(Math.abs(bh[2]! - 0.2) < 1e-9);
});

check("formats APA/Nature/NEJM/GraphPad styles and assigns valid CLD letters", () => {
  assert.equal(formatPValue(0.0002, "apa"), "p < .001");
  assert.equal(formatPValue(0.034, "apa"), "p = .034");
  assert.equal(formatPValue(0.00005, "nature"), "P < 0.0001");
  assert.equal(formatPValue(0.034, "nejm"), "P=0.03");
  assert.equal(formatPValue(0.0005, "graphpad"), "***");

  const res = formatManuscriptStats(
    [
      { id: "c1", groupA: "Ctrl", groupB: "Low", pValue: 0.3 },
      { id: "c2", groupA: "Ctrl", groupB: "High", pValue: 0.001 },
      { id: "c3", groupA: "Low", groupB: "High", pValue: 0.4 },
    ],
    { adjustment: "none", style: "nature", alpha: 0.05 },
  );
  assert.ok(!("error" in res));
  // Low overlaps both Ctrl and High, while Ctrl vs High differ -> Ctrl=a, Low=ab, High=b
  assert.equal(res.cld.Ctrl, "a");
  assert.equal(res.cld.Low, "ab");
  assert.equal(res.cld.High, "b");
  assert.ok(res.markdown.includes("| Comparison |"));
});

check("refuses invalid p-values and empty comparisons loudly", () => {
  assert.ok("error" in formatManuscriptStats([]));
  assert.ok(
    "error" in formatManuscriptStats([{ id: "bad", groupA: "A", groupB: "B", pValue: 1.5 }]),
  );
});

console.log(`\n${passed}/3 checks passed.`);
