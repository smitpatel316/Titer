/// <reference types="node" />
// Minimal cross-route equivalence harness (L0). Mirrors the repo's
// node-run test conventions (see tests/workflows.ts `check`): register
// cases with `test(name, fn)`, run the file directly with
// `node --import tsx tests/equiv/<lane>.ts`, exit code is the verdict.
//
// Route capture: `captureRoute` turns a route's outcome into a plain
// record — { status: "ok", value } or { status: "error", name,
// message, code? } — so failure shapes compare across routes instead
// of throwing out of the comparison. `compareRoutes` normalizes each
// ok-value (tests/equiv/normalize.ts) and deep-compares with a
// relative tolerance (default 1e-9, applied to fitted-result numbers
// only: any subtree under a `params`-named key — analysisParams,
// step params — compares EXACTLY, zero tolerance, because route
// inputs must be identical, not merely close; Low#73), printing the
// first differing path per route pair.

import { normalizeForCompare } from "./normalize";

export type RouteResult =
  | { route: string; status: "ok"; value: unknown }
  | { route: string; status: "error"; name: string; message: string; code?: string };

export interface RouteComparison {
  label: string;
  equivalent: boolean;
  /** Exact first-diff lines per disagreeing route (empty when equal). */
  diffs: string[];
}

type TestFn = () => void | Promise<void>;
const registry: { name: string; fn: TestFn }[] = [];

export function test(name: string, fn: TestFn): void {
  registry.push({ name, fn });
}

export function ok(cond: unknown, message?: string): asserts cond {
  if (!cond) throw new Error(message ?? `expected a truthy value, got ${JSON.stringify(cond)}`);
}

export function equal<T>(actual: T, expected: T, message?: string): void {
  if (!Object.is(actual, expected)) {
    throw new Error(message ?? `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function kindOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (value instanceof Date) return "date";
  if (value instanceof Map) return "map";
  if (value instanceof Set) return "set";
  return typeof value;
}

/** First exact difference between two values, or null when deeply
 *  equal (numbers within relTol count as equal). Path syntax: $.a[0].b */
export function firstDiff(
  actual: unknown,
  expected: unknown,
  path = "$",
  relTol = 1e-9,
  absTol = 0,
): string | null {
  if (typeof actual === "number" && typeof expected === "number") {
    if (Object.is(actual, expected)) return null;
    // Non-finite values are equal only to themselves (handled above):
    // a relTol scaled by Infinity would otherwise forgive any value.
    if (!Number.isFinite(actual) || !Number.isFinite(expected)) {
      return `${path}: ${actual} !== ${expected} (relTol ${relTol})`;
    }
    const tolerance = absTol + relTol * Math.max(Math.abs(actual), Math.abs(expected));
    return Math.abs(actual - expected) <= tolerance
      ? null
      : `${path}: ${actual} !== ${expected} (relTol ${relTol})`;
  }
  if (actual instanceof Date && expected instanceof Date) {
    return actual.getTime() === expected.getTime()
      ? null
      : `${path}: ${actual.toISOString()} !== ${expected.toISOString()}`;
  }
  if (actual instanceof Map || expected instanceof Map || actual instanceof Set || expected instanceof Set) {
    return `${path}: Map/Set values are not comparable payloads — convert to plain data first`;
  }
  if (kindOf(actual) !== kindOf(expected)) {
    return `${path}: type ${kindOf(actual)} !== ${kindOf(expected)} (${JSON.stringify(actual)} vs ${JSON.stringify(expected)})`;
  }
  if (Array.isArray(actual) && Array.isArray(expected)) {
    if (actual.length !== expected.length) {
      return `${path}: length ${actual.length} !== ${expected.length}`;
    }
    for (let i = 0; i < actual.length; i++) {
      const diff = firstDiff(actual[i], expected[i], `${path}[${i}]`, relTol, absTol);
      if (diff) return diff;
    }
    return null;
  }
  if (actual !== null && typeof actual === "object") {
    const a = actual as Record<string, unknown>;
    const b = expected as Record<string, unknown>;
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    for (const key of keys) {
      if (!(key in a)) return `${path}.${key}: missing in actual (expected ${JSON.stringify(b[key])})`;
      if (!(key in b)) return `${path}.${key}: unexpected in actual (${JSON.stringify(a[key])})`;
      // Low#73: parameter inputs compare exactly. A params-named key
      // zeroes the tolerance for its whole subtree (the recursion
      // carries relTol=0 downward); fitted fields elsewhere keep it.
      const exactParams = /params/i.test(key);
      const diff = firstDiff(a[key], b[key], `${path}.${key}`, exactParams ? 0 : relTol, exactParams ? 0 : absTol);
      if (diff) return diff;
    }
    return null;
  }
  return Object.is(actual, expected) ? null : `${path}: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`;
}

export function deepEqual(actual: unknown, expected: unknown, message?: string): void {
  const diff = firstDiff(actual, expected, "$", 0, 0);
  if (diff) throw new Error(message ?? `deepEqual failed — first difference at ${diff}`);
}

export function deepClose(
  actual: unknown,
  expected: unknown,
  options: { relTol?: number; absTol?: number; message?: string } = {},
): void {
  const diff = firstDiff(actual, expected, "$", options.relTol ?? 1e-9, options.absTol ?? 0);
  if (diff) throw new Error(options.message ?? `deepClose failed — first difference at ${diff}`);
}

/** Run one route and capture its outcome as a comparable record. */
export async function captureRoute<T>(route: string, fn: () => T | Promise<T>): Promise<RouteResult> {
  try {
    return { route, status: "ok", value: await fn() };
  } catch (err) {
    const rec = (err ?? {}) as { name?: unknown; message?: unknown; code?: unknown };
    return {
      route,
      status: "error",
      name: typeof rec.name === "string" ? rec.name : "Error",
      message: err instanceof Error ? err.message : String(err),
      ...(typeof rec.code === "string" ? { code: rec.code } : {}),
    };
  }
}

function comparableOf(result: RouteResult): unknown {
  // Both shapes are wrapped so an ok-value that happens to look like
  // an error record can never compare equal to a thrown error. Error
  // messages are normalized too: production messages embed generated
  // ids ("No table with id ..."), which differ per route by design.
  if (result.status === "ok") return { status: "ok", value: normalizeForCompare(result.value) };
  return {
    status: "error",
    name: result.name,
    message: normalizeForCompare(result.message),
    ...(result.code ? { code: result.code } : {}),
  };
}

/**
 * Compare every route's captured result against the first route's,
 * after normalization. Prints exact diffs. Returns equivalence plus
 * the diff lines; throws only when fewer than two routes are given
 * (comparing nothing must never report equivalence) — a lane pinning
 * a DIVERGENCE asserts on the returned diffs instead of going red.
 */
export function compareRoutes(
  label: string,
  resultsByRoute: Record<string, RouteResult>,
  options: { relTol?: number } = {},
): RouteComparison {
  const relTol = options.relTol ?? 1e-9;
  const entries = Object.entries(resultsByRoute);
  const diffs: string[] = [];
  if (entries.length < 2) throw new Error(`compareRoutes (${label}): need at least two routes, got ${entries.length}`);
  const [baseRoute, base] = entries[0]!;
  const baseValue = comparableOf(base);
  for (const [route, result] of entries.slice(1)) {
    const diff = firstDiff(comparableOf(result), baseValue, "$", relTol, 0);
    if (diff) diffs.push(`${route} vs ${baseRoute}: ${diff}`);
  }
  if (diffs.length > 0) {
    console.log(`DIVERGENCE ${label}:`);
    for (const line of diffs) console.log(`  ${line}`);
  } else {
    console.log(`equivalent ${label}: ${entries.map(([r]) => r).join(" = ")}`);
  }
  return { label, equivalent: diffs.length === 0, diffs };
}

/** compareRoutes that throws on any divergence (the asserting form). */
export function assertRoutesEquivalent(
  label: string,
  resultsByRoute: Record<string, RouteResult>,
  options: { relTol?: number } = {},
): RouteComparison {
  const comparison = compareRoutes(label, resultsByRoute, options);
  if (!comparison.equivalent) {
    throw new Error(`routes diverge (${label}):\n${comparison.diffs.map((d) => `  ${d}`).join("\n")}`);
  }
  return comparison;
}

export async function runAll(): Promise<number> {
  if (registry.length === 0) {
    console.log("FAIL equiv harness: no tests registered");
    return 1;
  }
  let failures = 0;
  for (const { name, fn } of registry) {
    try {
      await fn();
      console.log(`ok   ${name}`);
    } catch (err) {
      failures++;
      const message = err instanceof Error ? err.message : String(err);
      console.log(`FAIL ${name} — ${message}`);
    }
  }
  console.log(`equiv harness: ${registry.length - failures}/${registry.length} passed`);
  return failures;
}

/**
 * Lane entry point for lanes that start nothing keeping the event
 * loop alive: running the file directly
 * (`node --import tsx tests/equiv/<lane>.ts`) executes its registered
 * tests and sets the exit code. Lanes that boot webR or a server must
 * force-exit instead (see l1-4pl.ts), or the process hangs after the
 * last test. (Auto-detection against the harness module URL cannot
 * work: the lane file, not this module, is argv[1].)
 */
export function main(): void {
  runAll().then((failures) => {
    if (failures > 0) process.exitCode = 1;
  });
}
