/// <reference types="node" />
// L7 permission-intersection pins (security lane l7-permission-intersection):
// can a plugin escalate beyond manifest ∩ grant?
//
// The variants under test, each against the real loader / guard / store:
//   - a persisted grant broader than the manifest it is stored beside
//     (narrower-manifest upgrade, downgrade, or tampered storage) must not
//     survive rehydration into live permissions;
//   - the guard itself must intersect declared ∩ granted, not trust the
//     granted set alone;
//   - an update to a broader manifest must not silently grant the new
//     permissions, and an update to a narrower one must fail the
//     re-enable closed;
//   - an update that widens the reviewed network hosts must not carry the
//     old network grant to the new hosts without a fresh review;
//   - consent is single-shot: a second confirmEnable (the racing-consent
//     variant) is refused, and there is no runtime re-request surface —
//     a declared-but-ungranted permission denies at call time;
//   - grants are keyed by plugin id, never by mutable name/author, and
//     never leak across ids.
import { deepStrictEqual, ok, rejects, strictEqual, throws } from "node:assert/strict";
import JSZip from "jszip";
import { sha256Hex } from "../../src/marketplace/hash";
import { createMemoryStorage } from "../../src/marketplace/storage";
import { MarketplaceStore, type MarketplaceStoreDeps } from "../../src/marketplace/store";
import type { PluginLoaderPort } from "../../src/marketplace/loader-port";
import {
  confirmEnable,
  disablePlugin,
  installPlugin,
  loadPluginFromZip,
  parsePluginPackage,
  pluginReviewLines,
  rehydrateEnabledPlugin,
  requestEnable,
  type PluginRecord,
} from "../../src/plugins/loader";
import type { PluginManifest, PluginPermission } from "../../src/plugins/manifest";
import {
  clearLiveGrantedPermissions,
  interceptPluginCall,
  launchPluginWebview,
  teardownAllPluginWebviews,
} from "../../src/plugins/isolation";
import { checkPluginCommand, dispatchPluginCommand } from "../../src/plugins/ipc-guard";
import { CapabilityDeniedError } from "../../src/plugins/capabilities";
import { createHostFetchHandler } from "../../src/plugins/host-fetch";
import { clearPluginRegistry } from "../../src/plugins/registry";
import type { CheckRegistrar } from "./types";

const HOST_OK = async (): Promise<unknown> => ({ ok: true });

function l7Cleanup(pluginId: string): void {
  teardownAllPluginWebviews();
  clearLiveGrantedPermissions(pluginId);
  clearPluginRegistry();
}

function l7Record(overrides: Partial<PluginRecord> & { manifest: PluginManifest }): PluginRecord {
  return {
    analyses: [],
    status: "enabled",
    installedAt: "2026-01-01T00:00:00Z",
    grantedPermissions: [],
    source: { kind: "folder", name: "l7-fixture" },
    ...overrides,
  };
}

/** The real loader bound to the store's loader port (as wiring.ts does). */
const l7RealPort: PluginLoaderPort = {
  loadPluginFromZip,
  installPlugin,
  requestEnable,
  confirmEnable,
  disablePlugin,
  rehydrateEnabledPlugin,
  pluginReviewLines,
};

interface L7ZipSpec {
  id: string;
  version: string;
  permissions: string[];
  networkHosts?: string[];
}

/** One panel-plugin zip in memory: manifest + entry + README, exactly the
 *  shape parsePluginPackage accepts (analyses explicitly empty). */
async function l7Zip(spec: L7ZipSpec): Promise<{ bytes: Uint8Array; sha256: string; url: string }> {
  const zip = new JSZip();
  zip.file(
    "plugin.json",
    JSON.stringify({
      id: spec.id,
      name: "L7 Panel",
      version: spec.version,
      apiVersion: "3.0",
      author: "L7 author",
      license: "MIT",
      description: "L7 permission-intersection fixture.",
      permissions: spec.permissions,
      entry: "entry.js",
      ...(spec.networkHosts !== undefined ? { networkHosts: spec.networkHosts } : {}),
      analyses: [],
    }),
  );
  zip.file("entry.js", 'window.titer && window.titer.call("titer.readTable", {});');
  zip.file("README.md", "# L7 Panel\n");
  const bytes = new Uint8Array(await zip.generateAsync({ type: "uint8array" }));
  return {
    bytes,
    sha256: await sha256Hex(bytes),
    url: `https://marketplace.example/plugins/${spec.id}/${spec.version}.zip`,
  };
}

/** A store over the real loader with the given version zips served by URL,
 *  plus its loaded-index listing for the plugin id. */
async function l7Store(id: string, specs: L7ZipSpec[]): Promise<{ store: MarketplaceStore; listingId: string }> {
  const built = new Map<string, { bytes: Uint8Array; sha256: string; url: string }>();
  for (const spec of specs) {
    const z = await l7Zip(spec);
    built.set(z.url, z);
  }
  const versions = specs.map((spec) => {
    const z = built.get(`https://marketplace.example/plugins/${spec.id}/${spec.version}.zip`)!;
    return {
      version: spec.version,
      publishedAt: "2026-01-01T00:00:00Z",
      changelog: "L7 fixture release.",
      downloadUrl: z.url,
      sha256: z.sha256,
    };
  });
  const newest = specs[specs.length - 1]!;
  const indexJson = JSON.stringify({
    formatVersion: 1,
    listings: [
      {
        id,
        name: "L7 Panel",
        version: newest.version,
        apiVersion: "3.0",
        author: "L7 author",
        license: "MIT",
        description: "L7 permission-intersection fixture.",
        downloadUrl: versions[versions.length - 1]!.downloadUrl,
        sha256: versions[versions.length - 1]!.sha256,
        readme: "https://marketplace.example/plugins/README.md",
        screenshots: [],
        bundled: false,
        versions,
      },
    ],
  });
  const deps: MarketplaceStoreDeps = {
    loader: l7RealPort,
    storage: createMemoryStorage(),
    fetchText: async () => {
      throw new Error("L7 pin must not hit the network (fetchText).");
    },
    fetchBytes: async (url: string) => {
      const hit = built.get(url);
      if (!hit) throw new Error(`L7 pin has no zip for ${url}.`);
      return hit.bytes;
    },
    now: () => Date.parse("2026-11-24T12:00:00Z"),
    appVersion: "2.0.0",
  };
  const store = new MarketplaceStore(deps);
  const loaded = store.loadIndexFromText(indexJson);
  if ("errors" in loaded) throw new Error(`L7 index does not parse: ${loaded.errors.join(" ")}`);
  return { store, listingId: id };
}

async function l7InstallEnabled(
  store: MarketplaceStore,
  id: string,
  version: string,
  granted: readonly (
    | "read-table"
    | "run-analysis"
    | "write-analysis"
    | "save-file"
    | "open-link"
    | "network"
    | "import-data"
    | "secure-storage"
  )[],
): Promise<PluginRecord> {
  const listing = store.getIndex()?.listings.find((l) => l.id === id);
  if (!listing) throw new Error(`L7 listing missing for ${id}.`);
  const installed = await store.installListing(listing, version);
  if ("errors" in installed) throw new Error(`L7 install failed: ${installed.errors.join(" ")}`);
  store.requestEnable(id);
  return store.confirmEnable(id, granted);
}

export function registerPluginPermissionIntersectionChecks(check: CheckRegistrar): void {
  // The guard's own intersection: a granted permission the manifest does
  // not declare allows nothing. On the pre-fix guard the declared set is
  // not consulted at all, so titer.fetch dispatches here.
  check("l7 guard: declared ∩ granted — a granted-but-undeclared permission denies", async () => {
    const ctx = {
      pluginId: "example.l7-guard",
      grantedPermissions: ["read-table", "network"] as const,
      declaredPermissions: ["read-table"] as const,
    };
    strictEqual(checkPluginCommand(ctx, "titer.readTable").allowed, true, "declared + granted must allow");
    strictEqual(
      checkPluginCommand(ctx, "titer.fetch").allowed,
      false,
      "granted but undeclared (network) must deny at the guard",
    );
    await rejects(
      dispatchPluginCommand(ctx, "titer.fetch", () => 42),
      CapabilityDeniedError,
    );
    strictEqual(await dispatchPluginCommand(ctx, "titer.readTable", () => 42), 42);
  });

  // The persisted-grant variant end to end: a stored record whose grant
  // (from a broader manifest, or tampered storage) exceeds the manifest
  // beside it. Rehydration must not resurrect the excess as live
  // permissions, and the interceptor must deny beyond the intersection.
  check("l7 rehydrate: a stored grant broader than its manifest does not survive into live calls", async () => {
    const id = "example.l7-rehydrate";
    try {
      const stored = l7Record({
        manifest: {
          id,
          name: "L7 Rehydrate",
          version: "2.0.0",
          apiVersion: "3.0",
          author: "L7 author",
          license: "MIT",
          permissions: ["read-table"],
          entry: "entry.js",
          networkHosts: ["https://a.example"],
        },
        grantedPermissions: ["read-table", "network", "save-file"],
      });
      const rehydrated = rehydrateEnabledPlugin(stored, "2.0.0");
      strictEqual(rehydrated.status, "enabled", "a compatible stored record rehydrates enabled");
      const launched = launchPluginWebview(rehydrated, { source: "// l7 entry", isEnabled: () => true });
      if (!("session" in launched)) throw new Error(`launch failed: ${launched.error}`);
      const { session } = launched;
      deepStrictEqual(
        await interceptPluginCall(session, "titer.readTable", {}, HOST_OK),
        { ok: true },
        "the declared + granted permission still works",
      );
      await rejects(
        interceptPluginCall(session, "titer.fetch", { url: "https://a.example/" }, HOST_OK),
        CapabilityDeniedError,
        "network was granted in storage but the manifest never declares it — must deny",
      );
      await rejects(
        interceptPluginCall(session, "titer.saveFile", { filename: "x.csv", dataBase64: "" }, HOST_OK),
        CapabilityDeniedError,
        "save-file likewise sits outside the intersection — must deny",
      );
    } finally {
      l7Cleanup(id);
    }
  });

  // Broader-manifest upgrade: v2 declares network, v1 granted only
  // read-table. The carried-over grant stays read-table — the new
  // permission is never silently granted by the update.
  check("l7 update-broader: a broader v2 manifest does not auto-grant its new permissions", async () => {
    const id = "example.l7-broader";
    try {
      const { store } = await l7Store(id, [
        { id, version: "1.0.0", permissions: ["read-table"] },
        { id, version: "2.0.0", permissions: ["read-table", "network"], networkHosts: ["https://b.example"] },
      ]);
      await l7InstallEnabled(store, id, "1.0.0", ["read-table"]);
      const updated = await store.updatePlugin(id, { toVersion: "2.0.0" });
      if ("errors" in updated) throw new Error(`update failed: ${updated.errors.join(" ")}`);
      strictEqual(updated.record.manifest.version, "2.0.0");
      strictEqual(updated.record.status, "enabled", "unchanged grants re-enable as before");
      deepStrictEqual(
        updated.record.grantedPermissions,
        ["read-table"],
        "the new network permission must not be granted without a fresh review",
      );
    } finally {
      l7Cleanup(id);
    }
  });

  // Narrower-manifest upgrade: v2 drops network, v1 granted it. The
  // carried-over grant no longer fits the manifest, so the re-enable
  // fails closed and the plugin stays un-enabled.
  check("l7 update-narrower: a narrower v2 manifest fails the carried-over grant closed", async () => {
    const id = "example.l7-narrower";
    try {
      const { store } = await l7Store(id, [
        { id, version: "1.0.0", permissions: ["read-table", "network"], networkHosts: ["https://a.example"] },
        { id, version: "2.0.0", permissions: ["read-table"] },
      ]);
      await l7InstallEnabled(store, id, "1.0.0", ["read-table", "network"]);
      const updated = await store.updatePlugin(id, { toVersion: "2.0.0" });
      if ("errors" in updated) throw new Error(`update failed: ${updated.errors.join(" ")}`);
      ok(
        updated.record.status !== "enabled",
        `a grant outside the new manifest must not re-enable (got ${updated.record.status})`,
      );
      deepStrictEqual(updated.record.grantedPermissions, [], "no grant survives the failed re-enable");
    } finally {
      l7Cleanup(id);
    }
  });

  // Network-scope upgrade: v2 keeps the network permission but widens
  // the reviewed hosts. The v1 grant covered only a.example; carrying
  // it over silently would let the updated plugin fetch b.example —
  // a host the user never reviewed — so the update must not
  // auto-re-enable while the host set changed under a network grant.
  check("l7 update-hosts: widened networkHosts do not inherit the old network grant silently", async () => {
    const id = "example.l7-hosts";
    try {
      const { store } = await l7Store(id, [
        { id, version: "1.0.0", permissions: ["read-table", "network"], networkHosts: ["https://a.example"] },
        {
          id,
          version: "2.0.0",
          permissions: ["read-table", "network"],
          networkHosts: ["https://a.example", "https://b.example"],
        },
      ]);
      await l7InstallEnabled(store, id, "1.0.0", ["read-table", "network"]);
      const updated = await store.updatePlugin(id, { toVersion: "2.0.0" });
      if ("errors" in updated) throw new Error(`update failed: ${updated.errors.join(" ")}`);
      ok(
        updated.record.status !== "enabled" || !updated.record.grantedPermissions.includes("network"),
        "a widened host scope under a carried-over network grant must wait for a fresh review " +
          `(got status ${updated.record.status}, grants ${updated.record.grantedPermissions.join(",")})`,
      );
      // And the composed host handler, bound the way the panel binds it
      // (identity.networkHosts from the CURRENT record), must not serve
      // the unreviewed host while no network grant is live. The stub
      // fetch proves reachability without touching the network.
      const stubFetch = (async () =>
        new Response(JSON.stringify({ ok: true }), {
          headers: { "content-type": "application/json" },
        })) as unknown as typeof fetch;
      const handler = createHostFetchHandler({
        allowedOrigins: updated.record.manifest.networkHosts ?? [],
        fetchImpl: stubFetch,
      });
      if (updated.record.status === "enabled" && updated.record.grantedPermissions.includes("network")) {
        // Only reachable on the vulnerable code path; kept as the
        // executable half of the demonstration above.
        const served = (await handler("titer.fetch", { url: "https://b.example/x" })) as { status: number };
        strictEqual(served.status, 200, "pre-fix demonstration: b.example is fetched with no fresh review");
      }
    } finally {
      l7Cleanup(id);
    }
  });

  // Downgrade-then-upgrade: after the narrower-manifest update fails
  // the re-enable closed, updating back to the broad manifest must not
  // resurrect the old grant automatically — the plugin waits disabled
  // for a fresh review.
  check("l7 downgrade-upgrade: returning to the broad manifest does not resurrect the old grant", async () => {
    const id = "example.l7-downgrade";
    try {
      const { store } = await l7Store(id, [
        { id, version: "1.0.0", permissions: ["read-table", "network"], networkHosts: ["https://a.example"] },
        { id, version: "2.0.0", permissions: ["read-table"] },
      ]);
      await l7InstallEnabled(store, id, "1.0.0", ["read-table", "network"]);
      const narrowed = await store.updatePlugin(id, { toVersion: "2.0.0" });
      if ("errors" in narrowed) throw new Error(`narrowing update failed: ${narrowed.errors.join(" ")}`);
      ok(narrowed.record.status !== "enabled", "the narrower v2 must not stay enabled");
      const restored = await store.updatePlugin(id, { toVersion: "1.0.0" });
      if ("errors" in restored) throw new Error(`restore update failed: ${restored.errors.join(" ")}`);
      ok(
        restored.record.status !== "enabled",
        `the broad manifest coming back must wait for a fresh review (got ${restored.record.status})`,
      );
    } finally {
      l7Cleanup(id);
    }
  });

  // Racing consent: the store is the consent serialization point — it
  // re-reads the installed record on every confirm, so two confirms
  // against the same review cannot both land: the first flips the
  // record out of pending-review and the second is refused. (The pure
  // loader transition alone cannot refuse a stale snapshot; no caller
  // holds one across confirms — the dialog and the store both confirm
  // by id against the live record.)
  check("l7 consent-race: a second confirmEnable against the same review is refused", async () => {
    const id = "example.l7-race";
    try {
      const { store } = await l7Store(id, [
        { id, version: "1.0.0", permissions: ["read-table", "network"], networkHosts: ["https://a.example"] },
      ]);
      const listing = store.getIndex()?.listings.find((l) => l.id === id);
      if (!listing) throw new Error("L7 listing missing.");
      const installed = await store.installListing(listing, "1.0.0");
      if ("errors" in installed) throw new Error(`install failed: ${installed.errors.join(" ")}`);
      store.requestEnable(id);
      const outcomes = await Promise.allSettled([
        Promise.resolve().then(() => store.confirmEnable(id, ["read-table"])),
        Promise.resolve().then(() => store.confirmEnable(id, ["read-table", "network"])),
      ]);
      const fulfilled = outcomes.filter((o) => o.status === "fulfilled");
      strictEqual(fulfilled.length, 1, "exactly one racing confirm may land");
      const winner = store.getInstalled(id);
      strictEqual(winner?.status, "enabled");
      throws(() => store.confirmEnable(id, ["network"]), /not awaiting review/);
      throws(() => store.requestEnable(id), /already enabled/);
    } finally {
      l7Cleanup(id);
    }
  });

  // No runtime re-request surface: the frame bridge exposes only the
  // closed command catalogue, and a declared-but-ungranted permission
  // denies at call time through the real interceptor.
  check("l7 runtime: a declared-but-ungranted permission denies through the interceptor", async () => {
    const id = "example.l7-runtime";
    try {
      const parsed = parsePluginPackage(
        new Map<string, string>([
          [
            "plugin.json",
            JSON.stringify({
              id,
              name: "L7 Runtime",
              version: "1.0.0",
              apiVersion: "3.0",
              author: "L7 author",
              license: "MIT",
              permissions: ["read-table", "network"],
              entry: "entry.js",
              networkHosts: ["https://a.example"],
              analyses: [],
            }),
          ],
          ["entry.js", "// l7 runtime entry"],
          ["README.md", "# L7 Runtime\n"],
        ]),
      );
      if ("errors" in parsed) throw new Error(`fixture does not parse: ${parsed.errors.join(" ")}`);
      const installed = installPlugin(parsed.package, [], { kind: "folder", name: "l7-runtime" });
      if ("errors" in installed) throw new Error(`install failed: ${installed.errors.join(" ")}`);
      const enabled = confirmEnable(requestEnable(installed.record), ["read-table"], "2.0.0");
      const launched = launchPluginWebview(enabled, { source: "// l7 entry", isEnabled: () => true });
      if (!("session" in launched)) throw new Error(`launch failed: ${launched.error}`);
      deepStrictEqual(await interceptPluginCall(launched.session, "titer.readTable", {}, HOST_OK), { ok: true });
      await rejects(
        interceptPluginCall(launched.session, "titer.fetch", { url: "https://a.example/" }, HOST_OK),
        CapabilityDeniedError,
        "declared network was never granted — a runtime call must not widen the grant",
      );
    } finally {
      l7Cleanup(id);
    }
  });

  // Grants key by plugin id: a second plugin presenting the same
  // name/author gains nothing from the first plugin's grants, and the
  // first plugin's grants never leak into the second's session.
  check("l7 id-keying: grants follow the plugin id, not the mutable name/author", async () => {
    const a = "example.l7-key-a";
    const b = "example.l7-key-b";
    try {
      const mk = (id: string, granted: PluginPermission[]): PluginRecord =>
        l7Record({
          manifest: {
            id,
            name: "Same Display Name",
            version: "1.0.0",
            apiVersion: "3.0",
            author: "Same Author",
            license: "MIT",
            permissions: ["read-table", "network"],
            entry: "entry.js",
            networkHosts: ["https://a.example"],
          },
          grantedPermissions: granted,
        });
      const launchedA = launchPluginWebview(mk(a, ["network"]), { source: "// a", isEnabled: () => true });
      const launchedB = launchPluginWebview(mk(b, []), { source: "// b", isEnabled: () => true });
      if (!("session" in launchedA) || !("session" in launchedB)) throw new Error("launch failed");
      deepStrictEqual(
        await interceptPluginCall(launchedA.session, "titer.fetch", { url: "https://a.example/" }, HOST_OK),
        { ok: true },
        "plugin A holds its own network grant",
      );
      await rejects(
        interceptPluginCall(launchedB.session, "titer.fetch", { url: "https://a.example/" }, HOST_OK),
        CapabilityDeniedError,
        "plugin B shares the display name but not the id — A's grant must not leak",
      );
    } finally {
      l7Cleanup(a);
      l7Cleanup(b);
    }
  });
}
