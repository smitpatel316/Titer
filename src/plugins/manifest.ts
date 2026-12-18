// Plugin manifest — v3 Phase 4 groundwork (roadmap §4b).
//
// A plugin is a folder/zip: `plugin.json` (this manifest + its analysis
// specs) + code + README. No Rust, no native code, no sidecars from third
// parties in v3 — JS/TS + R only, so the containment story holds.
//
// The manifest declares id, name, version, apiVersion, author, license and
// permissions. Validation here is the install-time gate: anything malformed,
// or any permission name outside the allowlist, is rejected at install time
// — a capability cannot be smuggled in.
//
// BLOCKED (roadmap §6 Q7/Q8 — this groundwork assumes nothing about them):
// paid plugins under GPL-3.0 needs Smit + a lawyer, so there is NO license
// allowlist here: the license string is recorded verbatim and never judged.
// Who reviews listings / what hosts the marketplace is likewise undecided,
// so there is no review queue or listing flow in this lane.

/** The plugin API major version this build of Titer speaks. Titer
 *  guarantees the plugin API within a major version (roadmap §4b). */
export const PLUGIN_API_MAJOR = 3;
/** The plugin API version this build implements ("3.0"). */
export const PLUGIN_API_VERSION = "3.0";
/** The app name, for the incompatibility message. */
export const APP_NAME = "Titer";

/** What a plugin may ask to do. This is the whole allowlist: a permission
 *  name outside it is rejected at install time (see `validatePluginManifest`).
 *  `network` is denied by default — a plugin must declare it AND the user
 *  must approve it at the enable review step (see loader.ts); the default
 *  answer is no. */
export type PluginPermission =
  | "read-flow-summary"
  | "read-table"
  | "run-analysis"
  | "write-analysis"
  | "save-file"
  | "open-link"
  | "network"
  | "import-data"
  | "secure-storage";

export const KNOWN_PERMISSIONS: readonly PluginPermission[] = [
  "read-flow-summary",
  "read-table",
  "run-analysis",
  "write-analysis",
  "save-file",
  "open-link",
  "network",
  "import-data",
  "secure-storage",
];

/** Plain-language lines for the install/review step — shown to the user, never
 *  a raw permission string (roadmap §4b). */
export const PERMISSION_DESCRIPTIONS: Record<PluginPermission, string> = {
  "read-flow-summary": "Read the selected flow sample’s channel names and event count",
  "read-table": "Read the open table (only the tables and columns you pass it)",
  "run-analysis": "Run its own analyses on your data",
  "write-analysis": "Add new analyses and results to your project",
  "save-file": "Save files and export results through Titer",
  "open-link": "Open links in your browser",
  network: "Access the network (off unless you approve it)",
  "import-data": "Import data into the open project",
  "secure-storage": "Save its sign-in securely on this computer",
};

/** The plain-language lines for these permissions, in allowlist order.
 *  When `networkHosts` are given, the `network` line names the hosts the
 *  grant covers (LabForge R1) — a user approving "network" must see the
 *  scope, and a plugin with the permission but no declared hosts must say
 *  plainly that nothing is fetchable (the host fetch handler denies
 *  everything on an empty allowlist). When `networkHosts` are omitted the
 *  caller does not know the scope, so the legacy unscoped line is kept. */
export function describePermissions(
  permissions: readonly PluginPermission[],
  networkHosts?: readonly string[],
): string[] {
  return KNOWN_PERMISSIONS.filter((p) => permissions.includes(p)).map((p) => {
    if (p !== "network") return PERMISSION_DESCRIPTIONS[p];
    if (networkHosts !== undefined && networkHosts.length > 0) {
      return `Access the network — only ${networkHosts.join(", ")} (off unless you approve it)`;
    }
    if (networkHosts !== undefined) {
      return "Access the network — no hosts declared, so nothing is fetchable (off unless you approve it)";
    }
    return PERMISSION_DESCRIPTIONS[p];
  });
}

/** A parsed semantic version: `1.2.3`, `1.2`, or `v1.2.3`. No prerelease or
 *  build metadata — a plugin version is a plain release number. */
export interface Semver {
  major: number;
  minor: number;
  patch: number;
}

export function parseSemver(value: unknown): Semver | null {
  if (typeof value !== "string") return null;
  const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3] ?? 0) };
}

/** Whether version `a` is at least `b` (same major/minor/patch compare). */
export function semverAtLeast(a: Semver, b: Semver): boolean {
  if (a.major !== b.major) return a.major > b.major;
  if (a.minor !== b.minor) return a.minor > b.minor;
  return a.patch >= b.patch;
}

/** A plugin id: lowercase letters, digits, `.`, `_`, `-` — reverse-domain
 *  style (`example.hello-analysis`). The `titer.` prefix is reserved for
 *  first-party plugins. */
const PLUGIN_ID = /^[a-z0-9][a-z0-9._-]*$/;

/** First-party plugin ids the `titer.` reservation admits (Smit, Nov 25,
 *  2026): the official LabForge plugin. Any other `titer.` id is still
 *  rejected — the reservation is an exception list, not a free prefix. */
export const OFFICIAL_PLUGIN_IDS: readonly string[] = ["titer.labforge"];

export function isValidPluginId(id: unknown): id is string {
  return (
    typeof id === "string" &&
    id.length > 0 &&
    id.length <= 128 &&
    PLUGIN_ID.test(id) &&
    (!id.startsWith("titer.") || OFFICIAL_PLUGIN_IDS.includes(id))
  );
}

/** The manifest itself: id, name, version, apiVersion, author, license,
 *  permissions — exactly the roadmap §4b table's Definition row. `entry` is
 *  the plugin's JS entry file inside its folder/zip (loaded by the Phase 4
 *  Isolation webview; groundwork only checks it exists). `minAppVersion`
 *  is the earliest Titer the plugin supports; absent, any Titer speaking
 *  this API major. `description`/`homepage` are shown on the review step.
 *  `networkHosts` is the list of origins the plugin may fetch with
 *  `titer.fetch` (LabForge R1) — an absent list means nothing is
 *  fetchable; each entry is validated as a usable origin here and
 *  normalised again when the fetch handler is built. */
export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  apiVersion: string;
  author: string;
  license: string;
  permissions: PluginPermission[];
  description?: string;
  homepage?: string;
  entry?: string;
  minAppVersion?: string;
  networkHosts?: string[];
  workspacePanel?: "project" | "table" | "flow" | "off";
  /** Publisher attestation (seq 755): the pinned publisher's RSA
   *  signature over this manifest + entry + analyses (see
   *  publisher-attestation.ts). REQUIRED for reserved ids (`titer.*`)
   *  — an unsigned package claiming `titer.labforge` is rejected by
   *  the loader's parse-time verification (this module only checks
   *  the attestation's shape; see the NOTE in validatePluginManifest).
   *  Optional
   *  for third-party ids, but when present it must verify (a broken
   *  signature is never silently ignored). */
  publisherAttestation?: { publisher: string; keyId: string; signature: string };
}

const isNonEmptyString = (v: unknown, max = 128): v is string =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max;

/** Whether a declared fetch origin is usable: an https origin (or http on
 *  this computer), with no userinfo and no path. The runtime twin is
 *  `normalizeAllowedOrigin` (host-fetch.ts), which enforces the same rule
 *  when the fetch handler is built. */
function isUsableFetchOrigin(value: unknown): boolean {
  if (typeof value !== "string" || value.trim().length === 0) return false;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return false;
  }
  if (url.username !== "" || url.password !== "") return false;
  if (url.pathname !== "/" && url.pathname !== "") return false;
  if (url.protocol === "https:") return true;
  if (url.protocol !== "http:") return false;
  return url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
}

/**
 * Validate a parsed `plugin.json` manifest. Returns the typed manifest, or
 * the plain-language problems that reject the install. Unknown top-level
 * keys are ignored (forward compatibility — a newer manifest may carry
 * fields this build does not know); unknown PERMISSION names are errors.
 * The `analyses` array lives in the same file and is validated separately
 * by `validatePluginAnalysisSpec` (analysis-spec.ts) — this function does
 * not look at it.
 */
export function validatePluginManifest(value: unknown): { manifest: PluginManifest } | { errors: string[] } {
  const errors: string[] = [];
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { errors: ["The plugin manifest (plugin.json) must be a JSON object."] };
  }
  const v = value as Record<string, unknown>;

  if (!isValidPluginId(v.id)) {
    errors.push(
      typeof v.id === "string" && v.id.startsWith("titer.")
        ? `Plugin id “${v.id}” starts with “titer.”, which is reserved for first-party plugins.`
        : "Plugin id must be lowercase letters, digits, “.”, “_” or “-” (for example “example.hello-analysis”).",
    );
  }
  if (!isNonEmptyString(v.name)) errors.push("Plugin name must be a non-empty string.");
  if (parseSemver(v.version) === null)
    errors.push(`Plugin version “${String(v.version)}” is not a version like “1.0.0”.`);
  if (parseSemver(v.apiVersion) === null)
    errors.push(`Plugin apiVersion “${String(v.apiVersion)}” is not a version like “3.0”.`);
  if (!isNonEmptyString(v.author)) errors.push("Plugin author must be a non-empty string.");
  if (!isNonEmptyString(v.license, 256))
    errors.push("Plugin license must be a non-empty string (for example “MIT” or “GPL-3.0-or-later”).");
  if (!Array.isArray(v.permissions)) {
    errors.push("Plugin permissions must be a list (possibly empty).");
  } else {
    const seen = new Set<string>();
    for (const p of v.permissions) {
      if (typeof p !== "string" || !(KNOWN_PERMISSIONS as readonly string[]).includes(p)) {
        errors.push(`Unknown permission “${String(p)}” — a plugin may only ask for: ${KNOWN_PERMISSIONS.join(", ")}.`);
      } else if (seen.has(p)) {
        errors.push(`Permission “${p}” is listed twice.`);
      } else {
        seen.add(p);
      }
    }
  }
  if (v.description !== undefined && typeof v.description !== "string")
    errors.push("Plugin description must be a string.");
  if (v.homepage !== undefined && typeof v.homepage !== "string") errors.push("Plugin homepage must be a string.");
  if (v.entry !== undefined && (typeof v.entry !== "string" || v.entry.trim().length === 0))
    errors.push("Plugin entry must be a non-empty file name (for example “index.js”).");
  if (v.entry !== undefined && typeof v.entry === "string" && v.entry.trim().length > 0) {
    // A manifest entry is a relative path inside the plugin folder: no
    // absolute path, no parent-directory (`..`) segment, no backslash, no
    // empty or `.` segment. The old charset check (`/^[A-Za-z0-9._/-]+$/`)
    // admitted `../../evil.js` and `/tmp/evil.js`, letting a crafted
    // manifest point the loader outside the plugin folder (Round 2
    // Issue 7, seq 471).
    const entry = v.entry;
    const badEntry =
      entry.startsWith("/") ||
      entry.includes("\\") ||
      entry.split("/").some((seg) => seg === ".." || seg === "." || seg === "" || !/^[A-Za-z0-9._-]+$/.test(seg));
    if (badEntry)
      errors.push(
        `Plugin entry “${entry}” must be a plain file name inside the plugin folder (no “..”, no leading “/”, no backslashes).`,
      );
  }
  if (v.minAppVersion !== undefined && parseSemver(v.minAppVersion) === null)
    errors.push(`Plugin minAppVersion “${String(v.minAppVersion)}” is not a version like “3.0.0”.`);
  if (v.workspacePanel !== undefined &&
      (!["project", "table", "flow", "off"].includes(typeof v.workspacePanel === "string" ? v.workspacePanel : "") || !v.entry)) {
    errors.push("workspacePanel requires an entry and must be project, table, flow or off.");
  }
  if (v.networkHosts !== undefined) {
    if (!Array.isArray(v.networkHosts)) {
      errors.push(
        "Plugin networkHosts must be a list of origins (for example [\"https://labforge.smitpatel.net\"]).",
      );
    } else {
      for (const host of v.networkHosts) {
        if (!isUsableFetchOrigin(host)) {
          errors.push(
            `Plugin networkHosts entry “${String(host)}” is not a usable origin — origins are https (or http on this computer), with no path.`,
          );
        }
      }
    }
  }

  // Publisher attestation (seq 755): shape-validated here; a
  // reserved-id package with the signature stripped (the downgrade
  // attack) is rejected by the loader's parse-time verification on
  // every install path (see the NOTE below). Reserved = the `titer.` prefix
  // admitted only via OFFICIAL_PLUGIN_IDS above. Signature length is
  // bounded (an RSA-2048 signature is 256 bytes ≈ 342 base64url chars;
  // 1024 chars admits RSA-4096 with headroom and refuses junk).
  if (v.publisherAttestation !== undefined) {
    const att = v.publisherAttestation;
    if (typeof att !== "object" || att === null || Array.isArray(att)) {
      errors.push("Plugin publisherAttestation must be an object { publisher, keyId, signature }.");
    } else {
      const a = att as Record<string, unknown>;
      if (!isNonEmptyString(a.publisher, 128)) errors.push("Plugin attestation publisher must be a non-empty string.");
      if (!isNonEmptyString(a.keyId, 128)) errors.push("Plugin attestation keyId must be a non-empty string.");
      if (
        typeof a.signature !== "string" ||
        a.signature.length === 0 ||
        a.signature.length > 1024 ||
        !/^[A-Za-z0-9_-]+$/.test(a.signature)
      ) {
        errors.push("Plugin attestation signature must be a base64url string.");
      }
    }
  }
  // NOTE (seq 755): a reserved id with NO attestation is refused by
  // the loader's parse-time verification (verifyPublisherAttestation),
  // not here — manifest validation stays a shape check (existing
  // LabForge pins validate manifest shape / review lines directly),
  // while every INSTALL path goes through parsePluginPackage, which
  // refuses an unsigned reserved-id package before anything records.

  if (errors.length) return { errors };
  return {
    manifest: {
      id: v.id as string,
      name: (v.name as string).trim(),
      version: v.version as string,
      apiVersion: v.apiVersion as string,
      author: (v.author as string).trim(),
      license: (v.license as string).trim(),
      permissions: [...(v.permissions as PluginPermission[])],
      ...(typeof v.description === "string" ? { description: v.description } : {}),
      ...(typeof v.homepage === "string" ? { homepage: v.homepage } : {}),
      ...(typeof v.entry === "string" ? { entry: v.entry } : {}),
      ...(typeof v.minAppVersion === "string" ? { minAppVersion: v.minAppVersion } : {}),
      ...(v.workspacePanel !== undefined ? { workspacePanel: v.workspacePanel as PluginManifest["workspacePanel"] } : {}),
      ...(Array.isArray(v.networkHosts) ? { networkHosts: [...(v.networkHosts as string[])] } : {}),
      ...(typeof v.publisherAttestation === "object" && v.publisherAttestation !== null
        ? {
            publisherAttestation: {
              publisher: (v.publisherAttestation as Record<string, unknown>).publisher as string,
              keyId: (v.publisherAttestation as Record<string, unknown>).keyId as string,
              signature: (v.publisherAttestation as Record<string, unknown>).signature as string,
            },
          }
        : {}),
    },
  };
}

/** Why a plugin cannot run on this build: `null` when it can. */
export function pluginIncompatibility(manifest: PluginManifest, appVersion: string): string | null {
  const api = parseSemver(manifest.apiVersion);
  if (api && api.major !== PLUGIN_API_MAJOR) {
    // The roadmap's message, verbatim in shape: "needs Titer 3.x".
    return (
      `“${manifest.name}” needs ${APP_NAME} ${api.major}.x — it was built for plugin API ` +
      `${api.major}.x, and this ${APP_NAME} speaks plugin API ${PLUGIN_API_MAJOR}.x. ` +
      `It is disabled until its author updates it.`
    );
  }
  const min = manifest.minAppVersion ? parseSemver(manifest.minAppVersion) : null;
  const app = parseSemver(appVersion);
  if (min && app && !semverAtLeast(app, min)) {
    return (
      `“${manifest.name}” needs ${APP_NAME} ${manifest.minAppVersion} or newer — ` +
      `this ${APP_NAME} is ${appVersion}. It is disabled until you update ${APP_NAME}.`
    );
  }
  return null;
}

/** The install/review lines for a manifest: name, version, author, license,
 *  then one plain-language line per permission (or "asks for no permissions").
 *  The `network` line names the declared fetch hosts (LabForge R1) — an
 *  absent `networkHosts` list renders as "no hosts declared", because the
 *  host fetch handler denies everything on an empty allowlist. */
export function manifestReviewLines(manifest: PluginManifest): string[] {
  const lines = [`${manifest.name} ${manifest.version} by ${manifest.author}`, `License: ${manifest.license}`];
  if (manifest.description) lines.push(manifest.description);
  const perms = describePermissions(manifest.permissions, manifest.networkHosts ?? []);
  lines.push(perms.length ? `This plugin can: ${perms.join("; ")}.` : "This plugin asks for no permissions.");
  return lines;
}
