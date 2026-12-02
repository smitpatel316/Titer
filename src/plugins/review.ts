// Enable review — marketplace M3 (seq 435).
//
// The review step between install (disabled by default) and first
// enable. It presents the plugin's permissions in plain language (the
// manifest's lines — never a raw permission string) and lets the user
// grant a SUBSET: a grant outside the manifest's declared permissions
// is rejected, so a grant cannot smuggle in a capability the manifest
// never declared. Nothing is granted by default — including `network`,
// whose default answer is no.
//
// This module is the pure logic. The dialog itself is
// `PluginEnableReview` (review-view.tsx); the call site that wires it
// to the loader is documented on that component —
// `requestEnable` → review → `confirmEnable(record, granted, appVersion)`.

import {
  KNOWN_PERMISSIONS,
  manifestReviewLines,
  PERMISSION_DESCRIPTIONS,
  type PluginManifest,
  type PluginPermission,
} from "./manifest";

export { manifestReviewLines };

/** One permission as the review UI shows it: the plain-language line
 *  plus whether the user has ticked it (unchecked by default). */
export interface PermissionChoice {
  permission: PluginPermission;
  description: string;
  granted: boolean;
}

/** The manifest's permissions as review choices, in allowlist order,
 *  with `granted` pre-ticked (nothing ticked by default). */
export function permissionChoices(
  manifest: PluginManifest,
  granted: readonly PluginPermission[] = [],
): PermissionChoice[] {
  return KNOWN_PERMISSIONS.filter((permission) => manifest.permissions.includes(permission)).map((permission) => ({
    permission,
    description: PERMISSION_DESCRIPTIONS[permission],
    granted: granted.includes(permission),
  }));
}

/** The network-scope line for the enable review dialog (LabForge R1):
 *  what the `network` grant actually covers, in plain language. `null`
 *  when the plugin does not declare `network` — no scope line at all.
 *  A declared permission with no hosts is an inert grant (the host fetch
 *  handler denies everything on an empty allowlist), and the line says
 *  so instead of letting the user approve something that does nothing. */
export function networkScopeLine(manifest: PluginManifest): string | null {
  if (!manifest.permissions.includes("network")) return null;
  const hosts = manifest.networkHosts ?? [];
  if (hosts.length === 0) return "Network scope: no hosts declared — this plugin cannot fetch anything.";
  return `Network scope: only ${hosts.join(", ")}.`;
}

/** Split a proposed grant against the manifest: what is granted, what
 *  stays denied (declared but not granted), and what is invalid
 *  (never declared — a grant cannot smuggle it in). */
export function splitGrant(
  manifest: PluginManifest,
  granted: readonly PluginPermission[],
): { granted: PluginPermission[]; denied: PluginPermission[]; invalid: string[] } {
  const declared = new Set(manifest.permissions);
  const grantedList: PluginPermission[] = [];
  const invalid: string[] = [];
  for (const p of granted) {
    if (declared.has(p)) {
      if (!grantedList.includes(p)) grantedList.push(p);
    } else {
      invalid.push(p);
    }
  }
  return {
    granted: grantedList,
    denied: manifest.permissions.filter((p) => !grantedList.includes(p)),
    invalid,
  };
}

/** Validate a proposed grant the way `confirmEnable` (loader.ts) does:
 *  every granted permission must be declared by the manifest. Granting
 *  nothing is valid as a subset — a plugin may run with no permissions
 *  — but `confirmEnable` still refuses a silent zero-grant enable
 *  unless the caller passes `{ allowZeroGrants: true }` (2.0.17 L1):
 *  the review UI passes that only after the user confirms the
 *  `zeroGrantWarning` below. */
export function grantSubsetIsValid(
  manifest: PluginManifest,
  granted: readonly PluginPermission[],
): { ok: true; granted: PluginPermission[] } | { ok: false; reason: string } {
  const split = splitGrant(manifest, granted);
  if (split.invalid.length > 0) {
    return {
      ok: false,
      reason:
        `Cannot grant “${split.invalid.join("”, “")}” — ` +
        `“${manifest.name}” does not declare ${split.invalid.length === 1 ? "it" : "them"} in its manifest, ` +
        `so there is nothing to grant.`,
    };
  }
  return { ok: true, granted: split.granted };
}

/** The zero-grant warning for the enable review step (2.0.17 L1): the
 *  warning text when the manifest declares permissions and none is
 *  granted — enabling with nothing ticked leaves the plugin unable to
 *  do anything it asked for, and its first capability call then fails
 *  (which used to read as a network error). `null` when at least one
 *  permission is granted, or when the manifest declares nothing — a
 *  no-permission plugin has no grant to warn about. The warning is a
 *  UI concern: `grantSubsetIsValid` still says an empty grant is a
 *  valid subset, and the loader refuses a silent zero-grant enable
 *  unless the caller passes `{ allowZeroGrants: true }` (loader.ts) —
 *  the review UI passes that only after the user confirms this warning. */
export function zeroGrantWarning(manifest: PluginManifest, granted: readonly PluginPermission[]): string | null {
  if (granted.length > 0 || manifest.permissions.length === 0) return null;
  return (
    `No permissions ticked — “${manifest.name}” will be enabled with no permissions, ` +
    `so it cannot do anything it asked for. Tick at least one permission, or confirm to enable it with none.`
  );
}
