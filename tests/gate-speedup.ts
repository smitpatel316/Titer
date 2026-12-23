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
// coverage raw dedupe + cap + cleanup (source-text pins, same style
// as gate-surface).
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
// @ts-expect-error plain .mjs helper, no types
import { expandScript, leafArgv, lockHash, parseShard, pinNeeded, uiArgv, uiLegName } from "../scripts/gate.mjs";
// @ts-expect-error plain .mjs helper, no types
import { isWholeSuite } from "../scripts/run-headless-e2e.mjs";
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
check("gate script wired", pkg.scripts.gate === "node scripts/gate.mjs");
check("this suite wired into npm test", leaves.includes("node --import tsx tests/gate-speedup.ts"));

check("docs-only diff skips pin-on-base", !pinNeeded(["docs/gate.md", "README.md"]).needed);
check("pin/test-only diff skips pin-on-base", !pinNeeded(["tests/gate-speedup.ts", "tests/plane37/a.ts"]).needed);
check("src diff needs pin-on-base", pinNeeded(["src/lib/prism.ts"]).needed);
check("rust diff needs pin-on-base", pinNeeded(["src-tauri/src/lib.rs"]).needed);
check("gate script diff needs pin-on-base", pinNeeded(["scripts/gate.mjs"]).needed);
check("lockfile diff needs pin-on-base", pinNeeded(["package-lock.json"]).needed);
check("empty diff skips pin-on-base", !pinNeeded([]).needed);

check("lockHash stable", lockHash("abc") === lockHash("abc") && lockHash("abc") !== lockHash("abd"));

const gate = readFileSync(join(ROOT, "scripts/gate.mjs"), "utf8");
check("ui leg fully-parallel", gate.includes('"--fully-parallel"'));
check("receipts bound to clean tree", gate.includes('"--untracked-files=no"'));
check("npm ci gated on lockfile stamp", gate.includes(".gate-lock-hash"));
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
const runner = readFileSync(join(ROOT, "scripts/run-headless-e2e.mjs"), "utf8");
check("raw cleaned after successful report", runner.includes("raw deleted after successful report"));
const report = readFileSync(join(ROOT, "scripts/coverage-report.mjs"), "utf8");
check("report fails loud on cap marker", report.includes("CAP_EXCEEDED"));
check("report resolves sourceRef blobs", report.includes("sourceRef"));
const macGate = readFileSync(join(ROOT, "scripts/mac-gate.sh"), "utf8");
check("mac-gate ui shard/skip wired", macGate.includes("TITER_UI_SHARD") && macGate.includes("TITER_SKIP_UI"));

if (failures) { console.log(`${failures} gate-speedup checks FAILED`); process.exit(1); }
console.log("gate-speedup checks passed");
