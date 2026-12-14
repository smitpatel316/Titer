// Binary Float64 transfer of large numeric vectors to webR (2.0.40 perf
// lane B). Inlining a column as R source (`c(1,2,3,…)` via `rVec`) made R
// parse its own source on every analysis re-run: ~2.8 s per 100k-row
// column (perf profile 2026-12-13, attribution §1), while the R compute
// itself is minor next to parsing.
//
// The replacement keeps the analysis code identical except for how a
// large vector literal is spelled:
//
//   c(1.5,2.25,…)            →  .__titer_bin__("<hash>",<n>)
//
// `.__titer_bin__` is defined once in the engine's global environment
// (webr.ts) and reads the vector back with `readBin(..., "double")`
// from a resident file in the webR filesystem, keyed by a 64-bit
// content hash of the exact Float64 bytes. The bytes travel alongside
// the code (base64, through the same eval channel — see `evalR` in
// native.ts / `eval_r` in r_engine.rs) only the first time a given
// column content is seen; a re-run of an unchanged column sends just
// the short placeholder, and an edit re-sends only the changed column
// (its hash changed). If the engine has lost the resident copy (engine
// restart, eviction) it answers with a `__titer_bin_missing__` marker
// and the caller re-sends the payload; if the transfer itself fails
// verification it answers `__titer_bin_failed__` and the caller falls
// back to the old inline literal. A wrong result is never an outcome:
// payloads are hash-verified before they are written resident, and a
// resident file is size-checked in R before it is read.
//
// Parity with the inline path is by construction, and pinned in
// tests/checks.ts ("binary vectors: …"):
// - The bytes are the values' own IEEE-754 doubles, so every finite
//   value (1e308, subnormals included) arrives bit-identical — the
//   inline path's shortest-round-trip decimal parsed by R is exact
//   too, so both spellings give R the same doubles.
// - NaN stays NaN (not R's NA): the canonical JS NaN payload is not
//   R's NA_real_ payload, and `is.nan()`/`is.na()` agree with the
//   inline `c(NaN)` spelling (verified in webR).
// - Negative zero is normalised to +0 before encoding, because the
//   inline spelling loses the sign (`(-0).toString()` is "0") — the
//   binary path must not change what `1/x` computes.
// - ±Infinity stays inline: the inline spelling `c(Infinity)` is an
//   R error today (there is no such variable), and silently turning
//   an error into a result would be a behaviour change, not a speedup.
// - Empty and single-value vectors stay inline: `c()` is NULL, not
//   `numeric(0)`, and analyses rely on that distinction.

/** Vectors at least this long travel binary; shorter ones stay inline
 *  (the parse cost is already negligible and small analyses keep the
 *  exact old code path). 256 doubles ≈ 7 ms of R parse at the measured
 *  2.8 s/100k, against ~1 ms to hash + encode. */
export const BINARY_VECTOR_THRESHOLD = 256;

/** One binary vector payload, as it crosses to the engine window. */
export interface BinVectorPayload {
  /** 64-bit content hash of the Float64 bytes, 16 lowercase hex chars. */
  hash: string;
  /** Number of doubles. */
  n: number;
  /** Base64 of the little-endian Float64 bytes (`n * 8` bytes). */
  data: string;
}

/** Marker prefix: the engine has no resident copy of this hash. */
export const BIN_MISSING_MARKER = "__titer_bin_missing__:";
/** Marker prefix: a payload or resident file failed verification. */
export const BIN_FAILED_MARKER = "__titer_bin_failed__:";

/** Whether an eval error is a binary-transfer marker (missing resident
 *  copy or failed verification) — the only errors the caller retries,
 *  first with the payload re-sent, then with the inline literal. */
export function isBinTransferError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return message.includes(BIN_MISSING_MARKER) || message.includes(BIN_FAILED_MARKER);
}

// Float64Array bytes are host-endian; every platform Titer ships on is
// little-endian, and R reads them back as little-endian. On a
// big-endian host the binary path disables itself (inline fallback).
const LITTLE_ENDIAN = new Uint8Array(new Uint16Array([0x0102]).buffer)[0] === 0x02;

let enabled = true;
let threshold = BINARY_VECTOR_THRESHOLD;

/** Test support: force the inline path (parity pins run each analysis
 *  both ways and compare). The app never calls this. */
export function setBinaryVectorsEnabled(value: boolean): void {
  enabled = value;
}

/** Test support: lower the threshold so small fixtures exercise the
 *  binary path. The app never calls this. */
export function setBinaryVectorThreshold(value: number): void {
  threshold = value;
}

interface RegisteredVector {
  values: number[];
  /** The exact Float64 bytes, encoded once at registration so payload
   *  building never re-encodes. */
  bytes: Uint8Array;
  /** The payload has been dispatched to the engine at least once, so
   *  later evals may reference it by hash alone. Cleared when the
   *  engine restarts (`resetBinaryVectorSent`). */
  sent: boolean;
}

/** Vectors this window has spelled as placeholders, by content hash.
 *  The values are retained (by reference) so a failed transfer can
 *  fall back to the inline literal and a lost resident copy can be
 *  re-sent. Bounded: sent entries are evicted oldest-first past the
 *  element cap; unsent entries are pinned (an eval is about to need
 *  them), so the cap can be exceeded only transiently. */
const registry = new Map<string, RegisteredVector>();
/** 4M doubles ≈ 32 MB of cached bytes — several 500k-row columns. */
const REGISTRY_ELEMENT_CAP = 4_000_000;
let registryElements = 0;

/** Hashes that collided with different content in this window: never
 *  spelled binary again this session (the inline path is exact). */
const poisoned = new Set<string>();

/**
 * Poison `hash` in this window: never spell it binary again this
 * session (the inline path is exact). Non-hash values are ignored, so
 * callers may pass a marker suffix unchecked.
 */
export function poisonBinaryVector(hash: string): void {
  if (/^[0-9a-f]{16}$/.test(hash)) poisoned.add(hash);
}

/**
 * Poison the hash a `__titer_bin_failed__:<hash>` transfer error names,
 * if it names one (sweep 121 L3). The marker is how the engine reports
 * that a resident copy under this hash holds different bytes — a
 * cross-window hash collision — or that a payload failed verification.
 * Either way the sender must stop spelling the hash binary: falling
 * back inline for this eval alone is not enough, because once the
 * resident copy is evicted this window would write its own bytes under
 * the hash and the other window (which believes its copy is already
 * sent) would silently read them. Markers with a non-hash suffix
 * (`__titer_bin_failed__:reader`, `…:bad-hash`) poison nothing, and a
 * missing-resident marker is a normal eviction, never a poison.
 */
export function poisonBinaryVectorForError(err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  const match = message.match(new RegExp(`${BIN_FAILED_MARKER}([0-9a-f]{16})\\b`));
  if (match) poisonBinaryVector(match[1]);
}

/** The engine restarted (or this window learned it did): resident
 *  copies are gone, so every vector must be re-sent on next use. */
export function resetBinaryVectorSent(): void {
  for (const entry of registry.values()) entry.sent = false;
}

/** Test support: forget every registered vector and poisoned hash. */
export function resetBinaryVectorsForTests(): void {
  registry.clear();
  registryElements = 0;
  poisoned.clear();
  enabled = true;
  threshold = BINARY_VECTOR_THRESHOLD;
}

/** Two independent 32-bit hashes over the Float64 words (FNV-1a and a
 *  djb2 variant), as 16 hex chars. Content addressing only — the
 *  payload is re-hashed on receipt and compared, and a same-hash
 *  different-content registration poisons the hash (see `rVecBinary`),
 *  so a collision degrades to the inline path, never to wrong data. */
export function hashFloat64Bytes(bytes: Uint8Array): string {
  const words = new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  let h1 = 0x811c9dc5;
  let h2 = 5381;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    h1 = Math.imul(h1 ^ w, 0x01000193);
    h2 = (Math.imul(h2, 33) ^ w) >>> 0;
  }
  // Splitmix-style finalisers: without them the low bits of both
  // hashes are near-constant for same-length vectors, wasting entropy.
  const mix = (h: number) => {
    h ^= h >>> 16;
    h = Math.imul(h, 0x21f0aaad);
    h ^= h >>> 15;
    h = Math.imul(h, 0x735a2d97);
    h ^= h >>> 15;
    return h >>> 0;
  };
  return (
    mix(h1).toString(16).padStart(8, "0") +
    mix(h2 ^ words.length)
      .toString(16)
      .padStart(8, "0")
  );
}

/** The exact bytes a vector travels as: its doubles, -0 normalised to
 *  +0 (see the parity note at the top). */
function encodeValues(values: number[]): Uint8Array {
  const doubles = new Float64Array(values.length);
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    doubles[i] = v === 0 ? 0 : v;
  }
  return new Uint8Array(doubles.buffer);
}

/** Base64 via `btoa` over chunked binary strings (measured several
 *  times faster than a table loop at 800 KB; the chunk stays well
 *  under the argument-count limit). */
export function base64Encode(bytes: Uint8Array): string {
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK) as unknown as number[]);
  }
  return btoa(binary);
}

/** Strict base64 decode: any character outside the alphabet, bad
 *  padding, or a length that is not a multiple of 4 is a verification
 *  failure (null), never a best-effort decode. (`atob` alone is
 *  forgiving about whitespace, so the shape is checked first; the
 *  content hash check in `verifyBinaryPayload` is the final guard.) */
export function base64Decode(text: string): Uint8Array | null {
  if (text.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) return null;
  let binary: string;
  try {
    binary = atob(text);
  } catch {
    return null;
  }
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/**
 * The binary spelling of `values` for embedding in R code, or null to
 * keep the inline literal (too short, contains ±Infinity or a
 * non-number, hash poisoned, binary path disabled, or anything threw
 * — `rVec` must never throw where the inline spelling would not).
 */
export function rVecBinary(values: number[]): string | null {
  try {
    if (!enabled || !LITTLE_ENDIAN) return null;
    if (values.length < Math.max(threshold, 2)) return null;
    for (const v of values) {
      if (typeof v !== "number" || v === Infinity || v === -Infinity) return null;
    }
    const bytes = encodeValues(values);
    const hash = hashFloat64Bytes(bytes);
    if (poisoned.has(hash)) return null;
    const existing = registry.get(hash);
    if (existing) {
      // Same hash: the same content re-spelled (a re-run), or a hash
      // collision. Compare exactly — O(n) only on a hash hit — and
      // poison the hash if the content differs, so this vector (and
      // any later one with this hash) stays inline and exact.
      const same =
        existing.values.length === values.length &&
        existing.values.every((v, i) => v === values[i] || (Number.isNaN(v) && Number.isNaN(values[i])));
      if (!same) {
        poisoned.add(hash);
        return null;
      }
      // Refresh recency so a hot column is evicted last.
      registry.delete(hash);
      registry.set(hash, existing);
    } else {
      registry.set(hash, { values, bytes, sent: false });
      registryElements += values.length;
      evictRegistry();
    }
    return `.__titer_bin__("${hash}",${values.length})`;
  } catch {
    return null;
  }
}

function evictRegistry(): void {
  if (registryElements <= REGISTRY_ELEMENT_CAP) return;
  for (const [hash, entry] of registry) {
    if (registryElements <= REGISTRY_ELEMENT_CAP) break;
    if (!entry.sent) continue; // pinned: an eval is about to need it
    registry.delete(hash);
    registryElements -= entry.values.length;
  }
}

const PLACEHOLDER = /\.__titer_bin__\("([0-9a-f]{16})",(\d+)\)/g;

/** The distinct binary vectors `code` references, in first-use order. */
export function binaryPlaceholders(code: string): { hash: string; n: number }[] {
  const seen = new Map<string, number>();
  for (const match of code.matchAll(PLACEHOLDER)) {
    if (!seen.has(match[1])) seen.set(match[1], Number(match[2]));
  }
  return [...seen].map(([hash, n]) => ({ hash, n }));
}

/**
 * The payloads an eval of `code` must carry: every referenced vector
 * not yet dispatched to the engine (or all of them, when `force` —
 * the retry after the engine reported a resident copy missing).
 * Dispatching marks them sent; if the engine never received them, its
 * missing-marker answer drives the forced re-send. Throws a
 * `__titer_bin_failed__` marker if a referenced vector is no longer
 * registered (evicted before its first eval) — the caller then has
 * no exact spelling left and must surface the error, never guess.
 */
export function binaryPayloadsFor(code: string, force: boolean): BinVectorPayload[] {
  const payloads: BinVectorPayload[] = [];
  for (const { hash, n } of binaryPlaceholders(code)) {
    const entry = registry.get(hash);
    if (!entry) throw new Error(`${BIN_FAILED_MARKER}${hash}`);
    if (entry.sent && !force) continue;
    payloads.push({ hash, n, data: base64Encode(entry.bytes) });
    entry.sent = true;
  }
  return payloads;
}

/**
 * The local-engine twin of `binaryPayloadsFor`: the referenced
 * vectors' bytes directly, with no base64 round-trip (the engine is in
 * this process, so the bytes never leave it). Same sent-marking and
 * missing-registration marker.
 */
export function binaryBytesFor(code: string, force: boolean): { hash: string; bytes: Uint8Array }[] {
  const entries: { hash: string; bytes: Uint8Array }[] = [];
  for (const { hash } of binaryPlaceholders(code)) {
    const entry = registry.get(hash);
    if (!entry) throw new Error(`${BIN_FAILED_MARKER}${hash}`);
    if (entry.sent && !force) continue;
    entries.push({ hash, bytes: entry.bytes });
    entry.sent = true;
  }
  return entries;
}

/**
 * `code` with every binary placeholder expanded back to the inline
 * `c(…)` literal — the fallback spelling when a transfer fails. Null
 * when any referenced vector is no longer registered.
 */
export function expandBinaryInline(code: string): string | null {
  let missing = false;
  const expanded = code.replace(PLACEHOLDER, (_match, hash: string) => {
    const entry = registry.get(hash);
    if (!entry) {
      missing = true;
      return _match;
    }
    return `c(${entry.values.join(",")})`;
  });
  return missing ? null : expanded;
}

/**
 * Verify a received payload and return its bytes: strict base64,
 * exactly `n * 8` bytes, and the content hash must match the hash the
 * code references. Throws a `__titer_bin_failed__` marker on any
 * mismatch — the engine writes nothing resident for a bad payload.
 */
export function verifyBinaryPayload(payload: BinVectorPayload): Uint8Array {
  const fail = (): never => {
    throw new Error(`${BIN_FAILED_MARKER}${payload.hash}`);
  };
  if (!/^[0-9a-f]{16}$/.test(payload.hash)) fail();
  if (!Number.isSafeInteger(payload.n) || payload.n < 0) fail();
  const bytes = base64Decode(payload.data);
  if (!bytes || bytes.length !== payload.n * 8) fail();
  if (hashFloat64Bytes(bytes!) !== payload.hash) fail();
  return bytes!;
}
