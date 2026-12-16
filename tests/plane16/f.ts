/// <reference types="node" />
// Round 16 Lane F pins (docs/pins: test-quality + docs truth).
// Standalone: `node --import tsx tests/plane16/f.ts`.
//
// Fixed here (FAIL on base 63e5e290, PASS on head):
//   Low #72  equiv fixture handed out shared mutable truth constants
//            (one lane's mutation rewrote another lane's cells).
//   Low #71  header now states the deliberate Y1/Y2 separate-series
//            encoding (dispositioned invalid-by-design; see fixture).
//   Low #165 stress round-trip pin compared counts/order, not content.
//   Low #1   qa/prism-11/README linked seven uncommitted artifacts
//            (+ a missing VALIDATION.md); now plain text + resolves.
//   Low #17  three seq701 result texts were cp1252, not UTF-8; lossless
//            .utf8.txt transcodes added, originals byte-preserved.
//   Low #6   mac-gate.sh clobbered a previous run's unresolved proof
//            backup; now preserved under a timestamped name first.
//
// Behavioural CONTROLS (pass on base and head — production behaviour was
// already correct; the defects are the shared checks.ts fixtures, whose
// exact Atlas patch text lives in the PR body, never applied here):
//   Low #88  importer notes the exact dropped-empty-row count.
//   Low #91  parseXlsx resolves index 2 but blanks 2.9/2abc spellings.
//   Low #231 tests/a11y-docs-truth.ts is wired into `npm test` + CI.
//   Low #18  seq701 SHA256SUMS verifies today (eol pin itself is Atlas).
//
// Docs/script checks read the filesystem directly — there is no runtime
// surface for documentation truth (same precedent as a11y-docs-truth.ts).
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import {
  EXPECTED_4PL,
  EXCLUDED_POINT,
  FIXTURE_COLUMNS,
  STANDARD_CONCENTRATIONS,
  UNKNOWN_TRUTH,
  buildElisaFixture,
} from "../equiv/fixture";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import { importTabularFile, parseXlsx } from "../../src/lib/tabular-import";
import { newGraphOptions } from "../../src/views/graphs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel: string): string => readFileSync(join(root, rel), "utf8");

let passed = 0;
const failures: string[] = [];
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    failures.push(`${name}: ${msg}`);
    console.log(`not ok - ${name}: ${msg}`);
  }
}

// ── Low #72: fixture isolation ──────────────────────────────────────────
await check("Low72: mutating one fixture's unknownTruth cannot contaminate the next build", () => {
  const a = buildElisaFixture();
  const mutable = a.unknownTruth[0] as { name: string; concentration: number };
  const orig = mutable.concentration;
  try {
    mutable.concentration = 99;
    const b = buildElisaFixture();
    strictEqual(b.unknownTruth[0].concentration, 0.6, "next build must read the true U1 concentration");
    deepStrictEqual(
      b.tableData.rows[b.tableData.rows.length - 4],
      a.tableData.rows[a.tableData.rows.length - 4],
      "U1 cells must be identical across builds",
    );
    ok(a.unknownTruth[0] !== UNKNOWN_TRUTH[0], "builds must return copies, not the shared constant");
  } finally {
    mutable.concentration = orig;
    // On the unfixed base the copy IS the shared constant: restore it so
    // later checks in this process are not poisoned. On head the const is
    // frozen and the copy is a different object — nothing to restore.
    if (mutable === UNKNOWN_TRUTH[0]) {
      (UNKNOWN_TRUTH[0] as { concentration: number }).concentration = 0.6;
    }
  }
});

await check("Low72: mutating one fixture's excludedPoint cannot contaminate the next build", () => {
  const a = buildElisaFixture();
  const mutable = a.excludedPoint as { row: number };
  const orig = mutable.row;
  try {
    mutable.row = 99;
    const b = buildElisaFixture();
    strictEqual(b.excludedPoint.row, 4, "next build must keep the true excluded row");
    ok(a.excludedPoint !== EXCLUDED_POINT, "builds must return a copy of the excluded point");
  } finally {
    mutable.row = orig;
    if (mutable === EXCLUDED_POINT) {
      (EXCLUDED_POINT as { row: number }).row = 4;
    }
  }
});

await check("Low72: shared truth constants are frozen against lane mutations", () => {
  ok(Object.isFrozen(EXPECTED_4PL), "EXPECTED_4PL must be frozen");
  ok(Object.isFrozen(UNKNOWN_TRUTH), "UNKNOWN_TRUTH array must be frozen");
  ok(Object.isFrozen(UNKNOWN_TRUTH[0]), "UNKNOWN_TRUTH elements must be frozen");
  ok(Object.isFrozen(STANDARD_CONCENTRATIONS), "STANDARD_CONCENTRATIONS must be frozen");
  ok(Object.isFrozen(FIXTURE_COLUMNS), "FIXTURE_COLUMNS must be frozen");
  ok(Object.isFrozen(EXCLUDED_POINT), "EXCLUDED_POINT must be frozen");
});

// ── Low #71: deliberate encoding stated (invalid-by-design respect) ─────
await check("Low71: fixture header states the deliberate Y1/Y2 separate-series encoding", () => {
  const src = read("tests/equiv/fixture.ts");
  ok(src.includes("deliberately two separate series datasets"), "header must state the Y1/Y2 design decision");
  deepStrictEqual(buildElisaFixture().tableData.columns, ["Title", "X", "Y1", "Y2"], "pinned column shape (l0/l2 contract)");
});

await check("control: includeExclusion:false omits the mark in store and MCP payloads (legacy shape)", () => {
  const fx = buildElisaFixture({ includeExclusion: false });
  strictEqual(fx.tableData.excluded, undefined, "store payload carries no excluded list");
  strictEqual(fx.mcpCreateTableArgs.excluded, undefined, "MCP payload carries no excluded list");
});

// ── Low #165: stress pin compares node content ──────────────────────────
await check("Low165: many-objects stress pin compares full node content on round-trip", () => {
  const src = read("tests/stress/many-objects-project.ts");
  ok(
    src.includes("deepStrictEqual(result.project.nodes, payload.nodes"),
    "stress pin must deep-compare node content, not only counts/order",
  );
});

await check("control: 3-table project round-trips node content exactly (public API)", () => {
  const nodes: Record<string, unknown> = {
    t0: { id: "t0", type: "table", name: "Table 0", parentId: null, tableType: "xy", data: { columns: ["Title", "X", "Y"], rows: [["r0", "1", "2.5"]] } },
    g0: { id: "g0", type: "graph", name: "Graph 0", parentId: "t0", graphType: "xy-scatter", graphOptions: newGraphOptions("xy-scatter") },
  };
  const payload = { nodes, rootOrder: ["t0"], childOrder: { t0: ["g0"] }, activeNodeId: "t0" } as never;
  const result = parseProjectFile(JSON.parse(serializeProjectFile(payload)));
  if ("error" in result) throw new Error(result.error);
  deepStrictEqual(result.project.nodes, nodes, "node content must survive serialize/parse");
});

// ── Low #1: README links resolve ────────────────────────────────────────
function relativeLinks(markdown: string): string[] {
  const out: string[] = [];
  for (const m of markdown.matchAll(/\]\(([^)]+)\)/g)) {
    const target = m[1].trim();
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    out.push(target.split("#")[0]);
  }
  return out;
}

await check("Low1: every relative link in qa/prism-11/README.md resolves on disk", () => {
  const links = relativeLinks(read("qa/prism-11/README.md"));
  ok(links.length >= 20, `extractor must be non-vacuous (found ${links.length})`);
  const missing = links.filter((l) => !existsSync(join(root, "qa/prism-11", l)));
  deepStrictEqual(missing, [], "unresolved README links");
});

// ── Low #17: lossless UTF-8 copies ──────────────────────────────────────
const CP1252_SPECIALS = new Map<number, string>([
  [0x80, "€"], [0x82, "‚"], [0x83, "ƒ"], [0x84, "„"], [0x85, "…"],
  [0x86, "†"], [0x87, "‡"], [0x88, "ˆ"], [0x89, "‰"], [0x8a, "Š"],
  [0x8b, "‹"], [0x8c, "Œ"], [0x8e, "Ž"], [0x91, "‘"], [0x92, "’"],
  [0x93, "“"], [0x94, "”"], [0x95, "•"], [0x96, "–"], [0x97, "—"],
  [0x98, "˜"], [0x99, "™"], [0x9a, "š"], [0x9b, "›"], [0x9c, "œ"],
  [0x9e, "ž"], [0x9f, "Ÿ"],
]);
function encodeCp1252(text: string): Buffer {
  const rev = new Map<string, number>([...CP1252_SPECIALS].map(([b, ch]) => [ch, b]));
  const bytes: number[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0) as number;
    if (code < 0x80 || (code >= 0xa0 && code <= 0xff)) bytes.push(code);
    else if (rev.has(ch)) bytes.push(rev.get(ch) as number);
    else throw new Error(`no cp1252 byte for U+${code.toString(16)}`);
  }
  return Buffer.from(bytes);
}

await check("Low17: three result texts have lossless UTF-8 transcodes (originals preserved)", () => {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const cases: [string, string][] = [
    ["ttest-student.txt", "±"],
    ["ttest-welch.txt", "±"],
    ["anova-twoway-mc.txt", "‡"],
  ];
  for (const [name, glyph] of cases) {
    const orig = readFileSync(join(root, "qa/prism-11/seq701/results-text", name));
    const copyPath = join(root, "qa/prism-11/seq701/results-text", name.replace(/\.txt$/, ".utf8.txt"));
    ok(existsSync(copyPath), `${name}: .utf8.txt copy must exist`);
    const text = decoder.decode(readFileSync(copyPath)); // strict: throws on invalid UTF-8
    ok(text.includes(glyph), `${name}: transcode must carry the decoded glyph ${glyph}`);
    ok(encodeCp1252(text).equals(orig), `${name}: transcode must round-trip byte-exact to the preserved original`);
  }
  ok(read("qa/prism-11/seq701/CAPTURE-LOG.md").includes("## Result-text encoding"), "CAPTURE-LOG must document the encoding");
});

// ── Low #18 evidence: checksum list verifies (pin itself is Atlas) ─────
await check("Low18 evidence: SHA256SUMS.txt verifies against committed bytes (and rejects a tampered entry)", () => {
  const dir = join(root, "qa/prism-11/seq701");
  const lines = read("qa/prism-11/seq701/SHA256SUMS.txt").split("\n").filter(Boolean);
  ok(lines.length >= 40, `checksum list must be non-vacuous (found ${lines.length})`);
  const verify = (entry: string): boolean => {
    const [hash, rel] = entry.split(/\s{2}/);
    return createHash("sha256").update(readFileSync(join(dir, rel))).digest("hex") === hash;
  };
  ok(lines.every(verify), "every listed file must match its recorded SHA-256");
  ok(!verify(`0000000000000000000000000000000000000000000000000000000000000000  ${lines[0].split(/\s{2}/)[1]}`), "verifier must reject a wrong hash");
});

// ── Low #6: mac-gate preserves an unresolved backup ─────────────────────
await check("Low6: mac-gate.sh preserves a leftover proof backup before clearing the path", () => {
  const src = read("scripts/mac-gate.sh");
  const keep = src.indexOf("DMG_PROOF_BACKUP_PRESERVED");
  const clear = src.indexOf('rm -f "$PROOF_BACKUP"');
  ok(keep > 0, "gate must move a leftover backup aside with a log line");
  ok(clear > keep, "preservation must happen before the path is cleared");
  execFileSync("bash", ["-n", join(root, "scripts/mac-gate.sh")]); // syntax control
});

// ── Low #88 CONTROL: exact dropped-row count (production behaviour) ─────
await check("control Low88: importer notes the exact dropped empty-row count", async () => {
  const trailing = await importTabularFile("x.csv", "Title,A\nr1,1\n\n\n");
  ok(
    trailing.notes.some((n) => n.includes("2 empty rows were skipped.")),
    `note must report 2 dropped rows, got: ${JSON.stringify(trailing.notes)}`,
  );
});

// ── Low #91 CONTROL: index-2 present distinguishes truncation ───────────
await check("control Low91: parseXlsx resolves index 2 but blanks 2.9/2abc spellings", async () => {
  const zip = new JSZip();
  zip.file("xl/workbook.xml", `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`);
  zip.file("xl/worksheets/sheet1.xml", `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>2</v></c><c r="C1" t="s"><v>2.9</v></c><c r="D1" t="s"><v>2abc</v></c></row></sheetData></worksheet>`);
  zip.file("xl/sharedStrings.xml", `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Alpha</t></si><si><t>Beta</t></si><si><t>Two</t></si></sst>`);
  const parsed = await parseXlsx(await zip.generateAsync({ type: "uint8array" }));
  deepStrictEqual(parsed.sheet.rows, [["Alpha", "Two", "", ""]], "2 resolves; 2.9/2abc blank (no parseInt truncation)");
  ok(parsed.notes.some((n) => n.includes("referenced a shared string")), `unresolved note missing: ${JSON.stringify(parsed.notes)}`);
});

// ── Low #231 already-fixed evidence: docs-truth runner is wired ─────────
await check("control Low231: a11y-docs-truth runs in npm test and the release CI gate", () => {
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  ok(pkg.scripts.test?.includes("tests/a11y-docs-truth.ts"), "`npm test` must include tests/a11y-docs-truth.ts");
  ok(read(".github/workflows/release.yml").includes("npm test"), "release CI must run npm test");
});

// ── Adversarial probe: seq701 docs links ────────────────────────────────
await check("probe: relative links in seq701 CAPTURE-LOG/MANIFEST resolve", () => {
  for (const rel of ["qa/prism-11/seq701/CAPTURE-LOG.md", "qa/prism-11/seq701/MANIFEST.md"]) {
    const missing = relativeLinks(read(rel)).filter((l) => !existsSync(join(root, "qa/prism-11/seq701", l)));
    deepStrictEqual(missing, [], `${rel} unresolved links`);
  }
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);
