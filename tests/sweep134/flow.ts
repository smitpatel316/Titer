/// <reference types="node" />
// Sweep-134 lane pins (flow): XLSX processing-instruction phantom rows,
// gating-tree depth order semantics, covariance scale (asymmetry +
// eigen-decomposition at subnormal / near-overflow entries), whole-
// sample compensation surplus columns, .wsp duplicate-keyword warning
// wording + empty-companion rescue, FCS export file-name sanitising,
// and the arcsinh subnormal-ratio inverse. Standalone:
//   node --import tsx tests/sweep134/flow.ts
import { ok, strictEqual, throws, deepStrictEqual, rejects } from "node:assert/strict";
import JSZip from "jszip";
import { parseXlsx } from "../../src/lib/tabular-import";
import { importGatingMl, validateGatingTree } from "../../src/flow/gating";
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";
import { compensateColumns } from "../../src/flow/compensation";
import { fcsExportFileName } from "../../src/flow/fcs-export";
import { invertTransformValue, resolveTransform } from "../../src/flow/transforms";
import type { FlowPopulationRef } from "../../src/flow/sample";

let passed = 0;
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
// Relative, not floored at 1 (sweep 135): the floor made the sub-1
// pins below vacuous — near(0, 3.2e-16) passed at eps=1e-9 absolute.
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps * Math.abs(b);

// ── 1. XLSX: a PI holding markup is not rows
const xlsx = async (sheetXml: string): Promise<Uint8Array> => {
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
  );
  zip.file("xl/worksheets/sheet1.xml", sheetXml);
  return zip.generateAsync({ type: "uint8array" });
};
const sheet = (inner: string) =>
  `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${inner}</sheetData></worksheet>`;
const xrow = (r: number, v: string) => `<row r="${r}"><c r="A${r}"><v>${v}</v></c></row>`;

await pin("xlsx PI holding a row imports real rows only, no phantom", async () => {
  const xml = sheet(xrow(1, "1") + `<?p ${xrow(2, "9")} ?>` + xrow(3, "3"));
  const parsed = await parseXlsx(await xlsx(xml));
  deepStrictEqual(parsed.sheet.rows, [["1"], [], ["3"]]);
});
await pin("xlsx PI holding a comment + row (comment/CDATA path) imports real rows only", async () => {
  const xml = sheet(xrow(1, "1") + `<?p <!-- ${xrow(2, "9")} ?>` + xrow(3, "3") + `<!-- x -->`);
  const parsed = await parseXlsx(await xlsx(xml));
  deepStrictEqual(parsed.sheet.rows, [["1"], [], ["3"]]);
});
await pin("CONTROL xlsx PI with a comment marker keeps following rows; unterminated PI refuses", async () => {
  const xml = sheet(xrow(1, "1") + `<?p <!-- ?>` + xrow(2, "2"));
  deepStrictEqual((await parseXlsx(await xlsx(xml))).sheet.rows, [["1"], ["2"]]);
  await rejects(parseXlsx(await xlsx(sheet(xrow(1, "1") + `<?p never`))), /processing instruction.*unterminated/);
});

// ── 2. Gating tree depth: the cap measures the tree, not list order
const chain = (n: number): FlowPopulationRef[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    parentId: i === 0 ? null : `p${i - 1}`,
  }));
await pin("gating chain 1005 deep refuses listed shallow-first and deep-first", () => {
  throws(() => validateGatingTree(chain(1005)), /deeper than 1000 levels/);
  throws(() => validateGatingTree([...chain(1005)].reverse()), /deeper than 1000 levels/);
});
await pin("CONTROL gating chain 500 deep validates in either order; cycle still refuses", () => {
  validateGatingTree(chain(500));
  validateGatingTree([...chain(500)].reverse());
  throws(
    () =>
      validateGatingTree([
        { id: "a", name: "A", parentId: "b" },
        { id: "b", name: "B", parentId: "a" },
      ]),
    /cycle/,
  );
});

// ── 3. Covariance scale: asymmetry + eigen at the extremes
const ellipsoidMl = (cxx: string, cxy: string, cyx: string, cyy: string) =>
  `<gating:Gating-ML xmlns:gating="http://www.isac-net.org/std/Gating-ML/v2.0/gating" xmlns:data-type="http://www.isac-net.org/std/Gating-ML/v2.0/datatypes">` +
  `<gating:EllipsoidGate gating:id="e1">` +
  `<gating:dimension gating:compensation-ref="uncompensated"><data-type:fcs-dimension data-type:name="CD4"/></gating:dimension>` +
  `<gating:dimension gating:compensation-ref="uncompensated"><data-type:fcs-dimension data-type:name="CD8"/></gating:dimension>` +
  `<gating:mean><gating:coordinate data-type:value="0"/><gating:coordinate data-type:value="0"/></gating:mean>` +
  `<gating:covarianceMatrix>` +
  `<gating:row><gating:entry data-type:value="${cxx}"/><gating:entry data-type:value="${cxy}"/></gating:row>` +
  `<gating:row><gating:entry data-type:value="${cyx}"/><gating:entry data-type:value="${cyy}"/></gating:row>` +
  `</gating:covarianceMatrix><gating:distanceSquare data-type:value="1"/></gating:EllipsoidGate></gating:Gating-ML>`;
const ellipseOf = (xml: string) => {
  const pred = importGatingMl(xml).populations[0]!.predicate;
  if (pred?.kind !== "ellipse") throw new Error(`expected ellipse, got ${JSON.stringify(pred)}`);
  return pred;
};
await pin("covariance opposite-sign off-diagonals at 1e-12 scale refuse as asymmetric", () => {
  throws(() => importGatingMl(ellipsoidMl("1e-12", "4e-13", "-4e-13", "1e-12")), /asymmetric covariance/);
});
await pin("covariance subnormal degenerate line refuses, not a circle", () => {
  throws(() => importGatingMl(ellipsoidMl("1e-320", "1e-320", "1e-320", "1e-320")), /not positive-definite/);
});
await pin("covariance diag 1e308 imports with finite radii 1e154", () => {
  const pred = ellipseOf(ellipsoidMl("1e308", "0", "0", "1e308"));
  ok(near(pred.rx, 1e154) && near(pred.ry, 1e154), `radii ${pred.rx}, ${pred.ry}`);
});
await pin("CONTROL ordinary covariance ellipse unchanged", () => {
  const pred = ellipseOf(ellipsoidMl("4", "0", "0", "1"));
  strictEqual(pred.rx, 2);
  strictEqual(pred.ry, 1);
});

// .wsp mirror of the covariance scale rules.
const wspDoc = (keywordsXml: string, sampleNodeInner = "<Subpopulations/>") =>
  `<Workspace><SampleList><Sample><DataSet uri="file:/tmp/a.fcs"/>` +
  `<SampleNode name="S1">${sampleNodeInner}</SampleNode>` +
  `<Keywords>${keywordsXml}</Keywords></Sample></SampleList></Workspace>`;
const kw = (n: string, v: string) => `<Keyword name="${n}" value="${v}"/>`;
const wspEllipse = (c11: string, c12: string, c21: string, c22: string) =>
  wspDoc(
    kw("$PAR", "2") + kw("$P1N", "CD4") + kw("$P2N", "CD8"),
    `<Subpopulations><Population name="E"><Gate><EllipsoidGate>` +
      `<dimension><fcs-dimension name="CD4"/></dimension>` +
      `<dimension><fcs-dimension name="CD8"/></dimension>` +
      `<mean><coordinate value="0"/><coordinate value="0"/></mean>` +
      `<covarianceMatrix><row><entry value="${c11}"/><entry value="${c12}"/></row>` +
      `<row><entry value="${c21}"/><entry value="${c22}"/></row></covarianceMatrix>` +
      `<distanceSquare value="1"/></EllipsoidGate></Gate></Population></Subpopulations>`,
  );
await pin("wsp covariance opposite-sign off-diagonals at 1e-12 scale drop the gate", () => {
  const r = parseFlowWorkspace(wspEllipse("1e-12", "4e-13", "-4e-13", "1e-12"));
  const pop = r.samples[0]!.sample.gating!.populations.find((p) => p.name === "E")!;
  strictEqual(pop.predicate, undefined);
});
await pin("CONTROL wsp symmetric small covariance reads a circle of radius 1e-6", () => {
  const r = parseFlowWorkspace(wspEllipse("1e-12", "0", "0", "1e-12"));
  const pop = r.samples[0]!.sample.gating!.populations.find((p) => p.name === "E")!;
  if (pop.predicate?.kind !== "ellipse") throw new Error(`expected ellipse, got ${JSON.stringify(pop.predicate)}`);
  ok(near(pop.predicate.rx, 1e-6) && near(pop.predicate.ry, 1e-6), `radii ${pop.predicate.rx}, ${pop.predicate.ry}`);
});

// ── 4. Compensation: surplus columns refuse instead of dropping
await pin("compensateColumns surplus column refuses by count", () => {
  throws(
    () =>
      compensateColumns(
        [new Float32Array([100]), new Float32Array([50]), new Float32Array([9])],
        ["CD4", "CD8"],
        ["CD4", "CD8"],
        [[1, 0], [0, 1]],
      ),
    /3 column\(s\) for 2 parameter\(s\)/,
  );
});

// ── 5. .wsp duplicate keywords + empty companions
await pin("wsp triple duplicate keyword warns per repeat without claiming the final value early", () => {
  const r = parseFlowWorkspace(wspDoc(kw("$PAR", "1") + kw("$P1N", "CD4") + kw("$P1N", "CD3") + kw("$P1N", "CD8")));
  const dup = r.warnings.filter((w) => w.includes('duplicate Keyword "$P1N"'));
  strictEqual(dup.length, 2);
  ok(dup[0]!.includes('later value "CD3" replaces'), dup[0]);
  ok(!dup.some((w) => w.includes("last value")), dup.join(" | "));
  strictEqual(r.samples[0]!.sample.parameters[0]!.name, "CD8");
});
await pin("wsp empty canonical companion rescues the filled duplicate spelling", () => {
  const r = parseFlowWorkspace(
    wspDoc(kw("$PAR", "1") + kw("$P1N", "") + kw("$P01N", "CD4") + kw("$P1S", "") + kw("$P01S", "FITC") + kw("$P1R", "") + kw("$P01R", "262144")),
  );
  const param = r.samples[0]!.sample.parameters[0]!;
  strictEqual(param.name, "CD4");
  strictEqual(param.stain, "FITC");
  strictEqual(param.range, 262144);
});

// ── 6. FCS export file name
await pin("fcsExportFileName windows-reserved chars, trailing dot, device stem, empty part", () => {
  strictEqual(fcsExportFileName('A:B*C?D"E<F>G|H'), "A-B-C-D-E-F-G-H.fcs");
  strictEqual(fcsExportFileName("Sample. "), "Sample.fcs");
  strictEqual(fcsExportFileName("CON"), "_CON.fcs");
  strictEqual(fcsExportFileName("Sample", "\u0000\u0001"), "Sample.fcs");
  strictEqual(fcsExportFileName("\u0000", "CD4+"), "CD4+.fcs");
});
await pin("CONTROL fcsExportFileName ordinary names unchanged", () => {
  strictEqual(fcsExportFileName("Fixture A", "CD4 hi"), "Fixture A - CD4 hi.fcs");
  strictEqual(fcsExportFileName("A/B"), "A-B.fcs");
  strictEqual(fcsExportFileName("  "), "export.fcs");
});

// ── 7. Arcsinh subnormal ratio inverse
await pin("arcsinh T=1e308 subnormal-ratio inverse is exact, not 52% high", () => {
  const t = resolveTransform("arcsinh", { T: 1e308, M: 4.5, A: 0 });
  const v = invertTransformValue(t, 1000 * Number.MIN_VALUE);
  ok(near(v, 3.2378612996647404e-16), `inverse ${v}`);
  strictEqual(invertTransformValue(t, 0), 0);
});

console.log(`sweep134/flow: ${passed} pins passed`);
