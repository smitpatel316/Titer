// Lane L6 pins: offline / proxy / network-failure handling of update
// checks. Standalone: `node --import tsx tests/updates/offline-proxy-handling.ts`
// (exit 0 = every pin holds). No real network: the channel fetch is driven
// through its fetchText seam, the GitHub fallback through deps fakes and a
// stubbed global fetch, and the slow-drip case through a local stream.
//
// Pins that must FAIL on the pre-fix code (the failure modes):
//  A1 manual, channel failed, fallback says "not newer"  -> must NOT say
//     "up to date"; must say couldn't-check and return false (no decision,
//     so the daily check retries next launch instead of consuming the day).
//  A2 quiet twin of A1 -> must return false (pre-fix returns true).
//  A3 manual, fallback body malformed ({} -> version undefined) -> same.
//  A4 manual, fallback version is a number (malformed shape) -> same.
//  B1 slow-drip body after 200 headers -> latestVersion() must settle
//     (reject) within the timeout instead of hanging forever.
//
// Guards: honest paths that already work and must keep working (DNS/TLS
// failure, HTML portal on the channel, 500s, redirect-to-HTML fallback,
// live up-to-date verdict, fallback offer, stale-cache refusal).
import assert from "node:assert/strict";
import { checkForUpdates, type UpdateDeps } from "../../src/updates";
import {
  fetchChannelManifest,
  lastChannelFetchError,
  lastChannelManifestWasCached,
  type ChannelManifest,
} from "../../src/lib/channel";
import { latestVersion } from "../../src/lib/version";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let failures = 0;
async function test(name: string, run: () => Promise<void> | void): Promise<void> {
  try {
    await run();
    console.log(`PASS ${name}`);
  } catch (err) {
    failures += 1;
    console.log(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ── localStorage stub (the channel cache lives there) ──────────────────
const storageMap = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => storageMap.get(k) ?? null,
    setItem: (k: string, v: string) => void storageMap.set(k, v),
    removeItem: (k: string) => void storageMap.delete(k),
  },
});

// ── deps factory: records every user-visible surface ───────────────────
interface Recorded {
  alerts: { title: string; message: string }[];
  offers: { version: string; installable: boolean; reason?: string }[];
  opened: string[];
}

function makeDeps(over: Partial<UpdateDeps>): { deps: UpdateDeps; rec: Recorded } {
  const rec: Recorded = { alerts: [], offers: [], opened: [] };
  const deps: UpdateDeps = {
    isNative: true,
    isMacOs: () => true,
    appVersion: async () => "2.0.1",
    fetchChannelManifest: async () => null,
    lastChannelFetchError: () => "curl: Could not resolve host",
    lastChannelManifestWasCached: () => false,
    latestVersion: async () => "2.0.1",
    askToUpdate: async (version, _forced, installable, reason) => {
      rec.offers.push({ version, installable, reason });
      return false;
    },
    askToDownloadManually: async () => false,
    askToRetryUpdate: async () => false,
    downloadUpdate: async () => "/tmp/Titer-update.zip",
    applyUpdate: async () => "/tmp/Titer-update.zip",
    openLink: (link) => void rec.opened.push(link),
    alert: async (title, message) => void rec.alerts.push({ title, message }),
    quitApp: async () => null,
    ...over,
  };
  return { deps, rec };
}

const titles = (rec: Recorded) => rec.alerts.map((a) => a.title);

// ── A: a failed fetch must never become "up to date" ────────────────────

await test("A1 manual: channel failed + fallback not-newer is couldn't-check, no decision", async () => {
  const { deps, rec } = makeDeps({ latestVersion: async () => "2.0.1" });
  const decided = await checkForUpdates(false, deps);
  assert.strictEqual(decided, false, "no decision reached: daily check must retry next launch");
  assert.deepStrictEqual(titles(rec), ["Couldn't Check for Updates"]);
  assert.ok(!titles(rec).includes("Titer is up to date"), "never a false up-to-date");
  assert.strictEqual(rec.offers.length, 0);
});

await test("A2 quiet: channel failed + fallback not-newer returns false, silently", async () => {
  const { deps, rec } = makeDeps({ latestVersion: async () => "2.0.1" });
  const decided = await checkForUpdates(true, deps);
  assert.strictEqual(decided, false, "quiet launch check records no decision from a failed fetch");
  assert.deepStrictEqual(rec.alerts, [], "quiet stays silent offline");
});

await test("A3 manual: malformed fallback body ({}) is couldn't-check, not up-to-date", async () => {
  const { deps, rec } = makeDeps({ latestVersion: async () => undefined });
  const decided = await checkForUpdates(false, deps);
  assert.strictEqual(decided, false);
  assert.deepStrictEqual(titles(rec), ["Couldn't Check for Updates"]);
});

await test("A4 manual: non-string fallback version is couldn't-check, not up-to-date", async () => {
  const { deps, rec } = makeDeps({ latestVersion: async () => 123 });
  const decided = await checkForUpdates(false, deps);
  assert.strictEqual(decided, false);
  assert.deepStrictEqual(titles(rec), ["Couldn't Check for Updates"]);
});

await test("A5 guard: channel failed + fallback names newer still offers the manual download", async () => {
  const { deps, rec } = makeDeps({ latestVersion: async () => "2.0.3" });
  const decided = await checkForUpdates(false, deps);
  assert.strictEqual(decided, true);
  assert.strictEqual(rec.offers.length, 1);
  assert.strictEqual(rec.offers[0].version, "2.0.3");
  assert.ok(rec.offers[0].reason?.includes("couldn't be reached"), "the offer names the dead channel");
});

await test("A6 guard: live manifest at the running version still says up to date", async () => {
  const manifest: ChannelManifest = { version: "2.0.1" };
  const { deps, rec } = makeDeps({
    fetchChannelManifest: async () => manifest,
    lastChannelFetchError: () => null,
    lastChannelManifestWasCached: () => false,
  });
  const decided = await checkForUpdates(false, deps);
  assert.strictEqual(decided, true);
  assert.deepStrictEqual(titles(rec), ["Titer is up to date"]);
});

await test("A7 guard: stale cached manifest after a failed fetch is never a verdict", async () => {
  const manifest: ChannelManifest = { version: "2.0.1" };
  const { deps, rec } = makeDeps({
    fetchChannelManifest: async () => manifest,
    lastChannelFetchError: () => "curl: Could not resolve host",
    lastChannelManifestWasCached: () => true,
    latestVersion: async () => "2.0.3",
  });
  const decided = await checkForUpdates(false, deps);
  assert.strictEqual(decided, false);
  assert.deepStrictEqual(titles(rec), ["Couldn't Check for Updates"]);
  assert.strictEqual(rec.offers.length, 0, "no offer from stale bytes");
});

await test("G1 guard: fallback throws (DNS/TLS/500 class) is couldn't-check manual, silent quiet", async () => {
  const boom = async () => {
    throw new Error("fetch failed: getaddrinfo ENOTFOUND");
  };
  const manual = makeDeps({ latestVersion: boom });
  assert.strictEqual(await checkForUpdates(false, manual.deps), false);
  assert.deepStrictEqual(titles(manual.rec), ["Couldn't Check for Updates"]);
  const quiet = makeDeps({ latestVersion: boom });
  assert.strictEqual(await checkForUpdates(true, quiet.deps), false);
  assert.deepStrictEqual(quiet.rec.alerts, []);
});

// ── C: channel fetch classification (fetchText seam, no network) ───────

await test("C1 guard: captive-portal HTML body on the channel is a failed fetch, not a manifest", async () => {
  storageMap.clear();
  const manifest = await fetchChannelManifest(async () => "<html><body>Hotel login</body></html>");
  assert.strictEqual(manifest, null);
  assert.ok(lastChannelFetchError(), "the failure reason is recorded");
  assert.strictEqual(lastChannelManifestWasCached(), false);
});

await test("C2 guard: JSON without a string version is a failed fetch, not a manifest", async () => {
  storageMap.clear();
  const manifest = await fetchChannelManifest(async () => JSON.stringify({ error: "login required" }));
  assert.strictEqual(manifest, null);
  assert.ok(lastChannelFetchError()?.includes("not with a manifest"), `reason: ${lastChannelFetchError()}`);
});

await test("C3 guard: live fetch replaces cache; later DNS failure serves cache flagged stale", async () => {
  storageMap.clear();
  const live = await fetchChannelManifest(async () => JSON.stringify({ version: "2.0.1" }));
  assert.deepStrictEqual(live, { version: "2.0.1" });
  assert.strictEqual(lastChannelManifestWasCached(), false);
  assert.strictEqual(lastChannelFetchError(), null);
  const cached = await fetchChannelManifest(async () => {
    throw new Error("Error: curl: (6) Could not resolve host: titer.smitpatel.net");
  });
  assert.deepStrictEqual(cached, { version: "2.0.1" });
  assert.strictEqual(lastChannelManifestWasCached(), true, "stale is flagged so callers refuse the verdict");
  assert.ok(lastChannelFetchError()?.includes("Could not resolve host"));
});

// ── B: the GitHub fallback fetch must settle under every network ───────

const realFetch = globalThis.fetch;
function stubFetch(impl: (input: unknown, init?: unknown) => Promise<Response>): void {
  (globalThis as { fetch: typeof fetch }).fetch = impl as typeof fetch;
}

await test("B2 guard: fast JSON fallback answers (version passed through)", async () => {
  stubFetch(async () => new Response(JSON.stringify({ version: "9.9.9" }), { status: 200 }));
  try {
    assert.strictEqual(await latestVersion(), "9.9.9");
  } finally {
    globalThis.fetch = realFetch;
  }
});

await test("B3 guard: redirect-to-HTML fallback body rejects (json parse), never a version", async () => {
  stubFetch(async () => new Response("<html>portal</html>", { status: 200 }));
  try {
    await assert.rejects(latestVersion());
  } finally {
    globalThis.fetch = realFetch;
  }
});

await test("B4 guard: 500 fallback rejects with the status, never a version", async () => {
  stubFetch(async () => new Response("boom", { status: 500 }));
  try {
    await assert.rejects(latestVersion(), /GitHub answered 500/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

await test("B1 pin: slow-drip body after 200 headers settles (rejects) instead of hanging forever", async () => {
  const encoder = new TextEncoder();
  let interval: ReturnType<typeof setInterval> | undefined;
  stubFetch(async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('{"version":"2'));
        interval = setInterval(() => {
          try {
            controller.enqueue(encoder.encode("0"));
          } catch {
            // reader gone (timeout cancel) — stop quietly
          }
        }, 200);
        interval.unref?.();
      },
      cancel() {
        if (interval) clearInterval(interval);
      },
    });
    return new Response(stream, { status: 200, headers: { "Content-Type": "application/json" } });
  });
  try {
    const started = Date.now();
    const outcome = await Promise.race([
      latestVersion().then(
        (v) => ({ kind: "ok" as const, v }),
        (e: unknown) => ({ kind: "err" as const, e }),
      ),
      sleep(13_000).then(() => ({ kind: "timeout" as const })),
    ]);
    const elapsed = Date.now() - started;
    assert.strictEqual(outcome.kind, "err", `latestVersion must reject, got ${outcome.kind} after ${elapsed}ms`);
    assert.ok(elapsed < 13_000, `settled in ${elapsed}ms, inside the watchdog`);
  } finally {
    globalThis.fetch = realFetch;
    if (interval) clearInterval(interval);
  }
});

console.log(failures === 0 ? "ALL PASS" : `${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
