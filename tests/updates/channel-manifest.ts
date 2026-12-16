// L3 channel-manifest audit pin (standalone: node --import tsx tests/updates/channel-manifest.ts).
// Drives crafted manifests through mock fetch seams only — never the real
// channel. Desired behaviour: a malformed manifest is a loud
// couldn't-check (never a false "up to date", never a crash with a
// confusing message, never a downgrade offer); a valid one behaves as
// before. Known gap (pinned, not asserted): assets carry no signature —
// the sha256 in the same manifest only proves self-consistency over
// HTTPS; signing needs a product decision. See PR body.
import { decideUpdate, fetchChannelManifest, lastChannelFetchError, lastChannelManifestWasCached, type ChannelManifest } from "../../src/lib/channel";
import { isNewer } from "../../src/lib/version";
import { checkForUpdates, type UpdateDeps } from "../../src/updates";

const out = (s: string) => process.stdout.write(s + "\n");
const origError = console.error;
console.error = () => {};
const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  },
});

let pass = 0;
const failures: string[] = [];
const knownGaps: string[] = [];
function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  return (async () => {
    try {
      await fn();
      pass++;
      out(`PASS ${name}`);
    } catch (err) {
      failures.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
      out(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  })();
}
function eq(actual: unknown, expected: unknown, what = "value"): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${what}: got ${a}, want ${e}`);
}
function throwsInvalid(fn: () => unknown, what: string): void {
  try {
    fn();
  } catch (err) {
    if (/invalid/i.test(err instanceof Error ? err.message : String(err))) return;
    throw new Error(`${what}: threw without "invalid": ${String(err)}`);
  }
  throw new Error(`${what}: did not throw`);
}
const asManifest = (v: unknown): ChannelManifest => v as ChannelManifest;
const GOOD_ASSET = { url: "https://titer.smitpatel.net/downloads/Titer-2.0.41.zip", sha256: "0".repeat(64), size: 137190059 };

async function fetchCase(body: unknown, seedCache?: unknown): Promise<ChannelManifest | null> {
  store.clear();
  if (seedCache !== undefined) store.set("titer.updateManifest", JSON.stringify(seedCache));
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return fetchChannelManifest(async () => text);
}

const mac = (platform: unknown) => ({ version: "2.0.41", startup: { platforms: { mac: platform } } });

async function main(): Promise<void> {
  // ── fetch layer: malformed live answers are rejected, never verdicts ──
  await check("fetch: malformed JSON -> null + error", async () => {
    eq(await fetchCase("{not json"), null);
    if (!lastChannelFetchError()) throw new Error("lastFetchError not set");
  });
  await check("fetch: JSON array / string -> null", async () => {
    eq(await fetchCase([1, 2]), null);
    eq(await fetchCase('"2.0.41"'), null);
  });
  await check("fetch: version wrong type (number/null/object/missing) -> null", async () => {
    eq(await fetchCase({ version: 2041 }), null);
    eq(await fetchCase({ version: null }), null);
    eq(await fetchCase({ version: { v: "2.0.41" } }), null);
    eq(await fetchCase({ notes: "hi" }), null);
  });
  await check("fetch: empty/garbage version string -> null (no false up-to-date)", async () => {
    eq(await fetchCase({ version: "" }), null);
    eq(await fetchCase({ version: "abc" }), null);
    eq(await fetchCase({ version: "2.0.x" }), null);
    eq(await fetchCase({ version: " 2.0.41" }), null);
    eq(await fetchCase({ version: "2.0.41 " }), null);
    eq(await fetchCase({ version: "9".repeat(400) }), null, "400-digit component");
  });
  await check("fetch: valid bare and v-prefixed versions accepted", async () => {
    eq((await fetchCase({ version: "2.0.41" }))?.version, "2.0.41");
    eq((await fetchCase({ version: "v2.0.41" }))?.version, "v2.0.41");
    eq((await fetchCase({ version: "2.0.41-rc.1+build.5" }))?.version, "2.0.41-rc.1+build.5");
  });
  await check("fetch: unknown future fields tolerated", async () => {
    const m = await fetchCase({ version: "2.0.41", future: { x: 1 }, startup: { schema: 99, platforms: { mac: { latestVersion: "2.0.41", minVersion: "1.0.0", future: true } } } });
    eq(m?.version, "2.0.41");
  });
  await check("fetch: startup.enabled non-boolean -> null", async () => {
    eq(await fetchCase({ version: "2.0.41", startup: { enabled: "false" } }), null);
    eq(await fetchCase({ version: "2.0.41", startup: { enabled: 0 } }), null);
  });
  await check("fetch: platform latest/min malformed -> null", async () => {
    eq(await fetchCase(mac({ latestVersion: 2041, minVersion: "1.0.0" })), null);
    eq(await fetchCase(mac({ latestVersion: "", minVersion: "1.0.0" })), null);
    eq(await fetchCase(mac({ latestVersion: "2.0.41", minVersion: "abc" })), null);
    eq(await fetchCase(mac({ latestVersion: "2.0.41", minVersion: 100 })), null);
    eq(await fetchCase(mac("yes")), null);
    eq(await fetchCase({ version: "2.0.41", startup: { platforms: [] } }), null);
  });
  await check("fetch: malformed update asset -> null; valid/absent accepted", async () => {
    eq(await fetchCase({ version: "2.0.41", update: { ...GOOD_ASSET, sha256: "zz" } }), null);
    eq(await fetchCase({ version: "2.0.41", update: { ...GOOD_ASSET, size: 0 } }), null);
    eq(await fetchCase({ version: "2.0.41", update: { ...GOOD_ASSET, size: "137" } }), null);
    eq(await fetchCase({ version: "2.0.41", update: { sha256: GOOD_ASSET.sha256, size: 1 } }), null);
    eq((await fetchCase({ version: "2.0.41", update: GOOD_ASSET }))?.version, "2.0.41");
    eq((await fetchCase({ version: "2.0.41" }))?.version, "2.0.41");
  });
  await check("fetch: malformed live + valid cache -> cache flagged stale", async () => {
    const m = await fetchCase({ version: "abc" }, { version: "2.0.40" });
    eq(m?.version, "2.0.40");
    eq(lastChannelManifestWasCached(), true);
    if (!lastChannelFetchError()) throw new Error("lastFetchError not set");
  });
  // PINNED (known gap): no signature field is verified anywhere in TS/Rust.
  knownGaps.push("asset signature absent: sha256 is same-manifest self-consistency only (HTTPS host pin in Rust); needs signing product decision");
  out("KNOWN-GAP asset signature absent: same-manifest sha256 over HTTPS only; signing is a product decision (pinned, see PR)");

  // ── decideUpdate direct (bypassing fetch, as release-verify does) ──
  await check("decide: downgrade and equal (incl. different build) -> quiet, never offered", () => {
    eq(decideUpdate("2.0.41", { version: "2.0.40" }, true), { kind: "quiet" });
    eq(decideUpdate("2.0.41", { version: "2.0.41" }, true), { kind: "quiet" });
    eq(decideUpdate("2.0.41", { version: "2.0.41+build.99" }, true), { kind: "quiet" });
  });
  await check("decide: v-prefix normalised in the offered version", () => {
    eq(decideUpdate("2.0.40", { version: "v2.0.41" }, true), { kind: "optional", version: "2.0.41" });
  });
  await check("decide: four-component and prerelease precedence", () => {
    eq(decideUpdate("2.0.41", { version: "2.0.41.1" }, true), { kind: "optional", version: "2.0.41.1" });
    eq(decideUpdate("2.0.41", { version: "2.0.41-rc.1" }, true), { kind: "quiet" });
    eq(decideUpdate("2.0.40", { version: "2.0.41-rc.1" }, true), { kind: "optional", version: "2.0.41-rc.1" });
  });
  await check("decide: huge components compare exactly (no float collapse)", () => {
    eq(decideUpdate("2.0.9007199254740992", { version: "2.0.9007199254740993" }, true), { kind: "optional", version: "2.0.9007199254740993" });
    eq(isNewer("2.0.9007199254740993", "2.0.9007199254740992"), true);
    eq(isNewer("9".repeat(400), "2.0.40"), true);
  });
  await check("decide: malformed latest/min/current throws invalid (fail loud)", () => {
    throwsInvalid(() => decideUpdate("2.0.40", asManifest(mac({ latestVersion: 2041, minVersion: "1.0.0" })), true), "latest number");
    throwsInvalid(() => decideUpdate("2.0.40", asManifest(mac({ latestVersion: "", minVersion: "1.0.0" })), true), "latest empty");
    throwsInvalid(() => decideUpdate("2.0.40", asManifest(mac({ latestVersion: "2.0.41", minVersion: "abc" })), true), "min garbage");
    throwsInvalid(() => decideUpdate("2.0.40", asManifest(mac({ latestVersion: "2.0.41", minVersion: 100 })), true), "min number");
    throwsInvalid(() => decideUpdate("abc", { version: "2.0.41" }, true), "current garbage");
    throwsInvalid(() => decideUpdate("2.0.40", { version: "abc" }, true), "top garbage");
  });
  await check("decide: malformed enabled throws; malformed disabledMessage falls back", () => {
    throwsInvalid(() => decideUpdate("2.0.40", asManifest({ version: "2.0.41", startup: { enabled: "false" } }), true), "enabled string");
    const d = decideUpdate("2.0.40", asManifest({ version: "2.0.41", startup: { enabled: false, disabledMessage: 42 } }), true);
    eq(d.kind, "disabled");
    if (d.kind === "disabled" && typeof d.message !== "string") throw new Error("message not a string");
  });
  await check("decide: platform missing for this OS falls back to top version", () => {
    const m = asManifest({ version: "2.0.41", startup: { platforms: { linux: { latestVersion: "2.0.40", minVersion: "1.0.0" } } } });
    eq(decideUpdate("2.0.40", m, true), { kind: "optional", version: "2.0.41" });
    eq(decideUpdate("2.0.39", m, false), { kind: "optional", version: "2.0.40" });
  });
  await check("decide: forced floor still works", () => {
    eq(decideUpdate("2.0.40", asManifest(mac({ latestVersion: "2.0.41", minVersion: "2.0.41" })), true), { kind: "forced", version: "2.0.41" });
  });
  await check("isNewer: non-string input throws invalid", () => {
    throwsInvalid(() => isNewer(2041 as unknown as string, "2.0.40"), "number a");
  });

  // ── updates flow: malformed answers are loudly not-a-verdict ──
  function flowDeps(over: Partial<UpdateDeps>): { deps: UpdateDeps; alerts: string[]; offers: string[] } {
    const alerts: string[] = [];
    const offers: string[] = [];
    const deps: UpdateDeps = {
      isNative: true,
      isMacOs: () => true,
      appVersion: async () => "2.0.40",
      fetchChannelManifest: async () => ({ version: "2.0.41" }),
      lastChannelFetchError: () => null,
      latestVersion: async () => "2.0.41",
      askToUpdate: async (v) => (offers.push(v), false),
      askToDownloadManually: async () => false,
      askToRetryUpdate: async () => false,
      downloadUpdate: async () => "/tmp/unused.zip",
      applyUpdate: async () => "/tmp/unused.zip",
      openLink: () => {},
      alert: async (t, m) => void alerts.push(`${t}: ${m}`),
      quitApp: async () => {},
      ...over,
    };
    return { deps, alerts, offers };
  }
  await check("flow: garbage manifest version -> Couldn't alert, no offer, no decision", async () => {
    const { deps, alerts, offers } = flowDeps({ fetchChannelManifest: async () => asManifest({ version: "abc" }) });
    eq(await checkForUpdates(false, deps), false);
    eq(offers, []);
    if (!alerts.some((a) => a.startsWith("Couldn't Check for Updates"))) throw new Error(`alerts: ${JSON.stringify(alerts)}`);
    if (alerts.some((a) => a.includes("is the latest"))) throw new Error("false up-to-date alert fired");
  });
  await check("flow: fallback latest malformed (number/null/garbage) -> Couldn't, never 'latest'", async () => {
    for (const bad of [2041, null, "abc", "", { version: "2.0.41" }]) {
      const { deps, alerts, offers } = flowDeps({ fetchChannelManifest: async () => null, latestVersion: async () => bad });
      eq(await checkForUpdates(false, deps), false, `return for ${JSON.stringify(bad)}`);
      eq(offers, []);
      if (!alerts.some((a) => a.startsWith("Couldn't Check for Updates"))) throw new Error(`bad=${JSON.stringify(bad)} alerts: ${JSON.stringify(alerts)}`);
      if (alerts.some((a) => a.includes("is the latest"))) throw new Error(`bad=${JSON.stringify(bad)}: false up-to-date`);
    }
  });
  await check("flow: fallback valid equal -> up-to-date; valid newer -> offered stripped", async () => {
    const eqCase = flowDeps({ fetchChannelManifest: async () => null, latestVersion: async () => "2.0.40" });
    eq(await checkForUpdates(false, eqCase.deps), true);
    if (!eqCase.alerts.some((a) => a.includes("is the latest"))) throw new Error(`alerts: ${JSON.stringify(eqCase.alerts)}`);
    const newer = flowDeps({ fetchChannelManifest: async () => null, latestVersion: async () => "v2.0.41" });
    eq(await checkForUpdates(false, newer.deps), true);
    eq(newer.offers, ["2.0.41"]);
  });
  await check("flow: manifest downgrade -> up-to-date alert, no offer", async () => {
    const { deps, alerts, offers } = flowDeps({ fetchChannelManifest: async () => ({ version: "2.0.39" }) });
    eq(await checkForUpdates(false, deps), true);
    eq(offers, []);
    if (!alerts.some((a) => a.includes("is the latest"))) throw new Error(`alerts: ${JSON.stringify(alerts)}`);
  });

  console.error = origError;
  out(`\n${pass} passed, ${failures.length} failed, ${knownGaps.length} known gap(s) pinned`);
  if (failures.length > 0) process.exit(1);
}

void main();
