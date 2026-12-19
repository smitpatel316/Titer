// Publisher attestation — seq 755 (plugin security lane).
//
// ── Trust model (the design, stated honestly) ───────────────────────────
// Titer is local-only and GPL-3.0: there is no marketplace server, no PKI
// hierarchy, and no account system to anchor publisher identity in. So
// this lane does NOT pretend to a web-PKI. What it implements is the
// verifiable core that a local-only app can actually enforce:
//
//   - RESERVED ids (`titer.*` — today exactly `titer.labforge`, see
//     OFFICIAL_PLUGIN_IDS in manifest.ts) may only install when the
//     package carries a valid publisher attestation: an RSA-2048
//     RSASSA-PKCS1-v1_5 signature over SHA-256, made with the private
//     key of the pinned publisher, over a canonical payload binding
//     (publisher, keyId, plugin id, version, manifest content, entry
//     source hash, analyses hash). The public key is PINNED IN THIS
//     FILE (shipped with the app); the private key never enters the
//     repo — it stays offline with the publisher (Smit / LabForge).
//   - NON-reserved ids stay installable unsigned, exactly as before:
//     the user reviews and trusts the author. An unsigned third-party
//     plugin gains nothing from this module and loses nothing. But if
//     a third-party manifest CARRIES an attestation, it must verify
//     against a pinned publisher key or the install fails loud — a
//     broken signature is never silently ignored (no downgrade by
//     presenting garbage).
//   - Verification runs at PARSE (loader.ts: every install path —
//     zip, folder, marketplace store — goes through parsePluginPackage),
//     at ENABLE (confirmEnable re-verifies), at REHYDRATE (a stored
//     record whose attestation no longer verifies comes back disabled,
//     never enabled), and at LAUNCH (launchPluginWebview re-verifies
//     the payload rebuilt from the installed record, closing the
//     verify→load TOCTOU on the persisted record). All synchronous:
//     the verify is pure TypeScript over BigInt, so no call site had
//     to change shape to gain the check, and no platform WebCrypto
//     variance (Ed25519 support differs across webviews) can weaken it.
//
// ── What the signature binds ────────────────────────────────────────────
//   attestationPayload(manifest, entrySha256, analysesSha256):
//     titer-publisher-attestation/v1
//     publisher=<attestation.publisher>
//     keyId=<attestation.keyId>
//     id=<manifest.id>
//     version=<manifest.version>
//     manifest=<sha256hex(canonical manifest JSON, attestation excluded)>
//     entry=<sha256hex(entry source) or sha256hex("") when none>
//     analyses=<sha256hex(canonical analyses JSON)>
//   Because id+version+manifest+entry+analyses are all inside the
//   signed bytes, replaying a signature onto a different id, version,
//   manifest, entry file or analysis set fails verification; swapping
//   any of them after signing fails too. Stripping the attestation
//   field from a reserved-id manifest fails at parse-time
//   verification in the loader (manifest.ts checks only its shape).
//
// ── Key storage and rotation (honest story) ─────────────────────────────
//   - The pinned root below ships PUBLIC keys only. Rotation = pin a
//     new keyId alongside (or instead of) the old one in an app
//     release; an attestation naming a keyId that is not pinned fails
//     loud ("unknown signing key") — that is also the revocation
//     story: removing a keyId from the pinned set revokes every
//     package signed with it at the next app release. There is no
//     online revocation list (local-only app, honest limit).
//   - Expiry: attestations are version-bound, not time-bound. A
//     signature for version 1.0.0 keeps verifying that exact package
//     forever; it cannot be replayed onto 1.0.1. Key compromise is
//     handled by rotation above, not by expiry dates a local clock
//     could be turned back to defeat.
//   - Failure modes, all loud and plain-language: missing attestation
//     (reserved id), malformed attestation, unknown publisher,
//     unknown keyId, signature mismatch (forged, tampered manifest /
//     entry / analyses, or replayed onto another id/version), and a
//     post-install record swap caught at enable/rehydrate/launch.
//
// ── Why RSA-PKCS1-v1_5 + hand-rolled verify ─────────────────────────────
//   No new dependency (package.json/Cargo.toml gained nothing): the
//   dependency tree carries no Ed25519 library, and WebCrypto's
//   Ed25519 support varies across the webviews Titer ships on.
//   RSA verification is one modular exponentiation (BigInt) plus a
//   DigestInfo-prefix comparison — small enough to audit line by
//   line, and pinned below by RFC 8017 construction plus known-answer
//   tests (tests/plane/plugin-security.ts signs with the matching
//   private key via WebCrypto/OpenSSL-shaped test keys).
//   SHA-256 here is likewise pure TypeScript (synchronous, so the
//   verify can run at enable/launch) — the async WebCrypto SHA-256
//   in marketplace/hash.ts remains the download-integrity path.
//
// ── Scope limit (named, not faked) ──────────────────────────────────────
//   This binds RESERVED ids to the pinned publisher. It does not —
//   and with no marketplace/identity service cannot — prove that an
//   arbitrary third-party id (`acme.widgets`) belongs to Acme. A
//   full multi-publisher PKI (enrolment, name-claim disputes, online
//   revocation) is deliberately out of scope; the mechanism here
//   (pinned keys per publisher, version-bound attestations) is the
//   shape such a root plugs into when one exists.

import { OFFICIAL_PLUGIN_IDS } from "./manifest";
import type { PluginManifest } from "./manifest";

/** One pinned publisher signing key. `n`/`e` are base64url big-endian
 *  unsigned integers (JWK encoding). `keyId` is the rotation handle:
 *  an attestation names the keyId it was made with, and only that
 *  pinned key is tried — never "any pinned key" (a revoked key must
 *  stay revoked even while a successor is pinned). */
export interface PinnedPublisherKey {
  keyId: string;
  n: string;
  e: string;
}

/** The pinned trust root: publisher name → its pinned keys. Ships in
 *  the app; updating it is an app release. The `titer` publisher key
 *  below (titer-2026-2) was generated on Smit's Mac at the Dec 16,
 *  2026 key ceremony, replacing titer-2026-1 whose private half was
 *  destroyed Dec 15 — that keyId is revoked by its absence here.
 *  The private half is held only on Smit's Mac (~/.titer/, 600) and
 *  his offline backup, never in this repo. SHA-256 fingerprint of
 *  the DER public key:
 *  e491c4e8b1548e2f960dd679b7269d4e9419f06469894c9fcb868188893868e6.
 *  Packages for `titer.labforge` signed with it verify, everything
 *  else claiming that id fails loud. */
export const PINNED_PUBLISHER_KEYS: Readonly<Record<string, readonly PinnedPublisherKey[]>> = {
  titer: [
    {
      keyId: "titer-2026-2",
      n: "u7s3RbS7lUVZWZEoUqw8sHAxuwvlzG8xBYdIa6hK_37wkIu0R7H8x24s2Y7cEHIP5x4dBvRTOQGzt4QYg0BFpT0uGrevUaB5-66aYbqqxoKPfUEnldUTL3hQW583IMCcb6pt4DYOX6s34Pay0mJrvW0nfrbcRExB9PfLaAWcWwpPbcykGNme5fV85EDAjJYnfH8E-6GYax4NJ1_lD9f6Rk_KrWf1z9aspqhMu2ZxdQQJZwwYEVmcjR7m607lQHh1iJ4wak7-nLMXHWDqHbqpBpzpHgFjhWOSWYIxUjuYQyXIVXqdsK1EQRh03o4fgctO0uFsKxYQa5Nfx-SijCKTrw",
      e: "AQAB",
    },
  ],
};

/** The publisher a reserved (`titer.*`) id must attest as. */
export const RESERVED_PUBLISHER = "titer";

/** The attestation as carried in plugin.json (`publisherAttestation`):
 *  who signed, with which pinned key, and the base64url signature over
 *  `attestationPayload(...)`. */
export interface PublisherAttestation {
  publisher: string;
  keyId: string;
  signature: string;
}

/** Whether an id is reserved for first-party/pinned-publisher plugins:
 *  the `titer.` prefix (admitted today only via OFFICIAL_PLUGIN_IDS).
 *  Reserved ids REQUIRE a valid attestation; see the trust model above. */
export function isReservedPluginId(id: string): boolean {
  return id.startsWith("titer.") || OFFICIAL_PLUGIN_IDS.includes(id);
}

// ── Pure-TypeScript SHA-256 (synchronous; FIPS 180-4) ───────────────────

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
] as const;

function rotr32(x: number, n: number): number {
  return ((x >>> n) | (x << (32 - n))) | 0;
}

/** Hex SHA-256 of `text` (UTF-8), computed synchronously. */
export function sha256HexSync(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const bitLenHi = Math.floor(bytes.length / 0x20000000);
  const bitLenLo = (bytes.length << 3) | 0;
  const withPad = (((bytes.length + 9 + 63) >> 6) << 6);
  const msg = new Uint8Array(withPad);
  msg.set(bytes);
  msg[bytes.length] = 0x80;
  const dv = new DataView(msg.buffer);
  dv.setUint32(withPad - 8, bitLenHi >>> 0, false);
  dv.setUint32(withPad - 4, bitLenLo >>> 0, false);
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Int32Array(64);
  for (let block = 0; block < withPad; block += 64) {
    for (let t = 0; t < 16; t++) w[t] = dv.getInt32(block + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = (rotr32(w[t - 15], 7) ^ rotr32(w[t - 15], 18) ^ (w[t - 15] >>> 3)) | 0;
      const s1 = (rotr32(w[t - 2], 17) ^ rotr32(w[t - 2], 19) ^ (w[t - 2] >>> 10)) | 0;
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let t = 0; t < 64; t++) {
      const s1 = (rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25)) | 0;
      const ch = ((e & f) ^ (~e & g)) | 0;
      const t1 = (h + s1 + ch + SHA256_K[t] + w[t]) | 0;
      const s0 = (rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22)) | 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) | 0;
      const t2 = (s0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
  }
  const hex = (x: number): string => (x >>> 0).toString(16).padStart(8, "0");
  return hex(h0) + hex(h1) + hex(h2) + hex(h3) + hex(h4) + hex(h5) + hex(h6) + hex(h7);
}

// ── Canonical payload ───────────────────────────────────────────────────

/** Deepest nesting `canonicalJson` traverses (CodeRabbit #132): a
 *  crafted package whose analyses nest choice options thousands deep
 *  must fail closed with a TypeError, not overflow the stack
 *  (RangeError) mid-hash. Real analysis specs nest a handful of levels
 *  (spec → parameters → options); 64 is generous headroom. The loader
 *  enforces the same limit at parse time as a validation error. */
export const MAX_CANONICAL_JSON_DEPTH = 64;

/** Stable JSON with recursively sorted object keys — the canonical form
 *  the manifest/analyses hashes are taken over. Arrays keep order
 *  (permission order is part of the reviewed content). Fails closed
 *  (TypeError) on non-finite numbers — JSON would otherwise encode
 *  them as `null`, letting a tampered `null` hash-collide with a
 *  signed non-finite value — and on nesting past
 *  MAX_CANONICAL_JSON_DEPTH. Callers on verification paths convert the
 *  throw into a refusal; it must never escape as a crash. */
export function canonicalJson(value: unknown): string {
  return canonicalJsonAt(value, 0);
}

function canonicalJsonAt(value: unknown, depth: number): string {
  if (typeof value === "number" && !Number.isFinite(value)) {
    throw new TypeError("canonicalJson: non-finite numbers have no canonical form");
  }
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (depth > MAX_CANONICAL_JSON_DEPTH) {
    throw new TypeError(`canonicalJson: nesting exceeds ${MAX_CANONICAL_JSON_DEPTH} levels`);
  }
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJsonAt(v, depth + 1)).join(",")}]`;
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec).filter((k) => rec[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJsonAt(rec[k], depth + 1)}`).join(",")}}`;
}

/** The manifest content the signature binds: every validated field
 *  except the attestation itself. */
export function attestedManifestContent(
  manifest: PluginManifest,
  opts?: { legacyPreWorkspacePanel?: boolean },
): Record<string, unknown> {
  return {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    apiVersion: manifest.apiVersion,
    author: manifest.author,
    license: manifest.license,
    permissions: [...manifest.permissions],
    ...(manifest.description !== undefined ? { description: manifest.description } : {}),
    ...(manifest.homepage !== undefined ? { homepage: manifest.homepage } : {}),
    ...(manifest.entry !== undefined ? { entry: manifest.entry } : {}),
    ...(manifest.minAppVersion !== undefined ? { minAppVersion: manifest.minAppVersion } : {}),
    ...(!opts?.legacyPreWorkspacePanel && manifest.workspacePanel !== undefined
      ? { workspacePanel: manifest.workspacePanel }
      : {}),
    ...(manifest.networkHosts !== undefined ? { networkHosts: [...manifest.networkHosts] } : {}),
  };
}

/** The exact bytes (as text) a publisher signature signs. Exported so
 *  publishers — and the known-answer tests — sign precisely what the
 *  verifier checks; there is no second, drifting copy of the format. */
export function attestationPayload(
  manifest: PluginManifest,
  entrySha256: string,
  analysesSha256: string,
  opts?: { legacyPreWorkspacePanel?: boolean },
): string {
  const att = manifest.publisherAttestation;
  const publisher = att?.publisher ?? RESERVED_PUBLISHER;
  return [
    "titer-publisher-attestation/v1",
    `publisher=${publisher}`,
    // keyId is inside the signed bytes (CR #132): the header promises
    // the payload binds it — changing only publisherAttestation.keyId
    // must change what was signed, not merely re-select a pinned key
    // at verify time. Exact-key lookup in the verifier is retained.
    `keyId=${att?.keyId ?? ""}`,
    `id=${manifest.id}`,
    `version=${manifest.version}`,
    `manifest=${sha256HexSync(canonicalJson(attestedManifestContent(manifest, opts)))}`,
    `entry=${entrySha256}`,
    `analyses=${analysesSha256}`,
  ].join("\n");
}

/** Hashes a parsed package's entry source + analyses for the payload. */
export function attestedHashes(
  entrySource: string | undefined,
  analyses: readonly unknown[],
): { entrySha256: string; analysesSha256: string } {
  return {
    entrySha256: sha256HexSync(entrySource ?? ""),
    analysesSha256: sha256HexSync(canonicalJson(analyses)),
  };
}

// ── RSA verify (RSASSA-PKCS1-v1_5 + SHA-256, RFC 8017) ─────────────────

/** DER DigestInfo prefix for SHA-256 (RFC 8017 §9.2 note 1). */
const SHA256_DIGESTINFO_PREFIX = Uint8Array.from([
  0x30, 0x31, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01, 0x05, 0x00, 0x04, 0x20,
]);

function base64urlToBytes(value: string): Uint8Array {
  const b64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBigInt(bytes: Uint8Array): bigint {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  return n;
}

function powMod(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n;
  let b = base % mod;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    b = (b * b) % mod;
    e >>= 1n;
  }
  return result;
}

/** Verify an RSASSA-PKCS1-v1_5 SHA-256 signature synchronously.
 *  Strict encoded-message comparison (RFC 8017 §8.2.2): length, the
 *  0x00 0x01 header, the all-0xFF padding string, the 0x00 separator,
 *  and DigestInfo||H must match byte for byte — no lenient parsing. */
export function rsaPkcs1Sha256Verify(
  key: PinnedPublisherKey,
  payload: string,
  signatureB64u: string,
): boolean {
  let nBytes: Uint8Array;
  let eBytes: Uint8Array;
  let sigBytes: Uint8Array;
  try {
    nBytes = base64urlToBytes(key.n);
    eBytes = base64urlToBytes(key.e);
    sigBytes = base64urlToBytes(signatureB64u);
  } catch {
    return false;
  }
  const k = nBytes.length;
  if (k === 0 || sigBytes.length !== k) return false;
  const n = bytesToBigInt(nBytes);
  const e = bytesToBigInt(eBytes);
  const s = bytesToBigInt(sigBytes);
  if (s >= n) return false;
  const m = powMod(s, e, n);
  const em = new Uint8Array(k);
  let tmp = m;
  for (let i = k - 1; i >= 0; i--) {
    em[i] = Number(tmp & 0xffn);
    tmp >>= 8n;
  }
  const digest = Uint8Array.from(
    Array.from(sha256HexSync(payload)).reduce<number[]>((acc, _ch, i, arr) => {
      if (i % 2 === 0) acc.push(parseInt(arr[i] + arr[i + 1], 16));
      return acc;
    }, []),
  );
  const tLen = SHA256_DIGESTINFO_PREFIX.length + digest.length;
  if (k < tLen + 11) return false; // 0x00 0x01 + ≥8×0xFF + 0x00
  if (em[0] !== 0x00 || em[1] !== 0x01) return false;
  const sep = k - tLen - 1;
  for (let i = 2; i < sep; i++) if (em[i] !== 0xff) return false;
  if (em[sep] !== 0x00) return false;
  for (let i = 0; i < SHA256_DIGESTINFO_PREFIX.length; i++) {
    if (em[sep + 1 + i] !== SHA256_DIGESTINFO_PREFIX[i]) return false;
  }
  for (let i = 0; i < digest.length; i++) {
    if (em[sep + 1 + SHA256_DIGESTINFO_PREFIX.length + i] !== digest[i]) return false;
  }
  return true;
}

/**
 * Re-verify from an installed record's parts (seq 755): rebuilds the
 * signed payload from the stored manifest + analyses + entry hash, so
 * a swapped manifest/analyses/entry in storage fails loud at
 * enable/rehydrate/launch. When both a stored entry hash and a stored
 * entry source exist, the source must still hash to the stored value
 * (the TOCTOU arm). Takes the record's fields structurally so this
 * module stays free of loader/isolation import cycles.
 */
export function verifyRecordAttestation(
  manifest: PluginManifest,
  analyses: readonly unknown[],
  entrySource: string | undefined,
  entrySha256: string | undefined,
  trustRoot: Readonly<Record<string, readonly PinnedPublisherKey[]>> = PINNED_PUBLISHER_KEYS,
): { ok: true; attested: boolean } | { ok: false; reason: string } {
  if (entrySha256 !== undefined && entrySource !== undefined) {
    if (sha256HexSync(entrySource) !== entrySha256) {
      return {
        ok: false,
        reason:
          `Plugin “${manifest.id}” no longer matches its signed entry file — the stored code was ` +
          `changed after the publisher signed it. Refusing to run it.`,
      };
    }
  }
  // CR #132 classification (record path, twin of the loader's): an
  // unsigned non-reserved record needs no canonicalisation — its
  // analyses hash to nothing nobody checks, and un-canonicalisable
  // stored content must not refuse enable/rehydrate/launch for a
  // package that never claimed attestation. Unsigned reserved ids
  // still fail in verifyPublisherAttestation below.
  if (manifest.publisherAttestation === undefined && !isReservedPluginId(manifest.id)) {
    return { ok: true, attested: false };
  }
  const resolvedEntrySha = entrySha256 ?? sha256HexSync(entrySource ?? "");
  let analysesSha: string;
  try {
    analysesSha = sha256HexSync(canonicalJson(analyses));
  } catch {
    // Stored analyses that cannot be canonicalised (non-finite numbers,
    // over-deep nesting — CodeRabbit #132) fail closed as a verdict,
    // never as a throw: callers (launch/enable/rehydrate, marketplace
    // update recovery) rely on a rejection value to refuse safely.
    return {
      ok: false,
      reason:
        `Plugin “${manifest.id}” has stored analyses that cannot be verified against its ` +
        `publisher signature (unreadable or excessively nested content). Refusing to run it.`,
    };
  }
  return verifyPublisherAttestation(manifest, resolvedEntrySha, analysesSha, trustRoot);
}

// ── The verification decision ───────────────────────────────────────────

export type AttestationVerdict =
  | { ok: true; attested: boolean }
  | { ok: false; reason: string };

/**
 * Verify a manifest's publisher attestation against a trust root
 * (defaults to the pinned root above; tests pin their own).
 *
 *   - reserved id, no attestation → fail (manifest.ts checks only
 *     the attestation's shape, so this is the rejection every
 *     install path goes through — no caller can skip it by
 *     hand-building a manifest);
 *   - reserved id, attestation publisher ≠ "titer" → fail;
 *   - attestation present, publisher unpinned → fail (never ignored);
 *   - attestation names an unpinned keyId → fail (revoked/unknown);
 *   - signature mismatch → fail;
 *   - non-reserved id, no attestation → pass, `attested: false`
 *     (unsigned third-party — unchanged behaviour, honestly labelled).
 *
 * `entrySha256`/`analysesSha256` come from `attestedHashes` over the
 * bytes actually being installed/enabled/launched — never from the
 * package itself (a self-reported hash would prove nothing).
 */
export function verifyPublisherAttestation(
  manifest: PluginManifest,
  entrySha256: string,
  analysesSha256: string,
  trustRoot: Readonly<Record<string, readonly PinnedPublisherKey[]>> = PINNED_PUBLISHER_KEYS,
): AttestationVerdict {
  const att = manifest.publisherAttestation;
  const reserved = isReservedPluginId(manifest.id);
  if (!att) {
    if (reserved) {
      return {
        ok: false,
        reason:
          `Plugin id “${manifest.id}” is reserved for the official (“titer”) publisher, so it must carry ` +
          `that publisher’s signed attestation — this package has none. Refusing to install an unsigned ` +
          `package claiming a reserved id.`,
      };
    }
    return { ok: true, attested: false };
  }
  if (reserved && att.publisher !== RESERVED_PUBLISHER) {
    return {
      ok: false,
      reason:
        `Plugin id “${manifest.id}” is reserved for the “${RESERVED_PUBLISHER}” publisher, but this package ` +
        `was signed by “${att.publisher}”. Refusing a reserved id attested by another publisher.`,
    };
  }
  // Own-property array only (CodeRabbit #132): a publisher named
  // "__proto__"/"constructor"/"toString" — or any inherited member —
  // must read as an unknown publisher, never resolve through the
  // prototype chain to a non-array whose `.find` then throws. A throw
  // here escapes the marketplace update recovery (which restores the
  // old record on a loader rejection but not on an exception).
  const keys = Object.prototype.hasOwnProperty.call(trustRoot, att.publisher)
    ? trustRoot[att.publisher]
    : undefined;
  if (!Array.isArray(keys) || keys.length === 0) {
    return {
      ok: false,
      reason:
        `This package carries a publisher attestation from “${att.publisher}”, which Titer does not pin a ` +
        `signing key for, so the signature cannot be verified. Refusing to install on an unverifiable ` +
        `signature.`,
    };
  }
  const key = keys.find(
    (k) => k !== null && typeof k === "object" && k.keyId === att.keyId,
  );
  if (!key) {
    return {
      ok: false,
      reason:
        `This package was signed with key “${att.keyId}” from publisher “${att.publisher}”, which is not a ` +
        `pinned signing key in this Titer — it may have been rotated out or revoked. Refusing to install.`,
    };
  }
  let payload: string;
  try {
    payload = attestationPayload(manifest, entrySha256, analysesSha256);
  } catch {
    // CR #132: a stored signed record whose manifest fields cannot be
    // encoded (e.g. networkHosts: null or non-array permissions from
    // tampered persisted JSON — startup checks only manifest.id)
    // must fail as a verdict, never throw past callers that rely on
    // the { ok:false, reason } refusal shape (update recovery,
    // rehydration grant-clearing) instead of an escaping exception.
    return {
      ok: false,
      reason:
        `The publisher signature on “${manifest.id}” ${manifest.version} does not verify — its signed ` +
        `manifest cannot be encoded (malformed stored fields). Refusing to install.`,
    };
  }
  // Legacy compat (desktop qual Dec 18): packages signed before
  // workspacePanel joined the attested content (e.g. LabForge 0.1.20)
  // verify against the payload without that field. The entry and
  // analyses stay fully bound; only dock placement is unsigned in
  // legacy packages. New signatures always use the current payload.
  const legacyOk =
    manifest.workspacePanel !== undefined &&
    rsaPkcs1Sha256Verify(
      key,
      attestationPayload(manifest, entrySha256, analysesSha256, { legacyPreWorkspacePanel: true }),
      att.signature,
    );
  if (!legacyOk && !rsaPkcs1Sha256Verify(key, payload, att.signature)) {
    return {
      ok: false,
      reason:
        `The publisher signature on “${manifest.id}” ${manifest.version} does not verify — the manifest, ` +
        `entry file, or analyses were changed after signing (or the signature was copied from another ` +
        `package). Refusing to install.`,
    };
  }
  return { ok: true, attested: true };
}
