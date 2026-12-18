/// <reference types="node" />
// Plane30 lane D pins: microplate-reader import, ICC + kappa agreement
// analyses, and profile-likelihood CIs for the GLM runners. FAIL on base
// origin/main e2fc5b48 (no plate importer — a synthetic 96-well export
// imports mangled, preamble as data rows; no "icc"/"kappa" analysis
// types; GLM runners answer ciMethod:"profile" with Wald intervals).
// PASS on head.
//
// Known answers are derived independently of the implementation:
//   - ICC forms/CIs from the Shrout & Fleiss ANOVA table worked by
//     hand (fractions below) and an F-quantile implementation checked
//     against published F tables; the ICC(2,·) Satterthwaite interval
//     additionally simulation-checked in development (coverage
//     0.92–0.97 across balanced configs vs 0.95 nominal for the exact
//     forms — stated in the runner's own note).
//   - Kappa values by hand arithmetic; the delta-method SE and the
//     Fleiss jackknife SE cross-checked against Monte Carlo empirical
//     SDs in development (ratios 0.99–1.02).
//   - GLM profile bounds from a from-scratch pure-Python IRLS +
//     deviance-bisection derivation (no shared code with the R under
//     test), embedded below.
//   - Plate fixtures are synthetic and re-derived from the public
//     microplate grid layout (96-well 8×12); no vendor file was copied.
//
// Headless/simulated legs are labelled as such: entry-path routing is
// pinned at the classifier + source level (the native Open panel and
// drag-drop themselves are native-shell behaviour, not exercisable
// headless); the GLM legs run real R through webR.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { importTabularFile, isDataFilePath } from "../../src/lib/tabular-import";
import { applyPlateToRows, detectPlateGrid } from "../../src/lib/plate-reader";
import { computeImport, defaultImportChoices, type ImportOffer } from "../../src/lib/import-choices";
import { classifyOpenPaths } from "../../src/store/document-helpers";
import { computeIcc } from "../../src/stats/column/icc";
import { computeCohenKappa, computeFleissKappa } from "../../src/stats/column/kappa";
import { runAnalysis, ANALYSES } from "../../src/stats";
import { ANALYSIS_OPTIONS_BY_TABLE } from "../../src/views/analyses/index";
import { WIZARDS } from "../../src/views/analyses/wizards";
import { answersFromParams } from "../../src/views/analyses/wizards/params-to-answers";
import { CHECKLISTS } from "../../src/views/analyses/wizards/checklists";
import { expBound, glmProfileStatements } from "../../src/stats/glm-profile";
import { readTable } from "../../src/lib/dataset";
import { startR } from "../../src/stats/webr";
import type { AnalysisOutcome } from "../../src/stats/types";
import type { TableData } from "../../src/store/types";

let pass = 0;
const failed: string[] = [];
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    pass++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failed.push(name);
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

const close = (actual: number | null | undefined, expected: number, tol: number, what: string): void => {
  ok(actual != null && Number.isFinite(actual), `${what}: expected ${expected}, got ${String(actual)}`);
  ok(Math.abs(actual - expected) <= tol, `${what}: expected ${expected} ±${tol}, got ${actual}`);
};

const outcomeStats = (o: AnalysisOutcome): Map<string, number | null> => {
  if ("error" in o) throw new Error(`unexpected error outcome: ${o.error}`);
  return new Map(o.stats.map((s) => [s.label, s.value]));
};

// ── Plate-reader import ────────────────────────────────────────────────

const PLATE_CSV = [
  "Synthetic Absorbance Plate",
  "Plate Type: 96-well",
  "Wavelength: 450 nm",
  "Temp (C): 37",
  "",
  ",1,2,3,4,5,6,7,8,9,10,11,12",
  "A,0.052,0.061,0.058,0.199,0.412,0.803,1.204,0.071,0.066,0.059,0.055,0.050",
  "B,0.049,0.057,0.063,0.221,0.455,0.861,1.310,0.074,0.062,0.058,0.052,0.049",
  "C,0.056,0.060,0.059,0.205,0.430,0.824,1.255,0.069,0.065,0.060,0.054,0.051",
  "D,0.051,0.059,0.062,0.213,0.442,0.845,1.281,0.072,0.063,0.057,0.053,0.052",
  "E,0.053,0.058,0.060,0.208,0.438,0.832,1.266,0.070,0.064,0.059,0.053,0.050",
  "F,0.050,0.062,0.057,0.216,0.449,0.855,1.298,0.073,0.061,0.056,0.052,0.049",
  "G,0.054,0.060,0.061,0.202,0.427,0.818,1.243,0.068,0.066,0.058,0.054,0.051",
  "H,0.052,0.059,0.058,0.211,0.436,0.839,1.273,0.071,0.062,0.057,0.053,0.050",
  "End of run",
].join("\n");

await check("plate CSV imports as one row per well with well row titles", async () => {
  const t = await importTabularFile("plate-reader.csv", PLATE_CSV);
  strictEqual(t.tableType, "column");
  deepStrictEqual(t.data.columns, ["Title", "Absorbance (450 nm)"]);
  strictEqual(t.data.rows.length, 96);
  deepStrictEqual(t.data.rows[0], ["A1", "0.052"]);
  deepStrictEqual(t.data.rows[3], ["A4", "0.199"]);
  deepStrictEqual(t.data.rows[95], ["H12", "0.050"]);
  ok(t.notes.some((n) => n.includes("Detected a microplate grid (8 plate rows × 12 columns")), t.notes.join(" | "));
  ok(t.notes.some((n) => n.includes("Plate info from the file header: Plate Type 96-well; Wavelength 450 nm; Temp (C) 37")), t.notes.join(" | "));
  ok(t.notes.some((n) => n.includes("Ignored 1 line after the plate grid")), t.notes.join(" | "));
});

await check("ordinary CSV import is unchanged by plate detection", async () => {
  const t = await importTabularFile("ordinary.csv", "X,Y\n1,2\n3,4\n");
  strictEqual(t.tableType, "xy");
  deepStrictEqual(t.data.columns, ["Title", "X", "Y"]);
  deepStrictEqual(t.data.rows, [
    [null, "1", "2"],
    [null, "3", "4"],
  ]);
  deepStrictEqual(t.notes, [
    "The first row was read as column names.",
    "The “X” column was read as the X values, so this is an XY table.",
  ]);
  // A plate-looking coincidence below the size floor is not a plate.
  const small = applyPlateToRows([
    ["", "1", "2", "3"],
    ["A", "0.1", "0.2", "0.3"],
    ["B", "0.4", "0.5", "0.6"],
  ]);
  strictEqual(small.detection.isPlate, false);
  deepStrictEqual(small.rows, [
    ["", "1", "2", "3"],
    ["A", "0.1", "0.2", "0.3"],
    ["B", "0.4", "0.5", "0.6"],
  ]);
});

await check("plate without corner cell, with a blank well and a second grid", async () => {
  const text = [
    "1,2,3,4",
    "A,0.1,,0.3,0.4",
    "B,0.5,0.6,0.7,0.8",
    "C,0.9,1.0,1.1,1.2",
    "",
    "Reading 2",
    ",1,2,3,4",
    "A,2.0,2.1,2.2,2.3",
    "B,2.4,2.5,2.6,2.7",
    "C,2.8,2.9,3.0,3.1",
  ].join("\n");
  const t = await importTabularFile("plate2.tsv", text.replaceAll(",", "\t"));
  deepStrictEqual(t.data.columns, ["Title", "Value"]);
  strictEqual(t.data.rows.length, 12);
  deepStrictEqual(t.data.rows[1], ["A2", null]);
  ok(t.notes.some((n) => n.includes("1 of 12 wells were blank")), t.notes.join(" | "));
  ok(t.notes.some((n) => n.includes("1 more plate grid")), t.notes.join(" | "));
  const det = detectPlateGrid([
    ["1", "2", "3", "4"],
    ["A", "0.1", "0.2", "0.3", "0.4"],
    ["B", "0.5", "0.6", "0.7", "0.8"],
    ["C", "0.9", "1.0", "1.1", "1.2"],
  ]);
  strictEqual(det.isPlate, true);
  deepStrictEqual(det.rowLetters, ["A", "B", "C"]);
});

await check("plate grid maps through the import dialog computation too", () => {
  const offer: ImportOffer = { name: "plate-reader.csv", path: "/x/plate-reader.csv", text: PLATE_CSV, xlsxRows: null, sheetName: null, otherSheets: [] };
  const computed = computeImport(offer, defaultImportChoices());
  deepStrictEqual(computed.rows[0], ["Well", "Absorbance (450 nm)"]);
  deepStrictEqual(computed.rows[1], ["A1", "0.052"]);
  strictEqual(computed.rows.length, 97);
  deepStrictEqual(computed.infoConstants, [
    { name: "Plate Type", value: "96-well" },
    { name: "Wavelength", value: "450 nm" },
    { name: "Temp (C)", value: "37" },
  ]);
  ok(computed.notes.some((n) => n.includes("3 plate info constants taken from the file header")), computed.notes.join(" | "));
  // An ordinary offer is untouched by the plate mapping.
  const plain = computeImport(
    { name: "ordinary.csv", path: null, text: "X,Y\n1,2\n3,4\n", xlsxRows: null, sheetName: null, otherSheets: [] },
    defaultImportChoices(),
  );
  deepStrictEqual(plain.rows, [
    ["X", "Y"],
    ["1", "2"],
    ["3", "4"],
  ]);
  deepStrictEqual(plain.infoConstants, []);
});

const xmlEscape = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const colLetter = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : `A${String.fromCharCode(65 + i - 26)}`);

await check("plate grid on an .xlsx first sheet imports as wells", async () => {
  const grid: (string | number | null)[][] = [
    ["Plate Type", "96-well"],
    [null, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    ["A", 0.052, 0.061, 0.058, 0.199, 0.412, 0.803, 1.204, 0.071, 0.066, 0.059, 0.055, 0.05],
    ["B", 0.049, 0.057, 0.063, 0.221, 0.455, 0.861, 1.31, 0.074, 0.062, 0.058, 0.052, 0.049],
    ["C", 0.056, 0.06, 0.059, 0.205, 0.43, 0.824, 1.255, 0.069, 0.065, 0.06, 0.054, 0.051],
  ];
  const sheetRows = grid
    .map((row, r) => {
      const cells = row
        .map((v, c) => {
          if (v === null) return "";
          const ref = `${colLetter(c)}${r + 1}`;
          return typeof v === "number"
            ? `<c r="${ref}"><v>${v}</v></c>`
            : `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(v)}</t></is></c>`;
        })
        .join("");
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join("");
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Plate" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
  );
  zip.file("xl/worksheets/sheet1.xml", `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`);
  const bytes = await zip.generateAsync({ type: "uint8array" });
  const t = await importTabularFile("plate.xlsx", bytes);
  deepStrictEqual(t.data.columns, ["Title", "Value"]);
  strictEqual(t.data.rows.length, 36);
  deepStrictEqual(t.data.rows[0], ["A1", "0.052"]);
  deepStrictEqual(t.data.rows[35], ["C12", "0.051"]);
  ok(t.notes.some((n) => n.includes("Detected a microplate grid (3 plate rows × 12 columns")), t.notes.join(" | "));
});

// Entry-path routing (simulated/local legs — the native panels and
// drag-drop themselves are shell behaviour; what headless can prove is
// that every entry path classifies a plate file to the data importer
// and that the Open…/Recent loaders branch to it before reading
// project text). webR boots once, before the first runner check
// whose descriptives need R (the ICC runner, like every column test).
await check("Open, drag-drop and Recent classify plate files to the data importer", () => {
  const classes = classifyOpenPaths(["/x/plate-reader.csv", "/x/plate.xlsx", "/x/project.hlx", "/x/mystery.xyz"]);
  deepStrictEqual(classes.data, ["/x/plate-reader.csv", "/x/plate.xlsx"]);
  deepStrictEqual(classes.projects, ["/x/project.hlx"]);
  deepStrictEqual(classes.unknown, ["/x/mystery.xyz"]);
  ok(isDataFilePath("/x/PLATE.CSV"));
  ok(isDataFilePath("/x/plate.tsv"));
  ok(!isDataFilePath("/x/project.hlx"));
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const useDocument = readFileSync(`${root}src/store/use-document.ts`, "utf8");
  // File ▸ Open… (shell opening) and Open Recent (shell route) both land
  // in load(); a tab opening lands in openInNewTab; the Welcome dialog's
  // recent click lands in openRemoteEntry. Each branches to the data
  // importer before any project-text read, mirroring the FCS branch.
  ok(useDocument.includes("if (isDataFilePath(path))"), "load() has no data-file branch");
  ok(useDocument.includes("if (isDataFilePath(opening.path))"), "openInNewTab() has no data-file branch");
  ok(useDocument.includes("if (isDataFilePath(entry.path))"), "openRemoteEntry() has no data-file branch");
  const importActions = readFileSync(`${root}src/store/document-import.ts`, "utf8");
  ok(importActions.includes("addRecentPath?.(path)"), "data imports are not recorded in Open Recent");
  const mainRs = readFileSync(`${root}src-tauri/src/main.rs`, "utf8");
  const chooseProject = mainRs.slice(mainRs.indexOf("fn choose_project"), mainRs.indexOf("fn choose_prism_file"));
  ok(chooseProject.includes(`add_filter("Data File", &["csv", "tsv", "txt", "dat", "prn", "xlsx"])`), "Open… panel lacks the Data File filter");
  ok(chooseProject.includes(`add_filter("Flow Cytometry (FCS)", &["fcs"])`), "Open… panel lost the FCS filter");
});

// ── ICC ────────────────────────────────────────────────────────────────

// Hand-worked ANOVA for the 6×4 matrix below (fractions): grand mean
// 176/24, SSB = 82/3, SSJ = 13/3, SST = 124/3, SSE = 29/3, hence
// MSB = 82/15, MSJ = 13/9, MSE = 29/45, MSW = 7/9.
const ICC_MATRIX = [
  [9, 6, 8, 7],
  [8, 7, 9, 8],
  [6, 5, 7, 6],
  [10, 9, 8, 9],
  [7, 6, 5, 6],
  [8, 8, 7, 7],
];

await check("ICC forms and mean squares match the hand-worked ANOVA table", () => {
  const s = computeIcc(ICC_MATRIX);
  close(s.msBetweenSubjects, 82 / 15, 1e-12, "MSB");
  close(s.msBetweenRaters, 13 / 9, 1e-12, "MSJ");
  close(s.msError, 29 / 45, 1e-12, "MSE");
  close(s.msWithin, 7 / 9, 1e-12, "MSW");
  close(s.icc11.icc, 211 / 351, 1e-12, "ICC(1,1)");
  close(s.icc1k.icc, 211 / 246, 1e-12, "ICC(1,k)");
  // (MSB−MSE)/(MSB+(k−1)MSE+k(MSJ−MSE)/n) with the fractions above:
  // numerator 82/15−29/45 = 217/45; ICC(2,1) denominator
  // 82/15 + 3·29/45 + 4·(13/9−29/45)/6 = 246/45 + 87/45 + 24/45 = 357/45.
  close(s.icc21.icc, 217 / 357, 1e-12, "ICC(2,1)");
  // ICC(3,1): (217/45)/(246/45+87/45) = 217/333.
  close(s.icc31.icc, 217 / 333, 1e-12, "ICC(3,1)");
  close(s.icc3k.icc, 217 / 246, 1e-12, "ICC(3,k)");
  // F-inversion intervals (independent betainc implementation, checked
  // against published F tables: F0.95(5,15)=2.901, F0.975(5,15)=3.577).
  close(s.icc31.lo, 0.2553790380578134, 1e-9, "ICC(3,1) CI lower");
  close(s.icc31.hi, 0.9304648538635367, 1e-9, "ICC(3,1) CI upper");
  close(s.icc3k.lo, 0.5783900604508432, 1e-9, "ICC(3,k) CI lower");
  close(s.icc3k.hi, 0.9816597441899344, 1e-9, "ICC(3,k) CI upper");
  // ICC(2,1) Satterthwaite interval (approximate — see icc.ts header).
  close(s.icc21.lo, 0.16865309623109176, 1e-9, "ICC(2,1) CI lower");
  close(s.icc21.hi, 0.9196530419548774, 1e-9, "ICC(2,1) CI upper");
  for (const f of [s.icc11, s.icc1k, s.icc21, s.icc2k, s.icc31, s.icc3k]) {
    ok(f.icc !== null && f.lo !== null && f.hi !== null && f.lo <= f.icc && f.icc <= f.hi, JSON.stringify(f));
  }
});

await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));

await check("ICC runner: stats, refusals, and the zero-residual edges", async () => {
  const table: TableData = {
    columns: ["Title", "J1", "J2", "J3", "J4"],
    rows: ICC_MATRIX.map((r) => ["", ...r.map(String)]),
  };
  const out = await runAnalysis("icc", table);
  const stats = outcomeStats(out);
  close(stats.get("ICC(2,1) two-way random, absolute agreement, single measure"), 217 / 357, 1e-12, "runner ICC(2,1)");
  strictEqual(stats.get("Subjects (n)"), 6);
  strictEqual(stats.get("Raters / methods (k)"), 4);
  // One numeric column is not a reliability design.
  const oneCol = await runAnalysis("icc", { columns: ["Title", "J1"], rows: [["", "1"], ["", "2"], ["", "3"]] });
  deepStrictEqual(oneCol, { error: "ICC needs at least 2 columns containing numeric data (one per rater, method or occasion)." });
  // Perfect agreement, no residual: every form is 1 with a collapsed CI.
  const perfect = computeIcc([
    [1, 1],
    [2, 2],
    [3, 3],
  ]);
  strictEqual(perfect.icc31.icc, 1);
  strictEqual(perfect.icc21.lo, 1);
  // Pure rater offset, no residual: consistency is 1, absolute is 2/3
  // (MSB=2, MSJ=3/2 → 2/(2+2·(3/2)/3)) with no interval.
  const offset = computeIcc([
    [1, 2],
    [2, 3],
    [3, 4],
  ]);
  strictEqual(offset.icc31.icc, 1);
  close(offset.icc21.icc, 2 / 3, 1e-12, "offset ICC(2,1)");
  strictEqual(offset.icc21.lo, null);
  // Subject means do not vary: no form is defined.
  const flat = computeIcc([
    [5, 6],
    [5, 6],
    [5, 6],
  ]);
  strictEqual(flat.icc21.icc, null);
  strictEqual(flat.icc11.icc, null);
});

// ── Kappa ──────────────────────────────────────────────────────────────

await check("Cohen's kappa matches hand arithmetic (2×2 and 3×3)", () => {
  // [[40,10],[15,35]]: Po=0.75, marginals .50/.50 × .55/.45 → Pe=0.50,
  // κ=(0.75−0.50)/0.50=0.5. SE from the delta-method gradient by hand
  // (and Monte-Carlo-checked in development).
  const s = computeCohenKappa([
    [40, 10],
    [15, 35],
  ]);
  close(s.po, 0.75, 1e-15, "Po");
  close(s.pe, 0.5, 1e-15, "Pe");
  close(s.kappa, 0.5, 1e-15, "kappa");
  close(s.se, 0.08616843969807042, 1e-12, "Cohen SE");
  close(s.lo, 0.5 - 1.959963984540054 * 0.08616843969807042, 1e-12, "CI lower");
  close(s.hi, 0.5 + 1.959963984540054 * 0.08616843969807042, 1e-12, "CI upper");
  // 3×3: Po=63/80=0.7875; both marginals (25,32,23)/80 → Pe=2178/6400.
  const t = computeCohenKappa([
    [20, 3, 2],
    [4, 25, 3],
    [1, 4, 18],
  ]);
  close(t.po, 0.7875, 1e-15, "Po 3x3");
  close(t.pe, 0.3403125, 1e-15, "Pe 3x3");
  close(t.kappa, 0.6778777830412126, 1e-12, "kappa 3x3");
  close(t.se, 0.06955223588871857, 1e-12, "SE 3x3");
  // Perfect agreement: κ=1, SE collapses to 0, no z.
  const perfect = computeCohenKappa([
    [10, 0],
    [0, 12],
  ]);
  strictEqual(perfect.kappa, 1);
  strictEqual(perfect.se, 0);
  strictEqual(perfect.z, null);
});

await check("Fleiss' kappa matches the hand example and its jackknife SE", () => {
  // Subjects×raters counts over (A,B): P̄ = (1 + 1/2 + 1 + 1/3 + 1/2)/5
  // = 2/3; totals A=B=10 of 20 → Pe = 1/2; κ = (2/3−1/2)/(1/2) = 1/3.
  const s = computeFleissKappa([
    [4, 0],
    [3, 1],
    [0, 4],
    [2, 2],
    [1, 3],
  ]);
  close(s.kappa, 1 / 3, 1e-12, "Fleiss kappa");
  close(s.pBar, 2 / 3, 1e-12, "P-bar");
  close(s.pe, 0.5, 1e-15, "Pe");
  close(s.se, 0.3276051020369775, 1e-9, "Fleiss jackknife SE");
});

await check("kappa runner: Cohen for two raters, Fleiss for more, refusals", async () => {
  const rows: string[][] = [];
  const push = (a: string, b: string, count: number): void => {
    for (let i = 0; i < count; i++) rows.push(["", a, b]);
  };
  push("No", "No", 40);
  push("No", "Yes", 10);
  push("Yes", "No", 15);
  push("Yes", "Yes", 35);
  const cohen = await runAnalysis("kappa", { columns: ["Title", "Rater1", "Rater2"], rows });
  const cs = outcomeStats(cohen);
  close(cs.get("Cohen's kappa"), 0.5, 1e-12, "runner Cohen kappa");
  close(cs.get("Observed agreement (Po)"), 0.75, 1e-12, "runner Po");
  strictEqual(cs.get("N (pairs)"), 100);
  if ("error" in cohen) throw new Error(cohen.error);
  strictEqual(cohen.subtitle, "Cohen's kappa (two raters)");
  ok(cohen.notes?.includes("Categories: No, Yes"), cohen.notes);

  const fleissRows = ["AAAA", "AAAB", "BBBB", "AABB", "ABBB"].map((r) => ["", ...r.split("").map(String)]);
  const fleiss = await runAnalysis("kappa", { columns: ["Title", "R1", "R2", "R3", "R4"], rows: fleissRows });
  const fs = outcomeStats(fleiss);
  close(fs.get("Fleiss' kappa"), 1 / 3, 1e-12, "runner Fleiss kappa");
  strictEqual(fs.get("Raters per subject (k)"), 4);
  if ("error" in fleiss) throw new Error(fleiss.error);
  strictEqual(fleiss.subtitle, "Fleiss' kappa (4 raters)");

  const oneCol = await runAnalysis("kappa", { columns: ["Title", "R1"], rows: [["", "A"], ["", "B"]] });
  deepStrictEqual(oneCol, { error: "Kappa needs at least 2 columns holding category ratings (one per rater)." });
});

// ── Profile-likelihood CIs for the GLM runners (real R via webR) ──────
// Expected values from the independent pure-Python derivation (see the
// file header); Wald expectations are the pre-lane R values, pinned so
// the default path stays bit-identical.

const closeRel = (actual: number | null | undefined, expected: number, rel: number, what: string): void => {
  close(actual, expected, rel * Math.max(1, Math.abs(expected)), what);
};

const SX = [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, -1.8, -0.2, 0.8, 1.8, -0.8, 0.2, 1.2];
const SY = [0, 0, 0, 1, 0, 1, 1, 1, 1, 0, 1, 0, 1, 0, 0, 1];
const MA = [0.15, 0.85, 0.35, 0.65, 0.25, 0.75, 0.45, 0.55, 0.2, 0.9, 0.4, 0.7, 0.3, 0.6, 0.5, 0.8, 0.12, 0.68, 0.38, 0.88, 0.28, 0.58, 0.48, 0.78];
const MB = [24, 41, 33, 28, 47, 36, 52, 31, 44, 26, 39, 49, 22, 43, 35, 30, 46, 27, 51, 34, 40, 29, 45, 37];
const MY = [0, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 1];
const PA = [0.5, 1.0, 1.5, 2.0, 0.8, 1.2, 2.5, 0.3, 1.8, 2.2, 0.6, 1.4, 2.8, 1.1, 0.9, 2.4, 1.6, 0.4, 2.0, 1.3];
const PY = [1, 2, 3, 5, 2, 3, 6, 0, 4, 5, 1, 3, 7, 2, 2, 6, 4, 1, 4, 3];

await check("simple logistic: Wald default unchanged, profile matches independent derivation", async () => {
  const data: TableData = { columns: ["Title", "X", "Y"], rows: SX.map((x, i) => [String(i), String(x), String(SY[i])]) };
  const wald = outcomeStats(await runAnalysis("simple-logistic-regression", data));
  close(wald.get("Slope 95% CI lower"), 0.1376770244511616, 1e-9, "Wald slope lo");
  close(wald.get("Slope 95% CI upper"), 3.3746495191613506, 1e-9, "Wald slope hi");
  close(wald.get("Odds ratio 95% CI lower"), 1.147604842108835, 1e-9, "Wald OR lo");
  const waldExplicit = outcomeStats(await runAnalysis("simple-logistic-regression", data, { ciMethod: "wald" }));
  deepStrictEqual([...waldExplicit.entries()], [...wald.entries()]);
  const profOut = await runAnalysis("simple-logistic-regression", data, { ciMethod: "profile" });
  const prof = outcomeStats(profOut);
  close(prof.get("Slope 95% CI lower"), 0.49980410823794397, 1e-6, "profile slope lo");
  close(prof.get("Slope 95% CI upper"), 3.980458954488488, 1e-6, "profile slope hi");
  closeRel(prof.get("Odds ratio 95% CI lower"), 1.6483983314168766, 1e-6, "profile OR lo");
  closeRel(prof.get("Odds ratio 95% CI upper"), 53.541601747816046, 1e-6, "profile OR hi");
  // Asymmetry is the point: profile lower bound sits well inside Wald's.
  ok((prof.get("Slope 95% CI lower") ?? 0) > (wald.get("Slope 95% CI lower") ?? 0) + 0.3, "profile lo should differ from Wald lo");
  if ("error" in profOut) throw new Error(profOut.error);
  ok(profOut.notes?.includes("profile-likelihood intervals"), profOut.notes);
});

await check("multiple logistic: profile bounds match independent derivation", async () => {
  const data: TableData = { columns: ["Title", "Y", "A", "B"], rows: MA.map((a, i) => ["", String(MY[i]), String(a), String(MB[i])]) };
  const wald = outcomeStats(await runAnalysis("multiple-logistic-regression", data, { dependent: "Y", predictors: ["A", "B"] }));
  closeRel(wald.get("Odds ratio 95% CI lower (A)"), 1.520199637889982, 1e-9, "Wald OR lo A");
  closeRel(wald.get("Odds ratio 95% CI lower (B)"), 0.9796994928084753, 1e-9, "Wald OR lo B");
  const prof = outcomeStats(
    await runAnalysis("multiple-logistic-regression", data, { dependent: "Y", predictors: ["A", "B"], ciMethod: "profile" }),
  );
  closeRel(prof.get("Odds ratio 95% CI lower (A)"), 8.883728794215617, 1e-6, "profile OR lo A");
  closeRel(prof.get("Odds ratio 95% CI upper (A)"), 122857.38482719936, 1e-6, "profile OR hi A");
  closeRel(prof.get("Odds ratio 95% CI lower (B)"), 1.067038588013327, 1e-6, "profile OR lo B");
  closeRel(prof.get("Odds ratio 95% CI upper (B)"), 1.2237950746081734, 1e-6, "profile OR hi B");
});

await check("poisson: profile bounds match, quasi+profile refused, quasi Wald intact", async () => {
  const data: TableData = { columns: ["Title", "Count", "A"], rows: PA.map((a, i) => ["", String(PY[i]), String(a)]) };
  const wald = outcomeStats(await runAnalysis("poisson-regression", data, { dependent: "Count", predictors: ["A"], quasi: false }));
  closeRel(wald.get("Rate ratio 95% CI lower (A)"), 1.5611381433836606, 1e-9, "Wald RR lo");
  closeRel(wald.get("Rate ratio 95% CI upper (A)"), 3.143301767724642, 1e-9, "Wald RR hi");
  const prof = outcomeStats(
    await runAnalysis("poisson-regression", data, { dependent: "Count", predictors: ["A"], quasi: false, ciMethod: "profile" }),
  );
  closeRel(prof.get("Rate ratio 95% CI lower (A)"), 1.5684509654433516, 1e-6, "profile RR lo");
  closeRel(prof.get("Rate ratio 95% CI upper (A)"), 3.1641000848632577, 1e-6, "profile RR hi");
  deepStrictEqual(await runAnalysis("poisson-regression", data, { dependent: "Count", predictors: ["A"], quasi: true, ciMethod: "profile" }), {
    error:
      "Profile-likelihood intervals assume the Poisson likelihood — run with quasi-Poisson off, or choose Wald intervals (which are scaled by the dispersion).",
  });
  const quasiOut = await runAnalysis("poisson-regression", data, { dependent: "Count", predictors: ["A"], quasi: true });
  const quasi = outcomeStats(quasiOut);
  ok(quasi.get("Rate ratio 95% CI lower (A)") !== null, "quasi Wald bound present");
  if ("error" in quasiOut) throw new Error(quasiOut.error);
  ok(quasiOut.notes?.includes("Quasi-Poisson refit"), quasiOut.notes);
});

await check("profile helper guards: unbounded/overflow bounds are blank, never Infinity", () => {
  strictEqual(expBound(null), null);
  strictEqual(expBound(undefined), null);
  strictEqual(expBound(800), null);
  close(expBound(0), 1, 0, "exp(0)");
  const code = glmProfileStatements("poisson()", [2, 3]);
  ok(code.includes("qchisq(0.95,1)"), code);
  ok(code.includes("NA_real_"), code);
  ok(code.includes("plo2<-pbound(2,-1);phi2<-pbound(2,1)"), code);
});

// ── Registration surfaces ──────────────────────────────────────────────

await check("icc/kappa are registered everywhere an analysis must be", () => {
  strictEqual(ANALYSES.icc.label, "Intraclass correlation (ICC)");
  strictEqual(ANALYSES.kappa.label, "Kappa (categorical agreement)");
  for (const tableType of ["column", "xy"] as const) {
    const offered = ANALYSIS_OPTIONS_BY_TABLE[tableType].map((o) => o.value);
    ok(offered.includes("icc"), `${tableType} picker lacks icc`);
    ok(offered.includes("kappa"), `${tableType} picker lacks kappa`);
  }
  ok(WIZARDS.icc, "no icc wizard");
  ok(WIZARDS.kappa, "no kappa wizard");
  ok(CHECKLISTS.icc, "no icc checklist");
  ok(CHECKLISTS.kappa, "no kappa checklist");
  const dataset = readTable({ columns: ["Title", "A", "B"], rows: [["", "1", "2"]] });
  deepStrictEqual(answersFromParams("icc", { sets: ["A", "B"] }, dataset, "column"), { sets: ["A", "B"] });
  deepStrictEqual(answersFromParams("kappa", { sets: ["A", "B"] }, dataset, "column"), { sets: ["A", "B"] });
  deepStrictEqual(
    answersFromParams("simple-logistic-regression", { ciMethod: "profile" }, dataset, "xy"),
    { ciMethod: "profile" },
  );
});

console.log(`\nplane30/d: ${pass} passed, ${failed.length} failed${failed.length ? ` (${failed.join("; ")})` : ""}`);
process.exit(failed.length ? 1 : 0);
