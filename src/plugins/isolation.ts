// Plugin Isolation webview — marketplace M5 (seq 437).
//
// The first execution path for third-party plugin JS. Until this lane
// the loader never ran plugin code at all (loader.ts); this module is
// where it starts running, and the guard is wired in from the start.
//
// ── The honest line ──────────────────────────────────────────────────────
// There is no true JS sandbox in a desktop webview. The model is a
// CAPABILITY BOUNDARY, not a sandbox: plugin JS runs in a separate frame
// whose only way to reach the host is the intercepted `titer.*` bridge
// below, and every call through that bridge is checked against the
// plugin's granted permissions before anything runs. A plugin that
// finds a way around the boundary is not contained by it. Every UI
// string this lane adds says so — see PLUGIN_SAFETY_NOTICE, rendered
// by `PluginIsolationNotice` (isolation-view.tsx).
//
// ── What this is, and what it is not ─────────────────────────────────────
// The frame is a sandboxed `<iframe sandbox="allow-scripts">` (no
// `allow-same-origin`, so the frame has an opaque origin and no DOM
// access to the app) whose document is the bundled static asset
// `public/plugin-isolation.html` (PLUGIN_WEBVIEW_FRAME_URL). The asset
// holds the bridge as ONE inline `<script>`: the Vite build inlines
// `public/plugin-isolation.js` into the HTML byte for byte (seq 598),
// and Tauri codegen hashes that inline script into the frame asset's
// CSP — an external script is NOT allowed there, because the frame's
// opaque origin never matches `script-src 'self'` on macOS WebKit
// (the old external bootstrap was never requested and the frame never
// emitted ready). The plugin's entry source arrives afterwards by
// `postMessage` (`buildPluginWebviewInit`) and runs via `new Function`,
// allowed by the CSP's `'unsafe-eval'`. The bridge
// exposes `window.titer` — `call` plus one method per command in the
// closed catalogue — and each method only `postMessage`s the call to the
// host. The host side — the IPC interceptor `interceptPluginCall` — is
// the Tauri Isolation pattern's inspection point: it checks the call
// before it reaches Rust, and only forwards it when the guard allows it.
//
// What it does:
//   - runs plugin JS in a separate frame, never in the app's own window;
//   - routes every plugin `titer.*` call through `dispatchPluginCommand`
//     (ipc-guard.ts) with the calling plugin's granted permissions —
//     the ONLY path plugin calls may take;
//   - denies, fail-closed, undeclared calls, declared-but-ungranted
//     calls, unknown commands, and any call from a torn-down or
//     disabled plugin's frame;
//   - tears a plugin's frame down the moment the plugin is disabled or
//     uninstalled, so no orphan execution survives it.
//
// What it does NOT do:
//   - it is not a sandbox (see the honest line above);
//   - it does not create a separate OS-level webview window — the frame
//     is an iframe inside the app window, which is the web-side form of
//     the Isolation pattern's separate frame;
//   - it never calls the host seams itself. Table/analysis work reaches
//     the host through the handler the caller supplies — the app wires
//     that handler to the existing dispatch seam in
//     src/store/mcp-dispatch.ts for table/analysis work, and to the
//     Tauri dialog commands in src/native.ts for file dialogs. Plugin
//     calls must NEVER go directly to either seam: the guard is the
//     only path in, and this module deliberately imports neither seam.
//     The MCP job channel itself (Rust → `mcp-run-job` → the dispatch
//     seam) is the user's own agent, not plugin code, so the guard is
//     NOT wired into the dispatch seam — that would check plugin grants
//     against the user's own jobs (see ipc-guard.ts).
//   - no Rust/native code from third parties — JS/TS + R only, as the
//     loader already enforces. No new Rust surface was needed: the
//     whole lane is TypeScript.
//
// ── Lifecycle ────────────────────────────────────────────────────────────
// A frame exists only while its plugin is enabled: `launchPluginWebview`
// refuses a disabled (or pending-review, or incompatible) record — via
// M4's `checkPluginDependency` (workflow-dependency.ts), reused here
// rather than a third copy of the check — and `onPluginDisabled` /
// `onPluginUninstalled` tear the frame down. The loader calls those
// hooks itself from `disablePlugin` (loader.ts), and the marketplace
// store calls them from its own disable/uninstall paths too, so no
// disable path can leave a frame running (Round 2 Issue 5, seq 469);
// the interceptor also re-checks liveness against the live registry on
// every call, so a frame whose plugin was disabled without the hook
// still denies on its next call and tears itself down. The view
// component (isolation-view.tsx) owns NO teardown: its effect cleanup
// only drops the `message` listener, so React StrictMode's mount →
// cleanup → remount never mutates the externally owned session
// (seq 475) — teardown belongs to the launcher / disable / uninstall
// paths, never to a component cleanup that React may run speculatively.

import { dispatchPluginCommand, requirePluginCommand } from "./ipc-guard";
import { sha256HexSync, verifyRecordAttestation, type PinnedPublisherKey } from "./publisher-attestation";
import { checkCapability, CapabilityDeniedError, KNOWN_COMMANDS, type TiterCommand } from "./capabilities";
import type { PluginPermission } from "./manifest";
import type { PluginRecord } from "./loader";
import { checkPluginDependency } from "./workflow-dependency";

/** The honest line, in full — the single source for every UI string
 *  this lane adds (dialog, settings, listing copy). */
export const PLUGIN_SAFETY_NOTICE =
  "Plugins run behind a capability boundary, not a sandbox: a plugin can only call the Titer commands you grant it, " +
  "and nothing else. There is no true JS sandbox in a desktop webview — a plugin that finds a way around the " +
  "boundary is not contained by it, so only enable plugins from authors you trust.";

/** The per-plugin form of the honest line, for a listing or a frame header. */
export function isolationNoticeForPlugin(name: string): string {
  return `Plugin “${name}”: ${PLUGIN_SAFETY_NOTICE}`;
}

/** The listing/settings form of the honest line. */
export function pluginListingSafetyLine(name: string): string {
  return isolationNoticeForPlugin(name);
}

/**
 * The iframe sandbox tokens: scripts only. No `allow-same-origin`, so
 * the frame gets an opaque origin and cannot reach the app's DOM, its
 * storage, or its Tauri bridge — its only host access is the
 * `postMessage` bridge to `interceptPluginCall`.
 *
 * That opaque origin is also why the release CSP lists the app's asset
 * origins explicitly in `script-src` (tauri.conf.json) instead of
 * relying on `'self'` alone: `'self'` matches only when the script
 * URL's origin equals the DOCUMENT's origin, and an opaque origin
 * equals nothing, so `'self'` alone refuses the frame's own bundled
 * script (`./plugin-isolation.js`). The explicit host-sources allow
 * exactly the origins `'self'` already allowed for the app document —
 * the Tauri asset origin in release, the Vite dev server in dev — and
 * no third party. `allow-same-origin` would "fix" the same block by
 * giving the frame the app's origin, but it would also let plugin JS
 * reach the app's DOM directly, bypassing the bridge — never do that.
 */
export const PLUGIN_WEBVIEW_SANDBOX = "allow-scripts";

/**
 * The Isolation frame's URL: the bundled static asset
 * `public/plugin-isolation.html`. Vite copies `public/` into `dist`, so
 * this is same-origin in dev (the Vite server) and in release (the Tauri
 * asset protocol); the Vite build inlines the bridge script into the
 * HTML (seq 598) and Tauri codegen hashes that inline script into the
 * frame asset's CSP. The frame is NOT a `srcDoc` document: `srcDoc`
 * inline `<script>`s are blocked by that CSP (no `'unsafe-inline'`).
 */
export const PLUGIN_WEBVIEW_FRAME_URL = "/plugin-isolation.html";

/** Host → frame: deliver the plugin id, entry source, and command
 *  catalogue. The frame builds `window.titer` from `commands` and runs
 *  `source` via `new Function`. */
export const PLUGIN_WEBVIEW_INIT_TYPE = "titer-plugin-init";

/** Frame → host: the frame's script has loaded and is waiting for init.
 *  The host answers with a `PLUGIN_WEBVIEW_INIT_TYPE` message (and also
 *  posts init on the iframe's load event — whichever lands first wins;
 *  the frame ignores a duplicate init). */
export const PLUGIN_WEBVIEW_READY_TYPE = "titer-plugin-ready";

/** Frame → host: the delivered entry source threw while running. The
 *  host shows a visible, sanitized error + Retry (see isolation-view).
 *  The frame posts only the (truncated) error message — never the entry
 *  source. */
export const PLUGIN_WEBVIEW_ERROR_TYPE = "titer-plugin-error";

/** How long the host waits for `titer-plugin-ready` after the frame
 *  mounts before it reports the panel as not started (seq 598). The
 *  frame loads a local asset, so ready normally arrives in well under
 *  a second; the bound is generous, not a poll. */
export const PLUGIN_WEBVIEW_READY_TIMEOUT_MS = 10_000;

/** The frame's error report (see `PLUGIN_WEBVIEW_ERROR_TYPE`). */
export interface PluginWebviewError {
  type: typeof PLUGIN_WEBVIEW_ERROR_TYPE;
  pluginId: string;
  /** Truncated error message from the entry — rendered as text only. */
  error: string;
}

/** The host → frame init payload (see `PLUGIN_WEBVIEW_INIT_TYPE`). */
export interface PluginWebviewInit {
  type: typeof PLUGIN_WEBVIEW_INIT_TYPE;
  pluginId: string;
  /** The plugin's entry source, delivered verbatim — never embedded in
   *  HTML, so it needs no `<script>` escaping at all. */
  source: string;
  /** The closed command catalogue: the frame builds one `window.titer`
   *  method per command, so the catalogue stays defined once, here. */
  commands: readonly string[];
}

/**
 * Build the init payload for a frame: the plugin id, its entry source
 * verbatim, and the closed command catalogue. Pure — the view posts the
 * result to the frame on load / on `titer-plugin-ready`.
 */
export function buildPluginWebviewInit(source: string, pluginId: string): PluginWebviewInit {
  return {
    type: PLUGIN_WEBVIEW_INIT_TYPE,
    pluginId,
    source,
    commands: [...KNOWN_COMMANDS],
  };
}

/** FNV-1a 32-bit hash, hex — a short stable digest for a frame key, not
 *  a security hash. The source is hashed, never embedded in the key. */
function frameKeyHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * The iframe's React key for a session (BUG-REPORT #11 remainder).
 * `key={session.pluginId}` never remounted the frame when the session
 * was replaced for the same plugin — e.g. the marketplace store
 * re-launching a plugin with a recovered entry source
 * (`launchPluginWebview` tears the old session down and launches a
 * fresh one) — so the frame kept running the old source and the new
 * source was never executed (the frame also ignored re-init; see
 * `public/plugin-isolation.js`). The key therefore covers the whole
 * session identity: plugin id, launch time, and a hash of the entry
 * source. A replaced session remounts the frame, which loads fresh
 * and executes the new source; an unchanged session keeps its key
 * across re-renders (and StrictMode's remount), so the frame is not
 * needlessly reloaded. The frame's re-init handling is the backstop
 * for a source change that arrives without a remount.
 */
export function pluginWebviewFrameKey(session: PluginWebviewSession): string {
  return `${session.pluginId}@${session.launchedAt}#${frameKeyHash(session.source)}`;
}

/** One running plugin frame: the plugin, what it was granted, and whether
 *  it is still alive. `calls` / `denied` are counters for the frame's
 *  lifetime, for diagnostics — not a security log. */
export interface PluginWebviewSession {
  pluginId: string;
  pluginName: string;
  entry?: string;
  /** The plugin's entry source, as loaded. Empty when the plugin ships no
   *  entry file (analysis-only plugins have nothing to execute). */
  source: string;
  /** What the plugin was granted when this frame launched. The
   *  interceptor enforces the LIVE grants (see `resolveLiveGrantedPermissions`),
   *  not this snapshot — a re-enable with fewer permissions narrows the
   *  frame's calls without waiting for a relaunch. */
  grantedPermissions: readonly PluginPermission[];
  /** What the plugin's manifest declared at launch. The interceptor
   *  enforces declared ∩ granted, recomputed per call: a stored grant
   *  broader than this manifest (a narrower upgrade, a downgrade, a
   *  tampered record) grants nothing beyond it. Optional only for
   *  hand-built test sessions; every launched session carries it. */
  declaredPermissions?: readonly PluginPermission[];
  /** The project the host bound this session to (seq 756), fixed at
   *  launch from the app's open project — never from frame-supplied
   *  args. The interceptor passes it to the guard on every call; a
   *  call naming a foreign project denies there. Optional only for
   *  hand-built test sessions; launched sessions carry the binding
   *  the launcher supplied. */
  boundProjectId?: string;
  status: "running" | "torn-down";
  launchedAt: string;
  calls: number;
  denied: number;
  /** Live enabled check, consulted on every intercepted call. Defaults
   *  to the live registry (a disabled plugin unregisters its analyses
   *  at once — loader.ts), so a frame whose plugin was disabled denies
   *  on its next call even if the teardown hook was missed. That
   *  default only sees analysis plugins: a panel-only plugin registers
   *  no analyses, so the registry reads it as disabled and its first
   *  call would tear the session down (seq 463 — LabForge). A caller
   *  launching a panel-only plugin must pass `isEnabled` explicitly;
   *  the marketplace store does, reading its live installed map. */
  checkEnabled: () => boolean;
}

/** Options for launching a frame. */
export interface PluginWebviewLaunchOptions {
  /** The plugin's entry source. Defaults to "" (an analysis-only plugin
   *  with no entry file — the frame runs the bridge and nothing else). */
  source?: string;
  /** The host-bound project for this session (seq 756): the app's open
   *  project at launch. Enforced at the guard on every call — never
   *  updatable from frame args. Omit only in tests/legacy launches. */
  boundProjectId?: string;
  /** Trust root override for the launch attestation re-verification
   *  (seq 755; tests pin an ephemeral root). Defaults to pinned. */
  trustRoot?: Readonly<Record<string, readonly PinnedPublisherKey[]>>;
  /** Override for the live enabled check (tests, or a host with its own
   *  plugin store). Without one the live registry decides. */
  isEnabled?: () => boolean;
}

const activeWebviews = new Map<string, PluginWebviewSession>();

/**
 * Live granted permissions, as last recorded by the loader's enable path
 * (`confirmEnable`, and `launchPluginWebview` below) — the interceptor's
 * source of truth on every call, not the session's launch-time snapshot.
 * A session's `grantedPermissions` is what the plugin was granted when
 * the frame launched; the map is what it is granted NOW. The two agree
 * whenever the loader is the only grant writer (it is: grants change
 * only at `confirmEnable`, and `disablePlugin` clears the entry). The
 * map is consulted first and the snapshot is only the fallback for a
 * session the loader never recorded (e.g. a test-built session), so a
 * re-enable with a smaller grant set can never leave an old session
 * enforcing the revoked permissions (Round 2 Issue 5, seq 469).
 */
const liveGrantedPermissions = new Map<string, readonly PluginPermission[]>();

/** Live declared permissions, recorded at launch from the record's
 *  manifest — the other half of the intersection the interceptor
 *  enforces. Keyed and cleared exactly like the live grants. */
const liveDeclaredPermissions = new Map<string, readonly PluginPermission[]>();

/** Record the permissions a plugin currently holds (loader enable path). */
export function setLiveGrantedPermissions(pluginId: string, granted: readonly PluginPermission[]): void {
  liveGrantedPermissions.set(pluginId, [...granted]);
}

/** Record the permissions a plugin's manifest currently declares
 *  (launch path). */
export function setLiveDeclaredPermissions(pluginId: string, declared: readonly PluginPermission[]): void {
  liveDeclaredPermissions.set(pluginId, [...declared]);
}

/** Forget a plugin's live grants and declared set (loader disable path). */
export function clearLiveGrantedPermissions(pluginId: string): void {
  liveGrantedPermissions.delete(pluginId);
  liveDeclaredPermissions.delete(pluginId);
}

/** The declared set the interceptor enforces for a session: the live
 *  record when launch recorded one, else the session's snapshot. */
export function resolveLiveDeclared(session: PluginWebviewSession): readonly PluginPermission[] | undefined {
  return liveDeclaredPermissions.get(session.pluginId) ?? session.declaredPermissions;
}

/** The RAW live grants for a session: the live record when the
 *  loader recorded any, else the session's snapshot — deliberately
 *  NOT intersected with the declared set. The guard intersects from
 *  the context it is handed (`effectivePermissions`), so enforcement
 *  is identical either way, but it needs the raw grants to tell
 *  "granted but never declared" (the manifest must change; ticking
 *  a box cannot help) from plain "not granted" in its denial reason
 *  (Low #69). Intersecting here first erased that distinction. */
export function resolveLiveGrantedPermissions(session: PluginWebviewSession): readonly PluginPermission[] {
  return liveGrantedPermissions.get(session.pluginId) ?? session.grantedPermissions;
}

/** Whether two grant sets hold the same permissions (order-insensitive). */
function sameGrantedPermissions(
  a: readonly PluginPermission[],
  b: readonly PluginPermission[],
): boolean {
  return a.length === b.length && a.every((p) => b.includes(p));
}

/**
 * Launch a plugin's Isolation frame. Refuses a plugin that is not
 * enabled — via M4's dependency check, so "disabled" reports the same
 * "needs plugin X — install it?" notice the workflow engine shows.
 * Launching an already-running plugin returns its live session instead
 * of a second frame — but only when the session still matches the
 * record: if the granted permissions changed (a re-enable with a
 * smaller grant set) or a new entry source was supplied, the stale
 * session is torn down first and a fresh one launched, so a revoked
 * permission can never survive a re-enable inside an old frame
 * (Round 2 Issue 5, seq 469).
 */
export function launchPluginWebview(
  record: PluginRecord,
  opts: PluginWebviewLaunchOptions = {},
): { session: PluginWebviewSession } | { error: string } {
  const dep = checkPluginDependency(
    { pluginId: record.manifest.id },
    () => ({ version: record.manifest.version, enabled: record.status === "enabled" }),
  );
  if (!dep.ok) return { error: dep.notice };
  // Publisher attestation re-verification at LOAD (seq 755): the
  // payload is rebuilt from the installed record (manifest +
  // analyses + stored entry hash/source) and the signature checked
  // again — a record swapped in storage after install/enable never
  // reaches a frame. This closes the verify→load TOCTOU.
  const attestation = verifyRecordAttestation(
    record.manifest,
    record.analyses,
    record.entrySource,
    record.entrySha256,
    opts.trustRoot,
  );
  if (!attestation.ok) return { error: attestation.reason };
  // Tie the executed source to the verdict (CodeRabbit #132): the
  // attestation above describes the RECORD's entry source, so an
  // attested launch must run exactly that source — a caller-supplied
  // substitute that disagrees with the verified record is refused,
  // and a launch that supplies no source runs the record's.
  // Sweep 134: an attested plugin that names an entry file but whose
  // record carries no entry source (dropped over the persistence cap
  // at install, or stripped from storage) must not launch an empty
  // frame as if it were the signed code — the stored hash verifies
  // a source we do not have. Refuse loud; panel recovery re-downloads
  // the source. An attested analysis-only plugin (no entry) still
  // launches with no source, as before.
  // Sweep 135: recovery hands that re-downloaded source in as
  // `opts.source` — accept it when it hashes to the record's signed
  // `entrySha256` (the signature above already verified that hash),
  // so an over-cap signed entry has a launch path that does not
  // require persisting it. A non-matching substitute still refuses.
  const recoveredAttestedSource =
    attestation.attested &&
    record.entrySource === undefined &&
    opts.source !== undefined &&
    record.entrySha256 !== undefined &&
    sha256HexSync(opts.source) === record.entrySha256
      ? opts.source
      : undefined;
  if (
    attestation.attested &&
    record.manifest.entry !== undefined &&
    record.entrySource === undefined &&
    recoveredAttestedSource === undefined
  ) {
    return {
      error:
        `Refusing to launch “${record.manifest.id}”: its signed entry file is not in the ` +
        `installed record (it may have been too large to persist). Recover the panel to ` +
        `re-download it.`,
    };
  }
  const attestedSource = attestation.attested
    ? (record.entrySource ?? recoveredAttestedSource ?? "")
    : undefined;
  if (attestedSource !== undefined && opts.source !== undefined && opts.source !== attestedSource) {
    return {
      error:
        `Refusing to launch “${record.manifest.id}”: the source to run does not match the ` +
        `entry file its publisher signature attests. Launch the installed record source instead.`,
    };
  }
  const launchSource = attestedSource !== undefined ? attestedSource : opts.source;
  const existing = activeWebviews.get(record.manifest.id);
  if (existing && existing.status === "running") {
    const samePermissions = sameGrantedPermissions(existing.grantedPermissions, record.grantedPermissions);
    const sameDeclared =
      existing.declaredPermissions !== undefined &&
      sameGrantedPermissions(existing.declaredPermissions, record.manifest.permissions);
    const sameSource = launchSource === undefined || launchSource === existing.source;
    // Project binding is part of session identity (CodeRabbit #132):
    // a session launched bound to one project (or unbound) must never
    // be handed back as the result of a launch for another binding —
    // recreate it, including bound↔unbound transitions.
    const sameProject = existing.boundProjectId === opts.boundProjectId;
    if (samePermissions && sameDeclared && sameSource && sameProject) return { session: existing };
    teardownPluginWebview(record.manifest.id);
  }
  const pluginId = record.manifest.id;
  setLiveGrantedPermissions(pluginId, record.grantedPermissions);
  setLiveDeclaredPermissions(pluginId, record.manifest.permissions);
  const session: PluginWebviewSession = {
    pluginId,
    pluginName: record.manifest.name,
    ...(record.manifest.entry !== undefined ? { entry: record.manifest.entry } : {}),
    source: launchSource ?? "",
    grantedPermissions: [...record.grantedPermissions],
    declaredPermissions: [...record.manifest.permissions],
    ...(opts.boundProjectId !== undefined ? { boundProjectId: opts.boundProjectId } : {}),
    status: "running",
    launchedAt: new Date().toISOString(),
    calls: 0,
    denied: 0,
    checkEnabled:
      opts.isEnabled ??
      (() => checkPluginDependency({ pluginId }).ok),
  };
  activeWebviews.set(pluginId, session);
  return { session };
}

/** The live session for a plugin, if its frame is running. */
export function getPluginWebview(pluginId: string): PluginWebviewSession | undefined {
  const session = activeWebviews.get(pluginId);
  return session && session.status === "running" ? session : undefined;
}

/** Every running frame, by plugin id order. */
export function listPluginWebviews(): PluginWebviewSession[] {
  return [...activeWebviews.values()].sort((a, b) => (a.pluginId < b.pluginId ? -1 : 1));
}

/** Whether a plugin's frame is running right now. */
export function isPluginWebviewRunning(pluginId: string): boolean {
  return getPluginWebview(pluginId) !== undefined;
}

/**
 * Tear a plugin's frame down: no further call from it gets through, and
 * the session leaves the registry. Idempotent — tearing down a frame
 * that is already gone is a no-op that reports nothing was torn down.
 */
export function teardownPluginWebview(pluginId: string): boolean {
  const session = activeWebviews.get(pluginId);
  if (!session || session.status === "torn-down") return false;
  session.status = "torn-down";
  if (activeWebviews.get(pluginId) === session) activeWebviews.delete(pluginId);
  // Revoke in-flight calls at once: their broker promises reject with
  // a denial instead of delivering a result after the user revoked
  // the plugin (L6). The host work already started cannot be
  // cancelled (JS promises are uncancellable and host handlers take
  // no abort signal), but its result is never delivered. Waiters are
  // keyed by the session OBJECT, not the plugin id: a replacement
  // session for the same plugin has its own waiter set, so tearing
  // one session down (or an old call's cleanup unregistering) can
  // never fire or drop the replacement's waiters.
  const waiters = revocationWaiters.get(session);
  if (waiters) {
    revocationWaiters.delete(session);
    for (const notify of waiters) notify();
  }
  return true;
}

/** In-flight call waiters per session, fired by that session's
 *  teardown (L6). Keyed by session identity — see above. */
const revocationWaiters = new Map<PluginWebviewSession, Set<() => void>>();

/** Register `notify` to run when `session`'s frame is torn down;
 *  returns the unregister function. */
function onSessionRevoked(session: PluginWebviewSession, notify: () => void): () => void {
  let waiters = revocationWaiters.get(session);
  if (!waiters) {
    waiters = new Set();
    revocationWaiters.set(session, waiters);
  }
  waiters.add(notify);
  return () => {
    waiters.delete(notify);
    // Identity-guarded: only remove the registry entry if it is
    // still THIS session's waiter set.
    if (waiters.size === 0 && revocationWaiters.get(session) === waiters) {
      revocationWaiters.delete(session);
    }
  };
}

/** Tear every running frame down; returns the plugin ids that were torn down. */
export function teardownAllPluginWebviews(): string[] {
  const ids = [...activeWebviews.keys()];
  for (const id of ids) teardownPluginWebview(id);
  return ids;
}

/**
 * Hook for the disable path: call this where the app calls
 * `disablePlugin` (loader.ts). A disabled plugin's frame is torn down
 * at once — no orphan execution survives the disable.
 */
export function onPluginDisabled(pluginId: string): boolean {
  return teardownPluginWebview(pluginId);
}

/** Hook for the uninstall path: same teardown as disabling. */
export function onPluginUninstalled(pluginId: string): boolean {
  return teardownPluginWebview(pluginId);
}

// ── The IPC interceptor ──────────────────────────────────────────────────

/**
 * The host side of one plugin `titer.*` call. The caller supplies the
 * host handler — the app's wiring from a command to its host seam
 * (the dispatch seam for table/analysis work, the Tauri dialog
 * commands for file dialogs). The handler runs ONLY inside
 * `dispatchPluginCommand`, so a denied call never reaches it: the
 * guard is the only path in, and the interceptor never calls a host
 * seam itself.
 */
export type PluginHostHandler = (command: string, args: unknown) => Promise<unknown>;

/**
 * How long the broker waits for one host call before abandoning it
 * (L6): a host handler that never settles must not hang the plugin's
 * call — and the broker's await — forever. Generous on purpose: the
 * fetch handler caps itself at 60 s (host-fetch.ts), and plugin
 * analyses legitimately run for minutes; a call that cannot finish
 * in ten minutes is wedged for panel purposes. The abandoned host
 * work itself cannot be cancelled (JS promises are uncancellable);
 * only its delivery is dropped.
 *
 * One exemption: `titer.saveFile` awaits the user's native save
 * dialog (plugin-host-view.tsx), which the user may leave open
 * arbitrarily long. Abandoning it at 600 s would not stop the write
 * — a later dialog confirm still writes the file — it would only
 * lose the delivered path the plugin needs for its import step. So
 * saveFile has no default broker timeout (revocation on disable
 * still applies); an explicit `opts.timeoutMs` still bounds it.
 */
export const PLUGIN_CALL_TIMEOUT_MS = 600_000;

/**
 * The largest serialized args or result the broker passes through
 * (L6), in JSON characters (binary bodies count by byte length — see
 * `payloadCharsWithinCap`). Derived from the fetch handler's own
 * 25 MiB body cap (`HOST_FETCH_MAX_BODY_BYTES`, host-fetch.ts):
 * binary bodies cross the broker as base64, whose 4/3 expansion of
 * 25 MiB is ~35M chars before the JSON envelope (`{status, body,
 * bodyEncoding}` out, `{filename, dataBase64, contentType}` into
 * saveFile) — a 32 Mi cap rejected exactly the maximal fetch it was
 * meant to admit. 48 Mi clears the maximal base64 body plus
 * envelope with headroom, while still bounding the unbounded
 * pass-through that let one call move an arbitrarily large payload
 * into the host (and back into the frame).
 */
export const PLUGIN_CALL_MAX_PAYLOAD_CHARS = 48 * 1024 * 1024;

/** Per-call overrides for the broker bounds above (tests, or a host
 *  with tighter needs). Absent or non-positive values use the
 *  defaults. */
export interface PluginCallOptions {
  timeoutMs?: number;
  maxPayloadChars?: number;
}

function positiveOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * The broker timeout for one call, or `undefined` for no timeout.
 * An explicit positive override always wins; otherwise
 * `titer.saveFile` is exempt (it awaits the user's save dialog —
 * see `PLUGIN_CALL_TIMEOUT_MS`) and every other command gets the
 * default.
 */
export function resolvePluginCallTimeoutMs(command: string, timeoutMs?: number): number | undefined {
  // `setTimeout` overflows above 2^31-1 ms (it fires almost
  // immediately and warns), so an explicit override that large is
  // rejected outright instead of silently timing the call out at
  // once (Low #56). The rejection lands before any host work runs.
  if (typeof timeoutMs === "number" && Number.isFinite(timeoutMs) && timeoutMs > 0) {
    if (timeoutMs > 2 ** 31 - 1) {
      throw new RangeError(
        `Plugin call timeout ${timeoutMs} ms exceeds the maximum timer delay of ${2 ** 31 - 1} ms.`,
      );
    }
    return timeoutMs;
  }
  if (command === "titer.saveFile") return undefined;
  return PLUGIN_CALL_TIMEOUT_MS;
}

/** Internal sentinel: the payload cannot be sized (circular, BigInt)
 *  — the caller fails closed. */
class PayloadUnsizableError extends Error {}

/** JSON-escaped length of a string's contents (without the quotes).
 *  Only called once the raw length is known to fit the remaining
 *  cap, so the scan is bounded by the cap; the regex fast path keeps
 *  a maximal base64 body (no escapes at all) a native scan. */
// eslint-disable-next-line no-control-regex -- the control range is the point: JSON must escape U+0000-U+001F
const STRING_NEEDS_ESCAPE = /["\\\u0000-\u001f\ud800-\udfff]/;
function escapedStringChars(text: string): number {
  if (!STRING_NEEDS_ESCAPE.test(text)) return text.length;
  let chars = text.length;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x22 || code === 0x5c) chars += 1; // \" \\
    else if (code < 0x20) chars += code === 0x08 || code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d ? 1 : 5;
    else if (code >= 0xd800 && code <= 0xdfff) {
      // A valid surrogate pair serializes as the character itself —
      // its two code units are already in the base length, so no
      // escape surcharge (Low #57). Only a lone surrogate escapes.
      if (code <= 0xdbff && i + 1 < text.length) {
        const next = text.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          i++; // consume the low half with its high half
          continue;
        }
      }
      chars += 5; // \udXXX
    }
  }
  return chars;
}

/**
 * Serialized size estimate for the payload cap, BOUNDED by the cap:
 * an iterative walk that counts approximate JSON characters (binary
 * bodies — ArrayBuffer / typed-array views, e.g. a saveFile body —
 * by byte length instead of their near-empty JSON form) and stops
 * the moment the count passes `maxChars`, returning `null`. It must
 * never materialize the serialization: `JSON.stringify` expands
 * shared references, so a depth-24 DAG (each level referencing the
 * previous twice — a few dozen objects) stringifies to ~16M leaf
 * occurrences, and checking the length afterwards bounds nothing.
 * Here every visited node adds at least one character, so the walk
 * visits O(cap) nodes however the payload is shared; strings longer
 * than the remaining cap reject on length alone, without a scan.
 * Circular structures (ancestor revisit) and BigInt throw
 * `PayloadUnsizableError` — the caller fails closed, as
 * `JSON.stringify` failing did before. The explicit stack also
 * keeps deeply nested payloads off the call stack.
 */
export function payloadCharsWithinCap(value: unknown, maxChars: number): number | null {
  let total = 0;
  // Add to the count; false once over the cap (stop walking).
  const add = (chars: number): boolean => {
    total += chars;
    return total <= maxChars;
  };
  const ancestors = new Set<object>();
  // Work stack: values to size, interleaved with exit markers that
  // drop a container from the ancestor set once its children are done.
  const stack: Array<{ value: unknown } | { exit: object }> = [{ value }];
  while (stack.length > 0) {
    const frame = stack.pop()!;
    if ("exit" in frame) {
      ancestors.delete(frame.exit);
      continue;
    }
    const entry = frame.value;
    if (entry === null) {
      if (!add(4)) return null;
      continue;
    }
    switch (typeof entry) {
      case "string":
        // Length alone can reject; only scan for escapes when the
        // raw string fits the remaining cap.
        if (entry.length + 2 > maxChars - total) return null;
        if (!add(escapedStringChars(entry) + 2)) return null;
        continue;
      case "number":
        // Exact JSON form length (NaN/Infinity serialize as null);
        // a fixed over-approx would reject numeric table payloads
        // far below the cap.
        if (!add(Number.isFinite(entry) ? String(entry).length : 4)) return null;
        continue;
      case "boolean":
        if (!add(5)) return null;
        continue;
      case "bigint":
        throw new PayloadUnsizableError("BigInt has no JSON form");
      case "undefined":
      case "function":
      case "symbol":
        if (!add(4)) return null; // dropped in objects, null in arrays
        continue;
      case "object":
        break;
    }
    if (entry instanceof ArrayBuffer || ArrayBuffer.isView(entry)) {
      // Charge a view's whole backing buffer, not just the visible
      // range: structured clone preserves the buffer entire, so a
      // 16-byte subview of a 1 MiB buffer forwards 1 MiB (Low #58).
      const bytes = entry instanceof ArrayBuffer ? entry.byteLength : entry.buffer.byteLength;
      if (!add(bytes + 2)) return null;
      continue;
    }
    if (entry instanceof Date) {
      if (!add(26)) return null; // quoted ISO string
      continue;
    }
    if (entry instanceof WeakMap || entry instanceof WeakSet) {
      // Entries are neither enumerable nor iterable — the forwarded
      // size cannot be bounded, so fail closed (Low #59).
      throw new PayloadUnsizableError("weak collection entries cannot be sized");
    }
    if (ancestors.has(entry)) throw new PayloadUnsizableError("circular structure");
    ancestors.add(entry);
    stack.push({ exit: entry });
    if (entry instanceof Map || entry instanceof Set) {
      // Collection entries are not enumerable properties, so the
      // plain-object walk below would charge an empty collection
      // and one holding a huge value identically. Size the entries
      // explicitly (charged up front, like arrays, so a huge
      // collection rejects without filling the stack) — cycles and
      // BigInts inside are then caught by the walk itself (Low #59).
      if (!add(entry.size * 2 + 2)) return null;
      if (entry instanceof Map) {
        for (const [key, value] of entry) {
          stack.push({ value });
          stack.push({ value: key });
        }
      } else {
        for (const value of entry) stack.push({ value });
      }
    } else if (Array.isArray(entry)) {
      // Brackets + one comma per element, charged before pushing so
      // a huge flat array rejects without filling the stack.
      if (!add(entry.length + 2)) return null;
      for (let i = entry.length - 1; i >= 0; i--) stack.push({ value: entry[i] });
    } else {
      if (!add(2)) return null;
      // Own enumerable string keys, as JSON.stringify walks them.
      // Values are read once and pushed; key costs are charged as
      // they are seen, so the walk aborts mid-object at the cap.
      // One separator comma is charged per property after the first,
      // matching the serialized form (Low #60); empty and
      // single-property objects keep their previous counts.
      let properties = 0;
      for (const key in entry) {
        if (!Object.prototype.propertyIsEnumerable.call(entry, key)) continue;
        if (properties++ > 0 && !add(1)) return null;
        if (key.length + 3 > maxChars - total) return null;
        if (!add(escapedStringChars(key) + 3)) return null; // "key":
        stack.push({ value: (entry as Record<string, unknown>)[key] });
      }
    }
  }
  return total;
}

/** Deny a payload over the cap (or one that cannot be sized, which
 *  fails closed the same way). */
function assertPayloadWithinCap(value: unknown, maxChars: number, what: string): void {
  let chars: number | null;
  try {
    chars = payloadCharsWithinCap(value, maxChars);
  } catch {
    throw new Error(
      `The plugin call ${what} is too large to bound within the ${maxChars}-character limit, so it was denied.`,
    );
  }
  if (chars === null) {
    throw new Error(
      `The plugin call ${what} is too large (over the ${maxChars}-character limit), so it was denied.`,
    );
  }
}

/**
 * Intercept one call from a plugin frame, in the Tauri Isolation
 * pattern's inspection point: check the frame is still alive and its
 * plugin still enabled, then check the granted permissions through the
 * guard, and only then forward to the host handler. Fail-closed at
 * every step — a torn-down frame, a disabled plugin, an undeclared or
 * ungranted command, and an unknown command all deny with
 * `CapabilityDeniedError` and never reach the host.
 *
 * Lifecycle bounds (L6): the liveness check is not a one-time gate at
 * entry. Disabling/uninstalling the plugin mid-flight revokes the
 * call — teardown rejects the broker promise with a denial and the
 * result is never delivered (the host work already started cannot be
 * cancelled, but it cannot answer either). A host handler that never
 * settles is abandoned after `PLUGIN_CALL_TIMEOUT_MS` (or
 * `opts.timeoutMs`; `titer.saveFile` is exempt by default — it
 * awaits the user's save dialog) instead of hanging the call
 * forever, and args / results over `PLUGIN_CALL_MAX_PAYLOAD_CHARS`
 * (or `opts.maxPayloadChars`) are denied at the broker — sized by a
 * walk that itself stops at the cap, and only after the grant check
 * passes, so ungranted calls cost no inspection work.
 */
export async function interceptPluginCall(
  session: PluginWebviewSession,
  command: string,
  args: unknown,
  host: PluginHostHandler,
  opts: PluginCallOptions = {},
): Promise<unknown> {
  if (session.status !== "running" || activeWebviews.get(session.pluginId) !== session) {
    session.denied++;
    throw new CapabilityDeniedError(
      command,
      `Plugin “${session.pluginId}” is not running — its webview was torn down, so no call gets through.`,
    );
  }
  if (!session.checkEnabled()) {
    session.denied++;
    teardownPluginWebview(session.pluginId);
    throw new CapabilityDeniedError(
      command,
      `Plugin “${session.pluginId}” is disabled — its webview was torn down, so no call gets through.`,
    );
  }
  // The payload walks below read enumerable properties, which can invoke
  // caller getters — a getter can tear this session down (or disable the
  // plugin) mid-walk. Re-assert liveness after each walk: after the
  // argument walk, before any host work starts; after the result walk,
  // before the success is recorded and returned.
  const assertSessionLive = (): void => {
    if (session.status !== "running" || activeWebviews.get(session.pluginId) !== session) {
      throw new CapabilityDeniedError(
        command,
        `Plugin “${session.pluginId}” is not running — its webview was torn down, so no call gets through.`,
      );
    }
    if (!session.checkEnabled()) {
      teardownPluginWebview(session.pluginId);
      throw new CapabilityDeniedError(
        command,
        `Plugin “${session.pluginId}” is disabled — its webview was torn down, so no call gets through.`,
      );
    }
  };
  const timeoutMs = resolvePluginCallTimeoutMs(command, opts.timeoutMs);
  const maxPayloadChars = positiveOr(opts.maxPayloadChars, PLUGIN_CALL_MAX_PAYLOAD_CHARS);
  try {
    // Grant check BEFORE sizing: a frame must not impose payload-
    // inspection work for a command it was never granted — the
    // denial needs no look at the args at all. Enforce the LIVE
    // grants, not the session's launch-time snapshot: a re-enable
    // with fewer permissions must narrow what this frame may call
    // even before any relaunch (Round 2 Issue 5, seq 469).
    // `dispatchPluginCommand` below re-checks (defense in depth).
    const ctx = {
      pluginId: session.pluginId,
      grantedPermissions: resolveLiveGrantedPermissions(session),
      declaredPermissions: resolveLiveDeclared(session),
      // Host-bound project scope (seq 756): from the session the host
      // launched, never from the call's args. requirePluginCommand
      // checks the args' named project against it at the guard.
      ...(session.boundProjectId !== undefined ? { boundProjectId: session.boundProjectId } : {}),
    };
    requirePluginCommand(ctx, command, args);
    assertPayloadWithinCap(args, maxPayloadChars, "arguments");
    // The argument walk may have run caller getters: the session may be
    // torn down now, and the live grants may have changed under it.
    // Re-assert both before dispatching — no host work starts for a dead
    // session or under grants a getter revoked mid-walk.
    assertSessionLive();
    ctx.grantedPermissions = resolveLiveGrantedPermissions(session);
    ctx.declaredPermissions = resolveLiveDeclared(session);
    requirePluginCommand(ctx, command);
    // Arm revocation (and the timeout, when one applies) before the
    // host starts, so no host work runs unobserved.
    let rejectRevoked: (err: Error) => void = () => {};
    const revoked = new Promise<never>((_resolve, reject) => {
      rejectRevoked = reject;
    });
    revoked.catch(() => {});
    const offRevoked = onSessionRevoked(session, () =>
      rejectRevoked(
        new CapabilityDeniedError(
          command,
          `Plugin “${session.pluginId}” is not running — its webview was torn down, so no call gets through.`,
        ),
      ),
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut =
      timeoutMs === undefined
        ? null
        : new Promise<never>((_resolve, reject) => {
            timer = setTimeout(
              () =>
                reject(
                  new Error(
                    `The plugin call “${command}” timed out after ${timeoutMs} ms — the host did not answer in time, so the call was abandoned.`,
                  ),
                ),
              timeoutMs,
            );
          });
    timedOut?.catch(() => {});
    const hostPromise = dispatchPluginCommand(ctx, command, () => host(command, args), args);
    // Side branch so a late host rejection (after timeout/revocation
    // won the race) is never unhandled.
    hostPromise.catch(() => {});
    try {
      const result = await Promise.race(timedOut ? [hostPromise, revoked, timedOut] : [hostPromise, revoked]);
      // Re-check liveness on settle: a disable whose teardown hook was
      // missed must still not deliver this result (L6).
      if (session.status !== "running" || activeWebviews.get(session.pluginId) !== session) {
        throw new CapabilityDeniedError(
          command,
          `Plugin “${session.pluginId}” is not running — its webview was torn down, so no call gets through.`,
        );
      }
      if (!session.checkEnabled()) {
        teardownPluginWebview(session.pluginId);
        throw new CapabilityDeniedError(
          command,
          `Plugin “${session.pluginId}” is disabled — its webview was torn down, so no call gets through.`,
        );
      }
      assertPayloadWithinCap(result, maxPayloadChars, "result");
      // The result walk may have run host-result getters that tore the
      // session down after the settle check above: re-assert before
      // recording a success and returning the result.
      assertSessionLive();
      session.calls++;
      return result;
    } finally {
      offRevoked();
      if (timer !== undefined) clearTimeout(timer);
    }
  } catch (err) {
    session.denied++;
    throw err;
  }
}

// ── Host wiring ──────────────────────────────────────────────────────────

/** The host handlers for each command, supplied by the app. A command
 *  with no handler here is not callable — it fails closed, it does not
 *  fall through to a host seam. */
export type PluginHostHandlers = Partial<Record<TiterCommand, PluginHostHandler>>;

/**
 * Build the host handler from the app's per-command implementations:
 * the table/analysis commands point at the dispatch seam, the file
 * commands at the Tauri dialog commands. An unknown command denies
 * (fail-closed, same wording as the capability check); a known command
 * with no handler wired denies too — a granted capability with no host
 * implementation is not a hole to fall through.
 */
export function createPluginHostRouter(handlers: PluginHostHandlers): PluginHostHandler {
  return async (command: string, args: unknown) => {
    if (!(KNOWN_COMMANDS as readonly string[]).includes(command)) {
      const check = checkCapability([], command);
      throw new CapabilityDeniedError(
        command,
        check.allowed ? `“${command}” is not a Titer plugin command, so it cannot be called.` : check.reason,
      );
    }
    const handler = (handlers as Partial<Record<string, PluginHostHandler>>)[command];
    if (!handler) {
      throw new CapabilityDeniedError(
        command,
        `No host handler for “${command}” — the command is granted but Titer has no host implementation wired for it, so it fails closed.`,
      );
    }
    return handler(command, args);
  };
}

// ── The frame document ───────────────────────────────────────────────────
// There is no string-built srcDoc frame document: the deprecated
// buildPluginWebviewSrcDoc was removed (code-scanning #28). The only frame
// path is the bundled asset (PLUGIN_WEBVIEW_FRAME_URL) plus
// buildPluginWebviewInit, hashed and authorized by the host. L2: that
// asset also carries a meta CSP denying connect-src/frame-src in the
// plugin realm, and its bootstrap neutralizes any Tauri IPC globals a
// platform injected into the frame (Windows WebView2 injects into every
// frame) before the entry source runs — see public/plugin-isolation.html
// and public/plugin-isolation.js. On Windows the injected descriptors are
// non-writable/non-configurable, so invoke may stay present with its
// transports dead (CSP-denied fetch, locked chrome shadow making the
// ipc.postMessage fallback throw); a packaged WebView2 runtime run
// verifying that is still owed. The broker guard above remains the only
// path for legitimate calls on every platform.
