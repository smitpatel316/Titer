// The update channel: a static version.json, fetched on startup, never the
// GitHub API (60 checks an hour per network — a lab's Macs share one).
// Shape is Cricket 07's channel manifest (see UPDATE-LOOP-105.md): the
// release script uploads the asset, then writes version.json LAST, so a
// manifest that answers always names an asset that is already there.
import { isNewer, isValidVersion } from "./version";
import { appVersion, fetchChannelManifestText, hostArch } from "../native";

/** The channel manifest. The release pipeline publishes it before v2 ships. */
export const CHANNEL_MANIFEST_URL = "https://titer.smitpatel.net/channel/version.json";

const CACHED_KEY = "titer.updateManifest";

/** One downloadable file: its URL, sha256, and size in bytes.
 *  `signature` (Lane B, additive): base64 Ed25519 over the canonical
 *  asset payload (see `canonicalAssetPayload`), made with the offline
 *  publisher key. Absent on manifests published before signing existed;
 *  shipped clients ignore the unknown field entirely. */
export interface ChannelAsset {
  url: string;
  sha256: string;
  size: number;
  signature?: string;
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
  /** The installable asset (macOS: a zip of Titer.app). In-place
   *  install is macOS-only; Linux ships an AppImage and Windows an
   *  exe, both as manual downloads (the linux platform block's
   *  updateUrl names the AppImage). */
  update?: ChannelAsset;
  /** Per-arch installable assets (Dec 16 2026): each Mac downloads
   *  its own build — the single `update` zip is one arch only, and
   *  the shell's arch guard refuses it on the other. The shell picks
   *  by host arch and falls back to `update`; the page only needs to
   *  know an installable asset exists. */
  updateArm64?: ChannelAsset;
  updateX64?: ChannelAsset;
  /** Per-architecture installable assets (Lane B, additive-only): keyed
   *  by the arch labels clients send in the fetch (`arm64`, `x64`). When
   *  present, a client is offered ONLY its own arch's asset — never the
   *  legacy `update` zip, which may be built for the other processor
   *  (the #108 Mach-O guard stays as belt-and-braces at apply time).
   *  Manifests without this field keep the legacy single-asset behaviour
   *  for every client, shipped ones included: old parsers ignore the
   *  unknown field, new parsers fall back to `update`. */
  updateByArch?: { arm64?: ChannelAsset; x64?: ChannelAsset };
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

/** The running app's CPU architecture label for the channel: `arm64`,
 *  `x64`, or `unknown`. In the native app the shell is authoritative
 *  (`std::env::consts::ARCH` via the `update_host_arch` command) — the
 *  webview user agent cannot be trusted here (WKWebView reports Intel
 *  on Apple Silicon), and a wrong label would offer the wrong arch's
 *  asset. The UA sniff below only serves the browser preview, where no
 *  in-place install ever runs. Never an identifier: a coarse public
 *  fact about the app binary, like the platform param. */
export type ArchLabel = "arm64" | "x64" | "unknown";

export async function currentArch(): Promise<ArchLabel> {
  try {
    const fromShell = await hostArch();
    if (fromShell === "arm64" || fromShell === "x64") return fromShell;
  } catch {
    // No shell (browser preview, tests): fall through to the UA sniff.
  }
  if (typeof navigator === "undefined") return "unknown";
  const ua = navigator.userAgent ?? "";
  if (/arm64|aarch64/i.test(ua)) return "arm64";
  if (/x86_64|win64|x64|intel/i.test(ua)) return "x64";
  return "unknown";
}

/** The update-check URL: the channel manifest address with the running
 *  app's version and platform as query params, so the channel can count
 *  adoption per version and per platform (privacy-safe telemetry — the
 *  params are coarse public facts about the app binary, never an
 *  identifier). Pure, so the tests can drive it without the shell: the
 *  shell validates the params for shape before curl runs (see
 *  `is_manifest_fetch_url` in src-tauri/src/updater.rs), and the
 *  download path builds the same URL from compile-time constants.
 *  Lane B adds the architecture (`a=arm64|x64`) when known, so the
 *  channel can publish per-arch assets and count them; clients that
 *  don't know their arch (or shipped clients, which never send it)
 *  omit the param and keep the legacy aggregate bucket. */
export function updateCheckUrl(version: string, platform: string, arch?: ArchLabel): string {
  const base = `${CHANNEL_MANIFEST_URL}?v=${version}&p=${platform}`;
  return arch === "arm64" || arch === "x64" ? `${base}&a=${arch}` : base;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The installable asset, shape-checked as strictly as the shell checks
 *  it (`parse_channel_manifest` in updater.rs): an https URL is the
 *  shell's call, but a missing/mistyped url, sha256, or size here must
 *  not become an installable offer that fails minutes later. */
/** An Ed25519 signature is 64 bytes: CANONICAL padded standard base64
 *  decoding to exactly 64 bytes — the same encoding the shell's
 *  `STANDARD` decoder requires (`verify_asset_signature` in
 *  updater.rs). Decoding alone is not enough: `atob` accepts padding
 *  stripped input the shell then refuses, which would read "ok" here
 *  and fail at download. Re-encoding must reproduce the value exactly.
 *  A present-but-malformed signature is a tamper signal, not a cosmetic
 *  flaw — the manifest is rejected loud (like a malformed asset) rather
 *  than quietly dropping to the unsigned path. */
function isValidSignature(value: unknown): boolean {
  if (typeof value !== "string" || value.length === 0) return false;
  try {
    const bytes = decodeBase64(value);
    if (bytes.length !== 64) return false;
    let bin = "";
    for (const byte of bytes) bin += String.fromCharCode(byte);
    return btoa(bin) === value;
  } catch {
    return false;
  }
}

function decodeBase64(value: string): Uint8Array {
  const bin = atob(value);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function isValidAsset(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.url === "string" &&
    value.url.length > 0 &&
    typeof value.sha256 === "string" &&
    /^[0-9a-fA-F]{64}$/.test(value.sha256) &&
    typeof value.size === "number" &&
    Number.isSafeInteger(value.size) &&
    value.size > 0 &&
    (value.signature === undefined || isValidSignature(value.signature))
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
  if (value.updateArm64 !== undefined && !isValidAsset(value.updateArm64)) return false;
  if (value.updateX64 !== undefined && !isValidAsset(value.updateX64)) return false;
  // Per-arch block (Lane B): when present it must be an object whose
  // known-arch entries are valid assets. Unknown arch keys are future
  // schema — tolerated here, never selected by `assetForArch`. A
  // malformed known entry rejects the whole manifest, like `update`.
  const byArch = value.updateByArch;
  if (byArch !== undefined) {
    if (!isRecord(byArch)) return false;
    if (byArch.arm64 !== undefined && !isValidAsset(byArch.arm64)) return false;
    if (byArch.x64 !== undefined && !isValidAsset(byArch.x64)) return false;
  }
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
      if (platforms.windows !== undefined && !isValidPlatform(platforms.windows)) return false;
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
    fetchChannelManifestText(updateCheckUrl(await appVersion(), currentPlatform(), await currentArch())),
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
  const candidate: unknown = platformBlock(manifest, isMac, platform)?.latestVersion ?? manifest.version;
  if (!isValidVersion(candidate)) {
    throw new Error(`invalid channel manifest: latest version ${JSON.stringify(candidate) ?? String(candidate)} is not a version string`);
  }
  return candidate.replace(/^v/i, "");
}

export function decideUpdate(
  current: string,
  manifest: ChannelManifest,
  isMac: boolean = isMacOs(),
  platform?: "macos" | "windows" | "linux",
): UpdateState {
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
  const block = platformBlock(manifest, isMac, platform);
  if (block !== undefined && !isRecord(block)) throw new Error("invalid channel manifest: platform entry is not an object");
  if (block?.minVersion !== undefined && !isValidVersion(block.minVersion)) {
    throw new Error(`invalid channel manifest: minVersion ${JSON.stringify(block.minVersion) ?? String(block.minVersion)} is not a version string`);
  }
  const latest = latestManifestVersion(manifest, isMac, platform);
  if (startup?.enabled === false) {
    const message = startup.disabledMessage;
    return { kind: "disabled", message: typeof message === "string" ? message : "Titer updates are paused right now." };
  }
  if (!isNewer(latest, current)) return { kind: "quiet" };
  const min = block?.minVersion ?? "0.0.0";
  if (isNewer(min, current)) return { kind: "forced", version: latest };
  return { kind: "optional", version: latest };
}

// ── Lane B: per-arch asset selection + publisher signature ──────────────────
//
// The manifest stays backward-compatible in both directions (pinned in
// tests/plane6/updater-hardening.ts):
// - Shipped clients (pre-Lane B) ignore `updateByArch` and `signature`
//   (unknown fields) and keep using the legacy `update` asset.
// - This client reads a legacy manifest (no `updateByArch`, no
//   signatures) through the same code path as shipped clients did.
//
// Selection rule: a manifest WITH `updateByArch` offers this client only
// its own arch's entry — an Intel Mac is never offered the arm64 zip
// again (the #108 Mach-O guard at apply time remains as
// belt-and-braces). A missing entry, or an unknown client arch against
// a per-arch manifest, selects nothing: the offer becomes the manual
// download with truthful text. Only a manifest with NO `updateByArch`
// at all falls back to the legacy `update` asset, which is what keeps
// the rollout safe until the channel publishes per-arch assets.

export interface SelectedAsset {
  asset: ChannelAsset;
  /** The label bound into the signature payload: the client's arch for
   *  a per-arch entry, `legacy` for the single-asset fallback. */
  archLabel: "arm64" | "x64" | "legacy";
}

export function assetForArch(manifest: ChannelManifest, arch: ArchLabel): SelectedAsset | null {
  const byArch = manifest.updateByArch;
  if (byArch !== undefined) {
    if (arch !== "arm64" && arch !== "x64") return null;
    const asset = byArch[arch];
    return asset ? { asset, archLabel: arch } : null;
  }
  // Flat per-arch fields (Dec 16 2026, main): this arch's entry when
  // named, else the legacy `update` fallback — main's shell picks the
  // same way (`parse_channel_manifest_for_arch` in updater.rs).
  if (arch === "arm64" && manifest.updateArm64) return { asset: manifest.updateArm64, archLabel: "arm64" };
  if (arch === "x64" && manifest.updateX64) return { asset: manifest.updateX64, archLabel: "x64" };
  return manifest.update ? { asset: manifest.update, archLabel: "legacy" } : null;
}

/** The pinned publisher public key (base64 Ed25519, raw 32 bytes).
 *  Pinned at the Dec 16, 2026 key ceremony: generated on Smit's Mac,
 *  private half held only there (~/.titer/, 600) and backed up by
 *  Smit offline — it never enters this repo or any build. SHA-256
 *  fingerprint of the DER public key:
 *  b6c81ee5b31fbb11b2ce8d98a0a4c0530566bbc922606205ca42758c415d5ef9.
 *  A signed manifest that does not verify against this key fails
 *  loud (see `verifyAssetSignature`). REQUIRE_MANIFEST_SIGNATURE
 *  stays false until this key has shipped in a release and the live
 *  channel is verified to sign every asset. */
export const PUBLISHER_PUBLIC_KEY_B64 = "QIg4pUjDLWfw2ZohSfZcNfZWeGUgLlEIGPw1CHJM9f0=";

/** Whether an unsigned manifest is refused outright. FALSE during the
 *  compat window: manifests published before signing existed carry no
 *  signature, and refusing them would brick the update channel until
 *  the channel starts signing. The ceremony flips this to true only
 *  after (a) the public key above has shipped in a release and (b) the
 *  live channel is verified to sign every asset. Pinned both ways. */
export const REQUIRE_MANIFEST_SIGNATURE = false;

/** The canonical bytes a publisher signature covers: the asset's
 *  identity, newline-joined, no JSON whitespace fragility. The shell
 *  (`canonical_asset_payload` in updater.rs) builds the identical
 *  string for the asset it resolved — the shared test vectors in
 *  tests/plane6/updater-hardening.ts pin the two implementations to
 *  the same bytes. The sha256 is lower-cased: manifests in the wild
 *  carry both cases and the hash comparison is case-insensitive. */
export function canonicalAssetPayload(manifest: ChannelManifest, selection: SelectedAsset): string {
  const version = manifest.version.replace(/^v/i, "");
  const { asset, archLabel } = selection;
  return ["TiterUpdate1", version, archLabel, asset.url, asset.sha256.toLowerCase(), String(asset.size)].join("\n");
}

export type SignatureVerdict =
  | "ok" // signed, and the signature verifies against the pinned key
  | "absent-compat" // unsigned, compat window (REQUIRE_MANIFEST_SIGNATURE=false)
  | "absent-required" // unsigned, but signatures are required — refuse
  | "present-no-key" // signed, but no publisher key is configured — refuse loud
  | "bad" // signed, key configured, signature does not verify — refuse
  | "malformed" // signed, but the signature is not 64-byte base64 — refuse
  | "unverifiable"; // signed, key configured, verifier unavailable here — refuse loud

/** Whether a verdict may proceed to an installable offer. Everything
 *  except `ok` / `absent-compat` refuses, loudly and with the manual
 *  download as the only offered path. */
export function signatureVerdictAllowsInstall(v: SignatureVerdict): boolean {
  return v === "ok" || v === "absent-compat";
}

export interface SignaturePolicyOptions {
  publicKeyB64?: string;
  requireSignature?: boolean;
  /** Crypto seam: production uses WebCrypto Ed25519; tests drive a
   *  node:crypto-backed verifier (and fault injectors). */
  verify?: (payload: string, signatureB64: string, publicKeyB64: string) => Promise<boolean>;
}

async function webCryptoVerify(payload: string, signatureB64: string, publicKeyB64: string): Promise<boolean> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("WebCrypto unavailable");
  const key = await subtle.importKey("raw", decodeBase64(publicKeyB64) as BufferSource, "Ed25519", false, ["verify"]);
  return subtle.verify("Ed25519", key, decodeBase64(signatureB64) as BufferSource, new TextEncoder().encode(payload));
}

/** The signature policy for one selected asset. Pure over its inputs
 *  except the injected verifier. Never throws: every failure mode is a
 *  named verdict the caller turns into truthful dialog text. */
export async function verifyAssetSignature(
  manifest: ChannelManifest,
  selection: SelectedAsset,
  opts: SignaturePolicyOptions = {},
): Promise<SignatureVerdict> {
  const publicKeyB64 = opts.publicKeyB64 ?? PUBLISHER_PUBLIC_KEY_B64;
  const requireSignature = opts.requireSignature ?? REQUIRE_MANIFEST_SIGNATURE;
  const signature = selection.asset.signature;
  if (signature === undefined) return requireSignature ? "absent-required" : "absent-compat";
  if (!isValidSignature(signature)) return "malformed";
  if (!publicKeyB64) return "present-no-key";
  try {
    // A configured key that is not a 32-byte Ed25519 key is a build
    // misconfiguration, not a manifest verdict: fail loud the same way.
    if (decodeBase64(publicKeyB64).length !== 32) return "unverifiable";
  } catch {
    return "unverifiable";
  }
  try {
    const ok = await (opts.verify ?? webCryptoVerify)(canonicalAssetPayload(manifest, selection), signature, publicKeyB64);
    return ok ? "ok" : "bad";
  } catch {
    return "unverifiable";
  }
}
