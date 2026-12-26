/// <reference types="node" />
// Roadmap P1-4b unit tests: planOfficeRelink over Word/PowerPoint inspections.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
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

// Real PNG chunk stream (IHDR/tEXt/IDAT/IEND with CRCs): assertPng
// walks it since sweep 175 D6; the tag rides the tEXt chunk.
const crc32 = (bytes: Uint8Array): number => {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
};
const pngChunk = (type: string, data: number[]): number[] => {
  const body = [...type].map((ch) => ch.charCodeAt(0)).concat(data);
  const crc = crc32(new Uint8Array(body));
  return [
    (data.length >>> 24) & 0xff, (data.length >>> 16) & 0xff, (data.length >>> 8) & 0xff, data.length & 0xff,
    ...body,
    (crc >>> 24) & 0xff, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff,
  ];
};
const makePng = (tag: number): Uint8Array =>
  new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...pngChunk("IHDR", [0, 0, 0, 100, 0, 0, 0, 80, 8, 6, 0, 0, 0]),
    ...pngChunk("tEXt", [0x74, 0x61, 0x67, 0, tag]),
    ...pngChunk("IDAT", [0x78, 0x01, 0x01, 0x01, 0x00, 0xfe, 0xff, 0x00, 0x00, 0x01, 0x00, 0x01]),
    ...pngChunk("IEND", []),
  ]);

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

await check("sweep176 C12: selection survives equivalent recomputes; select-all means updates", () => {
  const src = readFileSync("src/components/office-relink-dialog.tsx", "utf8");
  ok(src.includes("planSignature"));
  ok(src.includes("appliedSignatureRef"));
  ok(src.includes("Select all updates"));
  ok(src.split('r.status === "changed"').length >= 3);
});

console.log(`\n${checks - failures}/${checks} checks passed.`);
process.exit(failures ? 1 : 0);
