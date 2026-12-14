/// <reference types="node" />
// Normalization for cross-route comparison (L0): make two payloads that
// differ only in generated ids, timestamps, durations, or key order
// compare equal — without ever altering a fitted numeric value.
//
// What is normalized:
//   - Generated ids: store ids look like `<type>_<base36-8>` (see
//     `genId` in src/store/use-project-store.tsx: "table_ab12cd34",
//     "graph_...", "drawing_...") and MCP results carry them in
//     `table_id` / `analysis_id` style fields and id substrings. Each
//     distinct generated id is replaced by a stable structural
//     placeholder (`<generated-id:1>`, ...), assigned in sorted-key
//     traversal order so equal structures get equal placeholders.
//     Caller-supplied stable ids (e.g. project_id "project-1") are
//     left alone — only id-shaped strings are replaced.
//   - Timestamps/durations/presentation counters, by key name:
//     createdAt/updatedAt/modifiedAt/...At, *elapsed*, *duration*,
//     and a numeric `at` (the store's Date.now() stamp on graph
//     updates). Fitted values never live under these keys.
//   - Object key order: keys are sorted recursively. Array order is
//     significant and preserved.

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Store `genId` shapes: a word prefix, an underscore, 8 base36 chars. */
const GENERATED_ID_RE = /\b[a-zA-Z][a-zA-Z0-9]*_[0-9a-z]{8}\b/g;

const DROP_KEY_RES: readonly RegExp[] = [
  /(^|_)(created|updated|modified|deleted|started|finished|completed)At$/,
  /elapsed/i,
  /duration/i,
  /^timestamp(s)?$/i,
  /^runtime(Ms|Seconds)?$/i,
  /^revision$/,
];

function isGeneratedIdString(value: string): boolean {
  return /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(value) || /\b[a-zA-Z][a-zA-Z0-9]*_[0-9a-z]{8}\b/.test(value);
}

function isDroppedKey(key: string, value: unknown): boolean {
  if (key === "at" && typeof value === "number") return true;
  return DROP_KEY_RES.some((re) => re.test(key));
}

/**
 * Collect the generated-id strings appearing anywhere in `value`
 * (whole values and substrings), sorted for stable placeholder
 * assignment. Exported so lanes can assert normalization removed them.
 */
export function collectGeneratedIds(value: unknown): string[] {
  const found = new Set<string>();
  const visit = (v: unknown): void => {
    if (typeof v === "string") {
      for (const m of v.matchAll(UUID_RE)) found.add(m[0]);
      for (const m of v.matchAll(GENERATED_ID_RE)) found.add(m[0]);
      return;
    }
    if (Array.isArray(v)) {
      for (const item of v) visit(item);
      return;
    }
    if (v !== null && typeof v === "object") {
      for (const key of Object.keys(v).sort()) {
        if (!isDroppedKey(key, (v as Record<string, unknown>)[key])) visit((v as Record<string, unknown>)[key]);
      }
    }
  };
  visit(value);
  return [...found].sort();
}

/** Deeply normalize a payload for cross-route comparison. Numbers are
 *  returned untouched (fitted values must compare by value, via the
 *  harness tolerance — never by rewriting). */
export function normalizeForCompare(value: unknown): unknown {
  const ids = collectGeneratedIds(value);
  const placeholder = new Map(ids.map((id, i) => [id, `<generated-id:${i + 1}>`]));
  const replaceInString = (s: string): string => {
    let out = s;
    for (const [id, ph] of placeholder) out = out.split(id).join(ph);
    return out;
  };
  const visit = (v: unknown): unknown => {
    if (typeof v === "string") return isGeneratedIdString(v) ? replaceInString(v) : v;
    if (Array.isArray(v)) return v.map(visit);
    if (v !== null && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(v).sort()) {
        const child = (v as Record<string, unknown>)[key];
        if (isDroppedKey(key, child)) continue;
        out[key] = visit(child);
      }
      return out;
    }
    return v;
  };
  return visit(value);
}

/**
 * The project id a result payload names, if it carries one
 * (`project_id` in MCP results). Useful when a lane compares result
 * envelopes whose project ids differ by window but whose payloads
 * should still match after normalization.
 */
export function projectIdOf(value: unknown): string | undefined {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const pid = (value as Record<string, unknown>).project_id;
    if (typeof pid === "string") return pid;
  }
  return undefined;
}

/** The created node id a result payload names (`table_id`,
 *  `analysis_id`, `graph_id`, `figure_id`), if any. */
export function resultIdOf(value: unknown): string | undefined {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const rec = value as Record<string, unknown>;
    for (const key of ["table_id", "analysis_id", "graph_id", "figure_id", "id"]) {
      const found = rec[key];
      if (typeof found === "string") return found;
    }
  }
  return undefined;
}
