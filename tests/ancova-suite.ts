import assert from "node:assert/strict";
import { runAncovaSuite } from "../src/stats/column/ancova-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("2-group ANCOVA recovers exact common slope = 2, F = 37.50, and adjusted means", () => {
  const res = runAncovaSuite([
    {
      name: "Control",
      points: [
        { x: 1, y: 13 },
        { x: 2, y: 13 },
        { x: 3, y: 15 },
        { x: 4, y: 19 },
      ],
    },
    {
      name: "Drug A",
      points: [
        { x: 2, y: 21 },
        { x: 3, y: 21 },
        { x: 4, y: 23 },
        { x: 5, y: 27 },
      ],
    },
  ]);
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.commonSlope - 2.0) < 1e-9);
  assert.ok(Math.abs(res.groups[0]!.adjustedMean - 16.0) < 1e-9);
  assert.ok(Math.abs(res.groups[1]!.adjustedMean - 22.0) < 1e-9);
  assert.ok(Math.abs(res.fGroup - 37.5) < 1e-9);
  assert.equal(res.slopesHomogeneous, true);
  assert.ok(res.pSlopes > 0.99);
});

check("diverging slopes fail homogeneity-of-slopes check", () => {
  const res = runAncovaSuite([
    {
      name: "G1",
      points: [
        { x: 1, y: 2 },
        { x: 2, y: 4 },
        { x: 3, y: 6.1 },
        { x: 4, y: 7.9 },
      ],
    },
    {
      name: "G2",
      points: [
        { x: 1, y: 10 },
        { x: 2, y: 8 },
        { x: 3, y: 6.1 },
        { x: 4, y: 3.9 },
      ],
    },
  ]);
  assert.ok(!("error" in res));
  assert.equal(res.slopesHomogeneous, false);
  assert.ok(res.pSlopes < 0.001);
});

check("3-group Holm pairwise comparisons and error guards", () => {
  const res = runAncovaSuite(
    [
      {
        name: "A",
        points: [
          { x: 1, y: 2 },
          { x: 2, y: 3.1 },
          { x: 3, y: 4.0 },
        ],
      },
      {
        name: "B",
        points: [
          { x: 1, y: 5 },
          { x: 2, y: 6.1 },
          { x: 3, y: 7.0 },
        ],
      },
      {
        name: "C",
        points: [
          { x: 1, y: 9 },
          { x: 2, y: 10.1 },
          { x: 3, y: 11.0 },
        ],
      },
    ],
    { adjustment: "holm" },
  );
  assert.ok(!("error" in res));
  assert.equal(res.pairwise.length, 3);
  assert.ok(res.pairwise.every((p) => p.significant));

  assert.ok(
    "error" in
      runAncovaSuite([
        {
          name: "Only",
          points: [
            { x: 1, y: 2 },
            { x: 2, y: 3 },
          ],
        },
      ]),
  );
  assert.ok(
    "error" in
      runAncovaSuite([
        {
          name: "A",
          points: [
            { x: 1, y: 2 },
            { x: 1, y: 3 },
          ],
        },
        {
          name: "B",
          points: [
            { x: 2, y: 4 },
            { x: 2, y: 5 },
          ],
        },
      ]),
  );
});

check("sweep179 C4/C5/C13: molar X, constant-X slopes test, n=2/group, export", () => {
  const molar = runAncovaSuite([
    { name: "A", points: [1, 2, 3, 4].map((v, i) => ({ x: v * 1e-9, y: [13, 13, 15, 19][i]! })) },
    { name: "B", points: [2, 3, 4, 5].map((v, i) => ({ x: v * 1e-9, y: [21, 21, 23, 27][i]! })) },
  ]);
  assert.ok(!("error" in molar));
  assert.ok(Math.abs(molar.commonSlope - 2e9) / 2e9 < 1e-9);

  const constX = runAncovaSuite([
    {
      name: "A",
      points: [
        { x: 1, y: 2 },
        { x: 1, y: 3 },
        { x: 1, y: 4 },
        { x: 1, y: 5 },
      ],
    },
    {
      name: "B",
      points: [
        { x: 1, y: 5 },
        { x: 2, y: 7 },
        { x: 3, y: 9 },
        { x: 4, y: 11 },
      ],
    },
  ]);
  assert.ok(!("error" in constX));
  assert.equal(constX.slopesTestEstimable, false);
  assert.ok(Number.isNaN(constX.pSlopes));
  assert.ok(constX.slopesVerdict.includes("Not estimable"));

  const tiny = runAncovaSuite([
    {
      name: "A",
      points: [
        { x: 1, y: 2 },
        { x: 2, y: 4 },
      ],
    },
    {
      name: "B",
      points: [
        { x: 1, y: 5 },
        { x: 2, y: 7 },
      ],
    },
  ]);
  assert.ok(!("error" in tiny));
  assert.equal(tiny.slopesTestEstimable, false);
  assert.ok(tiny.table.rows.some((r) => String(r[0]).startsWith("Pairwise")));
  assert.ok(tiny.table.rows.some((r) => String(r[0]).startsWith("Group effect")));
  assert.ok(
    "error" in
      runAncovaSuite(
        [
          {
            name: "A",
            points: [
              { x: 1, y: 2 },
              { x: 2, y: 4 },
              { x: 3, y: 5 },
            ],
          },
          {
            name: "B",
            points: [
              { x: 1, y: 5 },
              { x: 2, y: 7 },
              { x: 3, y: 8 },
            ],
          },
        ],
        { adjustment: "sidak" as never },
      ),
  );
});

console.log(`ancova-suite: ${passed} passed`);
