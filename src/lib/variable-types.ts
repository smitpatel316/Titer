// Multiple Variables column types (Prism 11, seq 331): every MV column has
// a type — Categorical (text or coded levels), Continuous (numbers) or Label
// (IDs/names/notes, never used in analyses). Auto-detect runs on entry and
// on import (gray in Prism); a manual override sticks (orange) and
// auto-detect never overwrites it. Levels group case-insensitively, so
// "Male" and "male" are one level; renaming a level rewrites every row
// holding it, and renaming onto another level merges the two.
import type { TableData, VariableType, VariableTypeInfo } from "../store/types";
import { VARIABLE_TYPES } from "../store/types";
import { forgetTableVersion, rememberTableVersion, tableDiffFromRecent } from "./table-diff";

export type { VariableType, VariableTypeInfo };

/** Whether `value` is one of the three variable types. */
export const isVariableType = (value: unknown): value is VariableType =>
  typeof value === "string" && (VARIABLE_TYPES as readonly string[]).includes(value);

// A number as typed: integers, decimals, exponents, and Prism's decimal
// comma ("1,23", including scientific notation: "1,5e-3"). Anything else is text.
const NUMERIC = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const COMMA_DECIMAL = /^[+-]?\d+,\d+([eE][+-]?\d+)?$/;
const isNumericCell = (value: string) => {
  const v = value.trim();
  return NUMERIC.test(v) || COMMA_DECIMAL.test(v);
};

/** Prism's auto-detect (mv_variable_types.htm): all numbers → Continuous;
 *  text with more than 10 distinct values → Label (an ID column); other
 *  text → Categorical. An empty column reads Continuous — numbers are what
 *  a fresh MV column is for.
 *
 *  One capped pass (2.0.40 perf): the distinct set stops growing at 11 —
 *  past that only "more than 10" matters — and the scan returns as soon
 *  as the answer is settled (a non-number with 11 distinct values already
 *  seen is a Label whatever follows). The verdict is exactly the old
 *  filter/every/Set reading; a 500k-row ID column no longer builds a
 *  500k-entry set of lowercased strings on every edit. */
class TypeDetector {
  private present = false;
  private allNumeric = true;
  private readonly unique = new Set<string>();

  /** Feed one cell; true when the verdict can no longer change. */
  add(value: string | null): boolean {
    if (value === null) return false;
    const trimmed = value.trim();
    if (trimmed === "") return false;
    this.present = true;
    if (this.allNumeric && !isNumericCell(trimmed)) this.allNumeric = false;
    if (this.unique.size <= 10) this.unique.add(trimmed.toLowerCase());
    return !this.allNumeric && this.unique.size > 10;
  }

  verdict(): VariableType {
    if (!this.present || this.allNumeric) return "continuous";
    return this.unique.size > 10 ? "label" : "categorical";
  }
}

export function detectVariableType(values: (string | null)[]): VariableType {
  const detector = new TypeDetector();
  for (const value of values) if (detector.add(value)) break;
  return detector.verdict();
}

/** `detectVariableType` over column `c` of `data`, without first copying
 *  the column out of the row-major table. */
export function detectColumnType(data: TableData, c: number): VariableType {
  const detector = new TypeDetector();
  for (const row of data.rows) if (detector.add(row[c] ?? null)) break;
  return detector.verdict();
}

// Per-version type caches (2.0.40 perf). Two readings, kept apart:
// `resolved` is what variableTypesOf returns (a stored entry as stored,
// even a stale auto one); `refreshed` is what refreshVariableTypes
// resolved (auto entries re-detected). Both are WeakMap-keyed, so they
// live exactly as long as their table version — and the store evicts
// them for versions that fall out of the undo window.
// The resolved cache also records the stored-types record it read: a
// table under construction (the MCP replace path) can have its
// variableTypes assigned after a first reading, and the cache must
// not serve the pre-assignment reading for the mutated object.
const resolvedCache = new WeakMap<
  TableData,
  { source: TableData["variableTypes"]; out: Record<string, VariableTypeInfo> }
>();
const refreshedCache = new WeakMap<TableData, Record<string, VariableTypeInfo>>();

// Column names are user text, so they can collide with Object.prototype
// members ("toString", "constructor", "__proto__", …). Every record
// keyed by column name must therefore be read own-property-only —
// `record[name]` otherwise returns an inherited function/object for a
// column with no entry — and written with defineProperty, because
// `record["__proto__"] = value` sets the prototype instead of creating
// the entry (which then vanishes from keys/entries/JSON).
const ownValue = <T>(record: Record<string, T> | undefined, name: string): T | undefined =>
  record && Object.prototype.hasOwnProperty.call(record, name) ? record[name] : undefined;
const setOwnValue = <T>(record: Record<string, T>, name: string, value: T): void => {
  Object.defineProperty(record, name, { value, enumerable: true, writable: true, configurable: true });
};
/** The column a name-based reading belongs to: the LAST data column of
 *  that name, matching refreshVariableTypes' stored-reading ownership
 *  (sweep 136). Name-based helpers resolving the first duplicate read
 *  a different column than the one whose type is stored. -1 when the
 *  name is absent or only the Title column carries it. */
const lastDataColumnIndex = (data: TableData, name: string): number => {
  const c = data.columns.lastIndexOf(name);
  return c < 1 ? -1 : c;
};

/** Drop a version's cached type readings (undo-window eviction). The
 *  next read recomputes them; nothing about the table itself changes. */
export function evictVariableTypeCaches(data: TableData): void {
  resolvedCache.delete(data);
  refreshedCache.delete(data);
  forgetTableVersion(data);
}

/** The resolved type of every data column: its stored entry when it has one,
 *  else what its values detect as (auto). Never mutates `data`. */
export function variableTypesOf(data: TableData): Record<string, VariableTypeInfo> {
  const hit = resolvedCache.get(data);
  if (hit && hit.source === data.variableTypes) return hit.out;
  const out: Record<string, VariableTypeInfo> = {};
  data.columns.slice(1).forEach((name, i) => {
    setOwnValue(
      out,
      name,
      ownValue(data.variableTypes, name) ?? {
        type: detectColumnType(data, i + 1),
        manual: false,
      },
    );
  });
  resolvedCache.set(data, { source: data.variableTypes, out });
  rememberTableVersion(data);
  return out;
}

/** Re-detects every auto (or missing) entry from the column's current
 *  values, drops entries for columns that are gone, and keeps manual
 *  entries untouched. Returns `data` unchanged when nothing moves, so the
 *  store funnel can call it on every edit without minting undo steps.
 *
 *  Incremental (2.0.40 perf): a column proven unchanged since the last
 *  refresh (table-diff.ts) keeps its re-detected type — detection is a
 *  pure function of the column's values — so a one-cell edit re-detects
 *  one column, not every column. A column whose previous reading was
 *  manual is always re-detected when it turns auto again. */
export function refreshVariableTypes(data: TableData): TableData {
  const columns = data.columns.slice(1);
  if (columns.length === 0) {
    // No data columns: every stored entry names a column that is gone,
    // so the drop-entries rule still applies — returning `data` here
    // kept stale entries that resurrected (manual type included) when
    // a same-named column was added back.
    if (!data.variableTypes || Object.keys(data.variableTypes).length === 0) return data;
    const result = { ...data, variableTypes: undefined };
    refreshedCache.set(data, {});
    refreshedCache.set(result, {});
    resolvedCache.set(result, { source: result.variableTypes, out: {} });
    rememberTableVersion(result);
    return result;
  }
  const diff = tableDiffFromRecent(data, (prev) => refreshedCache.has(prev));
  const prevTypes = diff ? refreshedCache.get(diff.prev) : undefined;
  const next: Record<string, VariableTypeInfo> = {};
  let changed = false;
  for (const [i, name] of columns.entries()) {
    const stored = ownValue(data.variableTypes, name);
    if (stored?.manual) {
      setOwnValue(next, name, stored);
      continue;
    }
    // A duplicated name's stored reading belongs to its last column, so
    // only a uniquely-named unchanged column may keep its type.
    const kept =
      diff && prevTypes && !diff.changedByColumn.has(i + 1) && columns.indexOf(name) === columns.lastIndexOf(name)
        ? ownValue(prevTypes, name)
        : undefined;
    const type =
      kept && !kept.manual ? kept.type : detectColumnType(data, i + 1);
    setOwnValue(next, name, { type, manual: false });
    // A duplicated name's stored reading belongs to its last column (see
    // the `kept` guard above), so an earlier same-named column detecting
    // differently is not a change — counting it (or the key-count check
    // below, which compared unique keys to a column list holding the
    // duplicate twice) made every edit mint a fresh table object. The
    // LAST occurrence does own the stored reading, though (sweep 136):
    // skipping it too meant a duplicated name's stored type never
    // updated when its last column's detection changed.
    const ownsStored = columns.lastIndexOf(name) === i;
    if (ownsStored && (!stored || stored.type !== type)) changed = true;
  }
  const oldKeys = Object.keys(data.variableTypes ?? {});
  const uniqueNames = [...new Set(columns)];
  if (oldKeys.length !== uniqueNames.length || oldKeys.some((k) => !uniqueNames.includes(k))) changed = true;
  const result = changed ? { ...data, variableTypes: next } : data;
  refreshedCache.set(data, next);
  if (result !== data) {
    refreshedCache.set(result, next);
    // The result stores exactly `next`, so its variableTypesOf reading
    // is `next` too. (`data` itself may store a stale auto entry, which
    // variableTypesOf must keep returning as stored — no cache for it.)
    resolvedCache.set(result, { source: result.variableTypes, out: next });
  }
  rememberTableVersion(result);
  return result;
}

/** Sets column `name`'s type by hand (manual): auto-detect leaves it alone
 *  afterwards. Returns `data` unchanged when the column doesn't exist or
 *  the manual type already holds. */
export function setVariableType(data: TableData, name: string, type: VariableType): TableData {
  if (!data.columns.slice(1).includes(name)) return data;
  const current = ownValue(data.variableTypes, name);
  if (current?.type === type && current.manual) return data;
  return { ...data, variableTypes: { ...data.variableTypes, [name]: { type, manual: true } } };
}

/** Turns auto-detect on or off for column `name`. On: the type is
 *  re-detected from its values at once (and re-detected on every later
 *  edit). Off: the current type becomes the manual one. Returns `data`
 *  unchanged when the column doesn't exist or the state already holds. */
export function setVariableTypeAuto(data: TableData, name: string, auto: boolean): TableData {
  const c = lastDataColumnIndex(data, name);
  if (c < 1) return data;
  if (auto) {
    const type = detectColumnType(data, c);
    const current = ownValue(data.variableTypes, name);
    if (current && !current.manual && current.type === type) return data;
    return { ...data, variableTypes: { ...data.variableTypes, [name]: { type, manual: false } } };
  }
  const current = ownValue(variableTypesOf(data), name)!;
  if (current.manual) return data;
  return { ...data, variableTypes: { ...data.variableTypes, [name]: { type: current.type, manual: true } } };
}

/** One level of a categorical column: its display name (first-seen spelling),
 *  its included rows and its excluded rows. Levels group case-insensitively,
 *  so "Male" and "male" are one level; blank cells are no level. Listed in
 *  the column's level order — the stored order when one exists, else Entry
 *  order (first appearance in the table), per seq 340. */
export interface VariableLevel {
  name: string;
  count: number;
  excluded: number;
}
/** A level's key: its trimmed text, lowercased — the form the stored order
 *  keeps, so "Male" and "male" share one position. The fast path returns
 *  an already-trimmed, already-lowercase ASCII value as itself (the
 *  common case in a large categorical column, scanned on every edit);
 *  anything else takes the exact trim/lowercase reading. */
export const levelKey = (value: string): string => {
  const n = value.length;
  if (n === 0) return value;
  const edge = (code: number) => code === 32 || (code >= 9 && code <= 13);
  if (edge(value.charCodeAt(0)) || edge(value.charCodeAt(n - 1))) return value.trim().toLowerCase();
  for (let i = 0; i < n; i++) {
    const code = value.charCodeAt(i);
    if (code > 127 || (code >= 65 && code <= 90)) return value.trim().toLowerCase();
  }
  return value;
};

/** A column's level keys in Entry order — first appearance scanning the
 *  rows top to bottom, blanks skipped. Type-agnostic: the raw entry record,
 *  which the stored order is built from. */
export function entryLevelKeys(data: TableData, name: string): string[] {
  const c = lastDataColumnIndex(data, name);
  if (c < 1) return [];
  const seen = new Set<string>();
  const keys: string[] = [];
  // `?? null`: a short row loaded from a file (readRows keeps its length)
  // reads undefined past its end — blank, like detectColumnType reads it.
  for (const row of data.rows) {
    const cell = row[c] ?? null;
    if (cell === null) continue;
    const k = levelKey(cell);
    if (k && !seen.has(k)) {
      seen.add(k);
      keys.push(k);
    }
  }
  return keys;
}

/** A categorical column's levels in their resolved order: the stored order
 *  first (levels whose rows are gone drop out), then any level not yet in
 *  it, in Entry order — so a new level always appends at the end. A column
 *  that isn't categorical, or has no levels, has no order. */
export function orderedLevelKeys(data: TableData, name: string): string[] {
  if (ownValue(variableTypesOf(data), name)?.type !== "categorical") return [];
  const entry = entryLevelKeys(data, name);
  const stored = ownValue(data.levelOrder, name);
  if (!stored) return entry;
  const resolved = stored.filter((k) => entry.includes(k));
  for (const k of entry) if (!resolved.includes(k)) resolved.push(k);
  return resolved;
}

export function categoricalLevels(data: TableData, name: string): VariableLevel[] {
  const c = lastDataColumnIndex(data, name);
  if (c < 1) return [];
  const excluded = new Set(data.excluded ?? []);
  const byKey = new Map<string, VariableLevel>();
  data.rows.forEach((row, r) => {
    const cell = row[c] ?? null;
    if (cell === null || cell.trim() === "") return;
    const key = cell.trim().toLowerCase();
    const level = byKey.get(key) ?? { name: cell.trim(), count: 0, excluded: 0 };
    if (excluded.has(`${r},${c}`)) level.excluded += 1;
    else level.count += 1;
    byKey.set(key, level);
  });
  return orderedLevelKeys(data, name)
    .map((k) => byKey.get(k))
    .filter((l): l is VariableLevel => l !== undefined);
}

/** Sets column `name`'s level order by hand (seq 340, Prism 11.2 Level
 *  Order): `order` holds level names in the wanted order — unknown names
 *  drop, duplicates collapse, and any level left out appends in Entry
 *  order, so a set can never lose a level. Returns `data` unchanged when
 *  the column doesn't exist, has no levels, or the order already holds. */
export function setLevelOrder(data: TableData, name: string, order: string[]): TableData {
  const c = lastDataColumnIndex(data, name);
  if (c < 1) return data;
  const entry = entryLevelKeys(data, name);
  const stored = ownValue(data.levelOrder, name);
  if (entry.length === 0) {
    if (!stored) return data;
    const { [name]: _dropped, ...rest } = data.levelOrder!;
    return { ...data, levelOrder: Object.keys(rest).length ? rest : undefined };
  }
  const seen = new Set<string>();
  const resolved: string[] = [];
  for (const key of order) {
    const k = levelKey(key);
    if (k && entry.includes(k) && !seen.has(k)) {
      seen.add(k);
      resolved.push(k);
    }
  }
  for (const k of entry) if (!seen.has(k)) resolved.push(k);
  const current = stored ?? entry;
  if (resolved.length === current.length && resolved.every((k, i) => k === current[i])) return data;
  return { ...data, levelOrder: { ...data.levelOrder, [name]: resolved } };
}

/** Moves the level at index `from` to index `to` in column `name`'s order —
 *  the drag-and-drop and step-button primitive (top/up/down/bottom are
 *  moves to 0 / from−1 / from+1 / last). Returns `data` unchanged when
 *  either index is out of range or the move goes nowhere. */
export function moveLevel(data: TableData, name: string, from: number, to: number): TableData {
  const order = orderedLevelKeys(data, name);
  // Whole-number indices only (sweep 139's moveStep rule): a fractional
  // or NaN index passed the bounds comparisons and splice truncated /
  // coerced it, silently moving a level the caller never named.
  if (!Number.isInteger(from) || !Number.isInteger(to)) return data;
  if (from < 0 || from >= order.length || to < 0 || to >= order.length || from === to) return data;
  const next = [...order];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return setLevelOrder(data, name, next);
}

/** One of Prism's sort presets for a column's levels (mv_format_data_table.htm
 *  §12): Entry, Name, Row or Frequency, each ascending or descending. Each
 *  is a one-time command that sets a new static order, never a rule that
 *  re-applies when data changes. Prism's docs don't define Entry vs Row
 *  operationally; Titer reads them as: Entry is the order levels entered
 *  the table — the stored order, once one exists (a new level appends);
 *  Row re-derives first-appearance order from the current rows, so it can
 *  differ from Entry after rows were deleted or inserted. Name sorts by
 *  display name; Frequency by row count (ties keep Entry order). */
export type LevelOrderPreset = "entry" | "name" | "row" | "frequency";
export function sortLevelOrder(
  data: TableData,
  name: string,
  preset: LevelOrderPreset,
  direction: "asc" | "desc",
): TableData {
  const entry = entryLevelKeys(data, name);
  if (entry.length === 0) return data;
  if (ownValue(variableTypesOf(data), name)?.type !== "categorical") return data;
  const dir = direction === "desc" ? -1 : 1;
  let order: string[];
  switch (preset) {
    case "entry":
      // The stored order, once one exists: Entry is the order levels
      // entered the table, and the stored order is that record.
      order = orderedLevelKeys(data, name);
      if (direction === "desc") order.reverse();
      break;
    case "row":
      order = [...entry];
      if (direction === "desc") order.reverse();
      break;
    case "name": {
      const display = new Map(categoricalLevels(data, name).map((l) => [levelKey(l.name), l.name]));
      order = [...entry].sort((a, b) => dir * (display.get(a) ?? a).localeCompare(display.get(b) ?? b));
      break;
    }
    case "frequency": {
      const counts = new Map(
        categoricalLevels(data, name).map((l) => [levelKey(l.name), l.count + l.excluded]),
      );
      // A direction-aware comparator, not a reverse: ties keep Entry order
      // in both directions.
      order = [...entry].sort((a, b) => dir * ((counts.get(a) ?? 0) - (counts.get(b) ?? 0)));
      break;
    }
  }
  return setLevelOrder(data, name, order);
}

/** Maintains the stored level orders after an edit (the store funnel calls
 *  it beside refreshVariableTypes): a level whose rows are gone drops out,
 *  a new level appends at the end, a deleted column takes its order with
 *  it. Returns `data` unchanged when nothing moves, so the funnel can call
 *  it on every edit without minting undo steps. */
export function refreshLevelOrder(data: TableData): TableData {
  if (!data.levelOrder) return data;
  let changed = false;
  const next: Record<string, string[]> = {};
  for (const [name, stored] of Object.entries(data.levelOrder)) {
    if (!data.columns.slice(1).includes(name)) {
      changed = true;
      continue;
    }
    const entry = entryLevelKeys(data, name);
    const seen = new Set<string>();
    const kept: string[] = [];
    for (const raw of stored) {
      const k = levelKey(raw);
      if (k && entry.includes(k) && !seen.has(k)) {
        seen.add(k);
        kept.push(k);
      }
    }
    const resolved = [...kept];
    for (const k of entry) if (!seen.has(k)) resolved.push(k);
    if (resolved.length === 0) {
      changed = true;
      continue;
    }
    setOwnValue(next, name, resolved);
    if (resolved.length !== stored.length || resolved.some((k, i) => k !== stored[i])) changed = true;
  }
  return changed ? { ...data, levelOrder: Object.keys(next).length ? next : undefined } : data;
}

/** A stored `levelOrder` record, put straight: only entries naming a data
 *  column with an array of level names survive — a hand-edited file
 *  holding a non-array, non-string entries, or an entry for a column that
 *  is gone loses that entry on its own, never the table. Keys are
 *  normalized and de-duplicated; an entry that normalizes to nothing drops. */
export function readLevelOrder(raw: unknown, columns: string[]): Record<string, string[]> | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const out: Record<string, string[]> = {};
  for (const [name, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!columns.slice(1).includes(name)) continue;
    if (!Array.isArray(v)) continue;
    const seen = new Set<string>();
    const keys: string[] = [];
    for (const item of v) {
      if (typeof item !== "string") continue;
      const k = levelKey(item);
      if (k && !seen.has(k)) {
        seen.add(k);
        keys.push(k);
      }
    }
    if (keys.length) setOwnValue(out, name, keys);
  }
  return Object.keys(out).length ? out : undefined;
}

/** Renames one level of column `name`: every row holding it (any case) takes
 *  the new name. Renaming onto another level merges the two — that is how a
 *  typo ("Mael") is folded into its level ("Male"). Exclusions stay: they
 *  are positions, and no row moves. The stored level order follows the
 *  rename: the renamed level keeps its position, and on a merge the
 *  surviving level keeps its position while the folded key drops.
 *  Returns `data` unchanged when the column or the level doesn't exist, or
 *  the new name is blank or the same level in another case. */
export function renameLevel(data: TableData, name: string, oldLevel: string, newLevel: string): TableData {
  const c = lastDataColumnIndex(data, name);
  const clean = newLevel.trim();
  if (c < 1 || !clean || clean.toLowerCase() === oldLevel.trim().toLowerCase()) return data;
  let changed = false;
  const rows = data.rows.map((row) => {
    const cell = row[c] ?? null;
    if (cell !== null && cell.trim().toLowerCase() === oldLevel.trim().toLowerCase()) {
      changed = true;
      const next = [...row];
      next[c] = clean;
      return next;
    }
    return row;
  });
  if (!changed) return data;
  const order = ownValue(data.levelOrder, name);
  let levelOrder = data.levelOrder;
  if (order) {
    const oldKey = levelKey(oldLevel);
    const newKey = levelKey(clean);
    const idx = order.indexOf(oldKey);
    if (idx >= 0) {
      if (order.includes(newKey)) {
        levelOrder = { ...data.levelOrder, [name]: order.filter((k) => k !== oldKey) };
      } else {
        const next = [...order];
        next[idx] = newKey;
        levelOrder = { ...data.levelOrder, [name]: next };
      }
    }
  }
  return { ...data, rows, levelOrder };
}

/** The table's chosen row-label source: the stored `labelVariable` when it
 *  names a data column whose resolved type is Label — a column set to
 *  another type afterwards stops being the source until it is a label
 *  again, so a stale choice never labels points with analysis values. A
 *  table nobody typed yet has no source at all. */
export function labelVariableOf(data: TableData): string | undefined {
  if (data.variableTypes === undefined) return undefined;
  const name = data.labelVariable;
  if (name === undefined) return undefined;
  return ownValue(variableTypesOf(data), name)?.type === "label" ? name : undefined;
}

/** The values a graph shows beside its points: the chosen label variable's
 *  cells, row by row, or the row titles when none is chosen. A blank label
 *  cell reads as a blank title, so pointLabels falls back to "Row N". */
export function rowLabelsOf(data: TableData): (string | null)[] {
  const name = labelVariableOf(data);
  if (name === undefined) return data.rows.map((row) => row[0] ?? null);
  const c = lastDataColumnIndex(data, name);
  return data.rows.map((row) => row[c] ?? null);
}

/** Chooses (or clears, with `undefined`) the table's row-label source.
 *  Setting one only sticks when it names a label-typed column; anything
 *  else — a categorical or continuous column, an unknown name — is a no-op,
 *  so a label variable is the only thing that can label a graph's points. */
export function setLabelVariable(data: TableData, name: string | undefined): TableData {
  if (name === undefined) {
    return data.labelVariable === undefined ? data : { ...data, labelVariable: undefined };
  }
  if (data.variableTypes === undefined) return data;
  if (ownValue(variableTypesOf(data), name)?.type !== "label") return data;
  return data.labelVariable === name ? data : { ...data, labelVariable: name };
}

/** The levels of categorical column `name` starting with `prefix`
 *  (case-insensitive), in level order — the autocomplete suggestions while
 *  typing a category. A level that is exactly what was typed is not
 *  suggested back, and a non-categorical or unknown column suggests nothing. */
export function levelSuggestions(data: TableData, name: string, prefix: string): string[] {
  if (data.variableTypes === undefined) return [];
  if (ownValue(variableTypesOf(data), name)?.type !== "categorical") return [];
  const clean = prefix.trim().toLowerCase();
  return categoricalLevels(data, name)
    .map((l) => l.name)
    .filter((level) => level.toLowerCase().startsWith(clean) && level.toLowerCase() !== clean);
}

/** A stored `variableTypes` record, put straight: only entries naming a
 *  data column with a known type survive — a hand-edited file holding a
 *  bogus type, a Title-column entry, or an entry for a column that is
 *  gone loses that entry on its own, never the table. */
export function readVariableTypes(raw: unknown, columns: string[]): Record<string, VariableTypeInfo> | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const out: Record<string, VariableTypeInfo> = {};
  for (const [name, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!columns.slice(1).includes(name)) continue;
    if (typeof v !== "object" || v === null || Array.isArray(v)) continue;
    const type = (v as Record<string, unknown>).type;
    if (!isVariableType(type)) continue;
    setOwnValue(out, name, { type, manual: (v as Record<string, unknown>).manual === true });
  }
  return Object.keys(out).length ? out : undefined;
}
