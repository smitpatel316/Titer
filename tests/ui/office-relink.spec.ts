import { expect, test } from "./fixtures";
import JSZip from "jszip";
import { buildOfficeDocument } from "../../src/lib/office-export";
import {
  extractTiterProjectFromOffice,
  inspectOfficeDocument,
  updateOfficeDocumentGraphs,
} from "../../src/lib/office-relink";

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

test("Word embed -> extract .hlx -> relink PNG preserves user prose", async () => {
  const hlx = new TextEncoder().encode(JSON.stringify({ version: 1, nodes: {} }));
  const docx = await buildOfficeDocument("word", {
    png: makePng(1),
    title: "Plot A",
    widthPx: 600,
    heightPx: 450,
    dpi: 300,
    insert: "embed",
    graphId: "g-1",
    projectBytes: hlx,
  });

  const z = await JSZip.loadAsync(docx);
  const edited = (await z.file("word/document.xml")!.async("string")).replace(
    "</w:body>",
    "<w:p><w:r><w:t>Keep me</w:t></w:r></w:p></w:body>",
  );
  z.file("word/document.xml", edited);
  const userDoc = await z.generateAsync({ type: "uint8array" });

  const info = await inspectOfficeDocument(userDoc);
  expect(info.hasEmbeddedProject).toBe(true);
  const ext = await extractTiterProjectFromOffice(userDoc);
  expect(Array.from(ext.projectBytes)).toEqual(Array.from(hlx));

  const nextPng = makePng(9);
  const updated = await updateOfficeDocumentGraphs(userDoc, [{ graphId: "g-1", png: nextPng }]);
  expect(updated.updatedCount).toBe(1);
  const outZip = await JSZip.loadAsync(updated.bytes);
  expect(await outZip.file("word/document.xml")!.async("string")).toBe(edited);
  expect(Array.from(await outZip.file("word/media/image1.png")!.async("uint8array"))).toEqual(Array.from(nextPng));
});

test("B1 wiring: picture send emits manifest and relinks in place", async () => {
  const docx = await buildOfficeDocument("word", {
    png: makePng(3), title: "Plot B", widthPx: 600, heightPx: 450, dpi: 300,
    insert: "picture", graphId: "g-2",
  });
  const info = await inspectOfficeDocument(docx);
  expect(info.manifest?.graphs[0]?.graphId).toBe("g-2");
  expect(info.hasEmbeddedProject).toBe(false);
  const updated = await updateOfficeDocumentGraphs(docx, [{ graphId: "g-2", png: makePng(4) }]);
  expect(updated.updatedCount).toBe(1);
});
