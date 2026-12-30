// Sweep194 guard: a calculator must never report ok:true with a
// non-finite numeric field or a NaN/Infinity rendered into its table
// (fabricated success at extreme magnitudes). Wrap every ok:true
// return in the Batches 128-143 engines; overflow then fails loudly
// with a named reason instead of displaying NaN/Infinity as a result.
const NONFINITE_TEXT = /(^|[^A-Za-z])(NaN|Infinity)([^A-Za-z]|$)/;

function deepFinite(value: unknown): boolean {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") return !NONFINITE_TEXT.test(value);
  if (Array.isArray(value)) return value.every(deepFinite);
  if (value !== null && typeof value === "object") {
    return Object.values(value).every(deepFinite);
  }
  return true;
}

export function finiteOk<T extends { ok: true }>(
  result: T,
): T | { ok: false; error: string } {
  return deepFinite(result)
    ? result
    : { ok: false, error: "Result is not finite; check input magnitudes." };
}
