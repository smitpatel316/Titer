#!/usr/bin/env node
// Offline verifier for signed Titer channel manifests (Lane F, plane21).
//
// Usage:
//   node scripts/verify-manifest-signature.mjs <manifest.json> [options]
//
//   --arch arm64|x64|legacy|all   Assets to verify (default: all present)
//   --allow-unsigned              Missing signature = WARN (compat-window
//                                 inspection of a legacy manifest). Bad or
//                                 malformed signatures still FAIL.
//   --allow-no-legacy             All-mode only: a missing legacy `update`
//                                 entry is accepted (default: FAIL — pre-
//                                 per-arch clients read only that entry).
//   --allow-paused                `startup.enabled: false` is WARN instead
//                                 of FAIL (intentional emergency pause).
//   --pubkey-b64 <base64>         TEST-ONLY raw 32-byte Ed25519 public key
//                                 override for ephemeral fixtures. Never use
//                                 for a real ceremony check.
//   --channel-ts <path>           channel.ts to parse the pinned key from
//                                 (default: ../src/lib/channel.ts)
//   --updater-rs <path>           updater.rs to cross-check (default:
//                                 ../src-tauri/src/updater.rs)
//   --print-payloads              Print each canonical payload (signer aid)
//   --help                        This text
//
// Fail-closed by construction: no network, no writes. The pinned publisher
// key is PARSED from src/lib/channel.ts and cross-checked against
// src-tauri/src/updater.rs (never a second hard-coded copy here); a missing,
// ambiguous, or disagreeing pin is a config failure (exit 2). Any malformed
// manifest, asset, or signature, or any signature that does not verify
// against the pinned key, is exit 1. Exit 0 means every selected installable
// asset carried a signature that verified (or, with --allow-unsigned, that
// every signed asset verified and unsigned ones were warned about).
//
// The canonical payload mirrors `canonicalAssetPayload` in
// src/lib/channel.ts and `canonical_asset_payload` in updater.rs byte for
// byte: ["TiterUpdate1", version, archLabel, url, sha256-lowercase,
// size-decimal].join("\n"), UTF-8, no trailing newline. There is no
// trailing-newline or JSON-canonicalization freedom: sign exactly these
// bytes (see docs/signing-ceremony.md).
import { createPublicKey, createHash, verify as cryptoVerify } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CHANNEL_HOST = "titer.smitpatel.net";
const SPKI_DER_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

function usage(text) {
  process.stdout.write(text + "\n");
}

function parseArgs(argv) {
  const here = dirname(fileURLToPath(import.meta.url));
  const opts = {
    manifest: null,
    arch: "all",
    allowUnsigned: false,
    allowNoLegacy: false,
    allowPaused: false,
    pubkeyB64: null,
    channelTs: join(here, "..", "src", "lib", "channel.ts"),
    updaterRs: join(here, "..", "src-tauri", "src", "updater.rs"),
    printPayloads: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") return { help: true };
    else if (a === "--arch") opts.arch = argv[++i] ?? "";
    else if (a === "--allow-unsigned") opts.allowUnsigned = true;
    else if (a === "--allow-no-legacy") opts.allowNoLegacy = true;
    else if (a === "--allow-paused") opts.allowPaused = true;
    else if (a === "--pubkey-b64") opts.pubkeyB64 = argv[++i] ?? "";
    else if (a === "--channel-ts") opts.channelTs = argv[++i] ?? "";
    else if (a === "--updater-rs") opts.updaterRs = argv[++i] ?? "";
    else if (a === "--print-payloads") opts.printPayloads = true;
    else if (a.startsWith("-")) throw new Error(`unknown option: ${a}`);
    else if (opts.manifest === null) opts.manifest = a;
    else throw new Error(`unexpected extra argument: ${a}`);
  }
  if (!["arm64", "x64", "legacy", "all"].includes(opts.arch)) {
    throw new Error(`--arch must be arm64|x64|legacy|all (got ${JSON.stringify(opts.arch)})`);
  }
  if (!opts.manifest) throw new Error("manifest file argument required");
  return opts;
}

// Canonical padded standard base64 only: decode, then re-encode must
// reproduce the input exactly (the shell's STANDARD decoder and the web
// client's `isValidSignature`/`btoa` check agree on this shape).
function decodeCanonicalB64(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  let bytes;
  try {
    bytes = Buffer.from(value, "base64");
  } catch {
    return null;
  }
  return bytes.toString("base64") === value ? bytes : null;
}

function parsePinned(text, label) {
  const keys = new Set(
    [...text.matchAll(/PUBLISHER_PUBLIC_KEY_B64(?:\s*:\s*&str)?\s*=\s*"([^"]+)"/g)].map((m) => m[1]),
  );
  if (keys.size !== 1) {
    throw new Error(`${label}: expected exactly one pinned PUBLISHER_PUBLIC_KEY_B64, found ${keys.size}`);
  }
  const requires = new Set(
    [...text.matchAll(/REQUIRE_MANIFEST_SIGNATURE(?:\s*:\s*bool)?\s*=\s*(true|false)/g)].map((m) => m[1] === "true"),
  );
  return { pubkeyB64: [...keys][0], require: requires.size === 1 ? [...requires][0] : null };
}

// Mirrors the web client's `isValidVersion` (src/lib/version.ts):
// digits-and-dots core (each segment 1–20 digits), optional
// `-prerelease`, optional `+build`, dot-separated alphanumeric-hyphen
// identifiers with no empty segment, at most 100 characters total.
// Anything looser here can PASS a version clients then reject.
function isSemverShape(version) {
  if (typeof version !== "string" || version.length === 0 || version.length > 100) return false;
  const plus = version.split("+");
  if (plus.length > 2) return false;
  const build = plus.length === 2 ? plus[1] : null;
  const dash = plus[0].split("-");
  const core = dash[0];
  const pre = dash.length > 1 ? dash.slice(1).join("-") : null;
  const coreSegOk = (s) =>
    s.length >= 1 && s.length <= 20 && [...s].every((c) => c >= "0" && c <= "9");
  const idOk = (s) => s.length > 0 && [...s].every((c) => /[A-Za-z0-9-]/.test(c));
  const idsOk = (s) => s.split(".").every(idOk);
  return (
    core.length > 0 &&
    core.split(".").every(coreSegOk) &&
    (pre === null || idsOk(pre)) &&
    (build === null || idsOk(build))
  );
}

function normalizeVersion(v) {
  return typeof v === "string" ? v.replace(/^v/i, "") : "";
}

// Client-parity version gate: `isValidVersion` applies the 100-char
// limit to the ORIGINAL string (optional `v` included), so length is
// checked before normalization at both call sites (manifest +
// startup platforms). Checking only the normalized string would PASS
// a 101-char `v`-prefixed version the web client rejects.
function isClientVersion(v) {
  return typeof v === "string" && v.length <= 100 && isSemverShape(normalizeVersion(v));
}

// Mirrors `is_channel_host_url` in updater.rs: https only, authority
// exactly the channel host (no port, no userinfo, no lookalike suffix).
function isChannelHostUrl(url) {
  if (typeof url !== "string" || !url.startsWith("https://")) return false;
  const rest = url.slice("https://".length);
  return rest.split("/")[0] === CHANNEL_HOST;
}

// Arch naming mirrors checkArchNaming in src/lib/release-verify.ts
// (sweep 137): a signed-but-swapped per-arch entry verifies against
// its field's label, so signature validity alone cannot catch it —
// the arm64 entry must not name an Intel asset, and the x64 entry
// must name an Intel asset and never an Apple Silicon one.
const ARM_TOKENS = ["arm64", "aarch64"];
const INTEL_TOKENS = ["x64", "x86_64", "x86-64", "amd64", "intel"];
function namesArchToken(url, tokens) {
  const segment = url.split(/[?#]/)[0].split("/").pop() ?? "";
  return tokens.some((token) =>
    new RegExp(`(?:^|[-_.])${token}(?:[-_.]|$)`, "i").test(segment),
  );
}
function archNamingError(field, asset, arch) {
  if (typeof asset !== "object" || asset === null || typeof asset.url !== "string") return null;
  if (arch === "arm64") {
    return namesArchToken(asset.url, INTEL_TOKENS)
      ? `${field} asset URL names an Intel (x64) asset: ${asset.url}`
      : null;
  }
  if (namesArchToken(asset.url, ARM_TOKENS)) {
    return `${field} asset URL names an Apple Silicon (arm64) asset: ${asset.url}`;
  }
  return namesArchToken(asset.url, INTEL_TOKENS)
    ? null
    : `${field} asset URL does not name an x64 asset: ${asset.url}`;
}

function canonicalPayload(version, archLabel, asset) {
  return ["TiterUpdate1", version, archLabel, asset.url, asset.sha256.toLowerCase(), String(asset.size)].join("\n");
}

// Shape gate for one asset, before any crypto. Returns an error string or
// null. Signature presence/shape is decided by the caller (absent may be a
// warned compat case; present-but-malformed never is).
function assetShapeError(asset) {
  if (typeof asset !== "object" || asset === null || Array.isArray(asset)) return "asset is not an object";
  if (!isChannelHostUrl(asset.url)) return `asset url is off the channel host: ${JSON.stringify(asset.url)}`;
  if (typeof asset.sha256 !== "string" || !/^[0-9a-fA-F]{64}$/.test(asset.sha256)) return "asset sha256 is malformed";
  if (typeof asset.size !== "number" || !Number.isSafeInteger(asset.size) || asset.size <= 0) {
    return "asset size is not a positive integer";
  }
  return null;
}

function collectInstallable(manifest) {
  // [{field, archLabel, asset}] for every installable field the clients
  // select from. Labels mirror `assetForArch` (channel.ts) and
  // `parse_channel_manifest_for_arch` (updater.rs).
  const out = [];
  const byArch = manifest.updateByArch;
  if (byArch !== undefined) {
    if (typeof byArch !== "object" || byArch === null || Array.isArray(byArch)) {
      throw new Error("updateByArch is not an object");
    }
    for (const arch of ["arm64", "x64"]) {
      if (byArch[arch] !== undefined) out.push({ field: `updateByArch.${arch}`, archLabel: arch, asset: byArch[arch] });
    }
  }
  if (manifest.updateArm64 !== undefined) out.push({ field: "updateArm64", archLabel: "arm64", asset: manifest.updateArm64 });
  if (manifest.updateX64 !== undefined) out.push({ field: "updateX64", archLabel: "x64", asset: manifest.updateX64 });
  if (manifest.update !== undefined) out.push({ field: "update", archLabel: "legacy", asset: manifest.update });
  return out;
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(`verify-manifest-signature: ${e.message}`);
    return 2;
  }
  if (opts.help) {
    usage("Usage: node scripts/verify-manifest-signature.mjs <manifest.json> [--arch arm64|x64|legacy|all] [--allow-unsigned] [--allow-no-legacy] [--allow-paused] [--pubkey-b64 <b64: TEST ONLY>] [--channel-ts <path>] [--updater-rs <path>] [--print-payloads]");
    return 0;
  }

  // --- pinned key: parse both layers, require agreement (exit 2) ---
  let tsPin, rsPin;
  try {
    tsPin = parsePinned(readFileSync(opts.channelTs, "utf8"), opts.channelTs);
    rsPin = parsePinned(readFileSync(opts.updaterRs, "utf8"), opts.updaterRs);
  } catch (e) {
    console.error(`FAIL config: ${e.message}`);
    return 2;
  }
  if (tsPin.pubkeyB64 !== rsPin.pubkeyB64) {
    console.error("FAIL config: pinned pubkey disagrees between channel.ts and updater.rs");
    return 2;
  }
  if (tsPin.require !== null && rsPin.require !== null && tsPin.require !== rsPin.require) {
    console.error("FAIL config: REQUIRE_MANIFEST_SIGNATURE disagrees between channel.ts and updater.rs");
    return 2;
  }
  const pinnedBytes = decodeCanonicalB64(tsPin.pubkeyB64);
  if (!pinnedBytes || pinnedBytes.length !== 32) {
    console.error("FAIL config: pinned pubkey is not canonical base64 for 32 raw bytes");
    return 2;
  }
  const fingerprint = createHash("sha256")
    .update(Buffer.concat([SPKI_DER_PREFIX, pinnedBytes]))
    .digest("hex");

  let keyBytes = pinnedBytes;
  let keySource = "pinned (src/lib/channel.ts + src-tauri/src/updater.rs)";
  if (opts.pubkeyB64 !== null) {
    const override = decodeCanonicalB64(opts.pubkeyB64);
    if (!override || override.length !== 32) {
      console.error("FAIL config: --pubkey-b64 override is not canonical base64 for 32 raw bytes");
      return 2;
    }
    keyBytes = override;
    keySource = "OVERRIDE --pubkey-b64 (TEST ONLY, not the pinned publisher key)";
  }
  const publicKey = createPublicKey({
    key: Buffer.concat([SPKI_DER_PREFIX, keyBytes]),
    format: "der",
    type: "spki",
  });
  console.log(`manifest: ${opts.manifest}`);
  console.log(`key source: ${keySource}`);
  console.log(`pinned pubkey DER SHA-256: ${fingerprint}`);
  console.log(
    `REQUIRE_MANIFEST_SIGNATURE (parsed): ${tsPin.require === null ? "unparsed" : tsPin.require}` +
      ` — this verifier still requires signatures unless --allow-unsigned`,
  );

  // --- manifest load + version (exit 1 on any defect) ---
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(opts.manifest, "utf8"));
  } catch (e) {
    console.log(`FAIL manifest: ${e.message}`);
    console.log("verify-manifest-signature: FAIL (manifest unreadable)");
    return 1;
  }
  let failures = 0;
  let warnings = 0;
  let verified = 0;
  const fail = (msg) => { failures++; console.log(`FAIL ${msg}`); };
  const warn = (msg) => { warnings++; console.log(`WARN ${msg}`); };

  if (typeof manifest !== "object" || manifest === null || Array.isArray(manifest)) {
    fail("manifest: not a JSON object");
    console.log(`verify-manifest-signature: FAIL (${failures} failure(s))`);
    return 1;
  }
  const version = normalizeVersion(manifest.version);
  if (!isClientVersion(manifest.version)) {
    fail(`manifest: version is malformed: ${JSON.stringify(manifest.version)}`);
    console.log(`verify-manifest-signature: FAIL (${failures} failure(s))`);
    return 1;
  }
  console.log(`version: ${manifest.version} (canonical: ${version})`);

  // --- startup block: parent shape first (mirrors the web parser in
  // channel.ts), then platform blocks. Shape only (never signed). ---
  const startup = manifest.startup;
  if (startup !== undefined) {
    if (typeof startup !== "object" || startup === null || Array.isArray(startup)) {
      fail("startup: not an object");
    } else {
      if (startup.enabled !== undefined && typeof startup.enabled !== "boolean") {
        fail("startup.enabled: not a boolean");
      } else if (startup.enabled === false) {
        // Sweep 136 L1: a paused channel offers no updates at all, so
        // a PASS here would let a draft carrying the emergency-pause
        // block sign/publish clean. Fail unless the pause is the
        // explicit, intentional point of this manifest.
        const paused = "startup.enabled: false (channel paused — no update offers; pass --allow-paused only for an intentional emergency pause)";
        if (opts.allowPaused) warn(paused);
        else fail(paused);
      }
      if (
        startup.disabledMessage !== undefined &&
        typeof startup.disabledMessage !== "string"
      ) {
        fail("startup.disabledMessage: not a string");
      }
    }
  }
  const platforms = manifest.startup?.platforms;
  if (platforms !== undefined) {
    if (typeof platforms !== "object" || platforms === null || Array.isArray(platforms)) {
      fail("startup.platforms: not an object");
    } else {
      for (const name of ["mac", "linux", "windows"]) {
        const block = platforms[name];
        if (block === undefined) continue;
        if (typeof block !== "object" || block === null || Array.isArray(block)) {
          fail(`startup.platforms.${name}: not an object`);
          continue;
        }
        for (const key of ["latestVersion", "minVersion"]) {
          if (block[key] !== undefined && !isClientVersion(block[key])) {
            fail(`startup.platforms.${name}.${key}: malformed version ${JSON.stringify(block[key])}`);
          }
        }
      }
    }
  }

  // --- installable assets: shape + Ed25519 over the canonical payload ---
  let installable;
  try {
    installable = collectInstallable(manifest);
  } catch (e) {
    fail(`manifest: ${e.message}`);
    installable = [];
  }
  // Sweep 136 M1 coverage: presence, not just signatures of what is
  // present. When `updateByArch` exists, clients select ONLY their own
  // arch's entry from it (`assetForArch` / `parse_channel_manifest_
  // for_arch`) — a signed flat `updateX64`/`updateArm64` or legacy
  // `update` entry is shadowed and must not mask a missing per-arch
  // entry, in all-mode or under `--arch`. And all-mode requires the
  // legacy entry pre-per-arch clients read, unless explicitly waived.
  const byArch = manifest.updateByArch;
  if (typeof byArch === "object" && byArch !== null && !Array.isArray(byArch)) {
    for (const arch of ["arm64", "x64"]) {
      if (byArch[arch] === undefined) {
        fail(
          `manifest: updateByArch.${arch} is missing — with updateByArch present, ${arch} clients select only that entry (flat/legacy entries are shadowed and do not substitute)`,
        );
      }
    }
  }
  // Sweep 137: the flat pair is complete-or-absent, mirroring
  // release-verify — a lone updateArm64 strands flat-era Intel
  // clients on the legacy (single-arch) zip, and a lone updateX64
  // is the same half-written shape. And every present per-arch
  // entry (nested or flat) must name its own arch: swapped entries
  // sign and verify clean under their field labels.
  const flatArm = manifest.updateArm64 !== undefined;
  const flatX64 = manifest.updateX64 !== undefined;
  if (flatArm !== flatX64) {
    fail(
      `manifest: flat per-arch pair is incomplete — ${flatArm ? "updateX64" : "updateArm64"} is missing while ${flatArm ? "updateArm64" : "updateX64"} is present (flat clients select their own arch's entry; the other arch falls back to the legacy single-arch zip)`,
    );
  }
  for (const [field, asset, arch] of [
    ["updateByArch.arm64", byArch?.arm64, "arm64"],
    ["updateByArch.x64", byArch?.x64, "x64"],
    ["updateArm64", manifest.updateArm64, "arm64"],
    ["updateX64", manifest.updateX64, "x64"],
  ]) {
    if (asset === undefined) continue;
    const naming = archNamingError(field, asset, arch);
    if (naming) fail(`manifest: ${naming}`);
  }
  if (opts.arch === "all" && manifest.update === undefined && !opts.allowNoLegacy) {
    fail(
      "manifest: legacy update entry is missing — pre-per-arch clients read only that entry (pass --allow-no-legacy only when dropping them is intentional)",
    );
  }
  const selected = opts.arch === "all" ? installable : installable.filter((e) => e.archLabel === opts.arch);
  if (selected.length === 0) {
    fail(
      opts.arch === "all"
        ? "manifest: names no installable asset (update/updateArm64/updateX64/updateByArch)"
        : `manifest: names no ${opts.arch} installable asset`,
    );
  }
  for (const entry of selected) {
    const shapeErr = assetShapeError(entry.asset);
    if (shapeErr) {
      fail(`${entry.field} (${entry.archLabel}): ${shapeErr}`);
      continue;
    }
    const payload = canonicalPayload(version, entry.archLabel, entry.asset);
    if (opts.printPayloads) {
      console.log(`--- payload ${entry.field} (${entry.archLabel}) ---`);
      console.log(payload);
      console.log(`--- end payload ${entry.field} ---`);
    }
    if (entry.asset.signature === undefined) {
      if (opts.allowUnsigned) warn(`${entry.field} (${entry.archLabel}): unsigned (compat window, --allow-unsigned)`);
      else fail(`${entry.field} (${entry.archLabel}): signature absent (required; pass --allow-unsigned only to inspect a legacy manifest)`);
      continue;
    }
    const sigBytes = decodeCanonicalB64(entry.asset.signature);
    if (!sigBytes || sigBytes.length !== 64) {
      fail(`${entry.field} (${entry.archLabel}): signature malformed (want canonical base64 for exactly 64 bytes)`);
      continue;
    }
    let ok = false;
    try {
      ok = cryptoVerify(null, Buffer.from(payload, "utf8"), publicKey, sigBytes);
    } catch {
      ok = false;
    }
    if (ok) {
      verified++;
      console.log(`OK ${entry.field} (${entry.archLabel}): signature verifies`);
    } else {
      fail(`${entry.field} (${entry.archLabel}): signature does not verify`);
    }
  }

  // --- full/fullZip (site downloads): shape-checked when present, never
  // signature-verified — no canonical label exists for them in code, so a
  // signature field there is out-of-contract and fails loud. ---
  for (const field of ["full", "fullZip"]) {
    const asset = manifest[field];
    if (asset === undefined) continue;
    const shapeErr = assetShapeError(asset);
    if (shapeErr) fail(`${field}: ${shapeErr}`);
    else if (asset.signature !== undefined) {
      fail(`${field}: carries a signature, but no canonical payload is defined for this field in channel.ts/updater.rs — do not sign it`);
    } else {
      console.log(`OK ${field}: shape ok (unsigned by design; manual-download asset)`);
    }
  }

  if (failures > 0) {
    console.log(`verify-manifest-signature: FAIL (${verified} verified, ${warnings} warning(s), ${failures} failure(s))`);
    return 1;
  }
  console.log(
    `verify-manifest-signature: PASS (${verified} verified, ${warnings} warning(s))` +
      (warnings > 0 ? " — compat window / explicit allowance: warnings accepted only because an --allow-* flag was passed" : ""),
  );
  return 0;
}

try {
  process.exitCode = main();
} catch (e) {
  console.error(`verify-manifest-signature: FAIL (unexpected: ${e.message})`);
  process.exitCode = 2;
}




