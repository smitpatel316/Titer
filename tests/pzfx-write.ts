// `.pzfx` writer tests — item 104 Phase 1 (mirror of tests/prism-write.ts
// W1–W6, adapted to the .pzfx shape).
//
//   W1  round-trip .pzfx → .hlx → .pzfx → .hlx, cell-identical on all 12
//       fixtures (values, row titles, column names/order, excluded cells,
//       date X, X error series, summary subcolumn names) + synthetic
//       round-trips for the shapes no fixture covers (X error, grouped
//       replicates, XY summary, date X restored from row titles)
//   W2  info sheets identical on the 9 fixtures that carry <Info>
//   W3  the written file is honestly Titer's: CreatedByProgram Titer +
//       app version, fresh sequential Table0…/Info0… IDs, exactly one
//       EMPTY <Template> element (BUG-21: Prism 11.2.0 shows its
//       compliance dialog for non-Prism files without one), no
//       MostRecentVersion/Login, never YFormat=""
//   W4  a minimal one-table project writes exactly the required elements
//       (including the empty <Template>)
//   W5  refusals: a project with no tables refuses the whole write
//   W15 (seq 163): nested/multiple tables write as OneWay (Column) tables
//       and mixed-format tables split into one table per Y format —
//       the whole write no longer fails on them (see below).
//   W6  every written file validates against the Prism 8 Mac XSD
//       (namespace-stripped copy — see below); the source
//       twoway_empty_yformat.pzfx must FAIL it (negative control)
//
// XSD validation (W6) runs through tests/validate-pzfx.py, which uses lxml
// when present and falls back to xmllint (the Mac has no lxml but ships
// /usr/bin/xmllint). The XSD is the namespace-stripped copy at
// tests/testdata/Prism8XMLSchema-stripped.xsd: the shipped XSD declares
// targetNamespace="http://graphpad.com/prism/Prism.htm", but Prism's own
// .pzfx files carry no namespace, so strict validation against the shipped
// XSD fails every file — including Prism's own. If neither validator
// exists on the machine, W6 falls back to a pure-TS structural check and
// prints a loud warning (the tests/packages.ts precedent: warn + skip,
// never silently pass) — the check then validates the content model
// (element order, enum membership, no YFormat="", ID/Ref consistency,
// Subcolumns counts) instead of the XSD itself.
//
// BUG-21 (Nov 17, 2026, real Prism 11.2.0 ablation, 26 files): Prism shows
// its XML-compliance dialog iff CreatedByProgram != "GraphPad Prism" AND
// the file carries no <Template>; an empty <Template> element opens with no
// dialog, titled with the filename, while any non-empty minimal blob fails
// to open at all. This leg proves round-trip through Titer's own importer
// + XSD validation; Prism acceptance of the empty Template is pinned by
// the W3 check below and was verified live against Prism 11.2.0.
//
// `npm test` runs this after tests/prism-write.ts.
/// <reference types="node" />
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ok, strictEqual, throws } from "node:assert/strict";
import { parsePzfx } from "../src/lib/pzfx";
import { writePzfx, formatPzfxWriteReport } from "../src/lib/pzfx-write";
import type { ProjectFilePayload } from "../src/lib/project-file";
import type { TableType } from "../src/store/types";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const APP_VERSION = "1.4.0";
const XSD = join(HERE, "testdata", "Prism8XMLSchema-stripped.xsd");
const VALIDATOR = join(HERE, "validate-pzfx.py");

const FIXTURES = [
  "column",
  "column_sdn",
  "column_thousands",
  "contingency",
  "survival",
  "twoway_empty_yformat",
  "x_date",
  "x_date_row_titles",
  "x_y_rep",
  "x_y_with_strike",
  "parts_of_whole",
  "pypzfx-column_hugetable",
] as const;
const INFO_FIXTURES = [
  "column",
  "column_sdn",
  "column_thousands",
  "contingency",
  "survival",
  "x_date",
  "x_y_rep",
  "x_y_with_strike",
  "pypzfx-column_hugetable",
] as const;

let failures = 0;
let checks = 0;
function check(name: string, fn: () => void) {
  checks++;
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    failures++;
    console.log(`FAIL ${name} — ${err instanceof Error ? err.message : String(err)}`);
  }
}

const fixtureXml = (name: string) => readFileSync(join(HERE, "testdata", `${name}.pzfx`), "utf8");
const tablesOf = (project: ProjectFilePayload) =>
  project.rootOrder.map((id) => project.nodes[id]).filter((n) => n?.type === "table");
const infosOf = (project: ProjectFilePayload) =>
  project.rootOrder.map((id) => project.nodes[id]).filter((n) => n?.type === "info");
const infoPairs = (project: ProjectFilePayload) =>
  JSON.stringify(
    infosOf(project).map((n) => [n.name, n.info?.notes ?? "", (n.info?.constants ?? []).map((c) => [c.name, c.value])]),
  );
const xmlOf = (result: { bytes: Uint8Array }) => new TextDecoder().decode(result.bytes);

// ── XSD validation (W6) ────────────────────────────────────────────────

const mechanisms = new Set<string>();
let warnedNoValidator = false;

/** The content model, checked in TS when no XSD validator exists. */
function structuralCheck(xml: string): { ok: boolean; detail: string } {
  const fail = (why: string) => ({ ok: false, detail: why });
  if (!xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')) return fail("missing XML declaration");
  if (!xml.includes('<GraphPadPrismFile PrismXMLVersion="5.00">')) return fail("missing root / PrismXMLVersion");
  const order = ["<Created", "<InfoSequence", "<Info ", "<TableSequence", "<Table ", "<Template"] as const;
  // InfoSequence / Info are optional (a project without info sheets has
  // neither); the rest are always written. Seq 605: the tags are matched
  // WITHOUT a closing ">" — the writer emits <TableSequence Selected="1">,
  // so "<TableSequence>" never matched and every file fell through to
  // this "out of place" failure; and an absent optional tag used to trip
  // the order check with indexOf's -1 instead of being skipped.
  const optional = new Set(["<InfoSequence", "<Info "]);
  let last = -1;
  for (const tag of order) {
    // A <HugeTable> sits where a <Table> would: take the earlier of the two.
    const at =
      tag === "<Table "
        ? Math.min(
            ...["<Table ", "<HugeTable "].map((t) => {
              const i = xml.indexOf(t);
              return i < 0 ? Number.POSITIVE_INFINITY : i;
            }),
          )
        : xml.indexOf(tag);
    if (at < 0 || at === Number.POSITIVE_INFINITY) {
      if (optional.has(tag)) continue;
      return fail(`missing ${tag.trimEnd()}>`);
    }
    if (at < last) return fail(`element order: ${tag.trimEnd()} out of place`);
    last = at;
  }
  // BUG-21: exactly one <Template>, and it must be the EMPTY element —
  // a non-empty blob Titer cannot generate honestly, and Prism 11.2.0
  // refuses to open a file carrying a minimal/corrupt one.
  const templateEl = '<Template dt:dt="bin.base64" xmlns:dt="urn:schemas-microsoft-com:datatypes"></Template>';
  if (!xml.includes(templateEl)) return fail("missing the empty <Template> element (BUG-21)");
  if ((xml.match(/<Template/g) ?? []).length !== 1) return fail("more than one <Template>");
  if (xml.includes('YFormat=""')) return fail('contains YFormat=""');
  if (xml.includes("MostRecentVersion") || xml.includes("Login=")) return fail("contains MostRecentVersion/Login");
  const xFormats = [...xml.matchAll(/ XFormat="([^"]*)"/g)].map((m) => m[1]);
  const yFormats = [...xml.matchAll(/ YFormat="([^"]*)"/g)].map((m) => m[1]);
  const tableTypes = [...xml.matchAll(/ TableType="([^"]*)"/g)].map((m) => m[1]);
  const xOk = ["none", "text", "numbers", "error", "series", "date", "startenddate", "time"];
  const yOk = ["replicates", "SD", "SE", "CV", "SDN", "SEN", "CVN", "low-high", "text", "upper-lower-limits"];
  const tOk = ["Result", "Legacy", "XY", "OneWay", "TwoWay", "Contingency", "Survival", "PartsOfWhole"];
  if (!xFormats.every((f) => xOk.includes(f))) return fail(`bad XFormat: ${xFormats.join(",")}`);
  if (!yFormats.every((f) => yOk.includes(f))) return fail(`bad YFormat: ${yFormats.join(",")}`);
  if (!tableTypes.every((f) => tOk.includes(f))) return fail(`bad TableType: ${tableTypes.join(",")}`);
  const tableIds = [...xml.matchAll(/<(?:Table|HugeTable) ID="(Table\d+)"/g)].map((m) => m[1]);
  const refs = [...xml.matchAll(/<Ref ID="(Table\d+|Info\d+)"( Selected="1")?\/>/g)];
  if (!tableIds.every((id, i) => id === `Table${i}`)) return fail(`Table IDs not sequential: ${tableIds.join(",")}`);
  const tableRefs = refs.filter((r) => r[1].startsWith("Table"));
  if (tableRefs.length !== tableIds.length) return fail("TableSequence refs don't match tables");
  if (tableRefs.length > 0 && tableRefs[0][2] !== ' Selected="1"') return fail("first Table ref not Selected");
  if (tableRefs.slice(1).some((r) => r[2])) return fail("non-first Table ref Selected");
  // Every column's Subcolumns attr equals its real <Subcolumn> count.
  for (const m of xml.matchAll(/<(XColumn|YColumn|RowTitlesColumn|XAdvancedColumn)[^>]*Subcolumns="(\d+)"[^>]*>([\s\S]*?)<\/\1>/g)) {
    const subs = (m[3].match(/<Subcolumn>/g) ?? []).length;
    if (subs !== Number(m[2])) return fail(`${m[1]} Subcolumns=${m[2]} but ${subs} subcolumns`);
  }
  return { ok: true, detail: "structural content-model check" };
}

/** Interpret one validate-pzfx.py verdict. Returns null when there is no
 * validator verdict at all (MECHANISM none) so the caller falls back to
 * the structural check. Seq 605: a schema-compilation failure
 * (SCHEMA_ERROR) is its own outcome — valid: false with mechanism
 * "schema-error" and a detail that says the SCHEMA did not compile, so a
 * broken schema can never read as an invalid export (or vice versa). */
function interpretValidatorOutput(stdout: string): { valid: boolean; mechanism: string; detail: string } | null {
  const lines = stdout.split("\n");
  const mechanism = (lines[0]?.replace("MECHANISM ", "") ?? "none").trim();
  const result = (lines[1]?.replace("RESULT ", "") ?? "").trim();
  const detail = lines.slice(2).join("\n").trim().slice(0, 200);
  // Empty or malformed output is no verdict at all — a validator that
  // printed nothing (or only half a verdict) must fall back to the
  // structural check, never report the export invalid with an empty
  // mechanism. (A stub python3 exiting without output used to produce
  // exactly that: valid: false, mechanism: "", detail: "".)
  if (!mechanism || mechanism === "none" || !result) return null;
  if (mechanism === "schema-error" || result === "SCHEMA_ERROR") {
    return {
      valid: false,
      mechanism: "schema-error",
      detail: `SCHEMA DID NOT COMPILE (not an invalid export): ${detail || result}`,
    };
  }
  return { valid: result === "VALID", mechanism, detail: detail || result };
}

function validateXml(xml: string): { valid: boolean; mechanism: string; detail: string } {
  const res = spawnSync("python3", [VALIDATOR, XSD], { input: xml, encoding: "utf8" });
  if (res.error) {
    if (!warnedNoValidator) {
      warnedNoValidator = true;
      console.log("WARNING: no XSD validator available (python3 missing) — W6 falls back to the TS structural check");
    }
    const s = structuralCheck(xml);
    mechanisms.add("structural-fallback");
    return { valid: s.ok, mechanism: "structural-fallback", detail: s.detail };
  }
  const interpreted = interpretValidatorOutput(res.stdout ?? "");
  if (interpreted === null) {
    if (!warnedNoValidator) {
      warnedNoValidator = true;
      console.log("WARNING: no XSD validator available (no lxml, no xmllint) — W6 falls back to the TS structural check");
    }
    const s = structuralCheck(xml);
    mechanisms.add("structural-fallback");
    return { valid: s.ok, mechanism: "structural-fallback", detail: s.detail };
  }
  mechanisms.add(interpreted.mechanism);
  return interpreted;
}

// ── W1 — round-trip tables, cell-identical ─────────────────────────────

for (const name of FIXTURES) {
  check(`W1 round-trip tables — ${name}`, () => {
    const source = parsePzfx(fixtureXml(name));
    strictEqual(source.issues.filter((i) => i.severity === "error").length, 0, "source parses clean");
    const written = writePzfx(source.project, APP_VERSION);
    const back = parsePzfx(xmlOf(written));
    strictEqual(back.issues.filter((i) => i.severity === "error").length, 0, "written file parses clean");
    const before = tablesOf(source.project);
    const after = tablesOf(back.project);
    strictEqual(after.length, before.length, `${after.length} tables back, expected ${before.length}`);
    after.forEach((t, i) => {
      strictEqual(t.name, before[i].name, `table ${i} name`);
      strictEqual(t.tableType, before[i].tableType, `table ${i} type`);
      strictEqual(JSON.stringify(t.data), JSON.stringify(before[i].data), `table ${i} data cell-identical`);
    });
    ok(!xmlOf(written).includes('YFormat=""'), "never re-emits YFormat=\"\"");
  });
}

// Synthetic shapes no fixture covers.
const syntheticProject = (
  nodes: Record<string, NonNullable<ProjectFilePayload["nodes"][string]>>,
  rootOrder: string[],
): ProjectFilePayload => ({
  nodes,
  rootOrder,
  childOrder: Object.fromEntries(rootOrder.map((id) => [id, []])),
  activeNodeId: rootOrder[0] ?? null,
});

check("W1 synthetic XY + X error round-trips", () => {
  const project = syntheticProject(
    {
      table_1: {
        id: "table_1",
        type: "table",
        name: "X error",
        parentId: null,
        tableType: "xy",
        data: {
          columns: ["Title", "X", "X error", "Y_1", "Y_2"],
          rows: [
            ["A", "1", "0.1", "100", "50"],
            ["B", "2", "0.2", "90", "60"],
          ],
        },
      },
    },
    ["table_1"],
  );
  const written = writePzfx(project, APP_VERSION);
  const xml = xmlOf(written);
  ok(xml.includes('XFormat="error"'), "XFormat=error");
  ok(xml.includes('Subcolumns="2"'), "XColumn has 2 subcolumns");
  const back = parsePzfx(xml);
  strictEqual(JSON.stringify(tablesOf(back.project)[0].data), JSON.stringify(project.nodes.table_1.data));
});

check("W1 synthetic grouped replicates round-trips", () => {
  const project = syntheticProject(
    {
      table_1: {
        id: "table_1",
        type: "table",
        name: "Grouped",
        parentId: null,
        tableType: "grouped",
        data: {
          columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
          rows: [
            ["r1", "1", "2", "3", "4"],
            ["r2", "5", "6", "7", "8"],
          ],
          groups: 2,
          replicates: 2,
        },
      },
    },
    ["table_1"],
  );
  const written = writePzfx(project, APP_VERSION);
  const xml = xmlOf(written);
  ok(xml.includes('TableType="TwoWay"'), "TwoWay");
  ok(xml.includes('YFormat="replicates"'), "replicates");
  ok(xml.includes('Replicates="2"'), "Replicates=2");
  const back = parsePzfx(xml);
  strictEqual(tablesOf(back.project)[0].tableType, "grouped", "reads back grouped");
  strictEqual(JSON.stringify(tablesOf(back.project)[0].data), JSON.stringify(project.nodes.table_1.data));
});

check("W1 a >52-subcolumn table writes <HugeTable>, and reads back identical (BUG-8)", () => {
  // The imported pypzfx HugeTable fixture (53 replicates) must round-trip
  // as a HugeTable again: Prism writes the tag past 52 subcolumns, so
  // Titer's own write does the same — a plain <Table> with 53 subcolumns
  // is not how Prism writes such a table.
  const source = parsePzfx(fixtureXml("pypzfx-column_hugetable"));
  const written = writePzfx(source.project, APP_VERSION);
  const xml = xmlOf(written);
  ok(xml.includes('<HugeTable ID="Table0"'), "writes <HugeTable>");
  ok(!xml.includes('<Table ID="Table0"'), "no plain <Table> for this table");
  ok(xml.includes('Replicates="53"'), "Replicates=53");
  const back = parsePzfx(xml);
  strictEqual(tablesOf(back.project)[0].tableType, "grouped", "reads back grouped");
  strictEqual(JSON.stringify(tablesOf(back.project)[0].data), JSON.stringify(tablesOf(source.project)[0].data));
});

check("W1 duplicate group names round-trip, not merged (BUG-1/BUG-3)", () => {
  const project = syntheticProject(
    {
      table_1: {
        id: "table_1",
        type: "table",
        name: "Dup groups",
        parentId: null,
        tableType: "grouped",
        data: {
          columns: ["Title", "Group:Y1", "Group:Y2", "Group:Y1", "Group:Y2"],
          rows: [["1 ", "1", "2", "3", "4"]],
          groups: 2,
          replicates: 2,
        },
      },
    },
    ["table_1"],
  );
  const written = writePzfx(project, APP_VERSION);
  const xml = xmlOf(written);
  ok(xml.includes('TableType="TwoWay"'), "TwoWay");
  ok(xml.includes('Replicates="2"'), "Replicates=2, not merged to 4");
  strictEqual((xml.match(/<YColumn/g) ?? []).length, 2, "one YColumn per run");
  const back = parsePzfx(xml);
  strictEqual(tablesOf(back.project)[0].tableType, "grouped", "reads back grouped");
  strictEqual(JSON.stringify(tablesOf(back.project)[0].data), JSON.stringify(project.nodes.table_1.data));
});

check("W1 synthetic XY summary round-trips", () => {
  const project = syntheticProject(
    {
      table_1: {
        id: "table_1",
        type: "table",
        name: "XY summary",
        parentId: null,
        tableType: "xy",
        data: {
          columns: ["Title", "X", "T_MEAN", "T_SD"],
          rows: [
            [null, "1", "10", "2"],
            [null, "2", "20", "3"],
          ],
          errorFormat: "sd",
        },
      },
    },
    ["table_1"],
  );
  const written = writePzfx(project, APP_VERSION);
  ok(xmlOf(written).includes('YFormat="SD"'), "YFormat=SD");
  ok(!xmlOf(written).includes("Replicates="), "no Replicates attr for a summary table");
  const back = parsePzfx(xmlOf(written));
  strictEqual(JSON.stringify(tablesOf(back.project)[0].data), JSON.stringify(project.nodes.table_1.data));
});

check("W1 synthetic date X restored from row titles", () => {
  const project = syntheticProject(
    {
      table_1: {
        id: "table_1",
        type: "table",
        name: "Dates",
        parentId: null,
        tableType: "xy",
        data: {
          columns: ["Title", "X", "Y"],
          rows: [
            ["16-Jan-2004", "0", "120"],
            ["9-Apr-2009", "5.22929500342231", "64"],
          ],
        },
      },
    },
    ["table_1"],
  );
  const written = writePzfx(project, APP_VERSION);
  const xml = xmlOf(written);
  ok(xml.includes('XFormat="date"'), "XFormat=date");
  ok(xml.includes("<XAdvancedColumn"), "XAdvancedColumn restored");
  ok(!xml.includes("<RowTitlesColumn"), "row titles become the dates, not a RowTitlesColumn");
  const back = parsePzfx(xml);
  strictEqual(JSON.stringify(tablesOf(back.project)[0].data), JSON.stringify(project.nodes.table_1.data));
});

// ── W2 — info sheets identical ─────────────────────────────────────────

for (const name of INFO_FIXTURES) {
  check(`W2 round-trip info sheet — ${name}`, () => {
    const source = parsePzfx(fixtureXml(name));
    const written = writePzfx(source.project, APP_VERSION);
    const back = parsePzfx(xmlOf(written));
    strictEqual(infosOf(back.project).length, infosOf(source.project).length, "same info sheet count");
    strictEqual(infoPairs(back.project), infoPairs(source.project), "name + notes + constants identical");
    strictEqual(written.report.infoSheets.join(", "), source.infoSheets.join(", "), "report names the sheets");
  });
}

check("W2 fixtures without <Info> write no <Info>", () => {
  for (const name of ["twoway_empty_yformat", "x_date_row_titles"] as const) {
    const source = parsePzfx(fixtureXml(name));
    strictEqual(source.infoSheets.length, 0, `${name}: no info in source`);
    const written = writePzfx(source.project, APP_VERSION);
    ok(!xmlOf(written).includes("<Info"), `${name}: no <Info> written`);
    ok(!xmlOf(written).includes("<InfoSequence"), `${name}: no <InfoSequence> written`);
    strictEqual(written.report.infoSheets.length, 0, `${name}: report lists none`);
  }
});

// BUG-5: Prism writes info-sheet notes (and constant values) as rich-text
// objects `{ string, version, formatting }` in real files (capsanoicids,
// dilution-analysis, senolytics-25hc) — the converter unwraps them, but a
// non-string reaching the writer must never crash the whole export. The
// writer unwraps rich text to its plain string and never emits
// "[object Object]".
check("W2 rich-text object notes / constant values write as plain text", () => {
  const richNotes = { string: "Mean of non-inhibited values & controls", version: 1, formatting: [] };
  const project = syntheticProject(
    {
      table_1: {
        id: "table_1",
        type: "table",
        name: "Data",
        parentId: null,
        tableType: "column",
        data: {
          columns: ["Title", "A"],
          rows: [
            [null, "1"],
            [null, "2"],
          ],
        },
      },
      info_1: {
        id: "info_1",
        type: "info",
        name: "Project info",
        parentId: null,
        info: {
          constants: [{ id: "c1", name: "Lot", value: { string: "L-42", version: 1 } as unknown as string }],
          // Deliberately a rich-text object, as the converter used to store
          // it verbatim — the writer must unwrap, not throw.
          notes: richNotes as unknown as string,
          linkedTableId: null,
        },
      },
    },
    ["table_1", "info_1"],
  );
  const written = writePzfx(project, APP_VERSION);
  const xml = xmlOf(written);
  ok(xml.includes("<Notes>Mean of non-inhibited values &amp; controls</Notes>"), "notes unwrap to plain text, escaped");
  ok(xml.includes("<Value>L-42</Value>"), "rich-text constant value unwraps");
  ok(!xml.includes("[object Object]"), "no [object Object] anywhere");
  const back = parsePzfx(xml);
  strictEqual(infosOf(back.project)[0]?.info?.notes, "Mean of non-inhibited values & controls", "notes round-trip");
});

// ── W3 — the written file is honestly Titer's ──────────────────────────

check("W3 written file identity (all fixtures)", () => {
  for (const name of FIXTURES) {
    const source = parsePzfx(fixtureXml(name));
    const xml = xmlOf(writePzfx(source.project, APP_VERSION));
    ok(xml.includes('CreatedByProgram="Titer"'), `${name}: CreatedByProgram Titer`);
    ok(xml.includes(`CreatedByVersion="${APP_VERSION}"`), `${name}: CreatedByVersion ${APP_VERSION}`);
    ok(!xml.includes("GraphPad Prism"), `${name}: never claims GraphPad Prism`);
    // BUG-21: exactly one <Template>, and it is the EMPTY element.
    const templateEl = '<Template dt:dt="bin.base64" xmlns:dt="urn:schemas-microsoft-com:datatypes"></Template>';
    ok(xml.includes(templateEl), `${name}: empty <Template> element present`);
    strictEqual((xml.match(/<Template/g) ?? []).length, 1, `${name}: exactly one <Template>`);
    ok(!xml.includes("MostRecentVersion"), `${name}: no MostRecentVersion`);
    ok(!xml.includes("Login="), `${name}: no Login`);
    const tableIds = [...xml.matchAll(/<(?:Table|HugeTable) ID="(Table\d+)"/g)].map((m) => m[1]);
    ok(tableIds.length > 0 && tableIds.every((id, i) => id === `Table${i}`), `${name}: fresh sequential ${tableIds.join(",")}`);
    const refs = [...xml.matchAll(/<Ref ID="Table\d+"( Selected="1")?\/>/g)];
    strictEqual(refs.length, tableIds.length, `${name}: one TableSequence ref per table`);
    ok(refs[0][1] === ' Selected="1"', `${name}: first ref Selected`);
    ok(refs.slice(1).every((r) => !r[1]), `${name}: later refs unselected`);
  }
});

check("W3 grouped summary writes TwoWay+SDN (reads back as Grouped, #675)", () => {
  const project = syntheticProject(
    {
      table_1: {
        id: "table_1",
        type: "table",
        name: "Grouped summary",
        parentId: null,
        tableType: "grouped",
        data: {
          columns: ["Title", "A:Mean", "A:SD", "A:N", "B:Mean", "B:SD", "B:N"],
          rows: [
            ["r1", "10", "2", "5", "20", "3", "5"],
            ["r2", "11", "2", "5", "21", "3", "5"],
          ],
          groups: 2,
          replicates: 3,
          summaryFormat: "mean-sd-n",
        },
      },
    },
    ["table_1"],
  );
  const written = writePzfx(project, APP_VERSION);
  const xml = xmlOf(written);
  ok(xml.includes('YFormat="SDN"'), "YFormat=SDN");
  ok(!xml.includes("Replicates="), "no Replicates attr for a summary table");
  ok(
    written.report.issues.some((i) => i.message.includes("Grouped summary") && i.message.includes("reads back as a Grouped")),
    "report says the table reads back as a Grouped summary table",
  );
});

// ── W4 — minimal file ──────────────────────────────────────────────────

const minimalProject = syntheticProject(
  {
    table_1: {
      id: "table_1",
      type: "table",
      name: "Minimal",
      parentId: null,
      tableType: "column",
      data: {
        columns: ["Title", "A"],
        rows: [
          [null, "1"],
          [null, "2"],
        ],
      },
    },
  },
  ["table_1"],
);

check("W4 minimal file writes exactly the required elements", () => {
  const written = writePzfx(minimalProject, APP_VERSION);
  const xml = xmlOf(written);
  for (const el of ['<?xml version="1.0" encoding="UTF-8"?>', "<Created>", "<TableSequence", '<Table ID="Table0"', '<Template dt:dt="bin.base64"']) {
    ok(xml.includes(el), `contains ${el}`);
  }
  for (const el of ["<InfoSequence", "<Info ", "<Script", "<RowTitlesColumn", "<XColumn", "<XAdvancedColumn"]) {
    ok(!xml.includes(el), `omits ${el}`);
  }
  strictEqual((xml.match(/<Table /g) ?? []).length, 1, "exactly one Table");
  strictEqual((xml.match(/<YColumn /g) ?? []).length, 1, "exactly one YColumn");
  const back = parsePzfx(xml);
  strictEqual(JSON.stringify(tablesOf(back.project)[0].data), JSON.stringify(minimalProject.nodes.table_1.data));
  ok(formatPzfxWriteReport(written.report).includes("Tables written: 1 — Minimal"), "report formats");
});

check("W4 BUG-21: empty <Template> is the last child, carrying no blob", () => {
  const xml = xmlOf(writePzfx(minimalProject, APP_VERSION));
  const templateEl = '<Template dt:dt="bin.base64" xmlns:dt="urn:schemas-microsoft-com:datatypes"></Template>';
  const at = xml.indexOf(templateEl);
  ok(at > 0, "empty <Template> present");
  ok(xml.lastIndexOf("</Table>", at) > 0, "Template comes after the tables");
  strictEqual(xml.slice(at + templateEl.length).trim(), "</GraphPadPrismFile>", "Template is the last child before the close");
  ok(!/<Template[^>]*>[^<]+<\/Template>/.test(xml), "Template carries no blob content");
});

// Sweep 127: the .pzfx report named only analyses under root-order
// tables; an orphaned analysis at the project root (parentId null)
// was dropped from the report silently, against the writer's own
// "name every analysis node present" rule.
check("sweep 127: an orphaned analysis is named in the .pzfx write report", () => {
  const project = syntheticProject(
    {
      table_1: {
        id: "table_1",
        type: "table",
        name: "Minimal",
        parentId: null,
        tableType: "column",
        data: { columns: ["Title", "A"], rows: [[null, "1"]] },
      },
      child_analysis: {
        id: "child_analysis",
        type: "analysis",
        name: "Child t test",
        parentId: "table_1",
        analysisType: "one-sample-t",
        analysisParams: {},
      },
      orphan_analysis: {
        id: "orphan_analysis",
        type: "analysis",
        name: "Orphaned t test",
        parentId: null,
        analysisType: "one-sample-t",
        analysisParams: {},
        orphaned: true,
      },
    },
    ["table_1", "orphan_analysis"],
  );
  project.childOrder.table_1 = ["child_analysis"];
  const written = writePzfx(project, APP_VERSION);
  const named = written.report.analysesNotWritten;
  strictEqual(named.filter((a) => a.includes("Child t test")).length, 1, `child named once: ${named.join("; ")}`);
  strictEqual(named.filter((a) => a.includes("Orphaned t test")).length, 1, `orphan named once: ${named.join("; ")}`);
});

// W15f builds its mixed-format column fixture with this helper, so the
// definition must precede the W15 block (a `const` used before its
// declaration is a TDZ error at module load — W15f failed that way).
const refusalProject = (tableType: TableType, name: string, columns: string[], rows: (string | null)[][]) =>
  syntheticProject(
    {
      table_1: {
        id: "table_1",
        type: "table",
        name,
        parentId: null,
        tableType,
        data: { columns, rows },
      },
    },
    ["table_1"],
  );

// ── W15 (seq 163): nested/multiple + mixed-format write ──────────────
// Mirrors tests/prism-write.ts W15 (seq 162) for the .pzfx writer, plus the
// mixed-format split seq 163 adds: a nested or Multiple Variables table
// writes as a OneWay (Column) table with all values and column names
// verbatim (only the table type is lost, disclosed in the report), a
// project mixing table formats writes every table, and a table whose
// datasets mix Y formats splits into one table per format —
// "Name (SDN)", "Name (replicates)" — with all values preserved and the
// split disclosed, instead of refusing the whole write. Fixtures are
// generated, never Mansi's files. Round-trip contract: columns + rows +
// excluded cells identical within each written table; a split table's
// pieces together hold every original value.

const nestedData163 = {
  columns: ["Title", "A:S1:R1", "A:S1:R2", "A:S2:R1", "A:S2:R2", "B:S1:R1", "B:S1:R2", "B:S2:R1", "B:S2:R2"],
  rows: [
    ["Day 1", "10", "11", "12", "13", "20", "21", "22", "23"],
    ["Day 2", "14", "15", "16", "17", "24", "25", "26", "27"],
  ],
  groups: 2,
  subgroups: 2,
  replicates: 2,
  excluded: ["0,1"],
};
const multiData163 = {
  columns: ["Title", "Age", "Weight", "Score"],
  rows: [
    [null, "34", "72.5", "88"],
    [null, "29", "68.0", "91"],
  ],
};
const seq163Project = {
  nodes: {
    t_nested: {
      id: "t_nested",
      type: "table",
      name: "Nested data",
      parentId: null,
      tableType: "nested",
      data: nestedData163,
    },
    t_multi: {
      id: "t_multi",
      type: "table",
      name: "Multi var",
      parentId: null,
      tableType: "multiple",
      data: multiData163,
    },
    t_col: {
      id: "t_col",
      type: "table",
      name: "Plain",
      parentId: null,
      tableType: "column",
      data: { columns: ["Title", "C"], rows: [[null, "5"]] },
    },
    t_xy: {
      id: "t_xy",
      type: "table",
      name: "XY data",
      parentId: null,
      tableType: "xy",
      data: {
        columns: ["Title", "X", "Y_1", "Y_2"],
        rows: [
          [null, "1", "10", "20"],
          [null, "2", "11", "21"],
        ],
      },
    },
    a_nested_t: {
      id: "a_nested_t",
      type: "analysis",
      name: "Nested t test",
      parentId: "t_nested",
      analysisType: "nested-t-test",
      analysisParams: {},
    },
  },
  rootOrder: ["t_nested", "t_multi", "t_col", "t_xy"],
  childOrder: { t_nested: ["a_nested_t"], t_multi: [], t_col: [], t_xy: [], a_nested_t: [] },
  activeNodeId: "t_nested",
};
const seq163Written = writePzfx(seq163Project as never, APP_VERSION);
const seq163Xml = xmlOf(seq163Written);
const seq163Back = parsePzfx(seq163Xml);
const seq163BackTables = tablesOf(seq163Back.project);
const seq163ByName = (name: string) => seq163BackTables.find((t) => t.name === name);
const seq163Warnings = seq163Written.report.issues.filter((i) => i.severity === "warning").map((i) => i.message);

check("W15a nested table writes as OneWay, values verbatim (seq 163)", () => {
  const back = seq163ByName("Nested data");
  strictEqual((seq163Xml.match(/TableType="OneWay"/g) ?? []).length, 3, "nested + multiple + plain are OneWay");
  strictEqual(back?.tableType, "column", "reads back as Column");
  strictEqual(JSON.stringify(back?.data?.columns), JSON.stringify(nestedData163.columns), "columns verbatim");
  strictEqual(JSON.stringify(back?.data?.rows), JSON.stringify(nestedData163.rows), "rows verbatim");
  strictEqual(JSON.stringify(back?.data?.excluded ?? []), JSON.stringify(nestedData163.excluded), "excluded cell kept");
});

check("W15b multiple table writes as OneWay, values verbatim (seq 163)", () => {
  const back = seq163ByName("Multi var");
  strictEqual(back?.tableType, "column", "reads back as Column");
  strictEqual(JSON.stringify(back?.data?.columns), JSON.stringify(multiData163.columns), "columns verbatim");
  strictEqual(JSON.stringify(back?.data?.rows), JSON.stringify(multiData163.rows), "rows verbatim");
});

check("W15c mixed-format project writes all four tables (seq 163)", () => {
  strictEqual(
    JSON.stringify(seq163Written.report.tables),
    JSON.stringify(["Nested data", "Multi var", "Plain", "XY data"]),
    "report lists all four",
  );
  strictEqual(seq163BackTables.length, 4, "all four tables round-trip");
  strictEqual(seq163ByName("XY data")?.tableType, "xy", "XY table keeps its type");
  const res = validateXml(seq163Xml);
  ok(res.valid, `mixed-format project validates (${res.mechanism}: ${res.detail || "INVALID"})`);
});

check("W15d flattening is disclosed in the report, naming each table (seq 163)", () => {
  ok(
    seq163Warnings.some(
      (m) => m.includes("“Nested data”") && m.includes("Nested table") && m.includes("OneWay"),
    ),
    "nested warning names the table and OneWay",
  );
  ok(
    seq163Warnings.some(
      (m) => m.includes("“Multi var”") && m.includes("Multiple variables table") && m.includes("OneWay"),
    ),
    "multiple warning names the table and OneWay",
  );
  ok(!seq163Warnings.some((m) => m.includes("“Plain”") || m.includes("“XY data”")), "no warning for plain/XY tables");
});

check("W15e nested t test is registered, not written (seq 163)", () => {
  ok(
    seq163Written.report.analysesNotWritten.some(
      (s) => s.startsWith("Nested t test") && s.includes("nested-t-test"),
    ),
    seq163Written.report.analysesNotWritten.join(" | "),
  );
});

check("W15f mixed-format column table splits into one table per Y format (seq 163)", () => {
  const written = writePzfx(
    refusalProject("column", "Mixed formats", ["Title", "A_MEAN", "A_SD", "A_N", "B_1", "B_2"], [[null, "1", "2", "3", "4", "5"]]),
    APP_VERSION,
  );
  const xml = xmlOf(written);
  strictEqual(
    JSON.stringify(written.report.tables),
    JSON.stringify(["Mixed formats (SDN)", "Mixed formats (replicates)"]),
    "one table per format, suffixed",
  );
  const back = parsePzfx(xml);
  const tables = tablesOf(back.project);
  strictEqual(tables.length, 2, "two tables back");
  const sdn = tables.find((t) => t.name === "Mixed formats (SDN)");
  const reps = tables.find((t) => t.name === "Mixed formats (replicates)");
  strictEqual(JSON.stringify(sdn?.data?.columns), JSON.stringify(["Title", "A_MEAN", "A_SD", "A_N"]), "SDN columns");
  strictEqual(JSON.stringify(sdn?.data?.rows), JSON.stringify([[null, "1", "2", "3"]]), "SDN values");
  strictEqual(JSON.stringify(reps?.data?.columns), JSON.stringify(["Title", "B_1", "B_2"]), "replicates columns");
  strictEqual(JSON.stringify(reps?.data?.rows), JSON.stringify([[null, "4", "5"]]), "replicates values");
  ok(xml.includes('YFormat="SDN"'), "SDN table carries YFormat=SDN");
  ok(xml.includes('Replicates="2"'), "replicates table carries Replicates=2");
  ok(
    written.report.issues.some((i) => i.message.includes("“Mixed formats”") && i.message.includes("2 tables")),
    "split is disclosed in the report",
  );
  const res = validateXml(xml);
  ok(res.valid, `split file validates (${res.mechanism}: ${res.detail || "INVALID"})`);
});

check("W15g grouped table mixing summary and replicate groups splits (seq 163)", () => {
  const written = writePzfx(
    syntheticProject(
      {
        table_1: {
          id: "table_1",
          type: "table",
          name: "Grouped mixed",
          parentId: null,
          tableType: "grouped",
          data: {
            columns: ["Title", "A:Mean", "A:SD", "A:N", "B:Y1", "B:Y2"],
            rows: [[null, "1", "2", "3", "4", "5"]],
            groups: 2,
            // 2: group B genuinely has 2 replicate subcolumns. (Was 3:
            // the writer pads a replicate group to the declared count,
            // so the split read back with a phantom empty B:Y3 — the
            // fixture, not the writer, was inconsistent.)
            replicates: 2,
          },
        },
      },
      ["table_1"],
    ),
    APP_VERSION,
  );
  const xml = xmlOf(written);
  strictEqual(
    JSON.stringify(written.report.tables),
    JSON.stringify(["Grouped mixed (SDN)", "Grouped mixed (replicates)"]),
    "one TwoWay per group shape",
  );
  strictEqual((xml.match(/TableType="TwoWay"/g) ?? []).length, 2, "both splits are TwoWay");
  const back = parsePzfx(xml);
  const tables = tablesOf(back.project);
  const sdn = tables.find((t) => t.name === "Grouped mixed (SDN)");
  const reps = tables.find((t) => t.name === "Grouped mixed (replicates)");
  strictEqual(sdn?.tableType, "grouped", "summary split reads back as Grouped (#675: it is a grouped summary table, not a Column one)");
  strictEqual(sdn?.data?.summaryFormat, "mean-sd-n", "summary split keeps its format");
  strictEqual(JSON.stringify(sdn?.data?.columns), JSON.stringify(["Title", "A:Mean", "A:SD", "A:N"]), "SDN columns");
  strictEqual(JSON.stringify(sdn?.data?.rows), JSON.stringify([[null, "1", "2", "3"]]), "SDN values");
  strictEqual(reps?.tableType, "grouped", "replicates split stays Grouped");
  strictEqual(JSON.stringify(reps?.data?.columns), JSON.stringify(["Title", "B:Y1", "B:Y2"]), "replicates columns");
  strictEqual(JSON.stringify(reps?.data?.rows), JSON.stringify([[null, "4", "5"]]), "replicates values");
  ok(
    written.report.issues.some((i) => i.message.includes("“Grouped mixed”") && i.message.includes("2 tables")),
    "split is disclosed in the report",
  );
  const res = validateXml(xml);
  ok(res.valid, `split file validates (${res.mechanism}: ${res.detail || "INVALID"})`);
});

check("W15h mixed-format XY table splits, sharing X (seq 163)", () => {
  const written = writePzfx(
    syntheticProject(
      {
        table_1: {
          id: "table_1",
          type: "table",
          name: "XY mixed",
          parentId: null,
          tableType: "xy",
          data: {
            columns: ["Title", "X", "T_MEAN", "T_SD", "U_1", "U_2"],
            rows: [
              [null, "1", "10", "2", "30", "40"],
              [null, "2", "20", "3", "50", "60"],
            ],
            errorFormat: "sd",
          },
        },
      },
      ["table_1"],
    ),
    APP_VERSION,
  );
  const xml = xmlOf(written);
  strictEqual(
    JSON.stringify(written.report.tables),
    JSON.stringify(["XY mixed (SD)", "XY mixed (replicates)"]),
    "one XY table per format",
  );
  const back = parsePzfx(xml);
  const tables = tablesOf(back.project);
  strictEqual(tables.length, 2, "two tables back");
  const sd = tables.find((t) => t.name === "XY mixed (SD)");
  const reps = tables.find((t) => t.name === "XY mixed (replicates)");
  strictEqual(sd?.tableType, "xy", "SD split stays XY");
  strictEqual(JSON.stringify(sd?.data?.columns), JSON.stringify(["Title", "X", "T_MEAN", "T_SD"]), "SD columns + X");
  strictEqual(
    JSON.stringify(sd?.data?.rows),
    JSON.stringify([[null, "1", "10", "2"], [null, "2", "20", "3"]]),
    "SD values",
  );
  strictEqual(reps?.tableType, "xy", "replicates split stays XY");
  strictEqual(JSON.stringify(reps?.data?.columns), JSON.stringify(["Title", "X", "U_1", "U_2"]), "replicates columns + X");
  strictEqual(
    JSON.stringify(reps?.data?.rows),
    JSON.stringify([[null, "1", "30", "40"], [null, "2", "50", "60"]]),
    "replicates values",
  );
  const res = validateXml(xml);
  ok(res.valid, `split file validates (${res.mechanism}: ${res.detail || "INVALID"})`);
});

// ── W5 — refusals ──────────────────────────────────────────────────────

check("W5 project with no tables refuses", () => {
  throws(
    () => writePzfx(syntheticProject({}, []), APP_VERSION),
    (err: unknown) => err instanceof Error && err.message.includes("no data tables"),
  );
});

// ── W6 — schema validation ─────────────────────────────────────────────

for (const name of FIXTURES) {
  check(`W6 XSD validation — ${name}`, () => {
    const source = parsePzfx(fixtureXml(name));
    const xml = xmlOf(writePzfx(source.project, APP_VERSION));
    const res = validateXml(xml);
    ok(res.valid, `${name}: ${res.mechanism} says ${res.detail || "INVALID"}`);
  });
}

check("W6 XSD validation — minimal file", () => {
  const res = validateXml(xmlOf(writePzfx(minimalProject, APP_VERSION)));
  ok(res.valid, `minimal: ${res.mechanism} says ${res.detail || "INVALID"}`);
});

check("W6 negative control — Prism's own twoway_empty_yformat FAILS the XSD", () => {
  // The structural fallback catches this too (it flags YFormat=""), so the
  // control holds on every machine — it proves the check isn't vacuous.
  // Seq 605: a schema-compilation failure must NOT satisfy the control —
  // "the schema wouldn't compile" proves nothing about this file.
  const res = validateXml(fixtureXml("twoway_empty_yformat"));
  ok(res.mechanism !== "schema-error", `cannot prove the control fails — the schema did not compile (${res.detail})`);
  ok(!res.valid, `source twoway_empty_yformat must fail (${res.mechanism}: ${res.detail || "VALID"})`);
});

check("W6 (seq 605): validation reports a real verdict, never a schema-compilation failure", () => {
  // Pre-fix this failed on any machine whose lxml links libxml2 >= 2.14
  // (schema-error: complex type d is non-deterministic) while passing
  // vacuously on libxml2 2.9 — the seq 605 pin in tests/checks.ts is the
  // environment-independent half; this is the behavioural half.
  const res = validateXml(xmlOf(writePzfx(minimalProject, APP_VERSION)));
  ok(res.mechanism !== "schema-error", `schema did not compile under the active validator: ${res.detail}`);
  ok(res.valid, `minimal: ${res.mechanism} says ${res.detail || "INVALID"}`);
});

check("W6 (seq 605): a schema-compilation failure is reported as schema-error, not as an invalid export", () => {
  // Pins the interpretValidatorOutput distinction directly, with
  // synthetic validator output, so it holds on every machine regardless
  // of which libxml2 is installed: SCHEMA_ERROR maps to mechanism
  // "schema-error" and a detail that names the schema, while a real
  // INVALID verdict keeps its validator mechanism and its own detail.
  const schemaErr = interpretValidatorOutput(
    "MECHANISM schema-error\nRESULT SCHEMA_ERROR\ncomplex type 'd': The content model is not determinist.",
  );
  ok(schemaErr !== null, "schema-error output interprets to a verdict");
  strictEqual(schemaErr.mechanism, "schema-error");
  strictEqual(schemaErr.valid, false);
  ok(schemaErr.detail.startsWith("SCHEMA DID NOT COMPILE"), `detail names the schema: ${schemaErr.detail}`);
  const invalid = interpretValidatorOutput(
    "MECHANISM lxml\nRESULT INVALID\nElement 'Table', attribute 'YFormat': '' is not a valid value.",
  );
  ok(invalid !== null, "invalid output interprets to a verdict");
  strictEqual(invalid.mechanism, "lxml");
  strictEqual(invalid.valid, false);
  ok(!invalid.detail.startsWith("SCHEMA DID NOT COMPILE"), "an invalid export is not blamed on the schema");
  const valid = interpretValidatorOutput("MECHANISM lxml\nRESULT VALID\n");
  ok(valid !== null, "valid output interprets to a verdict");
  strictEqual(valid.mechanism, "lxml");
  strictEqual(valid.valid, true);
  strictEqual(interpretValidatorOutput("MECHANISM none\nRESULT INVALID\n"), null, "no validator means no verdict (structural fallback)");
  strictEqual(interpretValidatorOutput(""), null, "empty validator output is no verdict, not an invalid export");
  strictEqual(interpretValidatorOutput("MECHANISM lxml\n"), null, "a half-printed verdict is no verdict");
});

// ── F-series (fuzz lane L2): .pzfx round-trip edge cases ─────────────
// F1–F8 pin FIXED silent-loss behaviour (fail on the pre-fix reader/writer,
// pass now). P1–P7 are PINNED-ONLY findings: they assert the exact current
// lossy/coercive behaviour, labelled FINDING, because changing it would
// alter valid-file behaviour (the trim and the comma heuristic are the
// importer's documented readings of real files; a Template warning would
// fire on every real Prism file and break the checks.ts pin that the
// column fixture imports with zero issues). M1–M4 pin malformed-input
// handling that already failed loudly. Synthetic data only.

const fuzzProject = (rows: (string | null)[][], extra: { excluded?: string[] } = {}, name = "Fuzz") =>
  syntheticProject(
    {
      table_1: {
        id: "table_1",
        type: "table",
        name,
        parentId: null,
        tableType: "column",
        data: { columns: ["Title", "A"], rows, ...extra },
      },
    },
    ["table_1"],
  );
const fuzzBack = (project: ReturnType<typeof fuzzProject>) =>
  tablesOf(parsePzfx(xmlOf(writePzfx(project, APP_VERSION))).project)[0];
const fuzzXml = (inner: string, attrs = 'TableType="OneWay" XFormat="none"') =>
  `<?xml version="1.0" encoding="UTF-8"?><GraphPadPrismFile PrismXMLVersion="5.00">` +
  `<Table ID="Table0" ${attrs}><Title>Crafted</Title>${inner}</Table></GraphPadPrismFile>`;

check("F1 writer refuses XML-unrepresentable control characters, naming the codepoint", () => {
  throws(
    () => writePzfx(fuzzProject([[null, "a\u0001b"]]), APP_VERSION),
    (err: unknown) => err instanceof Error && err.message.includes("U+0001") && err.message.includes("Cannot write .pzfx"),
  );
  throws(
    () => writePzfx(fuzzProject([[null, "x\u000By"]]), APP_VERSION),
    (err: unknown) => err instanceof Error && err.message.includes("U+000B"),
  );
  // Tab is representable XML and stays allowed, interior position exact.
  strictEqual(
    JSON.stringify(fuzzBack(fuzzProject([[null, "a\tb"]], {}, "HasTab")).data!.rows),
    JSON.stringify([[null, "a\tb"]]),
    "tab survives",
  );
});

check("F2 writer refuses a lone surrogate instead of silently writing U+FFFD", () => {
  throws(
    () => writePzfx(fuzzProject([[null, "bad\uD800x"]]), APP_VERSION),
    (err: unknown) => err instanceof Error && err.message.includes("U+D800"),
  );
  // A paired surrogate (emoji) is representable and round-trips exactly.
  strictEqual(JSON.stringify(fuzzBack(fuzzProject([[null, "ok 😀"]])).data!.rows), JSON.stringify([[null, "ok 😀"]]));
});

check("F3 writer refuses a control character in a table name, not just in cells", () => {
  throws(
    () => writePzfx(fuzzProject([[null, "1"]], {}, "Bad\u001FName"), APP_VERSION),
    (err: unknown) => err instanceof Error && err.message.includes("U+001F"),
  );
});

check("F4 reader rejects content after the root element instead of ignoring it", () => {
  const junk = fuzzXml(`<YColumn><Title>Y</Title><Subcolumn><d>5</d></Subcolumn></YColumn>`) + `<Table><Title>Evil</Title></Table>`;
  const imported = parsePzfx(junk);
  strictEqual(imported.tables.length, 0, "no table imports from a two-document file");
  ok(
    imported.issues.some((i) => i.severity === "error" && i.message.includes("content after the root element")),
    `error names the trailing content: ${imported.issues.map((i) => i.message).join(" | ")}`,
  );
});

check("F5 reader warns when X subcolumns past X+X-error are left out", () => {
  const imported = parsePzfx(
    fuzzXml(
      `<XColumn><Title>X</Title><Subcolumn><d>1</d></Subcolumn><Subcolumn><d>0.1</d></Subcolumn><Subcolumn><d>999</d></Subcolumn></XColumn><YColumn><Title>Y</Title><Subcolumn><d>5</d></Subcolumn></YColumn>`,
      'TableType="XY" XFormat="error"',
    ),
  );
  strictEqual(
    JSON.stringify(tablesOf(imported.project)[0].data!.columns),
    JSON.stringify(["Title", "X", "X error", "Y"]),
    "X and X error kept, third subcolumn dropped",
  );
  ok(
    imported.issues.some((i) => i.severity === "warning" && i.message.includes("were left out")),
    `warns the extra subcolumn was left out: ${imported.issues.map((i) => i.message).join(" | ")}`,
  );
});

check("F6 reader warns when a second XColumn is left out, naming it", () => {
  const imported = parsePzfx(
    fuzzXml(
      `<XColumn><Title>X</Title><Subcolumn><d>1</d></Subcolumn></XColumn><XColumn><Title>X2</Title><Subcolumn><d>2</d></Subcolumn></XColumn><YColumn><Title>Y</Title><Subcolumn><d>5</d></Subcolumn></YColumn>`,
      'TableType="XY" XFormat="numbers"',
    ),
  );
  ok(
    imported.issues.some((i) => i.severity === "warning" && i.message.includes("X2") && i.message.includes("left out")),
    `warns X2 was left out: ${imported.issues.map((i) => i.message).join(" | ")}`,
  );
});

check("F7 reader warns when a second RowTitlesColumn is left out", () => {
  const imported = parsePzfx(
    fuzzXml(
      `<RowTitlesColumn><Subcolumn><d>R1</d></Subcolumn></RowTitlesColumn><RowTitlesColumn><Subcolumn><d>R2</d></Subcolumn></RowTitlesColumn><YColumn><Title>Y</Title><Subcolumn><d>5</d></Subcolumn></YColumn>`,
    ),
  );
  strictEqual(JSON.stringify(tablesOf(imported.project)[0].data!.rows), JSON.stringify([["R1", "5"]]), "first titles kept");
  ok(
    imported.issues.some((i) => i.severity === "warning" && i.message.includes("RowTitlesColumn")),
    "warns the second RowTitlesColumn was left out",
  );
});

check("F8 reader warns when a grouped title's “:” is sanitized to “-”", () => {
  const imported = parsePzfx(
    fuzzXml(
      `<YColumn><Title>1:10</Title><Subcolumn><d>1</d></Subcolumn><Subcolumn><d>2</d></Subcolumn></YColumn>`,
      'TableType="TwoWay" XFormat="none" YFormat="replicates" Replicates="2"',
    ),
  );
  strictEqual(
    JSON.stringify(tablesOf(imported.project)[0].data!.columns),
    JSON.stringify(["Title", "1-10:Y1", "1-10:Y2"]),
    "group imported sanitized",
  );
  ok(
    imported.issues.some((i) => i.severity === "warning" && i.message.includes("1:10") && i.message.includes("1-10")),
    `warns about the rename: ${imported.issues.map((i) => i.message).join(" | ")}`,
  );
});

check("F9 survivors round-trip exactly: unicode/emoji/RTL, spellings, exclusions, duplicates, 1x1", () => {
  const project = syntheticProject(
    {
      table_1: {
        id: "table_1",
        type: "table",
        name: "Tablé 😀 مرحبا",
        parentId: null,
        tableType: "column",
        data: {
          columns: ["Title", "café ☃", "café ☃"],
          rows: [
            ["日本語タイトル", "NaN", "-0"],
            ["مرحبا بالعالم", "Infinity", "1e+07"],
            [null, null, "x".repeat(5000)],
          ],
          excluded: ["2,2"],
        },
      },
    },
    ["table_1"],
  );
  const back = fuzzBack(project as never);
  strictEqual(back.name, "Tablé 😀 مرحبا", "unicode table name exact");
  strictEqual(JSON.stringify(back.data), JSON.stringify(project.nodes.table_1.data), "whole table exact");
});

check("F10 a 1-row all-null column round-trips (no phantom drop)", () => {
  strictEqual(JSON.stringify(fuzzBack(fuzzProject([[null, null]])).data!.rows), JSON.stringify([[null, null]]));
});

check("F11 reader rejects a trailing DOCTYPE after the root element", () => {
  const imported = parsePzfx(fuzzXml(`<YColumn><Title>Y</Title><Subcolumn><d>5</d></Subcolumn></YColumn>`) + `<!DOCTYPE x>`);
  strictEqual(imported.tables.length, 0, "no table imports when a DOCTYPE trails the root");
  ok(
    imported.issues.some((i) => i.severity === "error" && i.message.includes("content after the root element")),
    `error names the trailing content: ${imported.issues.map((i) => i.message).join(" | ")}`,
  );
});

check("F12 reader warns when a RowTitlesColumn's second subcolumn is left out", () => {
  const imported = parsePzfx(
    fuzzXml(
      `<RowTitlesColumn><Subcolumn><d>R1</d></Subcolumn><Subcolumn><d>RX</d></Subcolumn></RowTitlesColumn><YColumn><Title>Y</Title><Subcolumn><d>5</d></Subcolumn></YColumn>`,
    ),
  );
  strictEqual(JSON.stringify(tablesOf(imported.project)[0].data!.rows), JSON.stringify([["R1", "5"]]), "first subcolumn kept");
  ok(
    imported.issues.some((i) => i.severity === "warning" && i.message.includes("RowTitlesColumn") && i.message.includes("left out")),
    `warns the second subcolumn was left out: ${imported.issues.map((i) => i.message).join(" | ")}`,
  );
});

check("F13 reader warns when an XAdvancedColumn's second subcolumn is left out", () => {
  const imported = parsePzfx(
    fuzzXml(
      `<XColumn><Title>X</Title><Subcolumn><d>1</d></Subcolumn></XColumn><XAdvancedColumn><Title>X</Title><Subcolumn><d>d1</d></Subcolumn><Subcolumn><d>dX</d></Subcolumn></XAdvancedColumn><YColumn><Title>Y</Title><Subcolumn><d>5</d></Subcolumn></YColumn>`,
      'TableType="XY" XFormat="date"',
    ),
  );
  ok(
    imported.issues.some((i) => i.severity === "warning" && i.message.includes("XAdvancedColumn") && i.message.includes("left out")),
    `warns the second subcolumn was left out: ${imported.issues.map((i) => i.message).join(" | ")}`,
  );
});

// ── Pinned-only findings (exact current behaviour, suite stays green) ──

// Seq 767 decision (plane2 lane G, supersedes the old P1 finding): text
// cells keep exact padding and a spaces-only cell survives; only a
// numeric-shaped value's padding trims (" 42 "→"42") and "" reads null.
check("P1 (seq 767 decision): numeric padding trims, text padding and spaces-only cells survive, empty reads null", () => {
  const back = fuzzBack(fuzzProject([["r", " 42 "], ["r2", " hello "], ["r3", " "], ["r4", ""]]));
  strictEqual(
    JSON.stringify(back.data!.rows),
    JSON.stringify([["r", "42"], ["r2", " hello "], ["r3", " "], ["r4", null]]),
    "pzfxCellValue: numbers trim, text keeps exact padding, empty is null",
  );
});

check("P2 FINDING (coercion, pinned): comma numbers with no dot evidence read as comma decimals — “1,000”→“1.000”", () => {
  const back = fuzzBack(fuzzProject([[null, "1,000"], [null, "1,5"], [null, "4,096e+007"]]));
  strictEqual(
    JSON.stringify(back.data!.rows),
    JSON.stringify([[null, "1.000"], [null, "1.5"], [null, "4.096e+007"]]),
    "the reader's documented heuristic, pinned for the writer round-trip",
  );
});

check("P3 FINDING (coercion, pinned): newline in titles collapses to one space; interior data newline survives", () => {
  const project = syntheticProject(
    {
      table_1: {
        id: "table_1",
        type: "table",
        name: "My\nTable",
        parentId: null,
        tableType: "column",
        data: {
          columns: ["Title", "A\nB"],
          rows: [["row\ntitle", "cell\nvalue"]],
        },
      },
    },
    ["table_1"],
  );
  const back = fuzzBack(project as never);
  strictEqual(back.name, "My Table", "table name newline collapsed");
  strictEqual(JSON.stringify(back.data!.columns), JSON.stringify(["Title", "A B"]), "column name newline collapsed");
  strictEqual(
    JSON.stringify(back.data!.rows),
    JSON.stringify([["row title", "cell\nvalue"]]),
    "row-title newline collapsed, data newline kept",
  );
});

check("P4: a non-empty <Template> blob imports tables and warns what was not transferred", () => {
  const xml =
    `<?xml version="1.0" encoding="UTF-8"?><GraphPadPrismFile PrismXMLVersion="5.00">` +
    `<Table ID="Table0" XFormat="none" TableType="OneWay"><Title>T</Title><YColumn><Title>Y</Title><Subcolumn><d>5</d></Subcolumn></YColumn></Table>` +
    `<Template dt:dt="bin.base64" xmlns:dt="urn:schemas-microsoft-com:datatypes">QUJD</Template></GraphPadPrismFile>`;
  const imported = parsePzfx(xml);
  strictEqual(imported.tables.length, 1, "tables still import");
  ok(
    imported.issues.some(
      (i) => i.message.includes("<Template>") && i.message.includes("not transferred"),
    ),
    "workflow fidelity (#124): analyses/graphs/layouts in the blob are named as not transferred, never dropped silently",
  );
});

check("P5 FINDING (cosmetic, pinned): only Excluded=\"1\" exactly counts — TRUE/true/“1 ” are ignored", () => {
  const imported = parsePzfx(
    fuzzXml(
      `<YColumn><Title>Y</Title><Subcolumn><d Excluded="TRUE">1</d><d Excluded="true">2</d><d Excluded="1 ">3</d><d Excluded="0">4</d><d Excluded="1">5</d></Subcolumn></YColumn>`,
    ),
  );
  strictEqual(
    JSON.stringify(tablesOf(imported.project)[0].data!.excluded ?? []),
    JSON.stringify(["4,1"]),
    "only the exact “1” marks excluded",
  );
});

check("P6 FINDING (coercion, pinned): out-of-model JS number cells coerce via String() — -0→“0”, NaN→“NaN”", () => {
  const back = fuzzBack(fuzzProject([[null, -0 as never], [null, NaN as never], [null, Infinity as never]]));
  strictEqual(
    JSON.stringify(back.data!.rows),
    JSON.stringify([[null, "0"], [null, "NaN"], [null, "Infinity"]]),
    "number cells are outside the string model; String(-0) is “0”",
  );
});

check("P7 graphs are enumerated by name on write (seq 289)", () => {
  const project = {
    nodes: {
      t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "column", data: { columns: ["Title", "A"], rows: [[null, "1"]] } },
      g1: { id: "g1", type: "graph", name: "My Graph", parentId: "t1" },
      a1: { id: "a1", type: "analysis", name: "My ANOVA", parentId: "t1", analysisType: "anova", analysisParams: {} },
    },
    rootOrder: ["t1"],
    childOrder: { t1: ["a1", "g1"] },
    activeNodeId: "t1",
  } as unknown as ProjectFilePayload;
  const written = writePzfx(project, APP_VERSION);
  strictEqual(
    JSON.stringify(written.report.analysesNotWritten),
    JSON.stringify(["My ANOVA (anova — .pzfx never contains analyses)"]),
    "analyses enumerated by name",
  );
  ok(written.report.issues.some((i) => i.message.includes("Graphs are not written")), "graph warning present");
  ok(written.report.issues.some((i) => i.message.includes("My Graph")), "the graph itself is named");
});

// ── Malformed inputs: clear errors, no hang, no silent success ─────────

check("M1 truncated XML errors clearly and imports nothing", () => {
  const imported = parsePzfx(fuzzXml(`<YColumn><Title>Y</Title><Subcolumn><d>5</d>`).slice(0, 120));
  strictEqual(imported.tables.length, 0);
  ok(imported.issues.some((i) => i.severity === "error" && i.message.includes("Not a valid .pzfx file")), "clear error");
});

check("M2 nesting deeper than the cap errors instead of overflowing the stack", () => {
  const deep = `<?xml version="1.0"?><GraphPadPrismFile>${"<a>".repeat(500)}${"</a>".repeat(500)}</GraphPadPrismFile>`;
  const imported = parsePzfx(deep);
  strictEqual(imported.tables.length, 0);
  ok(imported.issues.some((i) => i.severity === "error" && i.message.includes("deeper")), "depth error named");
});

check("M3 a DOCTYPE entity definition errors immediately — no expansion, no hang", () => {
  const xml =
    `<?xml version="1.0"?><!DOCTYPE GraphPadPrismFile [<!ENTITY x "0123456789">]>` +
    `<GraphPadPrismFile PrismXMLVersion="5.00"><Table ID="Table0" TableType="OneWay" XFormat="none"><Title>T</Title>` +
    `<YColumn><Title>Y</Title><Subcolumn><d>&x;&x;</d></Subcolumn></YColumn></Table></GraphPadPrismFile>`;
  const imported = parsePzfx(xml);
  strictEqual(imported.tables.length, 0, "entity file does not import");
  ok(imported.issues.some((i) => i.severity === "error"), "loud error");
});

check("M4 declared counts that lie are tolerated from the actual elements (Subcolumns/Replicates attrs ignored)", () => {
  const lied = parsePzfx(fuzzXml(`<YColumn Subcolumns="99"><Title>Y</Title><Subcolumn><d>5</d><d>6</d></Subcolumn></YColumn>`));
  strictEqual(JSON.stringify(tablesOf(lied.project)[0].data!.rows), JSON.stringify([[null, "5"], [null, "6"]]), "actual rows kept");
  const huge = parsePzfx(
    fuzzXml(`<YColumn><Title>G</Title><Subcolumn><d>1</d></Subcolumn></YColumn>`, 'TableType="TwoWay" XFormat="none" YFormat="replicates" Replicates="999999999"'),
  );
  strictEqual(
    JSON.stringify(tablesOf(huge.project)[0].data!.columns),
    JSON.stringify(["Title", "G:Y1"]),
    "huge declared Replicates does not fabricate columns",
  );
});

console.log(`\nXSD validation ran via: ${[...mechanisms].join(", ") || "none"}`);
console.log(`\n${checks - failures}/${checks} checks passed.`);
process.exit(failures ? 1 : 0);
