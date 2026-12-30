// One-command warm gate:
//   npm run gate                      per-change: phase-1 legs +
//                                     TARGETED ui specs only
//                                     (--specs a.spec.ts,b.spec.ts)
//   npm run gate:release              full E2E once, at release cut
//   npm run gate:coverage             full E2E + coverage + ratchet
//                                     (nightly / RC only)
//   [--legs a,b] [--no-cache] [--jobs N] [--workers N]
//   [--shard i/n] [--pin-base <sha>]
//
// Policy (Smit, Dec 22): targeted tests per change, the full E2E
// suite exactly once per release at the cut, fewer/bigger releases.
// The Playwright suite IS the E2E suite — wiring/rendering coverage
// lives there, so there is never a second "UI components" run beside
// it, and never the same suite on both Mac and XPS: shard it
// (--shard 1/2 on one machine, 2/2 on the other; mac-gate.sh leg 6
// takes TITER_UI_SHARD / TITER_SKIP_UI). Coverage instrumentation is
// NOT part of the per-change or release gate: it is the expensive,
// disk-hazardous part (19 GB raw crashed the Mac), so it runs
// nightly/RC with the ratchet there (raw deduplicated + capped +
// cleaned, tests/ui/coverage-raw.ts). No wiring/rendering E2E
// coverage is dropped: the full suite still runs whole at release.
//
// Why (Dec 22, 2.15.16/2.15.17 gate logs): the old gate ran the full
// 410-test Playwright suite up to three times (Mac playwright leg,
// Mac headless-batch leg — a strict subset — and the XPS coverage leg,
// which is the whole suite again with JS coverage), `npm ci` cold on
// both machines every gate, ~90 `node --import tsx` suites strictly
// serially, and every leg serially after the last. XPS alone measured
// ~43 min, 92% of it the coverage suite at 4 workers with
// file-serial scheduling (slowest file 10.5 min on one worker).
//
// This runner keeps every leg and every assertion; it only removes
// duplicate/serial-by-habit work:
//   setup   npm ci ONLY when package-lock.json changed since the last
//           install in this tree (stamp: node_modules/.gate-lock-hash).
//           A persistent warm worktree (docs/gate.md) keeps
//           node_modules + the cargo target between gates.
//   suites  the `npm test` chain expanded to leaf commands, run in a
//           bounded pool instead of one process at a time.
//   cargo   cargo test + clippy + mcp-bridge test, serial within the
//           group (one target dir = one cargo lock; clippy artifacts
//           differ from test artifacts, so a second target dir would
//           be a cold build, not parallelism).
//   ui      ONE Playwright run, mode-selected (above): targeted
//           specs per change, whole suite plain at release, whole
//           suite + coverage + ratchet nightly/RC. It subsumes the
//           old plain-playwright and headless-batch legs (subsets).
//           --fully-parallel spreads a file's tests across workers
//           (Playwright's default pins a file to one worker).
//   types / lint / vite-build as before.
// Legs run in two phases so the browser suite is not starved by
// cargo+suites CPU contention (the suite's per-test timeouts were
// tuned against an unloaded box): phase 1 = setup, then
// {types, lint, suites, cargo, vite-build} concurrently; phase 2 = ui.
//
// Receipts: on a clean tree (untracked files count, sweep 163 C2), a
// passing leg is cached under ~/.cache/titer-gate/<fingerprint>/<leg>.json
// (fingerprint = HEAD + installed lockfile + node/rustc/cargo/Playwright
// versions + allowlisted env) and
// reused verbatim on the same tree — re-running the gate after a
// publish hiccup costs seconds, not 40 minutes. Dirty tree or
// --no-cache disables receipts. UI receipts are mode+shard specific
// (ui-targeted-…, ui-full, ui-coverage, -shard-i-of-n): a targeted
// or plain receipt never satisfies the coverage ratchet, and one
// shard's receipt never satisfies the other.
//
// --pin-base <sha>: print whether FAIL-on-base pin runs are needed
// for the diff base...HEAD. Docs-only and pin/test-only diffs cannot
// change behavior, so the base run proves nothing; anything touching
// src/, src-tauri/, converter/ or scripts/ still needs it.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, cpus } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const npx = process.platform === "win32" ? "npx.cmd" : "npx";

// --- pure helpers (pinned by tests/gate-speedup.ts) -------------------

/** Expand a package.json script chain (`a && npm run b && c`) to leaves. */
export function expandScript(scripts, name, seen = new Set()) {
  if (seen.has(name)) throw new Error(`script cycle at ${name}`);
  seen.add(name);
  const body = scripts[name];
  if (!body) throw new Error(`unknown script ${name}`);
  const leaves = [];
  for (const part of body.split("&&").map((s) => s.trim()).filter(Boolean)) {
    const m = /^npm run ([\w:-]+)$/.exec(part);
    if (m) leaves.push(...expandScript(scripts, m[1], seen));
    else leaves.push(part);
  }
  // Sweep 167: `seen` is the recursion stack, not a visited set —
  // a diamond (two chains reaching one script) is not a cycle and
  // must expand (leaves dedupe below), not throw.
  seen.delete(name);
  // Sweep 163 C9: a leaf reachable via two script chains (plane9 +
  // test:gate-surface) ran twice concurrently. Dedupe, first wins.
  return [...new Set(leaves)];
}

/** Split a leaf command string into argv (no quoting in our scripts). */
export function leafArgv(leaf) {
  return leaf.split(/\s+/).filter(Boolean);
}

/** Does this diff need a FAIL-on-base pin run? */
export function pinNeeded(changedFiles) {
  // Sweep 163 C5: index.html, public/**, converter manifests,
  // rust-toolchain and .cargo/** all change behavior/build.
  const behavior = changedFiles.filter((f) =>
    // Sweep 171: engine.html, eslint/prettier config and
    // .gitattributes (line-ending/binary rules) likewise.
    // Sweep 167: CI workflows, the e2e harness and toolchain pins
    // change what runs/how it builds exactly like scripts/ does —
    // a workflow-only diff used to SKIP the FAIL-on-base pin run.
    /^(src|src-tauri|converter|scripts|public|\.cargo|\.github|e2e)\//.test(f) ||
    /^(index\.html|engine\.html|rust-toolchain(\.toml)?|package\.json|package-lock\.json|vite\.config\.ts|playwright\.config\.ts|eslint\.config\.mjs|tsconfig.*\.json|\.npmrc|\.nvmrc|\.node-version|\.prettierrc\.json|\.gitattributes|Dockerfile.*|Makefile)$/.test(f),
  );
  return { needed: behavior.length > 0, behavior };
}

/** npm ci needed? Compare lockfile hash against the install stamp. */
export function lockHash(lockContents) {
  return createHash("sha256").update(lockContents).digest("hex");
}

/** Parse --shard i/n (1-based). Returns {i, n} or null; throws on junk. */
export function parseShard(value) {
  if (value == null) return null;
  const m = /^(\d+)\/(\d+)$/.exec(value);
  if (!m) throw new Error(`--shard expects i/n, got ${value}`);
  const i = Number(m[1]);
  const n = Number(m[2]);
  if (n < 1 || n > 64 || i < 1 || i > n) throw new Error(`--shard ${value} out of range`);
  return { i, n };
}

/**
 * The ONE ui/E2E run for a mode. Exactly one of:
 *  targeted (per-change, specs required), release (full, plain),
 *  coverage (full + instrumentation + ratchet, nightly/RC).
 * Coverage never rides the per-change/release gate.
 */
export function uiArgv({ mode, specs = [], shard = null, workers }) {
  const argv = [process.execPath, "scripts/run-headless-e2e.mjs"];
  if (mode === "targeted") {
    if (specs.length === 0) throw new Error("targeted ui needs --specs a.spec.ts[,b.spec.ts]");
    argv.push("--all", ...specs);
  } else if (mode === "release") {
    argv.push("--all");
  } else if (mode === "coverage") {
    argv.push("--all", "--coverage");
    // Shard raw must survive for the merge (C1); runner also keeps it.
    if (shard) argv.push("--keep-raw");
  } else {
    throw new Error(`unknown ui mode ${mode}`);
  }
  argv.push("--workers", String(workers), "--fully-parallel");
  // Flake hardening (post-2.23.0): the full suite under load rotates
  // load flakes (numeric/state/undo-routing specs each pass alone).
  // One retry on the full-suite modes only — Playwright reports a
  // pass-on-retry as "flaky" in the summary (surfaced in the gate
  // note below), so a real failure still fails twice and a flake is
  // named, not hidden. Targeted per-change runs stay retries=0:
  // the spec you just touched must pass first try.
  if (mode !== "targeted") argv.push("--retries", "1");
  if (shard) argv.push(`--shard=${shard.i}/${shard.n}`);
  return argv;
}

/** Receipt leg name: mode- and shard-specific, never interchangeable. */
export function uiLegName({ mode, specs = [], shard = null }) {
  const base = mode === "targeted"
    ? `ui-targeted-${createHash("sha256").update([...specs].sort().join(",")).digest("hex").slice(0, 12)}`
    : mode === "coverage" ? "ui-coverage" : "ui-full";
  return shard ? `${base}-shard-${shard.i}-of-${shard.n}` : base;
}

export const GATE_LEGS = ["setup", "types", "lint", "vite-build", "suites", "cargo", "ui"];
export const RECEIPT_STATUS_ARGS = ["status", "--porcelain", "--untracked-files=all", "--", ".",
  ":(exclude)webr-repo", ":(exclude)coverage", ":(exclude)test-results"];

/** Env vars that can change a leg's result; part of the fingerprint (C3). */
export const FINGERPRINT_ENV = ["CI", "RUSTFLAGS", "RUSTDOCFLAGS", "CARGO_BUILD_TARGET",
  "NODE_OPTIONS", "PLAYWRIGHT_BROWSERS_PATH", "TITER_COVERAGE", "TITER_COVERAGE_RAW_CAP_MB",
  // Labelled-skip / filter vars (CodeRabbit #513): a PASS earned with
  // a skip flag must never satisfy a later unskipped run.
  "TITER_ALLOW_MISSING_CORPUS", "TITER_ALLOW_MISSING_WEBR_REPO", "TITER_ALLOW_WEBR_SKIP",
  "TITER_ALLOW_CHECK_FILTER", "PRISM_TEST_CORPUS_PRISM10", "CHECK"];
export function fingerprintEnv(env = {}) {
  // Sweep 167: bind every TITER_* var, not just the allowlisted
  // ones — a new TITER_ skip/filter/port var must not let a PASS
  // earned under it satisfy a later run without it (the allowlist
  // only ever grows by someone remembering; the prefix is the rule).
  const keys = new Set([
    ...FINGERPRINT_ENV,
    ...Object.keys(env).filter((k) => k.startsWith("TITER_")),
  ]);
  return Object.fromEntries(
    [...keys].sort().filter((k) => env[k] != null).map((k) => [k, String(env[k])]));
}
export function gateFingerprint(parts) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}
/** A receipt counts only if it parses and binds this leg+fingerprint (C3). */
/** Shard legs never reuse receipts (CodeRabbit #513): the receipt
 * proves an earlier pass, not that the shard's raw coverage — the
 * merge input, in a shared dir other runs wipe — still exists. */
export function legReceiptReusable(leg) {
  return !leg.includes("-shard-");
}
export function receiptValid(contents, leg, fingerprint) {
  try {
    const r = JSON.parse(contents);
    return r?.leg === leg && r?.fingerprint === fingerprint &&
      Number.isFinite(r?.secs) && r.secs >= 0 && typeof r?.at === "string" && r.at.length > 0;
  } catch { return false; }
}
/** Setup stamp is valid only with installed lock + sentinel packages (C3). */
export function setupStampValid({ stamp, hash, hasInstalledLock, hasSentinels }) {
  return Boolean(hasInstalledLock && hasSentinels && stamp?.trim() === hash);
}
export function failingSuitesSummary(results) {
  const bad = results.filter((r) => r.code !== 0);
  return bad.length ? `failing suites (${bad.length}): ${bad.map((r) => r.leaf).join("; ")}` : "";
}

/**
 * Validate gate argv (C4). Unknown flags/legs, missing values, bad
 * jobs/workers, conflicting modes and zero-leg selections all throw —
 * a typo must never PASS running nothing.
 */
export function parseGateArgs(args, cores = 4) {
  const VALUE = new Set(["--legs", "--jobs", "--workers", "--shard", "--pin-base", "--specs"]);
  const BOOL = new Set(["--no-cache", "--coverage", "--release"]);
  const seen = new Map();
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (seen.has(a)) throw new Error(`duplicate flag ${a}`);
    if (BOOL.has(a)) { seen.set(a, true); continue; }
    if (VALUE.has(a)) {
      const v = args[i + 1];
      if (v == null || v === "" || v.startsWith("--")) throw new Error(`${a} needs a value`);
      seen.set(a, v); i++; continue;
    }
    throw new Error(`unknown gate argument ${a} (expected ${[...VALUE, ...BOOL].join(", ")})`);
  }
  const posInt = (name, fallback) => {
    if (!seen.has(name)) return fallback;
    if (!/^[1-9]\d*$/.test(seen.get(name))) throw new Error(`${name} expects a positive integer, got ${seen.get(name)}`);
    const value = Number(seen.get(name));
    // Sweep 167: unbounded jobs/workers spawned that many processes
    // (a typo'd 400 for 4 forks the box). Cap at a generous ceiling.
    if (value > 64) throw new Error(`${name} ${value} is over the 64 ceiling — typo?`);
    return value;
  };
  if (seen.has("--coverage") && seen.has("--release")) throw new Error("--coverage and --release conflict: pick one ui mode");
  const mode = seen.has("--coverage") ? "coverage" : seen.has("--release") ? "release" : "targeted";
  const specs = seen.has("--specs") ? seen.get("--specs").split(",").map((x) => x.trim()).filter(Boolean) : [];
  if (seen.has("--specs") && specs.length === 0) throw new Error("--specs needs at least one spec");
  // Sweep 167: specs flow verbatim into the Playwright argv, so a
  // flag-shaped entry (--grep=…) would silently narrow the targeted
  // run, and a duplicate/non-spec entry is a typo, not a test.
  for (const spec of specs) {
    if (!/^[\w./-]+\.spec\.ts$/.test(spec) || spec.includes("..")) {
      throw new Error(`--specs entry ${spec} is not a spec path (expected e.g. tests/ui/a.spec.ts)`);
    }
  }
  if (new Set(specs).size !== specs.length) throw new Error("--specs has duplicate entries");
  if (specs.length && mode !== "targeted") throw new Error(`--specs conflicts with --${mode}: specs are the targeted per-change mode`);
  const shard = parseShard(seen.get("--shard") ?? null);
  if (mode === "targeted" && shard) throw new Error("--shard applies to the full suite (--release/--coverage), not targeted specs");
  if (seen.has("--pin-base") && seen.size > 1) throw new Error("--pin-base runs alone");
  const only = seen.has("--legs") ? seen.get("--legs").split(",").map((x) => x.trim()).filter(Boolean) : null;
  if (only) {
    if (only.length === 0) throw new Error("--legs needs at least one leg");
    for (const leg of only) if (!GATE_LEGS.includes(leg)) throw new Error(`unknown leg ${leg} (expected ${GATE_LEGS.join(", ")})`);
    const uiRuns = mode !== "targeted" || specs.length > 0;
    const selected = only.filter((leg) => leg !== "ui" || uiRuns);
    if (selected.length === 0) throw new Error("--legs ui with no --specs/--release/--coverage would run nothing");
  }
  return {
    mode, specs, shard, only,
    jobs: posInt("--jobs", Math.max(2, cores - 2)),
    workers: posInt("--workers", Math.min(4, Math.max(2, cores - 2))),
    noCache: seen.has("--no-cache"),
    pinBase: seen.get("--pin-base") ?? null,
  };
}

// --- runner -------------------------------------------------------------

function runCaptured(argv, { env } = {}) {
  // systemd/cron gate launches lack the login-shell PATH; cargo lives
  // in ~/.cargo/bin on every gate machine.
  env = { PATH: `${join(homedir(), ".cargo", "bin")}:${process.env.PATH ?? ""}`, ...env };
  return new Promise((res) => {
    const started = Date.now();
    const child = spawn(argv[0], argv.slice(1), {
      env: { ...process.env, ...env },
      shell: process.platform === "win32",
    });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    child.on("error", (err) => res({ code: 1, out: `${out}\n${err}`, secs: (Date.now() - started) / 1000 }));
    child.on("close", (code) => res({ code: code ?? 1, out, secs: (Date.now() - started) / 1000 }));
  });
}

async function pool(items, jobs, fn) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(jobs, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }));
  return results;
}

function gitOut(...args) {
  const r = spawnSync("git", args, { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : null;
}

function toolVersion(argv) {
  const r = spawnSync(argv[0], argv.slice(1), {
    encoding: "utf8",
    env: { ...process.env, PATH: `${join(homedir(), ".cargo", "bin")}:${process.env.PATH ?? ""}` },
  });
  return r.status === 0 ? r.stdout.trim() : `unavailable:${argv[0]}`;
}
function playwrightVersion() {
  // Package version + bundled chromium revision (browser build).
  try {
    const pkg = JSON.parse(readFileSync("node_modules/@playwright/test/package.json", "utf8")).version ?? "unknown";
    let chromium = "unknown";
    try {
      const browsers = JSON.parse(readFileSync("node_modules/playwright-core/browsers.json", "utf8")).browsers ?? [];
      chromium = browsers.find((b) => b.name === "chromium")?.revision ?? "unknown";
    } catch { /* package version still binds */ }
    return `${pkg}+chromium-${chromium}`;
  } catch { return "unavailable:@playwright/test"; }
}
const SETUP_SENTINELS = ["node_modules/typescript", "node_modules/vite", "node_modules/@playwright/test"];
function hasSentinels() { return SETUP_SENTINELS.every((p) => existsSync(p)); }

// Computed AFTER setup (C3): setup may reinstall, changing the tree
// the fingerprint must describe. Returns {dir, fingerprint} or null.
function receiptDir(noCache) {
  if (noCache) return null;
  const status = gitOut(...RECEIPT_STATUS_ARGS);
  const head = gitOut("rev-parse", "HEAD");
  if (status === null || status !== "" || !head) return null; // dirty incl. untracked: no receipts
  const installedLock = "node_modules/.package-lock.json";
  if (!existsSync(installedLock) || !existsSync("package-lock.json")) return null;
  // Verify the setup stamp against the current lockfile on every hit;
  // a pruned/stale node_modules must not reuse receipts.
  const stampPath = "node_modules/.gate-lock-hash";
  const stamp = existsSync(stampPath) ? readFileSync(stampPath, "utf8") : null;
  if (!setupStampValid({ stamp, hash: lockHash(readFileSync("package-lock.json")), hasInstalledLock: true, hasSentinels: hasSentinels() })) return null;
  const fingerprint = gateFingerprint({
    head,
    installedLock: readFileSync(installedLock, "utf8"),
    node: [process.execPath, process.version, process.platform, process.arch],
    rustc: toolVersion(["rustc", "--version"]),
    cargo: toolVersion(["cargo", "--version"]),
    playwright: playwrightVersion(),
    env: fingerprintEnv(process.env),
  });
  const dir = join(homedir(), ".cache", "titer-gate", fingerprint);
  mkdirSync(dir, { recursive: true });
  return { dir, fingerprint };
}

async function main() {
  const cfg = parseGateArgs(process.argv.slice(2), cpus().length);
  if (cfg.pinBase != null) {
    const raw = gitOut("diff", "--name-only", `${cfg.pinBase}...HEAD`);
    if (raw === null) throw new Error(`--pin-base ${cfg.pinBase}: git diff failed (unknown base?) — refusing to SKIP`);
    const files = raw.split("\n").filter(Boolean);
    const { needed, behavior } = pinNeeded(files);
    console.log(needed
      ? `pin-on-base: NEEDED (behavior files: ${behavior.slice(0, 8).join(", ")}${behavior.length > 8 ? ", …" : ""})`
      : `pin-on-base: SKIP (${files.length} files, docs/pin-only diff)`);
    return;
  }
  const { jobs, workers, only, mode, specs, shard } = cfg;
  const want = (leg) => !only || only.includes(leg) || (leg.startsWith("ui-") && only.includes("ui"));
  console.log(`[gate] mode ${mode}${shard ? ` shard ${shard.i}/${shard.n}` : ""}` +
    (mode === "targeted" ? (specs.length ? ` specs ${specs.join(",")}` : " (no --specs: ui leg skipped, full E2E runs once at release cut)") : ""));
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  const rows = [];
  const record = (leg, secs, code, note = "") => {
    rows.push({ leg, secs, code, note });
    console.log(`[gate] ${leg}: ${code === 0 ? "PASS" : `FAIL(${code})`} ${secs.toFixed(1)}s${note ? ` (${note})` : ""}`);
  };
  let receipts = null; // computed after setup (C3)
  const cached = (leg) => {
    if (!receipts || !legReceiptReusable(leg)) return false;
    const path = join(receipts.dir, `${leg}.json`);
    return existsSync(path) && receiptValid(readFileSync(path, "utf8"), leg, receipts.fingerprint);
  };
  const stamp = (leg, secs) => {
    if (receipts) writeFileSync(join(receipts.dir, `${leg}.json`),
      JSON.stringify({ leg, secs, at: new Date().toISOString(), fingerprint: receipts.fingerprint }));
  };
  let fail = 0;
  const leg = async (name, fn) => {
    if (!want(name)) return;
    if (cached(name)) { record(name, 0, 0, "receipt, same tree"); return; }
    const r = await fn();
    record(name, r.secs, r.code, r.note);
    if (r.code !== 0) {
      fail = 1;
      // C11: head (failing-suite names) + tail, truncation hides neither.
      const lines = r.out.split("\n");
      console.log(lines.length > 45 ? [...lines.slice(0, 5), "…", ...lines.slice(-40)].join("\n") : r.out);
    }
    else stamp(name, r.secs);
  };

  const wallStart = Date.now();
  // setup: npm ci only on lockfile change
  // Setup is never receipt-cached: it is the cheap stamp check itself,
  // and receipts are computed from the post-setup tree (C3).
  if (want("setup")) {
    const started = Date.now();
    const hash = lockHash(readFileSync("package-lock.json"));
    const stampPath = "node_modules/.gate-lock-hash";
    const stampContents = existsSync(stampPath) ? readFileSync(stampPath, "utf8") : null;
    if (setupStampValid({ stamp: stampContents, hash, hasInstalledLock: existsSync("node_modules/.package-lock.json"), hasSentinels: hasSentinels() })) {
      record("setup", 0, 0, "lockfile unchanged, npm ci skipped");
    } else {
      const r = await runCaptured([npm, "ci", "--no-audit", "--no-fund"]);
      if (r.code === 0) writeFileSync(stampPath, `${hash}\n`);
      record("setup", (Date.now() - started) / 1000, r.code, "npm ci (lockfile changed or node_modules incomplete)");
      if (r.code !== 0) { fail = 1; console.log(r.out.split("\n").slice(-40).join("\n")); }
    }
  }
  if (!fail) receipts = receiptDir(cfg.noCache);

  // phase 1: CPU legs concurrently
  await Promise.all([
    leg("types", () => runCaptured([npm, "run", "check"], {
      // tsc outgrew the default 2 GB heap at 528 tools (OOM abort,
      // 2.43.0 gate); give the types leg room instead of waiving it.
      env: { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --max-old-space-size=6144`.trim() },
    })),
    leg("lint", () => runCaptured([npm, "run", "lint"])),
    leg("vite-build", () => runCaptured([npx, "vite", "build"])),
    leg("suites", async () => {
      const leaves = expandScript(pkg.scripts, "test");
      const started = Date.now();
      const results = await pool(leaves, jobs, async (leaf) => ({ leaf, ...(await runCaptured(leafArgv(leaf))) }));
      const bad = results.filter((r) => r.code !== 0);
      return {
        code: bad.length ? 1 : 0,
        secs: (Date.now() - started) / 1000,
        out: [failingSuitesSummary(results),
          ...bad.map((r) => `--- ${r.leaf}\n${r.out.split("\n").slice(-25).join("\n")}`)].filter(Boolean).join("\n"),
        note: `${leaves.length} suites, pool ${jobs}`,
      };
    }),
    leg("cargo", async () => {
      const started = Date.now();
      let out = "";
      for (const argv of [
        ["cargo", "test", "--locked", "--manifest-path", "src-tauri/Cargo.toml"],
        ["cargo", "clippy", "--locked", "--manifest-path", "src-tauri/Cargo.toml", "--", "-D", "warnings"],
        ["cargo", "test", "--locked", "--manifest-path", "src-tauri/mcp-bridge/Cargo.toml"],
      ]) {
        const r = await runCaptured(argv);
        out += r.out;
        if (r.code !== 0) return { code: r.code, secs: (Date.now() - started) / 1000, out, note: argv.slice(0, 2).join(" ") };
      }
      return { code: 0, secs: (Date.now() - started) / 1000, out, note: "test+clippy+bridge serial (one target lock)" };
    }),
  ]);

  // phase 2: the ONE browser/E2E run for this mode. Targeted with
  // no specs skips loudly — it must never read as a full-suite pass.
  if (mode === "targeted" && specs.length === 0) {
    if (want("ui")) console.log("[gate] ui: SKIPPED (per-change gate, no --specs; full E2E once at release: npm run gate:release)");
  } else {
    await leg(uiLegName({ mode, specs, shard }), async () => {
      const r = await runCaptured(uiArgv({ mode, specs, shard, workers }));
      const summary = /(\d+) passed[^\n]*/.exec(r.out)?.[0] ?? "";
      const flaky = /(\d+) flaky/.exec(r.out)?.[0] ?? "";
      const cov = /line coverage ([\d.]+%)/.exec(r.out)?.[0] ?? "";
      const note = [mode, shard ? `shard ${shard.i}/${shard.n}` : "", summary, flaky, cov, `${workers} workers`]
        .filter(Boolean).join(", ");
      return { ...r, note };
    });
  }

  if (rows.length === 0) throw new Error("gate selected zero legs — refusing to PASS running nothing");
  const wall = (Date.now() - wallStart) / 1000;
  console.log("\n[gate] leg timings");
  for (const r of rows) console.log(`[gate]   ${r.leg.padEnd(12)} ${r.secs.toFixed(1).padStart(7)}s  ${r.code === 0 ? "PASS" : "FAIL"}${r.note ? `  ${r.note}` : ""}`);
  console.log(`[gate] wall ${wall.toFixed(1)}s  verdict ${fail ? "FAIL" : "PASS"}`);
  process.exitCode = fail;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(`[gate] ${err.stack ?? err}`); process.exitCode = 1; });
}
