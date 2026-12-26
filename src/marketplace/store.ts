// The marketplace store: index + installed plugins + pins, behind one
// object the dialog (and later MCP) talks to. Network, storage, the clock
// and the loader are all injected, so pins run offline and deterministic.
//
// Install flow: resolve bytes → sha256 verify (mismatch = refuse, loud) →
// loader.loadPluginFromZip → loader.installPlugin → record persisted
// DISABLED → review step (requestEnable → confirmEnable) enables it.
// Uninstall disables (unregisters at once) and removes the record, the
// cached zip and the pin's trace — nothing of the plugin is left behind.

import { sha256Hex } from "./hash";
import {
  DEFAULT_INDEX_URL,
  MIRROR_INDEX_URL,
  listingVersionEntry,
  mirrorMarketplaceUrl,
  parseMarketplaceIndex,
  searchListings,
  type MarketplaceIndex,
  type MarketplaceListing,
} from "./index";
import type { PluginLoaderPort, PluginPermission, PluginRecord } from "./loader-port";
import {
  getPluginWebview,
  launchPluginWebview,
  teardownPluginWebview,
  onPluginDisabled,
  onPluginUninstalled,
  type PluginWebviewSession,
} from "../plugins/isolation";
import { normalizeAllowedOrigin } from "../plugins/host-fetch";
import { persistedEntrySource } from "../plugins/loader";
import { parseSemver } from "../plugins/manifest";
import { clearPin as clearStoredPin, pinnedVersion as storedPin, savePin as saveStoredPin } from "./pins";
import { availableUpdateFor } from "./updates";
import { defaultStorage, type StorageLike } from "./storage";

/** Installed records, as a JSON array of PluginRecord, in storage. */
export const MARKETPLACE_INSTALLED_KEY = "titer.marketplace.installed.v1";

/** The last successfully fetched index, persisted so a later launch
 *  (or a refresh that hits a 503) still browses real listings instead
 *  of only the bundled sample. */
export const MARKETPLACE_INDEX_CACHE_KEY = "titer.marketplace.index-cache.v1";

/** Backoff between index-fetch attempts (canonical, cache-busted
 *  canonical, mirror). Short: the dialog is waiting, and a 503 edge
 *  either clears or the mirror answers. */
export const MARKETPLACE_INDEX_RETRY_DELAYS_MS: readonly number[] = [400, 1200];

/** Where the loaded index came from — drives the stale notice wording. */
export type MarketplaceIndexOrigin = "live" | "mirror" | "cache" | "bundled" | "managed" | "loaded";

/** fetchIndex outcome: a fresh index, a stale-but-usable index with a
 *  plain-language notice (never a red error when listings are on
 *  screen), or errors when nothing usable is loaded. */
export type FetchIndexResult =
  | { index: MarketplaceIndex; stale?: false; notice?: string; superseded?: true }
  | { index: MarketplaceIndex; stale: true; notice: string; superseded?: true }
  | { errors: string[]; superseded?: true };

export interface MarketplaceStoreDeps {
  managed?: { listing: MarketplaceListing; allowed: readonly PluginPermission[]; incompatibility?: string };
  loader: PluginLoaderPort;
  storage?: StorageLike;
  /** Fetch index text. Default: global fetch. */
  fetchText?: (url: string) => Promise<string>;
  /** Fetch a plugin zip. Default: global fetch. */
  fetchBytes?: (url: string) => Promise<Uint8Array>;
  /** Load a bundled fixture zip by file name (offline sample). */
  loadBundledZip?: (name: string) => Promise<Uint8Array>;
  now?: () => number;
  /** Delay between index-fetch retries. Default: setTimeout. Tests inject
   *  an instant recorder so retry/backoff pins run offline and fast. */
  sleep?: (ms: number) => Promise<void>;
  appVersion?: string;
  /** The host's open-project identity at launch (seq 756): every
   *  production launch site binds the plugin session to it as
   *  `boundProjectId`, so the IPC guard denies calls naming a foreign
   *  project. Omitted only in legacy/test contexts (sessions launch
   *  unbound, the pre-756 behaviour). Production wiring supplies
   *  `currentOpenProjectId` from src/plugins/open-project.ts. */
  openProjectId?: () => string | undefined;
}

/** Whether two declared host lists name the same origins, compared in
 *  canonical origin form (so case or a trailing slash never reads as a
 *  scope change). A list that does not parse falls back to its trimmed
 *  text — manifest validation already rejects unusable origins, so
 *  this is only belt-and-braces for hand-built records. */
function sameOriginSet(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  const canon = (hosts: readonly string[] | undefined): Set<string> =>
    new Set((hosts ?? []).map((h) => normalizeAllowedOrigin(h) ?? h.trim().toLowerCase()));
  const sa = canon(a);
  const sb = canon(b);
  return sa.size === sb.size && [...sa].every((h) => sb.has(h));
}

/** Hostile-input caps for the default fetchers (sweep 146: these were
 *  the one network surface with neither a deadline nor a byte cap —
 *  a hostile or broken index/download host could stream unbounded
 *  bytes into memory, or hang the install forever). The index is a
 *  JSON catalogue; a plugin zip past the file-read ceiling is refused
 *  before its hash is even checked. */
export const MAX_MARKETPLACE_INDEX_BYTES = 8 * 1024 * 1024;
export const MAX_PLUGIN_DOWNLOAD_BYTES = 64 * 1024 * 1024;
export const MARKETPLACE_INDEX_TIMEOUT_MS = 30_000;
export const PLUGIN_DOWNLOAD_TIMEOUT_MS = 120_000;

/** Read a response body with a hard byte cap, cancelling the stream
 *  the moment it is exceeded instead of buffering the whole body. */
export async function readResponseBytesCapped(
  res: Response,
  maxBytes: number,
  what: string,
): Promise<Uint8Array> {
  const reader = res.body?.getReader();
  if (!reader) {
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength > maxBytes) {
      throw new Error(`${what} is too large (over ${maxBytes} bytes) — refused.`);
    }
    return bytes;
  }
  const chunks: Uint8Array[] = [];
  let seen = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    seen += value.byteLength;
    if (seen > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error(`${what} is too large (over ${maxBytes} bytes) — refused.`);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(seen);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function defaultFetchText(url: string): Promise<string> {
  // cache: "no-store" — a transient 503 must not be replayed from the
  // WebView HTTP cache on every later refresh (the Dec 25 report: the
  // installed app kept showing 503 while curl got 200).
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(MARKETPLACE_INDEX_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`the index host answered ${res.status} for ${url}`);
  const bytes = await readResponseBytesCapped(res, MAX_MARKETPLACE_INDEX_BYTES, "The marketplace index");
  return new TextDecoder().decode(bytes);
}

async function defaultFetchBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(PLUGIN_DOWNLOAD_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`the download host answered ${res.status} for ${url}`);
  return readResponseBytesCapped(res, MAX_PLUGIN_DOWNLOAD_BYTES, "The plugin download");
}

export class MarketplaceStore {
  readonly storage: StorageLike;
  private readonly loader: PluginLoaderPort;
  private readonly fetchText: (url: string) => Promise<string>;
  private readonly fetchBytes: (url: string) => Promise<Uint8Array>;
  private readonly loadBundledZip?: (name: string) => Promise<Uint8Array>;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly appVersion: string;
  private readonly openProjectId?: () => string | undefined;
  private index: MarketplaceIndex | null = null;
  private indexOrigin: MarketplaceIndexOrigin | null = null;
  /** When the loaded index was fetched (cache restore reads it back
   *  from storage; sweep 173 D6 — it was written but never read, so
   *  cache age was invisible). Null when unknown. */
  private indexFetchedAt: number | null = null;
  /** Sweep 173 D5: monotonic fetch generation — only the latest
   *  fetchIndex may commit or persist; an older concurrent refresh
   *  resolving late must not overwrite newer listings or the cache. */
  private fetchGeneration = 0;
  private installed = new Map<string, PluginRecord>();
  private zipCache = new Map<string, Uint8Array>();
  // The entry source lives ON the installed record now (seq 598), not
  // in a cache: before 2.0.10 it was held in an in-memory-only
  // `entrySourceCache`, so after an app restart neither the cache nor
  // the zip was there and an enabled plugin's Isolation frame could not
  // be relaunched — the panel opened empty. The zip bytes are still
  // cached in memory only (a re-download recovers them); the entry
  // source is small enough to persist (see persistedEntrySource's cap).

  readonly managed?: MarketplaceStoreDeps["managed"];

  constructor(deps: MarketplaceStoreDeps) {
    this.managed = deps.managed;
    if (deps.managed) {
      this.index = { formatVersion: 1, updatedAt: "", listings: [deps.managed.listing] };
      this.indexOrigin = "managed";
    }
    this.loader = deps.loader;
    this.storage = deps.storage ?? defaultStorage();
    this.fetchText = deps.fetchText ?? defaultFetchText;
    this.fetchBytes = deps.fetchBytes ?? defaultFetchBytes;
    this.loadBundledZip = deps.loadBundledZip;
    this.now = deps.now ?? (() => Date.now());
    this.sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.appVersion = deps.appVersion ?? "2.0.1";
    this.openProjectId = deps.openProjectId;
    if (!deps.managed) this.loadCachedIndex();
    this.loadInstalled();
  }

  /** The project to bind a launching session to (seq 756): the host
   *  open-project identity, sanitised — a blank/throwing provider
   *  reads as unbound rather than blocking the launch. */
  private boundProjectId(): string | undefined {
    if (this.openProjectId === undefined) return undefined;
    try {
      const value = this.openProjectId();
      // Exact identity (CR #132): trim only tests for blank — the
      // granted-command scope comparison is exact against the actual
      // supplied path, so a trimmed binding would reject same-project
      // calls whose path carries surrounding space.
      return typeof value === "string" && value.trim().length > 0 ? value : undefined;
    } catch {
      return undefined;
    }
  }

  /** Launch options fragment binding a session to the open project
   *  when the host supplied an identity (seq 756). */
  private boundLaunchOption(): { boundProjectId: string } | Record<string, never> {
    const boundProjectId = this.boundProjectId();
    return boundProjectId !== undefined ? { boundProjectId } : {};
  }

  /** Restore the last successfully fetched index, if one was persisted.
   *  A corrupt or unparsable cache is ignored (the bundled sample then
   *  loads in wiring). Sweep 173 D6: the cache NEVER confers
   *  publisherVerified — the stored sourceUrl is attacker-writable
   *  storage, so trusting it let a poisoned cache badge arbitrary
   *  listings as verified; verification returns on the next live
   *  canonical fetch. The cache does not expire (offline browsing is
   *  its purpose), but its age is read back and shown in the dialog. */
  private loadCachedIndex(): void {
    try {
      const raw = this.storage.getItem(MARKETPLACE_INDEX_CACHE_KEY);
      if (!raw) return;
      const cached = JSON.parse(raw) as { text?: unknown; sourceUrl?: unknown; fetchedAt?: unknown };
      if (typeof cached.text !== "string") return;
      const parsed = parseMarketplaceIndex(cached.text);
      if ("errors" in parsed) return;
      // Sweep 176 F2: a future-dated cached index (poisoned before
      // the sweep 175 C7 fetch guard, or via attacker-writable
      // storage) must not be served from cache either — refuse it
      // and fall back to the bundled sample. Same 24h skew as C7.
      const cachedMs = Date.parse(parsed.index.updatedAt);
      if (Number.isFinite(cachedMs) && cachedMs > this.now() + 24 * 60 * 60 * 1000) return;
      this.index = parsed.index;
      this.indexOrigin = "cache";
      const fetchedAt = cached.fetchedAt;
      this.indexFetchedAt =
        typeof fetchedAt === "number" && Number.isFinite(fetchedAt) && fetchedAt > 0 &&
        fetchedAt <= this.now() + 5 * 60_000
          ? fetchedAt
          : null;
    } catch {
      // A corrupt cache starts from the bundled sample, never a crash.
    }
  }

  private persistIndexCache(text: string, sourceUrl: string): void {
    this.indexFetchedAt = this.now();
    try {
      this.storage.setItem(
        MARKETPLACE_INDEX_CACHE_KEY,
        JSON.stringify({ text, sourceUrl, fetchedAt: this.indexFetchedAt }),
      );
    } catch {
      // Cache persistence is best-effort (quota/denied storage).
    }
  }

  /** Age of the cached index in ms, when showing cached listings
   *  with a known fetch time (sweep 173 D6); otherwise null. */
  getIndexCacheAgeMs(): number | null {
    if (this.indexOrigin !== "cache" || this.indexFetchedAt === null) return null;
    return Math.max(0, this.now() - this.indexFetchedAt);
  }

  private commitIndex(index: MarketplaceIndex, origin: MarketplaceIndexOrigin): void {
    this.index = index;
    this.indexOrigin = origin;
    if (origin !== "cache") this.indexFetchedAt = this.now();
  }

  private loadInstalled(): void {
    try {
      const raw = this.storage.getItem(MARKETPLACE_INSTALLED_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return;
      for (const value of parsed) {
        const record = value as PluginRecord;
        if (typeof record?.manifest?.id === "string") this.installed.set(record.manifest.id, record);
      }
      // Seq 461: the record survived, the registry did not — an enabled
      // plugin's analyses must be re-registered on startup, or the plugin
      // claims enabled while unrunnable (MCP lists nothing, runs fail).
      // A plugin that cannot re-register comes back disabled/incompatible
      // instead of enabled-but-empty; the stored record is left alone, so
      // the next launch retries. One bad plugin never takes the rest down.
      // Seq 518: "incompatible" records get the same treatment. An app
      // upgrade can make one compatible again (it returns to "disabled"
      // and waits for the user to re-enable it, never auto-enabled) or
      // keep it incompatible with a fresh message; without the re-check
      // it stayed stuck "incompatible" forever after the upgrade.
      for (const record of this.installed.values()) {
        if (record.status !== "enabled" && record.status !== "incompatible") continue;
        try {
          const rehydrated = this.loader.rehydrateEnabledPlugin(record, this.appVersion);
          this.installed.set(record.manifest.id, rehydrated);
          // Seq 598: an enabled plugin's Isolation frame relaunches
          // from the entry source persisted on its record — the
          // analyses rehydrate above, and the panel frame must too, or
          // the plugin claims enabled while its panel opens empty.
          // Best-effort: a frame that refuses to launch (no entry
          // source on a pre-2.0.10 record, a launch refusal) leaves the
          // plugin enabled — the panel dialog recovers the source on
          // Open instead (relaunchPanelFrame).
          if (rehydrated.status === "enabled" && rehydrated.entrySource !== undefined) {
            launchPluginWebview(rehydrated, {
              source: rehydrated.entrySource,
              isEnabled: this.isPluginEnabled(rehydrated.manifest.id),
              ...this.boundLaunchOption(),
            });
          }
        } catch {
          // An incompatible record stays incompatible — the failure says
          // nothing about whether the upgrade made it compatible again.
          this.installed.set(
            record.manifest.id,
            record.status === "incompatible" ? record : { ...record, status: "disabled" },
          );
        }
      }
    } catch {
      // A corrupt installed list starts empty rather than breaking the store.
      this.installed.clear();
    }
  }

  private readonly subscribers = new Set<() => void>();

  subscribeInstalled(listener: () => void) {
    this.subscribers.add(listener);
    return () => { this.subscribers.delete(listener); };
  }

  private persistInstalled(): void {
    this.storage.setItem(MARKETPLACE_INSTALLED_KEY, JSON.stringify([...this.installed.values()]));
    // Publish after synchronous frame launch or teardown completes.
    queueMicrotask(() => this.subscribers.forEach(listener => listener()));
  }

  /**
   * Live enabled check for a launched frame, reading this store's
   * installed map. The session's default check reads the analysis
   * registry instead — a plugin counts as enabled only while one of
   * its analyses is registered — so a panel-only plugin (no analyses
   * at all, e.g. LabForge) would read as disabled and its frame's
   * first call would tear the session down as "disabled" (seq 463:
   * pairing, fetch and readColumns could never succeed, even though
   * the frame rendered). Every launch site below passes this closure
   * so the frame's liveness follows the record's real status; a
   * disable still tears the frame down at once (disable/uninstall),
   * and this closure is the backstop when a teardown hook is missed.
   */
  private isPluginEnabled(id: string): () => boolean {
    return () => this.installed.get(id)?.status === "enabled";
  }

  private requireInstalled(id: string): PluginRecord {
    const record = this.installed.get(id);
    if (!record) throw new Error(`Plugin “${id}” is not installed.`);
    return record;
  }

  // ── Index ──────────────────────────────────────────────────────────────

  /**
   * Load an index from text. `sourceUrl` is the trust boundary for
   * `publisherVerified` (seq 466): only the canonical index confers
   * verification — pass the URL the text was fetched from, or nothing
   * for the bundled offline sample (which never confers it).
   */
  loadIndexFromText(
    text: string,
    sourceUrl?: string,
    origin: MarketplaceIndexOrigin = sourceUrl === undefined ? "bundled" : "loaded",
  ): { index: MarketplaceIndex } | { errors: string[] } {
    if (this.managed) return { errors: ["The administrator controls this index."] };
    const parsed = parseMarketplaceIndex(text, sourceUrl === undefined ? undefined : { sourceUrl });
    if ("errors" in parsed) return parsed;
    // Sweep 176 F2: same future-date refusal as the fetch/cache
    // paths for every non-bundled origin (the bundled sample is
    // trusted fixture text and keeps loading as before).
    const loadedMs = Date.parse(parsed.index.updatedAt);
    if (
      origin !== "bundled" &&
      Number.isFinite(loadedMs) &&
      loadedMs > this.now() + 24 * 60 * 60 * 1000
    ) {
      return { errors: ["The marketplace index is dated in the future and was refused."] };
    }
    // A direct load supersedes any in-flight fetch (sweep 173 D5).
    this.fetchGeneration++;
    this.commitIndex(parsed.index, origin);
    return parsed;
  }

  /** Where the loaded index came from (null when none is loaded). */
  getIndexOrigin(): MarketplaceIndexOrigin | null {
    return this.indexOrigin;
  }

  /**
   * Fetch the index with retry/backoff and a mirror fallback.
   *
   * The canonical raw.githubusercontent.com URL intermittently
   * answers 503 from some edges (Dec 25, 2026: the installed app
   * showed 503 persistently while curl got 200), so one attempt on
   * one host is not enough: canonical → cache-busted canonical (a
   * cached 503 at the edge or in the WebView must not replay) →
   * jsDelivr mirror of the same file. A custom URL retries itself
   * with backoff and gets no mirror (it is not the marketplace repo).
   *
   * Success persists the index as the offline cache. Total failure
   * with a usable index already loaded (cache or bundled sample)
   * returns that index as `stale` with a subtle notice — listings on
   * screen must never sit under a scary red error. Only with nothing
   * loaded does it return errors, with the prefix stated once.
   */
  async fetchIndex(url: string = DEFAULT_INDEX_URL): Promise<FetchIndexResult> {
    if (this.managed) return { errors: ["This is an offline managed installation."] };
    const canonical = url === DEFAULT_INDEX_URL;
    const attempts: { fetchUrl: string; sourceUrl: string; origin: MarketplaceIndexOrigin }[] = canonical
      ? [
          { fetchUrl: DEFAULT_INDEX_URL, sourceUrl: DEFAULT_INDEX_URL, origin: "live" },
          {
            // Cache-buster changes the edge/WebView cache key; the
            // trust source stays the canonical URL.
            fetchUrl: `${DEFAULT_INDEX_URL}?titer-retry=${this.now()}`,
            sourceUrl: DEFAULT_INDEX_URL,
            origin: "live",
          },
          { fetchUrl: MIRROR_INDEX_URL, sourceUrl: MIRROR_INDEX_URL, origin: "mirror" },
        ]
      : [
          { fetchUrl: url, sourceUrl: url, origin: "live" },
          { fetchUrl: url, sourceUrl: url, origin: "live" },
        ];
    // Sweep 173 D5: only the latest generation commits/persists.
    const generation = ++this.fetchGeneration;
    const superseded = (): FetchIndexResult =>
      this.index
        ? { index: this.index, stale: true, notice: "A newer index refresh superseded this one.", superseded: true }
        : { errors: ["A newer index refresh superseded this one."], superseded: true };
    let lastError = "the index host did not answer";
    for (let i = 0; i < attempts.length; i++) {
      if (i > 0) await this.sleep(MARKETPLACE_INDEX_RETRY_DELAYS_MS[i - 1] ?? 1200);
      if (generation !== this.fetchGeneration) return superseded();
      const attempt = attempts[i]!;
      let text: string;
      try {
        text = await this.fetchText(attempt.fetchUrl);
      } catch (err) {
        if (generation !== this.fetchGeneration) return superseded();
        lastError = err instanceof Error ? err.message : String(err);
        continue;
      }
      if (generation !== this.fetchGeneration) return superseded();
      const parsed = parseMarketplaceIndex(text, { sourceUrl: attempt.sourceUrl });
      if ("errors" in parsed) {
        // A host that answers with a malformed index is not a
        // transient failure of that host — but the mirror may still
        // serve a good copy, so keep trying the remaining attempts.
        lastError = parsed.errors.join(" ");
        continue;
      }
      // Sweep 173 D6: monotonicity — an index older than the one
      // already loaded (e.g. a rolled-back mirror/cache substitution)
      // never replaces it. Unknown dates (missing updatedAt) cannot
      // be compared and load as before.
      const candidateMs = Date.parse(parsed.index.updatedAt);
      const currentMs = this.index ? Date.parse(this.index.updatedAt) : Number.NaN;
      // Sweep 175 C7: a future-dated index poisons the cache forever
      // (every later real index reads as "older"), and a missing
      // updatedAt must not bypass monotonicity against a dated
      // current index. Allow a day of clock skew, no more.
      const FUTURE_SKEW_MS = 24 * 60 * 60 * 1000;
      if (Number.isFinite(candidateMs) && candidateMs > this.now() + FUTURE_SKEW_MS) {
        lastError = "the fetched index is dated in the future and was refused";
        continue;
      }
      // The bundled sample never blocks a live index, however its
      // fixture date compares — monotonicity guards fetched/cached
      // listings against rollback, not the offline sample.
      const guardOrigin =
        this.indexOrigin === "cache" || this.indexOrigin === "live" ||
        this.indexOrigin === "mirror" || this.indexOrigin === "loaded";
      // A current index that is itself future-dated is poisoned
      // cache, not a guard: a sane candidate replaces it.
      const currentSane =
        Number.isFinite(currentMs) && currentMs <= this.now() + FUTURE_SKEW_MS;
      if (
        guardOrigin &&
        currentSane &&
        (!Number.isFinite(candidateMs) || candidateMs < currentMs)
      ) {
        lastError = Number.isFinite(candidateMs)
          ? "the fetched index is older than the listings already loaded"
          : "the fetched index has no updatedAt date and cannot replace the dated listings already loaded";
        continue;
      }
      this.commitIndex(parsed.index, attempt.origin);
      this.persistIndexCache(text, attempt.sourceUrl);
      return {
        index: parsed.index,
        ...(attempt.origin === "mirror"
          ? { notice: "Index loaded from the mirror — the main index host did not answer." }
          : {}),
      };
    }
    if (generation !== this.fetchGeneration) return superseded();
    if (this.index) {
      const what =
        this.indexOrigin === "cache"
          ? "the last downloaded listings"
          : this.indexOrigin === "bundled"
            ? "the bundled sample listings"
            : "the listings already loaded";
      return {
        index: this.index,
        stale: true,
        notice: `Couldn’t refresh the marketplace index (${lastError}). Showing ${what} — try Refresh index again in a bit.`,
      };
    }
    return { errors: [`Could not fetch the marketplace index: ${lastError}`] };
  }

  getIndex(): MarketplaceIndex | null {
    return this.index;
  }

  /** Browse/search the loaded index (empty query lists everything). */
  search(query: string): MarketplaceListing[] {
    return this.index ? searchListings(this.index, query) : [];
  }

  /** Download a plugin zip, falling back to the jsDelivr mirror when
   *  the marketplace repo's raw host fails (the same 503 edge that
   *  breaks the index). Safe: callers sha256-verify the bytes against
   *  the index before anything installs. Non-marketplace URLs and a
   *  mirror failure surface the original error. */
  private async fetchDownload(url: string): Promise<Uint8Array> {
    try {
      return await this.fetchBytes(url);
    } catch (err) {
      const mirror = mirrorMarketplaceUrl(url);
      if (!mirror) throw err;
      try {
        return await this.fetchBytes(mirror);
      } catch {
        throw err;
      }
    }
  }

  // ── Install ────────────────────────────────────────────────────────────

  /**
   * Install a listing (default: its current version). Download → sha256
   * verify → parse → install DISABLED. A hash mismatch refuses, loudly,
   * and installs nothing. The review step (requestEnable → confirmEnable)
   * is separate — install alone never enables anything.
   */
  async installListing(
    listing: MarketplaceListing,
    version?: string,
  ): Promise<{ record: PluginRecord } | { errors: string[] }> {
    if (this.managed) return { errors: ["Only the managed ZIP can be installed."] };
    const targetVersion = version ?? listing.version;
    const entry = listingVersionEntry(listing, targetVersion);
    if (!entry) {
      return { errors: [`“${listing.name}” has no version ${targetVersion} in its version history.`] };
    }
    let bytes: Uint8Array;
    try {
      bytes =
        entry.bundledFile && this.loadBundledZip
          ? await this.loadBundledZip(entry.bundledFile)
          : await this.fetchDownload(entry.downloadUrl);
    } catch (err) {
      return {
        errors: [
          `Could not download “${listing.name}” ${targetVersion}: ${err instanceof Error ? err.message : String(err)}`,
        ],
      };
    }
    let actual: string;
    try {
      actual = await sha256Hex(bytes);
    } catch (err) {
      return {
        errors: [
          `Could not verify “${listing.name}” ${targetVersion}: ${err instanceof Error ? err.message : String(err)}`,
        ],
      };
    }
    if (actual.toLowerCase() !== entry.sha256.trim().toLowerCase()) {
      return {
        errors: [
          `Refusing to install “${listing.name}” ${targetVersion}: hash mismatch — the download does not match the index ` +
            `(expected ${entry.sha256.slice(0, 12)}…, got ${actual.slice(0, 12)}…). The file may be corrupt or tampered with.`,
        ],
      };
    }
    const parsed = await this.loader.loadPluginFromZip(bytes, `${listing.id}-${targetVersion}.zip`);
    if ("errors" in parsed) return { errors: parsed.errors };
    // The zip is attacker-influenced bytes (a mirror, a tampered download
    // whose hash the index also got wrong): the manifest inside it must
    // identify the listing being installed, at the version being
    // installed — a spoofed id would otherwise install one plugin under
    // another's name, and a mismatched version would silently install
    // the wrong release (Round 2 Issue 7, seq 471). Versions compare by
    // number, so "1.0" and "v1.0.0" are the same release.
    const manifest = parsed.package.manifest;
    if (manifest.id !== listing.id) {
      return {
        errors: [
          `Refusing to install “${listing.name}” ${targetVersion}: the download identifies itself as plugin “${manifest.id}”, not “${listing.id}”. The file may be mislabelled or tampered with.`,
        ],
      };
    }
    const manifestVersion = parseSemver(manifest.version);
    const target = parseSemver(targetVersion);
    if (
      !manifestVersion ||
      !target ||
      manifestVersion.major !== target.major ||
      manifestVersion.minor !== target.minor ||
      manifestVersion.patch !== target.patch
    ) {
      return {
        errors: [
          `Refusing to install “${listing.name}” ${targetVersion}: the download is version ${manifest.version}, not ${targetVersion}. The file may be mislabelled or tampered with.`,
        ],
      };
    }
    const installed = this.loader.installPlugin(parsed.package, [...this.installed.keys()], {
      kind: "zip",
      name: `${listing.id}-${targetVersion}.zip`,
    });
    if ("errors" in installed) return { errors: installed.errors };
    // Installed under the LISTING id, never the zip's manifest id — the
    // two are equal after the check above, but the key must not come from
    // zip-controlled bytes (Round 2 Issue 7, seq 471).
    this.installed.set(listing.id, installed.record);
    this.zipCache.set(listing.id, bytes);
    // The entry source rides on the record (seq 598) — persisted with
    // it by the loader — so the frame can launch on enable and relaunch
    // after a restart without re-reading the package. Analysis-only
    // plugins have no entry and get no frame.
    this.persistInstalled();
    return installed;
  }

  // ── Review / enable / disable ──────────────────────────────────────────

  /** The review-step lines for an installed plugin (plain language). */
  reviewLines(id: string): string[] {
    return this.loader.pluginReviewLines(this.requireInstalled(id));
  }

  /** Start the enable review: "disabled" → "pending-review". */
  requestEnable(id: string): PluginRecord {
    const record = this.loader.requestEnable(this.requireInstalled(id));
    this.installed.set(id, record);
    this.persistInstalled();
    return record;
  }

  /**
   * Finish the enable review: the user has seen the permission lines and
   * granted a subset. Grants outside the manifest are rejected by the loader.
   * A silent zero-grant enable is refused too (2.0.17 L1) unless the
   * caller passes `{ allowZeroGrants: true }` — the review UI passes
   * that only after the user confirms the zero-grant warning, so the
   * loader is the enforcement point no caller can bypass silently.
   *
   * Diff (5) mount: once the record is enabled, launch the plugin's
   * Isolation frame from the entry source persisted on the record (seq
   * 598 — before 2.0.10 it came from an in-memory cache that died on
   * restart). Best-effort — the enable stands even if the launch
   * refuses (a disabled, pending-review or incompatible record, or a
   * missing entry source), and the frame is torn down on
   * disable/uninstall by the loader and the store. The frame's host
   * router is built by the plugin panel dialog
   * (`src/plugins/plugin-host-view.tsx`) and passed to
   * `interceptPluginCall` when the frame posts a call.
   */
  confirmEnable(
    id: string,
    granted: readonly PluginPermission[],
    opts: { allowZeroGrants?: boolean } = {},
  ): PluginRecord {
    if (this.managed && granted.some(p => !this.managed!.allowed.includes(p))) {
      throw new Error("The administrator did not allow that permission.");
    }
    const record = this.loader.confirmEnable(this.requireInstalled(id), granted, this.appVersion, opts);
    this.installed.set(id, record);
    this.persistInstalled();
    if (record.entrySource !== undefined) {
      launchPluginWebview(record, {
        source: record.entrySource,
        isEnabled: this.isPluginEnabled(id),
        ...this.boundLaunchOption(),
      });
    }
    return record;
  }

  /**
   * Start (or recover) an enabled plugin's panel frame — the panel
   * dialog's path (seq 598). Returns the running session when the
   * frame is up, or an error when it cannot be started.
   *
   * A record installed under 2.0.10 carries its entry source, so this
   * launches straight from it. A record installed before 2.0.10 has no
   * persisted source: the installed version is re-downloaded from the
   * marketplace index (hash-verified, id- and version-checked exactly
   * like an install), the entry source is recovered from it and
   * persisted on the record, and the frame launches. A plugin whose
   * installed version is no longer listed, or that cannot be
   * re-downloaded (offline), stays frameless — the dialog says so and
   * the user reinstalls.
   *
   * The index used is the loaded one — or the live index, fetched once
   * when the listing (or its version entry) is missing from the loaded
   * index (seq 598 remainder, 2.0.32): wiring loads the bundled sample
   * index first so the store works offline, and it lists only the
   * sample plugin, so without this refresh a legacy record's plugin
   * was never in the loaded index and the recovery gave up without
   * ever asking the network. The refresh happens at most once per
   * call; a failed refresh reports exactly like a missing index.
   */
  async relaunchPanelFrame(id: string): Promise<{ session: PluginWebviewSession } | { error: string }> {
    const record = this.requireInstalled(id);
    if (record.status !== "enabled") {
      return { error: `“${record.manifest.name}” is not enabled, so its panel cannot start.` };
    }
    if (record.entrySource !== undefined) {
      // Always route through the launcher (seq 756): its reuse rules
      // hand back the running session only when permissions, declared
      // set, source AND project binding still match — a blind
      // existing-session return would keep serving a frame bound to a
      // project the user has since left. The launcher also
      // re-verifies the publisher attestation before reusing it.
      return launchPluginWebview(record, {
        source: record.entrySource,
        isEnabled: this.isPluginEnabled(id),
        ...this.boundLaunchOption(),
      });
    }
    const existing = getPluginWebview(id);
    if (existing && existing.boundProjectId === this.boundProjectId()) {
      return { session: existing };
    }
    if (existing) {
      // Sweep 134: a session bound to a project the user has since
      // left must not be handed back (or left running) for this
      // panel — unnamed calls would act on the newly open project
      // under the old binding. Tear it down and recover a fresh
      // frame bound to the current project below.
      teardownPluginWebview(id);
    }
    if (record.manifest.entry === undefined) {
      return { error: `“${record.manifest.name}” has no panel — it ships no entry file.` };
    }
    if (this.managed) return { error: "The managed ZIP has no usable entry." };
    // Fetch the live index at most once: when the store has no index at
    // all, and when the listing (or its version entry) is missing from
    // the loaded index. A failed fetch reports the index load failure;
    // a listing still missing after the refresh reports as not listed.
    let refreshed = false;
    const refreshIndexOnce = async (): Promise<string | null> => {
      if (refreshed) return null;
      refreshed = true;
      const fetched = await this.fetchIndex();
      if (fetched.superseded) return null;
      if (!("errors" in fetched) && fetched.stale) {
        // A stale (cache/bundled) index cannot heal a missing listing:
        // name the load failure instead of claiming the plugin is
        // unlisted (seq 598 heal-refresh, #546 stale fallback).
        return (
          `Could not recover “${record.manifest.name}”’s panel: the marketplace index could not be loaded ` +
          `(${fetched.notice}). Reinstall the plugin to restore its panel.`
        );
      }
      if ("errors" in fetched) {
        return (
          `Could not recover “${record.manifest.name}”’s panel: the marketplace index could not be loaded ` +
          `(${fetched.errors.join(" ")}). Reinstall the plugin to restore its panel.`
        );
      }
      return null;
    };
    if (!this.index) {
      const loadError = await refreshIndexOnce();
      if (loadError !== null) return { error: loadError };
    }
    let listing = this.index?.listings.find((l) => l.id === id);
    if (!listing) {
      const loadError = await refreshIndexOnce();
      if (loadError !== null) return { error: loadError };
      listing = this.index?.listings.find((l) => l.id === id);
    }
    if (!listing) {
      return {
        error: `Could not recover “${record.manifest.name}”’s panel: it is not in the loaded marketplace index. Reinstall the plugin to restore its panel.`,
      };
    }
    let entry = listingVersionEntry(listing, record.manifest.version);
    if (!entry) {
      const loadError = await refreshIndexOnce();
      if (loadError !== null) return { error: loadError };
      entry = listingVersionEntry(listing, record.manifest.version);
    }
    if (!entry) {
      return {
        error: `Could not recover “${record.manifest.name}”’s panel: version ${record.manifest.version} is no longer listed. Reinstall the plugin to restore its panel.`,
      };
    }
    let bytes: Uint8Array;
    try {
      bytes =
        entry.bundledFile && this.loadBundledZip
          ? await this.loadBundledZip(entry.bundledFile)
          : await this.fetchDownload(entry.downloadUrl);
    } catch (err) {
      return {
        error: `Could not recover “${record.manifest.name}”’s panel: the download failed (${err instanceof Error ? err.message : String(err)}). Reinstall the plugin to restore its panel.`,
      };
    }
    let actual: string;
    try {
      actual = await sha256Hex(bytes);
    } catch (err) {
      return {
        error: `Could not recover “${record.manifest.name}”’s panel: verification failed (${err instanceof Error ? err.message : String(err)}).`,
      };
    }
    if (actual.toLowerCase() !== entry.sha256.trim().toLowerCase()) {
      return {
        error: `Refusing to recover “${record.manifest.name}”’s panel: hash mismatch — the download does not match the index. Reinstall the plugin to restore its panel.`,
      };
    }
    const parsed = await this.loader.loadPluginFromZip(bytes, `${listing.id}-${record.manifest.version}.zip`);
    if ("errors" in parsed) {
      return {
        error: `Could not recover “${record.manifest.name}”’s panel: the download does not parse (${parsed.errors.join(" ")}). Reinstall the plugin to restore its panel.`,
      };
    }
    const manifest = parsed.package.manifest;
    if (manifest.id !== listing.id) {
      return {
        error: `Refusing to recover “${record.manifest.name}”’s panel: the download identifies itself as plugin “${manifest.id}”, not “${listing.id}”.`,
      };
    }
    const manifestVersion = parseSemver(manifest.version);
    const target = parseSemver(record.manifest.version);
    if (
      !manifestVersion ||
      !target ||
      manifestVersion.major !== target.major ||
      manifestVersion.minor !== target.minor ||
      manifestVersion.patch !== target.patch
    ) {
      return {
        error: `Refusing to recover “${record.manifest.name}”’s panel: the download is version ${manifest.version}, not ${record.manifest.version}.`,
      };
    }
    const downloaded = parsed.package.entrySource;
    if (downloaded === undefined) {
      return {
        error: `Could not recover “${record.manifest.name}”’s panel: its entry file is missing from the download. Reinstall the plugin to restore its panel.`,
      };
    }
    // Sweep 135: an entry over the persistence cap is launched
    // directly from the just-downloaded, hash- and parse-verified
    // source instead of being discarded — requiring it to persist
    // first left over-cap panels (attested ones included, whose
    // launcher hash-checks the source against the signed
    // `entrySha256`) with no launch path, and reinstall reproduced
    // the identical record. Only an under-cap source is persisted
    // on the record; an over-cap one is re-downloaded per open.
    // Sweep 136 L3: the awaits above (index refresh, download, hash,
    // parse) are a window in which the user can disable, uninstall,
    // or update this plugin. Re-read the live record before writing
    // or launching anything from the stale snapshot: a missing,
    // no-longer-enabled, or replaced record (any store mutation
    // installs a fresh object, so identity catches grant/version
    // changes the field checks would miss) aborts the recovery
    // instead of resurrecting the record or running entry code for
    // a plugin that is no longer enabled as snapshotted.
    const current = this.installed.get(id);
    if (
      current === undefined ||
      current !== record ||
      current.status !== "enabled" ||
      current.manifest.version !== record.manifest.version
    ) {
      return {
        error: `Could not recover “${record.manifest.name}”’s panel: the plugin was disabled, uninstalled, or changed while its panel was downloading. Reopen the panel to try again.`,
      };
    }
    const persisted = persistedEntrySource(downloaded);
    const updated: PluginRecord =
      persisted !== undefined ? { ...record, entrySource: persisted } : record;
    if (persisted !== undefined) {
      this.installed.set(id, updated);
      this.persistInstalled();
    }
    return launchPluginWebview(updated, {
      source: downloaded,
      isEnabled: this.isPluginEnabled(id),
      ...this.boundLaunchOption(),
    });
  }

  /** Disable: analyses unregister at once, and the plugin's Isolation
   *  frame is torn down with its grants — the loader tears it down, and
   *  the store tears it down too, so the disable holds even for a loader
   *  port that does not (Round 2 Issue 5, seq 469). */
  disable(id: string): PluginRecord {
    const record = this.loader.disablePlugin(this.requireInstalled(id));
    onPluginDisabled(id);
    this.installed.set(id, record);
    this.persistInstalled();
    return record;
  }

  // ── Update / pin ───────────────────────────────────────────────────────

  /** The version on offer for an installed plugin, or null (see updates.ts). */
  availableUpdate(id: string): string | null {
    const record = this.installed.get(id);
    if (!record || !this.index) return null;
    const listing = this.index.listings.find((l) => l.id === id);
    if (!listing) return null;
    return availableUpdateFor(listing, record.manifest.version, storedPin(this.storage, id), this.now());
  }

  /**
   * Explicit, user-requested update to `toVersion` (or the newest listed).
   * The delay gates only the OFFER, not an explicit update. A pin follows
   * the update (re-pointed at the new version) instead of being dropped.
   * An enabled plugin is re-enabled with the grants it already had; if the
   * new version can't re-enable, it stays installed-but-disabled.
   */
  async updatePlugin(
    id: string,
    opts: { toVersion?: string } = {},
  ): Promise<{ record: PluginRecord } | { errors: string[] }> {
    if (this.managed) return { errors: ["The administrator controls this plugin version."] };
    const record = this.installed.get(id);
    if (!record) return { errors: [`Plugin “${id}” is not installed.`] };
    if (!this.index) return { errors: ["No marketplace index is loaded — cannot find the update."] };
    const listing = this.index.listings.find((l) => l.id === id);
    if (!listing) return { errors: [`“${record.manifest.name}” is not in the loaded marketplace index.`] };
    const target =
      opts.toVersion ?? availableUpdateFor(listing, record.manifest.version, null, this.now()) ?? listing.version;
    const wasEnabled = record.status === "enabled";
    const pin = storedPin(this.storage, id);
    this.loader.disablePlugin(record);
    this.installed.delete(id);
    this.zipCache.delete(id);
    const installed = await this.installListing(listing, target);
    if ("errors" in installed) {
      // The old record is gone and the new one failed: restore the old
      // record (disabled) rather than losing the plugin silently.
      // Sweep 137: grants do not survive a disable (the loader clears
      // them; a restored record carrying them would resurrect a grant
      // set nobody re-reviewed), and a record installed concurrently
      // while the update downloaded (which is why installListing may
      // have refused as a duplicate) must not be overwritten by the
      // stale restore.
      if (this.installed.get(id) === undefined) {
        this.installed.set(id, { ...record, status: "disabled", grantedPermissions: [] });
        this.persistInstalled();
      }
      return installed;
    }
    if (pin !== null) saveStoredPin(this.storage, id, target);
    // The reviewed network scope is part of the grant: the user approved
    // `network` against the OLD manifest's hosts. If the update changed
    // that host set while a network grant would carry over, the grant
    // must not silently cover hosts nobody reviewed — the updated
    // plugin stays installed-but-disabled and the user re-enables it
    // through the review step, which names the new scope. (A hosts
    // change with no network grant carried over is inert: nothing was
    // approved, and the re-enable below grants nothing new.)
    const networkScopeChanged =
      record.grantedPermissions.includes("network") &&
      !sameOriginSet(record.manifest.networkHosts, installed.record.manifest.networkHosts);
    // Sweep 134: an update that strips a publisher attestation (or
    // swaps the publisher) is a trust downgrade — the old version
    // was verified against a pinned key, the new one is not (or is
    // verified as someone else). Like a network-scope change it
    // must not silently re-enable under the old grants; the user
    // re-enables through review. A same-publisher key rotation
    // (new keyId, still pinned) is not a downgrade.
    const oldAttestation = record.manifest.publisherAttestation;
    const newAttestation = installed.record.manifest.publisherAttestation;
    const attestationDowngrade =
      oldAttestation !== undefined &&
      (newAttestation === undefined || newAttestation.publisher !== oldAttestation.publisher);
    if (wasEnabled && !networkScopeChanged && !attestationDowngrade) {
      try {
        this.requestEnable(id);
        // No allowZeroGrants here (2.0.17 L1): a plugin previously
        // enabled with nothing ticked stays installed-but-disabled
        // after the update, and the user re-enables it through the
        // review step — it must never silently re-enable with nothing.
        this.confirmEnable(id, record.grantedPermissions);
      } catch {
        // The new version stays installed-but-disabled; the user re-enables it.
      }
    }
    const updated = this.installed.get(id);
    if (!updated) return { errors: [`Update installed but the record for “${id}” was lost.`] };
    return { record: updated };
  }

  pinnedVersion(id: string): string | null {
    if (this.managed) return this.managed.listing.version;
    return storedPin(this.storage, id);
  }

  setPin(id: string, version: string): void {
    if (this.managed) throw new Error("Managed plugins are pinned by the administrator.");
    saveStoredPin(this.storage, id, version);
  }

  clearPin(id: string): void {
    if (this.managed) throw new Error("Managed plugins are pinned by the administrator.");
    clearStoredPin(this.storage, id);
  }

  // ── Uninstall ──────────────────────────────────────────────────────────

  /**
   * Uninstall: disable (unregister at once) + remove the record, the cached
   * zip and the pin. Nothing of the plugin is left behind — including its
   * Isolation frame, which is torn down unconditionally: a frame must
   * never survive its plugin's uninstall (Round 2 Issue 5, seq 469).
   */
  uninstall(id: string): { removed: true } | { errors: string[] } {
    if (this.managed) return { errors: ["The administrator controls this plugin version."] };
    const record = this.installed.get(id);
    if (!record) return { errors: [`Plugin “${id}” is not installed.`] };
    if (record.status === "enabled" || record.status === "pending-review") {
      this.loader.disablePlugin(record);
    }
    onPluginUninstalled(id);
    this.installed.delete(id);
    this.zipCache.delete(id);
    clearStoredPin(this.storage, id);
    this.persistInstalled();
    return { removed: true };
  }

  // ── Accessors ──────────────────────────────────────────────────────────

  listInstalled(): PluginRecord[] {
    return [...this.installed.values()];
  }

  getInstalled(id: string): PluginRecord | undefined {
    return this.installed.get(id);
  }

  hasCachedZip(id: string): boolean {
    return this.zipCache.has(id);
  }
}
