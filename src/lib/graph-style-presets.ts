// Reusable Graph Style Presets (.titer-style.json) & Lab Theme Packs (Roadmap G3-3).
//
// Pure, versioned JSON presets capturing appearance-only GraphOptions (aligned
// with UNIFY_SCALAR_KEYS from graph-unify.ts). Never copies data series, graph
// titles, axis ranges, reference lines, or per-point overrides. Rejects malformed
// or prototype-polluting JSON loudly.
import { DEFAULT_GRAPH_OPTIONS, type GraphOptions, type GraphPalette } from "../store/types";
import { UNIFY_SCALAR_KEYS } from "./graph-unify";
import { PALETTES } from "./palettes";

export const STYLE_PRESET_SCHEMA_VERSION = 1 as const;
const MAX_STRING_LEN = 200;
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
const ALLOWED_OPTION_KEYS = new Set<string>([
  ...UNIFY_SCALAR_KEYS.filter((k) => k !== "xLabel" && k !== "yLabel" && k !== "y2Label"),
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
    .filter((c): c is string => typeof c === "string" && /^#[0-9a-fA-F]{3,8}$/.test(c.trim()))
    .map((c) => c.trim())
    .slice(0, 64);
  if (colors.length === 0) return undefined;
  const name =
    typeof raw.name === "string" && raw.name.trim()
      ? raw.name.trim().slice(0, MAX_STRING_LEN)
      : "custom";
  return { name, kind, colors };
}

function cloneJson<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** Extract appearance-only options from a graph into a portable preset. */
export function extractStylePreset(
  name: string,
  options: GraphOptions,
  opts?: { id?: string; description?: string; createdAt?: string },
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
    if (val !== undefined) extracted[key] = cloneJson(val);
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
  };
  return JSON.stringify(normalized, null, 2);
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

  const options: Record<string, unknown> = {};
  for (const key of Object.keys(raw.options)) {
    if (!ALLOWED_OPTION_KEYS.has(key) || key === "palette") continue;
    const val = raw.options[key];
    if (typeof val === "string") options[key] = val.slice(0, MAX_STRING_LEN);
    else if (typeof val === "number" && Number.isFinite(val)) options[key] = val;
    else if (typeof val === "boolean") options[key] = val;
    else if (isPlainObject(val)) options[key] = cloneJson(val);
  }

  const palette = raw.palette !== undefined
    ? sanitizePalette(raw.palette)
    : sanitizePalette(raw.options.palette);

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
