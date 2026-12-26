/// <reference types="node" />
// D4-3b regression tests: multi-sheet Excel refresh & linked-source diff tracker.
// Run: node --import tsx tests/linked-sheet-refresh.ts
import { ok, strictEqual } from "node:assert/strict";
import JSZip from "jszip";
import {
  refreshLinkedWorkbookSheets,
  refreshLinkedXlsxBytes,
  type LinkedSheetBinding,
} from "../src/lib/linked-sheet-refresh";
import type { ProjectNode } from "../src/store/types";

async function makeWorkbook(sheet2Val: string, sheet1Rows: string[][] = [["Title", "Val"], ["1", "10"]]): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Plate1" sheetId="1" r:id="rId1"/>
    <sheet name="Plate2" sheetId="2" r:id="rId2"/>
    <sheet name="Meta" sheetId="3" r:id="rId3"/>
  </sheets>
</workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
</Relationships>`,
  );
  const sheetXml = (rows: string[][]) =>
    `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>` +
    rows
      .map(
        (r, ri) =>
          `<row r="${ri + 1}">` +
          r
            .map((v, ci) => `<c r="${String.fromCharCode(65 + ci)}${ri + 1}" t="inlineStr"><is><t>${v}</t></is></c>`)
            .join("") +
          `</row>`,
      )
      .join("") +
    `</sheetData></worksheet>`;
  zip.file("xl/worksheets/sheet1.xml", sheetXml(sheet1Rows));
  zip.file("xl/worksheets/sheet2.xml", sheetXml([["Title", "Val"], ["1", sheet2Val]]));
  zip.file("xl/worksheets/sheet3.xml", sheetXml([["Key", "Val"], ["Lab", "Bio"]]));
  return zip.generateAsync({ type: "uint8array" });
}

const baseNodes: Record<string, ProjectNode> = {
  t1: { id: "t1", type: "table", name: "Plate 1", parentId: null, tableType: "column", data: { columns: ["Title", "Val"], rows: [["1", "10"]] } },
  t2: { id: "t2", type: "table", name: "Plate 2", parentId: null, tableType: "column", data: { columns: ["Title", "Val"], rows: [["1", "20"]] } },
  t3: { id: "t3", type: "table", name: "Meta", parentId: null, tableType: "column", data: { columns: ["Key", "Val"], rows: [["Lab", "Bio"]] } },
  t4: { id: "t4", type: "table", name: "Deleted", parentId: null, tableType: "column", data: { columns: ["Title", "Val"], rows: [["1", "10"]] } },
};

const bindings: LinkedSheetBinding[] = [
  { nodeId: "t1", sourcePath: "/lab/run.xlsx", sheetName: "Plate1" },
  { nodeId: "t2", sourcePath: "/lab/run.xlsx", sheetName: "Plate2" },
  { nodeId: "t3", sourcePath: "/lab/run.xlsx", sheetName: "Meta" },
];

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
}

await check("refreshLinkedXlsxBytes updates only changed sheet 2 and preserves sibling refs", async () => {
  const bytes = await makeWorkbook("99");
  const res = await refreshLinkedXlsxBytes(baseNodes, bindings, bytes);
  strictEqual(res.updatedCount, 1);
  strictEqual(res.unchangedCount, 2);
  strictEqual(res.missingCount, 0);
  strictEqual(res.nodes.t1, baseNodes.t1, "unchanged sheet 1 must preserve reference");
  strictEqual(res.nodes.t3, baseNodes.t3, "unchanged sheet 3 must preserve reference");
  ok(res.nodes.t2 !== baseNodes.t2);
  strictEqual(res.nodes.t2!.data!.rows[0]![1], "99");
  strictEqual(res.previousNodes.t2!.data!.rows[0]![1], "20");
  strictEqual(res.deltas.find((d) => d.nodeId === "t2")!.changedCells, 1);
});

await check("missing sheet reports missing-sheet loudly and onlySheets filters scope", () => {
  const res = refreshLinkedWorkbookSheets(
    baseNodes,
    [...bindings, { nodeId: "t4", sourcePath: "/lab/run.xlsx", sheetName: "Deleted" }],
    { Plate1: { columns: ["Title", "Val"], rows: [["1", "10"]] } },
    { onlySheets: ["Plate1", "Deleted"] },
  );
  strictEqual(res.unchangedCount, 1);
  strictEqual(res.missingCount, 1);
  strictEqual(res.deltas.length, 2);
});

await check("formatted-but-blank sheet is empty-sheet and leaves the table untouched (sweep 176 D4)", async () => {
  const bytes = await makeWorkbook("20", [["", ""], ["", ""]]);
  const res = await refreshLinkedXlsxBytes(baseNodes, bindings, bytes);
  strictEqual(res.nodes.t1, baseNodes.t1, "blank formatted sheet must not wipe the linked table");
  strictEqual(res.deltas.find((d) => d.nodeId === "t1")!.status, "empty-sheet");
  strictEqual(res.updatedCount, 0);
});

console.log(`\n${passed}/${passed} checks passed.`);
