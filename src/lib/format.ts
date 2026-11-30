// How numbers and P values are written everywhere (results, graph notes, brackets), and
// names in menus and pickers.
import { loadPValueDigits, loadPValueFormat, pValueThreshold } from "./preferences";

/** A number as Titer shows it: 4 significant figures, "—" when missing; under 0.0001, always
 *  in e notation ("1.559e-7"), as one note may hold 0.0003551 and 0.0000001559. */
export function num(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  // A one-sided 95% CI is open on one side.
  if (!Number.isFinite(value)) return value > 0 ? "∞" : "−∞";
  if (value !== 0 && Math.abs(value) < 1e-4) return value.toExponential(3).replace(/\.?0+e/, "e");
  return Number.isInteger(value) ? String(value) : Number(value.toPrecision(4)).toString();
}

/** An exact P value in the preferred decimal places (seq 225 remainder
 *  L12): 4 places by default, so 0.01234 reads "0.0123". Below half the
 *  smallest value those places can show it goes scientific ("1.234e-5"),
 *  so a tiny P never reads as a flat "0.0000". Pure. */
export function formatExactP(p: number, digits: number = loadPValueDigits()): string {
  if (p === 0) return "0";
  const places = Math.min(6, Math.max(0, Math.round(digits)));
  if (p < 0.5 * 10 ** -places) return p.toExponential(places > 0 ? places - 1 : 0);
  return p.toFixed(places);
}

/** A P value: like `num`, but "<0.0001" below the preferred threshold
 *  (seq 225 remainder L12) — "<0.001", or the exact value when the format
 *  is exact. The default threshold is 0.0001, as before. */
export const pValue = (p: number | null | undefined) => {
  const threshold = pValueThreshold(loadPValueFormat());
  if (p != null && threshold > 0 && p < threshold) return `<${threshold}`;
  if (p == null || Number.isNaN(p)) return "—";
  if (!Number.isFinite(p)) return p > 0 ? "∞" : "−∞";
  return threshold === 0 ? formatExactP(p) : num(p);
};

/** "P = 0.0123", or "P < 0.0001", for notes on a graph. */
export const pText = (p: number | null | undefined) => {
  const threshold = pValueThreshold(loadPValueFormat());
  if (p != null && threshold > 0 && p < threshold) return `P < ${threshold}`;
  if (p == null || Number.isNaN(p)) return "P = —";
  return `P = ${threshold === 0 ? formatExactP(p) : num(p)}`;
};

/** "p=0.0123", or "p<0.0001": the bracket label that names the P value plainly. */
export const pEquals = (p: number | null | undefined) => {
  const threshold = pValueThreshold(loadPValueFormat());
  if (p != null && threshold > 0 && p < threshold) return `p<${threshold}`;
  if (p == null || Number.isNaN(p)) return "p=—";
  return `p=${threshold === 0 ? formatExactP(p) : num(p)}`;
};

export const isSignificant = (p: number | null | undefined): p is number => p != null && !Number.isNaN(p) && p < 0.05;

/** A line's equation as results and graphs write it: "Y = 2.927*X − 0.3322" (no intercept
 *  through the origin, or of 0). */
export function lineEquation(slope: number, intercept: number | null | undefined): string {
  const term = `Y = ${num(slope)}*X`;
  return !intercept ? term : `${term} ${intercept < 0 ? "−" : "+"} ${num(Math.abs(intercept))}`;
}

/** "A, B and C": a list as a sentence says it. */
export const andList = (items: string[]) =>
  items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : (items[0] ?? "");

/** A number placed by hand (a drag, a click on a graph): 6 significant figures, finer than
 *  a pixel, so a file keeps 0.136429, not 0.13642857142857143. */
export const placed = (n: number) => Number(n.toPrecision(6));

/** Prism's summary of a P value: "****" (below 0.0001) to "*" (below 0.05), else
 *  "ns"; "—" when there is none. */
export function pStars(p: number | null | undefined): string {
  if (p == null || Number.isNaN(p)) return "—";
  return p < 0.0001 ? "****" : p < 0.001 ? "***" : p < 0.01 ? "**" : p < 0.05 ? "*" : "ns";
}

// Small words stay lowercase inside a title, as in macOS menus.
const MINOR = new Set(["a", "an", "and", "as", "at", "by", "for", "in", "of", "on", "or", "the", "to", "vs"]);

/** A name as menus, pickers and labels show it ("Compare One Group to a Value"): each
 *  word capitalized, hyphenated parts too, except small words inside and one-letter
 *  symbols ("t"). Capitals already there ("ANOVA") stay. */
export function titleCase(text: string): string {
  return text.replace(/[A-Za-z][\w']*/g, (word, at: number) =>
    at > 0 && (MINOR.has(word) || word.length === 1) ? word : word[0].toUpperCase() + word.slice(1),
  );
}
