// Capability allowlist — v3 Phase 4 groundwork (roadmap §4b).
//
// The trust model, stated plainly as the roadmap states it: there is no
// true JS sandbox in a desktop webview. The model is a CAPABILITY BOUNDARY,
// not a sandbox. Plugin JS runs behind the Tauri Isolation pattern and may
// call only the `titer.*` IPC commands its manifest declares; anything
// undeclared FAILS CLOSED — it is not callable at all.
//
// What this groundwork provides is the boundary's decision procedure:
// the catalogue of plugin-facing commands, which permission each one
// needs, and a fail-closed check. The Isolation webview that actually
// intercepts the IPC messages is Phase 4 work; until it exists, no plugin
// JS is executed at all (see loader.ts) — the gate is in place before
// anything can pass through it.
//
// Two sets matter at check time, not one: the permissions the manifest
// DECLARES, and the permissions the user GRANTED at the enable review step.
// A declared permission grants nothing until granted; a granted permission
// is always a subset of the declared ones. `checkCapability` takes the
// granted set.

import type { PluginPermission } from "./manifest";

/** The plugin-facing IPC commands. These are the only commands plugin code
 *  may ever call — the catalogue is closed, and an unknown name is denied
 *  (fail closed), never passed through to the host. */
export type TiterCommand =
  | "titer.readTable"
  | "titer.captureTable"
  | "titer.flowSummary"
  | "titer.readColumns"
  | "titer.runAnalysis"
  | "titer.createAnalysis"
  | "titer.saveFile"
  | "titer.exportResults"
  | "titer.openLink"
  | "titer.fetch"
  | "titer.importData"
  | "titer.importCsv"
  | "titer.secureGet"
  | "titer.secureSet"
  | "titer.secureDelete";

export const KNOWN_COMMANDS: readonly TiterCommand[] = [
  "titer.readTable",
  "titer.captureTable",
  "titer.flowSummary",
  "titer.readColumns",
  "titer.runAnalysis",
  "titer.createAnalysis",
  "titer.saveFile",
  "titer.exportResults",
  "titer.openLink",
  "titer.fetch",
  "titer.importData",
  "titer.importCsv",
  "titer.secureGet",
  "titer.secureSet",
  "titer.secureDelete",
];

/** Which permission each command needs. One permission per command, so the
 *  install-time review line maps exactly onto what the plugin can do. */
export const COMMAND_PERMISSIONS: Record<TiterCommand, PluginPermission> = {
  "titer.readTable": "read-table",
  "titer.captureTable": "read-table",
  "titer.flowSummary": "read-flow-summary",
  "titer.readColumns": "read-table",
  "titer.runAnalysis": "run-analysis",
  "titer.createAnalysis": "write-analysis",
  "titer.saveFile": "save-file",
  "titer.exportResults": "save-file",
  "titer.openLink": "open-link",
  "titer.fetch": "network",
  "titer.importData": "import-data",
  "titer.importCsv": "import-data",
  "titer.secureGet": "secure-storage",
  "titer.secureSet": "secure-storage",
  "titer.secureDelete": "secure-storage",
};

/** What each command does, in the user's language — for the review step and
 *  for denial messages, never a raw command string. */
export const COMMAND_DESCRIPTIONS: Record<TiterCommand, string> = {
  "titer.readTable": "read the open table",
  "titer.captureTable": "confirm and capture the selected table",
  "titer.flowSummary": "read the selected flow sample channel names and event count",
  "titer.readColumns": "read the table's columns",
  "titer.runAnalysis": "run an analysis",
  "titer.createAnalysis": "add a new analysis to the project",
  "titer.saveFile": "save a file",
  "titer.exportResults": "export results",
  "titer.openLink": "open a link in the browser",
  "titer.fetch": "access the network",
  "titer.importData": "import data into the open project",
  "titer.importCsv": "import a verified CSV into the confirmed project",
  "titer.secureGet": "read its saved sign-in",
  "titer.secureSet": "save its sign-in",
  "titer.secureDelete": "forget its saved sign-in",
};

/** The commands a granted permission set allows. */
export function commandsAllowedBy(granted: readonly PluginPermission[]): TiterCommand[] {
  const allowed = new Set(granted);
  return KNOWN_COMMANDS.filter((c) => allowed.has(COMMAND_PERMISSIONS[c]));
}

export type CapabilityCheck = { allowed: true } | { allowed: false; reason: string };

/**
 * Fail-closed capability check. Unknown command: denied. Command whose
 * permission was not granted at the enable review step: denied. Nothing
 * here ever defaults to allowed — a missing entry, a typo, or a permission
 * the manifest never declared all land on the denied side.
 */
export function checkCapability(granted: readonly PluginPermission[], command: string): CapabilityCheck {
  if (!(KNOWN_COMMANDS as readonly string[]).includes(command)) {
    return {
      allowed: false,
      reason: `“${command}” is not a Titer plugin command, so it cannot be called.`,
    };
  }
  const needed = COMMAND_PERMISSIONS[command as TiterCommand];
  if (!granted.includes(needed)) {
    return {
      allowed: false,
      reason:
        `This plugin cannot ${COMMAND_DESCRIPTIONS[command as TiterCommand]} — ` +
        `that needs the “${needed}” permission, which was not granted when the plugin was enabled. ` +
        `Re-enable the plugin and tick “${needed}” to allow it.`,
    };
  }
  return { allowed: true };
}

/**
 * The machine-readable kind of a capability denial (2.0.17 L1). The
 * denial reason above is the human-readable form; this code is what
 * crosses the frame bridge (isolation-view.tsx posts it, the frame
 * script names the rejection after it), so plugin code can tell a
 * denied permission from a down server — a denial must never read as
 * a network failure.
 */
export const CAPABILITY_DENIED_CODE = "capability-denied";

/** Thrown (or returned as an error outcome) when plugin code reaches for a
 *  command outside its granted capabilities. */
export class CapabilityDeniedError extends Error {
  /** The machine-readable kind — see CAPABILITY_DENIED_CODE. */
  readonly code = CAPABILITY_DENIED_CODE;
  constructor(
    readonly command: string,
    readonly reason: string,
  ) {
    super(reason);
    this.name = "CapabilityDeniedError";
  }
}

/** Whether an error is a capability denial: a CapabilityDeniedError, or
 *  a plain Error carrying the name — the form a denial takes after the
 *  frame bridge recreates it (public/plugin-isolation.js), where the
 *  class does not survive postMessage. Anything else — a transport
 *  failure, a validation error — is not a denial. */
export function isCapabilityDeniedError(err: unknown): err is CapabilityDeniedError {
  if (err instanceof CapabilityDeniedError) return true;
  return typeof err === "object" && err !== null && (err as { name?: unknown }).name === "CapabilityDeniedError";
}

/** The throwing form of `checkCapability`, for call sites that treat a
 *  denial as an error outcome. */
export function requireCapability(granted: readonly PluginPermission[], command: string): void {
  const check = checkCapability(granted, command);
  if (!check.allowed) throw new CapabilityDeniedError(command, check.reason);
}
