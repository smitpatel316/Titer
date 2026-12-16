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
//   - Timestamps/durations, by exact key name only:
//     createdAt/updatedAt/modifiedAt/...At (camelCase and snake_case),
//     elapsedMs/durationMs-style counters, and a numeric `at` (the
//     store's Date.now() stamp on graph updates). Substring matches
//     are deliberately NOT used: real option fields such as
//     `xElapsedFormat` must survive normalization, and meaningful
//     state such as `revision` is compared, not dropped.
//   - Object key order: keys are sorted recursively. Array order is
//     significant and preserved.

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Store `genId` shapes: a word prefix, an underscore, 8 base36 chars. */
const GENERATED_ID_RE = /\b[a-zA-Z][a-zA-Z0-9]*_[0-9a-z]{8}\b/g;

const DROP_KEY_RES: readonly RegExp[] = [
  /(^|_)(created|updated|modified|deleted|started|finished|completed)(At|_at)$/,
  /^(elapsed|duration)(Ms|Seconds|_ms|_seconds)?$/i,
  /^timestamp(s)?$/i,
  /^runtime(Ms|Seconds)?$/i,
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
 * (whole values, substrings, and object keys), in sorted-key
 * traversal order — the order placeholders are assigned in, so equal
 * structures get equal placeholders regardless of the random id
 * suffixes. Exported so lanes can assert normalization removed them.
 */
export function collectGeneratedIds(value: unknown): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const addFrom = (text: string): void => {
    for (const m of text.matchAll(UUID_RE)) {
      if (!seen.has(m[0])) { seen.add(m[0]); found.push(m[0]); }
    }
    for (const m of text.matchAll(GENERATED_ID_RE)) {
      if (!seen.has(m[0])) { seen.add(m[0]); found.push(m[0]); }
    }
  };
  const visit = (v: unknown): void => {
    if (typeof v === "string") {
      addFrom(v);
      return;
    }
    if (Array.isArray(v)) {
      for (const item of v) visit(item);
      return;
    }
    if (v !== null && typeof v === "object") {
      for (const key of Object.keys(v).sort()) {
        const child = (v as Record<string, unknown>)[key];
        if (isDroppedKey(key, child)) continue;
        addFrom(key);
        visit(child);
      }
    }
  };
  visit(value);
  return found;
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
        out[isGeneratedIdString(key) ? replaceInString(key) : key] = visit(child);
      }
      return out;
    }
    return v;
  };
  return visit(value);
}

