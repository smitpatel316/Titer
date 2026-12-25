import { expect, test } from "./fixtures";
import JSZip from "jszip";
import { buildOfficeDocument } from "../../src/lib/office-export";
import {
  extractTiterProjectFromOffice,
  inspectOfficeDocument,
  updateOfficeDocumentGraphs,
} from "../../src/lib/office-relink";

const makePng = (tag: number): Uint8Array => {
  const bytes = new Uint8Array(32);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, 120);
  view.setUint32(20, 90);
  bytes[24] = tag;
  return bytes;
};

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
