// Plugin loading + lifecycle — v3 Phase 4 groundwork (roadmap §4b).
//
// A plugin is a folder/zip: `plugin.json` (manifest + analysis specs) +
// code + README. Loading here is deliberately shallow: parse the manifest
// and specs, run the install-time gates (manifest validation, unknown
// permissions, R denylist scan), and record the install. The plugin's JS
// is NEVER executed by this groundwork — there is no Isolation webview
// yet (Phase 4), and executing third-party JS without it would be the
// no-sandbox default the roadmap explicitly does NOT borrow from VS Code.
//
// Lifecycle (Obsidian model, roadmap §4b):
//   install → "disabled" (default; nothing runs)
//   requestEnable → "pending-review" (the UI shows the plain-language
//     permission lines and the user picks what to grant)
//   confirmEnable(granted) → "enabled" (analyses register; only granted
//     permissions count at the capability gate — capabilities.ts)
//   disable → "disabled" (analyses unregister at once)
//   app update → recheckPluginCompatibility: an incompatible plugin goes
//     "incompatible" with a clear message ("needs Titer 3.x") instead of
//     crashing, and is never auto-enabled again — the user re-enables it
//     after its author updates it.
//
// The actual file picking (Tauri dialog / drag-and-drop) and the review UI
// are Phase 4; this module takes bytes (zip) or a file map (folder) so both
// call sites share the same gates.

import JSZip from "jszip";
import {
  manifestReviewLines,
  pluginIncompatibility,
  validatePluginManifest,
  type PluginManifest,
  type PluginPermission,
} from "./manifest";
import { validatePluginAnalysisSpec, type PluginAnalysisSpecJson } from "./analysis-spec";
import {
  getPluginAnalysis,
  pluginAnalysisId,
  registerPluginAnalysesFromManifest,
  registerPluginAnalysis,
  setPluginVersion,
  unregisterPlugin,
  unregisterPluginAnalysis,
} from "./registry";
import { clearLiveGrantedPermissions, onPluginDisabled, setLiveGrantedPermissions } from "./isolation";
import {
  attestedHashes,
  isReservedPluginId,
  MAX_CANONICAL_JSON_DEPTH,
  verifyPublisherAttestation,
  verifyRecordAttestation,
  type PinnedPublisherKey,
} from "./publisher-attestation";

/** Install lifecycle state. */
export type PluginStatus = "disabled" | "pending-review" | "enabled" | "incompatible";

/** One installed plugin: its manifest + specs, its state, and what the
 *  user granted at the enable review step (a subset of the manifest's
 *  permissions — see capabilities.ts). */
export interface PluginRecord {
  manifest: PluginManifest;
  analyses: PluginAnalysisSpecJson[];
  status: PluginStatus;
  installedAt: string;
  /** Why the plugin is "incompatible", while it is. */
  incompatibility?: string;
  grantedPermissions: PluginPermission[];
  source: { kind: "zip" | "folder"; name: string };
  /**
   * The plugin's entry file source, when the manifest names one (seq
   * 598): persisted on the record at install so the Isolation frame can
   * relaunch after an app restart. Before 2.0.10 the source lived only
   * in the marketplace store's in-memory cache, so a restart left an
   * enabled plugin's panel unable to start (the frame had nothing to
   * run). Analysis-only plugins have no entry and carry none.
   */
  entrySource?: string;
  /** SHA-256 hex of the entry source at install, for attested plugins
   *  (seq 755): persisted so enable/rehydrate/launch can rebuild the
   *  signed payload from the installed record and refuse a swapped
   *  entry file (TOCTOU) even when the source itself dropped out of
   *  storage over the persistence cap. Absent for unsigned plugins. */
  entrySha256?: string;
}

/** A parsed plugin package, before install. */
export interface ParsedPluginPackage {
  manifest: PluginManifest;
  analyses: PluginAnalysisSpecJson[];
  /** Non-fatal notes (a missing README) — install proceeds. */
  warnings: string[];
  /** The entry file's source text, when the manifest names one. The
   *  isolation webview runs this text — it is carried through so the
   *  marketplace store can launch the frame when the plugin is enabled
   *  (diff (5)). An analysis-only plugin (no entry) has none. */
  entrySource?: string;
  /** Entry-source SHA-256 at parse, for attested packages (seq 755) —
   *  persisted onto the record by installPlugin for the
   *  enable/launch re-verification. Absent for unsigned packages. */
  entrySha256?: string;
  /** Whether the package carried a verified publisher attestation. */
  attested?: boolean;
}

/** Nesting depth of parsed JSON content (scalars 0; each array/object
 *  level +1), computed iteratively so hostile depth cannot overflow
 *  the stack while being measured. */
function jsonNestingDepth(value: unknown): number {
  let max = 0;
  const stack: [unknown, number][] = [[value, 0]];
  while (stack.length > 0) {
    const [v, depth] = stack.pop() as [unknown, number];
    if (depth > max) max = depth;
    if (Array.isArray(v)) {
      for (const item of v) stack.push([item, depth + 1]);
    } else if (typeof v === "object" && v !== null) {
      for (const item of Object.values(v)) stack.push([item, depth + 1]);
    }
  }
  return max;
}

/**
 * Parse a plugin folder's files (name → text content). `plugin.json` at the
 * root is required; it carries the manifest AND the analysis specs. The
 * entry file, when the manifest names one, must exist and be JS/TS — no
 * native code, no sidecars from third parties in v3.
 */
export function parsePluginPackage(
  files: ReadonlyMap<string, string>,
  trustRoot?: Readonly<Record<string, readonly PinnedPublisherKey[]>>,
): { package: ParsedPluginPackage } | { errors: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const rawJson = files.get("plugin.json");
  if (rawJson === undefined) {
    return { errors: ["This plugin has no plugin.json at its root — a plugin folder needs one."] };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(rawJson) as unknown;
  } catch (err) {
    return { errors: [`plugin.json is not valid JSON: ${err instanceof Error ? err.message : String(err)}`] };
  }
  const manifestResult = validatePluginManifest(raw);
  if ("errors" in manifestResult) return { errors: manifestResult.errors };
  const { manifest } = manifestResult;

  // B5 (LabForge): a plugin may carry no analyses at all — a UI-only
  // plugin (its panel is the product). An absent `analyses` means none;
  // a present one must still be a list of valid specs. A plugin with no
  // analyses must name its entry file: without analyses AND without an
  // entry there is nothing to install.
  const rawAnalyses = (raw as Record<string, unknown>).analyses;
  if (rawAnalyses !== undefined && !Array.isArray(rawAnalyses)) {
    return { errors: ["plugin.json “analyses” must be a list of analysis specs (or absent)."] };
  }
  if (rawAnalyses === undefined && manifest.entry === undefined) {
    return {
      errors: [
        "A plugin with no analyses must name an entry file (“entry” in plugin.json) — a UI-only plugin needs its JavaScript entry point.",
      ],
    };
  }
  // Nesting-depth guard (CodeRabbit #132): deeply nested choice-option
  // objects must be a plain validation error here, before spec
  // validation recurses or the attestation hash traverses the content
  // (which would overflow the stack instead of refusing cleanly).
  // Iterative walk — the check itself must not recurse.
  if (rawAnalyses !== undefined && jsonNestingDepth(rawAnalyses) > MAX_CANONICAL_JSON_DEPTH) {
    return {
      errors: [
        `Plugin “analyses” nest deeper than ${MAX_CANONICAL_JSON_DEPTH} levels — refusing excessively nested analysis content.`,
      ],
    };
  }
  const analyses: PluginAnalysisSpecJson[] = [];
  (rawAnalyses ?? []).forEach((specValue, i) => {
    const result = validatePluginAnalysisSpec(specValue, { allowTypeScriptCompute: false });
    if ("errors" in result) {
      errors.push(...result.errors.map((e) => `Analysis ${i + 1}: ${e}`));
    } else {
      analyses.push(result.spec as PluginAnalysisSpecJson);
    }
  });
  if (errors.length) return { errors };

  if (manifest.entry !== undefined) {
    const entry = files.get(manifest.entry);
    if (entry === undefined) {
      errors.push(`Plugin entry “${manifest.entry}” is named in the manifest but is not in the plugin folder.`);
    } else if (!/\.(js|mjs|ts)$/.test(manifest.entry)) {
      errors.push(
        `Plugin entry “${manifest.entry}” is not JavaScript/TypeScript — plugins are JS/TS + R only in v3 (no native code, no sidecars).`,
      );
    }
  }
  if (errors.length) return { errors };

  if (![...files.keys()].some((n) => /^readme(\.md|\.txt)?$/i.test(n))) {
    warnings.push("This plugin has no README — a plugin folder should include one.");
  }
  // The entry file was validated to exist above; its text is carried
  // through so the marketplace store can launch the isolation webview
  // when the plugin is enabled (diff (5)) without re-reading the zip.
  // Publisher attestation (seq 755): verify HERE, at parse — every
  // install path (zip via loadPluginFromZip, folder via
  // loadPluginFromFiles, marketplace store via the loader port) goes
  // through this function, so no caller can skip it. Reserved ids
  // without an attestation already failed structurally in
  // validatePluginManifest; a present attestation must verify over the
  // entry source and analyses actually parsed above. Enable /
  // rehydrate / launch re-verify from the installed record (below +
  // isolation.ts), closing the verify→load TOCTOU.
  const entrySource = manifest.entry !== undefined ? files.get(manifest.entry) : undefined;
  // CR #132 classification: attestation hashing/verification only runs
  // when the package needs it (carries an attestation, or claims a
  // reserved id — unsigned reserved already failed structurally in
  // validatePluginManifest, repeated here so no path skips it).
  // Unsigned third-party analyses keep pre-attestation behaviour: a
  // numeric max of 1e999 (Infinity, which parameter validation keeps)
  // or other un-canonicalisable content must not refuse a package
  // whose hash nobody will check. The nesting-depth guard above
  // stays unconditional — it precedes spec validation itself.
  const needsAttestation =
    manifest.publisherAttestation !== undefined || isReservedPluginId(manifest.id);
  let hashes: ReturnType<typeof attestedHashes> | undefined;
  if (needsAttestation) {
    try {
      hashes = attestedHashes(entrySource, analyses);
    } catch (err) {
      // Un-canonicalisable content (non-finite numbers — JSON text such
      // as 1e999 parses to Infinity — or nesting past the depth limit)
      // is a parse refusal, never an escaping throw: marketplace update
      // recovery restores the old record on this rejection shape.
      return {
        errors: [
          `Plugin "${manifest.id}" has analyses that cannot be verified: ${err instanceof Error ? err.message : String(err)}`,
        ],
      };
    }
  }
  const verdict = needsAttestation
    ? verifyPublisherAttestation(manifest, hashes!.entrySha256, hashes!.analysesSha256, trustRoot)
    : ({ ok: true, attested: false } as const);
  if (!verdict.ok) return { errors: [verdict.reason] };

  return {
    package: {
      manifest,
      analyses,
      warnings,
      entrySource,
      ...(verdict.attested ? { entrySha256: hashes!.entrySha256, attested: true } : {}),
    },
  };
}

/** Largest single text entry a plugin zip may carry (5 MB), and largest
 *  total text across entries (10 MB): a zip bomb for the in-memory file
 *  map is refused instead of read (Round 2 Issue 7, seq 471). */
export const MAX_PLUGIN_ZIP_ENTRY_BYTES = 5 * 1024 * 1024;
export const MAX_PLUGIN_ZIP_TOTAL_BYTES = 10 * 1024 * 1024;

/** Largest entry COUNT a plugin zip may carry (1,000, directories
 *  included): the byte caps bound decompressed size, but nothing
 *  bounded how many entries JSZip materialises and the loader then
 *  streams — a many-entry zip of tiny files is refused up front. */
export const MAX_PLUGIN_ZIP_ENTRIES = 1000;

/**
 * Largest entry source persisted on an installed record (512 KB, seq
 * 598): the record lives in localStorage, whose quota is a few MB, and
 * an unbounded entry source would make `persistInstalled` throw and
 * break the install. A plugin over the cap still installs and enables
 * — its analyses run — but its panel cannot relaunch after a restart
 * until the author ships a smaller entry file.
 */
export const MAX_PERSISTED_ENTRY_SOURCE_BYTES = 512 * 1024;

/** The entry source to persist on the record: the parsed source, unless
 *  it is absent or over the persistence cap (see above). */
export function persistedEntrySource(source: string | undefined): string | undefined {
  if (source === undefined) return undefined;
  return source.length <= MAX_PERSISTED_ENTRY_SOURCE_BYTES ? source : undefined;
}

/** Load a plugin from a zip's bytes (in-app install, marketplace download).
 *  Zip entry paths are attacker-controlled: a `..` segment, an absolute
 *  path, a backslash, or an empty segment (zip-slip) refuses the whole
 *  package instead of letting an entry escape the plugin folder or
 *  shadow `plugin.json` (Round 2 Issue 7, seq 471). */
/** Whether a zip entry path is unsafe to read: a `..` segment, an absolute
 *  path, a backslash, an empty segment, a Windows drive-letter prefix
 *  (`C:/…`, `C:…`), or a segment ending in a space or dot (zip-slip).
 *  The trailing-dot/space arm covers `.`/`..` itself plus the forms
 *  Windows normalises back to them (`.. /`, `.. ./`), which a plain
 *  `..` comparison misses. Split out so the rule itself is directly
 *  testable — a zip library normalises `..` segments away before the
 *  loader ever sees them, so an end-to-end zip can only exercise the
 *  absolute-path, backslash and drive-letter arms (Round 2 Issue 7,
 *  seq 471; L4 drive-letter/dot-segment escapes). */
export function isUnsafeZipEntryPath(path: string): boolean {
  return (
    path.startsWith("/") ||
    path.startsWith("\\") ||
    path.includes("\\") ||
    /^[A-Za-z]:/.test(path) ||
    path.split("/").some((seg) => seg === "" || seg.endsWith(" ") || seg.endsWith("."))
  );
}

/** Thrown by {@link readZipEntryTextBounded} when an entry decompresses
 *  past its byte budget — carries how many bytes were seen so the caller
 *  can report the size. */
class ZipEntryTooLargeError extends Error {
  readonly bytesSeen: number;
  constructor(bytesSeen: number) {
    super(`zip entry exceeds its byte budget (${bytesSeen} bytes)`);
    this.name = "ZipEntryTooLargeError";
    this.bytesSeen = bytesSeen;
  }
}

/** Minimal shape of JSZip's streaming helper — `entry.internalStream(type)`
 *  — which its bundled typings do not declare. It is the only streaming
 *  read that works in both Node and the browser webview (`nodeStream` is
 *  Node-only), and `pause()` propagates upstream so the inflate worker
 *  stops producing chunks (Bug #7 remainder). */
interface ZipEntryStreamHelper {
  on(event: "data" | "error" | "end", fn: (chunk: Uint8Array | Error) => void): ZipEntryStreamHelper;
  pause(): ZipEntryStreamHelper;
  resume(): ZipEntryStreamHelper;
}

/** The entry's streaming helper (`internalStream`), reached through a
 *  narrow structural cast — JSZip 3.10.1 ships it at runtime but not in
 *  its bundled typings. */
function zipEntryStream(entry: JSZip.JSZipObject): ZipEntryStreamHelper {
  const internalStream = (entry as unknown as { internalStream?: (type: "uint8array") => ZipEntryStreamHelper })
    .internalStream;
  if (typeof internalStream !== "function") {
    throw new Error("this JSZip build does not expose entry streaming (internalStream)");
  }
  return internalStream.call(entry, "uint8array");
}

/** Declared uncompressed size of a zip entry from its central-directory
 *  record, when JSZip carries one — `entry._data.uncompressedSize`
 *  (CompressedObject). A header can lie low, so this is only a fast
 *  path; the streaming cap in {@link readZipEntryTextBounded} is the
 *  real bound. */
function declaredUncompressedSize(entry: JSZip.JSZipObject): number | undefined {
  const size = (entry as unknown as { _data?: { uncompressedSize?: unknown } })._data?.uncompressedSize;
  return typeof size === "number" && Number.isFinite(size) && size >= 0 ? size : undefined;
}

/** Read one zip entry as text, never holding more than `maxBytes` of
 *  decompressed data in memory: chunks are decoded incrementally (a
 *  streaming TextDecoder, so a multi-byte character split across chunks
 *  still decodes) and only up to the budget, and the stream is paused
 *  and abandoned the moment the budget is passed — so a zip bomb cannot
 *  grow the heap past the cap. Throws {@link ZipEntryTooLargeError} past
 *  the budget; corrupt entries (bad CRC / bad deflate) surface as
 *  ordinary errors for the caller. Returns the text and its UTF-8 byte
 *  length (the honest unit for the byte caps). */
async function readZipEntryTextBounded(
  entry: JSZip.JSZipObject,
  maxBytes: number,
): Promise<{ text: string; byteLength: number }> {
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
  const parts: string[] = [];
  let seen = 0;
  let settled = false;
  await new Promise<void>((resolve, reject) => {
    const stream = zipEntryStream(entry);
    stream
      .on("data", (chunk) => {
        if (settled || !(chunk instanceof Uint8Array)) return;
        seen += chunk.byteLength;
        if (seen > maxBytes) {
          settled = true;
          stream.pause();
          reject(new ZipEntryTooLargeError(seen));
          return;
        }
        parts.push(decoder.decode(chunk, { stream: true }));
      })
      .on("error", (err) => {
        if (settled) return;
        settled = true;
        reject(err instanceof Error ? err : new Error(String(err)));
      })
      .on("end", () => {
        if (settled) return;
        settled = true;
        parts.push(decoder.decode());
        resolve();
      })
      .resume();
  });
  return { text: parts.join(""), byteLength: seen };
}

export async function loadPluginFromZip(
  bytes: Uint8Array | ArrayBuffer,
  name: string,
  trustRoot?: Readonly<Record<string, readonly PinnedPublisherKey[]>>,
): Promise<{ package: ParsedPluginPackage } | { errors: string[] }> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch (err) {
    return { errors: [`“${name}” is not a readable zip file: ${err instanceof Error ? err.message : String(err)}`] };
  }
  const entryCount = Object.keys(zip.files).length;
  if (entryCount > MAX_PLUGIN_ZIP_ENTRIES) {
    return {
      errors: [`“${name}” has too many zip entries (${entryCount} — the limit is ${MAX_PLUGIN_ZIP_ENTRIES} entries).`],
    };
  }
  const files = new Map<string, string>();
  let totalBytes = 0;
  for (const [path, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    if (isUnsafeZipEntryPath(path)) {
      return {
        errors: [
          `“${name}” has an unsafe zip entry path “${path}” — entries must stay inside the plugin folder (no “..”, no absolute path, no backslashes).`,
        ],
      };
    }
    // Text files only: the manifest, code and docs. Binaries (screenshots)
    // travel in the zip but are not read by this groundwork.
    if (!/\.(json|js|mjs|ts|md|txt)$/i.test(path)) continue;
    // Bounded read (Bug #7 remainder): the old code awaited
    // `entry.async("string")` — full decompression into one string — and
    // only then compared against the cap, so a zip bomb (kilobytes
    // compressed, tens of megabytes uncompressed) OOM'd the app before
    // the check ever ran, and a corrupt entry threw out of the loader
    // with no try/catch. Two layers now: the declared uncompressed size
    // from the central directory refuses a classic bomb before any
    // inflate work, and the entry is then streamed with a hard byte cap,
    // so a header that lies about its size still cannot grow memory
    // past the cap.
    const budget = Math.min(MAX_PLUGIN_ZIP_ENTRY_BYTES, MAX_PLUGIN_ZIP_TOTAL_BYTES - totalBytes);
    const declaredSize = declaredUncompressedSize(entry);
    if (declaredSize !== undefined && declaredSize > budget) {
      if (declaredSize > MAX_PLUGIN_ZIP_ENTRY_BYTES) {
        return {
          errors: [
            `“${name}” entry “${path}” is too large (${declaredSize} bytes — the limit is ${MAX_PLUGIN_ZIP_ENTRY_BYTES} bytes per entry).`,
          ],
        };
      }
      return {
        errors: [
          `“${name}” is too large in total (${totalBytes + declaredSize} bytes of text — the limit is ${MAX_PLUGIN_ZIP_TOTAL_BYTES} bytes).`,
        ],
      };
    }
    let text: string;
    let byteLength: number;
    try {
      ({ text, byteLength } = await readZipEntryTextBounded(entry, budget));
    } catch (err) {
      if (err instanceof ZipEntryTooLargeError) {
        if (budget === MAX_PLUGIN_ZIP_ENTRY_BYTES) {
          return {
            errors: [
              `“${name}” entry “${path}” is too large (${err.bytesSeen} bytes — the limit is ${MAX_PLUGIN_ZIP_ENTRY_BYTES} bytes per entry).`,
            ],
          };
        }
        return {
          errors: [
            `“${name}” is too large in total (${totalBytes + err.bytesSeen} bytes of text — the limit is ${MAX_PLUGIN_ZIP_TOTAL_BYTES} bytes).`,
          ],
        };
      }
      return {
        errors: [`“${name}” entry “${path}” could not be read: ${err instanceof Error ? err.message : String(err)}`],
      };
    }
    totalBytes += byteLength;
    if (totalBytes > MAX_PLUGIN_ZIP_TOTAL_BYTES) {
      return {
        errors: [
          `“${name}” is too large in total (${totalBytes} bytes of text — the limit is ${MAX_PLUGIN_ZIP_TOTAL_BYTES} bytes).`,
        ],
      };
    }
    files.set(path, text);
  }
  return parsePluginPackage(files, trustRoot);
}

/** Load a plugin from a folder's files (folder picked by the user). */
export function loadPluginFromFiles(
  files: ReadonlyMap<string, string>,
  name: string,
): { package: ParsedPluginPackage } | { errors: string[] } {
  void name;
  return parsePluginPackage(files);
}

/**
 * Install a parsed package. Plugins install DISABLED by default — nothing
 * runs until the review step enables it. A duplicate id is rejected.
 */
export function installPlugin(
  parsed: ParsedPluginPackage,
  existingIds: readonly string[],
  source: PluginRecord["source"],
): { record: PluginRecord } | { errors: string[] } {
  if (existingIds.includes(parsed.manifest.id)) {
    return { errors: [`Plugin “${parsed.manifest.id}” is already installed.`] };
  }
  // The entry source is persisted on the record (seq 598) so the
  // Isolation frame can relaunch after a restart; over the cap it is
  // dropped (the plugin still installs — see persistedEntrySource).
  const entrySource = persistedEntrySource(parsed.entrySource);
  return {
    record: {
      manifest: parsed.manifest,
      analyses: parsed.analyses,
      status: "disabled",
      installedAt: new Date().toISOString(),
      grantedPermissions: [],
      source,
      ...(entrySource !== undefined ? { entrySource } : {}),
      ...(parsed.attested && parsed.entrySha256 !== undefined ? { entrySha256: parsed.entrySha256 } : {}),
    },
  };
}

/** Re-verify an installed record's publisher attestation from the
 *  record itself (seq 755): rebuilds the signed payload from the
 *  record's manifest + analyses + stored entry hash, so a swapped
 *  manifest, analyses, or entry source in storage fails loud at
 *  enable / rehydrate / launch instead of running tampered code.
 *  Unsigned records (third-party, no attestation) pass with
 *  `attested: false` — unchanged behaviour. Exported for
 *  isolation.ts's launch check. */
export function verifyInstalledAttestation(
  record: PluginRecord,
  trustRoot?: Readonly<Record<string, readonly PinnedPublisherKey[]>>,
): { ok: true; attested: boolean } | { ok: false; reason: string } {
  return verifyRecordAttestation(
    record.manifest,
    record.analyses,
    record.entrySource,
    record.entrySha256,
    trustRoot,
  );
}

/** Start the enable review: "disabled" → "pending-review". Invalid
 *  transitions (already enabled, incompatible) are programmer errors and throw. */
export function requestEnable(record: PluginRecord): PluginRecord {
  if (record.status === "enabled") throw new Error(`Plugin “${record.manifest.id}” is already enabled.`);
  if (record.status === "incompatible")
    throw new Error(
      record.incompatibility ?? `Plugin “${record.manifest.id}” is incompatible with this Titer and cannot be enabled.`,
    );
  if (record.status === "pending-review") return record;
  return { ...record, status: "pending-review" };
}

/**
 * Finish the enable review: the user has seen the plain-language
 * permission lines and granted a subset. Grants outside the manifest's
 * declared permissions are rejected (a grant cannot smuggle in a
 * capability the manifest never declared). A silent zero-grant enable
 * is refused too (2.0.17 L1) — the review step lets the user tick
 * nothing, and a plugin enabled with nothing then fails its first
 * capability call, which used to read as a network error — unless the
 * caller passes `{ allowZeroGrants: true }`, which the review UI sets
 * only after the user confirms the zero-grant warning (review.ts).
 * A plugin that declares no permissions has no grant to refuse.
 * An incompatible plugin does not enable — it goes "incompatible"
 * with the clear message instead. On success the plugin's analyses
 * register (registry.ts).
 */
export function confirmEnable(
  record: PluginRecord,
  granted: readonly PluginPermission[],
  appVersion: string,
  opts: { allowZeroGrants?: boolean; trustRoot?: Readonly<Record<string, readonly PinnedPublisherKey[]>> } = {},
): PluginRecord {
  if (record.status !== "pending-review")
    throw new Error(`Plugin “${record.manifest.id}” is not awaiting review — call requestEnable first.`);
  // Publisher attestation re-verification (seq 755): the record is
  // re-checked at enable, not trusted from install time — a manifest,
  // entry file, or analyses swapped in storage after install fails
  // here, before anything registers or runs.
  const attestation = verifyInstalledAttestation(record, opts.trustRoot);
  if (!attestation.ok) throw new Error(attestation.reason);
  const undeclared = granted.filter((p) => !record.manifest.permissions.includes(p));
  if (undeclared.length)
    throw new Error(
      `Cannot grant ${undeclared.join(", ")} — the plugin never declared ${undeclared.length > 1 ? "them" : "it"}.`,
    );
  if (granted.length === 0 && record.manifest.permissions.length > 0 && !opts.allowZeroGrants) {
    throw new Error(
      `Cannot enable “${record.manifest.name}” with no permissions — it declares ` +
        `${record.manifest.permissions.join(", ")}, and nothing was ticked. ` +
        `Tick at least one permission, or confirm explicitly that it should run with none.`,
    );
  }
  const incompatibility = pluginIncompatibility(record.manifest, appVersion);
  if (incompatibility) {
    return { ...record, status: "incompatible", incompatibility };
  }
  const registered = registerPluginAnalysesFromManifest(record.manifest.id, record.analyses);
  if ("errors" in registered)
    throw new Error(`Could not enable plugin “${record.manifest.id}”: ${registered.errors.join(" ")}`);
  // The installed version is recorded for the workflow dependency check
  // (registry.ts): a range is testable against live state from here on.
  setPluginVersion(record.manifest.id, record.manifest.version);
  // The grants are live from here on: the interceptor enforces them, not
  // any older session snapshot (Round 2 Issue 5, seq 469).
  setLiveGrantedPermissions(record.manifest.id, granted);
  return { ...record, status: "enabled", grantedPermissions: [...granted], incompatibility: undefined };
}

/** Disable a plugin: its analyses unregister at once, so they vanish from
 *  the registry (and from `resolveAnalysis`) immediately. The disable
 *  also tears the plugin's Isolation frame down and revokes its grants
 *  outright — a disabled plugin holds no permissions, so a later
 *  re-enable starts from the grants the user picks then, never from a
 *  stale session or a retained grant set (Round 2 Issue 5, seq 469). */
export function disablePlugin(record: PluginRecord): PluginRecord {
  unregisterPlugin(record.manifest.id);
  clearLiveGrantedPermissions(record.manifest.id);
  onPluginDisabled(record.manifest.id);
  return { ...record, status: "disabled", incompatibility: undefined, grantedPermissions: [] };
}

/**
 * Re-run the compatibility check after an app update. An incompatible
 * plugin disables with its message instead of crashing — and is never
 * auto-enabled again: a plugin that becomes compatible again returns to
 * "disabled" and waits for the user to re-enable it.
 */
export function recheckPluginCompatibility(record: PluginRecord, appVersion: string): PluginRecord {
  const incompatibility = pluginIncompatibility(record.manifest, appVersion);
  if (incompatibility) {
    if (record.status === "enabled" || record.status === "pending-review") {
      unregisterPlugin(record.manifest.id);
      // An incompatible plugin loses its frame and its grants with its
      // enabled state — same revocation as a disable (Round 2 Issue 5).
      clearLiveGrantedPermissions(record.manifest.id);
      onPluginDisabled(record.manifest.id);
    }
    return { ...record, status: "incompatible", incompatibility, grantedPermissions: [] };
  }
  if (record.status === "incompatible") {
    return { ...record, status: "disabled", incompatibility: undefined };
  }
  return record;
}

/**
 * Startup rehydration (seq 461): re-register the analyses of an
 * already-enabled plugin after an app restart. The install record
 * survived in storage, but the in-memory registry did not — without
 * this the plugin claims enabled while its analyses are unrunnable
 * (MCP lists nothing, runs fail "Unknown plugin analysis").
 * An incompatible plugin (the app updated past it) comes back
 * "incompatible", never auto-enabled; a plugin whose analyses cannot
 * register comes back "disabled" so the user can re-enable it.
 * Analyses already registered (e.g. by the code path) are left alone,
 * so rehydration is idempotent.
 */
export function rehydrateEnabledPlugin(record: PluginRecord, appVersion: string): PluginRecord {
  const checked = recheckPluginCompatibility(record, appVersion);
  if (checked.status !== "enabled") return checked;
  // Publisher attestation (seq 755): a stored record whose signature
  // no longer verifies (tampered storage, revoked key) rehydrates
  // DISABLED with the reason on the record — never silently enabled.
  const attestation = verifyInstalledAttestation(record);
  if (!attestation.ok) {
    return { ...record, status: "disabled", incompatibility: attestation.reason, grantedPermissions: [] };
  }
  const registered: string[] = [];
  for (const spec of record.analyses) {
    const id = pluginAnalysisId(record.manifest.id, spec.id);
    if (getPluginAnalysis(id)) continue;
    const result = registerPluginAnalysis(record.manifest.id, spec);
    if ("errors" in result) {
      for (const rid of registered) unregisterPluginAnalysis(rid);
      return { ...record, status: "disabled" };
    }
    registered.push(result.id);
  }
  setPluginVersion(record.manifest.id, record.manifest.version);
  // The rehydrated grants are live from here on (same as confirmEnable).
  setLiveGrantedPermissions(record.manifest.id, record.grantedPermissions);
  return record;
}

/** The review-step lines for a plugin: what it is, what it can do (plain
 *  language), and the disabled-by-default note. */
export function pluginReviewLines(record: PluginRecord): string[] {
  const lines = manifestReviewLines(record.manifest);
  lines.push(
    record.status === "disabled"
      ? "Installed disabled — nothing runs until you enable it."
      : `Status: ${record.status}.`,
  );
  if (record.grantedPermissions.length) {
    lines.push(`Previously granted: ${record.grantedPermissions.join(", ")}.`);
  }
  if (record.incompatibility) lines.push(record.incompatibility);
  return lines;
}
