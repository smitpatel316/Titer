import assert from "node:assert/strict";
import {
  analyzePermanova,
  parsePermanovaRows,
} from "../src/stats/multiple/permanova-distance-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("1D Euclidean PERMANOVA matches exact 1-way ANOVA F-statistic to 1e-12", () => {
  const groups = {
    A: [2, 3, 4],
    B: [5, 6, 8],
    C: [9, 10, 11],
  };
  const samples = Object.entries(groups).flatMap(([group, vals]) =>
    vals.map((v) => ({ group, values: [v] })),
  );
  const res = analyzePermanova({ samples, metric: "euclidean", nPerm: 199 });
  assert.ok(res.ok);

  const all = Object.values(groups).flat();
  const grandMean = all.reduce((a, b) => a + b, 0) / all.length;
  let ssB = 0;
  let ssW = 0;
  for (const vals of Object.values(groups)) {
    const gm = vals.reduce((a, b) => a + b, 0) / vals.length;
    ssB += vals.length * (gm - grandMean) ** 2;
    ssW += vals.reduce((a, v) => a + (v - gm) ** 2, 0);
  }
  const fAnova = (ssB / 2) / (ssW / 6);
  assert.ok(Math.abs(res.pseudoF - fAnova) < 1e-12);
});

check("Bray-Curtis separates distinct groups (R2>0.7, p<0.05) and overlaps give p>0.2", () => {
  const sep = [
    { group: "Ctrl", values: [10, 2, 1] }, { group: "Ctrl", values: [12, 3, 1] },
    { group: "Ctrl", values: [11, 2, 2] }, { group: "Ctrl", values: [9, 3, 1] },
    { group: "Treat", values: [2, 10, 12] }, { group: "Treat", values: [1, 12, 11] },
    { group: "Treat", values: [2, 11, 13] }, { group: "Treat", values: [1, 9, 10] },
  ];
  const rSep = analyzePermanova({ samples: sep, metric: "bray-curtis", nPerm: 499 });
  assert.ok(rSep.ok);
  assert.ok(rSep.r2 > 0.7);
  assert.ok(rSep.pValue < 0.05);

  const overlap = [
    { group: "A", values: [5, 5] }, { group: "A", values: [7, 3] }, { group: "A", values: [6, 4] },
    { group: "B", values: [5, 5] }, { group: "B", values: [7, 3] }, { group: "B", values: [6, 4] },
  ];
  const rOv = analyzePermanova({ samples: overlap, metric: "euclidean", nPerm: 299 });
  assert.ok(rOv.ok);
  assert.ok(rOv.pValue > 0.2);
});

check("rejects negative Bray-Curtis values, <2 samples/group, and bad text", () => {
  const neg = [
    { group: "A", values: [-1, 2] }, { group: "A", values: [1, 2] },
    { group: "B", values: [3, 4] }, { group: "B", values: [5, 6] },
  ];
  assert.equal(analyzePermanova({ samples: neg, metric: "bray-curtis" }).ok, false);
  const singleton = [
    { group: "A", values: [1] }, { group: "B", values: [2] },
    { group: "B", values: [3] }, { group: "B", values: [4] },
  ];
  assert.equal(analyzePermanova({ samples: singleton }).ok, false);
  assert.equal(parsePermanovaRows("").ok, false);
});

console.log(`permanova-distance-suite: ${passed} passed`);
