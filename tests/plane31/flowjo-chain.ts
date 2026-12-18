// Round 31 Lane D: FlowJo compensation -> gating -> plotting chain,
// library-level pins + Open Recent routing pins. SYNTHETIC ONLY:
// every event below is generated from a seeded PRNG in this file
// (mulberry32, seed 20261231) — no committed FCS blob, no real
// Fortessa/compensation-control data, no Mansi files, no download.
//
// Inventory on base e1e0b77a (verified before writing this file —
// present, not rebuilt here): headless-flow.spec.ts (store-handle
// chain on the committed mock blob), headless-flow-comp{,2,3,4}.spec.ts
// (runtime FCS + Cramer oracle, spillover spellings, hierarchies to
// depth 7, degenerate matrices), headless-flow-chain.spec.ts (MCP
// job chain import -> compensate -> stats -> histogram -> export on
// the committed blob), headless-fcs-open.spec.ts (drag-drop / Open
// With / launch opening / Import picker entry paths on the blob),
// tests/fcs-open-routing.ts (classifier + dialog-filter source pins).
// What none of those pin: the Open Recent surfaces. The Welcome
// dialog's local-recent handler and the File menu's Open Recent
// local branch both call openProjectsOrSay (the shell project
// opener) for EVERY local path — including .fcs — bypassing the
// isFcsFile guard that openRemoteEntry already carries (dead code
// for local entries today: both surfaces only call it for remote
// entries). On the mocked bridge that path imports nothing at all
// (the mock's open_projects is a no-op); on a real Mac it round-trips
// through a new window/tab before the load() guard catches it.
// Part 1 pins the routing fault (FAIL on base, PASS once the local
// FCS branch routes through openRemoteEntry -> importFcsFile, the
// same executor drag-drop uses). Part 2 is the compensation oracle
// at library level with a fresh seed/spill/hierarchy, so the chain's
// math is gated without a browser too.
//
// Run: node --import tsx tests/plane31/flowjo-chain.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compensateColumns, invertMatrix, parseSpilloverKeyword } from "../../src/flow/compensation";
import { computePopulationStats, resolvePopulationIndices } from "../../src/flow/stats";

let n = 0;
const ok = (cond: unknown, msg: string) => {
  assert.ok(cond, msg);
  n++;
};
const seg = (src: string, from: string, to: string) => {
  const a = src.indexOf(from);
  assert.ok(a >= 0, `segment start not found: ${from}`);
  const b = src.indexOf(to, a);
  assert.ok(b > a, `segment end not found after ${from}: ${to}`);
  return src.slice(a, b);
};

// ---------------------------------------------------------- Part 1
// Open Recent routing: a local .fcs recent must reach the FCS
// importer (importFcsFile, with its module-off explanation), never
// the project opener. A valid FCS file must never be called damaged
// because routing sent it to the wrong opener.
const appShell = readFileSync("src/components/app-shell.tsx", "utf8");
const welcomeRecent = seg(appShell, "onOpenRecent={", "openGraphs=");
ok(welcomeRecent.includes("isFcsFile"), "Welcome local-recent handler checks isFcsFile");
ok(welcomeRecent.includes("openRemoteEntry"), "Welcome local-recent FCS branch routes via openRemoteEntry");
ok(
  welcomeRecent.indexOf("isFcsFile") < welcomeRecent.indexOf("openProjectsOrSay"),
  "Welcome handler tests FCS before the project opener",
);

const menus = readFileSync("src/menus.ts", "utf8");
const menuRecent = seg(menus, "const recentItems", "separator,");
ok(menuRecent.includes("isFcsFile"), "File menu Open Recent local branch checks isFcsFile");
ok(menuRecent.includes("openRemoteEntry"), "File menu Open Recent FCS branch routes via openRemoteEntry");
ok(menuRecent.includes("openProjectsOrSay"), "File menu Open Recent keeps the project-opener fallback (no handler / non-FCS)");

// The guard the two surfaces must reach already exists and is pinned
// against regression: openRemoteEntry tests FCS before the project
// opener for local entries.
const useDocument = readFileSync("src/store/use-document.ts", "utf8");
const remoteEntry = seg(useDocument, "const openRemoteEntry", "/** A manual save");
ok(remoteEntry.includes("isFcsFile(entry.path)"), "openRemoteEntry local branch checks isFcsFile");
ok(remoteEntry.includes("importFcsFile(entry.path)"), "openRemoteEntry FCS branch imports as a flow sample");
ok(
  remoteEntry.indexOf("isFcsFile(entry.path)") < remoteEntry.indexOf("openProjectsOrSay"),
  "openRemoteEntry tests FCS before the project opener",
);

// Module-off is explained as such — before any import attempt — and
// the importer's own copy never calls the file damaged.
const docImport = readFileSync("src/store/document-import.ts", "utf8");
const importer = seg(docImport, "const importFcsFile", "const importFcs =");
ok(importer.includes("FlowJo Module Is Off"), "importFcsFile module-off dialog is named");
ok(
  importer.indexOf("isFlowEnabled()") < importer.indexOf("executeImportFcs"),
  "importFcsFile checks the module before importing",
);
ok(!/damaged/i.test(importer), "importFcsFile copy never claims damaged");

// ---------------------------------------------------------- Part 2
// Seeded synthetic oracle: observed = true x SPILL31 (rows = source
// fluorochrome, cols = detector), compensation must recover
// true = observed x SPILL31^-1. Independent inverse via Cramer
// (det/adjugate), never the app's Gauss-Jordan invertMatrix.
const PARAMS = ["FSC-A", "SSC-A", "FITC-A", "PE-A", "APC-A"];
const FLUORS = ["FITC-A", "PE-A", "APC-A"];
const SPILL31 = [
  [1.0, 0.18, 0.03],
  [0.06, 1.0, 0.12],
  [0.02, 0.04, 1.0],
];
// [count, true FITC/PE/APC medians] — 500 DN, 400 FITC-only,
// 300 PE-only, 200 FITC+PE+ double-positive, 100 APC-only.
const POPS: [number, [number, number, number]][] = [
  [500, [100, 100, 100]],
  [400, [10000, 100, 100]],
  [300, [100, 8000, 100]],
  [200, [10000, 8000, 100]],
  [100, [100, 100, 12000]],
];
const TOTAL = POPS.reduce((s, [c]) => s + c, 0); // 1500

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261231);
let spare: number | null = null;
const gauss = () => {
  if (spare !== null) {
    const v = spare;
    spare = null;
    return v;
  }
  let u = 0;
  let v = 0;
  let s = 0;
  do {
    u = rand() * 2 - 1;
    v = rand() * 2 - 1;
    s = u * u + v * v;
  } while (s >= 1 || s === 0);
  const mul = Math.sqrt((-2 * Math.log(s)) / s);
  spare = v * mul;
  return u * mul;
};
const rawCols: Float32Array[] = PARAMS.map(() => new Float32Array(TOTAL));
{
  let e = 0;
  for (const [count, medians] of POPS) {
    for (let k = 0; k < count; k++, e++) {
      const trueVals = medians.map((m) => m * Math.exp(0.25 * gauss()));
      const observed = [0, 1, 2].map((i) => trueVals.reduce((sum, t, j) => sum + t * SPILL31[j][i], 0));
      rawCols[0][e] = 50000 * Math.exp(0.25 * gauss());
      rawCols[1][e] = 20000 * Math.exp(0.3 * gauss());
      observed.forEach((v, i) => {
        rawCols[i + 2][e] = v;
      });
    }
  }
}

function oracleInverse(m: number[][]): number[][] {
  const det = (a: number[][]) =>
    a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) -
    a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) +
    a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  const d = det(m);
  const inv: number[][] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const rows = [0, 1, 2].filter((r) => r !== j);
      const cols = [0, 1, 2].filter((c) => c !== i);
      const minor = m[rows[0]][cols[0]] * m[rows[1]][cols[1]] - m[rows[0]][cols[1]] * m[rows[1]][cols[0]];
      inv[i][j] = (((i + j) % 2 === 0 ? 1 : -1) * minor) / d;
    }
  }
  return inv;
}
const oracleInv = oracleInverse(SPILL31);
for (let i = 0; i < 3; i++) {
  for (let j = 0; j < 3; j++) {
    const v = SPILL31[i].reduce((s, x, k) => s + x * oracleInv[k][j], 0);
    ok(Math.abs(v - (i === j ? 1 : 0)) < 1e-12, `oracle self-check S*S^-1 [${i}][${j}]`);
  }
}

// The app's own inverse agrees with the independent oracle inverse.
const appInv = invertMatrix(SPILL31);
for (let i = 0; i < 3; i++) {
  for (let j = 0; j < 3; j++) {
    ok(Math.abs(appInv[i][j] - oracleInv[i][j]) < 1e-9, `app inverse == oracle inverse [${i}][${j}]`);
  }
}

// $SPILLOVER flat keyword round-trips through the production parser.
const parsed = parseSpilloverKeyword("3," + FLUORS.join(",") + "," + SPILL31.flat().join(","));
assert.deepEqual(parsed.fluorochromes, FLUORS);
n++;
assert.deepEqual(parsed.matrix, SPILL31);
n++;

// Per-event compensated values vs the oracle (sampled across every
// cluster boundary), FSC/SSC bit-identical passthrough.
const compCols = compensateColumns(rawCols, PARAMS, FLUORS, SPILL31);
const SAMPLED = [0, 499, 500, 899, 900, 1199, 1200, 1399, 1400, 1499];
for (const e of SAMPLED) {
  for (let i = 0; i < 3; i++) {
    const expected = [0, 1, 2].reduce((s, j) => s + rawCols[j + 2][e] * oracleInv[j][i], 0);
    const got = compCols[i + 2][e];
    ok(Math.abs(got - expected) < 0.02 + 1e-4 * Math.abs(expected), `event ${e} fluor ${i}: got ${got} want ${expected}`);
  }
  ok(compCols[0][e] === rawCols[0][e] && compCols[1][e] === rawCols[1][e], `event ${e} FSC/SSC passthrough bit-identical`);
}

// Nested hierarchy on compensated columns: exact counts (clusters
// sit >9 sigma from the 1000 gate), %Total/%Parent propagation.
const populations = [
  { id: "all", name: "All events", parentId: null },
  { id: "fitc", name: "FITC+", parentId: "all", predicate: { kind: "range" as const, param: "FITC-A", min: 1000 } },
  { id: "pe", name: "PE+", parentId: "all", predicate: { kind: "range" as const, param: "PE-A", min: 1000 } },
  { id: "apc", name: "APC+", parentId: "all", predicate: { kind: "range" as const, param: "APC-A", min: 1000 } },
  { id: "dp", name: "FITC+PE+", parentId: "fitc", predicate: { kind: "range" as const, param: "PE-A", min: 1000 } },
  {
    id: "dp-not-apc",
    name: "FITC+PE+APC-",
    parentId: "dp",
    predicate: { kind: "boolean" as const, op: "not" as const, populationIds: ["apc"] },
  },
];
const statsOn = (cols: Float32Array[]) =>
  computePopulationStats(cols, PARAMS, populations, resolvePopulationIndices(cols, PARAMS, populations));
const compStats = statsOn(compCols);
const byName = Object.fromEntries(compStats.map((s) => [s.name, s]));
const wantCounts: Record<string, number> = {
  "All events": 1500,
  "FITC+": 600,
  "PE+": 500,
  "APC+": 100,
  "FITC+PE+": 200,
  "FITC+PE+APC-": 200,
};
for (const [name, want] of Object.entries(wantCounts)) {
  ok(byName[name].count === want, `${name} count ${byName[name].count} == ${want}`);
}
ok(Math.abs(byName["FITC+PE+"].pctParent - (200 / 600) * 100) < 1e-9, "DP %Parent is 200/600");
ok(Math.abs(byName["FITC+PE+"].pctTotal - (200 / 1500) * 100) < 1e-9, "DP %Total is 200/1500");
ok(Math.abs(byName["FITC+PE+APC-"].pctParent - 100) < 1e-9, "DP-NOT-APC %Parent is 100");

// Uncompensated PE+ is inflated by FITC spillover (18% of ~10000
// FITC-only events crosses the 1000 gate): raw PE+ dwarfs the true
// 500, compensated PE+ is exact.
const rawStats = statsOn(rawCols);
const rawPe = rawStats.find((s) => s.name === "PE+")!;
ok(rawPe.count > byName["PE+"].count + 300, `raw PE+ inflated (${rawPe.count} vs true 500)`);

console.log(`plane31/flowjo-chain: ${n} passed`);
