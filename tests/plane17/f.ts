/// <reference types="node" />
// Round 17 Lane F pins (docs/pins OPEN cluster):
// Low#18 / Low#88 / Low#91 Atlas patches (applied in staging 1c00b15d,
// NOT on main — checks.ts/.gitattributes are Atlas-owned, patch text
// refreshed in docs/coderabbit-atlas-patches-r17.md), plus the 26
// shared-checks strengthening rows roster recorded there.
// Standalone: `node --import tsx tests/plane17/f.ts`.
//
// Production on main is already correct for all three rows, so the
// behavioural checks are controls (pass on base and head); each
// carries an effectiveness self-test so it cannot pass vacuously
// (wrong-count note / forged checksum). The doc checks fail on base
// (file absent) and pass on head — that is this lane's deliverable.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { importTabularFile, parseXlsx } from "../../src/lib/tabular-import";

let n = 0;
const check = (name: string, fn: () => void | Promise<void>) => {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      n++;
      console.log(`ok ${n} - ${name}`);
    });
};

const root = fileURLToPath(new URL("../../", import.meta.url));

// ── Low#88 control: exact empty-row counts (pass on base and head) ────
await check("Low88 control: import notes exact singular/plural empty-row counts", async () => {
  const blank = await importTabularFile("x.csv", "Title,A\nr1,1\n\nr3,3\n");
  deepStrictEqual(blank.data.rows, [
    ["r1", "1"],
    ["r3", "3"],
  ]);
  ok(
    blank.notes.some((note) => note.includes("1 empty row was skipped.")),
    `one-empty-row note missing: ${JSON.stringify(blank.notes)}`,
  );
  const trailing = await importTabularFile("x.csv", "Title,A\nr1,1\n\n\n");
  deepStrictEqual(trailing.data.rows, [["r1", "1"]]);
  ok(
    trailing.notes.some((note) => note.includes("2 empty rows were skipped.")),
    `two-empty-rows note missing: ${JSON.stringify(trailing.notes)}`,
  );
});

await check("Low88 effectiveness: exact assertion rejects a wrong-count note the weak includes() accepted", () => {
  const mutant = ["9 empty rows were skipped."];
  ok(
    mutant.some((note) => note.includes("empty row")),
    "self-test premise: the OLD weak assertion passes on the mutant note",
  );
  ok(
    !mutant.some((note) => note.includes("1 empty row was skipped.")),
    "the strengthened exact assertion must reject the mutant note",
  );
  ok(
    !mutant.some((note) => note.includes("2 empty rows were skipped.")),
    "the strengthened plural assertion must reject the mutant note",
  );
});

// ── Low#91 control: index 2 exists, non-decimal refs still blank ─────
await check("Low91 control: parseXlsx blanks 2.9/2abc even when shared-string index 2 exists", async () => {
  const ss =
    `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<si><t>Alpha</t></si><si><t>Beta</t></si><si><t>Two</t></si></sst>`;
  // Effectiveness premise: a parseInt-truncating parser WOULD read
  // index 2 = "Two" for E1/F1 — the fixture distinguishes it.
  strictEqual(parseInt("2.9", 10), 2, "self-test premise: parseInt truncates 2.9 to index 2");
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/><sheet name="A &amp; B" sheetId="2" r:id="rId2"/></sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>`,
  );
  zip.file(
    "xl/worksheets/sheet1.xml",
    `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>7</v></c><c r="C1" t="s"><v>-1</v></c><c r="D1" t="s"><v>abc</v></c><c r="E1" t="s"><v>2.9</v></c><c r="F1" t="s"><v>2abc</v></c></row></sheetData></worksheet>`,
  );
  zip.file("xl/worksheets/sheet2.xml", `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1"><v>9</v></c></row></sheetData></worksheet>`);
  zip.file("xl/sharedStrings.xml", ss);
  const parsed = await parseXlsx(await zip.generateAsync({ type: "uint8array" }));
  deepStrictEqual(parsed.sheet.rows, [["Alpha", "", "", "", "", ""]]);
  deepStrictEqual(parsed.otherSheets, ["A & B"]);
  ok(
    parsed.notes.some((note) => note.includes("5 cells referenced a shared string that isn't in the file")),
    `shared-string note missing: ${JSON.stringify(parsed.notes)}`,
  );
});

// ── Low#18 control: seq701 sums verify; forged entry rejected ────────
const verifySums = (dir: string, text: string): boolean => {
  for (const line of text.split("\n")) {
    const m = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
    if (!m) continue;
    const bytes = readFileSync(join(dir, m[2]));
    if (createHash("sha256").update(bytes).digest("hex") !== m[1]) return false;
  }
  return true;
};

await check("Low18 control: every seq701 SHA256SUMS entry verifies against committed bytes", () => {
  const dir = join(root, "qa/prism-11/seq701");
  const text = readFileSync(join(dir, "SHA256SUMS.txt"), "utf8");
  const entries = text.split("\n").filter((l) => /^[0-9a-f]{64} {2}/.test(l));
  ok(entries.length >= 40, `expected the full seq701 inventory (>=40 entries), got ${entries.length}`);
  ok(verifySums(dir, text), "a seq701 checksum entry does not match its committed bytes");
});

await check("Low18 effectiveness: verifier rejects a forged all-zero checksum", () => {
  const dir = join(root, "qa/prism-11/seq701");
  const forged = `${"0".repeat(64)}  CAPTURE-LOG.md\n`;
  ok(!verifySums(dir, forged), "verifier must reject a forged checksum (non-vacuous check)");
});

// ── Deliverable: refreshed Atlas patch inventory doc (fails on base) ─
const docPath = join(root, "docs/coderabbit-atlas-patches-r17.md");

await check("doc: refreshed patch inventory exists and records staging equivalence", () => {
  ok(existsSync(docPath), "docs/coderabbit-atlas-patches-r17.md must exist (Low18/88/91 refresh)");
  const doc = readFileSync(docPath, "utf8");
  ok(doc.includes("1c00b15d"), "doc must cite the staging patch commit");
  ok(doc.includes("qa/prism-11/seq701/SHA256SUMS.txt eol=lf"), "doc must carry the Low18 .gitattributes patch text");
});

await check("doc: anchors refreshed to current main lines (87037/87041, 87372)", () => {
  const doc = readFileSync(docPath, "utf8");
  for (const anchor of ["87037", "87041", "87372"]) {
    ok(doc.includes(anchor), `doc must record refreshed anchor ${anchor} for 31fd7ca8`);
  }
  // Atlas landed 1c00b15d in 2.6.4: the strong assertions are on main
  // and the weak forms they replaced are gone (premise check flipped
  // at the 2.6.5 drain, per the expiry note this replaces).
  const checks = readFileSync(join(root, "tests/checks.ts"), "utf8");
  ok(checks.includes('includes("1 empty row was skipped.")'), "Low88 strong assertion present on main");
  ok(checks.includes('includes("2 empty rows were skipped.")'), "Low88 plural strong assertion present on main");
  ok(!checks.includes('includes("empty row")'), "Low88 weak assertion gone from main");
  ok(
    checks.includes("<si><t>Alpha</t></si><si><t>Beta</t></si><si><t>Two</t></si></sst>"),
    "Low91 three-index fixture present on main",
  );
});

await check("doc: 26-row shared-checks roster and plane16/17 wiring sketch recorded", () => {
  const doc = readFileSync(docPath, "utf8");
  for (const row of ["Low#95", "Low#110", "Low#124", "Low#301"]) {
    ok(doc.includes(row), `doc must list ${row} in the Atlas-owned roster`);
  }
  ok(doc.includes('"test:plane17"'), "doc must carry the plane17 wiring sketch for Atlas");
});

console.log(`\n${n} checks passed`);
