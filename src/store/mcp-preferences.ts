// Preference + update-status jobs for the MCP dispatcher (seq 964
// audit remainder): `titer_get_preferences`, `titer_set_preference`
// and `titer_update_status`, closing the settings/update surface the
// capability-vs-tool audit found with no MCP tool.
//
// Scope is deliberate: only the scalar Preferences-dialog settings
// (booleans, enums, the P-value digit count) are agent-writable.
// Telemetry consent is NOT here — consent is the user's to give in
// the dialog, never an agent's to flip. Object settings (new-graph
// defaults, default folders, clipboard options) and the AI-provider /
// plugin-install surfaces stay dialog-only for now and are named in
// the audit note (qa/mcp-parity-audit-2026-12-22.md); the update tool
// is read-only status — installing an update stays the user's click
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
    values: "an integer from 1 to 10",
    valid: (v) => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 10,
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
  if (typeof key !== "string" || !MCP_PREFERENCES[key]) {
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

/** `titer_update_status`: read-only — the running version, the
 *  channel's latest for this platform, and the update state
 *  (quiet/optional/forced/disabled). Never downloads or installs. */
export async function executeUpdateStatus(
  _job: McpJob,
): Promise<{ result: Record<string, unknown> }> {
  const current = await appVersion();
  const manifest = await fetchChannelManifest();
  if (!manifest) {
    return {
      result: {
        currentVersion: current,
        state: "unknown",
        detail: lastChannelFetchError() ?? "the update channel did not answer",
        downloading: getUpdateStatus(),
      },
    };
  }
  const platform = currentPlatform();
  const state = decideUpdate(current, manifest, platform === "macos", platform);
  return {
    result: {
      currentVersion: current,
      latestVersion: latestManifestVersion(manifest, platform === "macos", platform),
      state: state.kind,
      ...(state.kind === "optional" || state.kind === "forced" ? { updateVersion: state.version } : {}),
      ...(state.kind === "disabled" ? { detail: state.message } : {}),
      ...(lastChannelManifestWasCached() ? { stale: true } : {}),
      downloading: getUpdateStatus(),
    },
  };
}
