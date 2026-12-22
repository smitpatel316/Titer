/// <reference types="node" />
// Seq 943 pins: the public validation page (site/validation.html) is
// generated from the known-answer pins in this repo by
// scripts/validation-report.mjs (`npm run validation:report`). These pins
// recompute every count independently from the repo files, prove the
// generator derives its numbers (a fixture tree with different totals
// yields a page with the fixture totals), prove regeneration is
// byte-identical, audit that every number in the page body traces to a pin
// file or case id, and pin the in-app About/Help link wiring.
// Standalone: `node --import tsx tests/plane27/validation.ts`
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const readJson = (rel: string) => JSON.parse(read(rel)) as Record<string, unknown>;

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
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const sorted = (xs: Iterable<string>) => [...xs].sort(cmp);
const leaves = (x: unknown): number =>
  x !== null && typeof x === "object"
    ? Object.values(x as Record<string, unknown>).reduce<number>((n, v) => n + leaves(v), 0)
    : 1;
const digitsOf = (s: string) => new Set(s.match(/\d+/g) ?? []);

// ── Independent recomputation from the repo ────────────────────────────
const reference = readJson("tests/reference.json");
const refKeys = Object.keys(reference);
const refByFamily = new Map<string, number>();
let refAnalysis = 0;
let refErrors = 0;
let refGraphs = 0;
let refCounts = 0;
for (const key of refKeys) {
  const family = key.split(" ")[0];
  refByFamily.set(family, (refByFamily.get(family) ?? 0) + 1);
  // Classify by shape independently of the generator: a refusal is an
  // error result, never merely a case without testType (graph figures
  // and counts cases have no testType either and are not refusals).
  const rawValue = reference[key];
  if (rawValue === null || typeof rawValue !== "object" || Array.isArray(rawValue)) {
    throw new Error(
      `unrecognised reference.json case shape: ${key} (expected an object)`,
    );
  }
  const value = rawValue as Record<string, unknown>;
  const keys = Object.keys(value);
  if ("testType" in value) refAnalysis++;
  else if ("error" in value) refErrors++;
  else if (keys.length === 2 && "data" in value && "layout" in value) refGraphs++;
  else if (keys.length === 2 && "columns" in value && "groups" in value) refCounts++;
  else check(`reference case ${key} shape recognised`, false, "unrecognised shape");
}
const refRBacked = refAnalysis + refErrors;
const nistVendored = sorted(
  readdirSync(join(ROOT, "tests", "nist"))
    .filter((f) => f.endsWith(".dat"))
    .map((f) => f.slice(0, -".dat".length)),
);
const precision = readJson("probe/expected-precision.json");
const precisionCases = sorted(Object.keys(precision));
const precisionTotal = precisionCases.reduce((n, c) => n + leaves(precision[c]), 0);
const citationOf = (rel: string) =>
  read(rel)
    .split("\n")
    .filter((l) => /scipy/i.test(l)).length;
const listFiles = (dir: string): string[] =>
  readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = `${dir}/${entry.name}`;
    return entry.isDirectory() ? listFiles(rel) : entry.isFile() ? [rel] : [];
  });
const citationFiles = [
  ...listFiles("tests").filter((f) => f.endsWith(".ts")),
  ...listFiles("probe").filter((f) => f.endsWith(".py")),
]
  .map((file) => ({ file, lines: citationOf(file) }))
  .filter((c) => c.lines > 0)
  .sort((a, b) => cmp(a.file, b.file));
const citationTotal = citationFiles.reduce((n, c) => n + c.lines, 0);
const precisionTables = Object.keys(readJson("tests/testdata/precision-1e13.json")).length;
const genData = read("probe/gen-data.py");
const genDataDps = genData.match(/mp\.mp\.dps\s*=\s*(\d+)/)?.[1] ?? "";

// ── Regenerate twice: byte-identical, and identical to the committed page ──
const page = read("site/validation.html");
const tmp = mkdtempSync(join(tmpdir(), "titer-validation27-"));
try {
  const gen = join(ROOT, "scripts", "validation-report.mjs");
  const run = (out: string) =>
    spawnSync(process.execPath, [gen, "--out", out], { encoding: "utf8" });
  const out1 = join(tmp, "one.html");
  const out2 = join(tmp, "two.html");
  const r1 = run(out1);
  const r2 = run(out2);
  check("generator runs (first)", r1.status === 0, r1.stderr ?? "");
  check("generator runs (second)", r2.status === 0, r2.stderr ?? "");
  const bytes1 = readFileSync(out1);
  const bytes2 = readFileSync(out2);
  check("regenerate twice is byte-identical", bytes1.equals(bytes2));
  check("committed page matches regeneration", bytes1.equals(readFileSync(join(ROOT, "site/validation.html"))));
  // Determinism guards: no timestamps can hide in a sorted, dateless page.
  check("page carries no generated-at timestamp", !/generatedAt|20\d\d-\d\d-\d\dT/.test(page));
} catch (e) {
  check("generator runs", false, String(e));
}

// ── Every recomputed count appears, with its family/case row ────────────
for (const family of sorted(refByFamily.keys())) {
  check(
    `reference family ${family} row`,
    page.includes(`<th scope="row">${family}</th><td>${refByFamily.get(family)}</td>`),
  );
}
check("reference total row", page.includes(`All reference cases</th><td>${refKeys.length}</td>`));
check(
  "reference shapes partition the total",
  refAnalysis + refErrors + refGraphs + refCounts === refKeys.length,
  `${refAnalysis}+${refErrors}+${refGraphs}+${refCounts} vs ${refKeys.length}`,
);
check("reference R-backed row", page.includes(`R-backed analysis cases (testType or error result)</th><td>${refRBacked}</td>`));
check("reference refusal row", page.includes(`pinned as refusals (error result)</th><td>${refErrors}</td>`));
check("reference graph row", page.includes(`graph figures (data and layout)</th><td>${refGraphs}</td>`));
check("reference counts row", page.includes(`counts cases (columns and groups)</th><td>${refCounts}</td>`));
check("reference card does not label the whole total R-backed", page.includes("<dt>Reference cases</dt>") && !page.includes("<dt>R-backed reference cases</dt>"));
for (const name of nistVendored) {
  check(`NIST dataset ${name} listed with source`, page.includes(`${name}</th>`) && page.includes(`tests/nist/${name}.dat`));
}
check("NIST vendored total row", page.includes(`Datasets vendored in tests/nist/</th><td>${nistVendored.length}</td>`));
for (const c of precisionCases) {
  check(
    `precision case ${c} row`,
    page.includes(`<th scope="row">${c}</th><td>${leaves(precision[c])}</td>`),
  );
}
check("precision case total row", page.includes(`All exact-value cases</th><td>${precisionCases.length}</td>`));
check("precision value total row", page.includes(`All exact values pinned</th><td>${precisionTotal}</td>`));
for (const c of citationFiles) {
  check(`SciPy citation row ${c.file}`, page.includes(`<th scope="row">${c.file}</th><td>${c.lines}</td>`));
}
check("SciPy citation total row", page.includes(`All inline SciPy citation lines</th><td>${citationTotal}</td>`));
check("precision input-table count row", page.includes(`Input-table cases in tests/testdata/precision-1e13.json</th><td>${precisionTables}</td>`));
if (genDataDps) {
  check("mpmath dps row", page.includes(`mp.mp.dps)</th><td>${genDataDps}</td>`));
}
// Sorted order: NIST names appear in code-point order in the page.
{
  const positions = nistVendored.map((n) => page.indexOf(`<th scope="row">${n}</th>`));
  check("NIST rows are sorted", positions.every((p, i) => p >= 0 && (i === 0 || positions[i - 1] < p)));
  const famPositions = sorted(refByFamily.keys()).map((f) => page.indexOf(`<th scope="row">${f}</th>`));
  check("family rows are sorted", famPositions.every((p, i) => p >= 0 && (i === 0 || famPositions[i - 1] < p)));
}
// Provenance: every body row carries a source cell.
{
  const rows = page.split("<tr>").slice(1).filter((r) => !r.includes('scope="col"'));
  check("every table row names its source", rows.length > 0 && rows.every((r) => r.includes('class="src"')), `rows=${rows.length}`);
}
for (const source of ["tests/reference.json", "tests/nist/", "probe/expected-precision.json", "tests/reference.ts:", "probe/gen-data.py"]) {
  check(`provenance cites ${source}`, page.includes(source));
}
// Published marking (copy approved Dec 21, 2026): no draft banner,
// no noindex, plain title.
check("no draft banner", !page.includes("Draft copy"));
check("no robots noindex", !page.includes('name="robots"'));
check("published title", page.includes("<title>Titer validation results</title>"));
// Discrepancy-row content: polynomial SDs are checked three digits looser
// than estimates/R² in the suite, and the explicit-digit rows count
// near() call sites, not executed comparisons.
check("Wampler5 row states SD digits", page.includes("Wampler5 (polynomial degree 5, fit as a multiple regression on powers): coefficient estimates and R² are met to 5 significant digits, coefficient SDs to 2"));
check("Filip row states SD digits", page.includes("Filip (polynomial degree 10, fit as a multiple regression on powers): coefficient estimates and R² are met to 7 significant digits, coefficient SDs to 4"));
check("Wampler1 row states SD digits", page.includes("Wampler1 (polynomial degree 5, fit as a multiple regression on powers): coefficient estimates and R² are met to 9 significant digits, coefficient SDs to 6"));
{
  const refTs = read("tests/reference.ts");
  const start = refTs.indexOf("async function nistDisagreements");
  const slice = refTs.slice(start, refTs.indexOf("/** Where TypeScript computes", start));
  const sites = new Map<string, number>();
  for (const m of slice.matchAll(/near\(/g)) {
    const tail = slice.slice(m.index, slice.indexOf(");", m.index) + 1);
    const d = tail.match(/,\s*(\d+)\)$/);
    if (d) sites.set(d[1], (sites.get(d[1]) ?? 0) + 1);
  }
  for (const [d, n] of sites) {
    check(`explicit ${d}-digit row counts call sites`, page.includes(`${n} near() call site(s) in nistDisagreements pin an explicit ${d}-digit tolerance`));
  }
  check("explicit-digit rows do not claim executed comparisons", !page.includes("comparison(s) in nistDisagreements pin"));
}

// ── No hand-typed headline totals in the generator source ──────────────
{
  const genSource = read("scripts/validation-report.mjs");
  for (const [label, total] of [
    ["reference cases", refKeys.length],
    ["NIST vendored", nistVendored.length],
    ["precision cases", precisionCases.length],
    ["precision values", precisionTotal],
  ] as const) {
    check(`generator source does not hard-code the ${label} total`, !genSource.includes(String(total)));
  }
}

// ── Traceability audit: every number in the page body traces to a pin ──
// Body text with the head, styles, tags and source cells stripped. Source
// cells hold provenance (file:line) and verbatim-extracted discrepancy
// claims; both are pinned separately above/in the wiring checks. What
// remains — prose, headings, case names and count cells — may only carry
// numbers from the derived set below.
{
  const withoutHead = page.replace(/<head>[\s\S]*?<\/head>/, "");
  const withoutSrc = withoutHead.replace(/<td class="src">[\s\S]*?<\/td>/g, "");
  const text = withoutSrc
    .replace(/<[^>]+>/g, " ")
    .replace(/&rsquo;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"');
  const allowed = new Set<string>();
  const allow = (v: number | string) => allowed.add(String(v));
  allow(refKeys.length);
  allow(refAnalysis);
  allow(refErrors);
  allow(refGraphs);
  allow(refCounts);
  allow(refRBacked);
  // Exercised count, recomputed here by the same anchors the generator
  // documents (nistFile calls, the three name lists, the SmLs group, the
  // polynomial tuples) so the audit does not borrow the page's own total.
  {
    const refTs = read("tests/reference.ts");
    const start = refTs.indexOf("async function nistDisagreements");
    const slice = refTs.slice(start, refTs.indexOf("/** Where TypeScript computes", start));
    const names = new Set<string>();
    for (const m of slice.matchAll(/nistFile\("([^"]+)"\)/g)) names.add(m[1]);
    for (const anchor of ['"PiDigits"', '"SiRstv"', '"NoInt1"']) {
      const at = slice.indexOf(anchor);
      const list = slice.slice(slice.lastIndexOf("[", at), slice.indexOf("]", at));
      for (const m of list.matchAll(/"([A-Za-z0-9]+)"/g)) names.add(m[1]);
    }
    const sm = slice.match(/length:\s*(\d+)[\s\S]{0,80}?`(SmLs0)\$\{i \+ 1\}`/);
    if (sm) for (let k = 1; k <= Number(sm[1]); k++) names.add(`${sm[2]}${k}`);
    for (const m of slice.matchAll(/\["((?:Wampler\d|Filip))",\s*(\d+),\s*(\d+)\]/g)) {
      names.add(m[1]);
      allow(m[2]);
      allow(m[3]);
    }
    const exercisedVendored = nistVendored.filter((n) => names.has(n)).length;
    allow(exercisedVendored);
    allow(nistVendored.length - exercisedVendored);
    const dflt = slice.match(/digits = (\d+)\)/);
    if (dflt) allow(dflt[1]);
  }
  for (const n of refByFamily.values()) allow(n);
  allow(nistVendored.length);
  allow(precisionCases.length);
  allow(precisionTotal);
  for (const c of precisionCases) allow(leaves(precision[c]));
  allow(citationTotal);
  allow(precisionTables);
  if (genDataDps) allow(genDataDps);
  for (const c of citationFiles) allow(c.lines);
  for (const s of [
    ...nistVendored,
    ...precisionCases,
    ...sorted(refByFamily.keys()),
    String(readJson("package.json").version),
    ...refKeys,
  ]) {
    for (const d of digitsOf(s)) allow(d);
  }
  for (const m of text.matchAll(/[\w.-]+(?:\/[\w.-]+)+/g)) {
    for (const d of digitsOf(m[0])) allow(d);
  }
  const stray = [...new Set(text.match(/\d+(?:\.\d+)?/g) ?? [])].filter((t) => {
    const intPart = t.split(".")[0];
    return !allowed.has(t) && !allowed.has(intPart);
  });
  check("every number in the page body traces to a pin file or case id", stray.length === 0, stray.join(","));
}

// ── Derivation proof: a fixture tree with different totals ─────────────
// The generator copied into a miniature tree whose pins say different
// totals must emit those totals. This is what "no hand-typed numbers"
// means mechanically: change the pins, the page follows.
{
  const fx = mkdtempSync(join(tmpdir(), "titer-validation27-fx-"));
  try {
    mkdirSync(join(fx, "scripts"), { recursive: true });
    mkdirSync(join(fx, "tests", "nist"), { recursive: true });
    mkdirSync(join(fx, "tests", "checks"), { recursive: true });
    mkdirSync(join(fx, "tests", "testdata"), { recursive: true });
    mkdirSync(join(fx, "probe"), { recursive: true });
    mkdirSync(join(fx, "site"), { recursive: true });
    cpSync(join(ROOT, "scripts", "validation-report.mjs"), join(fx, "scripts", "validation-report.mjs"));
    cpSync(join(ROOT, "tests", "reference.ts"), join(fx, "tests", "reference.ts"));
    cpSync(join(ROOT, "tests", "nist", "SmLs01.dat"), join(fx, "tests", "nist", "SmLs01.dat"));
    writeFileSync(join(fx, "tests", "nist", "Extra1.dat"), "fixture dataset\n");
    writeFileSync(join(fx, "package.json"), JSON.stringify({ version: "0.0.0-fixture" }));
    writeFileSync(
      join(fx, "tests", "reference.json"),
      JSON.stringify({
        "alpha-case {}": { testType: "alpha", stats: [] },
        "beta-case {}": { error: "refused" },
        "graph fixture": { data: [], layout: {} },
        "counts fixture": { columns: [], groups: [] },
      }),
    );
    writeFileSync(
      join(fx, "probe", "expected-precision.json"),
      JSON.stringify({ onlyCase: { a: 1, b: [2, 3] } }),
    );
    writeFileSync(
      join(fx, "probe", "gen-data.py"),
      "from scipy import stats\nimport mpmath\nmp.mp.dps = 7\n# expected-precision.json\n",
    );
    writeFileSync(join(fx, "tests", "testdata", "precision-1e13.json"), JSON.stringify({ t: {} }));
    writeFileSync(join(fx, "tests", "checks", "cite.ts"), "// SciPy cross-check fixture\n");
    // Scoped-prose pins: citations count only tests/**/*.ts and
    // probe/**/*.py, symlinks are skipped (not followed or counted), and
    // the named-for-SciPy list covers regular files only. None of these
    // three may move the citation total or rows: a .md under tests/ and
    // a .txt under probe/ naming SciPy are not scanned, and a symlinked
    // tests/scipy-link.ts (pointing at the counted cite.ts) is skipped.
    // probe/scipy-notes.txt IS a regular file named for SciPy, so the
    // named-file prose must list exactly it — never the symlink.
    writeFileSync(join(fx, "tests", "checks", "cite.md"), "SciPy cross-check fixture\nSciPy again\n");
    writeFileSync(join(fx, "probe", "scipy-notes.txt"), "SciPy cross-check fixture\nSciPy again\n");
    symlinkSync(join(fx, "tests", "checks", "cite.ts"), join(fx, "tests", "scipy-link.ts"));
    const fxGen = join(fx, "scripts", "validation-report.mjs");
    const fxOut = join(fx, "site", "validation.html");
    const run = spawnSync(process.execPath, [fxGen, "--out", fxOut], { encoding: "utf8", cwd: fx });
    check("fixture generator runs", run.status === 0, run.stderr ?? "");
    const fxPage = existsSync(fxOut) ? readFileSync(fxOut, "utf8") : "";
    check("fixture page follows fixture reference total", fxPage.includes("All reference cases</th><td>4</td>"));
    check("fixture page follows fixture R-backed count", fxPage.includes("R-backed analysis cases (testType or error result)</th><td>2</td>"));
    check("fixture page follows fixture refusal count", fxPage.includes("pinned as refusals (error result)</th><td>1</td>"));
    check("fixture page follows fixture graph count", fxPage.includes("graph figures (data and layout)</th><td>1</td>"));
    check("fixture page follows fixture counts count", fxPage.includes("counts cases (columns and groups)</th><td>1</td>"));
    check("fixture page follows fixture NIST vendored total", fxPage.includes("Datasets vendored in tests/nist/</th><td>2</td>"));
    // The fixture copies the real reference.ts (which names every real
    // dataset) but vendors only SmLs01 + Extra1: exercised must be the
    // intersection, 1 of 2, never the raw extracted name count.
    check("fixture page exercised row is the vendored intersection", fxPage.includes("Of which nistDisagreements exercises</th><td>1</td>"));
    check("fixture page not-exercised row sums with exercised", fxPage.includes("Vendored but not exercised</th><td>1</td>"));
    check("fixture page counts a subdirectory SciPy citation", fxPage.includes("<th scope=\"row\">tests/checks/cite.ts</th><td>1</td>"));
    // Citation total is the copied reference.ts lines + cite.ts (1) +
    // gen-data.py (1); the .md/.txt/symlink fixtures above add nothing.
    const fxCitationTotal =
      read("tests/reference.ts").split("\n").filter((l) => /scipy/i.test(l)).length + 2;
    check("fixture citation total ignores other types and symlinks", fxPage.includes(`All inline SciPy citation lines</th><td>${fxCitationTotal}</td>`));
    check("fixture page does not list the .md citation", !fxPage.includes("tests/checks/cite.md"));
    check("fixture page does not list the .txt as a citation row", !fxPage.includes("<th scope=\"row\">probe/scipy-notes.txt</th>"));
    check("fixture page does not list the symlinked citation", !fxPage.includes("tests/scipy-link.ts"));
    check(
      "fixture named-file prose lists only the regular SciPy-named file",
      fxPage.includes("Regular files named for SciPy under tests/ or probe/ (symlinks skipped): probe/scipy-notes.txt. Lines naming SciPy are counted only in tests/**/*.ts and probe/**/*.py."),
    );
    check(
      "fixture citation-scope prose stays scoped",
      fxPage.includes("Lines naming SciPy in tests/**/*.ts and probe/**/*.py only (other file types and symlinks are not scanned)"),
    );
    check("fixture page names the unexercised fixture dataset", fxPage.includes("Vendored but not exercised: Extra1"));
    check("fixture page follows fixture precision totals", fxPage.includes("All exact-value cases</th><td>1</td>") && fxPage.includes("All exact values pinned</th><td>3</td>"));
    check("fixture page follows fixture dps", fxPage.includes("mp.mp.dps)</th><td>7</td>"));
    check("fixture page shows fixture version", fxPage.includes("0.0.0-fixture"));
    // Fail-loud probe: break a pattern the generator depends on and the
    // run must refuse, never emit a quiet undercount.
    const fxRef = join(fx, "tests", "reference.ts");
    writeFileSync(fxRef, readFileSync(fxRef, "utf8").replace('name === "NumAcc4"', 'name === "NumAccX"'));
    const broken = spawnSync(process.execPath, [fxGen, "--out", fxOut], { encoding: "utf8", cwd: fx });
    check("generator fails loudly when a depended-on pattern vanishes", broken.status !== 0);
  } finally {
    rmSync(fx, { recursive: true, force: true });
  }
}

// ── In-app link wiring: About credits, Help menu, fixed-address opener ──
{
  const menus = read("src/menus.ts");
  const native = read("src/native.ts");
  const platform = read("src-tauri/src/platform.rs");
  const credits = read("src-tauri/Credits.rtf");
  const url = "https://titer.smitpatel.net/validation.html";
  check("About credits name the validation URL", menus.includes(`const VALIDATION_URL = "${url}"`) && menus.includes("Validation Results: ${VALIDATION_URL}"));
  check("About credits still ride in comments and credits", menus.includes("comments: ABOUT_CREDITS") && menus.includes("credits: ABOUT_CREDITS"));
  check("Help menu carries Validation Results via openLink", menus.includes('{ text: "Validation Results", action: () => openLink("validation") }'));
  check("openLink takes the validation key", native.includes('| "validation"'));
  check("macOS open_link maps validation", platform.includes(`"validation" => c"${url}"`));
  check("non-macOS open_link maps validation", platform.includes(`"validation" => "${url}"`));
  check("macOS About RTF links the validation page", credits.includes(`HYPERLINK "${url}"`));
  const pkg = readJson("package.json") as { scripts: Record<string, string> };
  check("validation:report script wires the generator", pkg.scripts["validation:report"] === "node scripts/validation-report.mjs");
  check("test:plane27 runs this pin", (pkg.scripts["test:plane27"] ?? "").includes("tests/plane27/validation.ts"));
  check("npm test chains test:plane27", (pkg.scripts["test"] ?? "").includes("npm run test:plane27"));
  check("scoped gate offers the plane27 leg", read("scripts/scoped-gate.mjs").includes('["plane27", [npm, "run", "test:plane27"]]'));
}

console.log(`\nplane27/validation: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

