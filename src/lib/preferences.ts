// Preferences (seq 225 remainder): the per-Mac settings Prism's
// Preferences dialog offers that Titer's dialog was missing — note font,
// default font, measurement units, title autocomplete, graph alerts, new
// graph defaults, P-value format, file locations, clipboard options, info
// auto-create, extended logging. One home per setting, the same pattern as
// the theme / decimal separator / print settings: a localStorage key, a
// load/save pair that never throws, and a changed event so the consumer
// re-reads at once. The Zoom reset lives in the zoom store (use-zoom.tsx);
// the print options (grid lines, column titles, header) live in
// print-settings.ts, with the print settings they belong to. Pure (no
// React): the note-font hook lives in note-font.ts so figure.ts and
// format.ts can import this module and stay pure.

import { preserveCorruptStoredValue } from "./stored";
import { telemetryCategoryOn, writeTelemetryCategoryFlag, TELEMETRY_USAGE_KEY } from "./telemetry-consent-state";

// ── Zoom Reset on Switch (L1) ────────────────────────────────────────────

/** Whether switching graphs/layouts resets the zoom to the fit, or keeps
 *  each sheet's zoom as the user left it. */
export const ZOOM_RESET_ON_SWITCH_KEY = "titer.zoom-reset-on-switch";

/** The event the Preferences dialog dispatches after changing the
 *  preference, so sheet views re-read it at once. */
export const ZOOM_RESET_ON_SWITCH_CHANGED_EVENT = "titer:zoom-reset-on-switch-changed";

/** Whether the zoom resets on a sheet switch — false (keep) when nothing
 *  (or nothing usable) is stored, so today's behaviour is unchanged until
 *  the user asks for the reset. Never throws. */
export function loadZoomResetOnSwitch(): boolean {
  try {
    return localStorage.getItem(ZOOM_RESET_ON_SWITCH_KEY) === "1";
  } catch {
    return false;
  }
}

/** Persist the preference and tell the sheet views to re-read it. */
export function saveZoomResetOnSwitch(on: boolean): void {
  try {
    localStorage.setItem(ZOOM_RESET_ON_SWITCH_KEY, on ? "1" : "0");
  } catch {
    // Not kept: the next launch keeps the zoom on a switch.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(ZOOM_RESET_ON_SWITCH_CHANGED_EVENT));
}

// ── Note Font (F16) ──────────────────────────────────────────────────────

/** The font an Info sheet and a floating note is set in. */
export type NoteFont = "system" | "arial" | "times" | "courier";

export const NOTE_FONT_KEY = "titer.note-font";

/** The event the Preferences dialog dispatches after changing the note
 *  font, so Info sheets and floating notes re-read it at once. */
export const NOTE_FONT_CHANGED_EVENT = "titer:note-font-changed";

/** The note font as a CSS family: the system UI font, or the chosen face. */
export function noteFontFamily(font: NoteFont): string {
  switch (font) {
    case "arial":
      return "Arial, Helvetica, sans-serif";
    case "times":
      return "'Times New Roman', Times, serif";
    case "courier":
      return "'Courier New', Courier, monospace";
    case "system":
    default:
      return "system-ui, -apple-system, sans-serif";
  }
}

/** The stored note font, or "system" when nothing (or nothing usable) is
 *  stored. Never throws. */
export function loadNoteFont(): NoteFont {
  try {
    const font = localStorage.getItem(NOTE_FONT_KEY);
    return font === "arial" || font === "times" || font === "courier" ? font : "system";
  } catch {
    return "system";
  }
}

/** Persist the note font and tell the notes to re-read it. */
export function saveNoteFont(font: NoteFont): void {
  try {
    localStorage.setItem(NOTE_FONT_KEY, font);
  } catch {
    // Not kept: the next launch uses the system font.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(NOTE_FONT_CHANGED_EVENT));
}

// ── Default Font (L3) ────────────────────────────────────────────────────

/** The font new graphs and figures are set in. */
export type DefaultFont = "arial" | "helvetica" | "times" | "courier";

export const DEFAULT_FONT_KEY = "titer.default-font";

/** The event the Preferences dialog dispatches after changing the default
 *  font, so figures re-read it at once. */
export const DEFAULT_FONT_CHANGED_EVENT = "titer:default-font-changed";

/** The default font as a CSS family. */
export function defaultFontFamily(font: DefaultFont): string {
  switch (font) {
    case "helvetica":
      return "Helvetica, Arial, sans-serif";
    case "times":
      return "'Times New Roman', Times, serif";
    case "courier":
      return "'Courier New', Courier, monospace";
    case "arial":
    default:
      return "Arial, Helvetica, sans-serif";
  }
}

/** The stored default font, or "arial" when nothing (or nothing usable) is
 *  stored. Never throws. */
export function loadDefaultFont(): DefaultFont {
  try {
    const font = localStorage.getItem(DEFAULT_FONT_KEY);
    return font === "helvetica" || font === "times" || font === "courier" ? font : "arial";
  } catch {
    return "arial";
  }
}

/** Persist the default font and tell the figures to re-read it. */
export function saveDefaultFont(font: DefaultFont): void {
  try {
    localStorage.setItem(DEFAULT_FONT_KEY, font);
  } catch {
    // Not kept: the next launch uses Arial.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(DEFAULT_FONT_CHANGED_EVENT));
}

// ── Measurement Units (L4) ───────────────────────────────────────────────

/** The unit figure sizes are shown in. */
export type MeasurementUnit = "in" | "cm";

export const MEASUREMENT_UNIT_KEY = "titer.measurement-unit";

/** The event the Preferences dialog dispatches after changing the unit, so
 *  size displays re-read it at once. */
export const MEASUREMENT_UNIT_CHANGED_EVENT = "titer:measurement-unit-changed";

/** The stored unit, or inches when nothing (or nothing usable) is stored.
 *  Never throws. */
export function loadMeasurementUnit(): MeasurementUnit {
  try {
    return localStorage.getItem(MEASUREMENT_UNIT_KEY) === "cm" ? "cm" : "in";
  } catch {
    return "in";
  }
}

/** Persist the unit and tell the size displays to re-read it. */
export function saveMeasurementUnit(unit: MeasurementUnit): void {
  try {
    localStorage.setItem(MEASUREMENT_UNIT_KEY, unit);
  } catch {
    // Not kept: the next launch uses inches.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(MEASUREMENT_UNIT_CHANGED_EVENT));
}

/** An inches length as the number the size fields show in the preferred
 *  unit: 8.5 in shows as 8.5, or as 21.6 in cm. Pure. */
export function lengthInUnit(inches: number, unit: MeasurementUnit): number {
  return unit === "cm" ? Math.round(inches * 2.54 * 10) / 10 : inches;
}

/** A size-field number back to inches: the cm value divided by 2.54, or
 *  the inches value unchanged. Pure. */
export function lengthToInches(value: number, unit: MeasurementUnit): number {
  return unit === "cm" ? value / 2.54 : value;
}

// ── Autocomplete Titles (L5) ─────────────────────────────────────────────

/** Whether a new graph's title is suggested from its source table. */
export const AUTOCOMPLETE_TITLES_KEY = "titer.autocomplete-titles";

/** The event the Preferences dialog dispatches after changing the
 *  preference, so graph creation re-reads it at once. */
export const AUTOCOMPLETE_TITLES_CHANGED_EVENT = "titer:autocomplete-titles-changed";

/** Whether title autocomplete is on — true when nothing (or nothing
 *  usable) is stored. Never throws. */
export function loadAutocompleteTitles(): boolean {
  try {
    return localStorage.getItem(AUTOCOMPLETE_TITLES_KEY) !== "0";
  } catch {
    return true;
  }
}

/** Persist the preference and tell graph creation to re-read it. */
export function saveAutocompleteTitles(on: boolean): void {
  try {
    localStorage.setItem(AUTOCOMPLETE_TITLES_KEY, on ? "1" : "0");
  } catch {
    // Not kept: the next launch autocompletes titles.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AUTOCOMPLETE_TITLES_CHANGED_EVENT));
}

/** The sheet title a typed prefix completes to: the first existing title
 *  that starts with the prefix (case-insensitive), once the user has typed
 *  a few characters — Prism's sheet-title autocomplete. Null when the
 *  prefix is too short, matches nothing, or already is a title. Pure. */
export function suggestSheetTitle(prefix: string, titles: readonly string[]): string | null {
  const typed = prefix.trim();
  if (typed.length < 2) return null;
  const lower = typed.toLowerCase();
  for (const title of titles) {
    const t = title.trim();
    if (t && t.toLowerCase().startsWith(lower) && t.toLowerCase() !== lower) return t;
  }
  return null;
}

// ── Graph Alerts (L6) ────────────────────────────────────────────────────

/** Whether a graph warns when it has nothing to draw. */
export const GRAPH_ALERTS_KEY = "titer.graph-alerts";

/** The event the Preferences dialog dispatches after changing the
 *  preference, so graphs re-read it at once. */
export const GRAPH_ALERTS_CHANGED_EVENT = "titer:graph-alerts-changed";

/** Whether graph alerts are on — true when nothing (or nothing usable) is
 *  stored. Never throws. */
export function loadGraphAlerts(): boolean {
  try {
    return localStorage.getItem(GRAPH_ALERTS_KEY) !== "0";
  } catch {
    return true;
  }
}

/** Persist the preference and tell the graphs to re-read it. */
export function saveGraphAlerts(on: boolean): void {
  try {
    localStorage.setItem(GRAPH_ALERTS_KEY, on ? "1" : "0");
  } catch {
    // Not kept: the next launch warns.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(GRAPH_ALERTS_CHANGED_EVENT));
}

// ── Automatic Update Check ───────────────────────────────────────────────

/** The localStorage key for the automatic (launch) update check. */
export const AUTO_UPDATE_CHECK_KEY = "titer.auto-update-check";

/** Whether Titer checks for updates on its own at launch — true when
 *  nothing (or nothing usable) is stored, so today's behaviour is
 *  unchanged until the user opts out. A manual Check for Updates… is
 *  never blocked by this. Never throws. */
export function loadAutoUpdateCheck(): boolean {
  try {
    return localStorage.getItem(AUTO_UPDATE_CHECK_KEY) !== "0";
  } catch {
    return true;
  }
}

/** Persist the preference. No change event (seq 700): the only reader is
 *  the launch check, which reads the preference directly
 *  (src/updates.ts), so a dispatched event had no listener. */
export function saveAutoUpdateCheck(on: boolean): void {
  try {
    localStorage.setItem(AUTO_UPDATE_CHECK_KEY, on ? "1" : "0");
  } catch {
    // Not kept: the next launch still checks automatically.
  }
}

// ── New Graph Defaults (L11) ─────────────────────────────────────────────

/** What a new graph starts with: points shown, the error-bar style, and
 *  the color scheme — the palette name, or "" for the graph kind's own
 *  palette (a kind that names one keeps it; the scheme applies where the
 *  kind names none) — plus the symbol, line, error-bar, axis and
 *  axis-title style a new graph takes (Prism's New Graphs tab: "defaults
 *  for axes, error bars, symbols and lines, color schemes, graph and data
 *  table fonts, graph axis title locations"). Every style field's default
 *  is today's hard default in `DEFAULT_GRAPH_OPTIONS` (store/types.ts),
 *  so a new graph looks exactly as before until the user changes one. The
 *  graph font's *family* already follows the default-font preference (L3,
 *  `defaultFontFamily(loadDefaultFont())` in plot-helpers); `fontSize` here
 *  is its size. */
export interface NewGraphDefaults {
  showPoints: boolean;
  /** "sem" (the usual default) or "none" (no error bars). */
  error: "sem" | "none";
  /** The preferred color scheme (a palette name), or "" for the kind's. */
  colorScheme: string;
  /** A symbol's size in px (a graph's `pointSize`). */
  pointSize: number;
  /** A symbol's shape (a graph's `pointShape`). */
  pointShape: "circle" | "square" | "diamond" | "triangle-up" | "triangle-down";
  /** A connecting line's width in px (a graph's `lineWidth`). */
  lineWidth: number;
  /** A connecting line's dash (a graph's `lineDash`). */
  lineDash: "solid" | "dash" | "dot" | "dashdot";
  /** An error bar's width in px (a graph's `errorWidth`). */
  errorWidth: number;
  /** An error bar's cap length in px (a graph's `errorCaps`). */
  errorCaps: number;
  /** Which way error bars extend (a graph's `errorDirection`). */
  errorDirection: "both" | "above";
  /** An axis line's width in px (a graph's `axisWidth`). */
  axisWidth: number;
  /** The X grid lines (a graph's `gridX`). */
  gridX: "none" | "major" | "major-minor";
  /** The Y grid lines (a graph's `gridY`). */
  gridY: "none" | "major" | "major-minor";
  /** Which way ticks point (a graph's `tickDirection`). */
  tickDirection: "outside" | "inside" | "none";
  /** A tick's length in px (a graph's `tickLength`). */
  tickLength: number;
  /** The X axis title's standoff in px (a graph's `xTitleGap`). */
  xTitleGap: number;
  /** The Y axis title's standoff in px (a graph's `yTitleGap`). */
  yTitleGap: number;
  /** The graph text's size in px (a graph's `fontSize`). */
  fontSize: number;
}

export const DEFAULT_NEW_GRAPH_DEFAULTS: NewGraphDefaults = {
  showPoints: false,
  error: "sem",
  colorScheme: "",
  pointSize: 7,
  pointShape: "circle",
  lineWidth: 2,
  lineDash: "solid",
  errorWidth: 1.5,
  errorCaps: 6,
  errorDirection: "both",
  axisWidth: 1,
  gridX: "none",
  gridY: "none",
  tickDirection: "outside",
  tickLength: 5,
  xTitleGap: 12,
  yTitleGap: 2,
  fontSize: 13,
};

/** The clamps for the numeric defaults — the same ranges as `GRAPH_LIMITS`
 *  (store/types.ts), repeated here so this module stays import-light
 *  (format.ts imports it and must stay pure). A pin keeps the two in step. */
const NEW_GRAPH_DEFAULT_LIMITS: Record<string, { min: number; max: number }> = {
  pointSize: { min: 1, max: 20 },
  lineWidth: { min: 0.5, max: 6 },
  errorWidth: { min: 0.5, max: 6 },
  errorCaps: { min: 0, max: 20 },
  axisWidth: { min: 0.5, max: 6 },
  tickLength: { min: 0, max: 20 },
  xTitleGap: { min: 0, max: 40 },
  yTitleGap: { min: 0, max: 40 },
  fontSize: { min: 8, max: 28 },
};

/** `n` brought within `limits`, or the fallback when it is not a finite number. */
function clampedDefault(n: unknown, limits: { min: number; max: number }, fallback: number): number {
  return typeof n === "number" && Number.isFinite(n) ? Math.min(limits.max, Math.max(limits.min, n)) : fallback;
}

/** `v` when it is one of `list`, else the fallback. */
function oneOfDefault<T extends string>(v: unknown, list: readonly T[], fallback: T): T {
  return typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : fallback;
}

export const NEW_GRAPH_DEFAULTS_KEY = "titer.new-graph-defaults";

/** The event the Preferences dialog dispatches after changing the
 *  defaults, so graph creation re-reads them at once. */
export const NEW_GRAPH_DEFAULTS_CHANGED_EVENT = "titer:new-graph-defaults-changed";

/** The stored new-graph defaults, or the usual defaults when nothing (or
 *  nothing usable) is stored. Never throws. */
export function loadNewGraphDefaults(): NewGraphDefaults {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(NEW_GRAPH_DEFAULTS_KEY);
    if (raw === null) return DEFAULT_NEW_GRAPH_DEFAULTS;
    const saved = JSON.parse(raw) as Partial<NewGraphDefaults> | null;
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
      preserveCorruptStoredValue(NEW_GRAPH_DEFAULTS_KEY, raw);
      return DEFAULT_NEW_GRAPH_DEFAULTS;
    }
    const d = DEFAULT_NEW_GRAPH_DEFAULTS;
    const L = NEW_GRAPH_DEFAULT_LIMITS;
    return {
      showPoints: saved.showPoints === true,
      error: saved.error === "none" ? "none" : "sem",
      colorScheme: typeof saved.colorScheme === "string" ? saved.colorScheme : "",
      pointSize: clampedDefault(saved.pointSize, L.pointSize, d.pointSize),
      pointShape: oneOfDefault(saved.pointShape, ["circle", "square", "diamond", "triangle-up", "triangle-down"], d.pointShape),
      lineWidth: clampedDefault(saved.lineWidth, L.lineWidth, d.lineWidth),
      lineDash: oneOfDefault(saved.lineDash, ["solid", "dash", "dot", "dashdot"], d.lineDash),
      errorWidth: clampedDefault(saved.errorWidth, L.errorWidth, d.errorWidth),
      errorCaps: clampedDefault(saved.errorCaps, L.errorCaps, d.errorCaps),
      errorDirection: oneOfDefault(saved.errorDirection, ["both", "above"], d.errorDirection),
      axisWidth: clampedDefault(saved.axisWidth, L.axisWidth, d.axisWidth),
      gridX: oneOfDefault(saved.gridX, ["none", "major", "major-minor"], d.gridX),
      gridY: oneOfDefault(saved.gridY, ["none", "major", "major-minor"], d.gridY),
      tickDirection: oneOfDefault(saved.tickDirection, ["outside", "inside", "none"], d.tickDirection),
      tickLength: clampedDefault(saved.tickLength, L.tickLength, d.tickLength),
      xTitleGap: clampedDefault(saved.xTitleGap, L.xTitleGap, d.xTitleGap),
      yTitleGap: clampedDefault(saved.yTitleGap, L.yTitleGap, d.yTitleGap),
      fontSize: clampedDefault(saved.fontSize, L.fontSize, d.fontSize),
    };
  } catch {
    if (raw !== null) preserveCorruptStoredValue(NEW_GRAPH_DEFAULTS_KEY, raw);
    return DEFAULT_NEW_GRAPH_DEFAULTS;
  }
}

/** Persist the defaults and tell graph creation to re-read them. */
export function saveNewGraphDefaults(defaults: NewGraphDefaults): void {
  try {
    localStorage.setItem(NEW_GRAPH_DEFAULTS_KEY, JSON.stringify(defaults));
  } catch {
    // Not kept: the next graph uses the usual defaults.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(NEW_GRAPH_DEFAULTS_CHANGED_EVENT));
}

// ── P-value Format (L12) ─────────────────────────────────────────────────

/** How a small P value is written: below the threshold it shows as "<". */
export type PValueFormat = "p<0.0001" | "p<0.001" | "exact";

export const P_VALUE_FORMAT_KEY = "titer.p-value-format";

/** The event the Preferences dialog dispatches after changing the format,
 *  so results re-read it at once. */
export const P_VALUE_FORMAT_CHANGED_EVENT = "titer:p-value-format-changed";

/** The stored P-value format, or "p<0.0001" when nothing (or nothing
 *  usable) is stored. Never throws. */
export function loadPValueFormat(): PValueFormat {
  try {
    const format = localStorage.getItem(P_VALUE_FORMAT_KEY);
    return format === "p<0.001" || format === "exact" ? format : "p<0.0001";
  } catch {
    return "p<0.0001";
  }
}

/** Persist the format and tell the results to re-read it. */
export function savePValueFormat(format: PValueFormat): void {
  try {
    localStorage.setItem(P_VALUE_FORMAT_KEY, format);
  } catch {
    // Not kept: the next launch uses "<0.0001".
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(P_VALUE_FORMAT_CHANGED_EVENT));
}

/** The threshold below which a P value shows as "<" — 0 for exact. */
export function pValueThreshold(format: PValueFormat = loadPValueFormat()): number {
  return format === "exact" ? 0 : format === "p<0.001" ? 0.001 : 0.0001;
}

// ── P-value Decimal Places (L12) ─────────────────────────────────────────

/** How many decimal places an exact P value is written with. */
export const P_VALUE_DIGITS_KEY = "titer.p-value-digits";

/** The event the Preferences dialog dispatches after changing the digits,
 *  so results re-read them at once. */
export const P_VALUE_DIGITS_CHANGED_EVENT = "titer:p-value-digits-changed";

/** The stored digits, or 4 when nothing (or nothing usable) is stored.
 *  Clamped to 0–6; never throws. */
export function loadPValueDigits(): number {
  try {
    const raw = localStorage.getItem(P_VALUE_DIGITS_KEY);
    // No stored value is the default 4 — Number(null) is 0, which would
    // read as "0 places" instead.
    const digits = raw === null || raw.trim() === "" ? NaN : Number(raw);
    return Number.isInteger(digits) && digits >= 0 && digits <= 6 ? digits : 4;
  } catch {
    return 4;
  }
}

/** Persist the digits and tell the results to re-read them. */
export function savePValueDigits(digits: number): void {
  try {
    localStorage.setItem(P_VALUE_DIGITS_KEY, String(Math.min(6, Math.max(0, Math.round(digits)))));
  } catch {
    // Not kept: the next launch uses 4 places.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(P_VALUE_DIGITS_CHANGED_EVENT));
}

// ── File Locations (L14) ─────────────────────────────────────────────────

/** The default folders new projects are saved in, data is imported from,
 *  and exports go to. */
export interface DefaultLocations {
  projectsFolder: string;
  importsFolder: string;
  exportsFolder: string;
}

export const DEFAULT_LOCATIONS: DefaultLocations = { projectsFolder: "", importsFolder: "", exportsFolder: "" };

export const DEFAULT_LOCATIONS_KEY = "titer.default-locations";

/** The event the Preferences dialog dispatches after changing the folders,
 *  so save dialogs re-read them at once. */
export const DEFAULT_LOCATIONS_CHANGED_EVENT = "titer:default-locations-changed";

/** The stored folders, or empty (the OS default) when nothing is stored.
 *  Never throws. */
export function loadDefaultLocations(): DefaultLocations {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(DEFAULT_LOCATIONS_KEY);
    if (raw === null) return DEFAULT_LOCATIONS;
    const saved = JSON.parse(raw) as Partial<DefaultLocations> | null;
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
      preserveCorruptStoredValue(DEFAULT_LOCATIONS_KEY, raw);
      return DEFAULT_LOCATIONS;
    }
    return {
      projectsFolder: typeof saved.projectsFolder === "string" ? saved.projectsFolder : "",
      importsFolder: typeof saved.importsFolder === "string" ? saved.importsFolder : "",
      exportsFolder: typeof saved.exportsFolder === "string" ? saved.exportsFolder : "",
    };
  } catch {
    if (raw !== null) preserveCorruptStoredValue(DEFAULT_LOCATIONS_KEY, raw);
    return DEFAULT_LOCATIONS;
  }
}

/** Persist the folders and tell the save dialogs to re-read them. */
export function saveDefaultLocations(locations: DefaultLocations): void {
  try {
    localStorage.setItem(DEFAULT_LOCATIONS_KEY, JSON.stringify(locations));
  } catch {
    // Not kept: the next save uses the OS default.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(DEFAULT_LOCATIONS_CHANGED_EVENT));
}

/** A save dialog's starting folder: the preferred folder when one is set,
 *  else the caller's fallback. */
export function defaultSaveFolder(kind: "projects" | "imports" | "exports", fallback: string): string {
  const locations = loadDefaultLocations();
  const folder =
    kind === "projects" ? locations.projectsFolder : kind === "imports" ? locations.importsFolder : locations.exportsFolder;
  return folder.trim() ? folder.trim() : fallback;
}

// ── Clipboard Options (L10) ──────────────────────────────────────────────

/** What a table copy includes: the column titles above the copied cells,
 *  and the row titles beside them. */
export interface ClipboardOptions {
  includeColumnTitles: boolean;
  includeRowTitles: boolean;
  missingValue?: string;
  shownDigits?: boolean;
  includeBackgroundColors?: boolean;
}

export const DEFAULT_CLIPBOARD_OPTIONS: ClipboardOptions = {
  includeColumnTitles: false,
  includeRowTitles: false,
};

export const CLIPBOARD_OPTIONS_KEY = "titer.clipboard-options";

/** The event the Preferences dialog dispatches after changing the options,
 *  so the grid re-reads them at once. */
export const CLIPBOARD_OPTIONS_CHANGED_EVENT = "titer:clipboard-options-changed";

/** The stored clipboard options, or the current copy shape (neither title)
 *  when nothing (or nothing usable) is stored. Never throws. */
export function loadClipboardOptions(): ClipboardOptions {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(CLIPBOARD_OPTIONS_KEY);
    if (raw === null) return DEFAULT_CLIPBOARD_OPTIONS;
    const saved = JSON.parse(raw) as Partial<ClipboardOptions> | null;
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
      preserveCorruptStoredValue(CLIPBOARD_OPTIONS_KEY, raw);
      return DEFAULT_CLIPBOARD_OPTIONS;
    }
    return {
      includeColumnTitles: saved.includeColumnTitles === true,
      includeRowTitles: saved.includeRowTitles === true,
      ...(typeof saved.missingValue === "string" && saved.missingValue ? { missingValue: saved.missingValue } : {}),
      ...(saved.shownDigits === true ? { shownDigits: true } : {}),
      ...(saved.includeBackgroundColors === true ? { includeBackgroundColors: true } : {}),
    };
  } catch {
    if (raw !== null) preserveCorruptStoredValue(CLIPBOARD_OPTIONS_KEY, raw);
    return DEFAULT_CLIPBOARD_OPTIONS;
  }
}

/** Persist the options and tell the grid to re-read them. */
export function saveClipboardOptions(options: ClipboardOptions): void {
  try {
    localStorage.setItem(CLIPBOARD_OPTIONS_KEY, JSON.stringify(options));
  } catch {
    // Not kept: the next copy takes neither title.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CLIPBOARD_OPTIONS_CHANGED_EVENT));
}

// ── Info Auto-create (L13) ───────────────────────────────────────────────

/** Whether a new data table gets a linked Info sheet with it. Prism does;
 *  Titer's tables start bare, so this is off until the user asks for it. */
export const AUTO_CREATE_INFO_KEY = "titer.auto-create-info";

/** The event the Preferences dialog dispatches after changing the
 *  preference, so table creation re-reads it at once. */
export const AUTO_CREATE_INFO_CHANGED_EVENT = "titer:auto-create-info-changed";

/** Whether new tables get an Info sheet — false when nothing (or nothing
 *  usable) is stored. Never throws. */
export function loadAutoCreateInfo(): boolean {
  try {
    return localStorage.getItem(AUTO_CREATE_INFO_KEY) === "1";
  } catch {
    return false;
  }
}

/** Persist the preference and tell table creation to re-read it. */
export function saveAutoCreateInfo(on: boolean): void {
  try {
    localStorage.setItem(AUTO_CREATE_INFO_KEY, on ? "1" : "0");
  } catch {
    // Not kept: the next table starts bare.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AUTO_CREATE_INFO_CHANGED_EVENT));
}

// ── Extended Log File (L16) ──────────────────────────────────────────────

/** Whether the local log file also records the extended detail (user
 *  agent, full location) — local-only, never sent with error reports
 *  (#144). */
export const EXTENDED_LOG_KEY = "titer.extended-log";

/** The event the Preferences dialog dispatches after changing the
 *  preference, so error capture re-reads it at once. */
export const EXTENDED_LOG_CHANGED_EVENT = "titer:extended-log-changed";

/** Whether the extended log is on — false when nothing (or nothing usable)
 *  is stored. Never throws. */
export function loadExtendedLog(): boolean {
  try {
    return localStorage.getItem(EXTENDED_LOG_KEY) === "1";
  } catch {
    return false;
  }
}

/** Persist the preference and tell error capture to re-read it. */
export function saveExtendedLog(on: boolean): void {
  try {
    localStorage.setItem(EXTENDED_LOG_KEY, on ? "1" : "0");
  } catch {
    // Not kept: the next error logs the minimum.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EXTENDED_LOG_CHANGED_EVENT));
}

// ── Anonymous Usage Telemetry (Plane 10, Lane B) ─────────────────────────

/** The localStorage key for the anonymous usage-telemetry choice
 *  (single-sourced in telemetry-consent-state.ts). Default ON for a
 *  never-asked install since Dec 22 2026; an explicit "0" — including
 *  a decline under the old opt-in ask — stays off forever. The
 *  collector itself lives in telemetry-usage.ts; the Preferences
 *  toggles call `setTelemetryConsent` (telemetry-consent.ts), which
 *  also discards the queued counters when consent turns off. */
export { TELEMETRY_USAGE_KEY };

/** The event the Preferences dialog dispatches after changing the
 *  consent, so any live reader re-reads it at once. */
export const TELEMETRY_USAGE_CHANGED_EVENT = "titer:telemetry-usage-changed";

/** Whether anonymous usage telemetry is on, applying the shared
 *  tri-state resolution (explicit choice wins; unset defaults on
 *  only before the first-run notice was ever settled). Never throws. */
export function loadTelemetryUsage(): boolean {
  return telemetryCategoryOn("usage");
}

/** Persist the consent. Turning it off should go through
 *  `setUsageTelemetryConsent` (telemetry-usage.ts), which discards the
 *  accumulated counters at once; this setter only stores the flag.
 *  The write is verified; one that cannot be persisted is held as
 *  a session override, so turning OFF with a throwing store reads
 *  OFF this run instead of resolving back ON under the
 *  never-asked default (sweep 163). */
export function saveTelemetryUsage(on: boolean): void {
  writeTelemetryCategoryFlag("usage", on);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(TELEMETRY_USAGE_CHANGED_EVENT));
}
