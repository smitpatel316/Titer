/// <reference types="node" />
// Sweep 134 lane pins (UI/dialogs/store/tests-wiring/release pins):
// converter busy-gating + listener leak, main error reporting,
// stale parse-worker isolation, focus fallback, coverage clamp,
// seq-551 wiring blind spots, test:sweep134 wiring itself.
// Run: node --import tsx tests/sweep134/ui.ts
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
}

// ── Logic: focus candidate ──────────────────────────────────────────
const { isLiveFocusCandidate, shouldRunDialogDefault } = await import("../../src/ui/dialog");

await test("isLiveFocusCandidate rejects hidden/inert/aria-hidden", () => {
  const fake = (hidden: boolean) =>
    ({
      isConnected: true,
      matches: () => false,
      closest: (sel: string) => (hidden && sel.includes("hidden") ? {} : sel === "dialog" ? null : null),
    }) as unknown as Element;
  assert.equal(isLiveFocusCandidate(fake(false)), true);
  assert.equal(isLiveFocusCandidate(fake(true)), false, "hidden subtree takes no focus");
  assert.equal(isLiveFocusCandidate(null), false);
});

await test("dialog default Enter skips role=button / checkbox targets", () => {
  const target = (sel: string | null) =>
    ({ closest: (q: string) => (sel && q.includes(sel) ? {} : null) }) as unknown as Element;
  const ev = (t: Element) => ({ key: "Enter", defaultPrevented: false, isComposing: false, target: t });
  assert.equal(shouldRunDialogDefault(ev(target(null))), true);
  assert.equal(shouldRunDialogDefault(ev(target('[role="button"]'))), false);
  assert.equal(shouldRunDialogDefault(ev(target('input[type="checkbox"]'))), false);
});

// ── Coverage: unknown arg fails closed, variant union clamps ────────
await test("coverage-report unknown flag exits 2, union never exceeds 100%", () => {
  const dir = mkdtempSync(join(tmpdir(), "titer-cov134-"));
  mkdirSync(join(dir, "src"), { recursive: true });
  mkdirSync(join(dir, "coverage", "raw"), { recursive: true });
  const source = "const a = 1;\nconst b = 2;\n";
  writeFileSync(join(dir, "src", "a.ts"), source);
  const entry = {
    url: "http://localhost/src/a.ts",
    source,
    functions: [{ ranges: [{ startOffset: 0, endOffset: source.length, count: 1 }] }],
  };
  writeFileSync(join(dir, "coverage", "raw", "one.json"), JSON.stringify([entry]));
  const bad = spawnSync(process.execPath, [resolve(root, "scripts/coverage-report.mjs"), "--chek"], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.equal(bad.status, 2, "typo'd --check must not exit 0");
  const out = execFileSync(process.execPath, [resolve(root, "scripts/coverage-report.mjs")], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.match(out, /line coverage 100\.00%/);
  assert.ok(read("scripts/coverage-report.mjs").includes("Math.min(coveredSet.size, total)"), "variant union clamped");
});

// ── Wiring: test:sweep134 + seq-551 + headless batch ────────────────
await test("test:sweep134 wiring: package, scoped gate, dirScripts, headless batch", () => {
  const pkg = JSON.parse(read("package.json")) as { version: string; scripts: Record<string, string> };
  const script = pkg.scripts["test:sweep134"] ?? "";
  for (const lane of ["updater-rust", "plugins", "flow", "graphs-stats", "ui"])
    assert.ok(script.includes(`tests/sweep134/${lane}.ts`), `test:sweep134 must run ${lane}`);
  assert.ok(pkg.scripts.test.includes("npm run test:sweep134"), "npm test chains sweep134");
  assert.ok(
    read("scripts/scoped-gate.mjs").includes('["sweep134", [npm, "run", "test:sweep134"]]'),
    "scoped gate offers sweep134 leg",
  );
  const checks = read("tests/checks.ts");
  assert.ok(checks.includes('sweep134: "test:sweep134"'), "seq-551 dirScripts knows sweep134");
  assert.ok(checks.includes("walkNested"), "seq-551 scans nested pin dirs");
  assert.ok(!checks.includes('"tests/linux-smoke.ts", "manual'), "linux-smoke exclusion contradiction gone");
  const runner = read("scripts/run-headless-e2e.mjs");
  for (const spec of readdirSync(resolve(root, "tests/ui")).filter((f) => /^headless-.*\.spec\.ts$/.test(f)))
    assert.ok(runner.includes(`tests/ui/${spec}`), `headless batch must include ${spec}`);
  assert.ok(runner.includes("wholeSuite"), "ratchet only on unfiltered whole suite");
});

// ── Release pins ────────────────────────────────────────────────────
await test("CITATION tracks package version; rust baseline not stale", () => {
  const pkg = JSON.parse(read("package.json")) as { version: string };
  const cff = read("CITATION.cff");
  assert.ok(cff.includes(`version: ${pkg.version}`), "CITATION version tracks package.json");
  assert.match(cff, /date-released: \d{4}-\d{2}-\d{2}/);
  assert.ok(!read("tests/coverage-baseline.json").includes("baseline pending"), "rust baseline measured");
  assert.ok(!read("scripts/rust-coverage.mjs").includes("no TS ratchet config exists"), "no false header claim");
});

// ── Source pins (React/DOM-bound surfaces) ──────────────────────────
await test("converter: radio gated, listener unlistened on throw, dirty recheck", () => {
  const src = read("src/components/converter-dialog.tsx");
  assert.ok(src.includes("disabled={busy}"), "direction radio disabled while busy");
  assert.ok(src.includes("if (busyRef.current) return;"), "direction change refused while busy");
  assert.ok(src.includes("off?.();"), "pick listener removed when panel throws");
  assert.ok(src.includes("now === snapshot"), "dirty snapshot rechecked after confirm");
  assert.ok(read("src/ui/controls.tsx").includes("disabled={disabled}"), "RadioList honours disabled");
});

await test("main: only initial render captured, later errors reported", () => {
  const src = read("src/main.tsx");
  assert.ok(src.includes("capturingInitial"), "initial-only capture flag");
  assert.ok(src.includes("else reportError(error);"), "later uncaught errors reach error capture");
});

await test("project-parse: stale worker cannot fail replacement's parses", () => {
  const src = read("src/lib/project-parse.ts");
  assert.ok((src.match(/p\.worker !== w/g) ?? []).length >= 2, "timeout + onerror scoped to own worker");
  assert.ok(src.includes("worker: w,"), "pending entries tagged with their worker");
});

await test("dialogs/sheets: focus fallback, IME, allocation, reset guards", () => {
  const dialog = read("src/ui/dialog.tsx");
  assert.ok(dialog.includes('[aria-hidden="true"]'), "aria-hidden candidates rejected");
  assert.ok(dialog.includes("controlled-close focus fallback REMOVED"), "controlled-close fallback removed (seq750 gate crash)");
  assert.ok(read("src/views/tables/grid.tsx").includes("e.isComposing || e.keyCode === 229"), "paste Escape IME guard");
  assert.ok(read("src/views/tables/import-dialog.tsx").includes('[role="button"]'), "import Enter skips role=button");
  const convert = read("src/components/convert-to-nested-dialog.tsx");
  assert.ok(convert.includes("Math.min(Math.floor(n), Math.max(rows, 1))"), "subgroup labels allocation capped");
  assert.ok(read("src/components/template-dialog.tsx").includes("defaultNameRef"), "rename does not reset template fields");
  const dataset = read("src/components/dataset-manager-dialog.tsx");
  assert.ok(dataset.includes("latest.frozen"), "frozen rechecked at removal apply");
  assert.ok(dataset.includes("onClose={removing ? undefined : onClose}"), "close gated while removing");
});

console.log(`\nsweep134 ui: ${passed} passed`);
