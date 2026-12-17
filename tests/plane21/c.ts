/// <reference types="node" />
// Round 21 Lane C pins (plane21/cr-atlas25) — Atlas-25 shared-checks
// OPEN rows + OPEN31 remainder, on origin/main 3219c06a9 (2.7.0),
// re-fetched at lane start. Plane unreachable: rows keyed by #216 Low
// row id only, no seq claimed. tests/checks.ts is NEVER edited by this
// lane; strengthened pin texts for Atlas live in the PR body.
//
// §A (Low#2/#3/#4/#7) deduplicated in Round 21 Lane R: those fixes now
// live once, in PR #316 (plane21/cr-security-remainder) — stronger per
// region (arg-3/env expected sha256 + manifest record + cookie cleanup;
// proof-owned mac-gate delete; release.yml actions:write removal incl.
// Low#5) with this lane's probe-host driver + one-byte tamper ported
// into #316's fixtures. The former §A hunks and A1–A12 pin rows were
// removed from this branch; see the dedupe comments on #316/#319.
//
// §B CONTROLS (pass on base and head — production already correct on
// 3219c06a9; the weak half is the shared checks.ts pin, whose exact
// strengthened replacement text is quoted in the PR body for Atlas):
//  Low#9 (old regex ≡ new scanner — pin must be re-labelled an
//  equivalence characterisation), Low#12 (source guard), Low#13,
//  Low#14/#15 (error-log), Low#16 (parse5 counts), Low#21, Low#22,
//  Low#23 (memo work-count), Low#24 (source), Low#62/#63/#64
//  (source), Low#95–#98 (restore slices), Low#103, Low#110,
//  Low#146, Low#187, Low#255.
//
// §R CONTROLS (boot webR once, pass on base and head): Low#111,
// Low#115, Low#124, Low#125 — production values verified against the
// exact expectations the strengthened pins will assert.
//
// Held, not fixed here: Low#5 (release.yml actions: write — the held
// diff in the PR body is moot after dedupe: #316 removes the grant;
// first CI execution of the amended YAML is still pending either way).
// seq750 untouched; do-not-fix list (Friedman Dunn tie, fci/xci [0,0],
// etaCI typo, pzfx comma-decimal) untouched. #309–#315 verified
// non-overlapping with every §A file before fixing (read-only diffs).
// Standalone: `node --import tsx tests/plane21/c.ts`
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "parse5";
import { parseClipboardHTML } from "../../src/views/tables/table-data";
import { createBroadcastMemo, evaluateFormula, parseFormula } from "../../src/lib/calcvars";
import { buildErrorReport } from "../../src/lib/error-log";
import { parsePzfx } from "../../src/lib/pzfx";
import { invertModel } from "../../src/stats/xy/nonlinear-regression";
import { readTable } from "../../src/lib/dataset";
import { refreshVariableTypes, setVariableType } from "../../src/lib/variable-types";
import { selectPredictors } from "../../src/stats/multiple/predictors";
import { densify } from "../../src/views/graphs/dense-points";
import { vectorTraces } from "../../src/views/graphs/plot-helpers";
import { newGraphOptions } from "../../src/views/graphs";
import { inlinePluginIsolation } from "../../scripts/inline-plugin-isolation";
import { startR } from "../../src/stats/webr";
import { runAnalysis } from "../../src/stats";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
}
const root = fileURLToPath(new URL("../../", import.meta.url));
const src = (p: string) => readFileSync(join(root, p), "utf8");

// ── §B controls: production correct on base (pass both ways) ────────────
{ // Low#9: old regex and new scanner share one span rule — equivalence.
  const cell = (inner: string) => `<table><tr><td>${inner}</td></tr></table>`;
  const oldStrip = (inner: string) => inner.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "").trim();
  const cases: [string, string][] = [
    ["<<script>script>", "script>"],
    ["<scr<b>ipt>", "ipt>"],
    ["<b>bold</b> text", "bold text"],
    ["a<b", "a<b"],
    ["<scr<script>ipt>alert", "ipt>alert"],
  ];
  for (const [inner, want] of cases) {
    const got = parseClipboardHTML(cell(inner), true);
    check(
      `B9 Low9 battery ${JSON.stringify(inner)} -> ${JSON.stringify(want)} (old regex agrees)`,
      JSON.stringify(got) === JSON.stringify([[want]]) && oldStrip(inner) === want,
      `got=${JSON.stringify(got)} old=${JSON.stringify(oldStrip(inner))}`,
    );
  }
}
{ // Low#14/#15: remote message is exactly the bare message; parsed hosts.
  const report = buildErrorReport("boom", "Mozilla/5.0 TestAgent | https://example.com/private-doc");
  check("B15 Low15 remote-bound message is exactly \"boom\" (no scheme-less leak)", report.message === "boom", JSON.stringify(report.message));
  check("B15b Low15 extended field keeps the detail locally", !!report.extended?.includes("example.com/private-doc"));
  check(
    "B14 Low14 parsed hostname sees through userinfo both ways",
    new URL("https://example.com:pw@evil.com/private-doc").hostname === "evil.com" &&
      new URL("https://user:pw@example.com/private-doc").hostname === "example.com",
  );
}
{ // Low#13: [package]-scoped Cargo version tracks package.json.
  const pkg = JSON.parse(src("package.json")) as { version: string };
  const cargo = src("src-tauri/Cargo.toml");
  const pkgSection = cargo.split("[package]")[1]?.split(/\n\[/)[0] ?? "";
  check(
    "B13 Low13 scoped [package] version == package.json version",
    pkgSection.split("\n").some((l) => l.trim() === `version = "${pkg.version}"`),
  );
}
{ // Low#12: source guard in the checks.ts bundled-repo server.
  const checks = src("tests/checks.ts");
  const repoAt = checks.indexOf("const REPO_DIR");
  const serverSlice = checks.slice(repoAt, repoAt + 1200);
  check(
    "B12 Low12 repo server confines to REPO_DIR with 404 (source control)",
    serverSlice.includes("file.startsWith(REPO_DIR)") && serverSlice.includes("res.writeHead(404)"),
  );
}
{ // Low#16: parse the original documents; count script elements.
  const scriptTexts = (html: string): string[] => {
    const out: string[] = [];
    const walk = (n: unknown) => {
      const node = n as { tagName?: string; childNodes?: { value?: string }[] };
      if (node.tagName === "script") out.push((node.childNodes ?? []).map((c) => c.value ?? "").join(""));
      for (const c of node.childNodes ?? []) walk(c as never);
    };
    walk(parse(html) as never);
    return out;
  };
  const html = src("public/plugin-isolation.html");
  const js = src("public/plugin-isolation.js");
  const inlined = inlinePluginIsolation(html, js);
  check("B16 Low16 template holds exactly one (external) script element", scriptTexts(html).length === 1);
  const inlineScripts = scriptTexts(inlined);
  check(
    "B16b Low16 inlined document holds exactly the bootstrap bytes",
    inlineScripts.length === 1 && inlineScripts[0] === js,
  );
}
{ // Low#21: every exporter hands withoutDenseNote(layout) to the renderer.
  const files: [string, string][] = [
    ["src/views/graphs/graph-export.ts", "layout: withoutDenseNote(layout)"],
    ["src/views/figures/figure-export.ts", "layout: withoutDenseNote(layout)"],
    ["src/store/mcp-export.ts", "layout: withoutDenseNote(layout)"],
    ["src/views/graphs/script-graph-export.ts", "layout: withoutDenseNote(mergedLayout)"],
  ];
  for (const [f, needle] of files) check(`B21 Low21 ${f} binds stripped layout`, src(f).includes(needle));
}
{ // Low#22: backupWrite slice binds raw bytes + all three headers.
  const bridge = src("src/native.ts");
  const slice = bridge.slice(bridge.indexOf("export const backupWrite"), bridge.indexOf("/** The backups on disk"));
  check(
    "B22 Low22 backupWrite sends raw bytes with identity/display_name/source_path headers together",
    slice.includes('invoke<BackupEntry>("backup_write", bytes') &&
      slice.includes("identity: encodeURIComponent(identity)") &&
      slice.includes("display_name: encodeURIComponent(displayName)") &&
      slice.includes('source_path: encodeURIComponent(sourcePath ?? "")') &&
      !slice.includes('display_name: ""'),
  );
}
{ // Low#23: one parsed MEAN(A), shared memo -> one values() call.
  const parsed = parseFormula("MEAN(A)");
  check("B23a Low23 MEAN(A) parses", !("error" in parsed));
  if (!("error" in parsed)) {
    const A: (number | null)[] = [2, 4, 9, null, null];
    let calls = 0;
    const ctx = (row: number, memo: ReturnType<typeof createBroadcastMemo> | undefined) => ({
      value: () => A[row] ?? null,
      values: () => {
        calls++;
        return A.filter((v): v is number => v != null);
      },
      valueAt: (_n: string, r: number) => A[r] ?? null,
      rawTextAt: (_n: string, r: number) => (A[r] == null ? null : String(A[r])),
      rowCount: A.length,
      row,
      ...(memo ? { broadcast: memo } : {}),
    });
    const memo = createBroadcastMemo();
    const shared = [0, 1, 2].map((r) => evaluateFormula(parsed.ast, ctx(r, memo)));
    const sharedCalls = calls;
    calls = 0;
    const solo = [0, 1, 2].map((r) => evaluateFormula(parsed.ast, ctx(r, undefined)));
    check(
      "B23 Low23 shared memo computes aggregate once (1 values call vs 3-row control)",
      JSON.stringify(shared) === "[5,5,5]" && sharedCalls === 1 && JSON.stringify(solo) === "[5,5,5]" && calls === 3,
      `sharedCalls=${sharedCalls} soloCalls=${calls}`,
    );
  }
}
{ // Low#24 (source): production paint always carries a defined marker size.
  const helpers = src("src/views/graphs/plot-helpers.ts");
  check(
    "B24 Low24 paint sets marker size from pointSize (source control)",
    helpers.includes("size: own?.size ?? options.pointSize") && helpers.includes("size: options.pointSize"),
  );
}
{ // Low#62/#63/#64 (source controls — behavioural halves are Atlas pin text).
  const dispatch = src("src/store/mcp-dispatch-analyses.ts");
  check("B62 Low62 executor creates via deps.createAnalysis (store action inserts the node)", dispatch.includes("deps.createAnalysis ??"));
  const store = src("src/store/use-project-store.tsx");
  check("B62b Low62 store createAnalysis dispatch-creates an analysis node", store.includes('type: "create"') && store.includes("genId(\"analysis\")"));
  const hostView = src("src/plugins/plugin-host-view.tsx");
  const dispatchSlice = hostView.slice(hostView.indexOf("const dispatch: PluginDispatchFn"), hostView.indexOf("executeJob(job, jobDeps)"));
  check(
    "B63 Low63 production dispatch binds the live store getState into JobDeps",
    hostView.includes("const getState = store.get;") && dispatchSlice.includes("getState,") && dispatchSlice.includes("project_id: getState().filePath"),
  );
  const isoView = src("src/plugins/isolation-view.tsx");
  const handlerAt = isoView.indexOf("const onMessage");
  const guardAt = isoView.indexOf("event.source !== frame.contentWindow");
  const callAt = isoView.indexOf("interceptPluginCall(sessionRef.current");
  check(
    "B64 Low64 registered listener provenance-guards before dispatch (source control)",
    handlerAt >= 0 && guardAt > handlerAt && callAt > guardAt && isoView.includes('window.addEventListener("message", onMessage)'),
  );
}
{ // Low#95–#98: restore production slices (exact, bound assertions).
  const doc = src("src/store/use-document.ts");
  check("B95 Low95 applyProjectText preserves allowEmpty:false via ?? (not ||)", doc.includes("allowEmpty: target.allowEmpty ?? true"));
  const applyAt = doc.indexOf("const applyProjectText");
  const apply = doc.slice(applyAt, doc.indexOf("const openInNewTab", applyAt));
  const errAt = apply.indexOf('if ("error" in parsed)');
  const failAt = apply.indexOf('return { status: "failed" }');
  const loadAt = apply.indexOf("loadProject(");
  check(
    "B95b Low95 parse-error branch returns failed before loadProject",
    errAt >= 0 && failAt > errAt && loadAt > failAt,
    `err=${errAt} fail=${failAt} load=${loadAt}`,
  );
  const restoreAt = doc.indexOf("const resolveBackupRecovery");
  const restore = doc.slice(restoreAt, doc.indexOf("const saveTemplate", restoreAt));
  const catchSlice = restore.slice(restore.indexOf("fatal: true"), restore.indexOf("let backupSchemaVersion"));
  check(
    "B96 Low96 read/decode catch alerts Couldn't Restore Backup before deleting",
    catchSlice.includes("native.alert") && catchSlice.includes("Couldn't Restore Backup") &&
      catchSlice.indexOf("native.alert") < catchSlice.indexOf("backupDelete"),
  );
  const guardAt = restore.indexOf("backupVersionNumber > 1");
  const guardSlice = restore.slice(guardAt, restore.indexOf("applyProjectText(", guardAt));
  check(
    "B97 Low97 refusal guard is exactly > 1 (not > 1000) and never deletes the backup",
    /backupVersionNumber > 1(?![0-9])/.test(restore) && !guardSlice.includes("backupDelete") && guardSlice.includes("return;"),
  );
  check(
    "B98 Low98 numeric-string schemaVersion coerces via Number(...) in the string branch",
    /typeof backupSchemaVersion === "string"\s*\?\s*Number\(backupSchemaVersion\)/.test(restore),
  );
}
{ // Low#103: carrier excluded selection finds whole visible markers.
  const n = 60_000;
  const x = Array.from({ length: n }, (_, i) => i);
  const y = x.map((i) => i % 97);
  const err = x.map((i) => (i % 13) + 0.5);
  const errMinus = x.map((i) => (i % 7) + 0.25);
  const fig = densify(
    {
      data: [{
        type: "scatter", mode: "lines+markers", name: "S", x, y,
        marker: { color: "#000000", size: 5, symbol: "circle" },
        line: { color: "#000000", width: 1 },
        error_y: { type: "data", array: err, arrayminus: errMinus, symmetric: false, color: "#ff0000", thickness: 1, width: 0 },
      }],
      layout: {},
    } as never,
    newGraphOptions("xy-scatter"),
  );
  const exported = vectorTraces(fig.data) as { mode?: string; x: number[]; y: number[]; error_y?: { array: number[]; arrayminus?: number[] } }[];
  const line = exported.find((t) => t.mode === "lines");
  const carrier = exported.find((t) => t.error_y);
  const points = exported.find((t) => t.mode === "markers" && !t.error_y);
  const eq = (a: number[] | undefined, b: number[]) => !!a && a.length === b.length && a.every((v, i) => v === b[i]);
  check(
    "B103 Low103 line+carrier+visible markers all whole at export (y included)",
    eq(line?.x, x) && eq(line?.y, y) && eq(carrier?.x, x) && eq(carrier?.y, y) &&
      eq(carrier?.error_y?.array, err) && eq(carrier?.error_y?.arrayminus, errMinus) &&
      eq(points?.x, x) && eq(points?.y, y),
  );
}
{ // Low#110: closed-form MM inverse is finite and far right.
  const closed = invertModel("michaelis-menten", [
    { term: "Vmax", estimate: 100, stdError: null, t: null, p: null },
    { term: "Km", estimate: 99.5, stdError: null, t: null, p: null },
  ] as never, 96);
  check("B110 Low110 closed-form inverse finite (2388)", closed != null && Number.isFinite(closed) && closed > 1000, String(closed));
}
{ // Low#146: normalized site copy; both forbidden claims absent.
  const norm = (t: string) => t.replace(/\s+/g, " ");
  const readme = norm(src("site/README.md"));
  const stats = norm(src("site/stats.html"));
  check(
    "B146 Low146 site copy forbids both claims under whitespace normalization",
    !readme.includes("no external image") && readme.includes("AlternativeTo badge") &&
      !stats.includes("Each metric counts participating installs") &&
      !stats.includes("Release traffic and active installs") && stats.includes("no install counts are shown yet"),
  );
}
{ // Low#187: Template warning names the loss and the exact size.
  const text = src("tests/testdata/column.pzfx");
  const imported = parsePzfx(text);
  const msg = imported.issues[0]?.message ?? "";
  const sizeMatch = /\((\d+) characters\)/.exec(msg);
  const rawLen = /<Template[^>]*>([\s\S]*?)<\/Template>/.exec(text)?.[1].trim().length;
  check(
    "B187 Low187 warning states loss + exact Template character count",
    imported.issues.length === 1 && msg.includes("they were not transferred") &&
      sizeMatch != null && Number(sizeMatch[1]) === rawLen && rawLen != null && rawLen > 0,
    `msg=${msg.slice(0, 120)} rawLen=${rawLen}`,
  );
}
{ // Low#255: pooled Sex[Male] dummy values exact.
  const mv = {
    columns: ["Title", "Y", "Group", "Sex", "ID", "Site"],
    rows: [
      ["1", "12", "1", "Female", "S001", "X"], ["2", "15", "2", "Male", "S002", "Y"],
      ["3", "11", "1", "female", "S003", "X"], ["4", "18", "2", "Male", "S004", "Y"],
      ["5", "14", "1", "male", "S005", "X"], ["6", "17", "2", "Female", "S006", "Y"],
      ["7", "13", "1", "Male", "S007", "X"], ["8", "19", "2", "female", "S008", "Y"],
    ],
  };
  let data = setVariableType(refreshVariableTypes(mv as never), "Group", "categorical");
  data = setVariableType(data, "ID", "label");
  data = setVariableType(data, "Site", "label");
  const def = selectPredictors(readTable(data as never).columns, { dependent: "Y" });
  const sex = def.design.find((d) => d.term === "Sex[Male]");
  check(
    "B255 Low255 Sex[Male] values are the pooled [0,1,0,1,1,0,1,0]",
    JSON.stringify(sex?.values) === "[0,1,0,1,1,0,1,0]",
    JSON.stringify(sex?.values),
  );
}

// ── §R R-boot controls (pass on base and head) ──────────────────────────
{
  let booted = false;
  try {
    await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));
    booted = true;
  } catch (e) {
    check("R0 webR boots for stats controls", false, (e as Error).message.slice(0, 200));
  }
  if (booted) {
    // Low#111: LogEC50 stays unflagged while Top is unstable.
    const xs = [-3, -2.5, -2, -1.5, -1];
    const ys = xs.map((x, i) => 100 / (1 + 10 ** (2 - x)) + [0.05, -0.04, 0.03, -0.02, 0.01][i]);
    const lecOut = await runAnalysis(
      "nonlinear-regression",
      { columns: ["Title", "X", "Y"], rows: xs.map((x, i) => [null, String(x), String(ys[i])]) } as never,
      { model: "sigmoidal-4pl-logx" } as never,
    );
    if ("error" in lecOut) {
      check("R111 Low111 toe-only 4PL coefficients", false, lecOut.error);
    } else {
      const lec = lecOut.coefficients?.find((c) => c.term === "LogEC50");
      const top = lecOut.coefficients?.find((c) => c.term === "Top");
      check(
        "R111 Low111 LogEC50 unflagged (unstable !== true), Top flagged",
        lec != null && lec.unstable !== true && top?.unstable === true && (lec.stdError ?? 0) > 1e15,
        `lec.unstable=${String(lec?.unstable)} top.unstable=${String(top?.unstable)}`,
      );
    }
    // Low#115: tiny sibling mean at its own scale (scaled comparison).
    const two = (a: string[], b: string[]): never =>
      ({
        columns: ["Title", "A", "B"],
        rows: Array.from({ length: Math.max(a.length, b.length) }, (_, i) => ["", a[i] ?? null, b[i] ?? null]),
      }) as never;
    const tinyOut = await runAnalysis("compare-two-groups", two(["1e308", "9e307"], ["1e-300", "2e-300"]),
      { paired: false, gaussian: true, equalVariance: true, tails: "two-sided" } as never);
    const tinyMean = "error" in tinyOut ? undefined : tinyOut.groups?.[1]?.mean;
    check(
      "R115 Low115 tiny mean is 1.5e-300 under scaled comparison (zero rejected)",
      tinyMean != null && Math.abs(tinyMean / 1e-300 - 1.5) < 1e-9,
      String(tinyMean),
    );
    // Low#124/#125: complete, finite post-hoc pair sets.
    const A = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], B = [3, 4, 5, 6], C = [8, 9, 10, 11, 12, 13];
    const table = {
      columns: ["Title", "A", "B", "C"],
      rows: Array.from({ length: 10 }, (_, i) => [`S${i + 1}`, String(A[i]), B[i] !== undefined ? String(B[i]) : "", C[i] !== undefined ? String(C[i]) : ""]),
    };
    const finitePairs = (out: Awaited<ReturnType<typeof runAnalysis>>) =>
      "error" in out ? null : (out.comparisons ?? []).map((c) => ({ pair: `${c.group1}-${c.group2}`, ok: c.p != null && Number.isFinite(c.p) && c.low != null && Number.isFinite(c.low) && c.high != null && Number.isFinite(c.high) }));
    const mean = (xs2: number[]) => xs2.reduce((s, x) => s + x, 0) / xs2.length;
    const sd = (xs2: number[]) => Math.sqrt(xs2.reduce((s, x) => s + (x - mean(xs2)) ** 2, 0) / (xs2.length - 1));
    const G = [["A", A], ["B", B], ["C", C]] as const;
    const summaryTable = {
      columns: ["Title", ...G.flatMap(([nm]) => [`${nm}:Mean`, `${nm}:SD`, `${nm}:N`])],
      groups: 3, replicates: 3, summary: "sd",
      rows: [[null, ...G.flatMap(([, xs2]) => [String(mean(xs2)), String(sd(xs2)), String(xs2.length)])]],
    };
    const sout = await runAnalysis("anova", summaryTable as never, { posthoc: "tukey" } as never);
    const sPairs = finitePairs(sout);
    check(
      "R124 Low124 summary Tukey pairs are exactly A-B/A-C/B-C, all finite",
      sPairs != null && JSON.stringify(sPairs.map((p) => p.pair).sort()) === JSON.stringify(["A-B", "A-C", "B-C"]) && sPairs.every((p) => p.ok),
      JSON.stringify(sPairs),
    );
    for (const [label, params, wantPairs] of [
      ["bonferroni", { posthoc: "bonferroni" }, ["A-B", "A-C", "B-C"]],
      ["sidak", { posthoc: "sidak" }, ["A-B", "A-C", "B-C"]],
      ["lsd", { posthoc: "lsd" }, ["A-B", "A-C", "B-C"]],
      ["dunnett", { posthoc: "dunnett", control: "A" }, ["B-A", "C-A"]],
    ] as const) {
      const out = await runAnalysis("anova", table as never, params as never);
      const pairs = finitePairs(out);
      check(
        `R125 Low125 ${label} has exactly ${wantPairs.join("/")} complete finite pairs`,
        pairs != null &&
          JSON.stringify(pairs.map((p) => p.pair).sort()) === JSON.stringify([...wantPairs].sort()) &&
          pairs.every((p) => p.ok),
        JSON.stringify(pairs),
      );
    }
  }
}

console.log(`\nplane21/c: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
