#!/usr/bin/env node
// Seq 943: generate the public validation page from the known-answer
// pins already in this repo. One command regenerates it byte-for-byte:
//
//   npm run validation:report            (writes site/validation.html)
//   node scripts/validation-report.mjs --out <path>
//
// Every number on the page is counted here from a repo file at run time;
// nothing is typed in by hand. Each table row names the file its claim was
// counted from (provenance). The output carries no timestamps and every
// list is sorted by code point, so two runs on the same tree are identical.
// If a source file or a pattern this generator depends on is missing, it
// fails loudly instead of emitting a quiet undercount. Copy approved by
// Smit in December 2026; regenerate before every publish (see site/README.md).
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outArg = process.argv.indexOf("--out");
const OUT = outArg >= 0 ? resolve(process.argv[outArg + 1]) : join(ROOT, "site", "validation.html");

const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const readJson = (rel) => JSON.parse(read(rel));
const must = (cond, what) => {
  if (!cond) throw new Error(`validation-report: ${what}`);
};
// Code-point order (never locale order): deterministic on every machine.
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sorted = (xs) => [...xs].sort(cmp);
const esc = (s) =>
  String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const countLeaves = (x) =>
  x !== null && typeof x === "object"
    ? Object.values(x).reduce((n, v) => n + countLeaves(v), 0)
    : 1;
const lineOf = (text, index) => text.slice(0, index).split("\n").length;

// ── Package version (shown as the tree the pins were counted from) ─────
const pkg = readJson("package.json");
must(typeof pkg.version === "string" && pkg.version.length > 0, "package.json version missing");

// ── Reference snapshot: tests/reference.json ───────────────────────────
// tests/reference.ts runs every analysis (R) and graph on fixed tables and
// compares against this snapshot; its keys are the cases. The family is the
// key's first word (the analysis type the case names). Cases are classified
// by value shape, never by absence of a field: an R analysis result carries
// testType, a pinned refusal is an error result, a graph case pins a Plotly
// figure ({ data, layout }) and a counts case pins { columns, groups } —
// the last two are not R analysis results, so only testType + error cases
// are R-backed. An unrecognised shape fails loudly instead of being
// silently bucketed.
const reference = readJson("tests/reference.json");
const refKeys = sorted(Object.keys(reference));
const refByFamily = new Map();
let refAnalysis = 0;
let refErrors = 0;
let refGraphs = 0;
let refCounts = 0;
for (const key of refKeys) {
  const family = key.split(" ")[0];
  refByFamily.set(family, (refByFamily.get(family) ?? 0) + 1);
  const value = reference[key];
  must(
    value !== null && typeof value === "object" && !Array.isArray(value),
    `unrecognised reference.json case shape: ${key} (expected an object)`,
  );
  const keys = Object.keys(value);
  if ("testType" in value) refAnalysis++;
  else if ("error" in value) refErrors++;
  else if (keys.length === 2 && "data" in value && "layout" in value) refGraphs++;
  else if (keys.length === 2 && "columns" in value && "groups" in value) refCounts++;
  else must(false, `unrecognised reference.json case shape: ${key}`);
}
const refRBacked = refAnalysis + refErrors;
const refFamilies = sorted(refByFamily.keys());

// ── NIST Statistical Reference Datasets: tests/nist/*.dat ──────────────
const nistDir = join(ROOT, "tests", "nist");
must(existsSync(nistDir), "tests/nist/ missing — NIST datasets not in tree");
const nistVendored = sorted(
  readdirSync(nistDir)
    .filter((f) => f.endsWith(".dat"))
    .map((f) => f.slice(0, -".dat".length)),
);
must(nistVendored.length > 0, "no NIST .dat files found");

// Which vendored sets nistDisagreements() in tests/reference.ts actually
// fits. Read out of that function: its nistFile("…") calls, its three
// for-of name lists, the generated SmLs group, and the polynomial tuples.
const referenceTs = read("tests/reference.ts");
const nistStart = referenceTs.indexOf("async function nistDisagreements");
const nistEnd = referenceTs.indexOf("/** Where TypeScript computes", nistStart);
must(nistStart >= 0 && nistEnd > nistStart, "nistDisagreements slice not found in tests/reference.ts");
const nistSlice = referenceTs.slice(nistStart, nistEnd);
const exercised = new Set();
for (const m of nistSlice.matchAll(/nistFile\("([^"]+)"\)/g)) exercised.add(m[1]);
const quotedIn = (text) => [...text.matchAll(/"([A-Za-z0-9]+)"/g)].map((m) => m[1]);
for (const anchor of ['"PiDigits"', '"SiRstv"', '"NoInt1"']) {
  const at = nistSlice.indexOf(anchor);
  must(at >= 0, `NIST name list anchored at ${anchor} not found`);
  const list = nistSlice.slice(nistSlice.lastIndexOf("[", at), nistSlice.indexOf("]", at));
  for (const name of quotedIn(list)) exercised.add(name);
}
const smLs = nistSlice.match(/length:\s*(\d+)[\s\S]{0,80}?`(SmLs0)\$\{i \+ 1\}`/);
must(smLs, "generated SmLs group pattern not found in nistDisagreements");
for (let k = 1; k <= Number(smLs[1]); k++) exercised.add(`${smLs[2]}${k}`);
const polyTuples = [...nistSlice.matchAll(/\["((?:Wampler\d|Filip))",\s*(\d+),\s*(\d+)\]/g)].map((m) => ({
  name: m[1],
  degree: Number(m[2]),
  digits: Number(m[3]),
}));
must(polyTuples.length > 0, "polynomial tuples not found in nistDisagreements");
for (const t of polyTuples) exercised.add(t.name);
// Exercised counts only vendored datasets nistDisagreements names: the
// intersection, so the exercised and not-exercised rows always sum to the
// vendored total even if the name extraction and the vendored set drift.
const nistExercised = nistVendored.filter((n) => exercised.has(n));
const nistNotExercised = nistVendored.filter((n) => !exercised.has(n));

// ── NIST exceptions the suite itself encodes ───────────────────────────
// Reduced significant-digit tolerances and stored-values pins, read out of
// nistDisagreements. Each row cites the line it was read from.
const discrepancies = [];
const nistLine = (needle) => {
  const at = referenceTs.indexOf(needle, nistStart);
  must(at >= 0 && at < nistEnd, `NIST exception probe not found: ${needle}`);
  return lineOf(referenceTs, at);
};
const digitsDefault = nistSlice.match(/digits = (\d+)\)/);
must(digitsDefault, "near() default digits not found in nistDisagreements");
discrepancies.push({
  claim: `Certified values are met to ${digitsDefault[1]} significant digits by default (the near() default in nistDisagreements)`,
  source: `tests/reference.ts:${nistLine("digits =")}`,
});
const numAcc4Digits = nistSlice.match(/name === "NumAcc4" \? (\d+) : (\d+)/);
must(numAcc4Digits, "NumAcc4 digit probe not found");
discrepancies.push({
  claim: `NumAcc4 SD is met to ${numAcc4Digits[1]} significant digits, not ${numAcc4Digits[2]}: its values agree in their first digits, so the stored doubles limit the certified value`,
  source: `tests/reference.ts:${nistLine('name === "NumAcc4"')}`,
});
const smLsDigits = nistSlice.match(/SmLs0\[789\][\s\S]{0,40}? \? (\d+) : (\d+)/);
must(smLsDigits, "SmLs07-09 digit probe not found");
discrepancies.push({
  claim: `SmLs07, SmLs08 and SmLs09 F and R² are met to ${smLsDigits[1]} significant digits, not ${smLsDigits[2]}: their group values agree in their first digits`,
  source: `tests/reference.ts:${nistLine("SmLs0[789]")}`,
});
const polySdOffset = nistSlice.match(/SD`, c\?\.stdError, sd, digits - (\d+)\)/);
must(polySdOffset, "polynomial coefficient-SD digit offset not found in nistDisagreements");
for (const t of polyTuples) {
  discrepancies.push({
    claim: `${t.name} (polynomial degree ${t.degree}, fit as a multiple regression on powers): coefficient estimates and R² are met to ${t.digits} significant digits, coefficient SDs to ${t.digits - Number(polySdOffset[1])}`,
    source: `tests/reference.ts:${nistLine(`"${t.name}"`)}`,
  });
}
// How many near() call sites pin each explicit digit count (near(…, d)).
// Call sites, not executed comparisons: a site inside a loop runs once per
// iteration, and variable-digit calls (NumAcc4, SmLs07-09, the polynomial
// digits / digits-minus-offset pair) are covered by their own rows above.
const nearDigits = new Map();
for (const m of nistSlice.matchAll(/near\(/g)) {
  const tail = nistSlice.slice(m.index, nistSlice.indexOf(");", m.index) + 1);
  const d = tail.match(/,\s*(\d+)\)$/);
  if (d) nearDigits.set(d[1], (nearDigits.get(d[1]) ?? 0) + 1);
}
for (const d of sorted(nearDigits.keys())) {
  discrepancies.push({
    claim: `${nearDigits.get(d)} near() call site(s) in nistDisagreements pin an explicit ${d}-digit tolerance (near(…, ${d})); a call site inside a loop executes once per iteration, so this counts source sites, not executed comparisons, and variable-digit calls are covered by their own rows above`,
    source: `tests/reference.ts:${lineOf(referenceTs, nistStart)} (nistDisagreements)`,
  });
}
// Stored-values exact pins: certified values the stored doubles cannot
// hold exactly are instead pinned to the stored values' own exact result.
for (const m of nistSlice.matchAll(/SmLs0(\d): \[([\d.]+),\s*([\d.]+)\]/g)) {
  const at = nistStart + m.index;
  discrepancies.push({
    claim: `SmLs0${m[1]} F is pinned to the stored values' own result ${m[2]} and R² to ${m[3]} (exact-fraction values), because the certified values cannot be held exactly by a double`,
    source: `tests/reference.ts:${lineOf(referenceTs, at)}`,
  });
}
const storedProbe = (labelStart) => {
  const m = nistSlice.match(
    new RegExp(`stored\\("(${labelStart}[^"]*)"[\\s\\S]*?,\\s*([0-9]*\\.?[0-9]+)\\)`),
  );
  must(m, `stored-values pin not found: ${labelStart}`);
  discrepancies.push({
    claim: `${m[1]} is pinned to the stored values' own result ${m[2]}`,
    source: `tests/reference.ts:${nistLine(`"${m[1]}"`, m[1])}`,
  });
};
storedProbe("NumAcc4 SD");
storedProbe("Norris slope");
if (nistSlice.includes('name !== "Filip"')) {
  discrepancies.push({
    claim: "Filip (degree ten, ill-conditioned) may be refused rather than mis-fit: nistDisagreements tolerates a refusal there and nowhere else, so a wrong answer fails but a refusal does not",
    source: `tests/reference.ts:${nistLine('name !== "Filip"')}`,
  });
}
if (nistSlice.includes('if ("error" in decay)')) {
  discrepancies.push({
    claim: "MGH17 may be refused rather than mis-fit: if the two-phase decay cannot fit its rising-then-falling shape, nistDisagreements stops there instead of accepting wrong values",
    source: `tests/reference.ts:${nistLine('if ("error" in decay)')}`,
  });
}
// R-versus-SciPy far-tail noise the suite names in its own comments:
// Games-Howell P values rest on R's ptukey/qtukey against SciPy's
// studentized_range, which disagree in the far tail (routine noise; the
// t/df/diff inputs agree). Extracted, not paraphrased into a count.
const ghLines = [];
referenceTs.split("\n").forEach((line, i) => {
  if (
    /scipy/i.test(line) &&
    /(differ|noise|off\b|tail|agree only|studentized_range|ptukey)/i.test(line)
  ) {
    ghLines.push({ line: i + 1, text: line.trim().replace(/\s+/g, " ").slice(0, 180) });
  }
});
must(ghLines.length > 0, "no R/SciPy far-tail discrepancy lines found in tests/reference.ts");
for (const g of ghLines) {
  discrepancies.push({ claim: `Far-tail disagreement noted in suite comments: ${g.text}`, source: `tests/reference.ts:${g.line}` });
}

// ── SciPy / mpmath exact values: probe/expected-precision.json ─────────
// probe/gen-data.py (which imports SciPy and mpmath) generated these
// 50-digit exact values for the 1e13-scale precision fixtures; the suite
// pins Titer's results against them in tests/reference.ts.
const precision = readJson("probe/expected-precision.json");
const precisionCases = sorted(Object.keys(precision));
must(precisionCases.length > 0, "probe/expected-precision.json has no cases");
const precisionLeaves = precisionCases.map((name) => ({ name, values: countLeaves(precision[name]) }));
const precisionTotal = precisionLeaves.reduce((n, c) => n + c.values, 0);
const genDataPath = join(ROOT, "probe", "gen-data.py");
const genData = existsSync(genDataPath) ? readFileSync(genDataPath, "utf8") : "";
const genDataSciPy = /from scipy import|import scipy/.test(genData);
const genDataMpmath = /import mpmath/.test(genData);
const genDataDps = genData.match(/mp\.mp\.dps\s*=\s*(\d+)/)?.[1] ?? null;
const genDataNamesPrecision = genData.includes("expected-precision.json");
const precisionTablesPath = join(ROOT, "tests", "testdata", "precision-1e13.json");
const precisionTables = existsSync(precisionTablesPath)
  ? Object.keys(readJson("tests/testdata/precision-1e13.json")).length
  : null;
// The prose below states these as facts, so each must hold or generation
// fails loudly rather than printing a claim the tree no longer supports.
must(genDataSciPy, "probe/gen-data.py does not import SciPy");
must(genDataMpmath, "probe/gen-data.py does not import mpmath");
must(genDataNamesPrecision, "probe/gen-data.py does not name expected-precision.json");
must(genDataDps !== null, "probe/gen-data.py sets no mp.mp.dps");
must(precisionTables !== null, "tests/testdata/precision-1e13.json missing");

// Inline SciPy citations: lines naming SciPy in tests/**/*.ts and
// probe/**/*.py only, scanned recursively so a citation in a subdirectory
// is counted, not missed; other file types are not scanned. Counted by
// line, grouped by file. The standalone numeric file is
// probe/expected-precision.json above. listFiles follows no symlinks:
// a symlinked file or directory is skipped, neither counted nor listed,
// so the named-file check below covers regular files only.
const listFiles = (dir) => {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) return [];
  const out = [];
  for (const entry of readdirSync(abs, { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...listFiles(rel));
    else if (entry.isFile()) out.push(rel);
  }
  return sorted(out);
};
const citationFiles = [];
const scanDir = (dir, ext) => {
  for (const file of listFiles(dir).filter((f) => f.endsWith(ext))) {
    const lines = read(file).split("\n").filter((l) => /scipy/i.test(l)).length;
    if (lines > 0) citationFiles.push({ file, lines });
  }
};
scanDir("tests", ".ts");
scanDir("probe", ".py");
citationFiles.sort((a, b) => cmp(a.file, b.file));
const citationTotal = citationFiles.reduce((n, c) => n + c.lines, 0);
const namedSciPyFiles = [...listFiles("tests"), ...listFiles("probe")].filter((f) =>
  /scipy/i.test(f.split("/").at(-1)),
);

// ── Page emission ───────────────────────────────────────────────────────
// Presentation follows site/stats.html (same palette and table furniture).
// Every number below interpolates a value counted above; the prose carries
// no numeric claims of its own.
const th = (s) => `<th scope="row">${esc(s)}</th>`;
const td = (s) => `<td>${esc(s)}</td>`;
const src = (s) => `<td class="src">${esc(s)}</td>`;
const tr = (...cells) => `<tr>${cells.join("")}</tr>`;
const rowN = (label, n, source) => tr(th(label), td(n), src(source));

const refRows = refFamilies.map((f) => rowN(f, refByFamily.get(f), "tests/reference.json"));
const nistRows = nistVendored.map((name) =>
  tr(
    th(name),
    td(exercised.has(name) ? "Yes" : "No"),
    src(
      exercised.has(name)
        ? `tests/nist/${name}.dat; tests/reference.ts (nistDisagreements)`
        : `tests/nist/${name}.dat`,
    ),
  ),
);
const precisionRows = precisionLeaves.map((c) =>
  rowN(c.name, c.values, "probe/expected-precision.json"),
);
const citationRows = citationFiles.map((c) => rowN(c.file, c.lines, c.file));
const discrepancyRows = discrepancies.map((d) => tr(src(d.claim), src(d.source)));

const pick = (found) => (found ? "found" : "not found");
const sciPyNaming =
  namedSciPyFiles.length === 0
    ? "No regular file under tests/ or probe/ is named for SciPy: this generator listed both directories recursively (symlinks are skipped, not followed or counted) and found none. The standalone numeric SciPy and mpmath values are the exact-value cases in the table above; lines naming SciPy in tests/**/*.ts and probe/**/*.py are counted in the table below — other file types are not scanned for citations."
    : `Regular files named for SciPy under tests/ or probe/ (symlinks skipped): ${namedSciPyFiles.join(", ")}. Lines naming SciPy are counted only in tests/**/*.ts and probe/**/*.py.`;

const html = [
  "<!doctype html>",
  '<html lang="en">',
  "<head>",
  '<meta charset="utf-8" />',
  '<meta name="viewport" content="width=device-width, initial-scale=1" />',
  '<meta name="color-scheme" content="light dark" />',
  "<title>Titer validation results</title>",
  "<style>",
  ":root{color-scheme:light dark;--background:#fbfbf9;--surface:#fff;--ink:#17201e;--muted:#45524e;--border:#d7e1dd;--accent:#0d655b;--tint:#e7f1ef}",
  "@media (prefers-color-scheme: dark){:root{--background:#0d1513;--surface:#131c1a;--ink:#e8efec;--muted:#a9bab4;--border:#313d39;--accent:#85d6c7;--tint:#16302c}}",
  "*{box-sizing:border-box}",
  "body{margin:0;background:var(--background);color:var(--ink);font:1rem/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums}",
  "main{width:min(100% - 2rem, 64rem);margin:0 auto;padding:3rem 0}",
  "h1,h2,p{margin:0}",
  "h1{font:500 clamp(2.5rem, 7vw, 4rem)/1.05 Georgia,serif;letter-spacing:-.045em}",
  "h2{font-size:1.15rem;font-weight:650;margin-top:2rem}",
  "a{color:var(--accent);text-underline-offset:.2em}",
  ".header{display:flex;align-items:start;justify-content:space-between;flex-wrap:wrap;gap:.75rem 1.25rem;padding-bottom:1.5rem;border-bottom:1px solid var(--border)}",
  ".meta,.note{color:var(--muted);font-size:.875rem;margin-top:.45rem}",
  "section{margin:1.5rem 0}",
  ".cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(13rem,100%),1fr));gap:.65rem;margin:.85rem 0}",
  ".card{background:var(--surface);border:1px solid var(--border);border-radius:.75rem;padding:1rem}",
  ".card dd{margin:0}",
  ".card strong{display:block;margin:.3rem 0;font-size:1.8rem;line-height:1.2}",
  "table{width:100%;border-collapse:collapse;margin-top:.5rem}",
  "caption{text-align:start;color:var(--muted);font-size:.875rem;margin-bottom:.5rem}",
  "th,td{padding:.45rem .2rem;border-bottom:1px solid var(--border);text-align:end;vertical-align:top}",
  "th:first-child,td:first-child,th.src,td.src{text-align:start}",
  "tbody th{font-weight:500}",
  ".src{color:var(--muted);font-size:.875rem}",
  "code{font:inherit}",
  "@media (max-width:32rem){main{padding:1.5rem 0}.cards{grid-template-columns:1fr}}",
  "</style>",
  "</head>",
  "<body>",
  "<main>",
  '<header class="header">',
  "<div>",
  "<h1>Titer validation results</h1>",
  `<p class="meta">Known-answer comparisons counted from the repository at package version ${esc(pkg.version)} (package.json). Regenerate with: <code>npm run validation:report</code></p>`,
  "</div>",
  '<a href="https://titer.smitpatel.net/">Titer home</a>',
  "</header>",
  '<section aria-labelledby="summary-title">',
  '<h2 id="summary-title">Summary</h2>',
  '<dl class="cards">',
  `<div class="card"><dt>Reference cases</dt><dd><strong>${refKeys.length}</strong><span class="meta">tests/reference.json</span></dd></div>`,
  `<div class="card"><dt>NIST datasets vendored</dt><dd><strong>${nistVendored.length}</strong><span class="meta">tests/nist/</span></dd></div>`,
  `<div class="card"><dt>NIST datasets exercised</dt><dd><strong>${nistExercised.length}</strong><span class="meta">tests/reference.ts (nistDisagreements)</span></dd></div>`,
  `<div class="card"><dt>Exact-value precision cases</dt><dd><strong>${precisionCases.length}</strong><span class="meta">probe/expected-precision.json</span></dd></div>`,
  `<div class="card"><dt>Exact values pinned</dt><dd><strong>${precisionTotal}</strong><span class="meta">probe/expected-precision.json</span></dd></div>`,
  "</dl>",
  '<p class="note">Each count is reproduced in a table below with the file it was counted from. The reference total splits by case shape in its table: R-backed analysis cases (including pinned refusals), graph figures and counts cases.</p>',
  "</section>",
  '<section aria-labelledby="reference-title">',
  '<h2 id="reference-title">Reference cases</h2>',
  '<p class="note">tests/reference.ts runs every analysis (in R, through webR) and every graph on fixed tables, then compares the results with tests/reference.json. Each key of that file is one case; the family is the key&rsquo;s first word. Analysis cases pin an R result (a testType result, or an error result where the analysis is pinned as refusing); graph cases pin a Plotly figure and counts cases pin column and group counts, neither of which is an R analysis result. A change in any pinned number shows up as a diff in that suite.</p>',
  "<table>",
  "<caption>Cases per family in tests/reference.json</caption>",
  "<thead><tr><th scope=\"col\">Family</th><th scope=\"col\">Cases</th><th scope=\"col\">Source</th></tr></thead>",
  "<tbody>",
  ...refRows,
  "</tbody>",
  "<tfoot>",
  rowN("All reference cases", refKeys.length, "tests/reference.json"),
  rowN("Of which: R-backed analysis cases (testType or error result)", refRBacked, "tests/reference.json"),
  rowN("Of which: pinned as refusals (error result)", refErrors, "tests/reference.json"),
  rowN("Of which: graph figures (data and layout)", refGraphs, "tests/reference.json"),
  rowN("Of which: counts cases (columns and groups)", refCounts, "tests/reference.json"),
  "</tfoot>",
  "</table>",
  "</section>",
  '<section aria-labelledby="nist-title">',
  '<h2 id="nist-title">NIST Statistical Reference Datasets</h2>',
  '<p class="note">NIST&rsquo;s Statistical Reference Datasets (StRD) carry certified values computed independently of any program. The vendored copies live in tests/nist/; tests/reference.ts (nistDisagreements) fits the exercised ones and compares Titer&rsquo;s results with the certified values read from each file&rsquo;s own header — never copied by hand. Datasets vendored but not exercised are shown as such; none is hidden.</p>',
  "<table>",
  "<caption>Every vendored dataset in tests/nist/, and whether nistDisagreements fits it</caption>",
  "<thead><tr><th scope=\"col\">Dataset</th><th scope=\"col\">Exercised?</th><th scope=\"col\">Source</th></tr></thead>",
  "<tbody>",
  ...nistRows,
  "</tbody>",
  "<tfoot>",
  rowN("Datasets vendored in tests/nist/", nistVendored.length, "tests/nist/"),
  rowN("Of which nistDisagreements exercises", nistExercised.length, "tests/reference.ts (nistDisagreements)"),
  rowN("Vendored but not exercised", nistNotExercised.length, "tests/nist/ minus tests/reference.ts (nistDisagreements)"),
  "</tfoot>",
  "</table>",
  nistNotExercised.length > 0
    ? `<p class="note">Vendored but not exercised: ${esc(nistNotExercised.join(", "))}. They are listed so the gap stays visible.</p>`
    : '<p class="note">No vendored dataset is left unexercised: every file in tests/nist/ is named by nistDisagreements.</p>',
  "</section>",
  '<section aria-labelledby="precision-title">',
  '<h2 id="precision-title">SciPy and mpmath exact values</h2>',
  '<p class="note">probe/gen-data.py generated high-precision exact values (mpmath, with SciPy) for the large-scale precision fixtures, and tests/reference.ts pins Titer&rsquo;s results against them. Each case below counts the numeric values pinned for it in probe/expected-precision.json.</p>',
  "<table>",
  "<caption>Exact-value cases in probe/expected-precision.json</caption>",
  "<thead><tr><th scope=\"col\">Case</th><th scope=\"col\">Values</th><th scope=\"col\">Source</th></tr></thead>",
  "<tbody>",
  ...precisionRows,
  "</tbody>",
  "<tfoot>",
  rowN("All exact-value cases", precisionCases.length, "probe/expected-precision.json"),
  rowN("All exact values pinned", precisionTotal, "probe/expected-precision.json"),
  rowN("probe/gen-data.py imports SciPy", pick(genDataSciPy), "probe/gen-data.py"),
  rowN("probe/gen-data.py imports mpmath", pick(genDataMpmath), "probe/gen-data.py"),
  ...(genDataDps !== null
    ? [rowN("mpmath precision set by probe/gen-data.py (mp.mp.dps)", genDataDps, "probe/gen-data.py")]
    : []),
  ...(precisionTables !== null
    ? [rowN("Input-table cases in tests/testdata/precision-1e13.json", precisionTables, "tests/testdata/precision-1e13.json")]
    : []),
  "</tfoot>",
  "</table>",
  `<p class="note">${esc(sciPyNaming)}</p>`,
  '<p class="note">Lines naming SciPy in tests/**/*.ts and probe/**/*.py only (other file types and symlinks are not scanned), counted recursively by this generator:</p>',
  "<table>",
  "<caption>Inline SciPy citations by file</caption>",
  "<thead><tr><th scope=\"col\">File</th><th scope=\"col\">Lines naming SciPy</th><th scope=\"col\">Source</th></tr></thead>",
  "<tbody>",
  ...citationRows,
  "</tbody>",
  "<tfoot>",
  rowN("All inline SciPy citation lines", citationTotal, "tests/**/*.ts and probe/**/*.py (this generator's recursive scan)"),
  "</tfoot>",
  "</table>",
  "</section>",
  '<section aria-labelledby="discrepancies-title">',
  '<h2 id="discrepancies-title">Known discrepancies and reduced tolerances</h2>',
  '<p class="note">The exceptions the suite itself encodes — reduced significant-digit tolerances, stored-values pins where a double cannot hold the certified value, refusal-tolerant fits, and R-versus-SciPy far-tail noise named in the suite&rsquo;s comments. Each row was extracted from the source in its right-hand column; this page adds none of its own.</p>',
  "<table>",
  "<caption>Discrepancies, tolerances and stored-value pins in tests/reference.ts</caption>",
  "<thead><tr><th scope=\"col\">Exception</th><th scope=\"col\">Source</th></tr></thead>",
  "<tbody>",
  ...discrepancyRows,
  "</tbody>",
  "</table>",
  "</section>",
  '<section aria-labelledby="reproduce-title">',
  '<h2 id="reproduce-title">Reproduce this page</h2>',
  '<p class="note">One command regenerates this page from the repository: <code>npm run validation:report</code> (scripts/validation-report.mjs). The output contains no timestamps and every list is sorted, so regenerating twice on the same tree produces the same bytes; tests/plane27/validation.ts pins that, the derivation of every count, and the in-app link to this page.</p>',
  "</section>",
  "</main>",
  "<footer>",
  '<p class="meta">Generated by scripts/validation-report.mjs from the pins named above. <a href="https://titer.smitpatel.net/">Titer home</a></p>',
  "</footer>",
  "</body>",
  "</html>",
];

writeFileSync(OUT, html.join("\n") + "\n");
console.log(
  `validation-report: wrote ${OUT} ` +
    `(reference ${refKeys.length}, NIST ${nistExercised.length}/${nistVendored.length}, ` +
    `precision ${precisionCases.length} cases / ${precisionTotal} values, citations ${citationTotal})`,
);



