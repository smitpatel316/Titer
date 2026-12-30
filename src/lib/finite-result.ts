// Sweep194 guard (extended batch-by-batch since; every Batch
// 128-190 workbench engine wraps its ok:true returns in it as of
// sweep196): a calculator must never report ok:true with a
// non-finite numeric field or a NaN/Infinity rendered into its table
// (fabricated success at extreme magnitudes). Wrap every ok:true
// return in new workbench engines; overflow then fails loudly
// with a named reason instead of displaying NaN/Infinity as a result.
const NONFINITE_TEXT = /(^|[^A-Za-z])(NaN|Infinity)([^A-Za-z]|$)/;

function deepFinite(value: unknown): boolean {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") return !NONFINITE_TEXT.test(value);
  if (Array.isArray(value)) return value.every(deepFinite);
  if (value !== null && typeof value === "object") {
    return Object.values(value).every(deepFinite);
  }
  // boolean/null are legitimate result fields; undefined, functions,
  // symbols and bigints are not (an undefined numeric field would
  // silently vanish from the MCP JSON while ok:true stands).
  return typeof value === "boolean" || value === null;
}

export function finiteOk<T extends { ok: true }>(
  result: T,
): T | { ok: false; error: string } {
  return deepFinite(result)
    ? result
    : { ok: false, error: "Result is not finite; check input magnitudes." };
}
