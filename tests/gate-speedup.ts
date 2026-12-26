/// <reference types="node" />
// Gate-speedup pins (Dec 22): scripts/gate.mjs pure helpers.
// Run: node --import tsx tests/gate-speedup.ts
//
// Pins: npm-test chain expansion reaches every leaf exactly once and
// matches the scoped-gate leg count floor; pin-on-base classification
// (docs/pin-only diffs skip, behavior diffs need it); lockfile hash
// stability; ONE ui/E2E run per mode — targeted per change, full
// plain at release, full+coverage+ratchet nightly/RC only — with
// mode/shard-specific receipts; whole-suite ratchet classification;
// coverage raw dedupe + cap + cleanup; sweep 163 gate/coverage
// hardening (C1-C11) pinned behaviourally where feasible.
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
// @ts-expect-error plain .mjs helper, no types
import { expandScript, failingSuitesSummary, fingerprintEnv, gateFingerprint, leafArgv, legReceiptReusable, lockHash, parseGateArgs, parseShard, pinNeeded, receiptValid, RECEIPT_STATUS_ARGS, setupStampValid, uiArgv, uiLegName } from "../scripts/gate.mjs";
// @ts-expect-error plain .mjs helper, no types
import { coverageEnv, coverageRawDir, isWholeSuite, shouldDeleteRaw } from "../scripts/run-headless-e2e.mjs";
// @ts-expect-error plain .mjs helper, no types
import { canUpdateBaseline, resolveRawDir, unresolvedSrcEntries } from "../scripts/coverage-report-lib.mjs";
import { dedupeEntries, rawCapBytes, writeCoverageRaw } from "./ui/coverage-raw";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let failures = 0;
function check(name: string, cond: boolean, detail = ""): void {
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond || !detail ? "" : ` — ${detail}`}`);
  if (!cond) failures += 1;
}

const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const leaves = expandScript(pkg.scripts, "test") as string[];
check("npm test expands to >300 leaves", leaves.length > 300, `${leaves.length}`);
check("every leaf is a plain argv command", leaves.every((l) => leafArgv(l).length >= 2 && !/["'|&;<>$]/.test(l)));
check("checks.ts leaf present", leaves.includes("node --import tsx tests/checks.ts"));
check("converter leaf present", leaves.some((l) => l.includes("converter")));
check("no npm-run leaves remain", leaves.every((l) => !l.startsWith("npm run ")));
// C9: exactly-once is asserted, not just claimed (plane9/gate-surface dup).
check("every leaf exactly once", new Set(leaves).size === leaves.length,
  leaves.filter((l, i) => leaves.indexOf(l) !== i).join(","));
check("gate-surface leaf once", leaves.filter((l) => l.includes("plane9/gate-surface")).length === 1);
check("gate script wired", pkg.scripts.gate === "node scripts/gate.mjs");
check("this suite wired into npm test", leaves.includes("node --import tsx tests/gate-speedup.ts"));

check("docs-only diff skips pin-on-base", !pinNeeded(["docs/gate.md", "README.md"]).needed);
check("pin/test-only diff skips pin-on-base", !pinNeeded(["tests/gate-speedup.ts", "tests/plane37/a.ts"]).needed);
check("src diff needs pin-on-base", pinNeeded(["src/lib/prism.ts"]).needed);
check("rust diff needs pin-on-base", pinNeeded(["src-tauri/src/lib.rs"]).needed);
check("gate script diff needs pin-on-base", pinNeeded(["scripts/gate.mjs"]).needed);
check("lockfile diff needs pin-on-base", pinNeeded(["package-lock.json"]).needed);
check("empty diff skips pin-on-base", !pinNeeded([]).needed);
// C5: behavior set covers entry/public/converter/toolchain/cargo config.
for (const f of ["index.html", "public/plugin-isolation.js", "converter/package.json",
  "converter/package-lock.json", "rust-toolchain.toml", ".cargo/config.toml"]) {
  check(`pin-on-base needed for ${f}`, pinNeeded([f]).needed);
}

check("lockHash stable", lockHash("abc") === lockHash("abc") && lockHash("abc") !== lockHash("abd"));

// C2/C10 behavioural, not source strings: untracked files dirty the
// receipt tree; ui argv carries fully-parallel.
check("receipts count untracked files", RECEIPT_STATUS_ARGS.includes("--untracked-files=all"));
check("ui leg fully-parallel", (uiArgv({ mode: "release", workers: 2 }) as string[]).includes("--fully-parallel"));
check("setup stamp needs installed lock + sentinels",
  setupStampValid({ stamp: "h\n", hash: "h", hasInstalledLock: true, hasSentinels: true }) &&
  !setupStampValid({ stamp: "h", hash: "h", hasInstalledLock: true, hasSentinels: false }) &&
  !setupStampValid({ stamp: "old", hash: "h", hasInstalledLock: true, hasSentinels: true }));
check("release/coverage gate scripts wired",
  pkg.scripts["gate:release"] === "node scripts/gate.mjs --release" &&
  pkg.scripts["gate:coverage"] === "node scripts/gate.mjs --coverage");

// Exactly one ui/E2E run per mode; coverage only in coverage mode.
const targeted = uiArgv({ mode: "targeted", specs: ["tests/ui/a.spec.ts"], workers: 4 }) as string[];
check("targeted ui runs only named specs, no coverage",
  targeted.includes("tests/ui/a.spec.ts") && !targeted.includes("--coverage"));
let targetedThrew = false;
try { uiArgv({ mode: "targeted", specs: [], workers: 4 }); } catch { targetedThrew = true; }
check("targeted ui without specs fails loud", targetedThrew);
const release = uiArgv({ mode: "release", workers: 4 }) as string[];
check("release ui is full suite plain (no coverage)",
  release.includes("--all") && !release.includes("--coverage") &&
  release.filter((a) => a.endsWith(".spec.ts")).length === 0);
const coverage = uiArgv({ mode: "coverage", workers: 4, shard: parseShard("2/2") }) as string[];
check("coverage ui is full suite + coverage + shard",
  coverage.includes("--all") && coverage.includes("--coverage") && coverage.includes("--shard=2/2"));
check("sharded coverage keeps raw for merge", coverage.includes("--keep-raw"));
// Flake hardening: full-suite modes retry once (flaky is reported,
// not hidden); targeted per-change runs stay strict.
check("release/coverage retry once, targeted strict",
  release.join(" ").includes("--retries 1") &&
  coverage.join(" ").includes("--retries 1") &&
  !targeted.includes("--retries"));
check("parseShard rejects junk", (() => { try { parseShard("3/2"); return false; } catch { return true; } })());
check("parseShard null passthrough", parseShard(null) === null);

// Receipts never cross modes or shards.
const names = new Set([
  uiLegName({ mode: "targeted", specs: ["tests/ui/a.spec.ts"] }),
  uiLegName({ mode: "targeted", specs: ["tests/ui/b.spec.ts"] }),
  uiLegName({ mode: "release" }),
  uiLegName({ mode: "coverage" }),
  uiLegName({ mode: "release", shard: parseShard("1/2") }),
  uiLegName({ mode: "release", shard: parseShard("2/2") }),
]);
check("ui receipt names distinct per mode/shard/specs", names.size === 6, [...names].join(","));

// Ratchet classification: scheduling flags keep whole-suite, filters don't.
check("workers/fully-parallel still whole suite (ratchet runs)",
  isWholeSuite(["--workers", "4", "--fully-parallel"]));
check("shard is not whole suite", !isWholeSuite(["--shard=1/2"]));
check("grep is not whole suite", !isWholeSuite(["--grep", "x"]));
check("spec path is not whole suite", !isWholeSuite(["tests/ui/a.spec.ts"]));
check("unknown flag is not whole suite", !isWholeSuite(["--bogus"]));

// Coverage raw: sources deduped once, cap fails loud via marker.
const bigSource = "x".repeat(100_000);
const { slim, blobs } = dedupeEntries([
  { url: "http://x/src/a.ts", source: bigSource, functions: [] },
  { url: "http://x/src/a.ts", source: bigSource, functions: [] },
]);
check("dedupe stores identical source once", blobs.size === 1 && slim.every((s) => !("source" in s)));
check("raw cap default 2 GiB", rawCapBytes({} as NodeJS.ProcessEnv) === 2048 * 1024 * 1024);
const rawTmp = mkdtempSync(join(tmpdir(), "titer-covraw-"));
try {
  const entry = [{ url: "http://x/src/a.ts", source: bigSource, functions: [] }];
  writeCoverageRaw(entry, rawTmp, 10_000_000);
  writeCoverageRaw(entry, rawTmp, 10_000_000);
  const sourceFiles = readdirSync(join(rawTmp, "sources"));
  check("second test reuses source blob", sourceFiles.length === 1, sourceFiles.join(","));
  check("no cap marker under cap", !existsSync(join(rawTmp, "CAP_EXCEEDED")));
  const capTmp = mkdtempSync(join(tmpdir(), "titer-covcap-"));
  writeCoverageRaw(entry, capTmp, 1000);
  check("cap exceeded leaves CAP_EXCEEDED marker", existsSync(join(capTmp, "CAP_EXCEEDED")));
  rmSync(capTmp, { recursive: true, force: true });
} finally {
  rmSync(rawTmp, { recursive: true, force: true });
}
// C1: raw deleted only on whole-suite suite+report success.
const del = (o: object) => shouldDeleteRaw({ coverage: true, wholeSuite: true, keepRaw: false, suiteCode: 0, reportCode: 0, ...o });
check("whole-suite success deletes raw", del({}));
check("shard/subset keeps raw", !del({ wholeSuite: false }));
check("suite fail + report pass keeps raw", !del({ suiteCode: 1 }));
check("report fail keeps raw", !del({ reportCode: 1 }));
check("--keep-raw retains", !del({ keepRaw: true }));
// C6: leaked TITER_COVERAGE cannot leak into a plain run.
check("plain env forces TITER_COVERAGE=0", coverageEnv({ TITER_COVERAGE: "1" }, false).TITER_COVERAGE === "0");
check("coverage env forces TITER_COVERAGE=1", coverageEnv({ TITER_COVERAGE: "0" }, true).TITER_COVERAGE === "1");
// C7: absolute raw-dir, unresolved blobs, baseline attestation.
check("absolute --raw-dir preserved", resolveRawDir("/repo", "/merged/raw") === "/merged/raw");
check("relative --raw-dir resolves under root", resolveRawDir("/repo", "merged") === "/repo/merged");
check("update-baseline needs whole-suite attestation",
  !canUpdateBaseline({ update: true, wholeSuite: false }) &&
  canUpdateBaseline({ update: true, wholeSuite: true }) &&
  canUpdateBaseline({ update: false, wholeSuite: false }));
check("unresolved /src/ sourceRef detected",
  unresolvedSrcEntries(
    [{ url: "http://x/src/a.ts", sourceRef: "missing" }, { url: "http://x/src/b.ts", source: "x" },
     { url: "http://x/node_modules/y.js", sourceRef: "missing" }],
    (e: { source?: string }) => e.source ?? null).length === 1);
const macGate = readFileSync(join(ROOT, "scripts/mac-gate.sh"), "utf8");
check("mac-gate ui shard/skip wired", macGate.includes("TITER_UI_SHARD") && macGate.includes("TITER_SKIP_UI"));

// C3: fingerprint moves with toolchain/env; empty/corrupt receipts miss.
const fpBase = { head: "h", rustc: "rustc 1", env: fingerprintEnv({ CI: "1", UNRELATED: "x" }) };
check("fingerprint ignores unrelated env", !("UNRELATED" in fpBase.env) && fpBase.env.CI === "1");
check("fingerprint changes with rustc", gateFingerprint(fpBase) !== gateFingerprint({ ...fpBase, rustc: "rustc 2" }));
check("fingerprint changes with RUSTFLAGS",
  gateFingerprint(fpBase) !== gateFingerprint({ ...fpBase, env: fingerprintEnv({ CI: "1", RUSTFLAGS: "-C x" }) }));
const fp = gateFingerprint(fpBase) as string;
check("valid receipt hits", receiptValid(JSON.stringify({ leg: "types", secs: 1, at: "t", fingerprint: fp }), "types", fp));
check("empty receipt misses", !receiptValid("", "types", fp));
check("corrupt receipt misses", !receiptValid("{nope", "types", fp));
// Sweep 173 D9/D10: publish-failloud is wired into npm test and the
// scoped gate (with the four formerly leg-less suites), and scoped
// receipts validate content like gate.mjs, never existence alone.
check("publish-failloud wired into npm test",
  leaves.includes("python3 scripts/test-publish-failloud.py"));
{
  const scoped = readFileSync(join(ROOT, "scripts/scoped-gate.mjs"), "utf8");
  for (const leg of ["publish-failloud", "tabbar-double-click", "marketplace-index-fetch",
                     "nonlinear-4pl-canonical", "prism-4pl-settings-roundtrip"]) {
    check(`scoped-gate leg ${leg}`, scoped.includes(`["${leg}",`));
  }
  check("scoped receipt validates content",
    scoped.includes("receiptValid(readFileSync(receipt") &&
    scoped.includes("fingerprint: cache.fingerprint") &&
    !scoped.includes('writeFileSync(receipt, "passed'));
}
// Sweep 175 E5 + sweep 176 F6: every suite in the npm test chain
// has exactly one scoped-gate leg, and leg keys are unique —
// derived by PARSING the leg entries, so a leg renamed/removed
// while its string survives in a comment or a duplicate copy (the
// old substring pin's blind spot; 18 legs were duplicated) fails.
{
  const scoped = readFileSync(join(ROOT, "scripts/scoped-gate.mjs"), "utf8");
  const legEntries = [...scoped.matchAll(/^\s*\["([^"]+)", \[(.*)\]\],/gm)];
  const legKeys = legEntries.map((m) => m[1]!);
  check("scoped-gate leg keys are unique",
    new Set(legKeys).size === legKeys.length,
    legKeys.filter((k, i) => legKeys.indexOf(k) !== i).join(","));
  const legCommands = legEntries.map((m) => m[2]!);
  const chain: string = pkg.scripts.test;
  for (const m of chain.matchAll(/npm run (test:[\w:.-]+)/g)) {
    const hits = legCommands.filter((c) => c.includes(`"run", "${m[1]}"`)).length;
    check(`exactly one scoped leg for ${m[1]}`, hits === 1, `${hits} legs`);
  }
  for (const m of chain.matchAll(/node --import tsx (tests\/[\w./-]+\.ts)/g)) {
    const hits = legCommands.filter((c) => c.includes(`"${m[1]}"`)).length;
    check(`exactly one scoped leg for ${m[1]}`, hits === 1, `${hits} legs`);
  }
}
check("wrong-leg/fingerprint receipt misses",
  !receiptValid(JSON.stringify({ leg: "lint", secs: 1, at: "t", fingerprint: fp }), "types", fp) &&
  !receiptValid(JSON.stringify({ leg: "types", secs: 1, at: "t", fingerprint: "other" }), "types", fp));

// C4: typo shapes throw instead of PASSing running nothing.
const throws = (args: string[]) => { try { parseGateArgs(args, 8); return false; } catch { return true; } };
check("unknown flag throws", throws(["--relase"]));
check("unknown leg throws", throws(["--legs", "uii"]));
check("bare --legs ui (docs shape) throws", throws(["--legs", "ui"]));
check("--legs ui with release ok", !throws(["--release", "--legs", "ui"]));
check("missing value throws", throws(["--jobs"]) && throws(["--pin-base"]) && throws(["--legs"]));
check("jobs 0/negative/NaN throws", throws(["--jobs", "0"]) && throws(["--jobs", "-1"]) && throws(["--jobs", "abc"]));
check("workers 0/NaN throws", throws(["--workers", "0"]) && throws(["--workers", "1.5"]));
check("specs+release conflict throws", throws(["--release", "--specs", "a.spec.ts"]));
check("specs+coverage conflict throws", throws(["--coverage", "--specs", "a.spec.ts"]));
check("coverage+release conflict throws", throws(["--coverage", "--release"]));
check("duplicate flag throws", throws(["--release", "--release"]));
check("valid targeted parse", (() => {
  const c = parseGateArgs(["--specs", "a.spec.ts", "--legs", "ui,types", "--jobs", "3"], 8);
  return c.mode === "targeted" && c.jobs === 3 && c.specs.length === 1;
})());

// C8: capping one raw dir does not disable another.
const capA = mkdtempSync(join(tmpdir(), "titer-covcapA-"));
const capB = mkdtempSync(join(tmpdir(), "titer-covcapB-"));
try {
  const entry = [{ url: "http://x/src/a.ts", source: bigSource, functions: [] }];
  writeCoverageRaw(entry, capA, 1000);
  check("capped dir A marker", existsSync(join(capA, "CAP_EXCEEDED")));
  check("dir B still writes after A capped", writeCoverageRaw(entry, capB, 10_000_000) > 0);
  check("capped dir A stays stopped", writeCoverageRaw(entry, capA, 10_000_000) === 0);
} finally {
  rmSync(capA, { recursive: true, force: true });
  rmSync(capB, { recursive: true, force: true });
}

// C11: failing suite names surface before truncated tails.
check("failing suites named", failingSuitesSummary([
  { leaf: "node a.ts", code: 1 }, { leaf: "node b.ts", code: 0 }, { leaf: "node c.ts", code: 2 },
]) === "failing suites (2): node a.ts; node c.ts");

// CodeRabbit #513/#510 drain pins: skip vars fingerprint, shard
// receipts never reused, per-port coverage raw dirs, unique raw names.
check("fingerprint binds labelled-skip vars",
  fingerprintEnv({ TITER_ALLOW_MISSING_CORPUS: "1", CHECK: "x" }).TITER_ALLOW_MISSING_CORPUS === "1" &&
  fingerprintEnv({ TITER_ALLOW_MISSING_CORPUS: "1" }).CHECK === undefined &&
  fingerprintEnv({ CHECK: "x" }).CHECK === "x");
check("shard receipts not reusable, plain legs are",
  !legReceiptReusable("ui-coverage-shard-1-of-2") && legReceiptReusable("ui-coverage") && legReceiptReusable("suites"));
check("coverage raw dir per port, explicit wins, default unchanged",
  coverageRawDir({}) === "coverage/raw" &&
  coverageRawDir({ TITER_E2E_PORT: "4178" }) === "coverage/raw" &&
  coverageRawDir({ TITER_E2E_PORT: "4187" }) === "coverage/raw-4187" &&
  coverageRawDir({ TITER_E2E_PORT: "4187", TITER_COVERAGE_RAW_DIR: "/tmp/x" }) === "/tmp/x");
{
  const dir = mkdtempSync(join(tmpdir(), "titer-covname-"));
  try {
    const entry = [{ url: "http://x/src/a.ts", source: "export const a = 1;", functions: [] }];
    writeCoverageRaw(entry, dir, 10_000_000);
    writeCoverageRaw(entry, dir, 10_000_000);
    const names = readdirSync(dir).filter((n) => n.startsWith("cov-"));
    check("coverage raw names unique per write (host+pid+seq+uuid)",
      names.length === 2 && new Set(names).size === 2 && names.every((n) => /^cov-.+-\d+-\d+-[0-9a-f]{8}\.json$/.test(n)),
      names.join(","));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

if (failures) { console.log(`${failures} gate-speedup checks FAILED`); process.exit(1); }
console.log("gate-speedup checks passed");
