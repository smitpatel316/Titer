import type { PluginLoaderPort, PluginRecord } from "./loader-port";
import type { MarketplaceListing } from "./index";
import { sha256Hex } from "./hash";
import { MARKETPLACE_INSTALLED_KEY } from "./store";
import type { StorageLike } from "./storage";

export interface ManagedBundle {
  bytes: string;
  sha256: string;
  appVersion: string;
  grants: string[];
}

// An administrator-selected, offline-only channel. Reconstruct the installed
// record from verified bytes on every launch. Only consent survives restart.
export async function managedChannel(
  bundle: ManagedBundle,
  version: string,
  loader: PluginLoaderPort,
  local: StorageLike,
) {
  if (version !== bundle.appVersion) throw new Error("This Titer build differs from the managed execution profile.");
  const bytes = Uint8Array.from(atob(bundle.bytes), (c) => c.charCodeAt(0));
  if ((await sha256Hex(bytes)) !== bundle.sha256) throw new Error("Managed ZIP digest mismatch.");
  const parsed = await loader.loadPluginFromZip(bytes, "managed.zip");
  if ("errors" in parsed) throw new Error(parsed.errors.join(" "));
  const installed = loader.installPlugin(parsed.package, [], { kind: "zip", name: "managed.zip" });
  if ("errors" in installed) throw new Error(installed.errors.join(" "));
  const record = installed.record;
  const manifest = record.manifest;
  if (manifest.entry && !record.entrySource) throw new Error("Managed panel exceeds the source limit.");
  const allowed = manifest.permissions.filter((p) => bundle.grants.includes(p));
  const key = "titer.managed." + version + "." + bundle.sha256 + "." + allowed.join(",");
  const storage: StorageLike = {
    getItem(name) {
      if (name !== MARKETPLACE_INSTALLED_KEY) return null;
      const consent = local.getItem(key);
      if (consent) {
        try {
          const grants: unknown = JSON.parse(consent);
          if (Array.isArray(grants) && grants.every((p) => allowed.includes(p))) {
            return JSON.stringify([{ ...record, status: "enabled", grantedPermissions: grants }]);
          }
        } catch {
          /* unreadable consent leaves the verified record disabled */
        }
      }
      return JSON.stringify([record]);
    },
    setItem(name, value) {
      if (name !== MARKETPLACE_INSTALLED_KEY) return;
      const saved = (JSON.parse(value) as PluginRecord[]).find((r) => r.manifest.id === manifest.id);
      if (saved?.status === "enabled" && saved.grantedPermissions.every((p) => allowed.includes(p))) {
        local.setItem(key, JSON.stringify(saved.grantedPermissions));
      } else local.removeItem(key);
    },
    removeItem(name) {
      if (name === MARKETPLACE_INSTALLED_KEY) local.removeItem(key);
    },
  };
  const listing: MarketplaceListing = {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    apiVersion: manifest.apiVersion,
    author: manifest.author,
    license: manifest.license,
    description: manifest.description,
    versions: [],
    downloadUrl: "",
    sha256: bundle.sha256,
  };
  return { listing, storage, allowed };
}
