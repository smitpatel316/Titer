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
// Receipts: on a clean tree, a passing leg is cached under
// ~/.cache/titer-gate/<fingerprint>/<leg>.json (fingerprint = HEAD +
// installed lockfile + node runtime, same binding as scoped-gate) and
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
  return leaves;
}

/** Split a leaf command string into argv (no quoting in our scripts). */
export function leafArgv(leaf) {
  return leaf.split(/\s+/).filter(Boolean);
}

/** Does this diff need a FAIL-on-base pin run? */
export function pinNeeded(changedFiles) {
  const behavior = changedFiles.filter((f) =>
    /^(src|src-tauri|converter\/src|scripts)\//.test(f) ||
    /^(package\.json|package-lock\.json|vite\.config\.ts|playwright\.config\.ts|tsconfig.*\.json)$/.test(f),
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
  if (n < 1 || i < 1 || i > n) throw new Error(`--shard ${value} out of range`);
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
  } else {
    throw new Error(`unknown ui mode ${mode}`);
  }
  argv.push("--workers", String(workers), "--fully-parallel");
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

function receiptDir(noCache) {
  if (noCache) return null;
  const status = gitOut("status", "--porcelain", "--untracked-files=no");
  const head = gitOut("rev-parse", "HEAD");
  if (status === null || status !== "" || !head) return null; // dirty: no receipts
  const installedLock = "node_modules/.package-lock.json";
  if (!existsSync(installedLock)) return null;
  const fingerprint = createHash("sha256")
    .update(head)
    .update(readFileSync(installedLock))
    .update(JSON.stringify([process.execPath, process.version, process.platform, process.arch]))
    .digest("hex");
  const dir = join(homedir(), ".cache", "titer-gate", fingerprint);
  mkdirSync(dir, { recursive: true });
  return dir;
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name, fallback) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : fallback;
  };
  if (args.includes("--pin-base")) {
    const base = opt("--pin-base");
    const files = (gitOut("diff", "--name-only", `${base}...HEAD`) ?? "").split("\n").filter(Boolean);
    const { needed, behavior } = pinNeeded(files);
    console.log(needed
      ? `pin-on-base: NEEDED (behavior files: ${behavior.slice(0, 8).join(", ")}${behavior.length > 8 ? ", …" : ""})`
      : `pin-on-base: SKIP (${files.length} files, docs/pin-only diff)`);
    return;
  }
  const cores = cpus().length;
  const jobs = Number(opt("--jobs", String(Math.max(2, cores - 2))));
  const workers = Number(opt("--workers", String(Math.min(4, Math.max(2, cores - 2))))); // 6w oversubscribed XPS (load ~19); Vite server eats CPU too
  const only = opt("--legs", null)?.split(",").map((s) => s.trim()).filter(Boolean) ?? null;
  const want = (leg) => !only || only.includes(leg) || (leg.startsWith("ui-") && only.includes("ui"));
  // Mode: coverage (nightly/RC) > release (full once at cut) >
  // targeted per-change default. --coverage implies the full suite.
  const mode = args.includes("--coverage") ? "coverage"
    : args.includes("--release") ? "release" : "targeted";
  const specs = opt("--specs", null)?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];
  const shard = parseShard(opt("--shard", null));
  if (mode === "targeted" && shard) throw new Error("--shard applies to the full suite (--release/--coverage), not targeted specs");
  console.log(`[gate] mode ${mode}${shard ? ` shard ${shard.i}/${shard.n}` : ""}` +
    (mode === "targeted" ? (specs.length ? ` specs ${specs.join(",")}` : " (no --specs: ui leg skipped, full E2E runs once at release cut)") : ""));
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  const rows = [];
  const record = (leg, secs, code, note = "") => {
    rows.push({ leg, secs, code, note });
    console.log(`[gate] ${leg}: ${code === 0 ? "PASS" : `FAIL(${code})`} ${secs.toFixed(1)}s${note ? ` (${note})` : ""}`);
  };
  const receipts = receiptDir(args.includes("--no-cache"));
  const cached = (leg) => receipts && existsSync(join(receipts, `${leg}.json`));
  const stamp = (leg, secs) => {
    if (receipts) writeFileSync(join(receipts, `${leg}.json`), JSON.stringify({ leg, secs, at: new Date().toISOString() }));
  };
  let fail = 0;
  const leg = async (name, fn) => {
    if (!want(name)) return;
    if (cached(name)) { record(name, 0, 0, "receipt, same tree"); return; }
    const r = await fn();
    record(name, r.secs, r.code, r.note);
    if (r.code !== 0) { fail = 1; console.log(r.out.split("\n").slice(-40).join("\n")); }
    else stamp(name, r.secs);
  };

  const wallStart = Date.now();
  // setup: npm ci only on lockfile change
  await leg("setup", async () => {
    const hash = lockHash(readFileSync("package-lock.json"));
    const stampPath = "node_modules/.gate-lock-hash";
    if (existsSync("node_modules/.package-lock.json") && existsSync(stampPath) &&
        readFileSync(stampPath, "utf8").trim() === hash) {
      return { code: 0, secs: 0, out: "", note: "lockfile unchanged, npm ci skipped" };
    }
    const r = await runCaptured([npm, "ci", "--no-audit", "--no-fund"]);
    if (r.code === 0) writeFileSync(stampPath, `${hash}\n`);
    return { ...r, note: "npm ci (lockfile changed)" };
  });

  // phase 1: CPU legs concurrently
  await Promise.all([
    leg("types", () => runCaptured([npm, "run", "check"])),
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
        out: bad.map((r) => `--- ${r.leaf}\n${r.out.split("\n").slice(-25).join("\n")}`).join("\n"),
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
      const cov = /line coverage ([\d.]+%)/.exec(r.out)?.[0] ?? "";
      const note = [mode, shard ? `shard ${shard.i}/${shard.n}` : "", summary, cov, `${workers} workers`]
        .filter(Boolean).join(", ");
      return { ...r, note };
    });
  }

  const wall = (Date.now() - wallStart) / 1000;
  console.log("\n[gate] leg timings");
  for (const r of rows) console.log(`[gate]   ${r.leg.padEnd(12)} ${r.secs.toFixed(1).padStart(7)}s  ${r.code === 0 ? "PASS" : "FAIL"}${r.note ? `  ${r.note}` : ""}`);
  console.log(`[gate] wall ${wall.toFixed(1)}s  verdict ${fail ? "FAIL" : "PASS"}`);
  process.exitCode = fail;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(`[gate] ${err.stack ?? err}`); process.exitCode = 1; });
}
