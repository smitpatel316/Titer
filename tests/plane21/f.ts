// Lane F (plane21) pins: manifest signing ceremony support —
// docs/signing-ceremony.md + scripts/verify-manifest-signature.mjs.
//
// Run: node --import tsx tests/plane21/f.ts
//
// Pin effectiveness: FAILS on base main (3219c06a9) — the verifier script
// and the ceremony doc do not exist there, so the artifact checks fail by
// name. PASSES on this lane's head. Client-side signature behaviour stays
// pinned by tests/plane6/updater-hardening.ts and tests/plane17/gate185.ts;
// this file pins only the offline ceremony verifier + doc contract.
//
// Keys: every signature here is made with an EPHEMERAL keypair generated
// in this process and discarded (the private half never leaves the
// process and is never written to disk). The pinned production public key
// is only READ (to assert the script parses it from source and never
// duplicates it); no production private key exists here, no real manifest
// is signed, and every manifest is a synthetic fixture in a temp dir.
//
// The --pubkey-b64 override exists for exactly this fixture keypair and
// is banner-printed by the script; a ceremony check must never pass it
// (docs/signing-ceremony.md Phase 4).
import { generateKeyPairSync, sign } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PUBLISHER_PUBLIC_KEY_B64,
  REQUIRE_MANIFEST_SIGNATURE,
  canonicalAssetPayload,
  type ChannelAsset,
  type ChannelManifest,
} from "../../src/lib/channel";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SCRIPT = join(ROOT, "scripts", "verify-manifest-signature.mjs");
const DOC = join(ROOT, "docs", "signing-ceremony.md");
const CHANNEL_TS = join(ROOT, "src", "lib", "channel.ts");
const UPDATER_RS = join(ROOT, "src-tauri", "src", "updater.rs");

const out = (s: string) => process.stdout.write(s + "\n");
const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  },
});

let pass = 0;
const failures: string[] = [];
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    pass++;
    out(`PASS ${name}`);
  } catch (err) {
    failures.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
    out(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}
function eq(actual: unknown, expected: unknown, what = "value"): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${what}: got ${a}, want ${e}`);
}
function ok(cond: boolean, what: string): void {
  if (!cond) throw new Error(what);
}

// ── ephemeral fixture keypair (discarded; never persisted) ─────────────
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const EPHEMERAL_PUB_B64 = (publicKey.export({ format: "der", type: "spki" }) as Buffer)
  .subarray(-32)
  .toString("base64");
const { privateKey: foreignKey } = generateKeyPairSync("ed25519");

const SHA_A = "a".repeat(64);
const SHA_X = "b".repeat(64);
const SHA_L = "c".repeat(64);
const ARM: ChannelAsset = {
  url: "https://titer.smitpatel.net/downloads/Titer-9.9.9-arm64.zip",
  sha256: SHA_A,
  size: 111,
};
const X64: ChannelAsset = {
  url: "https://titer.smitpatel.net/downloads/Titer-9.9.9-x64.zip",
  sha256: SHA_X,
  size: 222,
};
const LEGACY: ChannelAsset = {
  url: "https://titer.smitpatel.net/downloads/Titer-9.9.9.zip",
  sha256: SHA_L,
  size: 333,
};
const FULL: ChannelAsset = {
  url: "https://titer.smitpatel.net/downloads/Titer-9.9.9-aarch64.dmg",
  sha256: "d".repeat(64),
  size: 444,
};

function signFor(manifest: ChannelManifest, asset: ChannelAsset, archLabel: "arm64" | "x64" | "legacy", key = privateKey): string {
  const payload = canonicalAssetPayload(manifest, { asset, archLabel });
  return sign(null, Buffer.from(payload, "utf8"), key).toString("base64");
}

/** Fully signed synthetic manifest (ephemeral key): per-arch + legacy. */
function signedManifest(): ChannelManifest {
  const draft: ChannelManifest = {
    version: "9.9.9",
    build: 7,
    update: { ...LEGACY },
    updateByArch: { arm64: { ...ARM }, x64: { ...X64 } },
    full: { ...FULL },
    startup: {
      schema: 1,
      enabled: true,
      platforms: {
        mac: { latestVersion: "9.9.9", latestBuild: 7, minVersion: "1.0.0", minBuild: 1, updateUrl: LEGACY.url },
        linux: { latestVersion: "9.9.9", latestBuild: 7, minVersion: "1.0.0", minBuild: 1 },
        windows: { latestVersion: "9.9.9", latestBuild: 7, minVersion: "1.0.0", minBuild: 1, updateUrl: "https://titer.smitpatel.net/downloads/Titer-9.9.9-windows-setup.exe" },
      },
    },
  };
  draft.updateByArch!.arm64!.signature = signFor(draft, ARM, "arm64");
  draft.updateByArch!.x64!.signature = signFor(draft, X64, "x64");
  draft.update!.signature = signFor(draft, LEGACY, "legacy");
  return draft;
}

const tmp = mkdtempSync(join(tmpdir(), "titer-plane21-f-"));
let fileSeq = 0;
function writeManifest(value: unknown): string {
  const p = join(tmp, `m${fileSeq++}.json`);
  writeFileSync(p, typeof value === "string" ? value : JSON.stringify(value, null, 1) + "\n");
  return p;
}
function runScript(manifestPath: string, extra: string[] = []): { status: number; out: string } {
  if (!existsSync(SCRIPT)) return { status: 99, out: "verifier script missing (absent on base)" };
  const r = spawnSync(process.execPath, [SCRIPT, manifestPath, ...extra], { encoding: "utf8" });
  return { status: r.status ?? -1, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}
const eph = ["--pubkey-b64", EPHEMERAL_PUB_B64];

// ── artifacts + pinned-key contract ─────────────────────────────────────
await check("plane21/f: verifier script and ceremony doc exist (absent on base)", () => {
  ok(existsSync(SCRIPT), "scripts/verify-manifest-signature.mjs missing");
  ok(existsSync(DOC), "docs/signing-ceremony.md missing");
});
await check("plane21/f: script parses the pin, never duplicates it; ephemeral != pinned", () => {
  eq(Buffer.from(PUBLISHER_PUBLIC_KEY_B64, "base64").length, 32, "pinned pubkey is 32 raw bytes");
  ok(EPHEMERAL_PUB_B64 !== PUBLISHER_PUBLIC_KEY_B64, "ephemeral fixture key must differ from the pinned publisher key");
  const scriptText = existsSync(SCRIPT) ? readFileSync(SCRIPT, "utf8") : "";
  ok(!scriptText.includes(PUBLISHER_PUBLIC_KEY_B64), "script must parse the pinned key from source, not hard-code a copy");
  eq(REQUIRE_MANIFEST_SIGNATURE, false, "compat window open until the documented flip (update this pin in the flip PR)");
});
await check("plane21/f: default run uses pinned key (fingerprint) and refuses foreign signatures", () => {
  const r = runScript(writeManifest(signedManifest()));
  eq(r.status, 1, "ephemeral-signed manifest must fail against the pinned production key");
  ok(r.out.includes("b6c81ee5b31fbb11b2ce8d98a0a4c0530566bbc922606205ca42758c415d5ef9"), `DER fingerprint printed:\n${r.out}`);
  ok(r.out.includes("does not verify"), "failure names the signature verdict");
});
await check("plane21/f: disagreeing TS/Rust pins are a config failure (exit 2)", () => {
  const good = signedManifest();
  const tamperedTs = readFileSync(CHANNEL_TS, "utf8").replace(PUBLISHER_PUBLIC_KEY_B64, EPHEMERAL_PUB_B64);
  const tsCopy = join(tmp, "channel-tampered.ts");
  writeFileSync(tsCopy, tamperedTs);
  const r1 = runScript(writeManifest(good), [...eph, "--channel-ts", tsCopy]);
  eq(r1.status, 2, "channel.ts pin disagreement must exit 2");
  const tamperedRs = readFileSync(UPDATER_RS, "utf8").replace(PUBLISHER_PUBLIC_KEY_B64, EPHEMERAL_PUB_B64);
  const rsCopy = join(tmp, "updater-tampered.rs");
  writeFileSync(rsCopy, tamperedRs);
  const r2 = runScript(writeManifest(good), [...eph, "--updater-rs", rsCopy]);
  eq(r2.status, 2, "updater.rs pin disagreement must exit 2");
});

// ── happy path (ephemeral key): script payload == channel.ts payload ────
await check("plane21/f: fully signed manifest verifies (per-arch + legacy, override banner)", () => {
  const r = runScript(writeManifest(signedManifest()), eph);
  eq(r.status, 0, `expected PASS:\n${r.out}`);
  ok(r.out.includes("OVERRIDE --pubkey-b64"), "override banner printed");
  ok(r.out.includes("OK updateByArch.arm64 (arm64)"), "arm64 line");
  ok(r.out.includes("OK updateByArch.x64 (x64)"), "x64 line");
  ok(r.out.includes("OK update (legacy)"), "legacy line");
  ok(r.out.includes("verify-manifest-signature: PASS"), "final PASS line");
});
await check("plane21/f: flat updateArm64/updateX64 shape verifies with arch labels", () => {
  const m = signedManifest();
  const flat: ChannelManifest = { version: "9.9.9", updateArm64: m.updateByArch!.arm64, updateX64: m.updateByArch!.x64, update: m.update };
  const r = runScript(writeManifest(flat), eph);
  eq(r.status, 0, `flat shape should pass:\n${r.out}`);
});
await check("plane21/f: --arch filters; tampering the other arch still fails all-mode", () => {
  const m = signedManifest();
  m.updateByArch!.x64!.size += 1;
  const p = writeManifest(m);
  eq(runScript(p, [...eph, "--arch", "arm64"]).status, 0, "arm64-only run unaffected by x64 tamper");
  eq(runScript(p, [...eph, "--arch", "legacy"]).status, 0, "legacy-only run unaffected");
  eq(runScript(p, [...eph, "--arch", "x64"]).status, 1, "x64 run catches the tamper");
  eq(runScript(p, eph).status, 1, "all-mode catches the tamper");
  eq(runScript(p, [...eph, "--arch", "riscv"]).status, 2, "unknown --arch is a usage failure");
});
await check("plane21/f: canonicalisation pins — uppercase sha and v-prefix still verify", () => {
  const upper = signedManifest();
  upper.updateByArch!.arm64!.sha256 = SHA_A.toUpperCase();
  eq(runScript(writeManifest(upper), eph).status, 0, "sha case is canonicalised away");
  const vpref = signedManifest();
  vpref.version = "v9.9.9";
  eq(runScript(writeManifest(vpref), eph).status, 0, "leading v is canonicalised away");
});
await check("plane21/f: --print-payloads prints the exact channel.ts canonical bytes", () => {
  const m = signedManifest();
  const expected = canonicalAssetPayload(m, { asset: m.updateByArch!.arm64!, archLabel: "arm64" });
  const r = runScript(writeManifest(m), [...eph, "--print-payloads"]);
  eq(r.status, 0, `print run passes:\n${r.out}`);
  ok(r.out.includes(`--- payload updateByArch.arm64 (arm64) ---\n${expected}\n--- end payload`), "payload block byte-identical");
});

// ── tamper drills (gate185 G2/G3 verifier column) ───────────────────────
await check("plane21/f: tamper drills fail — size, sha, url, version flips", () => {
  const cases: Array<[string, (m: ChannelManifest) => void]> = [
    ["size flip", (m) => { m.updateByArch!.arm64!.size += 1; }],
    ["sha flip", (m) => { m.updateByArch!.arm64!.sha256 = "d".repeat(64); }],
    ["url flip", (m) => { m.updateByArch!.arm64!.url = ARM.url.replace("-arm64.zip", "-arm64x.zip"); }],
    ["version flip", (m) => { m.version = "9.9.10"; }],
    ["legacy size flip", (m) => { m.update!.size += 1; }],
  ];
  for (const [label, mutate] of cases) {
    const m = signedManifest();
    mutate(m);
    const r = runScript(writeManifest(m), eph);
    eq(r.status, 1, `${label} must fail verification`);
    ok(r.out.includes("does not verify"), `${label} names the verdict:\n${r.out}`);
  }
});
await check("plane21/f: transplant drills fail — signatures are arch/field bound", () => {
  const m = signedManifest();
  const armSig = m.updateByArch!.arm64!.signature!;
  const legacySig = m.update!.signature!;
  m.updateByArch!.x64!.signature = armSig;
  eq(runScript(writeManifest(m), eph).status, 1, "arm64 signature on x64 asset must fail");
  const m2 = signedManifest();
  m2.updateByArch!.arm64!.signature = legacySig;
  eq(runScript(writeManifest(m2), [...eph, "--arch", "arm64"]).status, 1, "legacy signature on arm64 asset must fail");
  const m3 = signedManifest();
  m3.updateByArch!.arm64!.signature = signFor(m3, ARM, "arm64", foreignKey);
  eq(runScript(writeManifest(m3), [...eph, "--arch", "arm64"]).status, 1, "foreign-key signature must fail");
});
await check("plane21/f: malformed signatures fail loud (never compat-passed)", () => {
  const malformed: Array<[string, unknown]> = [
    ["short", "AAAA"],
    ["unpadded", signedManifest().updateByArch!.arm64!.signature!.replace(/=+$/, "")],
    ["urlsafe char", signedManifest().updateByArch!.arm64!.signature!.slice(0, 10) + "-" + signedManifest().updateByArch!.arm64!.signature!.slice(11)],
    ["whitespace", signedManifest().updateByArch!.arm64!.signature!.slice(0, 20) + " " + signedManifest().updateByArch!.arm64!.signature!.slice(20)],
    ["non-string", 42],
  ];
  for (const [label, sig] of malformed) {
    const m = signedManifest();
    (m.updateByArch!.arm64 as unknown as Record<string, unknown>).signature = sig;
    const r = runScript(writeManifest(m), [...eph, "--arch", "arm64"]);
    eq(r.status, 1, `${label} signature must fail`);
    ok(r.out.includes("malformed"), `${label} names malformed:\n${r.out}`);
  }
});
await check("plane21/f: absent signature — required by default, warned only with --allow-unsigned", () => {
  const m = signedManifest();
  delete m.updateByArch!.arm64!.signature;
  delete m.updateByArch!.x64!.signature;
  delete m.update!.signature;
  const p = writeManifest(m);
  const strict = runScript(p, eph);
  eq(strict.status, 1, "unsigned manifests fail by default");
  ok(strict.out.includes("signature absent"), "absent verdict named");
  const compat = runScript(p, [...eph, "--allow-unsigned"]);
  eq(compat.status, 0, "compat inspection passes with warnings");
  ok(compat.out.includes("WARN") && compat.out.includes("compat window"), "warning names the compat window");
  const badUnderCompat = signedManifest();
  badUnderCompat.updateByArch!.arm64!.size += 1;
  eq(runScript(writeManifest(badUnderCompat), [...eph, "--allow-unsigned"]).status, 1, "bad signature still fails under --allow-unsigned");
});

// ── shape failures (fail-closed before crypto) ──────────────────────────
await check("plane21/f: shape drills fail — off-host, zero size, bad sha, garbage JSON, no assets", () => {
  const offHost = signedManifest();
  offHost.updateByArch!.arm64!.url = "https://titer.smitpatel.net.evil.com/downloads/Titer-9.9.9-arm64.zip";
  eq(runScript(writeManifest(offHost), [...eph, "--arch", "arm64"]).status, 1, "lookalike host refused");
  const zeroSize = signedManifest();
  zeroSize.updateByArch!.arm64!.size = 0;
  eq(runScript(writeManifest(zeroSize), [...eph, "--arch", "arm64"]).status, 1, "zero size refused");
  const badSha = signedManifest();
  badSha.updateByArch!.arm64!.sha256 = "zz";
  eq(runScript(writeManifest(badSha), [...eph, "--arch", "arm64"]).status, 1, "malformed sha refused");
  eq(runScript(writeManifest("{not json"), eph).status, 1, "unparseable manifest refused");
  eq(runScript(join(tmp, "does-not-exist.json"), eph).status, 1, "missing manifest file refused");
  eq(runScript(writeManifest({ version: "9.9.9" }), eph).status, 1, "no installable asset refused");
  eq(runScript(writeManifest({ version: "9.9.9", updateByArch: "nope" }), eph).status, 1, "non-object updateByArch refused");
  eq(runScript(writeManifest({ version: "garbage!!", update: { ...LEGACY } }), eph).status, 1, "malformed version refused");
});
await check("plane21/f: full/fullZip are shape-only — a signature there is out-of-contract", () => {
  const m = signedManifest();
  eq(runScript(writeManifest(m), eph).status, 0, "unsigned full passes (happy fixture)");
  const signed = signedManifest();
  signed.full!.signature = signed.updateByArch!.arm64!.signature;
  const r = runScript(writeManifest(signed), eph);
  eq(r.status, 1, "signed full must fail loud");
  ok(r.out.includes("out-of-contract") || r.out.includes("no canonical payload"), "reason named");
});
await check("plane21/f: startup windows block shape-checked (absent ok, malformed fails)", () => {
  const absent = signedManifest();
  delete absent.startup!.platforms!.windows;
  eq(runScript(writeManifest(absent), eph).status, 0, "absent windows block is the healthy shape");
  const bad = signedManifest();
  bad.startup!.platforms!.windows!.latestVersion = "not-a-version!";
  eq(runScript(writeManifest(bad), eph).status, 1, "malformed windows latestVersion refused");
});
await check("plane21/f: client-parity version shapes + startup parent fail closed (CR 6393052349)", () => {
  // Properly sign manifests carrying client-invalid versions so the
  // refusal can only come from the shape gate, never from bad crypto.
  const resign = (m: ChannelManifest) => {
    m.updateByArch!.arm64!.signature = signFor(m, m.updateByArch!.arm64!, "arm64");
    m.updateByArch!.x64!.signature = signFor(m, m.updateByArch!.x64!, "x64");
    m.update!.signature = signFor(m, m.update!, "legacy");
    return m;
  };
  const emptyPre = resign(Object.assign(signedManifest(), { version: "9.9.9-rc..1" }));
  eq(runScript(writeManifest(emptyPre), eph).status, 1, "empty prerelease identifier refused");
  eq(
    runScript(writeManifest(emptyPre), [...eph, "--allow-unsigned"]).status,
    1,
    "empty prerelease identifier refused even under --allow-unsigned",
  );
  const longCore = resign(Object.assign(signedManifest(), { version: "123456789012345678901.9.9" }));
  eq(runScript(writeManifest(longCore), eph).status, 1, "21-digit core segment refused");
  const overlong = resign(Object.assign(signedManifest(), { version: `9.9.9-${"a".repeat(120)}` }));
  eq(runScript(writeManifest(overlong), eph).status, 1, "over-100-char version refused");
  // 100-char limit applies to the ORIGINAL string (`v` included), like
  // the web client — checking only the normalized string would pass a
  // 101-char v-prefixed version (normalized length 100).
  const vOverlong = resign(Object.assign(signedManifest(), { version: `v9.9.9-${"a".repeat(94)}` }));
  eq(runScript(writeManifest(vOverlong), eph).status, 1, "101-char v-prefixed version refused on original length");
  const vBoundary = resign(Object.assign(signedManifest(), { version: `v9.9.9-${"a".repeat(93)}` }));
  eq(runScript(writeManifest(vBoundary), eph).status, 0, "100-char v-prefixed version still passes");
  const goodPre = resign(Object.assign(signedManifest(), { version: "9.9.9-rc.1" }));
  eq(runScript(writeManifest(goodPre), eph).status, 0, "valid prerelease version still passes");
  const badPlatform = signedManifest();
  badPlatform.startup!.platforms!.mac!.latestVersion = "9.9.9-rc..1";
  eq(runScript(writeManifest(badPlatform), eph).status, 1, "empty prerelease identifier in platform version refused");
  const vPlatform = signedManifest();
  vPlatform.startup!.platforms!.mac!.latestVersion = `v9.9.9-${"a".repeat(94)}`;
  eq(runScript(writeManifest(vPlatform), eph).status, 1, "101-char v-prefixed platform version refused on original length");
  // Startup parent shape (unsigned block — mirrors channel.ts parser).
  const rawOf = () => JSON.parse(JSON.stringify(signedManifest())) as Record<string, unknown>;
  const enabledStr = rawOf();
  (enabledStr.startup as Record<string, unknown>).enabled = "false";
  eq(runScript(writeManifest(enabledStr), eph).status, 1, "startup.enabled non-boolean refused");
  const nullStartup = rawOf();
  nullStartup.startup = null;
  eq(runScript(writeManifest(nullStartup), eph).status, 1, "startup null refused");
  const badMsg = rawOf();
  (badMsg.startup as Record<string, unknown>).disabledMessage = 5;
  eq(runScript(writeManifest(badMsg), eph).status, 1, "startup.disabledMessage non-string refused");
  const absentStartup = rawOf();
  delete absentStartup.startup;
  eq(runScript(writeManifest(absentStartup), eph).status, 0, "absent startup block remains valid");
});

// ── ceremony doc contract ───────────────────────────────────────────────
await check("plane21/f: doc pins the contract (payload, custody, flip lines, rollback, held steps)", () => {
  ok(existsSync(DOC), "docs/signing-ceremony.md missing");
  const doc = readFileSync(DOC, "utf8");
  for (const needle of [
    "TiterUpdate1",
    "canonicalAssetPayload",
    "canonical_asset_payload",
    "PUBLISHER_PUBLIC_KEY_B64",
    "REQUIRE_MANIFEST_SIGNATURE",
    "src/lib/channel.ts`: `PUBLISHER_PUBLIC_KEY_B64`",
    "src-tauri/src/updater.rs`: `PUBLISHER_PUBLIC_KEY_B64`",
    "~/.titer/",
    "b6c81ee5b31fbb11b2ce8d98a0a4c0530566bbc922606205ca42758c415d5ef9",
    "manifest-current-",
    "startup.enabled: false",
    "Held steps",
    "never enters this",
    "updateByArch",
    "windows",
  ]) {
    ok(doc.includes(needle), `doc must mention: ${needle}`);
  }
  ok(doc.includes("no trailing newline"), "doc pins the no-trailing-newline rule");
  // Sweep 136 L7: symbol references, not line numbers — line refs rot
  // on every updater.rs/channel.ts edit and this pin enshrined them.
  ok(
    !/\blines?\s*:?\s*\d+\b/.test(doc) &&
      !/\bL\d+\b/.test(doc) &&
      !/(?:channel\.ts|updater\.rs)`?\s*:\s*\d+/.test(doc),
    "doc must reference symbols, not stale line numbers (line N / line: N / LN / file:N forms)",
  );
  ok(doc.includes("--pubkey-b64") && doc.includes("fixtures only"), "doc keeps the override test-only");
});


// ── CodeRabbit #317 follow-ups (drain) ──────────────────────────────────
await check("plane21/f: verifier version shape matches web client (empty identifiers refused)", () => {
  const bad = signedManifest();
  bad.version = "9.9.9-rc..1";
  eq(runScript(writeManifest(bad), eph).status, 1, "empty prerelease identifier refused");
  const good = signedManifest();
  good.version = "9.9.9-rc.1";
  // signature payload binds version, so a version edit breaks signatures;
  // shape acceptance is proven by the failure being signature, not shape.
  const r = runScript(writeManifest(good), eph);
  ok(!r.out.includes("version is malformed"), "9.9.9-rc.1 shape accepted");
});
await check("plane21/f: startup parent block shape-checked (absent ok)", () => {
  const absent = signedManifest();
  delete (absent as unknown as Record<string, unknown>).startup;
  eq(runScript(writeManifest(absent), eph).status, 0, "absent startup valid");
  for (const mutate of [
    (m: ReturnType<typeof signedManifest>) => { (m.startup as Record<string, unknown>).enabled = "false"; },
    (m: ReturnType<typeof signedManifest>) => { (m as unknown as Record<string, unknown>).startup = null; },
    (m: ReturnType<typeof signedManifest>) => { (m as unknown as Record<string, unknown>).startup = []; },
    (m: ReturnType<typeof signedManifest>) => { (m.startup as Record<string, unknown>).disabledMessage = 42; },
  ]) {
    const m = signedManifest();
    mutate(m);
    eq(runScript(writeManifest(m), eph).status, 1, "malformed startup parent refused");
  }
});
await check("plane21/f: doc rotation/mode/flip-checklist contract (CR #317)", () => {
  const doc = readFileSync(DOC, "utf8");
  ok(doc.includes("directory mode 700") && doc.includes("key file mode 600"), "key dir 700 / file 600");
  ok(doc.includes("a signature from a different key"), "old-pin clients refuse new-key signatures even unflipped");
  ok(doc.includes("tests/plane21/f.ts` (all currently"), "flip checklist names plane21/f pin");
});

rmSync(tmp, { recursive: true, force: true });
out(`\nplane21/f: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  out(failures.join("\n"));
  process.exit(1);
}



