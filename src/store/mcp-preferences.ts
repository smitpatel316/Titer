// Preference + update-status jobs for the MCP dispatcher (seq 964
// audit remainder, completed Dec 22): `titer_get_preferences`,
// `titer_set_preference` and `titer_update_status`, covering the
// Preferences-dialog surface the capability-vs-tool audit found with
// no MCP tool — the scalar keys (autosave, theme, decimal separator,
// category autocomplete and the FlowJo module toggle included) and
// the object settings (print settings, new-graph defaults, default
// folders, clipboard options) as typed partial objects: a set names
// only the fields it changes, unknown fields and out-of-range values
// refuse by name, and the rest of the object is kept.
//
// Two deliberate exclusions. Telemetry consent is NOT here — consent
// is the user's to give in the dialog, never an agent's to flip.
// Feedback sharing is read here but not settable here: granting or
// revoking it rides `titer_set_feedback_sharing` in the opt-in
// feedback group, so the default-on settings group can never flip a
// sharing consent. The update tool is read-only status — installing
// an update stays the user's click (Check for Updates → Update Now),
// never an agent action.
//
// The dispatcher is the authority: it validates the key and value
// against the same loaders/savers the Preferences dialog uses
// (src/lib/preferences.ts), so a set takes effect at once via the
// changed events those savers dispatch.
import type { McpJob } from "../native";
import { argsOf, jobErr } from "./mcp-job-helpers";
import { isAutosaveEnabled, setAutosaveEnabled } from "../lib/autosave";
import { loadTheme, saveTheme, type Theme } from "../lib/theme";
import {
  loadDecimalSeparator,
  saveDecimalSeparator,
  type DecimalSeparator,
} from "../lib/decimal-format";
import { loadCategoryAutocomplete, saveCategoryAutocomplete } from "../lib/category-autocomplete";
import { isFlowEnabled, setFlowEnabled } from "../flow/feature-flag";
import {
  loadPrintSettings,
  savePrintSettings,
  type PrintSettings,
} from "../lib/print-settings";
import { PALETTES } from "../lib/palettes";
import {
  loadAutoCreateInfo,
  loadAutoUpdateCheck,
  loadAutocompleteTitles,
  loadClipboardOptions,
  loadDefaultLocations,
  loadNewGraphDefaults,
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
  saveClipboardOptions,
  saveDefaultLocations,
  saveNewGraphDefaults,
  saveDefaultFont,
  saveExtendedLog,
  saveGraphAlerts,
  saveMeasurementUnit,
  saveNoteFont,
  savePValueDigits,
  savePValueFormat,
  saveZoomResetOnSwitch,
  type ClipboardOptions,
  type DefaultFont,
  type DefaultLocations,
  type NewGraphDefaults,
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
import { appVersion, isNative, mcpFeedbackConsent } from "../native";

/** One agent-visible preference: how to read it, how to write it, and
 *  which values are legal. `refuse` names why a value is illegal, for
 *  the object schemas whose fields each carry their own rule. */
interface PreferenceSpec {
  load: () => unknown;
  save: (value: never) => void;
  /** Legal values, for the error message and the get listing. */
  values: string;
  valid: (value: unknown) => boolean;
  refuse?: (value: unknown) => string;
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

/** One field of an object preference: its rule and how the refusal
 *  describes it. */
interface FieldSpec {
  valid: (value: unknown) => boolean;
  describe: string;
}

const boolField: FieldSpec = { valid: (v) => typeof v === "boolean", describe: "true or false" };
const enumField = (options: readonly string[]): FieldSpec => ({
  valid: (v) => typeof v === "string" && options.includes(v),
  describe: options.map((o) => `"${o}"`).join(", "),
});
const rangeField = (min: number, max: number): FieldSpec => ({
  valid: (v) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max,
  describe: `a number from ${min} to ${max}`,
});
const stringField = (max: number): FieldSpec => ({
  valid: (v) => typeof v === "string" && v.length <= max && !v.includes("\0"),
  describe: `a string of at most ${max} characters`,
});

/** An object preference (print settings, new-graph defaults, …): the
 *  set value is a partial object naming only the fields to change.
 *  Unknown fields refuse by name — a typo must never read as a set
 *  that silently kept the old value — and each named field is
 *  checked against its own rule before anything is saved, so a
 *  refused set changes nothing. `merge` folds the partial over the
 *  current object (the clipboard/print optional fields clear when
 *  set false/empty, matching their loaders). */
function objectSpec<T extends object>(
  load: () => T,
  save: (value: T) => void,
  fields: Record<string, FieldSpec>,
  merge: (current: T, partial: Record<string, unknown>) => T = (current, partial) => ({
    ...current,
    ...partial,
  }),
): PreferenceSpec {
  const refuse = (value: unknown): string => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      return "an object naming the fields to change";
    for (const [field, fieldValue] of Object.entries(value)) {
      // Object.hasOwn, not a lookup: "__proto__" must refuse as an
      // unknown field, not resolve through the prototype.
      if (!Object.hasOwn(fields, field))
        return `known fields only (${Object.keys(fields).join(", ")}); "${field}" is not one`;
      if (!fields[field].valid(fieldValue))
        return `field "${field}" as ${fields[field].describe}; got ${JSON.stringify(fieldValue) ?? "nothing"}`;
    }
    return "";
  };
  return {
    load,
    save: ((partial: Record<string, unknown>) => save(merge(load(), partial))) as (
      value: never,
    ) => void,
    values: `an object with any of: ${Object.keys(fields).join(", ")}`,
    valid: (v) => refuse(v) === "",
    refuse,
  };
}

/** The preferences an agent may read/write, by tool key. */
export const MCP_PREFERENCES: Record<string, PreferenceSpec> = {
  autosave: boolSpec(isAutosaveEnabled, setAutosaveEnabled),
  zoomResetOnSwitch: boolSpec(loadZoomResetOnSwitch, saveZoomResetOnSwitch),
  theme: enumSpec<Theme>(loadTheme, saveTheme, ["system", "light", "dark"]),
  noteFont: enumSpec<NoteFont>(loadNoteFont, saveNoteFont, ["system", "arial", "times", "courier"]),
  defaultFont: enumSpec<DefaultFont>(loadDefaultFont, saveDefaultFont, ["arial", "helvetica", "times", "courier"]),
  measurementUnit: enumSpec<MeasurementUnit>(loadMeasurementUnit, saveMeasurementUnit, ["in", "cm"]),
  decimalSeparator: enumSpec<DecimalSeparator>(loadDecimalSeparator, saveDecimalSeparator, [".", ","]),
  categoryAutocomplete: boolSpec(loadCategoryAutocomplete, saveCategoryAutocomplete),
  autocompleteTitles: boolSpec(loadAutocompleteTitles, saveAutocompleteTitles),
  graphAlerts: boolSpec(loadGraphAlerts, saveGraphAlerts),
  flowJoModule: boolSpec(isFlowEnabled, setFlowEnabled),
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
  printSettings: objectSpec<PrintSettings>(
    loadPrintSettings,
    savePrintSettings,
    {
      paperSize: enumField(["letter", "a4"]),
      orientation: enumField(["portrait", "landscape"]),
      marginMm: rangeField(0, 25),
      scale: rangeField(0.5, 2),
      gridLines: boolField,
      columnTitles: boolField,
      headerText: stringField(500),
      headerFileName: boolField,
      headerDate: boolField,
      headerTime: boolField,
    },
    (current, partial) => {
      const next: PrintSettings = { ...current, ...(partial as Partial<PrintSettings>) };
      // The optional header flags are stored only when on (the
      // loader's shape): setting one false clears it, not stores it.
      for (const flag of ["headerFileName", "headerDate", "headerTime"] as const)
        if (next[flag] !== true) delete next[flag];
      return next;
    },
  ),
  newGraphDefaults: objectSpec<NewGraphDefaults>(loadNewGraphDefaults, saveNewGraphDefaults, {
    showPoints: boolField,
    error: enumField(["sem", "none"]),
    colorScheme: {
      valid: (v) => v === "" || (typeof v === "string" && PALETTES.some((palette) => palette.name === v)),
      describe: `"" (the graph kind's own palette) or a palette name (${PALETTES.map((palette) => palette.name).join(", ")})`,
    },
    pointSize: rangeField(1, 20),
    pointShape: enumField(["circle", "square", "diamond", "triangle-up", "triangle-down"]),
    lineWidth: rangeField(0.5, 6),
    lineDash: enumField(["solid", "dash", "dot", "dashdot"]),
    errorWidth: rangeField(0.5, 6),
    errorCaps: rangeField(0, 20),
    errorDirection: enumField(["both", "above"]),
    axisWidth: rangeField(0.5, 6),
    gridX: enumField(["none", "major", "major-minor"]),
    gridY: enumField(["none", "major", "major-minor"]),
    tickDirection: enumField(["outside", "inside", "none"]),
    tickLength: rangeField(0, 20),
    xTitleGap: rangeField(0, 40),
    yTitleGap: rangeField(0, 40),
    fontSize: rangeField(8, 28),
  }),
  defaultLocations: objectSpec<DefaultLocations>(loadDefaultLocations, saveDefaultLocations, {
    projectsFolder: stringField(4096),
    importsFolder: stringField(4096),
    exportsFolder: stringField(4096),
  }),
  clipboardOptions: objectSpec<ClipboardOptions>(
    loadClipboardOptions,
    saveClipboardOptions,
    {
      includeColumnTitles: boolField,
      includeRowTitles: boolField,
      missingValue: stringField(64),
      shownDigits: boolField,
      includeBackgroundColors: boolField,
    },
    (current, partial) => {
      const next: ClipboardOptions = { ...current, ...(partial as Partial<ClipboardOptions>) };
      // Stored only when set (the loader's shape): an empty
      // missing-value text or a false flag clears the option.
      if (!next.missingValue) delete next.missingValue;
      if (next.shownDigits !== true) delete next.shownDigits;
      if (next.includeBackgroundColors !== true) delete next.includeBackgroundColors;
      return next;
    },
  ),
};

/** `titer_get_preferences`: every agent-visible preference + its
 *  value. Feedback sharing rides along read-only (null when the user
 *  has not chosen yet, or outside the native shell); setting it is
 *  `titer_set_feedback_sharing` in the opt-in feedback group. */
export async function executeGetPreferences(
  _job: McpJob,
): Promise<{ result: Record<string, unknown> }> {
  const preferences: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(MCP_PREFERENCES)) preferences[key] = spec.load();
  preferences.feedbackSharing = isNative ? await mcpFeedbackConsent().catch(() => null) : null;
  return { result: { preferences } };
}

/** `titer_set_preference`: set one preference by key; the result
 *  echoes the full preference set after the change. */
export async function executeSetPreference(
  job: McpJob,
): Promise<{ result: Record<string, unknown> }> {
  const args = argsOf(job);
  const key = args.key;
  if (key === "feedbackSharing") {
    throw jobErr(
      job,
      "feedback sharing is not settable here — it is a sharing consent, set with titer_set_feedback_sharing (feedback group, opt-in) or in Settings → Preferences → Feedback.",
    );
  }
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
    const why = spec.refuse?.(args.value);
    throw jobErr(
      job,
      why
        ? `preference “${key}” takes ${why}.`
        : `preference “${key}” takes ${spec.values}; got ${JSON.stringify(args.value) ?? "nothing"}.`,
    );
  }
  spec.save(args.value as never);
  // Persistence read-back (CodeRabbit #517): the savers swallow
  // localStorage failures, so a set that did not stick must refuse
  // by name instead of reporting success with the old value. For an
  // object partial, every named field must read back as set.
  const readBack = spec.load() as Record<string, unknown> | unknown;
  const stuck =
    args.value && typeof args.value === "object" && !Array.isArray(args.value)
      ? Object.entries(args.value as Record<string, unknown>).every(
          ([field, v]) => {
            const got = (readBack as Record<string, unknown>)?.[field];
            // Optional fields clear on false/"" (loader shape):
            // absent after setting false/"" is the set sticking.
            return JSON.stringify(got) === JSON.stringify(v) || (got === undefined && (v === false || v === ""));
          },
        )
      : JSON.stringify(readBack) === JSON.stringify(args.value);
  if (!stuck)
    throw jobErr(
      job,
      `preference “${key}” could not be saved — the write did not stick (storage unavailable or full); the previous value is unchanged.`,
    );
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
