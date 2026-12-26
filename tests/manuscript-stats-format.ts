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


check("sweep-176 B4: incomplete, duplicate, and self comparisons are refused", () => {
  const incomplete = formatManuscriptStats(
    [
      { id: "c1", groupA: "A", groupB: "B", pValue: 0.001 },
      { id: "c2", groupA: "A", groupB: "C", pValue: 0.4 },
      // B vs C missing: must not be treated as non-significant by omission.
    ],
    { adjustment: "none" },
  );
  assert.ok("error" in incomplete);
  if ("error" in incomplete) assert.ok(incomplete.error.includes("B vs C"));

  assert.ok(
    "error" in
      formatManuscriptStats(
        [
          { id: "c1", groupA: "A", groupB: "B", pValue: 0.4 },
          { id: "c2", groupA: "B", groupB: "A", pValue: 0.4 },
        ],
        { adjustment: "none" },
      ),
  );
  assert.ok(
    "error" in
      formatManuscriptStats([{ id: "c1", groupA: "A", groupB: "A", pValue: 0.4 }], {
        adjustment: "none",
      }),
  );
});

check("sweep-176 B11: exact CLD for 13 groups; >32 groups refused instead of overflowing", () => {
  // 13-group significance graph on which the old greedy fallback denied a
  // shared letter to several non-significant pairs (e.g. G1/G8, G1/G12).
  const sigPairs = new Set([
    "0:1", "0:3", "0:4", "0:9", "0:11", "1:2", "1:3", "1:7", "1:9", "1:10",
    "1:11", "2:3", "2:5", "2:6", "2:7", "2:9", "2:10", "2:11", "2:12",
    "3:4", "3:6", "3:7", "3:9", "3:11", "4:7", "4:8", "4:9", "4:10",
    "4:11", "4:12", "5:7", "5:8", "5:10", "5:11", "6:8", "6:9", "6:10",
    "6:11", "6:12", "7:8", "7:9", "7:10", "7:11", "7:12", "8:9", "8:10",
    "9:12", "10:12", "11:12",
  ]);
  const comparisons = [];
  for (let i = 0; i < 13; i++) {
    for (let j = i + 1; j < 13; j++) {
      comparisons.push({
        id: `c${i}-${j}`,
        groupA: `G${i}`,
        groupB: `G${j}`,
        pValue: sigPairs.has(`${i}:${j}`) ? 0.001 : 0.5,
      });
    }
  }
  const res = formatManuscriptStats(comparisons, { adjustment: "none", alpha: 0.05 });
  assert.ok(!("error" in res));
  if ("error" in res) return;
  for (let i = 0; i < 13; i++) {
    assert.ok(res.cld[`G${i}`]!.length > 0, `G${i} has letters`);
    for (let j = i + 1; j < 13; j++) {
      const share = [...res.cld[`G${i}`]!].some((ch) => res.cld[`G${j}`]!.includes(ch));
      assert.equal(share, !sigPairs.has(`${i}:${j}`), `G${i}/G${j} share=${share}`);
    }
  }

  const many = [];
  for (let i = 0; i < 33; i++) {
    for (let j = i + 1; j < 33; j++) {
      many.push({ id: `m${i}-${j}`, groupA: `H${i}`, groupB: `H${j}`, pValue: 0.5 });
    }
  }
  assert.ok("error" in formatManuscriptStats(many, { adjustment: "none" }));
});

check("CodeRabbit #639: NUL-containing group names do not collide pair keys", () => {
  const groups = ["A", "A\u0000B", "B\u0000C", "C"];
  const comparisons = [];
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      comparisons.push({ id: `nul-${i}-${j}`, groupA: groups[i]!, groupB: groups[j]!, pValue: 0.5 });
    }
  }
  const res = formatManuscriptStats(comparisons, { adjustment: "none" });
  assert.ok(!("error" in res));
});

console.log(`\n${passed}/6 checks passed.`);
