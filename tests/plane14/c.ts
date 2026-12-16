/// <reference types="node" />
// Lane C (plane14/cr-flow-files) — Round 14 remainder verification +
// focused bug-hunt pin. Base: origin/main 6458ce43 (2.6.1 build 74).
// Standalone: node --import tsx tests/plane14/c.ts
// FIX pins fail on base, pass on head. CONTROL pins pass on both.
// test:plane14 wiring is deferred to Atlas at drain (shared
// tests/checks.ts is never edited from a lane branch).
//
// Derivation: the #216 flow/files/import cluster (Med 1,2,3,4,6,7,11-19,
// 23-27,53,61,63; Low 19,28-42,87,91,92,93,163,164,186,198-203,210,300)
// is fully dispositioned by #220/#221/#224 (merged) and open #236 —
// see the PR body. The three R13 seeds re-verify as still-real but
// cross-lane (Low91 checks.ts fixture, Low104 native/Rust save lock,
// Low277 whole-file assertions in tests/plane2 + main.rs); their
// production sides are CONTROL-pinned here where provable. With the
// cluster exhausted, this lane's fix is bug-hunt defect BUG14-C1:
// smoothGrid's kernel is unbounded in sigma (src/flow/density.ts) —
// sigma 1e6 takes seconds per cell on a 2x2 grid and 1e9 throws
// RangeError, while sibling helpers were clamped under bug138.
import { ok, strictEqual, deepStrictEqual } from "node:assert/strict";
import JSZip from "jszip";
import { pointDensities, smoothGrid } from "../../src/flow/density";
import { parseXlsx } from "../../src/lib/tabular-import";

let pass = 0;
let fail = 0;
const check = (name: string, fn: () => void | Promise<void>) => {
  return (async () => {
    try {
      await fn();
      pass++;
      console.log(`ok   ${name}`);
    } catch (err) {
      fail++;
      console.log(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  })();
};
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;

// ── BUG14-C1: smoothGrid kernel bounded by grid extent ─────────────────
await check("BUG14-C1: huge sigma (1e9) no longer throws RangeError", () => {
  const out = smoothGrid([[0, 10, 0], [10, 50, 10], [0, 10, 0]], 1e9);
  strictEqual(out.length, 3);
  ok(out.flat().every((v) => Number.isFinite(v)), "all cells finite");
});
await check("BUG14-C1: absurd sigma (1e6) completes promptly and preserves mass", () => {
  const counts = [[1, 2], [3, 4]];
  const started = Date.now();
  const out = smoothGrid(counts, 1e6);
  ok(Date.now() - started < 1000, "well under the multi-second base run");
  const total = out.flat().reduce((s, v) => s + v, 0);
  ok(near(total, 10, 1e-6), `mass preserved (got ${total})`);
  // A flat blur of a 2x2 grid lands every cell near the global mean 2.5.
  ok(out.flat().every((v) => Math.abs(v - 2.5) < 0.05), "cells near global mean");
});
await check("BUG14-C1: constant grid stays constant at any sigma", () => {
  const out = smoothGrid([[7, 7, 7], [7, 7, 7]], 1e9);
  ok(out.flat().every((v) => near(v, 7, 1e-9)), "constant stays constant");
});
// CONTROLs: ordinary sigmas are bit-identical to the base implementation
// (values recorded from origin/main 6458ce43).
await check("CONTROL: sigma 1.5 on 3x3 bit-identical to base", () => {
  deepStrictEqual(smoothGrid([[0, 10, 0], [10, 50, 10], [0, 10, 0]], 1.5), [
    [9.906565547785709, 10.046470830868905, 9.906565547785709],
    [10.046470830868907, 10.187854485381548, 10.046470830868907],
    [9.906565547785707, 10.046470830868905, 9.906565547785707],
  ]);
});
await check("CONTROL: sigma 2 on 2x2 bit-identical to base", () => {
  deepStrictEqual(smoothGrid([[1, 2], [3, 4]], 2), [
    [2.489399843732962, 2.496466614577655],
    [2.5035333854223465, 2.5106001562670395],
  ]);
});
await check("CONTROL: sigma 0 / negative / NaN / Infinity pass through", () => {
  const counts = [[1, 2], [3, 4]];
  deepStrictEqual(smoothGrid(counts, 0), counts);
  deepStrictEqual(smoothGrid(counts, -1), counts);
  deepStrictEqual(smoothGrid(counts, NaN), counts);
  deepStrictEqual(smoothGrid(counts, Infinity), counts);
  deepStrictEqual(smoothGrid([[1, 2]], Number.MIN_VALUE), [[1, 2]]);
});
await check("CONTROL: pointDensities still normalises by the smoothed peak", () => {
  const smoothed = smoothGrid([[0, 10, 0], [10, 50, 10], [0, 10, 0]], 1.5);
  const d = pointDensities(new Float32Array([1]), new Float32Array([1]), smoothed, [0, 1, 2, 3], [0, 1, 2, 3]);
  ok(d[0] > 0 && d[0] <= 1, `density in (0,1] (got ${d[0]})`);
});

// ── Low91 production CONTROL: shared-string indices must be plain
// decimal integers. "2.9"/"2abc" are rejected (blank + note) even when
// index 2 EXISTS — production already behaves; the weak fixture lives
// in shared tests/checks.ts (remaining, Atlas wiring lane).
async function xlsxWithIndex(v: string): Promise<{ rows: string[][]; notes: string[] }> {
  const zip = new JSZip();
  zip.file("xl/workbook.xml", `<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`);
  zip.file("xl/sharedStrings.xml", `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Zero</t></si><si><t>One</t></si><si><t>Two</t></si></sst>`);
  zip.file("xl/worksheets/sheet1.xml", `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>${v}</v></c></row></sheetData></worksheet>`);
  const parsed = await parseXlsx(await zip.generateAsync({ type: "uint8array" }));
  return { rows: parsed.sheet.rows, notes: parsed.notes };
}
await check("CONTROL Low91-prod: index '2' resolves, '2.9'/'2abc' rejected with index 2 present", async () => {
  deepStrictEqual((await xlsxWithIndex("2")).rows, [["Two"]]);
  for (const bad of ["2.9", "2abc"]) {
    const r = await xlsxWithIndex(bad);
    deepStrictEqual(r.rows, [[""]], `${bad} must blank, not truncate to index 2`);
    ok(r.notes.some((n) => n.includes("shared string")), `${bad} note names shared string`);
  }
});

console.log(`plane14/c pins: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exitCode = 1;
