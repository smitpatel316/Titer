// Wiring: the one place the app builds the marketplace store, binding the
// real loader (M1's src/plugins/loader.ts) into the store's loader port.
// The loader is imported dynamically with a literal specifier so the
// bundler includes it once M1 lands; until then the import fails and the
// dialog reports plainly that the plugin loader is not available yet.
import { managedChannel } from "./managed";
import { defaultStorage } from "./storage";
import { appVersion, managedExtension } from "../native";
import { MarketplaceStore } from "./store";
import type { PluginLoaderPort } from "./loader-port";
import {
  confirmEnable,
  disablePlugin,
  installPlugin,
  loadPluginFromZip,
  pluginReviewLines,
  rehydrateEnabledPlugin,
  requestEnable,
} from "../plugins/loader";
import { currentOpenProjectId } from "../plugins/open-project";
import sampleIndex from "./fixtures/sample-index.json";
import hello100Url from "./fixtures/hello-analysis-1.0.0.zip?url";
import hello110Url from "./fixtures/hello-analysis-1.1.0.zip?url";

/** Bundled fixture zips, by file name (offline sample only). */
const BUNDLED_ZIPS: Record<string, string> = {
  "hello-analysis-1.0.0.zip": hello100Url,
  "hello-analysis-1.1.0.zip": hello110Url,
};

let storePromise: Promise<MarketplaceStore> | null = null;

/** The app's marketplace store (singleton, created on first use). */
export function getMarketplaceStore(): Promise<MarketplaceStore> {
  if (!storePromise) {
    const created = createMarketplaceStore();
    storePromise = created;
    // Seq 518: a transient startup failure (a slow import, a native call
    // that missed) used to poison the cache forever — every later call
    // returned the same rejection and the dialog could never load. Drop
    // the cached promise on rejection, so the next call retries.
    created.catch(() => {
      if (storePromise === created) storePromise = null;
    });
  }
  return storePromise;
}

async function createMarketplaceStore(): Promise<MarketplaceStore> {
  const port: PluginLoaderPort = {
    loadPluginFromZip,
    installPlugin,
    requestEnable,
    confirmEnable,
    disablePlugin,
    rehydrateEnabledPlugin,
    pluginReviewLines,
  };
  const bundle = await managedExtension();
  const version = await appVersion();
  if (bundle) {
    const managed = await managedChannel(bundle, version, port, defaultStorage());
    return new MarketplaceStore({
      loader: port,
      storage: managed.storage,
      appVersion: version,
      openProjectId: currentOpenProjectId,
      managed,
    });
  }
  const store = new MarketplaceStore({
    loader: port,
    loadBundledZip: async (name) => {
      const url = BUNDLED_ZIPS[name];
      if (!url) throw new Error(`No bundled plugin named “${name}”.`);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Bundled plugin “${name}” could not be loaded (${res.status}).`);
      return new Uint8Array(await res.arrayBuffer());
    },
    appVersion: version,
    // Seq 756: bind every launched plugin session to the host's open
    // project (registered by the ProjectProvider; mirrors the plugin
    // host router's project identity).
    openProjectId: currentOpenProjectId,
  });
  // The bundled sample index loads only when no cached live index was
  // restored, so the store works offline without hiding real listings
  // behind the sample. The dialog refreshes from the network on open.
  if (!store.getIndex()) store.loadIndexFromText(JSON.stringify(sampleIndex));
  return store;
}
