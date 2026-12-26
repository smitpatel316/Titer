/// <reference types="node" />
// Marketplace index fetch resilience (Dec 25, 2026): the installed app
// showed "Could not fetch the marketplace index (503
// raw.githubusercontent.com/.../index.json)" persistently while curl
// got 200, with the prefix duplicated ("Error: Could not fetch...:
// Could not fetch...") over the bundled Hello Analysis listing.
//
// Pins: retry with backoff, cache-busted second attempt, jsDelivr
// mirror fallback (publisherVerified dropped from the mirror, kept
// from canonical), stale-notice instead of errors when listings are
// already loaded, single error prefix when nothing is loaded,
// persisted index cache restored on the next store, zip-download
// mirror fallback, and the Tauri CSP naming the mirror host (else
// the fallback is blocked in the installed app).
//
// Run: node --import tsx tests/marketplace-index-fetch.ts
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { MarketplaceStore, MARKETPLACE_INDEX_CACHE_KEY } from "../src/marketplace/store";
import { DEFAULT_INDEX_URL, MIRROR_INDEX_URL, mirrorMarketplaceUrl } from "../src/marketplace/index";
import { createMemoryStorage } from "../src/marketplace/storage";
import type { MarketplaceStoreDeps } from "../src/marketplace/store";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) { pass++; console.log(`ok   ${name}`); }
  else { fail++; console.log(`FAIL ${name} ${detail}`); }
};
const eq = (name: string, got: unknown, want: unknown) =>
  check(name, JSON.stringify(got) === JSON.stringify(want), `(got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`);

const SHA = "a".repeat(64);
const listing = (over: Record<string, unknown> = {}) => ({
  id: "example.hello-analysis",
  name: "Hello Analysis",
  version: "1.1.0",
  apiVersion: "3.0",
  author: "Titer example author",
  license: "MIT",
  downloadUrl:
    "https://raw.githubusercontent.com/smitpatel316/titer-marketplace/main/plugins/example.hello-analysis/1.1.0/hello-analysis-1.1.0.zip",
  sha256: SHA,
  publisherVerified: true,
  versions: [{
    version: "1.1.0",
    publishedAt: "2026-11-25T00:00:00Z",
    changelog: "x",
    downloadUrl:
      "https://raw.githubusercontent.com/smitpatel316/titer-marketplace/main/plugins/example.hello-analysis/1.1.0/hello-analysis-1.1.0.zip",
    sha256: SHA,
  }],
  ...over,
});
const indexJson = JSON.stringify({ formatVersion: 1, updatedAt: "2026-12-20T00:00:00Z", listings: [listing()] });

const stubLoader = {
  loadPluginFromZip: async () => ({ errors: ["stub loader"] }),
  installPlugin: () => ({ errors: ["stub loader"] }),
  requestEnable: (r: unknown) => r,
  confirmEnable: (r: unknown) => r,
  disablePlugin: (r: unknown) => r,
  rehydrateEnabledPlugin: (r: unknown) => r,
  pluginReviewLines: () => [],
} as unknown as MarketplaceStoreDeps["loader"];

function makeStore(over: Partial<MarketplaceStoreDeps> = {}) {
  const sleeps: number[] = [];
  const store = new MarketplaceStore({
    loader: stubLoader,
    storage: createMemoryStorage(),
    now: () => 1798156800000, // 2026-12-25, after every fixture index date (sweep 175 C7 future guard)
    sleep: async (ms) => { sleeps.push(ms); },
    fetchText: async () => { throw new Error("no network in pin"); },
    fetchBytes: async () => { throw new Error("no network in pin"); },
    ...over,
  });
  return { store, sleeps };
}

// 1. Canonical 503 twice, mirror answers: listings load, verified dropped.
{
  const urls: string[] = [];
  const { store, sleeps } = makeStore({
    fetchText: async (url) => {
      urls.push(url);
      if (url.startsWith("https://raw.githubusercontent.com")) {
        throw new Error(`the index host answered 503 for ${url}`);
      }
      return indexJson;
    },
  });
  const result = await store.fetchIndex();
  check("mirror fallback loads the index", !("errors" in result), JSON.stringify(result));
  eq("attempt order canonical, cache-busted canonical, mirror", urls, [
    DEFAULT_INDEX_URL,
    `${DEFAULT_INDEX_URL}?titer-retry=1798156800000`,
    MIRROR_INDEX_URL,
  ]);
  eq("backoff delays between attempts", sleeps, [400, 1200]);
  if (!("errors" in result)) {
    check("mirror load carries a notice, not an error", !!result.notice && !result.stale);
    eq("publisherVerified dropped from mirror index", store.search("")[0]?.publisherVerified, undefined);
    eq("origin is mirror", store.getIndexOrigin(), "mirror");
  }
}

// 2. Canonical answers on the cache-busted retry: verified kept, cache persisted + restored.
{
  const storage = createMemoryStorage();
  let calls = 0;
  const { store } = makeStore({
    storage,
    fetchText: async () => {
      calls++;
      if (calls === 1) throw new Error("the index host answered 503 for x");
      return indexJson;
    },
  });
  const result = await store.fetchIndex();
  check("cache-busted retry loads the index", !("errors" in result));
  eq("publisherVerified kept from canonical index", store.search("")[0]?.publisherVerified, true);
  check("index cache persisted", storage.getItem(MARKETPLACE_INDEX_CACHE_KEY) !== null);
  const { store: restored } = makeStore({ storage });
  eq("restored store browses cached listings", restored.search("").map((l) => l.name), ["Hello Analysis"]);
  eq("restored origin is cache", restored.getIndexOrigin(), "cache");
  // Sweep 173 D6: cache never confers verification (stored sourceUrl
  // is writable storage); it returns on the next live canonical fetch.
  eq("cached index does not confer verification", restored.search("")[0]?.publisherVerified, undefined);
  check("cache age is read back", restored.getIndexCacheAgeMs() !== null && restored.getIndexCacheAgeMs()! >= 0);
}

// 3. All hosts fail with the bundled sample loaded: stale notice, no errors, prefix once.
{
  const { store } = makeStore({
    fetchText: async (url) => { throw new Error(`the index host answered 503 for ${url}`); },
  });
  store.loadIndexFromText(indexJson);
  const result = await store.fetchIndex();
  check("stale result, not errors, when listings are loaded", !("errors" in result) && result.stale === true);
  if (!("errors" in result)) {
    check("stale notice names the bundled sample", (result.notice ?? "").includes("bundled sample"), result.notice);
    eq("stale notice states the failure once", (result.notice ?? "").split("503").length - 1, 1);
    eq("listings still browsable", store.search("").length, 1);
  }
}

// 4. All hosts fail with nothing loaded: one error, prefix stated once.
{
  const { store } = makeStore({
    fetchText: async (url) => { throw new Error(`the index host answered 503 for ${url}`); },
  });
  const result = await store.fetchIndex();
  check("errors when nothing is loaded", "errors" in result);
  if ("errors" in result) {
    eq("single error", result.errors.length, 1);
    eq("prefix not duplicated", result.errors[0]!.split("Could not fetch the marketplace index").length - 1, 1);
  }
}

// 5. Zip download falls back to the mirror (hash check still gates install).
{
  const bytes = new TextEncoder().encode("zip-bytes");
  const sha = createHash("sha256").update(bytes).digest("hex");
  const urls: string[] = [];
  const { store } = makeStore({
    fetchBytes: async (url) => {
      urls.push(url);
      if (url.startsWith("https://raw.githubusercontent.com")) {
        throw new Error(`the download host answered 503 for ${url}`);
      }
      return bytes;
    },
  });
  const l = listing({ sha256: sha, versions: [{ ...(listing().versions as object[])[0] as object, sha256: sha }] });
  store.loadIndexFromText(JSON.stringify({ formatVersion: 1, listings: [l] }));
  const installed = await store.installListing(store.search("")[0]!);
  eq("download attempted raw then mirror", urls, [
    (l as { downloadUrl: string }).downloadUrl,
    mirrorMarketplaceUrl((l as { downloadUrl: string }).downloadUrl),
  ]);
  check("install reached the loader via mirror bytes (stub refuses)", "errors" in installed);
}

// 6. Mirror URL helper + CSP pin.
eq("mirrorMarketplaceUrl rewrites marketplace raw URLs",
  mirrorMarketplaceUrl("https://raw.githubusercontent.com/smitpatel316/titer-marketplace/main/plugins/x/1.0.0/x.zip"),
  "https://cdn.jsdelivr.net/gh/smitpatel316/titer-marketplace@main/plugins/x/1.0.0/x.zip");
eq("mirrorMarketplaceUrl refuses other URLs", mirrorMarketplaceUrl("https://example.com/x.zip"), null);
{
  const conf = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
  const connect = String(conf.app.security.csp["connect-src"]).split(/\s+/);
  check("CSP connect-src allows the mirror host", connect.includes("https://cdn.jsdelivr.net"), connect.join(" "));
  check("CSP connect-src allows the canonical host", connect.includes("https://raw.githubusercontent.com"));
}

// 7. Sweep 173 D5: concurrent refreshes — only the latest commits or
// persists; an older fetch resolving late is superseded.
{
  const storage = createMemoryStorage();
  const deferred: { resolve: (text: string) => void }[] = [];
  const { store } = makeStore({
    storage,
    fetchText: () => new Promise<string>((resolve) => deferred.push({ resolve })),
  });
  const olderJson = JSON.stringify({
    formatVersion: 1, updatedAt: "2026-12-21T00:00:00Z",
    listings: [listing({ name: "Older Fetch" })],
  });
  const newerJson = JSON.stringify({
    formatVersion: 1, updatedAt: "2026-12-22T00:00:00Z",
    listings: [listing({ name: "Newer Fetch" })],
  });
  const first = store.fetchIndex();
  const second = store.fetchIndex();
  // Both first attempts are in flight; resolve the newer first.
  deferred[1]!.resolve(newerJson);
  const secondResult = await second;
  check("newer concurrent fetch commits", !("errors" in secondResult));
  eq("newer listings on screen", store.search("").map((l) => l.name), ["Newer Fetch"]);
  deferred[0]!.resolve(olderJson);
  const firstResult = await first;
  check("older concurrent fetch is superseded", firstResult.superseded === true, JSON.stringify(firstResult));
  eq("older fetch did not overwrite listings", store.search("").map((l) => l.name), ["Newer Fetch"]);
  const cached = JSON.parse(storage.getItem(MARKETPLACE_INDEX_CACHE_KEY) ?? "{}");
  check("older fetch did not overwrite cache", String(cached.text).includes("Newer Fetch"), String(cached.text));
}

// 8. Sweep 173 D6: an index older than the loaded one is refused;
// a malformed updatedAt is rejected; missing updatedAt is unknown,
// never fabricated as now.
{
  const { store } = makeStore({
    fetchText: async () =>
      JSON.stringify({ formatVersion: 1, updatedAt: "2026-12-01T00:00:00Z", listings: [listing({ name: "Rolled Back" })] }),
  });
  store.loadIndexFromText(indexJson, DEFAULT_INDEX_URL);
  const result = await store.fetchIndex();
  check("older index refused as stale", !("errors" in result) && result.stale === true, JSON.stringify(result));
  eq("newer listings kept", store.search("").map((l) => l.name), ["Hello Analysis"]);
  const bad = store.loadIndexFromText(
    JSON.stringify({ formatVersion: 1, updatedAt: "not-a-date", listings: [listing()] }),
  );
  check("malformed updatedAt rejected", "errors" in bad, JSON.stringify(bad));
  const noDate = makeStore().store;
  const loaded = noDate.loadIndexFromText(JSON.stringify({ formatVersion: 1, listings: [listing()] }));
  check("missing updatedAt loads as unknown", !("errors" in loaded) && loaded.index.updatedAt === "");
}

// 9. Sweep 175 C7: missing updatedAt cannot replace a dated index;
// a future-dated index is refused (cache poison), and a poisoned
// future-dated current index does not block a sane candidate.
{
  const undated = makeStore({
    fetchText: async () => JSON.stringify({ formatVersion: 1, listings: [listing({ name: "Undated" })] }),
  });
  undated.store.loadIndexFromText(indexJson, DEFAULT_INDEX_URL);
  const r1 = await undated.store.fetchIndex();
  check("undated index cannot replace dated", !("errors" in r1) && r1.stale === true, JSON.stringify(r1));
  eq("dated listings kept", undated.store.search("").map((l) => l.name), ["Hello Analysis"]);

  const future = makeStore({
    fetchText: async () =>
      JSON.stringify({ formatVersion: 1, updatedAt: "2999-01-01T00:00:00Z", listings: [listing({ name: "Future" })] }),
  });
  future.store.loadIndexFromText(indexJson, DEFAULT_INDEX_URL);
  const r2 = await future.store.fetchIndex();
  check("future-dated index refused", !("errors" in r2) && r2.stale === true, JSON.stringify(r2));
  eq("future listings not loaded", future.store.search("").map((l) => l.name), ["Hello Analysis"]);

  const poisoned = makeStore({
    fetchText: async () =>
      JSON.stringify({ formatVersion: 1, updatedAt: "2026-12-21T00:00:00Z", listings: [listing({ name: "Sane" })] }),
  });
  // Sweep 176 F2: direct loads refuse future-dated text too, so a
  // poisoned current index can no longer be planted this way.
  const refused = poisoned.store.loadIndexFromText(
    JSON.stringify({ formatVersion: 1, updatedAt: "2999-01-01T00:00:00Z", listings: [listing({ name: "Poisoned" })] }),
    DEFAULT_INDEX_URL,
  );
  check("future-dated direct load refused", "errors" in refused, JSON.stringify(refused));
  eq("poisoned listings not loaded", poisoned.store.search("").length, 0);
  const r3 = await poisoned.store.fetchIndex();
  check("sane index loads after refused poison", !("errors" in r3) && !r3.stale, JSON.stringify(r3));
  eq("sane listings loaded", poisoned.store.search("").map((l) => l.name), ["Sane"]);
}

// 10. Sweep 176 F2: a future-dated index persisted in the cache
// (poisoned before the C7 fetch guard, or via writable storage) is
// refused on restore — no cache index served, and an offline fetch
// keeps the bundled sample instead of the poisoned listings.
{
  const storage = createMemoryStorage();
  storage.setItem(
    MARKETPLACE_INDEX_CACHE_KEY,
    JSON.stringify({
      text: JSON.stringify({
        formatVersion: 1, updatedAt: "2999-01-01T00:00:00Z",
        listings: [listing({ name: "Poisoned Cache" })],
      }),
      sourceUrl: DEFAULT_INDEX_URL,
      fetchedAt: 1798156800000,
    }),
  );
  const { store } = makeStore({ storage });
  eq("future-dated cache not served", store.search("").length, 0);
  eq("future-dated cache origin is not cache", store.getIndexOrigin(), null);
  store.loadIndexFromText(indexJson); // bundled sample, as wiring does
  const result = await store.fetchIndex(); // fetchText throws: offline
  check("offline fetch keeps bundled sample over poisoned cache",
    !("errors" in result) && result.stale === true, JSON.stringify(result));
  eq("bundled listings still browsable", store.search("").map((l) => l.name), ["Hello Analysis"]);
}

console.log(`\nmarketplace-index-fetch: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
