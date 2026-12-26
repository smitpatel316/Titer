// Reusable Graph Style Presets (.titer-style.json) & Lab Theme Packs (Roadmap G3-3).
//
// Pure, versioned JSON presets capturing appearance-only GraphOptions (aligned
// with UNIFY_SCALAR_KEYS from graph-unify.ts). Never copies data series, graph
// titles, axis ranges, reference lines, or per-point overrides. Rejects malformed
// or prototype-polluting JSON loudly.
import {
  DEFAULT_GRAPH_OPTIONS,
  GRAPH_CHOICES,
  GRAPH_LIMITS,
  type GraphOptions,
  type GraphPalette,
} from "../store/types";
import { UNIFY_SCALAR_KEYS } from "./graph-unify";
import { PALETTES } from "./palettes";

export const STYLE_PRESET_SCHEMA_VERSION = 1 as const;
const MAX_STRING_LEN = 200;
/** One series-name cap everywhere (sweep 175 B13): presets truncated
 *  series names at 200 while saved examples truncated at 120, so a
 *  round-trip silently shortened them. 120 is the saved-example cap. */
export const MAX_SERIES_NAME_CHARS = 120;
export const MAX_SERIES_COUNT = 200;
/** #RGB, #RGBA, #RRGGBB, or #RRGGBBAA only (sweep 175 B12): {3,8}
 *  also accepted invalid 5/7-digit hex. */
const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const MAX_JSON_BYTES = 256_000;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export interface GraphStylePreset {
  schemaVersion: typeof STYLE_PRESET_SCHEMA_VERSION;
  id: string;
  name: string;
  description?: string;
  options: Partial<GraphOptions>;
  palette?: GraphPalette;
  createdAt?: string;
  /** The graph type / series names a saved example came from (sweep 173
   *  C10): carried so importing a preset as a saved example restores
   *  them instead of silently falling back to a default type with no
   *  series. Absent in a plain style preset. */
  graphType?: string;
  series?: string[];
}

export type ParseStylePresetResult =
  | { ok: true; preset: GraphStylePreset }
  | { ok: false; error: string };

export interface BatchStyleApplyResult<T extends { id: string; options: GraphOptions }> {
  updated: T[];
  changedIds: string[];
  previousOptionsById: Record<string, GraphOptions>;
}

// Appearance-only keys allowed inside a preset. Explicitly excludes data-bound
// fields (title, xMin/xMax/yMin/yMax, refLines, points, series labels, etc.).
// Size and axis scales are excluded too (sweep 173 C6): unify guards a
// scale by the two graphs' axis kinds, but a preset applies to a graph
// whose axes the preset cannot see — a log scale landing on a category
// axis (or a resize) is a data decision, not appearance. A preset file
// carrying them is rejected loudly by the parser, not silently applied.
const SIZE_AND_SCALE_KEYS = new Set(["width", "height", "xScale", "yScale", "y2Scale"]);
const ALLOWED_OPTION_KEYS = new Set<string>([
  ...UNIFY_SCALAR_KEYS.filter(
    (k) => k !== "xLabel" && k !== "yLabel" && k !== "y2Label" && !SIZE_AND_SCALE_KEYS.has(k),
  ),
]);

function paletteByName(name: string): GraphPalette | undefined {
  const found = PALETTES.find((p) => p.name === name);
  if (!found) return undefined;
  return { name: found.name, kind: found.kind, colors: [...found.colors] };
}

export const BUILTIN_STYLE_PRESETS: GraphStylePreset[] = [
  {
    schemaVersion: STYLE_PRESET_SCHEMA_VERSION,
    id: "okabe-ito-clean",
    name: "Okabe-Ito Clean",
    description: "Colorblind-safe Okabe-Ito palette, outward ticks, open frame, 11 pt sans.",
    palette: paletteByName("okabe-ito"),
    options: {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: 11,
      axisWidth: 1,
      lineWidth: 2,
      tickDirection: "outside",
      tickLength: 5,
      frameStyle: "open",
      gridX: "none",
      gridY: "none",
    },
  },
  {
    schemaVersion: STYLE_PRESET_SCHEMA_VERSION,
    id: "nature-print",
    name: "Nature Print",
    description: "Compact high-contrast Nature column typography with crisp thin spines.",
    palette: paletteByName("tol-bright"),
    options: {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: 9,
      axisWidth: 0.75,
      lineWidth: 1.5,
      tickDirection: "outside",
      tickLength: 4,
      frameStyle: "open",
      gridX: "none",
      gridY: "none",
    },
  },
  {
    schemaVersion: STYLE_PRESET_SCHEMA_VERSION,
    id: "cell-press",
    name: "Cell Press",
    description: "Cell Press journal styling: clean open frame, muted palette, crisp lines.",
    palette: paletteByName("tol-muted"),
    options: {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: 10,
      axisWidth: 0.9,
      lineWidth: 1.75,
      tickDirection: "outside",
      tickLength: 4,
      frameStyle: "open",
      gridX: "none",
      gridY: "none",
    },
  },
  {
    schemaVersion: STYLE_PRESET_SCHEMA_VERSION,
    id: "viridis-minimal",
    name: "Viridis Minimal",
    description: "Perceptually uniform viridis stops, minimal look with subtle outward ticks.",
    // Sampled viridis stops as a categorical palette (sweep 174: this
    // shipped Tableau 10 under a Viridis name; the raw sequential
    // viridis ramp would give series near-identical first colors).
    palette: {
      name: "viridis",
      kind: "categorical",
      colors: ["#440154", "#414487", "#2A788E", "#22A884", "#7AD151", "#FDE725", "#33638D", "#1F968B"],
    },
    options: {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: 11,
      axisWidth: 1,
      lineWidth: 1.75,
      tickDirection: "outside",
      tickLength: 4,
      frameStyle: "open",
      gridX: "none",
      gridY: "none",
    },
  },
  {
    schemaVersion: STYLE_PRESET_SCHEMA_VERSION,
    id: "grayscale-print",
    name: "Grayscale Print",
    description: "High-contrast monochrome palette with bold lines for B&W print journals.",
    palette: paletteByName("grayscale"),
    options: {
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: 10,
      axisWidth: 1,
      lineWidth: 2,
      lineDash: "solid",
      tickDirection: "outside",
      tickLength: 5,
      frameStyle: "open",
      gridX: "none",
      gridY: "none",
    },
  },
];

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function hasForbiddenKeyDeep(v: unknown, depth = 0): boolean {
  if (depth > 8 || v === null || typeof v !== "object") return false;
  if (Array.isArray(v)) return v.some((item) => hasForbiddenKeyDeep(item, depth + 1));
  for (const key of Object.keys(v)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
    if (hasForbiddenKeyDeep((v as Record<string, unknown>)[key], depth + 1)) return true;
  }
  return false;
}

function sanitizePalette(raw: unknown): GraphPalette | undefined {
  if (!isPlainObject(raw)) return undefined;
  const kind = raw.kind === "sequential" || raw.kind === "diverging" ? raw.kind : "categorical";
  if (!Array.isArray(raw.colors)) return undefined;
  const colors = raw.colors
    .filter((c): c is string => typeof c === "string" && HEX_COLOR.test(c.trim()))
    .map((c) => c.trim())
    .slice(0, 64);
  if (colors.length === 0) return undefined;
  const name =
    typeof raw.name === "string" && raw.name.trim()
      ? raw.name.trim().slice(0, MAX_STRING_LEN)
      : "custom";
  return { name, kind, colors };
}

/** Strict palette validation for parsing (E18): a present-but-invalid
 *  palette (bad colors, wrong kind, unknown keys) rejects loudly
 *  instead of being silently dropped or filtered to a subset.
 *  Returns the palette, or an error message. */
function validatePalette(raw: unknown): GraphPalette | string {
  if (!isPlainObject(raw)) return "Style preset palette must be an object.";
  for (const key of Object.keys(raw))
    if (key !== "name" && key !== "kind" && key !== "colors")
      return `Style preset palette has unknown field "${key}".`;
  if (
    raw.kind !== undefined &&
    raw.kind !== "categorical" &&
    raw.kind !== "sequential" &&
    raw.kind !== "diverging"
  )
    return `Style preset palette kind "${String(raw.kind)}" is not a palette kind.`;
  if (raw.name !== undefined && (typeof raw.name !== "string" || !raw.name.trim()))
    return "Style preset palette name must be a non-empty string.";
  if (!Array.isArray(raw.colors) || raw.colors.length === 0)
    return "Style preset palette colors must be a non-empty array.";
  if (raw.colors.length > 64) return "Style preset palette has more than 64 colors.";
  const colors: string[] = [];
  for (const c of raw.colors) {
    if (typeof c !== "string" || !HEX_COLOR.test(c.trim()))
      return `Style preset palette color ${JSON.stringify(c)} is not a hex color.`;
    colors.push(c.trim());
  }
  return {
    name: typeof raw.name === "string" ? raw.name.trim().slice(0, MAX_STRING_LEN) : "custom",
    kind: (raw.kind as GraphPalette["kind"] | undefined) ?? "categorical",
    colors,
  };
}

function cloneJson<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

// ── Per-key option schema (sweep 173 C6) ─────────────────────────────
// Every allowed key has exactly one validator; a value of the wrong
// type, an enum outside its choice list, a number outside its range,
// an array, or a malformed nested object rejects the whole preset
// loudly instead of landing in GraphOptions half-checked (fontSize:
// "huge" / -999, tickDirection: "sideways", frameStyle: 123 and an
// unsanitized nested xLabelStyle all used to parse clean).
type OptionValidator = (v: unknown) => unknown; // cleaned value, or undefined = invalid

const choiceOf = (list: readonly string[]): OptionValidator =>
  (v) => (typeof v === "string" && list.includes(v) ? v : undefined);
const numberIn = (min: number, max: number): OptionValidator =>
  (v) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : undefined);
const boolValue: OptionValidator = (v) => (typeof v === "boolean" ? v : undefined);
const stringValue: OptionValidator = (v) =>
  typeof v === "string" && v.length <= MAX_STRING_LEN ? v : undefined;
const colorValue: OptionValidator = (v) =>
  typeof v === "string" && (HEX_COLOR.test(v.trim()) || v === "fill") ? v.trim() : undefined;

/** A nested TextStyle: only its own fields, each validated. */
const textStyleValue: OptionValidator = (v) => {
  if (!isPlainObject(v)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v)) {
    const cleaned =
      k === "fontFamily" || k === "color"
        ? k === "color"
          ? colorValue(val)
          : stringValue(val)
        : k === "fontSize"
          ? numberIn(4, 72)(val)
          : k === "bold" || k === "italic" || k === "underline"
            ? boolValue(val)
            : undefined;
    if (cleaned === undefined) return undefined;
    out[k] = cleaned;
  }
  return out;
};

/** A nested AxisNumberFormat: a known format, decimals 0–15. */
const axisNumberFormatValue: OptionValidator = (v) => {
  if (!isPlainObject(v)) return undefined;
  const format = choiceOf(["auto", "decimal", "scientific", "power", "scientificE"])(v.format);
  if (format === undefined) return undefined;
  const out: Record<string, unknown> = { format };
  for (const k of Object.keys(v)) if (k !== "format" && k !== "decimals") return undefined;
  if (v.decimals !== undefined) {
    const decimals = numberIn(0, 15)(v.decimals);
    if (decimals === undefined || !Number.isInteger(decimals)) return undefined;
    out.decimals = decimals;
  }
  return out;
};

/** A nested legend Place: finite x/y fractions. */
const placeValue: OptionValidator = (v) => {
  if (!isPlainObject(v)) return undefined;
  const x = numberIn(-1, 2)(v.x);
  const y = numberIn(-1, 2)(v.y);
  if (x === undefined || y === undefined || Object.keys(v).some((k) => k !== "x" && k !== "y"))
    return undefined;
  return { x, y };
};

const limits = (key: keyof typeof GRAPH_LIMITS): OptionValidator =>
  numberIn(GRAPH_LIMITS[key].min, GRAPH_LIMITS[key].max);

const OPTION_SCHEMA: Record<string, OptionValidator> = {
  // Points / shapes / lines
  pointSize: limits("pointSize"),
  pointShape: choiceOf(GRAPH_CHOICES.pointShape),
  pointFill: limits("pointFill"),
  pointOutline: limits("pointOutline"),
  pointOutlineColor: colorValue,
  fill: limits("fill"),
  outline: limits("outline"),
  outlineColor: colorValue,
  barGap: limits("barGap"),
  lineWidth: limits("lineWidth"),
  lineDash: choiceOf(GRAPH_CHOICES.lineDash),
  // Error bars and fixed-look lines
  errorWidth: limits("errorWidth"),
  errorCaps: limits("errorCaps"),
  errorColor: colorValue,
  errorDirection: choiceOf(GRAPH_CHOICES.errorDirection),
  errorStyle: choiceOf(GRAPH_CHOICES.errorStyle),
  errorFill: colorValue,
  errorBandOpacity: limits("errorBandOpacity"),
  showLegend: boolValue,
  lineColor: colorValue,
  sigWidth: limits("sigWidth"),
  sigColor: colorValue,
  guideColor: colorValue,
  guideWidth: limits("guideWidth"),
  guideDash: choiceOf(GRAPH_CHOICES.lineDash),
  survivalBandFill: limits("survivalBandFill"),
  survivalBandColor: colorValue,
  censorSize: limits("censorSize"),
  censorWidth: limits("censorWidth"),
  censorSymbol: choiceOf(GRAPH_CHOICES.censorSymbol),
  survivalAtRiskSize: limits("survivalAtRiskSize"),
  whiskerWidth: limits("whiskerWidth"),
  // Text
  fontFamily: stringValue,
  fontSize: limits("fontSize"),
  xTitleGap: limits("xTitleGap"),
  yTitleGap: limits("yTitleGap"),
  titleStyle: textStyleValue,
  xLabelStyle: textStyleValue,
  yLabelStyle: textStyleValue,
  y2LabelStyle: textStyleValue,
  legendStyle: textStyleValue,
  noteStyle: textStyleValue,
  lettersFont: choiceOf(GRAPH_CHOICES.lettersFont),
  lettersSize: limits("lettersSize"),
  lettersColor: colorValue,
  lettersFontAuto: boolValue,
  lettersLocation: choiceOf(GRAPH_CHOICES.lettersLocation),
  lettersDirection: choiceOf(GRAPH_CHOICES.lettersDirection),
  lettersIdentifier: choiceOf(GRAPH_CHOICES.lettersIdentifier),
  // Axes, frame, sheet
  axisWidth: limits("axisWidth"),
  background: choiceOf(GRAPH_CHOICES.background),
  legend: placeValue,
  xNumberFormat: axisNumberFormatValue,
  yNumberFormat: axisNumberFormatValue,
  y2NumberFormat: axisNumberFormatValue,
  xDateFormat: choiceOf(GRAPH_CHOICES.xDateFormat),
  xElapsedFormat: choiceOf(GRAPH_CHOICES.xElapsedFormat),
  tickLength: limits("tickLength"),
  tickDirection: choiceOf(GRAPH_CHOICES.tickDirection),
  gridX: choiceOf(GRAPH_CHOICES.gridX),
  gridY: choiceOf(GRAPH_CHOICES.gridY),
  xHidden: boolValue,
  yHidden: boolValue,
  y2Hidden: boolValue,
  frameStyle: choiceOf(GRAPH_CHOICES.frameStyle),
  paperColor: colorValue,
  plotColor: colorValue,
  xSpineColor: colorValue,
  ySpineColor: colorValue,
  y2SpineColor: colorValue,
  xSpineWidth: limits("xSpineWidth"),
  ySpineWidth: limits("ySpineWidth"),
  y2SpineWidth: limits("y2SpineWidth"),
  yTitleLocation: limits("yTitleLocation"),
  yTitleRotation: limits("yTitleRotation"),
  catTickSkip: limits("catTickSkip"),
  catTickRotate: limits("catTickRotate"),
  xReversed: boolValue,
  yReversed: boolValue,
  y2Reversed: boolValue,
  xShowMinorTicks: boolValue,
  yShowMinorTicks: boolValue,
  y2ShowMinorTicks: boolValue,
  xTickPrefix: stringValue,
  xTickSuffix: stringValue,
  yTickPrefix: stringValue,
  yTickSuffix: stringValue,
  y2TickPrefix: stringValue,
  y2TickSuffix: stringValue,
  xTickAngle: numberIn(-180, 180),
  yTickAngle: numberIn(-180, 180),
  y2TickAngle: numberIn(-180, 180),
};

/** Validate one option value against the schema: the cleaned value, or
 *  undefined when the key is unknown or the value invalid. */
export function validateStyleOption(key: string, value: unknown): unknown {
  return OPTION_SCHEMA[key]?.(value);
}

/** Extract appearance-only options from a graph into a portable preset. */
export function extractStylePreset(
  name: string,
  options: GraphOptions,
  opts?: { id?: string; description?: string; createdAt?: string; graphType?: string; series?: string[] },
): GraphStylePreset {
  const cleanName = name.trim().slice(0, MAX_STRING_LEN) || "Custom Style";
  const slug =
    cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "custom-style";
  const extracted: Record<string, unknown> = {};
  for (const key of ALLOWED_OPTION_KEYS) {
    if (key === "palette") continue;
    const val = (options as unknown as Record<string, unknown>)[key];
    if (val === undefined) continue;
    // Only schema-valid values are emitted, so an extracted preset
    // always re-parses (sweep 173 C6).
    const cleaned = validateStyleOption(key, val);
    if (cleaned !== undefined) extracted[key] = cloneJson(cleaned);
  }
  const palette = options.palette ? sanitizePalette(options.palette) : undefined;
  return {
    schemaVersion: STYLE_PRESET_SCHEMA_VERSION,
    id: opts?.id?.trim().slice(0, MAX_STRING_LEN) || `${slug}-${Math.random().toString(36).slice(2, 8)}`,
    name: cleanName,
    ...(opts?.description?.trim() ? { description: opts.description.trim().slice(0, MAX_STRING_LEN) } : {}),
    options: extracted as Partial<GraphOptions>,
    ...(palette ? { palette } : {}),
    ...(opts?.createdAt ? { createdAt: opts.createdAt } : {}),
    ...(opts?.graphType ? { graphType: opts.graphType.slice(0, MAX_STRING_LEN) } : {}),
    ...(opts?.series
      ? { series: opts.series.filter((x) => typeof x === "string").map((x) => x.slice(0, MAX_SERIES_NAME_CHARS)).slice(0, MAX_SERIES_COUNT) }
      : {}),
  };
}

/** Serialize a style preset to pretty `.titer-style.json` text. */
export function serializeStylePreset(preset: GraphStylePreset): string {
  const normalized: GraphStylePreset = {
    schemaVersion: STYLE_PRESET_SCHEMA_VERSION,
    id: preset.id.trim().slice(0, MAX_STRING_LEN),
    name: preset.name.trim().slice(0, MAX_STRING_LEN),
    ...(preset.description ? { description: preset.description.trim().slice(0, MAX_STRING_LEN) } : {}),
    options: cloneJson(preset.options),
    ...(preset.palette ? { palette: cloneJson(preset.palette) } : {}),
    ...(preset.createdAt ? { createdAt: preset.createdAt } : {}),
    ...(preset.graphType ? { graphType: preset.graphType.slice(0, MAX_STRING_LEN) } : {}),
    ...(preset.series ? { series: preset.series.map((x) => x.slice(0, MAX_SERIES_NAME_CHARS)).slice(0, MAX_SERIES_COUNT) } : {}),
  };
  // Serialize must not emit a preset its own parser rejects (B12):
  // validate the normalized form and emit the cleaned parse result.
  const parsed = parseStylePreset(JSON.stringify(normalized));
  if (!parsed.ok) throw new Error(`Cannot serialize invalid style preset: ${parsed.error}`);
  return JSON.stringify(parsed.preset, null, 2);
}

/** Parse and strictly validate a `.titer-style.json` string. */
export function parseStylePreset(json: string): ParseStylePresetResult {
  if (typeof json !== "string" || !json.trim()) {
    return { ok: false, error: "Style preset JSON is empty." };
  }
  if (json.length > MAX_JSON_BYTES) {
    return { ok: false, error: "Style preset JSON exceeds the 256 KB limit." };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, error: "Style preset is not valid JSON." };
  }
  if (!isPlainObject(raw)) {
    return { ok: false, error: "Style preset must be a JSON object." };
  }
  if (hasForbiddenKeyDeep(raw)) {
    return { ok: false, error: "Style preset contains a forbidden prototype key." };
  }
  if (raw.schemaVersion !== STYLE_PRESET_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported style preset schemaVersion: ${String(raw.schemaVersion)}.`,
    };
  }
  if (typeof raw.id !== "string" || !raw.id.trim()) {
    return { ok: false, error: "Style preset is missing a valid id." };
  }
  if (typeof raw.name !== "string" || !raw.name.trim()) {
    return { ok: false, error: "Style preset is missing a valid name." };
  }
  if (!isPlainObject(raw.options)) {
    return { ok: false, error: "Style preset is missing an options object." };
  }
  // Unknown top-level fields and non-string description/createdAt
  // were silently ignored, so a round-trip could lose data with
  // ok: true (E18).
  const TOP_LEVEL_KEYS = new Set([
    "schemaVersion", "id", "name", "description", "options", "palette", "createdAt", "graphType", "series",
  ]);
  for (const key of Object.keys(raw))
    if (!TOP_LEVEL_KEYS.has(key))
      return { ok: false, error: `Style preset has unknown field "${key}".` };
  if (raw.description !== undefined && typeof raw.description !== "string")
    return { ok: false, error: "Style preset description must be a string." };
  if (raw.createdAt !== undefined && typeof raw.createdAt !== "string")
    return { ok: false, error: "Style preset createdAt must be a string." };

  const options: Record<string, unknown> = {};
  for (const key of Object.keys(raw.options)) {
    if (key === "palette") continue;
    const val = raw.options[key];
    // Arrays are rejected loudly, never silently dropped (sweep 173 C6):
    // no appearance option is an array, so one in a preset file is a
    // malformed (or hand-edited) preset the user should hear about.
    if (Array.isArray(val)) {
      return { ok: false, error: `Style preset option "${key}" must not be an array.` };
    }
    if (SIZE_AND_SCALE_KEYS.has(key)) {
      return {
        ok: false,
        error: `Style preset option "${key}" is not carried by a style preset (size and axis scales stay with the graph).`,
      };
    }
    if (!ALLOWED_OPTION_KEYS.has(key)) {
      return { ok: false, error: `Style preset option "${key}" is not a style option.` };
    }
    const cleaned = validateStyleOption(key, val);
    if (cleaned === undefined) {
      return { ok: false, error: `Style preset option "${key}" has an invalid value: ${JSON.stringify(val)}.` };
    }
    options[key] = cloneJson(cleaned);
  }
  if (raw.graphType !== undefined && typeof raw.graphType !== "string") {
    return { ok: false, error: "Style preset graphType must be a string." };
  }
  if (
    raw.series !== undefined &&
    (!Array.isArray(raw.series) || raw.series.some((x) => typeof x !== "string"))
  ) {
    return { ok: false, error: "Style preset series must be an array of strings." };
  }

  let palette: GraphPalette | undefined;
  for (const candidate of [raw.palette, raw.options.palette]) {
    if (candidate === undefined) continue;
    const validated = validatePalette(candidate);
    if (typeof validated === "string") return { ok: false, error: validated };
    palette ??= validated;
  }

  return {
    ok: true,
    preset: {
      schemaVersion: STYLE_PRESET_SCHEMA_VERSION,
      id: raw.id.trim().slice(0, MAX_STRING_LEN),
      name: raw.name.trim().slice(0, MAX_STRING_LEN),
      ...(typeof raw.description === "string" && raw.description.trim()
        ? { description: raw.description.trim().slice(0, MAX_STRING_LEN) }
        : {}),
      options: options as Partial<GraphOptions>,
      ...(palette ? { palette } : {}),
      ...(typeof raw.createdAt === "string" && raw.createdAt.trim()
        ? { createdAt: raw.createdAt.trim().slice(0, 64) }
        : {}),
      ...(typeof raw.graphType === "string" && raw.graphType.trim()
        ? { graphType: raw.graphType.trim().slice(0, MAX_STRING_LEN) }
        : {}),
      ...(Array.isArray(raw.series)
        ? { series: (raw.series as string[]).map((x) => x.slice(0, MAX_SERIES_NAME_CHARS)).slice(0, MAX_SERIES_COUNT) }
        : {}),
    },
  };
}

/** Apply a style preset to one graph's options, preserving data-specific fields. */
export function applyStylePresetToOptions(
  current: GraphOptions,
  preset: GraphStylePreset,
): GraphOptions {
  const next: GraphOptions = { ...DEFAULT_GRAPH_OPTIONS, ...current };
  for (const key of ALLOWED_OPTION_KEYS) {
    if (key === "palette") continue;
    if (Object.prototype.hasOwnProperty.call(preset.options, key)) {
      const val = (preset.options as Record<string, unknown>)[key];
      if (val !== undefined) {
        (next as unknown as Record<string, unknown>)[key] = cloneJson(val);
      }
    }
  }
  if (preset.palette) {
    next.palette = cloneJson(preset.palette);
  }
  return next;
}

/** Apply a style preset across multiple graphs in one batch, returning prior
 *  options keyed by graph id so callers can restore everything in one Undo step. */
export function applyStylePresetBatch<T extends { id: string; options: GraphOptions }>(
  graphs: readonly T[],
  preset: GraphStylePreset,
): BatchStyleApplyResult<T> {
  const changedIds: string[] = [];
  const previousOptionsById: Record<string, GraphOptions> = {};
  const updated = graphs.map((graph) => {
    const prevJson = JSON.stringify(graph.options);
    const nextOptions = applyStylePresetToOptions(graph.options, preset);
    if (JSON.stringify(nextOptions) !== prevJson) {
      changedIds.push(graph.id);
      previousOptionsById[graph.id] = cloneJson(graph.options);
      return { ...graph, options: nextOptions };
    }
    return graph;
  });
  return { updated, changedIds, previousOptionsById };
}
