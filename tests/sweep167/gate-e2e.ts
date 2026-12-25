/// <reference types="node" />
// Sweep 167 lane C pins: gate/E2E hardening (11 bugs).
// Sweep 171 lane C adds pins beside the C1/C5/C10/C11 checks and
// behavioural mock-invoke pins for C3/C4 (source-text alone could
// not catch a mock that stopped behaving as pinned).
// Run: node --import tsx tests/sweep167/gate-e2e.ts
// Behavioural where the helper is pure/importable; source pins for
// the browser-side mock/config (precedent: sweep136/137 test-infra).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
// @ts-expect-error plain .mjs helper, no types
import { expandScript, fingerprintEnv, parseGateArgs, parseShard, pinNeeded } from "../../scripts/gate.mjs";
// @ts-expect-error plain .mjs helper, no types
import { coverageRawDir, safeCoverageRawDir } from "../../scripts/run-headless-e2e.mjs";
// @ts-expect-error plain .mjs helper, no types
import { baselineFloorsOk, canWriteBaseline, isValidSourceRef } from "../../scripts/coverage-report-lib.mjs";
// @ts-expect-error config module, .ts extension for tsx runtime
import { safeOutputDir } from "../../playwright.config.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
let failures = 0;
function check(name: string, cond: boolean, detail = ""): void {
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond || !detail ? "" : ` — ${detail}`}`);
  if (!cond) failures += 1;
}
const throws = (fn: () => unknown) => { try { fn(); return false; } catch { return true; } };

// C1 (Medium): coverage raw-dir traversal recursive delete.
check("raw dir default + per-port", coverageRawDir({}) === "coverage/raw" &&
  coverageRawDir({ TITER_E2E_PORT: "4187" }) === "coverage/raw-4187");
check("traversal port refused", throws(() => coverageRawDir({ TITER_E2E_PORT: "../../x" })));
check("non-numeric/out-of-range port refused",
  throws(() => coverageRawDir({ TITER_E2E_PORT: "abc" })) &&
  throws(() => coverageRawDir({ TITER_E2E_PORT: "80" })) &&
  throws(() => coverageRawDir({ TITER_E2E_PORT: "70000" })));
check("safe raw dirs accepted",
  safeCoverageRawDir("/repo", "coverage/raw") === "/repo/coverage/raw" &&
  safeCoverageRawDir("/repo", "coverage/raw-4187") === "/repo/coverage/raw-4187" &&
  safeCoverageRawDir("/repo", "/repo/coverage/raw") === "/repo/coverage/raw");
for (const bad of ["coverage/../src", "../raw", "/etc", "/repo", "/repo/coverage",
  "coverage/raw/../../src", "coverage/other", "src", "coverage/raw-abc", "."]) {
  check(`unsafe raw dir refused: ${bad}`, throws(() => safeCoverageRawDir("/repo", bad)));
}
const runner = read("scripts/run-headless-e2e.mjs");
check("runner validates before both deletes",
  (runner.match(/safeCoverageRawDir\(process\.cwd\(\), rawDir\)/g) ?? []).length >= 2 &&
  !runner.includes("rmSync(rawDir"));
// Sweep 171: TITER_E2E_OUTPUT_DIR traversal delete (Playwright
// startup cleanup) gets the safeCoverageRawDir shape guard.
check("safe output dirs accepted",
  safeOutputDir("/repo", "test-results") === "/repo/test-results" &&
  safeOutputDir("/repo", "test-results-4187") === "/repo/test-results-4187" &&
  safeOutputDir("/repo", "/repo/test-results") === "/repo/test-results");
for (const bad of ["../x", "/etc", "test-results/../src", "src",
  "test-results-abc", ".", "/repo"]) {
  check(`unsafe output dir refused: ${bad}`, throws(() => safeOutputDir("/repo", bad)));
}
check("output dir symlink refused + config uses the guard",
  read("playwright.config.ts").includes("isSymbolicLink") &&
  read("playwright.config.ts").includes("safeOutputDir(process.cwd()"));
// Sweep 171: leading-zero port normalizes to the default lane.
check("leading-zero port normalized",
  coverageRawDir({ TITER_E2E_PORT: "04178" }) === "coverage/raw" &&
  coverageRawDir({ TITER_E2E_PORT: "04187" }) === "coverage/raw-4187");
check("coverage-raw cap walk does not follow symlinks",
  read("tests/ui/coverage-raw.ts").includes("lstatSync"));

// C2 (Medium): local gate must not PASS a test.only subset.
check("forbidOnly unconditional", /forbidOnly:\s*true/.test(read("playwright.config.ts")) &&
  !read("playwright.config.ts").includes("forbidOnly: !!process.env.CI"));

// C3 (Medium): mock open_projects masks gone-file.
const mock = read("tests/ui/tauri-internals-mock.ts");
check("open_projects rejects gone, opens nothing first",
  mock.includes('throw { kind: "gone", path: gone }') &&
  mock.indexOf('kind: "gone"') < mock.indexOf('emitEvent("open-in-tab"'));

// C4 (Medium): mock byte-read shape/containment/decode vs shell.
check("byte reads return base64, not number[]",
  mock.includes("return bytesToBase64(bytes)") && !mock.includes("return Array.from(bytes)"));
check("image containment mirrored",
  mock.includes("approvedAbsolute") && mock.includes("outside the project folder"));
check("strict text + prism-template + not-UTF-8 mirrored",
  mock.includes("prism-template:") && mock.includes("not UTF-8:") &&
  (mock.match(/ignoreBOM: true/g) ?? []).length === 2);
check("data decode fallback mirrored",
  mock.includes("decodeDataBytes") && mock.includes('"windows-1252"') &&
  mock.includes('"utf-16le"'));
check("read caps mirrored", mock.includes("MAX_PROJECT_READ_BYTES = 512") &&
  mock.includes("too large to read"));
check("image containment checked before the cap",
  mock.indexOf('command === "read_image_bytes"') < mock.indexOf("bytes.length > cap"));
check("project lookup by normalized path",
  mock.includes("normalizePath(k) === normalizePath(projectPath)"));
check("extension semantics mirrored (dotfile/noext)",
  mock.includes("function extensionOf"));
check("numeric fixture no longer double-converts base64",
  !read("tests/ui/headless-numeric-fixture.tsx").includes("Uint8Array.from(arr)"));

// Sweep 171: C3/C4 behavioural pins — invoke the mock for real
// (fake window so it installs __TAURI_INTERNALS__ in node) instead
// of only matching its source text.
{
  const fakeWindow: Record<string, unknown> = {};
  (globalThis as { window?: unknown }).window = fakeWindow;
  await import("../ui/tauri-internals-mock" as string);
  const internals = fakeWindow.__TAURI_INTERNALS__ as {
    invoke: (command: string, args?: unknown) => Promise<unknown>;
    transformCallback: (cb: (e: unknown) => void) => number;
  };
  const e2e = fakeWindow.__TITER_E2E__ as {
    setFileBytes: (path: string, bytes: number[]) => void;
    reset: () => void;
  };
  const invoke = internals.invoke;
  const rejection = async (fn: () => Promise<unknown>): Promise<unknown> => {
    try { await fn(); return null; } catch (e) { return e; }
  };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  e2e.reset();
  e2e.setFileBytes("/proj/a.hlx", [123, 125]);
  e2e.setFileBytes("/proj/img.png", [137, 80]);
  e2e.setFileBytes("/else/img.png", [137, 80]);
  e2e.setFileBytes("/proj/d.csv", [104, 105]);
  const doubleBom = [0xef, 0xbb, 0xbf, 0xef, 0xbb, 0xbf, 120];
  e2e.setFileBytes("/proj/bom.csv", doubleBom);
  e2e.setFileBytes("/proj/bom.hlx", doubleBom);
  e2e.setFileBytes("/proj/bad.hlx", [0xc3, 0x28]);
  const events: unknown[] = [];
  const handler = internals.transformCallback((e) => events.push(e));
  await invoke("plugin:event|listen", { event: "open-in-tab", handler });
  const gone = await rejection(() =>
    invoke("open_projects", { paths: ["/proj/a.hlx", "/proj/gone.hlx"] })) as
    { kind?: string; path?: string } | null;
  await tick();
  check("behavioural: open_projects gone rejects, opens nothing",
    gone?.kind === "gone" && gone?.path === "/proj/gone.hlx" && events.length === 0);
  await invoke("open_projects", { paths: ["/proj/a.hlx"] });
  await tick();
  check("behavioural: seeded open_projects emits open-in-tab", events.length === 1);
  check("behavioural: byte reads return base64",
    await invoke("read_data_bytes", { path: "/proj/d.csv" }) === "aGk=");
  check("behavioural: image inside project (normalized projectPath) reads",
    typeof await invoke("read_image_bytes",
      { path: "/proj/img.png", projectPath: "/proj/sub/../a.hlx", approvedAbsolute: false }) === "string");
  const outside = await rejection(() => invoke("read_image_bytes",
    { path: "/else/img.png", projectPath: "/proj/a.hlx", approvedAbsolute: false }));
  check("behavioural: image outside project refused",
    outside instanceof Error && outside.message.includes("outside the project folder"));
  check("behavioural: double BOM keeps second BOM (data + strict)",
    await invoke("read_data_text", { path: "/proj/bom.csv" }) === "\uFEFFx" &&
    await invoke("read_text", { path: "/proj/bom.hlx" }) === "\uFEFFx");
  const notUtf8 = await rejection(() => invoke("read_text", { path: "/proj/bad.hlx" }));
  check("behavioural: strict text refuses non-UTF-8 by name",
    notUtf8 instanceof Error && notUtf8.message.startsWith("not UTF-8:"));
  const wrongExt = await rejection(() => invoke("read_text", { path: "/proj/d.csv" }));
  check("behavioural: per-command extension allowlist refuses",
    wrongExt instanceof Error && wrongExt.message.includes("can't access"));
  (globalThis as { window?: unknown }).window = undefined;
}

// C5 (Low-Med): ratchet PASSed with missing floors.
check("baseline floors required",
  baselineFloorsOk({ ts: { servedLinePct: 50, overallLinePct: 40 } }) &&
  !baselineFloorsOk({}) && !baselineFloorsOk({ ts: { servedLinePct: 50 } }) &&
  !baselineFloorsOk({ ts: { servedLinePct: "50", overallLinePct: 40 } }) &&
  !baselineFloorsOk(null));
check("baseline floors bounded to (0, 100]",
  baselineFloorsOk({ ts: { servedLinePct: 100, overallLinePct: 100 } }) &&
  !baselineFloorsOk({ ts: { servedLinePct: -1, overallLinePct: 40 } }) &&
  !baselineFloorsOk({ ts: { servedLinePct: 0, overallLinePct: 40 } }) &&
  !baselineFloorsOk({ ts: { servedLinePct: 101, overallLinePct: 40 } }) &&
  !baselineFloorsOk({ ts: { servedLinePct: 50, overallLinePct: 101 } }));
check("coverage --check + --update-baseline combo refused",
  read("scripts/coverage-report.mjs").includes("check && update") &&
  read("scripts/coverage-report.mjs").includes("mutually exclusive"));
check("report fails loud on missing floors",
  read("scripts/coverage-report.mjs").includes("baselineFloorsOk(baseline)"));
// Sweep 173 D12: --update-baseline refuses a floor --check rejects.
check("update-baseline refuses floor 0 / non-finite",
  canWriteBaseline({ servedLinePct: 50, overallLinePct: 40 }) &&
  !canWriteBaseline({ servedLinePct: 0, overallLinePct: 40 }) &&
  !canWriteBaseline({ servedLinePct: 50, overallLinePct: 0 }) &&
  !canWriteBaseline({ servedLinePct: Number.NaN, overallLinePct: 40 }) &&
  read("scripts/coverage-report.mjs").includes("canWriteBaseline(current.ts)"));

// C6 (Low-Med): sourceRef traversal / malformed raw.
check("sourceRef shape enforced",
  isValidSourceRef("a".repeat(32)) && isValidSourceRef("0123456789abcdef".repeat(2)) &&
  !isValidSourceRef("../../etc/passwd") && !isValidSourceRef("a".repeat(31)) &&
  !isValidSourceRef("g".repeat(32)) && !isValidSourceRef(null));
check("report guards malformed raw + duplicate flags",
  read("scripts/coverage-report.mjs").includes("is not an entry array") &&
  read("scripts/coverage-report.mjs").includes("duplicate argument"));

// C7 (Low-Med): fixture coverage failure silently subset/masked.
const fixtures = read("tests/ui/fixtures.ts");
check("coverage errors collected and asserted",
  fixtures.includes("coverageErrors") &&
  fixtures.includes("coverage collection must not silently subset") &&
  !fixtures.includes("startJSCoverage({ resetOnNavigation: false }).catch(() => {})"));

// C8 (Low): fingerprint env allowlist missed new TITER_* vars.
check("fingerprint binds all TITER_* env",
  fingerprintEnv({ TITER_NEW_SKIP: "1", UNRELATED: "x" }).TITER_NEW_SKIP === "1" &&
  fingerprintEnv({ TITER_NEW_SKIP: "1", UNRELATED: "x" }).UNRELATED === undefined);

// C9 (Low): expandScript diamond threw as cycle.
check("diamond script expands, leaves deduped",
  JSON.stringify(expandScript(
    { test: "npm run a && npm run b", a: "npm run c", b: "npm run c", c: "node x.ts" },
    "test")) === JSON.stringify(["node x.ts"]));
check("true cycle still throws",
  throws(() => expandScript({ a: "npm run b", b: "npm run a" }, "a")));

// C10 (Low): unbounded jobs/workers/shard, flag-shaped specs,
// scoped-gate --list swallowing legs.
const gateThrows = (args: string[]) => throws(() => parseGateArgs(args, 8));
check("jobs/workers ceiling", gateThrows(["--jobs", "400"]) && gateThrows(["--workers", "65"]) &&
  !gateThrows(["--jobs", "64"]));
check("shard ceiling", throws(() => parseShard("1/400")));
check("flag-shaped/duplicate/non-spec specs refused",
  gateThrows(["--specs", "--grep=x.spec.ts"]) &&
  gateThrows(["--specs", "tests/ui/a.spec.ts,tests/ui/a.spec.ts"]) &&
  gateThrows(["--specs", "tests/ui/a.ts"]) &&
  gateThrows(["--specs", "../a.spec.ts"]) &&
  !gateThrows(["--specs", "tests/ui/a.spec.ts,tests/ui/b.spec.ts"]));
check("scoped-gate empty invocation refused",
  read("scripts/scoped-gate.mjs").includes("no gate leg requested") &&
  !read("scripts/scoped-gate.mjs").includes("if (!requested.length ||"));
check("scoped-gate --list alone only",
  read("scripts/scoped-gate.mjs").includes('requested.length === 1 && requested[0] === "--list"'));

// C11 (Low): pinNeeded missed workflow/toolchain/e2e diffs.
for (const f of [".github/workflows/ci.yml", "e2e/mcp/suite.py", ".npmrc",
  ".nvmrc", ".node-version", "Dockerfile", "Makefile",
  "engine.html", "eslint.config.mjs", ".prettierrc.json", ".gitattributes"]) {
  check(`pin-on-base needed for ${f}`, pinNeeded([f]).needed);
}
check("docs-only still skips", !pinNeeded(["docs/gate.md"]).needed);

// Wiring: this suite runs in npm test.
const pkg = JSON.parse(read("package.json"));
check("test:sweep167 wired into npm test",
  pkg.scripts["test:sweep167"] === "node --import tsx tests/sweep167/gate-e2e.ts" &&
  pkg.scripts.test.includes("npm run test:sweep167"));

if (failures) { console.log(`${failures} sweep167 gate-e2e checks FAILED`); process.exit(1); }
console.log("sweep167 gate-e2e checks passed");
