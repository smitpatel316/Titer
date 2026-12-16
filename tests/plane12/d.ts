// Lane D (plane12/cr-low-d) — Round 12 CodeRabbit flow/files/import
// burn-down pins. Base: origin/main bbd22e0d (2.5.0 build 72).
// Standalone: node --import tsx tests/plane12/d.ts
// FIX pins fail on base, pass on head. CONTROL pins pass on both.
//
// Mediums: Med#3 headerless comma tables, Med#4 linked-refresh decimal
// normalization, Med#53 synthetic root names, Med#61 pzfx numeric-cell
// regex, Med#63 bounded PZF expansion.
// Lows fixed: 19 heading capture, 30 CDATA/comment pass, 31 scoped
// namespaces, 32 omitted comp-ref, 33 reserve tree ids, 34 ellipse
// overflow, 35 quadrant one divider, 36 use-as-complement 0/1,
// 39 URI network authority, 40 Comp- lookup, 92 pzfx epilog, 93 X
// warnings, 163 pzfx element counts, 186 Template warning order,
// 199 one-pass entity decode, 200 XML names, 201 inclusive maxima,
// 202 iterative boolean traversal, 210 quote-state reset,
// 300 PI-aware xlsx sanitize.
import JSZip from "jszip";
import { detectDelimiter, importTabularFile, parseDelimited, parseXlsx, rowsToTable } from "../../src/lib/tabular-import";
import { parseLinkedSource } from "../../src/lib/linked-paste";
import { parsePzfx, pzfxCellValue } from "../../src/lib/pzfx";
import { parsePzf } from "../../src/lib/pzf";
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";
import { evaluatePredicate, importGatingMl } from "../../src/flow/gating";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
};
const throws = (fn: () => unknown): boolean => {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
};
const deepEq = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

// ── tabular-import: Med#3, Low19, Low210, Med#4 ──────────────────────────
check(
  "Med3 FIX headerless comma table keeps comma delimiter",
  detectDelimiter("1,2\n3,4\n", "\t") === ",",
  `got ${JSON.stringify(detectDelimiter("1,2\n3,4\n", "\t"))}`,
);
check(
  "Med3 CONTROL headed decimal-comma tsv still reads tab",
  detectDelimiter("Value\n1,5\n2,75\n", "\t") === "\t",
);
{
  const t = rowsToTable(
    [
      ["1", "2"],
      ["3", "4"],
    ],
    "numbers.txt",
  );
  check("Med3 CONTROL rowsToTable numeric grid", deepEq(t.data.rows, [[null, "1", "2"], [null, "3", "4"]]), JSON.stringify(t.data.rows));
  const headed = rowsToTable(
    [
      ["1,5", "Value"],
      ["sample", "2"],
    ],
    "x.csv",
    true,
  );
  check(
    "Low19 FIX explicit row-title heading keeps source decimal comma",
    headed.data.rowTitleHeader === "1,5" && deepEq(headed.data.columns, ["Title", "Value"]) && deepEq(headed.data.rows, [["sample", "2"]]),
    JSON.stringify({ h: headed.data.rowTitleHeader, c: headed.data.columns, r: headed.data.rows }),
  );
  const headed2 = rowsToTable(
    [
      ["Value", "1,5"],
      ["2", "sample"],
    ],
    "x.csv",
    true,
  );
  check(
    "Low19 FIX explicit data heading keeps source decimal comma",
    deepEq(headed2.data.columns, ["Title", "Value", "1,5"]) && deepEq(headed2.data.rows, [[null, "2", "sample"]]),
    JSON.stringify({ c: headed2.data.columns, r: headed2.data.rows }),
  );
  const body = rowsToTable(
    [
      ["Value"],
      ["1,5"],
      ["2,75"],
    ],
    "v.tsv",
  );
  check(
    "Low19 CONTROL headed decimal-comma body still converts",
    deepEq(body.data.rows, [[null, "1.5"], [null, "2.75"]]),
    JSON.stringify(body.data.rows),
  );
}
check(
  "Low210 FIX quote state resets after whitespace separator",
  (() => {
    try {
      return deepEq(parseDelimited('"" 1 2\n"" 3 4\n', " "), [
        ["", "1", "2"],
        ["", "3", "4"],
      ]);
    } catch {
      return false;
    }
  })(),
);
{
  const rows = await parseLinkedSource("v.tsv", '"1,5"\n"2,75"\n');
  check("Med4 FIX linked source decimal commas normalized", deepEq(rows, [["1.5"], ["2.75"]]), JSON.stringify(rows));
}
{
  const t = await importTabularFile("numbers.txt", "1,2\n3,4\n");
  check(
    "Med3 FIX headerless numbers.txt imports as two columns",
    deepEq(t.data.columns, ["Title", "A", "B"]) && deepEq(t.data.rows, [[null, "1", "2"], [null, "3", "4"]]),
    JSON.stringify({ c: t.data.columns, r: t.data.rows }),
  );
}

// ── xlsx scans: Low300 FIX, Low164 already fixed CONTROL ─────────────────
async function xlsxBytes(sheetXml: string, sharedXml: string | null): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>${sharedXml ? `<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>` : ""}</Types>`,
  );
  zip.file("xl/workbook.xml", `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`);
  zip.file("xl/worksheets/sheet1.xml", sheetXml);
  if (sharedXml) zip.file("xl/sharedStrings.xml", sharedXml);
  return zip.generateAsync({ type: "uint8array" });
}
const sheetHead = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>`;
const sheetTail = `</sheetData></worksheet>`;
const rowOf = (n: number, v: string) => `<row r="${n}"><c r="A${n}"><v>${v}</v></c></row>`;
{
  const bytes = await xlsxBytes(sheetHead + rowOf(1, "1") + `<?p <!-- ?>` + rowOf(2, "2") + `<!-- x -->` + rowOf(3, "3") + sheetTail, null);
  const parsed = await parseXlsx(bytes);
  check("Low300 FIX PI comment marker does not swallow row 2", deepEq(parsed.sheet.rows, [["1"], ["2"], ["3"]]), JSON.stringify(parsed.sheet.rows));
}
{
  const bytes = await xlsxBytes(
    sheetHead + `<!-- <c/> -->` + rowOf(1, "7") + sheetTail,
    `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="1" uniqueCount="1"><si><t><![CDATA[<si/>]]></t></si></sst>`,
  );
  const parsed = await parseXlsx(bytes);
  check(
    "Low164 CONTROL comment/CDATA shapes are not counted as elements",
    deepEq(parsed.sheet.rows, [["7"]]),
    JSON.stringify(parsed.sheet.rows),
  );
}

// ── pzfx: Med#61, Low92, Low93, Low163, Low186 ────────────────────────────
const pzfxDoc = (inner: string, tail = "") =>
  `<?xml version="1.0" encoding="UTF-8"?><GraphPadPrismFile xmlns="http://graphpad.com/prism/Prism.htm" PrismXMLVersion="5.00">${inner}</GraphPadPrismFile>${tail}`;
const oneWayTable = (title: string, extra = "") =>
  `<Table ID="T${title}" XFormat="none" TableType="OneWay"><Title>${title}</Title>${extra}<YColumn Subcolumns="1"><Title>Y</Title><Subcolumn><d>1</d><d>2</d></Subcolumn></YColumn></Table>`;
{
  // Med#61: language-identical differential vs the old overlapping regex,
  // observed through pzfxCellValue's padding rule (numeric-shaped values
  // trim their edge padding; other text keeps it verbatim).
  const oldRe = /^[+-]?(\d[\d,]*\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  const alphabet = "0123456789.,eE+-x ";
  let seed = 123456789;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  let mismatch = "";
  const corpus: string[] = [
    "1.", "1.5", ".5", "+1e3", "1,234", "1,234.5", "1,5", "0", "-0.0", "12e-3", "1..2", ".", "+", "1e", "1,2,3.4.5", "999,999,999",
  ];
  for (let i = 0; i < 6000; i++) {
    const len = 1 + Math.floor(rnd() * 9);
    let s = "";
    for (let j = 0; j < len; j++) s += alphabet[Math.floor(rnd() * alphabet.length)];
    corpus.push(s.trim().replace(/\s+/g, " "));
  }
  for (const s of corpus) {
    if (s === "" || /[\r\n]/.test(s)) continue;
    const numericNew = pzfxCellValue(` ${s} `) === s.trim();
    if (numericNew !== oldRe.test(s.trim())) {
      mismatch = JSON.stringify(s);
      break;
    }
  }
  check("Med61 CONTROL numeric-cell language identical to old regex (differential)", mismatch === "", mismatch);
  const hostile = "1".repeat(60000) + "x";
  const t0 = Date.now();
  const v = pzfxCellValue(hostile);
  const ms = Date.now() - t0;
  check("Med61 FIX digit-heavy nonnumeric cell fails fast", v === hostile && ms < 300, `${ms}ms`);
}
{
  const base = pzfxDoc(oneWayTable("T"));
  const withDecl = parsePzfx(base + `<?xml version="1.0"?>`);
  check(
    "Low92 FIX trailing xml declaration rejected",
    withDecl.issues.some((i) => i.severity === "error"),
    JSON.stringify(withDecl.issues),
  );
  const withDoctype = parsePzfx(base + `<!DOCTYPE GraphPadPrismFile>`);
  check("Low92 CONTROL trailing doctype rejected", withDoctype.issues.some((i) => i.severity === "error"));
  const withPi = parsePzfx(base + `<?pi some data?><!-- tail note -->`);
  check("Low92 CONTROL trailing PI and comment still accepted", withPi.tables.length === 1, JSON.stringify(withPi.issues));
}
{
  const xcol = (t: string) => `<XColumn><Title>${t}</Title><Subcolumn><d>10</d></Subcolumn></XColumn>`;
  const ow = parsePzfx(pzfxDoc(oneWayTable("OW", xcol("Xa") + xcol("Xb"))));
  const owText = ow.issues.map((i) => i.message).join("\n");
  check(
    "Low93 FIX OneWay X warnings do not claim retained X",
    !owText.includes("was imported") && owText.includes("left out of this table type"),
    owText,
  );
  const xy = parsePzfx(
    pzfxDoc(
      `<Table ID="XY1" XFormat="none" TableType="XY"><Title>XYT</Title>${xcol("Xa")}${xcol("Xb")}<YColumn Subcolumns="1"><Title>Y</Title><Subcolumn><d>1</d></Subcolumn></YColumn></Table>`,
    ),
  );
  const xyText = xy.issues.map((i) => i.message).join("\n");
  check("Low93 CONTROL XY X warning keeps imported wording", /only the first.*was imported/.test(xyText), xyText);
}
{
  const padded = parsePzfx(pzfxDoc(oneWayTable("T") + `<!--${"<d/>".repeat(2000001)}-->`));
  check("Low163 FIX comment text is not counted as values", padded.tables.length === 1, JSON.stringify(padded.issues.map((i) => i.message)));
  const many = `<d>1</d>`.repeat(2000001);
  const over = parsePzfx(
    pzfxDoc(`<Table ID="BIG" TableType="OneWay"><Title>B</Title><YColumn><Title>Y</Title><Subcolumn>${many}</Subcolumn></YColumn></Table>`),
  );
  check("Low163 CONTROL 2,000,001 actual values still refused", over.issues.some((i) => i.severity === "error") && over.tables.length === 0);
}
{
  const bogus = (t: string) =>
    `<Table ID="T${t}" TableType="BogusType"><Title>${t}</Title><YColumn Subcolumns="1"><Title>Y</Title><Subcolumn><d>1</d></Subcolumn></YColumn></Table>`;
  const doc = pzfxDoc(bogus("T1") + bogus("T2") + `<Template>blobblob</Template>`);
  const r = parsePzfx(doc);
  check(
    "Low186 FIX Template loss warning precedes table warnings",
    r.issues.length >= 2 && r.issues[0].message.includes("<Template>"),
    JSON.stringify(r.issues.map((i) => i.message)),
  );
  const clean = parsePzfx(pzfxDoc(oneWayTable("T1") + `<Template>   </Template>`));
  check("Low186 CONTROL empty Template stays warning-free", !clean.issues.some((i) => i.message.includes("<Template>")));
}

// ── pzf: Med#63 ───────────────────────────────────────────────────────────
function taggedString(tag: number, value: string): Uint8Array {
  const body = new TextEncoder().encode(value);
  const out = new Uint8Array(2 + 4 + body.length + 1);
  const v = new DataView(out.buffer);
  v.setUint16(0, tag, true);
  v.setUint32(2, body.length + 1, true);
  out.set(body, 6);
  out[6 + body.length] = 0;
  return out;
}
function pzfColumn(title: string, count: number): Uint8Array {
  const head = taggedString(0x0009, title);
  const out = new Uint8Array(head.length + 12 + count * 12);
  const v = new DataView(out.buffer);
  out.set(head, 0);
  v.setUint16(head.length, 0x0010, true);
  v.setUint32(head.length + 2, count * 12 + 6, true);
  v.setUint16(head.length + 6, 0, true);
  v.setUint32(head.length + 8, count, true);
  for (let i = 0; i < count; i++) {
    const at = head.length + 12 + i * 12;
    v.setUint32(at, 1, true);
    v.setUint32(at + 4, 0, true);
    v.setFloat32(at + 8, 1.5, true);
  }
  return out;
}
function pzfFile(blockTitle: string, columns: Uint8Array[]): Uint8Array {
  const contentLen = columns.reduce((n, c) => n + c.length, 0);
  const title = taggedString(0x0009, blockTitle);
  const head = new Uint8Array(8 + title.length + 6);
  head.set(new TextEncoder().encode("PCFFGRA4"), 0);
  head.set(title, 8);
  const v = new DataView(head.buffer);
  v.setUint16(8 + title.length, 0x000a, true);
  v.setUint32(8 + title.length + 2, contentLen, true);
  const out = new Uint8Array(head.length + contentLen);
  out.set(head, 0);
  let at = head.length;
  for (const c of columns) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
{
  const cols = [pzfColumn("Y", 30000)];
  for (let i = 0; i < 100; i++) cols.push(pzfColumn(`E${i}`, 0));
  const r = parsePzf(pzfFile("Wide", cols));
  check(
    "Med63 FIX expanded PZF table refused before allocation",
    r.tables.length === 0 && r.issues.some((i) => i.severity === "error"),
    JSON.stringify({ t: r.tables.length, i: r.issues.map((x) => x.message) }),
  );
  const small = parsePzf(pzfFile("Small", [pzfColumn("Y", 3), pzfColumn("Z", 2)]));
  const smallNode = small.project.nodes[small.project.rootOrder[0]];
  const smallRows = smallNode?.type === "table" ? smallNode.data?.rows : undefined;
  check(
    "Med63 CONTROL ordinary short-column padding preserved",
    small.tables.length === 1 &&
      deepEq(smallRows, [
        [null, "1.5", "1.5"],
        [null, "1.5", "1.5"],
        [null, "1.5", null],
      ]),
    JSON.stringify(smallRows ?? small.issues),
  );
}

// ── wsp-reader: Med#53, Low39, Low40, Low201 (wsp), Low202 ────────────────
const wspHead = `<?xml version="1.0"?><Workspace version="20.0" xmlns:gating="http://www.isac-net.org/std/Gating-ML/v2.0/gating" xmlns:transforms="http://www.isac-net.org/std/Gating-ML/v2.0/transformations" xmlns:data-type="http://www.isac-net.org/std/Gating-ML/v2.0/datatypes"><SampleList>`;
const wspTail = `</SampleList></Workspace>`;
const wspKeywords = `<Keywords><Keyword name="$PAR" value="2"/><Keyword name="$TOT" value="100"/><Keyword name="$P1N" value="CD4"/><Keyword name="$P2N" value="CD8"/></Keywords>`;
const wspSample = (uri: string, body: string, keywords = wspKeywords) =>
  `<Sample><DataSet uri="${uri}"/>${keywords}<SampleNode name="S.fcs" count="100"><Subpopulations>${body}</Subpopulations></SampleNode></Sample>`;
const openRectGate = (cd4Max?: string) =>
  `<Gate><gating:RectangleGate>` +
  `<gating:dimension gating:min="0"${cd4Max ? ` gating:max="${cd4Max}"` : ""}><data-type:fcs-dimension data-type:name="CD4"/></gating:dimension>` +
  `<gating:dimension gating:min="5"><data-type:fcs-dimension data-type:name="CD8"/></gating:dimension>` +
  `</gating:RectangleGate></Gate>`;
{
  const body =
    `<Population name="P1"><Subpopulations><Population name="R">${openRectGate()}</Population></Subpopulations></Population>` +
    `<Population name="P2"><Subpopulations><Population name="R">${openRectGate()}</Population></Subpopulations></Population>` +
    `<Population name="R (CD4)"/>`;
  const parsed = parseFlowWorkspace(wspHead + wspSample("file:/data/s.fcs", body) + wspTail);
  const pops = parsed.samples[0].sample.gating?.populations ?? [];
  const rootId = pops[0]?.id;
  const rootNames = pops.filter((p) => p.parentId === rootId).map((p) => p.name);
  check(
    "Med53 FIX synthetic root population names unique against siblings and originals",
    new Set(rootNames).size === rootNames.length && rootNames.includes("R (CD4)") && rootNames.some((n) => n.startsWith("R (CD4) ") || n.startsWith("R (CD4)_")),
    JSON.stringify(rootNames),
  );
}
{
  const ws = wspHead + wspSample("file://server/share/sample.fcs", "") + wspSample("file:///data/a.fcs", "") + wspSample("file:/data/b.fcs", "") + wspSample("file://localhost/data/c.fcs", "") + wspTail;
  const paths = parseFlowWorkspace(ws).samples.map((s) => s.sample.sourcePath);
  check(
    "Low39 FIX file URI network authority preserved",
    deepEq(paths, ["//server/share/sample.fcs", "/data/a.fcs", "/data/b.fcs", "/data/c.fcs"]),
    JSON.stringify(paths),
  );
}
{
  const matrix =
    `<transforms:spilloverMatrix prefix="Comp-"><data-type:parameters>` +
    `<data-type:parameter data-type:name="CD4"/><data-type:parameter data-type:name="CD8"/></data-type:parameters>` +
    `<transforms:spillover data-type:parameter="CD4"><transforms:coefficient data-type:parameter="CD4" transforms:value="1"/><transforms:coefficient data-type:parameter="CD8" transforms:value="0"/></transforms:spillover>` +
    `<transforms:spillover data-type:parameter="CD8"><transforms:coefficient data-type:parameter="CD4" transforms:value="0"/><transforms:coefficient data-type:parameter="CD8" transforms:value="1"/></transforms:spillover></transforms:spilloverMatrix>`;
  const xforms = `<Transformations><transforms:logicle transforms:T="262144" transforms:W="0.5" transforms:M="4.5" transforms:A="0"><data-type:parameter data-type:name="Comp-CD4"/></transforms:logicle></Transformations>`;
  const gate =
    `<Population name="G"><Gate><gating:RectangleGate>` +
    `<gating:dimension gating:min="100"><data-type:fcs-dimension data-type:name="Comp-CD4"/></gating:dimension>` +
    `</gating:RectangleGate></Gate></Population>`;
  const sample = `<Sample><DataSet uri="file:/data/s.fcs"/>${matrix}${xforms}<Keywords><Keyword name="$TOT" value="10"/></Keywords><SampleNode name="S.fcs" count="10"><Subpopulations>${gate}</Subpopulations></SampleNode></Sample>`;
  const parsed = parseFlowWorkspace(wspHead + sample + wspTail);
  const s = parsed.samples[0].sample;
  const gatePop = s.gating?.populations.find((p) => p.name === "G");
  check(
    "Low40 FIX Comp- transform and gate resolve via matrix names before inference",
    s.transforms?.[0]?.parameter === "CD4" &&
      deepEq(s.parameters.map((p) => p.name), ["CD4", "CD8"]) &&
      gatePop?.predicate?.kind === "range" &&
      gatePop.predicate.param === "CD4",
    JSON.stringify({ t: s.transforms, p: s.parameters.map((x) => x.name), pred: gatePop?.predicate }),
  );
}
{
  const parsed = parseFlowWorkspace(wspHead + wspSample("file:/data/s.fcs", `<Population name="R">${openRectGate("10")}</Population>`) + wspTail);
  const pops = parsed.samples[0].sample.gating?.populations ?? [];
  const range = pops.find((p) => p.predicate?.kind === "range" && p.predicate.param === "CD4")?.predicate;
  // Superseded by plane13 Low41: FlowJo rectangle maxima are exclusive,
  // so the WSP expansion keeps the exact max (half-open range); the
  // Gating-ML Low201 pins below keep their inclusive maxima.
  check(
    "Low201 FIX wsp open-rect expansion keeps exact max at boundary (Low41 supersedes)",
    range !== undefined && range.kind === "range" && range.max === 10 && evaluatePredicate(range, [Float32Array.from([10])], ["CD4"], 0) === false,
    JSON.stringify(range),
  );
}
{
  const N = 20000;
  let body = "";
  for (let i = 1; i <= N; i++) {
    const target = i === N ? "Leaf" : `B${i + 1}`;
    body += `<NotNode name="B${i}"><Dependents><Dependent name="${target}"/></Dependents></NotNode>`;
  }
  body += `<Population name="Leaf"/>`;
  let result: ReturnType<typeof parseFlowWorkspace> | null = null;
  let threw = false;
  try {
    result = parseFlowWorkspace(wspHead + wspSample("file:/data/s.fcs", body) + wspTail);
  } catch {
    threw = true;
  }
  const b1 = result?.samples[0].sample.gating?.populations.find((p) => p.name === "B1");
  check("Low202 FIX 20000-deep boolean chain parses without stack overflow", !threw && b1?.predicate?.kind === "boolean", threw ? "threw" : JSON.stringify(b1?.predicate));
  const cyc =
    `<NotNode name="A"><Dependents><Dependent name="B"/></Dependents></NotNode>` +
    `<NotNode name="B"><Dependents><Dependent name="A"/></Dependents></NotNode>`;
  const cycParsed = parseFlowWorkspace(wspHead + wspSample("file:/data/s.fcs", cyc) + wspTail);
  const cycPops = cycParsed.samples[0].sample.gating?.populations ?? [];
  check(
    "Low202 CONTROL boolean cycle still dropped with warning",
    cycPops.filter((p) => p.name === "A" || p.name === "B").every((p) => p.predicate === undefined) &&
      cycParsed.warnings.some((w) => w.includes("references itself")),
    JSON.stringify(cycPops.map((p) => [p.name, p.predicate])),
  );
}

// ── gating.ts: Low30, 31, 32, 33, 34, 35, 36, 199, 200, 201 ────────────────
const gHead =
  `<?xml version="1.0" encoding="UTF-8"?>\n<gating:Gating-ML xmlns:gating="http://www.isac-net.org/std/Gating-ML/v2.0/gating" ` +
  `xmlns:transforms="http://www.isac-net.org/std/Gating-ML/v2.0/transformations" xmlns:data-type="http://www.isac-net.org/std/Gating-ML/v2.0/datatypes">`;
const gTail = `</gating:Gating-ML>`;
const rangeGateXml =
  `<gating:RectangleGate gating:id="Range1"><gating:dimension gating:min="100"><data-type:fcs-dimension data-type:name="FSC-H"/></gating:dimension></gating:RectangleGate>`;
{
  const doc = gHead + `<data-type:custom_info><![CDATA[note <!-- inner]]></data-type:custom_info><!-- real -->` + rangeGateXml + gTail;
  let okImport = false;
  try {
    const r = importGatingMl(doc);
    okImport = r.populations.some((p) => p.id === "Range1" && p.predicate?.kind === "range");
  } catch {
    okImport = false;
  }
  check("Low30 FIX comment marker inside CDATA stays text", okImport);
}
{
  const doc = gHead + `<data-type:custom_info><_annotation/></data-type:custom_info>` + rangeGateXml + gTail;
  let okImport = false;
  try {
    okImport = importGatingMl(doc).populations.length === 1;
  } catch {
    okImport = false;
  }
  check("Low200 FIX underscore-led XML name accepted", okImport);
  const bad = gHead + `<data-type:custom_info><1bad/></data-type:custom_info>` + rangeGateXml + gTail;
  check("Low200 CONTROL digit-led name still refused", throws(() => importGatingMl(bad)));
}
{
  const doc = gHead + `<data-type:custom_info>&#x26;#55296;</data-type:custom_info>` + rangeGateXml + gTail;
  let okImport = false;
  try {
    okImport = importGatingMl(doc).populations.length === 1;
  } catch {
    okImport = false;
  }
  check("Low199 FIX decoded text is not decoded again", okImport);
  const bad = gHead + `<data-type:custom_info>&#55296;</data-type:custom_info>` + rangeGateXml + gTail;
  check("Low199 CONTROL actual surrogate reference still refused", throws(() => importGatingMl(bad)));
}
{
  const doc =
    gHead +
    `<g:RectangleGate xmlns:g="http://www.isac-net.org/std/Gating-ML/v2.0/gating" g:id="G1">` +
    `<g:dimension g:min="5"><data-type:fcs-dimension data-type:name="FL1-H"/></g:dimension></g:RectangleGate>` +
    gTail;
  let okImport = false;
  let detail = "";
  try {
    const r = importGatingMl(doc);
    const p = r.populations.find((x) => x.id === "G1");
    okImport = p?.predicate?.kind === "range" && p.predicate.param === "FL1-H" && p.predicate.min === 5;
    detail = JSON.stringify(r.populations);
  } catch (e) {
    detail = String(e);
  }
  check("Low31 FIX element-local namespace declaration resolves", okImport, detail);
}
{
  const matrixDef =
    `<transforms:spectrumMatrix transforms:id="MySpill">` +
    `<transforms:fluorochromes><data-type:fcs-dimension data-type:name="FITC"/><data-type:fcs-dimension data-type:name="PE"/></transforms:fluorochromes>` +
    `<transforms:detectors><data-type:fcs-dimension data-type:name="FL1-H"/><data-type:fcs-dimension data-type:name="FL2-H"/></transforms:detectors>` +
    `<transforms:spectrum><transforms:coefficient transforms:value="1"/><transforms:coefficient transforms:value="0.02"/></transforms:spectrum>` +
    `<transforms:spectrum><transforms:coefficient transforms:value="0.11"/><transforms:coefficient transforms:value="1"/></transforms:spectrum></transforms:spectrumMatrix>`;
  const legacy =
    `<gating:RectangleGate gating:id="Legacy"><gating:dimension gating:min="1"><data-type:fcs-dimension data-type:name="FL1-H"/></gating:dimension></gating:RectangleGate>`;
  const compensated =
    `<gating:RectangleGate gating:id="Comp"><gating:dimension gating:compensation-ref="MySpill" gating:min="2"><data-type:fcs-dimension data-type:name="FITC"/></gating:dimension></gating:RectangleGate>`;
  check("Low32 FIX omitted comp-ref tracked as raw conflicts with matrix", throws(() => importGatingMl(gHead + matrixDef + legacy + compensated + gTail)));
  const allLegacy = importGatingMl(gHead + legacy + gTail);
  check("Low32 CONTROL all-legacy file still returns unspecified compensation", allLegacy.compensation.kind === "unspecified", JSON.stringify(allLegacy.compensation));
}
{
  const doc =
    gHead +
    rangeGateXml +
    `<gating:RectangleGate gating:id="Range2"><gating:dimension gating:min="5"><data-type:fcs-dimension data-type:name="SSC-H"/></gating:dimension></gating:RectangleGate>` +
    `<gating:BooleanGate gating:id="Not1"><gating:not><gating:gateReference gating:ref="Range1" gating:use-as-complement="1"/></gating:not></gating:BooleanGate>` +
    `<gating:BooleanGate gating:id="And2"><gating:and><gating:gateReference gating:ref="Range1" gating:use-as-complement="0"/><gating:gateReference gating:ref="Range2"/></gating:and></gating:BooleanGate>` +
    gTail;
  let okImport = false;
  let detail = "";
  try {
    const r = importGatingMl(doc);
    okImport = r.populations.some((p) => p.id === "Range1__complement" && p.predicate?.kind === "boolean");
    detail = JSON.stringify(r.populations.map((p) => p.id));
  } catch (e) {
    detail = String(e);
  }
  check('Low36 FIX use-as-complement accepts "1" and "0"', okImport, detail);
  const bad =
    gHead + rangeGateXml +
    `<gating:BooleanGate gating:id="Not1"><gating:not><gating:gateReference gating:ref="Range1" gating:use-as-complement="yes"/></gating:not></gating:BooleanGate>` + gTail;
  check("Low36 CONTROL invalid complement value still refused", throws(() => importGatingMl(bad)));
}
{
  const doc =
    gHead +
    `<gating:QuadrantGate gating:id="Q1Gate">` +
    `<gating:divider gating:id="FL2" gating:compensation-ref="FCS"><data-type:fcs-dimension data-type:name="FL2-H"/><gating:value>10</gating:value></gating:divider>` +
    `<gating:Quadrant gating:id="QAbove"><gating:position gating:divider_ref="FL2" gating:location="11"/></gating:Quadrant>` +
    `</gating:QuadrantGate>` +
    gTail;
  let okImport = false;
  let detail = "";
  try {
    const r = importGatingMl(doc);
    const p = r.populations.find((x) => x.id === "QAbove");
    okImport = p?.predicate?.kind === "range" && p.predicate.param === "FL2-H" && p.predicate.min === 10 && p.predicate.max === undefined;
    detail = JSON.stringify(r.populations);
  } catch (e) {
    detail = String(e);
  }
  check("Low35 FIX one-divider quadrant imports as range from divider", okImport, detail);
}
{
  const ellipsoid = (ds: string) =>
    gHead +
    `<gating:EllipsoidGate gating:id="E1">` +
    `<gating:dimension gating:compensation-ref="uncompensated"><data-type:fcs-dimension data-type:name="FL3-H"/></gating:dimension>` +
    `<gating:dimension gating:compensation-ref="uncompensated"><data-type:fcs-dimension data-type:name="FL4-H"/></gating:dimension>` +
    `<gating:mean><gating:coordinate data-type:value="0"/><gating:coordinate data-type:value="0"/></gating:mean>` +
    `<gating:covarianceMatrix><gating:row><gating:entry data-type:value="2"/><gating:entry data-type:value="0"/></gating:row>` +
    `<gating:row><gating:entry data-type:value="0"/><gating:entry data-type:value="2"/></gating:row></gating:covarianceMatrix>` +
    `<gating:distanceSquare data-type:value="${ds}"/></gating:EllipsoidGate>` +
    gTail;
  let okImport = false;
  let detail = "";
  try {
    const p = importGatingMl(ellipsoid("1e308")).populations.find((x) => x.id === "E1");
    const expect = Math.SQRT2 * Math.sqrt(1e308);
    okImport = p?.predicate?.kind === "ellipse" && Number.isFinite(p.predicate.rx) && Math.abs(p.predicate.rx - expect) / expect < 1e-12;
    detail = JSON.stringify(p?.predicate);
  } catch (e) {
    detail = String(e);
  }
  check("Low34 FIX ellipse radii avoid intermediate overflow", okImport, detail);
  const normal = importGatingMl(ellipsoid("1")).populations.find((x) => x.id === "E1");
  check(
    "Low34 CONTROL ordinary ellipse radii unchanged",
    normal?.predicate?.kind === "ellipse" && normal.predicate.rx === Math.sqrt(2) && normal.predicate.ry === Math.sqrt(2),
    JSON.stringify(normal?.predicate),
  );
}
{
  const openR =
    `<gating:RectangleGate gating:id="R">` +
    `<gating:dimension gating:min="0" gating:max="10"><data-type:fcs-dimension data-type:name="FL1-H"/></gating:dimension>` +
    `<gating:dimension gating:min="3"><data-type:fcs-dimension data-type:name="FL2-H"/></gating:dimension></gating:RectangleGate>`;
  const withTree = importGatingMl(
    gHead + openR + `<titer:tree><titer:population titer:id="R__dim1" titer:name="TreeOnly"/></titer:tree>` + gTail,
  );
  const treePop = withTree.populations.find((p) => p.id === "R__dim1");
  const rPop = withTree.populations.find((p) => p.id === "R");
  check(
    "Low33 FIX tree population ids reserved before synthetics",
    treePop !== undefined && treePop.predicate === undefined && treePop.name === "TreeOnly" &&
      rPop?.predicate?.kind === "boolean" && !rPop.predicate.populationIds.includes("R__dim1"),
    JSON.stringify(withTree.populations.map((p) => [p.id, p.predicate?.kind])),
  );
  const realLater = importGatingMl(
    gHead + openR +
      `<gating:RectangleGate gating:id="R__dim1"><gating:dimension gating:min="7"><data-type:fcs-dimension data-type:name="FL1-H"/></gating:dimension></gating:RectangleGate>` + gTail,
  );
  const realPop = realLater.populations.find((p) => p.id === "R__dim1");
  check("Low33 CONTROL later real gate keeps its reserved id", realPop?.predicate?.kind === "range" && realPop.predicate.min === 7);
}
{
  const single = importGatingMl(
    gHead +
      `<gating:RectangleGate gating:id="S1"><gating:dimension gating:min="0" gating:max="10"><data-type:fcs-dimension data-type:name="FL1-H"/></gating:dimension></gating:RectangleGate>` +
      gTail,
  );
  const pred = single.populations.find((p) => p.id === "S1")?.predicate;
  check(
    "Low201 FIX single-dimension rectangle expansion keeps inclusive max",
    pred?.kind === "range" && evaluatePredicate(pred, [Float32Array.from([10])], ["FL1-H"], 0) === true && evaluatePredicate(pred, [Float32Array.from([11])], ["FL1-H"], 0) === false,
    JSON.stringify(pred),
  );
  const open = importGatingMl(
    gHead +
      `<gating:RectangleGate gating:id="R">` +
      `<gating:dimension gating:min="0" gating:max="10"><data-type:fcs-dimension data-type:name="FL1-H"/></gating:dimension>` +
      `<gating:dimension gating:min="3"><data-type:fcs-dimension data-type:name="FL2-H"/></gating:dimension></gating:RectangleGate>` +
      gTail,
  );
  const syn = open.populations.find((p) => p.predicate?.kind === "range" && p.predicate.param === "FL1-H")?.predicate;
  check(
    "Low201 FIX open-rectangle synthetic range keeps inclusive max",
    syn?.kind === "range" && evaluatePredicate(syn, [Float32Array.from([10])], ["FL1-H"], 0) === true,
    JSON.stringify(syn),
  );
  const closed = importGatingMl(
    gHead +
      `<gating:RectangleGate gating:id="C1">` +
      `<gating:dimension gating:min="0" gating:max="10"><data-type:fcs-dimension data-type:name="FL1-H"/></gating:dimension>` +
      `<gating:dimension gating:min="0" gating:max="20"><data-type:fcs-dimension data-type:name="FL2-H"/></gating:dimension></gating:RectangleGate>` +
      gTail,
  );
  const rect = closed.populations.find((p) => p.id === "C1")?.predicate;
  check(
    "Low201 CONTROL closed rectangle predicate unchanged",
    rect?.kind === "rect" && rect.xMax === 10 && rect.yMax === 20 &&
      evaluatePredicate(rect, [Float32Array.from([10]), Float32Array.from([20])], ["FL1-H", "FL2-H"], 0) === true,
    JSON.stringify(rect),
  );
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
console.log("All lane-D pins pass.");
