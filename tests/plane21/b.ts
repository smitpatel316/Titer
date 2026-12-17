// Round 21 Lane B — CodeRabbit security remainder (Low#2/3/4/5/7 + Low#64).
// Base: origin/main 3219c06a (2.7.0). Branch: plane21/cr-security-remainder.
// Rows (all coderabbitai[bot] on PR #8 except Low#64 on PR #53):
//  - Low#2  r4852196953 probe loads absent fixture files (probe.swift:132
//    index.html, :70 plugin-modified.html). FIX: commit both assets.
//  - Low#3  r4852196960 sbs_stage records sha256 with no provenance check.
//    FIX (scoped): optional expected sha256 (arg 3 / SBS_EXPECTED_SHA256)
//    enforced before staging state is published; unset = loud warning.
//  - Low#4  r4852196965 Xvfb -listen tcp -ac unauthenticated display.
//    FIX: per-run xauth cookie (-auth + XAUTHORITY), fail closed w/o xauth.
//  - Low#5  r4861705060 actions: write retained on windows/linux jobs.
//    FIX: remove grant (upload-artifact uses ACTIONS_RUNTIME_TOKEN).
//  - Low#7  r4861705132 mac-gate absent-before branch rm -f LIVE_DISCOVERY
//    with no ownership check. FIX: delete only when the installed app is
//    not running and mtime >= proof-open epoch; else preserve + abort leg.
//  - Low#64 r4921538503 checks.ts frame-provenance pin is regex-only.
//    Production (isolation-view.tsx:136, plugin-isolation.js:178) already
//    enforces source checks — VERIFICATION pin only: behavioural vm test
//    driving the shipped frame script (stranger init ignored). Passes on
//    base by design; Atlas disposition = wire lane pin into shared gate.
//
// Low#2/3/4/5/7 pins are LABELLED source-contract tests (the fixed files
// are a Swift probe fixture, shell harnesses, and CI YAML — none runnable
// headless here): FAIL on base 3219c06a, PASS on head. Low#64 is a true
// behavioural test (vm), PASS on base and head.
//
// Run: node --import tsx tests/plane21/b.ts   (from repo root)
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
const pathOf = (rel: string) => join(root, rel);

let pass = 0;
const failures: string[] = [];
function check(name: string, fn: () => void): void {
  try {
    fn();
    pass++;
    process.stdout.write(`PASS ${name}\n`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    failures.push(`${name}: ${msg}`);
    process.stdout.write(`FAIL ${name}: ${msg}\n`);
  }
}
function ok(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}
function includes(haystack: string, needle: string, msg: string): void {
  ok(haystack.includes(needle), `${msg} (missing: ${needle})`);
}
function excludes(haystack: string, needle: string, msg: string): void {
  ok(!haystack.includes(needle), `${msg} (still present: ${needle})`);
}
function before(haystack: string, first: string, second: string, msg: string): void {
  const a = haystack.indexOf(first);
  const b = haystack.indexOf(second);
  ok(a !== -1 && b !== -1 && a < b, `${msg} (first@${a} second@${b})`);
}

// ── Low#2: probe fixture assets ────────────────────────────────────────────
function stripHtmlComments(html: string): string {
  let out = "";
  let rest = html;
  for (;;) {
    const start = rest.indexOf("<!--");
    if (start === -1) return out + rest;
    const end = rest.indexOf("-->", start);
    if (end === -1) return out + rest;
    out += rest.slice(0, start);
    rest = rest.slice(end + 3);
  }
}
function hasInlineScript(html: string): boolean {
  const markup = stripHtmlComments(html).toLowerCase();
  let at = markup.indexOf("<script");
  while (at !== -1) {
    const tagEnd = markup.indexOf(">", at);
    if (tagEnd === -1) return true;
    if (!markup.slice(at, tagEnd).includes("src=")) return true;
    at = markup.indexOf("<script", tagEnd);
  }
  return false;
}

check("Low#2 index.html commits the probe host page (sandboxed #plugin frame + host.js driver, no inline script)", () => {
  const rel = "qa/labforge-598/fixture/index.html";
  ok(existsSync(pathOf(rel)), `${rel} absent`);
  const html = read(rel);
  includes(html, 'id="plugin"', "host page must provide the #plugin frame host.js queries");
  ok(/sandbox="[^"]*allow-scripts/.test(html), "frame must be sandboxed with allow-scripts");
  includes(html, "plugin-isolation.html", "frame must load the isolation document");
  includes(html, 'src="./host.js"', "host page must load host.js in the host page (its tail driver posts the embedded source; fetching host.js whole into the frame throws there)");
  ok(!hasInlineScript(html), "no inline <script> allowed (shipped CSP has no script unsafe-inline)");
  const host = read("qa/labforge-598/fixture/host.js");
  includes(host, 'querySelector("#plugin")', "host.js tail driver must query #plugin in the host page");
  includes(host, "titer-plugin-init", "host.js tail driver must post titer-plugin-init with the embedded source");
  ok(!existsSync(pathOf("qa/labforge-598/fixture/probe-host.js")), "probe-host.js must not be fetched into the frame (whole-file init throws in the empty frame document)");
  includes(read("qa/labforge-598/probe.swift"), "tauri://localhost/index.html", "probe entry load must stay index.html");
});

check("Low#2 plugin-modified.html exists and its inline bootstrap differs from plugin-hash.html", () => {
  const rel = "qa/labforge-598/fixture/plugin-modified.html";
  ok(existsSync(pathOf(rel)), `${rel} absent`);
  const inlineScript = (h: string) => {
    const m = h.match(/<script>([\s\S]*?)<\/script>/);
    return m ? m[1] : "";
  };
  const modified = inlineScript(read(rel));
  const hashed = inlineScript(read("qa/labforge-598/fixture/plugin-hash.html"));
  ok(modified.length > 100 && hashed.length > 100, "both files must carry an inline bootstrap");
  ok(modified !== hashed, "modified bootstrap bytes must differ (sha256 CSP must reject it)");
  ok(modified.length === hashed.length, "modified file must be the hash file with tampered bytes, not a resized copy");
  includes(modified, "titer-plugin-ready", "modified file is tampered, not amputated");
});

// ── Low#3: sbs_stage provenance ────────────────────────────────────────────
check("Low#3 sbs_stage enforces an expected sha256 before publishing staging state", () => {
  const sh = read("qa/side-by-side-v1/harness/run-linux-side-by-side.sh");
  includes(sh, "SBS_EXPECTED_SHA256", "expected-sha256 input (arg 3 or env) must exist");
  includes(sh, "sha256 mismatch", "mismatch must be reported");
  before(sh, "sha256 mismatch", '> "$SBS_RUN_DIR/manifest.txt"', "mismatch reject must precede manifest/staging publish");
  before(sh, "sha256 mismatch", 'SBS_BINARY="$candidate_binary"', "candidate must be hashed in a local and staging globals published only after validation (a refused stage leaves the prior staged run intact)");
  includes(sh, "expected_sha256:", "manifest must record the expected provenance value");
});

// ── Low#4: Xvfb authentication ─────────────────────────────────────────────
check("Low#4 Xvfb requires an auth cookie (no -ac unauthenticated TCP display)", () => {
  const sh = read("qa/side-by-side-v1/harness/run-linux-side-by-side.sh");
  const xvfbLine = sh.split("\n").find((l) => /^\s*Xvfb\s/.test(l)) ?? "";
  ok(xvfbLine.length > 0, "Xvfb invocation line must exist");
  excludes(xvfbLine, " -ac", "Xvfb must not disable access control");
  includes(sh, "command -v xauth", "xauth presence must be checked");
  includes(sh, "command -v mcookie", "cookie must be generated locally with mcookie (xauth generate contacts the unstarted server and fails on a fresh display)");
  includes(sh, 'xauth -f "$SBS_XAUTH" add', "cookie must be installed with xauth add, not generate");
  excludes(sh, '"$SBS_XAUTH" generate', "xauth generate must not be used (it contacts the not-yet-started display)");
  includes(sh, "sbs-xauth-$SBS_DISPLAY_NUM-$$-$RANDOM", "cookie path must be unique per start so one run never removes another run's credential");
  includes(sh, "-auth", "Xvfb must take a per-run -auth cookie file");
  includes(sh, "XAUTHORITY", "harness clients must receive the cookie via XAUTHORITY");
  includes(sh, "refusing", "missing xauth must fail closed, never fall back to -ac");
});

// ── Low#5: release.yml token scope ─────────────────────────────────────────
check("Low#5 release.yml grants no actions: write (artifact upload uses the runtime token)", () => {
  const yml = read(".github/workflows/release.yml");
  excludes(yml, "actions: write", "no job may retain the unused actions: write grant");
  ok((yml.match(/actions\/upload-artifact@/g) ?? []).length === 2, "both artifact uploads must remain");
  ok((yml.match(/contents: read/g) ?? []).length >= 5, "least-privilege contents: read stays on every job");
});

// ── Low#7: mac-gate discovery ownership ────────────────────────────────────
check("Low#7 mac-gate deletes absent-before discovery only under an ownership guard", () => {
  const sh = read("scripts/mac-gate.sh");
  includes(sh, "PROOF_OPEN_EPOCH", "proof-open epoch must be recorded for the mtime guard");
  includes(sh, "ownership unverified", "unverifiable ownership must preserve + abort, not delete");
  includes(sh, "mac-dmg-proof-discovery-superseded-", "unverified discovery must be moved aside out of the live path (leaving it in place lets a retry back it up as the original and PASS with a stale proof endpoint)");
  before(sh, "PROOF_OPEN_EPOCH=", 'rm -f "$LIVE_DISCOVERY"', "ownership guard must be armed before any LIVE_DISCOVERY delete");
  includes(sh, "DMG_PROOF_ABORTED proof app still alive", "existing F5 still-alive abort must remain");
});

// ── Low#64: behavioural frame-script provenance (vm) ───────────────────────
const ENTRY = "globalThis.__plane21Marker = (globalThis.__plane21Marker || 0) + 1;";
function loadFrame() {
  const src = read("public/plugin-isolation.js");
  const listeners: Array<(e: { source: unknown; data: unknown }) => void> = [];
  const parentPosts: Array<{ type?: string }> = [];
  const parent = {
    postMessage: (m: { type?: string }) => {
      parentPosts.push(m);
    },
  };
  const win: Record<string, unknown> = {
    parent,
    addEventListener: (_t: string, fn: (e: { source: unknown; data: unknown }) => void) => {
      listeners.push(fn);
    },
  };
  const sandbox: Record<string, unknown> = { window: win, console };
  createContext(sandbox);
  runInContext(src, sandbox, { filename: "plugin-isolation.js" });
  const dispatch = (source: unknown, data: unknown) => {
    for (const fn of listeners) fn({ source, data });
  };
  const marker = () => (sandbox as { __plane21Marker?: number }).__plane21Marker;
  return { win, parent, parentPosts, dispatch, marker };
}

check("Low#64 frame script ignores a stranger-source init (behavioural, vm)", () => {
  const { win, parentPosts, dispatch, marker } = loadFrame();
  ok(parentPosts.some((m) => m.type === "titer-plugin-ready"), "frame must announce ready on load");
  dispatch({ stranger: true }, { type: "titer-plugin-init", pluginId: "example.x", source: ENTRY, commands: [] });
  ok(marker() === undefined, "stranger init must not execute the entry source");
  ok(win.titer === undefined, "stranger init must not build window.titer");
});

check("Low#64 frame script executes a parent init exactly once (behavioural, vm)", () => {
  const { parent, dispatch, marker } = loadFrame();
  const init = { type: "titer-plugin-init", pluginId: "example.x", source: ENTRY, commands: [] };
  dispatch(parent, init);
  ok(marker() === 1, `parent init must execute entry once (marker=${String(marker())})`);
  dispatch(parent, init);
  ok(marker() === 1, "identical re-delivered init must be a no-op");
});

process.stdout.write(`\nplane21/b: ${pass} passed, ${failures.length} failed\n`);
if (failures.length > 0) process.exit(1);
