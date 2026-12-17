/// <reference types="node" />
// Round 18 Lane F pins (plane18/cr-ui-bridge) — ui/dialogs/a11y/bridge/
// host-fetch/plugins-live/rust-live OPEN rows not re-derived in Round 17,
// each verified on origin/main 31fd7ca8 this lane:
//  - Low#61 (plugins-live): isolation payload sizing walks invoke caller
//    getters BEFORE revocation arming / AFTER the settle liveness check,
//    so a getter teardown neither stops dispatch nor blocks delivery.
//  - Low#157 (bridge/updates): latestVersion races main.json() then calls
//    body.cancel() on the locked stream — rejects, read continues.
//  - Low#161 (bridge/updates): fallback offer compares isNewer before
//    isValidVersion, so "3.0.x" is offered as newer than 2.0.40.
//  - Low#158 (rust-live): updater claims the armed slot before extraction
//    but spawns the helper after; a second window's forced quit on
//    "already staged" kills staging before any helper exists.
//  - Hunt (dialogs/keyboard): convert-to-nested sheet — text fields inside
//    the panel, but its window keydown has no composing / defaultPrevented
//    / in-field guard (the import-sheet class fixed for one sheet in
//    Round 17 #282 H1; this sheet was not in that fix).
//  - Low#53 (pickers): canceled cell-menu image pick leaves imageTargetRef
//    set; the inspector's Add Image label reopens the same input and
//    inherits the stale cell.
// Controls (pass on base and head): Low#50/#51 already fixed on main,
// Low#64 production listener correct (row is shared-checks test
// strengthening, Atlas-owned — checks.ts untouched here), bridge
// redirect-spelling beyond open #274 (strips) / #261 (validator) probed
// exhausted. Standalone: `node --import tsx tests/plane18/f.ts`.
import { strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { linkedImageMimeForBytes, pathBasename } from "../../src/lib/linked-image";
import { latestVersion } from "../../src/lib/version";
import { CapabilityDeniedError } from "../../src/plugins/capabilities";
import {
  clearLiveGrantedPermissions,
  interceptPluginCall,
  launchPluginWebview,
  setLiveGrantedPermissions,
  teardownAllPluginWebviews,
  teardownPluginWebview,
} from "../../src/plugins/isolation";
import { validateHostFetchArgs } from "../../src/plugins/host-fetch";
import { checkForUpdates, type UpdateDeps } from "../../src/updates";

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
const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
async function loadHelper<T>(path: string, name: string, fallback: T): Promise<T> {
  try {
    const mod = (await import(path)) as Record<string, unknown>;
    return typeof mod[name] === "function" ? (mod[name] as T) : fallback;
  } catch {
    return fallback;
  }
}
type ConvertKey = (e: {
  key: string;
  isComposing: boolean;
  defaultPrevented: boolean;
  targetIsButton: boolean;
  targetIsField: boolean;
  inPanel: boolean;
}) => string | null;
// Base behaviour of the convert-to-nested handler (no IME/consumed/field
// guard) as the fallback, so base runs fail assertions, not imports.
const convertKeyBase: ConvertKey = (e) =>
  e.key === "Escape" ? "cancel" : e.key === "Enter" && !e.targetIsButton && e.inPanel ? "convert" : null;
const convertToNestedKeyAction = await loadHelper<ConvertKey>(
  "../../src/components/convert-to-nested-dialog",
  "convertToNestedKeyAction",
  convertKeyBase,
);

// ── §A Low#61: liveness must survive payload-getter side effects ─────────
const PID = "plane18-f61";
function cleanup61(): void {
  teardownAllPluginWebviews();
  clearLiveGrantedPermissions(PID);
}
function launch61() {
  cleanup61();
  const record = {
    manifest: {
      id: PID,
      name: "Plane18 F61",
      version: "1.0.0",
      apiVersion: "3.0",
      author: "plane18",
      license: "MIT",
      permissions: ["read-table"],
      entry: "entry.js",
    },
    status: "enabled",
    grantedPermissions: ["read-table"],
  } as unknown as Parameters<typeof launchPluginWebview>[0];
  const launched = launchPluginWebview(record, { source: "// f61", isEnabled: () => true });
  if (!("session" in launched)) throw new Error(`launch failed: ${launched.error}`);
  return launched.session;
}
try {
  // Control: an ordinary granted call delivers (pass base + head).
  {
    const session = launch61();
    let calls = 0;
    const host = async () => {
      calls++;
      return { ok: true };
    };
    const out = await interceptPluginCall(session, "titer.readTable", {}, host);
    check("A1 control: ordinary granted call delivers", calls === 1 && (out as { ok: boolean }).ok === true);
  }
  // Args getter tears the session down during sizing: dispatch must not
  // start. Base starts host work (host called) — the settle check only
  // blocks delivery, not the side effect.
  {
    const session = launch61();
    let calls = 0;
    const host = async () => {
      calls++;
      return { ok: true };
    };
    const args: Record<string, unknown> = {};
    Object.defineProperty(args, "boom", {
      enumerable: true,
      get() {
        teardownPluginWebview(PID);
        return 1;
      },
    });
    let denied = false;
    try {
      await interceptPluginCall(session, "titer.readTable", args, host);
    } catch (err) {
      denied = err instanceof CapabilityDeniedError;
    }
    check("A2 args-getter teardown: host never dispatched, denial", denied && calls === 0, `calls=${calls} denied=${denied}`);
  }
  // Args getter narrows live grants during sizing: dispatch must use the
  // refreshed grants, not the ctx captured before the walk.
  {
    const session = launch61();
    let calls = 0;
    const host = async () => {
      calls++;
      return { ok: true };
    };
    const args: Record<string, unknown> = {};
    Object.defineProperty(args, "boom", {
      enumerable: true,
      get() {
        setLiveGrantedPermissions(PID, []);
        return 1;
      },
    });
    let denied = false;
    try {
      await interceptPluginCall(session, "titer.readTable", args, host);
    } catch (err) {
      denied = err instanceof CapabilityDeniedError;
    }
    check("A3 args-getter grant-narrowing: refreshed grants deny pre-dispatch", denied && calls === 0, `calls=${calls} denied=${denied}`);
  }
  // Result getter tears the session down during result sizing (after the
  // settle recheck): delivery must still be blocked.
  {
    const session = launch61();
    const evil: Record<string, unknown> = {};
    Object.defineProperty(evil, "boom", {
      enumerable: true,
      get() {
        teardownPluginWebview(PID);
        return 1;
      },
    });
    const host = async () => evil;
    let denied = false;
    let delivered = false;
    try {
      await interceptPluginCall(session, "titer.readTable", {}, host);
      delivered = true;
    } catch (err) {
      denied = err instanceof CapabilityDeniedError;
    }
    check("A4 result-getter teardown: result not delivered", denied && !delivered && session.calls === 0, `denied=${denied} delivered=${delivered} calls=${session.calls}`);
  }
  // Control: a benign enumerable getter (no side effect) still delivers.
  {
    const session = launch61();
    const args: Record<string, unknown> = {};
    Object.defineProperty(args, "fine", { enumerable: true, get: () => 2 });
    const out = await interceptPluginCall(session, "titer.readTable", args, async () => ({ ok: true }));
    check("A5 control: benign getter arg delivers", (out as { ok: boolean }).ok === true);
  }
} finally {
  cleanup61();
}

// ── §B Low#157: timeout must cancel the underlying read ──────────────────
// The fetch stub answers fast for controls; the hung-drip behaviour is
// pinned by source contract here (owned reader cancelled on timeout —
// the locked-stream body.cancel() rejects and the read continues) and
// was probed behaviourally both ways in a disposable /tmp harness
// (custom ReadableStream cancel flag, 10s budget) for the PR body.
{
  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ version: "1.2.0" }));
    strictEqual(await latestVersion(), "1.2.0");
    check("B1 control: latestVersion returns the version", true);
    globalThis.fetch = async () => new Response(null, { status: 403 });
    let refused = false;
    try {
      await latestVersion();
    } catch (err) {
      refused = err instanceof Error && /GitHub answered 403/.test(err.message);
    }
    check("B2 control: non-OK answer refuses", refused);
  } finally {
    globalThis.fetch = realFetch;
  }
  const versionTs = src("src/lib/version.ts");
  check(
    "B3 timeout cancels via an owned reader, not the locked body",
    versionTs.includes("getReader()") && versionTs.includes("reader.cancel()") && !versionTs.includes("main.body?.cancel()"),
    "expected getReader + reader.cancel and no main.body?.cancel()",
  );
  check(
    "B4 control: checks.ts source contracts preserved",
    versionTs.includes("await fetchWithTimeout(MAIN_PACKAGE)") &&
      (versionTs.match(/await fetch\(/g) ?? []).length === 1 &&
      versionTs.includes("signal: controller.signal"),
  );
}

// ── §C Low#161: malformed fallback must never be offered ─────────────────
async function fallbackRun(latest: unknown, channelError: string | null) {
  const offered: string[] = [];
  const alerts: string[] = [];
  const deps = {
    isNative: true,
    isMacOs: () => true,
    appVersion: async () => "2.0.40",
    fetchChannelManifest: async () => null,
    lastChannelFetchError: () => channelError,
    latestVersion: async () => latest,
    askToUpdate: async (v: string) => {
      offered.push(v);
      return false;
    },
    askToDownloadManually: async () => false,
    askToRetryUpdate: async () => false,
    downloadUpdate: async () => "/tmp/x.zip",
    applyUpdate: async () => "/tmp/x.zip",
    openLink: () => undefined,
    alert: async (title: string) => void alerts.push(title),
    quitApp: async () => undefined,
    noteOfferedVersion: (v: string) => void offered.push(`noted:${v}`),
  } as unknown as UpdateDeps;
  const decided = await checkForUpdates(false, deps);
  return { offered, alerts, decided };
}
{
  const bad = await fallbackRun("3.0.x", null);
  check(
    "C1 malformed fallback 3.0.x is not offered (loud, no decision)",
    bad.offered.length === 0 && bad.decided === false && bad.alerts.some((t) => t.includes("Couldn't Check")),
    JSON.stringify(bad),
  );
  const badCh = await fallbackRun("3.0.x", "offline");
  check(
    "C2 malformed fallback + channel error: no offer, no verdict",
    badCh.offered.length === 0 && badCh.decided === false,
    JSON.stringify(badCh),
  );
  const good = await fallbackRun("2.0.41", null);
  check(
    "C3 control: valid newer fallback still offered + recorded",
    good.offered.includes("2.0.41") && good.offered.includes("noted:2.0.41") && good.decided === true,
    JSON.stringify(good),
  );
  const same = await fallbackRun("v2.0.40", null);
  check(
    "C4 control: equal fallback reads up to date, no offer",
    same.offered.length === 0 && same.alerts.includes("Titer is up to date"),
    JSON.stringify(same),
  );
}

// ── §D Low#158: staging != staged — never quit into an unspawned helper ──
{
  const updatesTs = src("src/updates.ts");
  const stagingAt = updatesTs.indexOf("already staging");
  const stagedAt = updatesTs.indexOf("already staged");
  const stagingBranch = stagingAt >= 0 ? updatesTs.slice(stagingAt, stagedAt > stagingAt ? stagedAt : undefined) : "";
  check(
    "D1 updates.ts: 'already staging' branch precedes staged and never quits",
    stagingAt >= 0 && stagedAt > stagingAt && !stagingBranch.includes("quitApp") && stagingBranch.includes("return"),
    `stagingAt=${stagingAt} stagedAt=${stagedAt}`,
  );
  const updaterRs = src("src-tauri/src/updater.rs");
  check(
    "D2 updater.rs: claim distinguishes staging (helper not started) from staged",
    updaterRs.includes("already staging") && updaterRs.includes("helper_started"),
    "expected helper_started flag + distinct staging refusal",
  );
  check(
    "D3 control: staged branch still quits when forced (helper armed)",
    /already staged[\s\S]{0,400}if \(forced\) await deps\.quitApp\(\)/.test(updatesTs),
  );
}

// ── §E Hunt: convert-to-nested sheet key guards (IME / consumed / field) ─
{
  const base = { isComposing: false, defaultPrevented: false, targetIsButton: false, targetIsField: false, inPanel: true };
  check("E1 composing Escape in a name field holds the sheet", convertToNestedKeyAction({ ...base, key: "Escape", isComposing: true, targetIsField: true }) === null);
  check("E2 composing Enter (candidate confirm) never converts", convertToNestedKeyAction({ ...base, key: "Enter", isComposing: true, targetIsField: true }) === null);
  check("E3 already-consumed Escape is left alone", convertToNestedKeyAction({ ...base, key: "Escape", defaultPrevented: true }) === null);
  check("E4 plain Enter inside a text/number field never converts", convertToNestedKeyAction({ ...base, key: "Enter", targetIsField: true }) === null);
  check("E5 control: plain Escape still cancels", convertToNestedKeyAction({ ...base, key: "Escape" }) === "cancel");
  check("E6 control: plain Enter on the panel still converts", convertToNestedKeyAction({ ...base, key: "Enter" }) === "convert");
  check("E7 control: Enter on a button never converts", convertToNestedKeyAction({ ...base, key: "Enter", targetIsButton: true }) === null);
  const dialogTsx = src("src/components/convert-to-nested-dialog.tsx");
  check(
    "E8 handler consults the guard with composing + field state",
    dialogTsx.includes("convertToNestedKeyAction") && dialogTsx.includes("isComposing") && dialogTsx.includes("HTMLTextAreaElement"),
    "expected helper call wired to e.isComposing and field targets",
  );
}

// ── §F Low#53: inspector pick must not inherit a canceled menu pick ──────
{
  const figureView = src("src/views/figures/figure-view.tsx");
  check(
    "F1 inspector open clears stale target; menu pick marked to keep its own",
    figureView.includes("imagePickFromMenuRef") &&
      /onClick=\{\(\) => \{[\s\S]{0,400}imageTargetRef\.current = undefined/.test(figureView) &&
      figureView.includes("imagePickFromMenuRef.current = true"),
    "expected input onClick clearing imageTargetRef unless the menu marked the pick",
  );
  check(
    "F2 control: cell-menu pick still sets its explicit target",
    figureView.includes("imageTargetRef.current = at"),
  );
}

// ── §G Bridge redirect-spelling exhaustion (controls; #274/#261 claim) ───
{
  const norm = validateHostFetchArgs({ url: "https://a.example/x", method: " post " });
  check("G1 control: method spelling normalised (redirect POST compare safe)", norm.method === "POST");
  let blocked = false;
  try {
    validateHostFetchArgs({ url: "https://a.example/x", headers: { Cookie: "a=b" } });
  } catch {
    blocked = true;
  }
  check("G2 control: exact blocked header still rejected", blocked);
  const hostFetch = src("src/plugins/host-fetch.ts");
  check(
    "G3 control: redirect Location read case-insensitively + revalidated as URL",
    hostFetch.includes('res.headers.get("location")') && hostFetch.includes("new URL(location, currentUrl)"),
  );
  const rustHop = src("src-tauri/src/plugin_fetch.rs");
  check(
    "G4 control: Rust hop trims/lowercases + skips blocked names (#261 domain)",
    rustHop.includes("name.trim().to_ascii_lowercase()") && rustHop.includes("BLOCKED_HEADERS"),
  );
}

// ── §H Low#50/#51 already-fixed controls (CLOSE-main evidence) ────────────
{
  check("H1 control Low50: POSIX backslash stays literal in basename", pathBasename("/lab/gel\\x.png") === "gel\\x.png");
  const goodSvg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>');
  check("H2 control Low51: well-formed SVG accepted", linkedImageMimeForBytes("x.svg", goodSvg) === "image/svg+xml");
  let rejected = false;
  try {
    linkedImageMimeForBytes("x.svg", new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><rect></svg>'));
  } catch {
    rejected = true;
  }
  check("H3 control Low51: mismatched-tag SVG rejected", rejected);
}

// ── §I Low#64 production control (row stays Atlas checks.ts wiring) ──────
{
  const view = src("src/plugins/isolation-view.tsx");
  check(
    "I1 control: frame listener enforces event.source provenance",
    view.includes("event.source !== frame.contentWindow"),
  );
}

console.log(`\nplane18/f: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
