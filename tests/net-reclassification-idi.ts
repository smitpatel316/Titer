import assert from "node:assert/strict";
import {
  analyzeNetReclassification,
  parseReclassRows,
  type ReclassObs,
} from "../src/stats/contingency/net-reclassification-idi";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("identical old and new models yield NRI=0, IDI=0, p=1", () => {
  const rows: ReclassObs[] = [
    ...Array.from({ length: 6 }, (_, i) => ({ y: 0 as const, pOld: 0.1 + i * 0.05, pNew: 0.1 + i * 0.05 })),
    ...Array.from({ length: 6 }, (_, i) => ({ y: 1 as const, pOld: 0.4 + i * 0.08, pNew: 0.4 + i * 0.08 })),
  ];
  const res = analyzeNetReclassification({ rows, cutoff: 0.3 });
  assert.ok(res.ok);
  assert.equal(res.nriCont, 0);
  assert.equal(res.nriCat, 0);
  assert.equal(res.idi, 0);
  assert.equal(res.pIdi, 1);
});

check("improved model yields positive NRI/IDI and pIdi < 0.01", () => {
  const rows: ReclassObs[] = [
    { y: 0, pOld: 0.25, pNew: 0.1 }, { y: 0, pOld: 0.3, pNew: 0.12 },
    { y: 0, pOld: 0.28, pNew: 0.15 }, { y: 0, pOld: 0.22, pNew: 0.08 },
    { y: 0, pOld: 0.35, pNew: 0.18 }, { y: 0, pOld: 0.4, pNew: 0.19 },
    { y: 1, pOld: 0.18, pNew: 0.45 }, { y: 1, pOld: 0.15, pNew: 0.52 },
    { y: 1, pOld: 0.19, pNew: 0.48 }, { y: 1, pOld: 0.12, pNew: 0.38 },
    { y: 1, pOld: 0.25, pNew: 0.6 }, { y: 1, pOld: 0.3, pNew: 0.68 },
  ];
  const res = analyzeNetReclassification({ rows, cutoff: 0.2 });
  assert.ok(res.ok);
  assert.ok(res.nriCont > 1.5);
  assert.ok(res.nriCat > 1.0);
  assert.ok(res.idi > 0.3);
  assert.ok(res.pIdi < 0.001);
});

check("rejects invalid cutoff, out-of-range probs, <2 events, and bad text", () => {
  const rows: ReclassObs[] = Array.from({ length: 10 }, (_, i) => ({
    y: (i < 5 ? 0 : 1) as 0 | 1,
    pOld: 0.3,
    pNew: 0.5,
  }));
  assert.equal(analyzeNetReclassification({ rows, cutoff: 0 }).ok, false);
  assert.equal(analyzeNetReclassification({ rows, cutoff: 1 }).ok, false);
  assert.equal(analyzeNetReclassification({ rows: rows.map((r) => ({ ...r, y: 0 })) }).ok, false);
  assert.equal(parseReclassRows("0, 0.2, 1.5\n1, 0.2, 0.5\n0, 0.2, 0.3\n1, 0.4, 0.5\n0, 0.2, 0.3\n1, 0.4, 0.5\n0, 0.2, 0.3\n1, 0.4, 0.5\n0, 0.2, 0.3\n1, 0.4, 0.5").ok, false);
});

console.log(`net-reclassification-idi: ${passed} passed`);
