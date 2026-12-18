// Per-arch update asset pin (standalone: node --import tsx
// tests/updates/per-arch-asset.ts). Dec 16 2026 audit: the channel
// named one x64 zip for every Mac; the shell arch guard refused it
// on Apple Silicon after a full download, so arm64 installs with the
// guard could never update in place (proven live: 2.4.0 on an M-series
// Mac, forced offer -> download -> "built for Intel" refusal). The
// manifest may now name updateArm64/updateX64; the page must accept
// them, reject malformed ones, and offer an in-place install when
// only per-arch assets exist. Asset selection itself is the shell's
// (parse_channel_manifest_for_host, Rust tests).
import { fetchChannelManifest, type ChannelManifest } from "../../src/lib/channel";
import { checkForUpdates, type UpdateDeps } from "../../src/updates";

const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  },
});
console.error = () => {};

let pass = 0;
const failures: string[] = [];
async function check(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    pass++;
    process.stdout.write(`PASS ${name}\n`);
  } catch (err) {
    failures.push(name);
    process.stdout.write(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}\n`);
  }
}
function eq(actual: unknown, expected: unknown, what = "value"): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    throw new Error(`${what}: got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`);
}
const asset = (name: string) => ({
  url: `https://titer.smitpatel.net/downloads/${name}`,
  sha256: "0".repeat(64),
  size: 147674078,
});
const manifest = (extra: Record<string, unknown>): ChannelManifest =>
  ({
    version: "2.6.2",
    startup: { enabled: true, platforms: { mac: { latestVersion: "2.6.2", minVersion: "2.6.2" } } },
    ...extra,
  }) as ChannelManifest;

await check("per-arch-only manifest parses and is kept", async () => {
  store.clear();
  const m = await fetchChannelManifest(async () =>
    JSON.stringify(manifest({ updateArm64: asset("Titer-2.6.2.zip"), updateX64: asset("Titer-2.6.2-x64.zip") })),
  );
  eq(m?.updateArm64?.url.endsWith("Titer-2.6.2.zip"), true, "updateArm64 kept");
  eq(m?.updateX64?.url.endsWith("Titer-2.6.2-x64.zip"), true, "updateX64 kept");
});

await check("malformed per-arch asset rejects the manifest", async () => {
  store.clear();
  const m = await fetchChannelManifest(async () =>
    JSON.stringify(manifest({ updateArm64: { url: "https://titer.smitpatel.net/x.zip", sha256: "nope", size: 1 } })),
  );
  eq(m, null, "manifest rejected");
});

await check("forced offer with only per-arch assets is installable and installs", async () => {
  const calls: string[] = [];
  const deps = {
    isNative: true,
    isMacOs: () => true,
    currentPlatform: () => "macos" as const,
    appVersion: async () => "2.4.0",
    fetchChannelManifest: async () => manifest({ updateArm64: asset("Titer-2.6.2.zip"), updateX64: asset("Titer-2.6.2-x64.zip") }),
    lastChannelFetchError: () => null,
    latestVersion: async () => "2.6.2",
    askToUpdate: async (_v: string, forced: boolean, installable: boolean) => {
      calls.push(`ask forced=${forced} installable=${installable}`);
      return true;
    },
    askToDownloadManually: async () => false,
    askToRetryUpdate: async () => false,
    downloadUpdate: async () => "/tmp/Titer-update.zip",
    applyUpdate: async () => "staged",
    openLink: () => calls.push("openLink"),
    alert: async () => {},
    quitApp: async () => calls.push("quit"),
  } as unknown as UpdateDeps;
  eq(await checkForUpdates(true, deps), true, "check decided");
  eq(calls, ["ask forced=true installable=true", "quit"], "install flow");
});

process.stdout.write(`${pass} passed, ${failures.length} failed\n`);
if (failures.length) process.exit(1);
