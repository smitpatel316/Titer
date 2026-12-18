// Venn circle geometry, ported from Graphitix's
// `js/shared/vennGeometryModel.js` at commit
// 6cd6fe88f7b9cd31f741fef3007a01912e0b64fa (michelwassef/Graphitix, MIT
// License, © 2026 Michel Wassef — see THIRD-PARTY-NOTICES.md). The
// algorithms (lens area, bisection for a target overlap, trilateration)
// are unchanged; the upstream file's debug logging is dropped because
// Titer has no shared debug bus, and every function takes and returns
// plain typed values instead of the upstream namespace object.

const OVERFLOW_AREA_EPSILON = 1e-7;

/** The lens area two circles of radii `r1`, `r2` with centres `d` apart overlap. */
export function circleIntersectionArea(r1: number, r2: number, d: number): number {
  if (!Number.isFinite(r1) || !Number.isFinite(r2) || !Number.isFinite(d) || r1 <= 0 || r2 <= 0 || d < 0) return 0;
  if (d >= r1 + r2) return 0;
  if (d <= Math.abs(r1 - r2)) return Math.PI * Math.min(r1, r2) ** 2;
  const a = 2 * Math.acos(Math.min(1, Math.max(-1, (r1 * r1 + d * d - r2 * r2) / (2 * r1 * d))));
  const b = 2 * Math.acos(Math.min(1, Math.max(-1, (r2 * r2 + d * d - r1 * r1) / (2 * r2 * d))));
  return 0.5 * r1 * r1 * (a - Math.sin(a)) + 0.5 * r2 * r2 * (b - Math.sin(b));
}

/** The centre distance at which two circles overlap by `target` area (bisection). */
export function distanceForOverlap(r1: number, r2: number, target: number): number {
  if (!Number.isFinite(r1) || !Number.isFinite(r2) || r1 < 0 || r2 < 0) return 0;
  // A zero-radius set has no area to overlap: it touches the other
  // circle from outside (seq939 pin), it does not sit on its centre.
  if (r1 === 0 || r2 === 0) return r1 + r2;
  if (!Number.isFinite(target)) target = 0;
  const maxA = Math.PI * Math.min(r1, r2) ** 2;
  const t = Math.max(0, Math.min(target, maxA));
  let lo = Math.max(0, Math.abs(r1 - r2));
  let hi = r1 + r2;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    const area = circleIntersectionArea(r1, r2, m);
    if (area > t) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/** Three centres from their pairwise distances: A at the origin, B on the x-axis. */
export function trilaterate(dAB: number, dAC: number, dBC: number) {
  const x = (dAB * dAB + dAC * dAC - dBC * dBC) / (2 * (dAB || 1e-6));
  const y2 = dAC * dAC - x * x;
  return { Ax: 0, Ay: 0, Bx: dAB, By: 0, Cx: x, Cy: Math.sqrt(Math.max(0, y2)) };
}

export interface VennLayout {
  Ax: number;
  Ay: number;
  Bx: number;
  By: number;
  Cx: number;
  Cy: number;
  rA: number;
  rB: number;
  rC: number;
  dAB: number;
  dAC: number;
  dBC: number;
}

/**
 * Area-proportional 2–3 set layout from counts: each set's radius makes its
 * circle's area its total (`nA`…), and each centre distance makes the pair's
 * lens area its pairwise total (`nAB`…, triple-region members included).
 * Not every count triple is realizable by three circles; the placement then
 * still honours A and B and puts C as close as trilateration allows.
 */
export function layoutFromCounts(nA: number, nB: number, nC: number, nAB: number, nAC: number, nBC: number): VennLayout {
  const count = (n: number) => (Number.isFinite(n) ? Math.max(n, 0) : 0);
  const rA = Math.sqrt(count(nA) / Math.PI);
  const rB = Math.sqrt(count(nB) / Math.PI);
  const rC = Math.sqrt(count(nC) / Math.PI);
  const dAB = distanceForOverlap(rA, rB, count(nAB));
  const dAC = distanceForOverlap(rA, rC, count(nAC));
  const dBC = distanceForOverlap(rB, rC, count(nBC));
  return { ...trilaterate(dAB, dAC, dBC), rA, rB, rC, dAB, dAC, dBC };
}

export interface VennRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function normalizeVennRect(rect: VennRect | null | undefined): VennRect | null {
  if (!rect || !Number.isFinite(rect.x) || !Number.isFinite(rect.y) || !Number.isFinite(rect.width) || !Number.isFinite(rect.height)) {
    return null;
  }
  return { x: rect.x, y: rect.y, width: Math.max(0, rect.width), height: Math.max(0, rect.height) };
}

export function expandVennRect(rect: VennRect | null | undefined, padding = 0): VennRect | null {
  const normalized = normalizeVennRect(rect);
  if (!normalized) return null;
  const pad = Math.max(0, Number(padding) || 0);
  return { x: normalized.x - pad, y: normalized.y - pad, width: normalized.width + pad * 2, height: normalized.height + pad * 2 };
}

export function vennRectOverlapArea(a: VennRect | null | undefined, b: VennRect | null | undefined): number {
  const left = normalizeVennRect(a);
  const right = normalizeVennRect(b);
  if (!left || !right) return 0;
  const width = Math.min(left.x + left.width, right.x + right.width) - Math.max(left.x, right.x);
  const height = Math.min(left.y + left.height, right.y + right.height) - Math.max(left.y, right.y);
  return width > 0 && height > 0 ? width * height : 0;
}

export function vennRectsOverlap(a: VennRect | null | undefined, b: VennRect | null | undefined, gap = 0): boolean {
  const left = expandVennRect(a, Math.max(0, Number(gap) || 0) / 2);
  const right = expandVennRect(b, Math.max(0, Number(gap) || 0) / 2);
  return vennRectOverlapArea(left, right) > 0;
}

export function vennRectOverflowArea(rect: VennRect | null | undefined, bounds: VennRect | null | undefined): number {
  const normalized = normalizeVennRect(rect);
  const normalizedBounds = normalizeVennRect(bounds);
  if (!normalized || !normalizedBounds) return 0;
  const area = normalized.width * normalized.height;
  const containedArea = vennRectOverlapArea(normalized, normalizedBounds);
  const overflowArea = Math.max(0, area - containedArea);
  return overflowArea > OVERFLOW_AREA_EPSILON ? overflowArea : 0;
}
