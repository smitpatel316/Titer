// IPC capability enforcement — marketplace M3 (seq 435).
//
// The guard between plugin code and the app: before any `titer.*`
// command is dispatched on a plugin's behalf, the plugin's GRANTED
// permissions (from the enable review step — a subset of what its
// manifest declares) are checked against the closed command catalogue
// in capabilities.ts. Fail-closed: an unknown command, a command whose
// permission was never declared, and a command whose permission was
// declared but not granted all deny.
//
// ── Wire-up point (for the M5 lane) ──────────────────────────────────────
// There is NO plugin dispatch point in the app today — no plugin JS is
// executed at all (the groundwork loader never runs plugin code), so
// there is nothing to wire this into yet, and this lane invents no
// dispatch layer. When M5 builds the Isolation webview, its IPC
// interceptor must route every plugin `titer.*` call through
// `dispatchPluginCommand` (below) with the calling plugin's granted
// permissions, and only forward the call when it allows it. The host
// side it forwards to is the existing dispatch seam:
// `executeJob` in src/store/mcp-dispatch.ts (the extension point where
// job actions — read-table, run-analysis, save, export, open-link —
// execute) for table/analysis work, and the Tauri `invoke` commands in
// src/native.ts for file dialogs. Plugin calls must NEVER go directly
// to `executeJob` or to `invoke`: the guard is the only path in.
// The MCP job channel itself (Rust → `mcp-run-job` → `executeJob`) is
// the user's own agent, not plugin code, so the guard is NOT wired
// into `executeJob` — that would check plugin grants against the
// user's own jobs.

import {
  CapabilityDeniedError,
  checkCapability,
  COMMAND_DESCRIPTIONS,
  COMMAND_PERMISSIONS,
  KNOWN_COMMANDS,
  type CapabilityCheck,
  type TiterCommand,
} from "./capabilities";
import type { PluginPermission } from "./manifest";

export { CapabilityDeniedError } from "./capabilities";
export type { CapabilityCheck } from "./capabilities";

/** Who is calling, and what the user granted them at the enable review
 *  step. Grants are a subset of the manifest's declared permissions at
 *  confirm time (enforced by review.ts / loader.ts) — and the guard
 *  re-intersects them at call time when the declared set is supplied
 *  (see `declaredPermissions`): a persisted grant that outlived the
 *  manifest it was granted against (a narrower upgrade, a downgrade,
 *  tampered storage) grants nothing the current manifest does not
 *  declare. Effective permission = declared ∩ granted, recomputed on
 *  every call, never trusted from the stored grant alone. */
export interface PluginCommandContext {
  pluginId: string;
  grantedPermissions: readonly PluginPermission[];
  /** The permissions the plugin's CURRENT manifest declares. Optional
   *  for callers that cannot supply it (older tests, hand-built
   *  contexts): without it the guard checks the granted set alone,
   *  exactly as before. The Isolation interceptor always supplies it. */
  declaredPermissions?: readonly PluginPermission[];
}

/** The permissions actually in force for one call: the granted set
 *  intersected with the declared set when one is supplied. */
function effectivePermissions(ctx: PluginCommandContext): readonly PluginPermission[] {
  if (ctx.declaredPermissions === undefined) return ctx.grantedPermissions;
  const declared = ctx.declaredPermissions;
  return ctx.grantedPermissions.filter((p) => declared.includes(p));
}

/** The fail-closed check for one command, in this plugin's context. */
export function checkPluginCommand(ctx: PluginCommandContext, command: string): CapabilityCheck {
  const check = checkCapability(effectivePermissions(ctx), command);
  if (check.allowed || ctx.declaredPermissions === undefined) return check;
  // Denied — but was the permission granted and merely undeclared?
  // Say so plainly instead of the generic "not granted" wording: the
  // user ticking a box cannot fix a capability the manifest never
  // declared, and the stored grant must not be read as covering it.
  if ((KNOWN_COMMANDS as readonly string[]).includes(command)) {
    const needed = COMMAND_PERMISSIONS[command as TiterCommand];
    if (ctx.grantedPermissions.includes(needed) && !ctx.declaredPermissions.includes(needed)) {
      return {
        allowed: false,
        reason:
          `This plugin cannot ${COMMAND_DESCRIPTIONS[command as TiterCommand]} — its manifest does not declare ` +
          `the “${needed}” permission, so that capability is not available no matter what was granted.`,
      };
    }
  }
  return check;
}

/** The throwing form of `checkPluginCommand`. */
export function requirePluginCommand(ctx: PluginCommandContext, command: string): void {
  const check = checkPluginCommand(ctx, command);
  if (!check.allowed) throw new CapabilityDeniedError(command, check.reason);
}

/**
 * Dispatch a `titer.*` command on a plugin's behalf: check the granted
 * permissions first, run the host handler only when allowed, and throw
 * `CapabilityDeniedError` otherwise. The handler is the host-side
 * implementation (an `executeJob` action, a Tauri invoke, …) — the
 * guard never implements the command itself.
 */
export async function dispatchPluginCommand<T>(
  ctx: PluginCommandContext,
  command: string,
  handler: () => Promise<T> | T,
): Promise<T> {
  const check = checkPluginCommand(ctx, command);
  if (!check.allowed) throw new CapabilityDeniedError(command, check.reason);
  return handler();
}
