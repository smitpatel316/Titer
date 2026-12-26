/// <reference types="node" />
// Roadmap P1-4b unit tests: planOfficeRelink over Word/PowerPoint inspections.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import JSZip from "jszip";
import { buildOfficeDocument } from "../src/lib/office-export";
import { inspectOfficeDocument, sha256Hex } from "../src/lib/office-relink";
import { planOfficeRelink } from "../src/lib/office-relink-plan";

let checks = 0;
let failures = 0;
const check = async (name: string, fn: () => Promise<void> | void) => {
  checks++;
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failures++;
    console.log(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};

const makePng = (tag: number): Uint8Array => {
  const bytes = new Uint8Array(32);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, 100);
  view.setUint32(20, 80);
  bytes[24] = tag;
  return bytes;
};

const pngV1 = makePng(1);
const pngV2 = makePng(2);
const hlx = new TextEncoder().encode(JSON.stringify({ version: 1 }));

await check("detects matched, changed, and unmatched rows with exact counts", async () => {
  const docx = await buildOfficeDocument("word", {
    png: pngV1,
    title: "Dose Curve",
    widthPx: 600,
    heightPx: 400,
    dpi: 300,
    insert: "embed",
    graphId: "g-1",
    projectBytes: hlx,
  });
  const inspection = await inspectOfficeDocument(docx);
  const hashV1 = await sha256Hex(pngV1);
  const hashV2 = await sha256Hex(pngV2);

  const matchedPlan = planOfficeRelink(inspection, [
    { id: "g-1", title: "Dose Curve", pngSha256: hashV1 },
  ]);
  strictEqual(matchedPlan.format, "docx");
  strictEqual(matchedPlan.hasEmbeddedProject, true);
  strictEqual(matchedPlan.counts.matched, 1);
  strictEqual(matchedPlan.rows[0]!.status, "matched");
  strictEqual(matchedPlan.rows[0]!.selectable, true);

  const changedPlan = planOfficeRelink(inspection, [
    { id: "g-1", title: "Dose Curve v2", pngSha256: hashV2 },
  ]);
  strictEqual(changedPlan.counts.changed, 1);
  strictEqual(changedPlan.rows[0]!.status, "changed");
  strictEqual(changedPlan.rows[0]!.selectable, true);

  const unmatchedPlan = planOfficeRelink(inspection, [
    { id: "g-other", title: "Dose Curve", pngSha256: hashV2 },
  ]);
  // When graphId is present, title fallback must NOT fire.
  strictEqual(unmatchedPlan.counts.unmatched, 1);
  strictEqual(unmatchedPlan.rows[0]!.selectable, false);
});

await check("locks tampered image with hash-mismatch and selectable=false", async () => {
  const docx = await buildOfficeDocument("word", {
    png: pngV1,
    title: "Survival",
    widthPx: 500,
    heightPx: 300,
    dpi: 300,
    insert: "embed",
    graphId: "g-surv",
    projectBytes: hlx,
  });
  const zip = await JSZip.loadAsync(docx);
  zip.file("word/media/image1.png", pngV2); // user replaced image externally
  const tampered = await zip.generateAsync({ type: "uint8array" });

  const inspection = await inspectOfficeDocument(tampered);
  ok(inspection.hashMismatches.includes("word/media/image1.png"));
  const plan = planOfficeRelink(inspection, [
    { id: "g-surv", title: "Survival", pngSha256: await sha256Hex(pngV2) },
  ]);
  strictEqual(plan.counts["hash-mismatch"], 1);
  strictEqual(plan.rows[0]!.status, "hash-mismatch");
  strictEqual(plan.rows[0]!.selectable, false);
  strictEqual(plan.selectableCount, 0);
});

await check("falls back to unique title when graphId is absent and tracks missing .hlx", async () => {
  const pptx = await buildOfficeDocument("powerpoint", {
    png: pngV1,
    title: "Legacy Plot",
    widthPx: 500,
    heightPx: 300,
    dpi: 300,
    insert: "picture",
  });
  const inspection = await inspectOfficeDocument(pptx);
  strictEqual(inspection.hasEmbeddedProject, false);
  const plan = planOfficeRelink(inspection, [
    { id: "g-legacy", title: "Image 1" },
  ]);
  strictEqual(plan.format, "pptx");
  strictEqual(plan.hasEmbeddedProject, false);
  deepStrictEqual(plan.counts, { matched: 0, changed: 1, unmatched: 0, "hash-mismatch": 0 });
  strictEqual(plan.rows[0]!.localGraphId, "g-legacy");
});

console.log(`\n${checks - failures}/${checks} checks passed.`);
process.exit(failures ? 1 : 0);
