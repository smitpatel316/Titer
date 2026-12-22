// Preference + update-status jobs for the MCP dispatcher (seq 964
// audit remainder): `titer_get_preferences`, `titer_set_preference`
// and `titer_update_status`, covering the agent-visible subset of the
// settings/update surface the capability-vs-tool audit found with no
// MCP tool. This does NOT close Preferences as a whole.
//
// Scope is deliberate: only the 11 scalar keys in MCP_PREFERENCES
// below (booleans, enums, the P-value digit count) are
// agent-writable. Telemetry consent is NOT here — consent is the
// user's to give in the dialog, never an agent's to flip. The rest
// of the Preferences dialog stays dialog-only for now and is named
// as open remainder in the audit note
// (qa/mcp-parity-audit-2026-12-22.md): autosave, theme,
// decimalSeparator, categoryAutocomplete, the FlowJo module toggle,
// feedback sharing and the print settings, plus the object settings
// (new-graph defaults, default folders, clipboard options) and the
// AI-provider / plugin-install surfaces. The update tool is
// read-only status — installing an update stays the user's click
// (Check for Updates → Update Now), never an agent action.
//
// The dispatcher is the authority: it validates the key and value
// against the same loaders/savers the Preferences dialog uses
// (src/lib/preferences.ts), so a set takes effect at once via the
// changed events those savers dispatch.
import type { McpJob } from "../native";
import { argsOf, jobErr } from "./mcp-job-helpers";
import {
  loadAutoCreateInfo,
  loadAutoUpdateCheck,
  loadAutocompleteTitles,
  loadDefaultFont,
  loadExtendedLog,
  loadGraphAlerts,
  loadMeasurementUnit,
  loadNoteFont,
  loadPValueDigits,
  loadPValueFormat,
  loadZoomResetOnSwitch,
  saveAutoCreateInfo,
  saveAutoUpdateCheck,
  saveAutocompleteTitles,
  saveDefaultFont,
  saveExtendedLog,
  saveGraphAlerts,
  saveMeasurementUnit,
  saveNoteFont,
  savePValueDigits,
  savePValueFormat,
  saveZoomResetOnSwitch,
  type DefaultFont,
  type MeasurementUnit,
  type NoteFont,
  type PValueFormat,
} from "../lib/preferences";
import {
  currentPlatform,
  decideUpdate,
  fetchChannelManifest,
  lastChannelFetchError,
  lastChannelManifestWasCached,
  latestManifestVersion,
  type ChannelManifest,
} from "../lib/channel";
import { getUpdateStatus } from "../lib/update-status";
import { appVersion } from "../native";

/** One agent-visible preference: how to read it, how to write it, and
 *  which values are legal. */
interface PreferenceSpec {
  load: () => unknown;
  save: (value: never) => void;
  /** Legal values, for the error message and the get listing. */
  values: string;
  valid: (value: unknown) => boolean;
}

const boolSpec = (load: () => boolean, save: (on: boolean) => void): PreferenceSpec => ({
  load,
  save: save as (value: never) => void,
  values: "true or false",
  valid: (v) => typeof v === "boolean",
});

const enumSpec = <T extends string>(
  load: () => T,
  save: (value: T) => void,
  options: readonly T[],
): PreferenceSpec => ({
  load,
  save: save as (value: never) => void,
  values: options.map((o) => `"${o}"`).join(", "),
  valid: (v) => typeof v === "string" && (options as readonly string[]).includes(v),
});

/** The scalar preferences an agent may read/write, by tool key. */
export const MCP_PREFERENCES: Record<string, PreferenceSpec> = {
  zoomResetOnSwitch: boolSpec(loadZoomResetOnSwitch, saveZoomResetOnSwitch),
  noteFont: enumSpec<NoteFont>(loadNoteFont, saveNoteFont, ["system", "arial", "times", "courier"]),
  defaultFont: enumSpec<DefaultFont>(loadDefaultFont, saveDefaultFont, ["arial", "helvetica", "times", "courier"]),
  measurementUnit: enumSpec<MeasurementUnit>(loadMeasurementUnit, saveMeasurementUnit, ["in", "cm"]),
  autocompleteTitles: boolSpec(loadAutocompleteTitles, saveAutocompleteTitles),
  graphAlerts: boolSpec(loadGraphAlerts, saveGraphAlerts),
  autoUpdateCheck: boolSpec(loadAutoUpdateCheck, saveAutoUpdateCheck),
  pValueFormat: enumSpec<PValueFormat>(loadPValueFormat, savePValueFormat, ["p<0.0001", "p<0.001", "exact"]),
  pValueDigits: {
    load: loadPValueDigits,
    save: savePValueDigits as (value: never) => void,
    values: "an integer from 0 to 6",
    valid: (v) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 6,
  },
  autoCreateInfo: boolSpec(loadAutoCreateInfo, saveAutoCreateInfo),
  extendedLog: boolSpec(loadExtendedLog, saveExtendedLog),
};

/** `titer_get_preferences`: every agent-visible preference + its value. */
export function executeGetPreferences(_job: McpJob): { result: Record<string, unknown> } {
  const preferences: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(MCP_PREFERENCES)) preferences[key] = spec.load();
  return { result: { preferences } };
}

/** `titer_set_preference`: set one preference by key; the result
 *  echoes the full preference set after the change. */
export function executeSetPreference(job: McpJob): { result: Record<string, unknown> } {
  const args = argsOf(job);
  const key = args.key;
  // Object.hasOwn, not a truthiness lookup: "toString" / "constructor"
  // / "__proto__" resolve through Object.prototype to inherited
  // members with no `valid`, and the check below would throw a
  // TypeError instead of naming the legal keys (sweep161).
  if (typeof key !== "string" || !Object.hasOwn(MCP_PREFERENCES, key)) {
    throw jobErr(
      job,
      `needs a preference key, one of: ${Object.keys(MCP_PREFERENCES).join(", ")}.`,
    );
  }
  const spec = MCP_PREFERENCES[key];
  if (!spec.valid(args.value)) {
    throw jobErr(job, `preference “${key}” takes ${spec.values}; got ${JSON.stringify(args.value) ?? "nothing"}.`);
  }
  spec.save(args.value as never);
  return executeGetPreferences(job);
}

/** The `titer_update_status` result for one gathered channel answer.
 *  Pure seam (pinned in tests/plane37/preferences-mcp.ts) so the
 *  stale-cache branch is testable without the channel or the native
 *  shell; `executeUpdateStatus` below only gathers the inputs.
 *
 *  A stale cached manifest is NOT a verdict (BUG-133, sweep161): the
 *  live fetch failed, so the result is state "unknown" with the fetch
 *  error as detail and `stale: true` — never quiet/optional/forced
 *  from old bytes, and no latest/update version an agent could act
 *  on. Only a live manifest earns a verdict. */
export function updateStatusResult(input: {
  currentVersion: string;
  manifest: ChannelManifest | null;
  fetchError: string | null;
  stale: boolean;
  platform: ReturnType<typeof currentPlatform>;
  downloading: string | null;
}): Record<string, unknown> {
  const { currentVersion: current, manifest, fetchError, stale, platform, downloading } = input;
  if (!manifest) {
    return {
      currentVersion: current,
      state: "unknown",
      detail: fetchError ?? "the update channel did not answer",
      downloading,
    };
  }
  if (stale) {
    return {
      currentVersion: current,
      state: "unknown",
      detail: fetchError
        ? `the update channel did not answer (${fetchError}); only a stale cached manifest is available, so there is no update verdict`
        : "only a stale cached manifest is available, so there is no update verdict",
      stale: true,
      downloading,
    };
  }
  const state = decideUpdate(current, manifest, platform === "macos", platform);
  return {
    currentVersion: current,
    latestVersion: latestManifestVersion(manifest, platform === "macos", platform),
    state: state.kind,
    ...(state.kind === "optional" || state.kind === "forced" ? { updateVersion: state.version } : {}),
    ...(state.kind === "disabled" ? { detail: state.message } : {}),
    downloading,
  };
}

/** `titer_update_status`: read-only — the running version, the
 *  channel's latest for this platform, and the update state
 *  (quiet/optional/forced/disabled, or unknown when the channel did
 *  not answer live). Never downloads or installs. */
export async function executeUpdateStatus(
  _job: McpJob,
): Promise<{ result: Record<string, unknown> }> {
  const current = await appVersion();
  const manifest = await fetchChannelManifest();
  return {
    result: updateStatusResult({
      currentVersion: current,
      manifest,
      fetchError: lastChannelFetchError(),
      stale: lastChannelManifestWasCached(),
      platform: currentPlatform(),
      downloading: getUpdateStatus(),
    }),
  };
}
