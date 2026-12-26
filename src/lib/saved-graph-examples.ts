// Saved graph examples (seq 353, Prism Magic beyond the current
// project): a graph's style saved on this machine, offered as a Match
// example in every project — Prism's "any graph saved as an example".
// Stored in local storage, never in the project file (a project must
// not carry another project's style, and an example must survive the
// project it came from being closed or deleted). Applying one goes
// through the same matched() property toggles as an in-project
// example, so only the ticked properties ever copy across.

import { DEFAULT_GRAPH_OPTIONS, type GraphOptions, type GraphType } from "../store/types";
import { GRAPHS } from "../views/graphs";
import type { Matched } from "./graph-match";
import {
  applyStylePresetToOptions,
  extractStylePreset,
  MAX_SERIES_COUNT,
  MAX_SERIES_NAME_CHARS,
  parseStylePreset,
  serializeStylePreset,
} from "./graph-style-presets";

export const SAVED_EXAMPLES_KEY = "titer.graph.savedExamples";
export const MAX_SAVED_EXAMPLES = 24;
const MAX_NAME_CHARS = 120;
const MAX_ID_CHARS = 120;
/** The largest |ms| a Date can hold; beyond it toISOString throws
 *  RangeError (sweep 173 C10: savedAt 1e20 crashed preset export). */
const MAX_DATE_MS = 8.64e15;
const clampSavedAt = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(-MAX_DATE_MS, Math.min(MAX_DATE_MS, v)) : 0;

export interface SavedGraphExample {
  id: string;
  name: string;
  type: GraphType;
  options: GraphOptions;
  series: string[];
  savedAt: number;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** One stored entry as a usable example, or null: anything malformed
 *  (hand-edited storage, a newer Titer's graph type) is dropped, never
 *  half-applied. Options merge over the defaults exactly as a node's
 *  do in asMatched. */
export function readSavedExample(raw: unknown): SavedGraphExample | null {
  if (!isObj(raw)) return null;
  if (typeof raw.id !== "string" || !raw.id) return null;
  if (typeof raw.name !== "string" || !raw.name.trim()) return null;
  if (typeof raw.type !== "string" || !Object.hasOwn(GRAPHS, raw.type)) return null;
  if (!isObj(raw.options)) return null;
  const series = Array.isArray(raw.series)
    ? raw.series
        .filter((s): s is string => typeof s === "string")
        .map((s) => s.slice(0, MAX_SERIES_NAME_CHARS))
        .slice(0, MAX_SERIES_COUNT)
    : [];
  return {
    id: raw.id.slice(0, MAX_ID_CHARS),
    name: raw.name.trim().slice(0, MAX_NAME_CHARS),
    type: raw.type as GraphType,
    options: { ...DEFAULT_GRAPH_OPTIONS, ...(raw.options as Partial<GraphOptions>) },
    series,
    savedAt: clampSavedAt(raw.savedAt),
  };
}

/** The stored list, newest first, capped; unreadable storage reads as
 *  no examples (Match still offers the project's own graphs). */
export function parseSavedExamples(text: string | null): SavedGraphExample[] {
  if (!text) return [];
  try {
    const raw: unknown = JSON.parse(text);
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    return raw
      .map(readSavedExample)
      .filter((e): e is SavedGraphExample => e !== null && !seen.has(e.id) && (seen.add(e.id), true))
      .sort((a, b) => b.savedAt - a.savedAt)
      .slice(0, MAX_SAVED_EXAMPLES);
  } catch {
    return [];
  }
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;
const defaultStorage = (): StorageLike | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

export function loadSavedExamples(storage: StorageLike | null = defaultStorage()): SavedGraphExample[] {
  try {
    return parseSavedExamples(storage?.getItem(SAVED_EXAMPLES_KEY) ?? null);
  } catch {
    return [];
  }
}

function store(examples: SavedGraphExample[], storage: StorageLike | null): SavedGraphExample[] {
  const capped = examples.slice(0, MAX_SAVED_EXAMPLES);
  try {
    storage?.setItem(SAVED_EXAMPLES_KEY, JSON.stringify(capped));
  } catch {
    // Not kept: the example works for this session's list only.
  }
  return capped;
}

/** Save `matched` under `name` (replacing a same-named example, so
 *  re-saving refreshes it instead of piling duplicates). Returns the
 *  new list, newest first. */
export function saveGraphExample(
  name: string,
  matched: Matched,
  storage: StorageLike | null = defaultStorage(),
  now: number = Date.now(),
): SavedGraphExample[] {
  const clean = name.trim().slice(0, MAX_NAME_CHARS) || "Example";
  const entry: SavedGraphExample = {
    id: `example_${Math.random().toString(36).slice(2, 10)}`,
    name: clean,
    type: matched.type,
    // A copy: later edits to the graph never mutate the example.
    options: JSON.parse(JSON.stringify(matched.options)) as GraphOptions,
    series: matched.series.map((s) => s.slice(0, MAX_SERIES_NAME_CHARS)).slice(0, MAX_SERIES_COUNT),
    savedAt: clampSavedAt(now),
  };
  const rest = loadSavedExamples(storage).filter((e) => e.name !== clean);
  return store([entry, ...rest], storage);
}

export function deleteSavedExample(
  id: string,
  storage: StorageLike | null = defaultStorage(),
): SavedGraphExample[] {
  return store(
    loadSavedExamples(storage).filter((e) => e.id !== id),
    storage,
  );
}

/** A saved example as matching sees it. Its table is a sentinel no
 *  real table id equals, so table-bound properties (points styled one
 *  by one) never copy from another project's example. */
export const savedExampleAsMatched = (example: SavedGraphExample): Matched => ({
  type: example.type,
  table: `saved-example:${example.id}`,
  options: example.options,
  series: example.series,
});

/** Export a saved graph example as a portable `.titer-style.json` preset string. */
export function exportSavedExampleAsPresetJson(example: SavedGraphExample): string {
  const preset = extractStylePreset(example.name, example.options, {
    id: example.id.slice(0, MAX_ID_CHARS),
    // Clamped first: an out-of-range savedAt (hand-edited storage)
    // must not throw RangeError out of toISOString (sweep 173 C10).
    createdAt: new Date(clampSavedAt(example.savedAt)).toISOString(),
    graphType: example.type,
    series: example.series,
  });
  return serializeStylePreset(preset);
}

/** Import a `.titer-style.json` preset string as a SavedGraphExample, or null if invalid. */
export function importPresetJsonAsSavedExample(
  json: string,
  fallbackType: GraphType = "mean-error",
): SavedGraphExample | null {
  const parsed = parseStylePreset(json);
  if (!parsed.ok) return null;
  if (!Object.hasOwn(GRAPHS, fallbackType)) return null;
  const savedAt = parsed.preset.createdAt ? Date.parse(parsed.preset.createdAt) : 0;
  // The preset's own graph type / series win when it carries them
  // (sweep 173 C10); the fallback type is only for a plain style
  // preset, which has neither — that loss is the documented shape of
  // a style-only file, not a silent surprise.
  const type =
    parsed.preset.graphType && Object.hasOwn(GRAPHS, parsed.preset.graphType)
      ? (parsed.preset.graphType as GraphType)
      : fallbackType;
  return {
    id: parsed.preset.id.slice(0, MAX_ID_CHARS),
    name: parsed.preset.name.trim().slice(0, MAX_NAME_CHARS) || "Example",
    type,
    options: applyStylePresetToOptions(DEFAULT_GRAPH_OPTIONS, parsed.preset),
    series: (parsed.preset.series ?? []).map((s) => s.slice(0, MAX_SERIES_NAME_CHARS)).slice(0, MAX_SERIES_COUNT),
    savedAt: clampSavedAt(savedAt),
  };
}
