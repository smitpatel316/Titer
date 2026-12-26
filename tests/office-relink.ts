/// <reference types="node" />
// Roadmap P1-4 regression suite: Word (.docx) & PowerPoint (.pptx) embedded
// .hlx project snapshot + manifest + in-place PNG relink preserving every
// byte of user-edited XML prose.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { buildOfficeDocument } from "../src/lib/office-export";
import {
  extractTiterProjectFromOffice,
  inspectOfficeDocument,
  TITER_MANIFEST_FILE,
  TITER_PROJECT_FILE,
  updateOfficeDocumentGraphs,
} from "../src/lib/office-relink";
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

// Minimal valid 1x1 PNG buffers with distinct payload bytes so we can verify
// exact image replacement. Real chunk stream (IHDR/IDAT/IEND with CRCs) —
// assertPng walks it since sweep 175 D6; the tag rides a tEXt chunk.
const crc32 = (bytes: Uint8Array): number => {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: number[]): number[] => {
  const body = [...type].map((ch) => ch.charCodeAt(0)).concat(data);
  const len = data.length;
  const crc = crc32(new Uint8Array(body));
  return [
    (len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff,
    ...body,
    (crc >>> 24) & 0xff, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff,
  ];
};
const makePng = (tag: number): Uint8Array =>
  new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    // IHDR: 100x80, 8-bit RGBA
    ...chunk("IHDR", [0, 0, 0, 100, 0, 0, 0, 80, 8, 6, 0, 0, 0]),
    ...chunk("tEXt", [0x74, 0x61, 0x67, 0, tag]),
    // IDAT: zlib stored block, one scanline-ish payload (CRC is what matters here)
    ...chunk("IDAT", [0x78, 0x01, 0x01, 0x01, 0x00, 0xfe, 0xff, 0x00, 0x00, 0x01, 0x00, 0x01]),
    ...chunk("IEND", []),
  ]);

const pngV1 = makePng(1);
const pngV2 = makePng(2);
const hlxV1 = new TextEncoder().encode(JSON.stringify({ version: 1, nodes: { g1: { name: "Dose Response v1" } } }));
const hlxV2 = new TextEncoder().encode(JSON.stringify({ version: 1, nodes: { g1: { name: "Dose Response v2" } } }));

await check("DOCX embed writes manifest + .hlx, extracts exact .hlx, relinks PNG preserving user XML", async () => {
  const docx = await buildOfficeDocument("word", {
    png: pngV1,
    title: "Figure 1",
    widthPx: 600,
    heightPx: 400,
    dpi: 300,
    insert: "embed",
    graphId: "graph-abc",
    projectBytes: hlxV1,
  });

  // Simulate the scientist editing manuscript prose in Word.
  const editZip = await JSZip.loadAsync(docx);
  const originalDocXml = await editZip.file("word/document.xml")!.async("string");
  const editedDocXml = originalDocXml.replace(
    "</w:body>",
    '<w:p><w:r><w:t>Author edited results paragraph — MUST stay byte-identical!</w:t></w:r></w:p></w:body>',
  );
  editZip.file("word/document.xml", editedDocXml);
  const userEditedDocx = await editZip.generateAsync({ type: "uint8array" });

  // Inspect + extract embedded .hlx
  const info = await inspectOfficeDocument(userEditedDocx);
  strictEqual(info.format, "docx");
  strictEqual(info.hasEmbeddedProject, true);
  strictEqual(info.graphs.length, 1);
  strictEqual(info.graphs[0]!.graphId, "graph-abc");
  ok(info.manifest?.projectFile === TITER_PROJECT_FILE);

  const extracted = await extractTiterProjectFromOffice(userEditedDocx);
  deepStrictEqual(extracted.projectBytes, hlxV1);

  // Re-link updated graph PNG + updated .hlx in place
  const updated = await updateOfficeDocumentGraphs(
    userEditedDocx,
    [{ graphId: "graph-abc", png: pngV2, title: "Figure 1 (rev 2)" }],
    hlxV2,
  );
  strictEqual(updated.updatedCount, 1);
  deepStrictEqual(updated.unmatchedIds, []);

  // Verify updated PNG + .hlx landed AND user prose is byte-identical!
  const outZip = await JSZip.loadAsync(updated.bytes);
  deepStrictEqual(await outZip.file("word/media/image1.png")!.async("uint8array"), pngV2);
  deepStrictEqual(await outZip.file(`word/embeddings/${TITER_PROJECT_FILE}`)!.async("uint8array"), hlxV2);
  strictEqual(await outZip.file("word/document.xml")!.async("string"), editedDocXml);
  const outManifest = JSON.parse(await outZip.file(`word/embeddings/${TITER_MANIFEST_FILE}`)!.async("string"));
  strictEqual(outManifest.graphs[0].title, "Figure 1 (rev 2)");
  ok(typeof outManifest.projectSha256 === "string" && outManifest.projectSha256.length === 64);
});

await check("PPTX embed + extract + relink round-trips cleanly", async () => {
  const pptx = await buildOfficeDocument("powerpoint", {
    png: pngV1,
    title: "Slide Graph",
    widthPx: 600,
    heightPx: 400,
    dpi: 300,
    insert: "embed",
    graphId: "slide-g1",
    projectBytes: hlxV1,
  });
  const info = await inspectOfficeDocument(pptx);
  strictEqual(info.format, "pptx");
  strictEqual(info.hasEmbeddedProject, true);
  deepStrictEqual((await extractTiterProjectFromOffice(pptx)).projectBytes, hlxV1);

  const relinked = await updateOfficeDocumentGraphs(pptx, [{ graphId: "slide-g1", png: pngV2 }], hlxV2);
  strictEqual(relinked.updatedCount, 1);
  const outZip = await JSZip.loadAsync(relinked.bytes);
  deepStrictEqual(await outZip.file("ppt/media/image1.png")!.async("uint8array"), pngV2);
  deepStrictEqual(await outZip.file(`ppt/embeddings/${TITER_PROJECT_FILE}`)!.async("uint8array"), hlxV2);
});

await check("loud refusals on corrupt ZIP, missing project, and non-PNG replacement", async () => {
  let err1 = "";
  try {
    await inspectOfficeDocument(new Uint8Array([1, 2, 3, 4]));
  } catch (e) {
    err1 = (e as Error).message;
  }
  ok(err1.includes("ZIP/OOXML"), err1);

  const plainDocx = await buildOfficeDocument("word", {
    png: pngV1,
    title: "Static",
    widthPx: 600,
    heightPx: 400,
    dpi: 300,
    insert: "picture",
  });
  let err2 = "";
  try {
    await extractTiterProjectFromOffice(plainDocx);
  } catch (e) {
    err2 = (e as Error).message;
  }
  ok(err2.includes("does not contain an embedded Titer project"), err2);

  let err3 = "";
  try {
    await updateOfficeDocumentGraphs(plainDocx, [{ imageIndex: 1, png: new Uint8Array([0, 1, 2]) }]);
  } catch (e) {
    err3 = (e as Error).message;
  }
  ok(err3.includes("not a valid PNG"), err3);
});

await check("sweep176 E11: ambiguous relink candidates are unmatched, not guessed", async () => {
  const inspection = (graphs: unknown[]) =>
    ({
      format: "docx", manifest: null, graphs, hasEmbeddedProject: true, hashMismatches: [],
    }) as never;
  const entry = (imageIndex: number, title: string, graphId?: string) => ({
    imageIndex,
    mediaPath: `word/media/image${imageIndex}.png`,
    title,
    ...(graphId ? { graphId } : {}),
  });
  // Duplicate local ids.
  const dupId = planOfficeRelink(inspection([entry(1, "Fig", "g1")]), [
    { id: "g1", title: "Fig" },
    { id: "g1", title: "Fig copy" },
  ]);
  strictEqual(dupId.rows[0]!.status, "unmatched");
  strictEqual(dupId.rows[0]!.selectable, false);
  ok(dupId.rows[0]!.reason?.includes("Multiple open local graphs share id"));
  // Two embedded entries sharing a title, one local graph.
  const sharedTitle = planOfficeRelink(inspection([entry(1, "Fig"), entry(2, "Fig")]), [
    { id: "g1", title: "Fig" },
  ]);
  strictEqual(sharedTitle.selectableCount, 0);
  ok(sharedTitle.rows.every((r) => r.status === "unmatched" && r.reason?.includes("share title")));
});

await check("sweep176 E12: empty-IDAT / second-IHDR / oversized-IEND PNGs refused", async () => {
  const docx = await buildOfficeDocument("word", {
    png: pngV1, title: "Figure 1", widthPx: 600, heightPx: 400, dpi: 300,
    insert: "embed", graphId: "graph-abc", projectBytes: hlxV1,
  });
  const ihdr = chunk("IHDR", [0, 0, 0, 100, 0, 0, 0, 80, 8, 6, 0, 0, 0]);
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const badPngs = [
    new Uint8Array([...sig, ...ihdr, ...chunk("IDAT", []), ...chunk("IEND", [])]),
    new Uint8Array([...sig, ...ihdr, ...ihdr, ...chunk("IDAT", [0x78, 0x01, 1, 0]), ...chunk("IEND", [])]),
    new Uint8Array([...sig, ...ihdr, ...chunk("IDAT", [0x78, 0x01, 1, 0]), ...chunk("IEND", [0])]),
  ];
  for (const bad of badPngs) {
    let err = "";
    try {
      await updateOfficeDocumentGraphs(docx, [{ graphId: "graph-abc", png: bad }]);
    } catch (e) {
      err = (e as Error).message;
    }
    ok(err.includes("not a valid PNG"), err || "accepted a broken PNG");
  }
});

await check("GUI relink embeds the full payload like the MCP path (sweep 176 D7)", () => {
  const gui = readFileSync("src/store/document-import.ts", "utf8");
  const exportState = gui.slice(gui.indexOf("const exportState = {"), gui.indexOf("renderOfficeRelinkUpdates(exportState"));
  for (const field of ["projectName", "scripts", "savedLayouts", "tableFolders", "fileUnknowns", "projectUnknowns"])
    ok(exportState.includes(`${field}: state.${field}`), `GUI exportState must carry ${field} into officeProjectBytes`);
  const mcp = readFileSync("src/store/mcp-export.ts", "utf8");
  ok(mcp.includes("officeProjectBytes(state)"), "MCP relink embeds via the same officeProjectBytes");
});

console.log(`\n${checks - failures}/${checks} checks passed.`);
process.exit(failures ? 1 : 0);
