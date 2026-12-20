// Resize Graph (seq 356, Prism): scale the graph AND its fonts and
// symbols together, unlike stretching an axis (frame only). Pure, so
// the Format panel buttons and the checks share one rule.

import { GRAPH_LIMITS, type GraphOptions } from "../store/types";

const clamp = (v: number, { min, max }: { min: number; max: number }) =>
  Math.min(max, Math.max(min, v));

/** The options scaled by `factor`: frame, base font and point size
 *  move together, each clamped to its own limits. A factor of 1 (or a
 *  non-finite one) returns the options unchanged. */
export function scaledGraphOptions(
  options: GraphOptions,
  factor: number,
): Partial<GraphOptions> {
  if (!Number.isFinite(factor) || factor <= 0 || factor === 1) return {};
  return {
    width: Math.round(clamp(options.width * factor, GRAPH_LIMITS.width)),
    height: Math.round(clamp(options.height * factor, GRAPH_LIMITS.height)),
    fontSize: Math.round(clamp(options.fontSize * factor, GRAPH_LIMITS.fontSize) * 10) / 10,
    pointSize: Math.round(clamp(options.pointSize * factor, GRAPH_LIMITS.pointSize) * 10) / 10,
  };
}
