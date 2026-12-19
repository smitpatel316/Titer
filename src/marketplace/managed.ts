import type { PluginLoaderPort, PluginRecord } from "./loader-port";
import type { MarketplaceListing } from "./index";
import { sha256Hex } from "./hash";
import { MARKETPLACE_INSTALLED_KEY } from "./store";
import type { StorageLike } from "./storage";
import { KNOWN_PERMISSIONS, pluginIncompatibility } from "../plugins/manifest";

/** The last managed consent key: a bundle change (rollback, new
 *  digest, new ceiling) tombstones the previous consent so it can
 *  never resurrect when an earlier bundle is restored. */
const CURRENT_CONSENT_KEY = "titer.managed.current";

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
  // Fail loud on a misspelled ceiling at channel creation — a typo
  // must never silently narrow what the administrator approved.
  // Empty entries are dropped (the Rust env split of an empty
  // ceiling yields one), so a zero-permission ceiling stays valid.
  const grants: string[] = [];
  for (const raw of bundle.grants) {
    const grant = typeof raw === "string" ? raw.trim() : raw;
    if (!grant) continue;
    if (!(KNOWN_PERMISSIONS as readonly string[]).includes(grant)) {
      throw new Error(`Managed grants include unknown permission “${String(raw)}”.`);
    }
    if (!grants.includes(grant)) grants.push(grant);
  }
  const bytes = Uint8Array.from(atob(bundle.bytes), (c) => c.charCodeAt(0));
  if ((await sha256Hex(bytes)) !== bundle.sha256) throw new Error("Managed ZIP digest mismatch.");
  const parsed = await loader.loadPluginFromZip(bytes, "managed.zip");
  if ("errors" in parsed) throw new Error(parsed.errors.join(" "));
  const installed = loader.installPlugin(parsed.package, [], { kind: "zip", name: "managed.zip" });
  if ("errors" in installed) throw new Error(installed.errors.join(" "));
  const manifest = installed.record.manifest;
  // The 512 KiB persistence cap protects the localStorage-backed
  // installed list; a managed record is rebuilt from the verified
  // bytes on every launch and never persisted, so a larger entry
  // (inside the 8 MiB ZIP promise) keeps its full source here.
  let record: PluginRecord = installed.record;
  if (manifest.entry && record.entrySource === undefined) {
    if (parsed.package.entrySource === undefined) {
      throw new Error("Managed panel entry is missing from the approved ZIP.");
    }
    record = { ...record, entrySource: parsed.package.entrySource };
  }
  // M7: a managed bundle this build cannot run (minAppVersion above
  // the app, or a plugin-API major it does not speak) must surface
  // as incompatible with the reason — never as a silently-disabled
  // plugin. Consent cannot resurrect it: the storage below serves
  // the incompatible record regardless of any stored consent, and
  // confirmEnable re-checks compatibility before enabling.
  const incompatibility = pluginIncompatibility(manifest, version) ?? undefined;
  if (incompatibility) {
    record = { ...record, status: "incompatible", incompatibility, grantedPermissions: [] };
  }
  const allowed = manifest.permissions.filter((p) => grants.includes(p));
  const key = "titer.managed." + version + "." + bundle.sha256 + "." + allowed.join(",");
  try {
    const previous = local.getItem(CURRENT_CONSENT_KEY);
    if (previous && previous !== key) local.removeItem(previous);
    local.setItem(CURRENT_CONSENT_KEY, key);
  } catch {
    /* a denied storage must not break the managed launch; consent
       reads below still filter by this launch's key and ceiling */
  }
  const storage: StorageLike = {
    getItem(name) {
      if (name !== MARKETPLACE_INSTALLED_KEY) return null;
      let consent: string | null = null;
      try {
        consent = incompatibility ? null : local.getItem(key);
      } catch {
        /* denied storage reads as no consent (sweep 142) */
      }
      if (consent) {
        try {
          const grants: unknown = JSON.parse(consent);
          if (Array.isArray(grants) && grants.every((p) => allowed.includes(p))) {
            return JSON.stringify([{ ...record, status: "enabled", grantedPermissions: [...new Set(grants)] }]);
          }
        } catch {
          /* unreadable consent leaves the verified record disabled */
        }
      }
      return JSON.stringify([record]);
    },
    setItem(name, value) {
      if (name !== MARKETPLACE_INSTALLED_KEY) return;
      // Sweep 144: fail closed. A malformed lifecycle write (unparseable
      // value, non-array grantedPermissions) used to return/throw before
      // the consent removal, leaving stale consent that re-enabled the
      // plugin on the next launch. Anything that is not a well-formed
      // enabled record with in-ceiling grants removes consent.
      let saved: PluginRecord | undefined;
      try {
        const parsed: unknown = JSON.parse(value);
        saved = Array.isArray(parsed)
          ? (parsed as PluginRecord[]).find((r) => r?.manifest?.id === manifest.id)
          : undefined;
      } catch {
        saved = undefined;
      }
      try {
        if (
          saved?.status === "enabled" &&
          Array.isArray(saved.grantedPermissions) &&
          saved.grantedPermissions.every((p) => allowed.includes(p))
        ) {
          local.setItem(key, JSON.stringify([...new Set(saved.grantedPermissions)]));
        } else local.removeItem(key);
      } catch {
        /* denied storage must not break the lifecycle write (sweep 142) */
      }
    },
    removeItem(name) {
      if (name !== MARKETPLACE_INSTALLED_KEY) return;
      try {
        local.removeItem(key);
      } catch {
        /* denied storage: consent simply stays unreadable */
      }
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
  return { listing, storage, allowed, ...(incompatibility ? { incompatibility } : {}) };
}
