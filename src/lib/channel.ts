// The update channel: a static version.json, fetched on startup, never the
// GitHub API (60 checks an hour per network — a lab's Macs share one).
// Shape is Cricket 07's channel manifest (see UPDATE-LOOP-105.md): the
// release script uploads the asset, then writes version.json LAST, so a
// manifest that answers always names an asset that is already there.
import { isNewer, isValidVersion } from "./version";
import { appVersion, fetchChannelManifestText } from "../native";

/** The channel manifest. The release pipeline publishes it before v2 ships. */
export const CHANNEL_MANIFEST_URL = "https://titer.smitpatel.net/channel/version.json";

const CACHED_KEY = "titer.updateManifest";

/** One downloadable file: its URL, sha256, and size in bytes. */
export interface ChannelAsset {
  url: string;
  sha256: string;
  size: number;
}

/** One platform's entry in the channel's startup block. The build numbers
 *  are recorded but not enforced: Titer versions are strings, and the
 *  version is the authority. */
export interface ChannelPlatform {
  latestVersion: string;
  latestBuild?: number;
  minVersion: string;
  minBuild?: number;
  updateUrl?: string;
}

export interface ChannelManifest {
  version: string;
  build?: number;
  notes?: string;
  released?: string;
  /** The installable asset (macOS: a zip of Titer.app). Absent on a
   *  platform with no shipped artifact yet — Linux today. */
  update?: ChannelAsset;
  full?: ChannelAsset;
  fullZip?: ChannelAsset;
  startup?: {
    schema?: number;
    enabled?: boolean;
    disabledMessage?: string;
    message?: string;
    platforms?: { mac?: ChannelPlatform; linux?: ChannelPlatform; windows?: ChannelPlatform };
  };
}

export type UpdateState =
  | { kind: "quiet" }
  | { kind: "optional"; version: string }
  | { kind: "forced"; version: string }
  | { kind: "disabled"; message: string };

/** Whether this is macOS: the installed @tauri-apps/api has no os module,
 *  so the webview's user agent decides. */
export function isMacOs(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent.includes("Mac");
}

/** Which platform this build reports in the update-check URL: the
 *  webview user agent decides (`Mac` → `macos`, `Win` → `windows`,
 *  anything else → `linux`). No `navigator` — the Node test env — reads
 *  `linux`, like `isMacOs()` reads false there. Coarse and public: the
 *  channel counts installs per platform, never per user. */
export function currentPlatform(): "macos" | "windows" | "linux" {
  if (typeof navigator === "undefined") return "linux";
  if (navigator.userAgent.includes("Mac")) return "macos";
  if (navigator.userAgent.includes("Win")) return "windows";
  return "linux";
}

/** The update-check URL: the channel manifest address with the running
 *  app's version and platform as query params, so the channel can count
 *  adoption per version and per platform (privacy-safe telemetry — the
 *  params are coarse public facts about the app binary, never an
 *  identifier). Pure, so the tests can drive it without the shell: the
 *  shell validates the params for shape before curl runs (see
 *  `is_manifest_fetch_url` in src-tauri/src/updater.rs), and the
 *  download path builds the same URL from compile-time constants. */
export function updateCheckUrl(version: string, platform: string): string {
  return `${CHANNEL_MANIFEST_URL}?v=${version}&p=${platform}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The installable asset, shape-checked as strictly as the shell checks
 *  it (`parse_channel_manifest` in updater.rs): an https URL is the
 *  shell's call, but a missing/mistyped url, sha256, or size here must
 *  not become an installable offer that fails minutes later. */
function isValidAsset(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.url === "string" &&
    value.url.length > 0 &&
    typeof value.sha256 === "string" &&
    /^[0-9a-fA-F]{64}$/.test(value.sha256) &&
    typeof value.size === "number" &&
    Number.isSafeInteger(value.size) &&
    value.size > 0
  );
}

/** A platform block: fields the updater reads must be version strings
 *  when present. Absent latestVersion/minVersion keep their existing
 *  fallbacks (top-level version, 0.0.0 floor); present-but-malformed
 *  rejects the whole manifest — decideUpdate reads it as a verdict. */
function isValidPlatform(value: unknown): boolean {
  return (
    isRecord(value) &&
    (value.latestVersion === undefined || isValidVersion(value.latestVersion)) &&
    (value.minVersion === undefined || isValidVersion(value.minVersion))
  );
}

/** Strict enough to take a verdict from: a usable version string, a
 *  well-typed startup block, and a well-formed installable asset when
 *  one is named. Unknown fields are tolerated for forward
 *  compatibility. Anything else is "not a manifest" — the fetch fails
 *  loud and falls back to cache/none, never to a false up-to-date. */
function isManifest(value: unknown): value is ChannelManifest {
  if (!isRecord(value) || !isValidVersion(value.version)) return false;
  if (value.update !== undefined && !isValidAsset(value.update)) return false;
  const startup = value.startup;
  if (startup !== undefined) {
    if (!isRecord(startup)) return false;
    if (startup.enabled !== undefined && typeof startup.enabled !== "boolean") return false;
    if (startup.disabledMessage !== undefined && typeof startup.disabledMessage !== "string") return false;
    const platforms = startup.platforms;
    if (platforms !== undefined) {
      if (!isRecord(platforms)) return false;
      if (platforms.mac !== undefined && !isValidPlatform(platforms.mac)) return false;
      if (platforms.linux !== undefined && !isValidPlatform(platforms.linux)) return false;
    }
  }
  return true;
}

/** Why the last live manifest fetch failed, if it did: the reason the
 *  update check shows when it cannot reach the channel either. The P0
 *  hid this entirely — the dialog said only "check your internet
 *  connection" while the network was fine. Cleared on a good fetch. */
let lastFetchError: string | null = null;

/** The last live channel fetch's failure reason, if it failed. */
export function lastChannelFetchError(): string | null {
  return lastFetchError;
}

/** Whether the manifest the last `fetchChannelManifest` call returned
 *  came from the local cache after the live fetch failed (BUG-133): the
 *  caller must not treat it as a verdict on the current version — an
 *  offline check that trusts it reports "up to date" from stale bytes.
 *  False after a live fetch, and false when nothing was cached. */
let lastManifestWasCached = false;

/** Whether the last fetched manifest was stale cache, not a live answer. */
export function lastChannelManifestWasCached(): boolean {
  return lastManifestWasCached;
}

/** The channel manifest: the live one when it answers, else the cached
 *  one, else null (offline with nothing cached, or the channel not
 *  published yet — a designed state, never an error). A fetch that answers
 *  replaces the cache. The fetch goes through the shell's curl, not the
 *  webview: the webview enforces CORS and the channel host sends no
 *  Access-Control-Allow-Origin, so the in-page fetch failed fast while
 *  curl answered 200 (P0, Nov 19 2026).
 *  `fetchText` is the seam the tests drive (production fetches through
 *  the shell); a cached return is flagged via
 *  `lastChannelManifestWasCached()`, so callers can tell stale from live.
 *  The production fetch carries `?v=<running version>&p=<platform>` (see
 *  `updateCheckUrl`) so the channel counts adoption per version and
 *  platform — no identifier, just the app's own version and OS. */
export async function fetchChannelManifest(
  fetchText: () => Promise<string> = async () =>
    fetchChannelManifestText(updateCheckUrl(await appVersion(), currentPlatform())),
): Promise<ChannelManifest | null> {
  try {
    const text = await fetchText();
    const manifest: unknown = JSON.parse(text);
    if (isManifest(manifest)) {
      lastFetchError = null;
      lastManifestWasCached = false;
      try {
        localStorage.setItem(CACHED_KEY, JSON.stringify(manifest));
      } catch {
        // No storage: the live manifest still counts.
      }
      return manifest;
    }
    // The shell answered, but not with a manifest (an error page, a
    // wrong shape): say what it was, then fall back to the cache.
    lastFetchError = `the channel answered, but not with a manifest (${text.slice(0, 120)})`;
    console.error(`[update] ${lastFetchError}`);
  } catch (err) {
    // Offline, the channel not published yet, or the shell's fetch
    // refused: log the reason — the P0 swallowed it, and the dialog
    // that followed blamed the internet while the network was fine.
    // (curl's error names the HTTP status where there is one, e.g.
    // "returned error: 404".)
    lastFetchError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    console.error(`[update] channel manifest fetch failed: ${lastFetchError}`);
  }
  try {
    const cached: unknown = JSON.parse(localStorage.getItem(CACHED_KEY) ?? "null");
    if (isManifest(cached)) {
      lastManifestWasCached = true;
      return cached;
    }
    lastManifestWasCached = false;
    return null;
  } catch {
    lastManifestWasCached = false;
    return null;
  }
}

/** Which update state this version is in against the manifest:
 *  - disabled: the channel says updates are paused — run normally, no offers.
 *  - quiet: this version is the latest (or newer).
 *  - forced: this version is below the channel's floor — it must not run.
 *  - optional: a newer version is out, this one may keep running.
 *  `isMac` is the caller's platform (BUG-133): the module's user-agent
 *  sniff is only the default for callers with no platform of their own —
 *  `checkForUpdates` passes `deps.isMacOs()`, so a Mac build offers the
 *  Mac platform block even where the webview UA says otherwise. */
/** The manifest's platform block for a caller. With an explicit
 *  `platform` (lane L5: `update/platform-install-paths`) the block is
 *  that platform's own — Windows no longer falls into the Linux block,
 *  whose latestVersion/minVersion judged every non-Mac install. Without
 *  one, the legacy boolean decides (mac block on a Mac, linux block
 *  otherwise), which is what existing callers and pins rely on. A
 *  platform with no block (Windows in today's live manifest) gets no
 *  block: the top-level version and the 0.0.0 floor apply, never
 *  another platform's floor. */
function platformBlock(
  manifest: ChannelManifest,
  isMac: boolean,
  platform?: "macos" | "windows" | "linux",
): ChannelPlatform | undefined {
  const blocks = manifest.startup?.platforms;
  if (platform === "windows") return blocks?.windows;
  if (platform === "macos") return blocks?.mac;
  if (platform === "linux") return blocks?.linux;
  return isMac ? blocks?.mac : blocks?.linux;
}

/** The newest version the manifest names for this platform: the platform
 *  block's latestVersion, else the manifest's top-level version. Shared
 *  by decideUpdate and the version-aware daily throttle (updates.ts). */
export function latestManifestVersion(
  manifest: ChannelManifest,
  isMac: boolean,
  platform?: "macos" | "windows" | "linux",
): string {
  return platformBlock(manifest, isMac, platform)?.latestVersion ?? manifest.version;
}

export function decideUpdate(
  current: string,
  manifest: ChannelManifest,
  isMac: boolean = isMacOs(),
  platform?: "macos" | "windows" | "linux",
): UpdateState {
  if (manifest.startup?.enabled === false) {
    return { kind: "disabled", message: manifest.startup.disabledMessage ?? "Titer updates are paused right now." };
  }
  const block = platformBlock(manifest, isMac, platform);
  const latest = latestManifestVersion(manifest, isMac, platform);
export function latestManifestVersion(manifest: ChannelManifest, isMac: boolean): string {
  const platform = isMac ? manifest.startup?.platforms?.mac : manifest.startup?.platforms?.linux;
  const candidate: unknown = platform?.latestVersion ?? manifest.version;
  if (!isValidVersion(candidate)) {
    throw new Error(`invalid channel manifest: latest version ${JSON.stringify(candidate) ?? String(candidate)} is not a version string`);
  }
  // Normalised without the "v": the shell compares the manifest version
  // with the offered version and with the bundle stamp, both bare.
  return candidate.replace(/^v/i, "");
}

export function decideUpdate(current: string, manifest: ChannelManifest, isMac: boolean = isMacOs()): UpdateState {
  // Callers that bypass the fetch parser (release-verify, tests) get
  // the same strictness: a malformed verdict input throws here, and
  // the update check's catch turns it into a loud couldn't-check —
  // never a silent quiet, offer, or confused TypeError.
  if (!isValidVersion(current)) throw new Error(`invalid current version ${JSON.stringify(current) ?? String(current)}`);
  const startup = manifest.startup as unknown as Record<string, unknown> | undefined;
  if (startup !== undefined && !isRecord(startup)) throw new Error("invalid channel manifest: startup is not an object");
  if (startup?.enabled !== undefined && typeof startup.enabled !== "boolean") {
    throw new Error("invalid channel manifest: startup.enabled is not a boolean");
  }
  const platforms = startup?.platforms;
  if (platforms !== undefined && !isRecord(platforms)) throw new Error("invalid channel manifest: startup.platforms is not an object");
  const platformRaw = isRecord(platforms) ? (isMac ? platforms.mac : platforms.linux) : undefined;
  if (platformRaw !== undefined && !isRecord(platformRaw)) throw new Error("invalid channel manifest: platform entry is not an object");
  const platform = platformRaw as ChannelPlatform | undefined;
  if (platform?.minVersion !== undefined && !isValidVersion(platform.minVersion)) {
    throw new Error(`invalid channel manifest: minVersion ${JSON.stringify(platform.minVersion) ?? String(platform.minVersion)} is not a version string`);
  }
  const latest = latestManifestVersion(manifest, isMac);
  if (startup?.enabled === false) {
    const message = startup.disabledMessage;
    return { kind: "disabled", message: typeof message === "string" ? message : "Titer updates are paused right now." };
  }
  if (!isNewer(latest, current)) return { kind: "quiet" };
  const min = block?.minVersion ?? "0.0.0";
  if (isNewer(min, current)) return { kind: "forced", version: latest };
  return { kind: "optional", version: latest };
}
