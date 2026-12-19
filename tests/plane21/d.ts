/// <reference types="node" />
/* global console, process */
// Lane D (Round 21): coverage ratchets + hotspot behaviour tests on the
// 2.7.0 base (origin/main 3219c06a). Standalone:
//   node --import tsx tests/plane21/d.ts
// Every row drives a PUBLIC API (or an injected seam) on code already on
// main, for branches the existing suites do not reach. Rows are
// PASS-on-base coverage/behaviour pins unless labelled FIX (FAIL on
// base, PASS on head after the minimal fix in this PR).
//
// Staging exclusion (read, not duplicated): behaviours already fixed
// by the draining PRs #309-#315 are deliberately NOT pinned here —
// #311 plugin stale-binding/attestation-downgrade/empty-attested-launch,
// #312 updater arch selection + rollback wording + release-verify
// signature/updateByArch checks, #314 coverage-script/baseline edits.
// Keyed by PR/issue, never by Plane seq (Plane unreachable from here).
// Synthetic data only: the attestation key below is an ephemeral
// TEST trust root generated per run (the gate132 pattern), never a
// production key.
import { createHash } from "node:crypto";
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import {
  parseSiteCards,
  verifyChannelManifest,
  verifyGithubRelease,
  verifySiteCards,
  verifyUpdatePath,
} from "../../src/lib/release-verify";
import {
  currentArch,
  currentPlatform,
  decideUpdate,
  fetchChannelManifest,
  isMacOs,
  lastChannelFetchError,
  lastChannelManifestWasCached,
  type ChannelManifest,
} from "../../src/lib/channel";
import {
  attestedHashes,
  attestedManifestContent,
  attestationPayload,
  canonicalJson,
  isReservedPluginId,
  MAX_CANONICAL_JSON_DEPTH,
  rsaPkcs1Sha256Verify,
  sha256HexSync,
  verifyPublisherAttestation,
  verifyRecordAttestation,
  type PinnedPublisherKey,
} from "../../src/plugins/publisher-attestation";
import {
  describePermissions,
  isValidPluginId,
  manifestReviewLines,
  parseSemver,
  pluginIncompatibility,
  semverAtLeast,
  validatePluginManifest,
  type PluginManifest,
} from "../../src/plugins/manifest";
import {
  buildPluginWebviewInit,
  getPluginWebview,
  isPluginWebviewRunning,
  launchPluginWebview,
  listPluginWebviews,
  onPluginDisabled,
  onPluginUninstalled,
  PLUGIN_WEBVIEW_INIT_TYPE,
  pluginWebviewFrameKey,
  teardownAllPluginWebviews,
  teardownPluginWebview,
  type PluginWebviewSession,
} from "../../src/plugins/isolation";
import type { PluginRecord } from "../../src/plugins/loader";

let passed = 0;
let failed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};
const throwsType = (fn: () => unknown): boolean => {
  try { fn(); return false; } catch (e) { return e instanceof TypeError; }
};
const sha256Hex = (t: string) => createHash("sha256").update(t, "utf8").digest("hex");

// ── A: release-verify branches the checks.ts/plane9/sweep133 pins miss ──
const GOOD_SHA = "a".repeat(64);
const rvAsset = (file: string, over: Record<string, unknown> = {}) => ({
  url: `https://titer.smitpatel.net/downloads/${file}`,
  sha256: GOOD_SHA,
  size: 100,
  ...over,
});
function rvManifest(patch: Record<string, unknown> = {}): ChannelManifest {
  return {
    version: "2.6.1",
    build: 74,
    update: rvAsset("Titer-2.6.1.zip"),
    full: rvAsset("Titer-2.6.1-aarch64.dmg"),
    ...patch,
  } as ChannelManifest;
}
function siteHtml(over: { intro?: string; cards?: string; intel?: boolean } = {}): string {
  const card = (label: string, file: string) =>
    `<article class="download-card"><h3>${label}</h3><a href="https://github.com/smitpatel316/Titer/releases/download/v2.6.1/${file}">Download for ${label}</a></article>`;
  return [
    over.intro ?? '<p class="section-intro">Version 2.6.1 · <a href="https://github.com/smitpatel316/Titer/releases/tag/v2.6.1">Release notes and checksums</a></p>',
    over.cards ?? card("Mac", "Titer-2.6.1-aarch64.dmg") + card("Windows", "Titer-2.6.1-windows-x64.exe") + card("Linux", "Titer-2.6.1-linux.AppImage"),
    over.intel === false ? "" : '<a href="https://github.com/smitpatel316/Titer/releases/download/v2.6.1/Titer-2.6.1-x64.dmg">Intel</a>',
  ].join("\n");
}
const RV_EXP = { version: "2.6.1", build: 74 };

await check("A1 manifest: omitted expected build still demands a positive build", () => {
  const noBuild = rvManifest(); delete (noBuild as unknown as Record<string, unknown>)["build"];
  ok(verifyChannelManifest(noBuild, { version: "2.6.1" }).some((i) => i.includes("positive build")), "missing build flagged");
  ok(verifyChannelManifest({ ...rvManifest(), build: 0 }, { version: "2.6.1" }).some((i) => i.includes("positive build")), "zero build flagged");
  deepStrictEqual(verifyChannelManifest(rvManifest(), { version: "2.6.1" }), []);
});
await check("A2 manifest: mac/windows latestBuild mismatch and updateUrl rules", () => {
  const withBlocks = (platforms: Record<string, unknown>) =>
    rvManifest({ startup: { enabled: true, platforms } });
  const base = { latestVersion: "2.6.1", minVersion: "1.0.0" };
  ok(verifyChannelManifest(withBlocks({ mac: { ...base, latestBuild: 73 } }), RV_EXP).some((i) => i.includes("mac latestBuild")), "mac latestBuild flagged");
  ok(verifyChannelManifest(withBlocks({ windows: { ...base, latestBuild: 73 } }), RV_EXP).some((i) => i.includes("windows latestBuild")), "windows latestBuild flagged");
  ok(
    verifyChannelManifest(withBlocks({ windows: { ...base, updateUrl: "https://titer.smitpatel.net/downloads/Titer-2.6.0-windows-x64.exe" } }), RV_EXP)
      .some((i) => i.includes("windows updateUrl")),
    "stale windows updateUrl flagged",
  );
  ok(
    verifyChannelManifest(withBlocks({ linux: { ...base, updateUrl: "https://titer.smitpatel.net/downloads/Titer-2.6.0-linux.AppImage" } }), RV_EXP)
      .some((i) => i.includes("linux updateUrl")),
    "stale linux updateUrl flagged",
  );
  const disagree = withBlocks({
    mac: { ...base, updateUrl: "https://titer.smitpatel.net/downloads/Titer-2.6.1-aarch64.dmg" },
  });
  ok(verifyChannelManifest(disagree, RV_EXP).some((i) => i.includes("disagrees")), "mac updateUrl disagreement flagged");
});
await check("A3 manifest: missing full asset and paused-without-reason are flagged", () => {
  const noFull = rvManifest(); delete (noFull as unknown as Record<string, unknown>)["full"];
  ok(verifyChannelManifest(noFull, RV_EXP).some((i) => i.includes("names no full asset")), "missing full flagged");
  const pausedSilent = rvManifest({ startup: { enabled: false } });
  ok(verifyChannelManifest(pausedSilent, RV_EXP).some((i) => i.includes("no reason given")), "silent pause names the missing reason");
});
await check("A4 manifest: asset filename must name the exact version (digit/letter/dot boundaries)", () => {
  for (const file of ["Titer-2.6.10.zip", "Titer-2.6.1a-mac.zip", "Titer-2.6.1.8.zip"]) {
    const m = rvManifest({ update: rvAsset(file) });
    ok(verifyChannelManifest(m, RV_EXP).some((i) => i.includes("does not name version 2.6.1")), `${file} must not pass for 2.6.1`);
  }
});
await check("A5 site: missing intro / missing notes link / missing card are flagged", () => {
  ok(verifySiteCards(siteHtml({ intro: "<p>hello</p>" }), { version: "2.6.1" }).some((i) => i.includes("no download intro")), "no intro flagged");
  const noNotes = siteHtml({ intro: '<p class="section-intro">Version 2.6.1 · ships today</p>' });
  ok(verifySiteCards(noNotes, { version: "2.6.1" }).some((i) => i.includes("no release-notes link")), "intro without notes link flagged");
  const macOnly = siteHtml({ cards: '<article class="download-card"><h3>Mac</h3><a href="https://github.com/smitpatel316/Titer/releases/download/v2.6.1/Titer-2.6.1-aarch64.dmg">Download for Mac</a></article>' });
  ok(verifySiteCards(macOnly, { version: "2.6.1" }).some((i) => i.includes("no Windows download card")), "missing Windows card flagged");
  ok(verifySiteCards(macOnly, { version: "2.6.1" }).some((i) => i.includes("no Linux download card")), "missing Linux card flagged");
});
await check("A6 site: card href wrong-path and anchor-less card shapes", () => {
  const wrongHref = siteHtml().replace(
    "https://github.com/smitpatel316/Titer/releases/download/v2.6.1/Titer-2.6.1-aarch64.dmg",
    "https://titer.smitpatel.net/downloads/Titer-2.6.1-aarch64.dmg",
  );
  const issues = verifySiteCards(wrongHref, { version: "2.6.1" });
  ok(issues.some((i) => i.includes("Mac card links") && i.includes("expected a download")), `href path flagged: ${issues.join(" | ")}`);
  const noAnchor = siteHtml().replace(
    '<a href="https://github.com/smitpatel316/Titer/releases/download/v2.6.1/Titer-2.6.1-aarch64.dmg">Download for Mac</a>',
    "<span>soon</span>",
  );
  const issues2 = verifySiteCards(noAnchor, { version: "2.6.1" });
  ok(issues2.some((i) => i.includes("Mac card links no file")), "anchor-less card reads as no file");
  ok(issues2.some((i) => i.includes("has no download link")), "anchor-less card flagged for no link");
});
await check("A7 site: healthy page verifies clean with no Intel pin; parseSiteCards edges", () => {
  deepStrictEqual(verifySiteCards(siteHtml({ intel: false }), { version: "2.6.1" }), []);
  const cards = parseSiteCards(
    '<article class="download-card"><h3>  Mac  </h3><a href="https://x/Titer-1.0.0-aarch64.dmg">Download now</a></article>' +
    '<article class="other"><h3>Skip</h3></article>' +
    '<article class="download-card"><p>no heading</p><a href="https://x/f.zip">nope</a></article>',
  );
  strictEqual(cards.length, 2);
  strictEqual(cards[0]!.label, "Mac");
  strictEqual(cards[0]!.file, "Titer-1.0.0-aarch64.dmg");
  strictEqual(cards[1]!.label, "");
  strictEqual(cards[1]!.href, null);
  strictEqual(cards[1]!.file, null);
});
await check("A8 github release: prerelease and empty assets are flagged", () => {
  const rel = { tag_name: "v2.6.1", draft: false, prerelease: true, assets: [{ name: "Titer-2.6.1.zip", size: 0 }] };
  const issues = verifyGithubRelease(rel, { version: "2.6.1", assets: ["Titer-2.6.1.zip"] });
  ok(issues.some((i) => i.includes("prerelease")), "prerelease flagged");
  ok(issues.some((i) => i.includes("is empty")), "zero-size asset flagged");
});
await check("A9 update path: paused channel, forced previous, and ahead-of-expectation platforms", () => {
  const paused = rvManifest({ startup: { enabled: false, disabledMessage: "paused" } });
  deepStrictEqual(verifyUpdatePath(paused, { version: "2.6.1", previousVersion: "2.6.0" }), [
    "channel updates are paused, so the in-app update path offers nothing",
  ]);
  const forcedPrev = rvManifest({
    startup: { enabled: true, platforms: { mac: { latestVersion: "2.6.1", minVersion: "2.6.1" }, linux: { latestVersion: "2.6.1", minVersion: "1.0.0" } } },
  });
  ok(
    !verifyUpdatePath(forcedPrev, { version: "2.6.1", previousVersion: "2.6.0" }).some((i) => i.includes("is not offered 2.6.1")),
    "previous version under the floor is forced-offered the cut (sweep137)",
  );
  const linuxAhead = rvManifest({
    startup: { enabled: true, platforms: { mac: { latestVersion: "2.6.1", minVersion: "1.0.0" }, linux: { latestVersion: "2.6.2", minVersion: "1.0.0" } } },
  });
  ok(verifyUpdatePath(linuxAhead, { version: "2.6.1" }).some((i) => i.includes("Linux on 2.6.1 is not quiet")), "linux ahead of the cut flagged");
});

// ── B: publisher-attestation pure helpers (ephemeral TEST root) ─────────
const kp = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"],
);
const pubJwk = (await crypto.subtle.exportKey("jwk", kp.publicKey)) as { n: string; e: string };
const privJwk = (await crypto.subtle.exportKey("jwk", kp.privateKey)) as { n: string; e: string; d: string };
const TEST_KEY: PinnedPublisherKey = { keyId: "test-2026-1", n: pubJwk.n, e: pubJwk.e };
const TEST_ROOT: Readonly<Record<string, readonly PinnedPublisherKey[]>> = { titer: [TEST_KEY] };
const b64u = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64url");
const b64uBytes = (s: string): Uint8Array => Uint8Array.from(Buffer.from(s, "base64url"));
async function signPayload(payload: string): Promise<string> {
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kp.privateKey, new TextEncoder().encode(payload));
  return b64u(new Uint8Array(sig));
}
const ENTRY_SRC = "window.titer = window.titer || {};\n";
function baseManifest(patch: Partial<PluginManifest> = {}): PluginManifest {
  return {
    id: "titer.labforge", name: "LabForge", version: "1.2.3", apiVersion: "3.0",
    author: "Smit Patel", license: "GPL-3.0-or-later", permissions: ["read-table"], entry: "entry.js",
    ...patch,
  };
}
async function signedManifest(
  patch: Partial<PluginManifest> = {},
  entry = ENTRY_SRC,
  analyses: readonly unknown[] = [],
): Promise<PluginManifest> {
  const m = baseManifest({ ...patch, publisherAttestation: { publisher: "titer", keyId: "test-2026-1", signature: "AAAA" } });
  const h = attestedHashes(entry, analyses);
  m.publisherAttestation!.signature = await signPayload(attestationPayload(m, h.entrySha256, h.analysesSha256));
  return m;
}
function deepValue(depth: number): unknown {
  let v: unknown = { leaf: "x" };
  for (let i = 0; i < depth; i++) v = { options: [v] };
  return v;
}

await check("B1 sha256HexSync matches node:crypto at every padding boundary", () => {
  for (const s of ["", "abc", "a".repeat(55), "a".repeat(56), "a".repeat(63), "a".repeat(64), "a".repeat(65), "x".repeat(1000), "héllo→\nline2"]) {
    strictEqual(sha256HexSync(s), sha256Hex(s), `len ${s.length}`);
  }
});
await check("B2 canonicalJson sorts keys recursively, keeps array order", () => {
  strictEqual(canonicalJson({ b: 1, a: { d: 4, c: 3 } }), '{"a":{"c":3,"d":4},"b":1}');
  strictEqual(canonicalJson([3, 1, 2]), "[3,1,2]");
  strictEqual(canonicalJson({ "10": 1, "2": 2 }), '{"10":1,"2":2}');
  strictEqual(canonicalJson({}), "{}");
  strictEqual(canonicalJson([]), "[]");
  strictEqual(canonicalJson(null), "null");
  strictEqual(canonicalJson("s"), '"s"');
  strictEqual(canonicalJson(1.5), "1.5");
});
await check("B3 canonicalJson drops undefined object values, encodes array undefined as null", () => {
  strictEqual(canonicalJson({ a: undefined, b: 1 }), '{"b":1}');
  strictEqual(canonicalJson(undefined), "null");
  strictEqual(canonicalJson([undefined, 1]), "[null,1]");
  strictEqual(canonicalJson({ a: [{ b: undefined }] }), '{"a":[{}]}');
});
await check("B4 canonicalJson depth boundary is exactly MAX_CANONICAL_JSON_DEPTH", () => {
  strictEqual(MAX_CANONICAL_JSON_DEPTH, 64);
  ok(typeof canonicalJson(deepValue(32)) === "string", "depth-32 nesting canonicalises");
  ok(throwsType(() => canonicalJson(deepValue(33))), "depth-33 nesting throws TypeError");
});
await check("B5 attestedManifestContent binds validated fields only, with defensive copies", () => {
  const minimal = baseManifest();
  deepStrictEqual(attestedManifestContent(minimal), {
    id: "titer.labforge", name: "LabForge", version: "1.2.3", apiVersion: "3.0",
    author: "Smit Patel", license: "GPL-3.0-or-later", permissions: ["read-table"], entry: "entry.js",
  });
  const full = baseManifest({
    description: "d", homepage: "https://example.com", minAppVersion: "2.0.0",
    networkHosts: ["https://example.com"],
    publisherAttestation: { publisher: "titer", keyId: "test-2026-1", signature: "AAAA" },
  });
  const content = attestedManifestContent(full);
  ok(!("publisherAttestation" in content), "the attestation itself is never bound");
  strictEqual(content["description"], "d");
  (content["permissions"] as string[]).push("network");
  (content["networkHosts"] as string[]).push("https://evil.example");
  deepStrictEqual(full.permissions, ["read-table"], "result mutation must not reach the manifest");
  deepStrictEqual(full.networkHosts, ["https://example.com"]);
  const again = attestedManifestContent(full);
  full.permissions.push("save-file");
  deepStrictEqual(again["permissions"], ["read-table"], "manifest mutation must not reach an earlier result");
});
await check("B6 attestationPayload format, unattested defaults, and every bound line", async () => {
  const m = await signedManifest();
  const payload = attestationPayload(m, "e".repeat(64), "a".repeat(64));
  const lines = payload.split("\n");
  strictEqual(lines.length, 8);
  strictEqual(lines[0], "titer-publisher-attestation/v1");
  strictEqual(lines[1], "publisher=titer");
  strictEqual(lines[2], "keyId=test-2026-1");
  strictEqual(lines[3], "id=titer.labforge");
  strictEqual(lines[4], "version=1.2.3");
  ok(lines[5]!.startsWith("manifest=") && lines[5]!.length === 9 + 64, "manifest hash line");
  strictEqual(lines[6], `entry=${"e".repeat(64)}`);
  strictEqual(lines[7], `analyses=${"a".repeat(64)}`);
  const unsigned = attestationPayload(baseManifest(), "e".repeat(64), "a".repeat(64)).split("\n");
  strictEqual(unsigned[1], "publisher=titer", "unattested defaults to the reserved publisher");
  strictEqual(unsigned[2], "keyId=", "unattested binds an empty keyId");
  const variants = [
    attestationPayload({ ...m, publisherAttestation: { ...m.publisherAttestation!, publisher: "evil" } }, "e".repeat(64), "a".repeat(64)),
    attestationPayload({ ...m, version: "9.9.9" }, "e".repeat(64), "a".repeat(64)),
    attestationPayload(m, "f".repeat(64), "a".repeat(64)),
    attestationPayload(m, "e".repeat(64), "b".repeat(64)),
  ];
  for (const v of variants) ok(v !== payload, "each bound-field change must change the signed bytes");
});
await check("B6b legacy pre-workspacePanel signature still verifies (LabForge 0.1.20)", async () => {
  const m = baseManifest({ workspacePanel: "project", publisherAttestation: { publisher: "titer", keyId: "test-2026-1", signature: "AAAA" } });
  const h = attestedHashes(ENTRY_SRC, []);
  m.publisherAttestation!.signature = await signPayload(
    attestationPayload(m, h.entrySha256, h.analysesSha256, { legacyPreWorkspacePanel: true }),
  );
  deepStrictEqual(verifyPublisherAttestation(m, h.entrySha256, h.analysesSha256, TEST_ROOT), { ok: true, attested: true });
  // Tampered entry still refuses under legacy acceptance.
  ok(!verifyPublisherAttestation(m, "f".repeat(64), h.analysesSha256, TEST_ROOT).ok);
});
await check("B7 attestedHashes: empty-entry KAT, key-order insensitivity, array-order sensitivity", () => {
  const EMPTY_SHA = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
  strictEqual(attestedHashes(undefined, []).entrySha256, EMPTY_SHA);
  strictEqual(attestedHashes("", []).entrySha256, EMPTY_SHA);
  strictEqual(attestedHashes("abc", []).entrySha256, sha256Hex("abc"));
  strictEqual(
    attestedHashes("x", [{ a: 1, b: 2 }]).analysesSha256,
    attestedHashes("x", [{ b: 2, a: 1 }]).analysesSha256,
  );
  ok(
    attestedHashes("x", [{ a: 1 }, { a: 2 }]).analysesSha256 !== attestedHashes("x", [{ a: 2 }, { a: 1 }]).analysesSha256,
    "analysis order is part of the signed content",
  );
});
await check("B8 rsaPkcs1Sha256Verify accepts a real signature, rejects tamper", async () => {
  const payload = "plane21 rsa probe";
  const sig = await signPayload(payload);
  strictEqual(rsaPkcs1Sha256Verify(TEST_KEY, payload, sig), true);
  strictEqual(rsaPkcs1Sha256Verify(TEST_KEY, `${payload}!`, sig), false);
});
await check("B9 rsaPkcs1Sha256Verify fails closed (never throws) on malformed signatures", async () => {
  const payload = "plane21 rsa probe";
  const sig = await signPayload(payload);
  strictEqual(rsaPkcs1Sha256Verify(TEST_KEY, payload, sig.slice(0, -2)), false, "truncated");
  strictEqual(rsaPkcs1Sha256Verify(TEST_KEY, payload, ""), false, "empty");
  strictEqual(rsaPkcs1Sha256Verify(TEST_KEY, payload, "!!!not-base64!!!"), false, "garbage");
  strictEqual(rsaPkcs1Sha256Verify(TEST_KEY, payload, b64u(new Uint8Array(256))), false, "zero signature");
});
await check("B10 rsaPkcs1Sha256Verify rejects s >= n and a too-small modulus", () => {
  // The modulus itself as the signature integer: s == n must fail.
  strictEqual(rsaPkcs1Sha256Verify(TEST_KEY, "p", b64u(b64uBytes(TEST_KEY.n))), false);
  const tiny: PinnedPublisherKey = { keyId: "t", n: b64u(new Uint8Array(32).fill(7)), e: "AQAB" };
  strictEqual(rsaPkcs1Sha256Verify(tiny, "p", b64u(new Uint8Array(32).fill(9))), false, "k too small for DigestInfo+padding");
});
await check("B11 rsaPkcs1Sha256Verify strict EM comparison: hand-signed padding mutants fail", () => {
  const nBytes = b64uBytes(privJwk.n);
  const k = nBytes.length;
  const toBig = (b: Uint8Array): bigint => b.reduce<bigint>((a, x) => (a << 8n) | BigInt(x), 0n);
  const toBytes = (v: bigint): Uint8Array => {
    const out = new Uint8Array(k);
    let t = v;
    for (let i = k - 1; i >= 0; i--) { out[i] = Number(t & 0xffn); t >>= 8n; }
    return out;
  };
  const pow = (base: bigint, exp: bigint, mod: bigint): bigint => {
    let r = 1n; let b = base % mod; let e = exp;
    while (e > 0n) { if (e & 1n) r = (r * b) % mod; b = (b * b) % mod; e >>= 1n; }
    return r;
  };
  const n = toBig(nBytes);
  const d = toBig(b64uBytes(privJwk.d));
  const payload = "plane21 manual em probe";
  const digestInfo = Buffer.concat([
    Buffer.from("3031300d060960864801650304020105000420", "hex"),
    createHash("sha256").update(payload, "utf8").digest(),
  ]);
  const buildEm = (mutate: (em: Uint8Array) => void): string => {
    const em = new Uint8Array(k);
    em[1] = 0x01;
    em.fill(0xff, 2, k - digestInfo.length - 1);
    em.set(digestInfo, k - digestInfo.length);
    mutate(em);
    return b64u(toBytes(pow(toBig(em), d, n)));
  };
  strictEqual(rsaPkcs1Sha256Verify(TEST_KEY, payload, buildEm(() => {})), true, "control: valid manual EM verifies");
  const mutants: [string, (em: Uint8Array) => void][] = [
    ["header", (em) => { em[1] = 0x02; }],
    ["padding byte", (em) => { em[10] = 0xfe; }],
    ["separator", (em) => { em[k - digestInfo.length - 1] = 0x01; }],
    ["digest byte", (em) => { em[k - 1] ^= 0xff; }],
  ];
  for (const [label, mutate] of mutants) {
    strictEqual(rsaPkcs1Sha256Verify(TEST_KEY, payload, buildEm(mutate)), false, `${label} mutant must fail`);
  }
});
await check("B12 verifyPublisherAttestation: remaining verdict rows", async () => {
  const h = attestedHashes(ENTRY_SRC, []);
  // Reserved id signed by another publisher: refused before key lookup.
  const wrongPub = baseManifest({
    publisherAttestation: { publisher: "evil", keyId: "test-2026-1", signature: "AAAA" },
  });
  wrongPub.publisherAttestation!.signature = await signPayload(
    attestationPayload(wrongPub, h.entrySha256, h.analysesSha256),
  );
  const vWrong = verifyPublisherAttestation(wrongPub, h.entrySha256, h.analysesSha256, {
    titer: [TEST_KEY], evil: [TEST_KEY],
  });
  ok(!vWrong.ok && vWrong.reason.includes("evil") && /reserved/.test(vWrong.reason), "reserved id + foreign publisher refused");
  // Unknown keyId names the key it refused.
  const unknownKey = { ...wrongPub, publisherAttestation: { publisher: "titer", keyId: "nope-9", signature: "AAAA" } };
  const vUnknown = verifyPublisherAttestation(unknownKey, h.entrySha256, h.analysesSha256, TEST_ROOT);
  ok(!vUnknown.ok && vUnknown.reason.includes("nope-9"), "unknown keyId refused by name");
  // Own-property publisher with an empty key list is unpinned, not a crash.
  const vEmpty = verifyPublisherAttestation(
    { ...unknownKey, publisherAttestation: { publisher: "titer", keyId: "test-2026-1", signature: "AAAA" } },
    h.entrySha256, h.analysesSha256, { titer: [] },
  );
  ok(!vEmpty.ok && /does not pin/.test(vEmpty.reason), "empty key list refused as unpinned");
  // A null entry ahead of the real key is skipped by the exact-key find.
  const good = await signedManifest();
  const vMixed = verifyPublisherAttestation(good, h.entrySha256, h.analysesSha256, {
    titer: [null, TEST_KEY],
  } as unknown as Readonly<Record<string, readonly PinnedPublisherKey[]>>);
  deepStrictEqual(vMixed, { ok: true, attested: true });
  // Non-reserved id with a valid attestation verifies as attested.
  const thirdParty = baseManifest({ id: "example.widgets" });
  thirdParty.publisherAttestation = { publisher: "titer", keyId: "test-2026-1", signature: "AAAA" };
  thirdParty.publisherAttestation.signature = await signPayload(
    attestationPayload(thirdParty, h.entrySha256, h.analysesSha256),
  );
  deepStrictEqual(verifyPublisherAttestation(thirdParty, h.entrySha256, h.analysesSha256, TEST_ROOT), { ok: true, attested: true });
  // Reserved id with no attestation at all.
  const vUnsigned = verifyPublisherAttestation(baseManifest(), h.entrySha256, h.analysesSha256, TEST_ROOT);
  ok(!vUnsigned.ok && /reserved/.test(vUnsigned.reason), "unsigned reserved id refused");
});
await check("B13 verifyRecordAttestation: TOCTOU arm and entry-hash resolution matrix", async () => {
  const m = await signedManifest();
  const storedSha = sha256Hex(ENTRY_SRC);
  const swapped = verifyRecordAttestation(m, [], ENTRY_SRC, sha256Hex("tampered"), TEST_ROOT);
  ok(!swapped.ok && /no longer matches its signed entry file/.test(swapped.reason), "stored source vs stored hash mismatch refused");
  deepStrictEqual(verifyRecordAttestation(m, [], ENTRY_SRC, storedSha, TEST_ROOT), { ok: true, attested: true });
  deepStrictEqual(verifyRecordAttestation(m, [], undefined, storedSha, TEST_ROOT), { ok: true, attested: true });
  deepStrictEqual(verifyRecordAttestation(m, [], ENTRY_SRC, undefined, TEST_ROOT), { ok: true, attested: true });
  const unsignedReserved = verifyRecordAttestation(baseManifest(), [], ENTRY_SRC, undefined, TEST_ROOT);
  ok(!unsignedReserved.ok, "unsigned reserved record refused at re-verify");
});
await check("B14 isReservedPluginId edges", () => {
  strictEqual(isReservedPluginId("titer."), true);
  strictEqual(isReservedPluginId("titer.labforge"), true);
  strictEqual(isReservedPluginId("titer"), false);
  strictEqual(isReservedPluginId("Titer.labforge"), false);
  strictEqual(isReservedPluginId("example.titer"), false);
  strictEqual(isReservedPluginId(""), false);
});

// ── C: plugin manifest pure helpers ─────────────────────────────────────
await check("C1 parseSemver (manifest copy) exact matrix", () => {
  deepStrictEqual(parseSemver("1.2.3"), { major: 1, minor: 2, patch: 3 });
  deepStrictEqual(parseSemver("v1.2.3"), { major: 1, minor: 2, patch: 3 });
  deepStrictEqual(parseSemver("1.2"), { major: 1, minor: 2, patch: 0 });
  deepStrictEqual(parseSemver(" 1.2.3 "), { major: 1, minor: 2, patch: 3 });
  deepStrictEqual(parseSemver("01.002.3"), { major: 1, minor: 2, patch: 3 });
  strictEqual(parseSemver("1"), null);
  strictEqual(parseSemver("1.2.3.4"), null);
  strictEqual(parseSemver("1.2-alpha"), null);
  strictEqual(parseSemver(""), null);
  strictEqual(parseSemver(123), null);
  strictEqual(parseSemver(null), null);
});
await check("C2 semverAtLeast ordering", () => {
  const v = (s: string) => parseSemver(s)!;
  strictEqual(semverAtLeast(v("1.2.3"), v("1.2.3")), true);
  strictEqual(semverAtLeast(v("1.2.4"), v("1.2.3")), true);
  strictEqual(semverAtLeast(v("1.2.3"), v("1.2.4")), false);
  strictEqual(semverAtLeast(v("1.3.0"), v("1.2.9")), true);
  strictEqual(semverAtLeast(v("2.0.0"), v("1.9.9")), true);
  strictEqual(semverAtLeast(v("0.0.0"), v("0.0.1")), false);
});
await check("C3 isValidPluginId boundaries", () => {
  strictEqual(isValidPluginId("a" + "b".repeat(127)), true, "128 chars admitted");
  strictEqual(isValidPluginId("a" + "b".repeat(128)), false, "129 chars refused");
  strictEqual(isValidPluginId("9lives"), true, "digit-first admitted by the charset");
  strictEqual(isValidPluginId("Abc"), false);
  strictEqual(isValidPluginId(""), false);
  strictEqual(isValidPluginId(42), false);
  strictEqual(isValidPluginId("a_b-c.d9"), true);
});
const VALID_MANIFEST = {
  id: "example.widgets", name: "Widgets", version: "1.0.0", apiVersion: "3.0",
  author: "Pin", license: "MIT", permissions: ["read-table"],
};
await check("C4 validatePluginManifest rejects non-objects with the single shape error", () => {
  for (const bad of [null, [], "x", 42]) {
    const r = validatePluginManifest(bad);
    ok("errors" in r && r.errors.length === 1 && /must be a JSON object/.test(r.errors[0]!), `shape error for ${JSON.stringify(bad)}`);
  }
});
await check("C5 validatePluginManifest field errors: lengths, duplicate permission, typed fields", () => {
  const errs = (patch: Record<string, unknown>) => {
    const r = validatePluginManifest({ ...VALID_MANIFEST, ...patch });
    return "errors" in r ? r.errors : [];
  };
  ok(errs({ name: "n".repeat(129) }).some((e) => /name/.test(e)), "129-char name refused");
  ok(errs({ license: "L".repeat(257) }).some((e) => /license/.test(e)), "257-char license refused");
  ok(errs({ permissions: ["read-table", "read-table"] }).some((e) => /listed twice/.test(e)), "duplicate permission refused");
  ok(errs({ description: 42 }).some((e) => /description/.test(e)), "non-string description refused");
  ok(errs({ homepage: {} }).some((e) => /homepage/.test(e)), "non-string homepage refused");
  const blankEntry = errs({ entry: "   " });
  strictEqual(blankEntry.length, 1, "blank entry is exactly one error");
  ok(/entry/.test(blankEntry[0]!), "blank entry error names the entry");
  ok(errs({ minAppVersion: "soon" }).some((e) => /minAppVersion/.test(e)), "malformed minAppVersion refused");
});
await check("C6 validatePluginManifest fetch origins: localhost http admitted, remote http/userinfo refused", () => {
  const verdict = (hosts: unknown) => validatePluginManifest({ ...VALID_MANIFEST, permissions: ["network"], networkHosts: hosts });
  ok("manifest" in verdict(["http://localhost:3000"]), "http localhost origin admitted");
  ok("manifest" in verdict(["http://127.0.0.1:8080"]), "http loopback admitted");
  ok("manifest" in verdict(["https://example.com/"]), "https root slash admitted");
  for (const hosts of [["http://example.com"], ["https://user@example.com"], [""], ["example.com"]]) {
    const r = verdict(hosts);
    ok("errors" in r && r.errors.some((e) => /networkHosts/.test(e)), `origin ${JSON.stringify(hosts)} refused`);
  }
});
await check("C7 validatePluginManifest attestation shape bounds; unsigned reserved validates (loader refuses)", () => {
  const withAtt = (att: unknown) => validatePluginManifest({ ...VALID_MANIFEST, publisherAttestation: att });
  const attErrs = (r: ReturnType<typeof validatePluginManifest>): string[] => ("errors" in r ? r.errors : []);
  ok(attErrs(withAtt("nope")).some((e) => /publisherAttestation/.test(e)), "string attestation refused");
  ok(attErrs(withAtt([])).some((e) => /publisherAttestation/.test(e)), "array attestation refused");
  ok(attErrs(withAtt({ publisher: "titer", signature: "AAAA" })).some((e) => /keyId/.test(e)), "missing keyId refused");
  ok(attErrs(withAtt({ publisher: " ", keyId: "k", signature: "AAAA" })).some((e) => /publisher/.test(e)), "blank publisher refused");
  ok(attErrs(withAtt({ publisher: "titer", keyId: "k", signature: "abc+def=" })).some((e) => /signature/.test(e)), "standard-base64 signature refused (url alphabet only)");
  ok(attErrs(withAtt({ publisher: "titer", keyId: "k", signature: "A".repeat(1025) })).some((e) => /signature/.test(e)), "1025-char signature refused");
  ok("manifest" in withAtt({ publisher: "titer", keyId: "k", signature: "A".repeat(1024) }), "1024-char signature admitted");
  const unsignedReserved = validatePluginManifest({ ...VALID_MANIFEST, id: "titer.labforge" });
  ok("manifest" in unsignedReserved, "manifest validation is shape-only: the loader's parse-time check refuses unsigned reserved ids");
});
await check("C8 validatePluginManifest result shaping: trims, drops unknowns, copies collections", () => {
  const input = {
    ...VALID_MANIFEST, name: "  Widgets  ", author: " Pin ", license: " MIT ",
    networkHosts: ["https://example.com"], extra: "drop me",
    publisherAttestation: { publisher: "titer", keyId: "k1", signature: "AAAA", extra: 1 },
  };
  const r = validatePluginManifest(input);
  ok("manifest" in r);
  if (!("manifest" in r)) return;
  strictEqual(r.manifest.name, "Widgets");
  strictEqual(r.manifest.author, "Pin");
  strictEqual(r.manifest.license, "MIT");
  ok(!("extra" in r.manifest), "unknown top-level keys are dropped");
  deepStrictEqual(Object.keys(r.manifest.publisherAttestation!).sort(), ["keyId", "publisher", "signature"]);
  ok(r.manifest.publisherAttestation !== (input.publisherAttestation as unknown), "attestation is rebuilt, not aliased");
  input.permissions.push("save-file");
  input.networkHosts!.push("https://evil.example");
  deepStrictEqual(r.manifest.permissions, ["read-table"], "input mutation must not reach the result");
  deepStrictEqual(r.manifest.networkHosts, ["https://example.com"]);
});
await check("C9 describePermissions direct: scoped, empty, legacy lines and allowlist order", () => {
  deepStrictEqual(describePermissions(["network"]), ["Access the network (off unless you approve it)"]);
  deepStrictEqual(describePermissions(["network"], []), [
    "Access the network — no hosts declared, so nothing is fetchable (off unless you approve it)",
  ]);
  deepStrictEqual(describePermissions(["network"], ["https://a.example", "https://b.example"]), [
    "Access the network — only https://a.example, https://b.example (off unless you approve it)",
  ]);
  const ordered = describePermissions(["secure-storage", "read-table"]);
  strictEqual(ordered.length, 2);
  ok(/Read the open table/.test(ordered[0]!), "allowlist order wins over input order");
  ok(/sign-in/.test(ordered[1]!), "secure-storage second");
  deepStrictEqual(describePermissions(["teleport"] as unknown as PluginManifest["permissions"]), []);
  deepStrictEqual(describePermissions([]), []);
});
await check("C10 pluginIncompatibility edges: unparseable inputs never invent a refusal", () => {
  const m = (patch: Partial<PluginManifest>) => ({ ...baseManifest(), ...patch });
  strictEqual(pluginIncompatibility(m({ apiVersion: "x" }), "2.0.0"), null, "unparseable apiVersion falls through");
  strictEqual(pluginIncompatibility(m({ minAppVersion: "soon" }), "2.0.0"), null, "unparseable floor falls through");
  strictEqual(pluginIncompatibility(m({ minAppVersion: "2.0.0" }), "garbage"), null, "unparseable app version falls through");
  strictEqual(pluginIncompatibility(m({ minAppVersion: "2.0.0" }), "2.0.0"), null, "app exactly at the floor runs");
  const below = pluginIncompatibility(m({ minAppVersion: "9.9.9" }), "2.0.0");
  ok(below !== null && below.includes("9.9.9 or newer"), "app below the floor names the floor");
  const apiFirst = pluginIncompatibility(m({ apiVersion: "2.0", minAppVersion: "9.9.9" }), "2.0.0");
  ok(apiFirst !== null && /2\.x/.test(apiFirst) && !apiFirst.includes("9.9.9"), "api-major refusal precedes the floor");
});
await check("C11 manifestReviewLines with and without description/permissions", () => {
  const plain = manifestReviewLines(baseManifest({ entry: undefined }));
  strictEqual(plain[0], "LabForge 1.2.3 by Smit Patel");
  strictEqual(plain[1], "License: GPL-3.0-or-later");
  const described = manifestReviewLines(baseManifest({ description: "Does things." }));
  strictEqual(described[2], "Does things.");
  const none = manifestReviewLines(baseManifest({ permissions: [] }));
  strictEqual(none[none.length - 1], "This plugin asks for no permissions.");
});

// ── D: isolation launch/session lifecycle (unattested records) ──────────
function makeRecord(
  id: string,
  opts: {
    status?: PluginRecord["status"];
    granted?: PluginRecord["grantedPermissions"];
    declared?: PluginManifest["permissions"];
    entrySource?: string;
    withEntry?: boolean;
  } = {},
): PluginRecord {
  return {
    manifest: {
      id, name: id, version: "1.0.0", apiVersion: "3.0", author: "Pin", license: "MIT",
      permissions: opts.declared ?? ["read-table"],
      ...(opts.withEntry === false ? {} : { entry: "entry.js" }),
    },
    analyses: [],
    status: opts.status ?? "enabled",
    installedAt: "2026-01-01T00:00:00.000Z",
    grantedPermissions: opts.granted ?? ["read-table"],
    source: { kind: "folder", name: "fx" },
    entrySource: opts.entrySource ?? ENTRY_SRC,
  };
}
const alwaysOn = () => true;

await check("D1 disabled record refuses to launch, no session registered", () => {
  teardownAllPluginWebviews();
  const launched = launchPluginWebview(makeRecord("example.d1", { status: "disabled" }), { isEnabled: alwaysOn });
  ok("error" in launched && launched.error.length > 0, "disabled launch refused with a notice");
  strictEqual(getPluginWebview("example.d1"), undefined);
});
await check("D2 launched session carries copied grants/declared and the caller's enabled check", () => {
  teardownAllPluginWebviews();
  const record = makeRecord("example.d2", { granted: ["read-table"], declared: ["read-table", "save-file"] });
  const launched = launchPluginWebview(record, { source: "SRC1", isEnabled: alwaysOn });
  ok("session" in launched);
  if (!("session" in launched)) return;
  strictEqual(launched.session.pluginName, "example.d2");
  strictEqual(launched.session.entry, "entry.js");
  strictEqual(launched.session.source, "SRC1");
  deepStrictEqual(launched.session.grantedPermissions, ["read-table"]);
  deepStrictEqual(launched.session.declaredPermissions, ["read-table", "save-file"]);
  strictEqual(launched.session.calls, 0);
  strictEqual(launched.session.denied, 0);
  strictEqual(launched.session.status, "running");
  strictEqual(launched.session.checkEnabled, alwaysOn);
  ok(!Number.isNaN(Date.parse(launched.session.launchedAt)), "launchedAt is an ISO timestamp");
  record.grantedPermissions.push("network");
  record.manifest.permissions.push("network");
  deepStrictEqual(launched.session.grantedPermissions, ["read-table"], "session grants are a copy");
  deepStrictEqual(launched.session.declaredPermissions, ["read-table", "save-file"], "session declared set is a copy");
});
await check("D3 entry-less record launches with no entry key and empty source", () => {
  teardownAllPluginWebviews();
  const launched = launchPluginWebview(makeRecord("example.d3", { withEntry: false }), { isEnabled: alwaysOn });
  ok("session" in launched);
  if (!("session" in launched)) return;
  ok(!("entry" in launched.session), "no entry key when the manifest names none");
  strictEqual(launched.session.source, "");
});
await check("D4 relaunch with narrower grants replaces the session (revoked permission cannot survive)", () => {
  teardownAllPluginWebviews();
  const first = launchPluginWebview(
    makeRecord("example.d4", { granted: ["read-table", "save-file"], declared: ["read-table", "save-file"] }),
    { source: "S", isEnabled: alwaysOn },
  );
  const second = launchPluginWebview(
    makeRecord("example.d4", { granted: ["read-table"], declared: ["read-table", "save-file"] }),
    { source: "S", isEnabled: alwaysOn },
  );
  ok("session" in first && "session" in second && first.session !== second.session, "grant change replaces the session");
  if ("session" in first) strictEqual(first.session.status, "torn-down");
  if ("session" in second) deepStrictEqual(second.session.grantedPermissions, ["read-table"]);
});
await check("D5 relaunch with a narrower declared set replaces the session", () => {
  teardownAllPluginWebviews();
  const first = launchPluginWebview(
    makeRecord("example.d5", { declared: ["read-table", "save-file"] }),
    { source: "S", isEnabled: alwaysOn },
  );
  const second = launchPluginWebview(
    makeRecord("example.d5", { declared: ["read-table"] }),
    { source: "S", isEnabled: alwaysOn },
  );
  ok("session" in first && "session" in second && first.session !== second.session, "declared change replaces the session");
});
await check("D6 relaunch identity: changed source replaces, omitted source reuses the live session", () => {
  teardownAllPluginWebviews();
  const record = makeRecord("example.d6");
  const first = launchPluginWebview(record, { source: "V1", isEnabled: alwaysOn });
  const reused = launchPluginWebview(record, { isEnabled: alwaysOn });
  ok("session" in first && "session" in reused && first.session === reused.session, "no-source relaunch returns the live session");
  if ("session" in reused) strictEqual(reused.session.source, "V1", "the record source does not rewrite a running unattested frame");
  const replaced = launchPluginWebview(record, { source: "V2", isEnabled: alwaysOn });
  ok("session" in replaced && "session" in first && replaced.session !== first.session, "changed source replaces");
  if ("session" in replaced) strictEqual(replaced.session.source, "V2");
});
await check("D7 default enabled check reads the live registry (unregistered plugin is not enabled)", () => {
  teardownAllPluginWebviews();
  const launched = launchPluginWebview(makeRecord("example.d7"));
  ok("session" in launched);
  if ("session" in launched) strictEqual(launched.session.checkEnabled(), false);
});
await check("D8 teardown lifecycle and disable/uninstall hooks", () => {
  teardownAllPluginWebviews();
  const launched = launchPluginWebview(makeRecord("example.d8"), { source: "S", isEnabled: alwaysOn });
  ok("session" in launched);
  strictEqual(isPluginWebviewRunning("example.d8"), true);
  strictEqual(teardownPluginWebview("example.d8"), true, "first teardown reports true");
  if ("session" in launched) strictEqual(launched.session.status, "torn-down");
  strictEqual(getPluginWebview("example.d8"), undefined);
  strictEqual(isPluginWebviewRunning("example.d8"), false);
  strictEqual(teardownPluginWebview("example.d8"), false, "second teardown reports false");
  strictEqual(onPluginDisabled("example.d8"), false, "disable hook on a gone frame reports false");
  launchPluginWebview(makeRecord("example.d8"), { source: "S", isEnabled: alwaysOn });
  strictEqual(onPluginUninstalled("example.d8"), true, "uninstall hook tears down a live frame");
});
await check("D9 teardownAll returns the torn-down ids; list is sorted by plugin id", () => {
  teardownAllPluginWebviews();
  launchPluginWebview(makeRecord("example.b9"), { source: "S", isEnabled: alwaysOn });
  launchPluginWebview(makeRecord("example.a9"), { source: "S", isEnabled: alwaysOn });
  deepStrictEqual(listPluginWebviews().map((s) => s.pluginId), ["example.a9", "example.b9"]);
  const ids = teardownAllPluginWebviews();
  deepStrictEqual([...ids].sort(), ["example.a9", "example.b9"]);
  deepStrictEqual(listPluginWebviews(), []);
});
await check("D10 buildPluginWebviewInit shape and command-catalogue copy isolation", () => {
  const init = buildPluginWebviewInit("söurce→", "example.x");
  strictEqual(init.type, PLUGIN_WEBVIEW_INIT_TYPE);
  strictEqual(init.pluginId, "example.x");
  strictEqual(init.source, "söurce→");
  ok(init.commands.length > 0, "closed catalogue present");
  (init.commands as string[]).push("titer.evil");
  const again = buildPluginWebviewInit("", "example.x");
  ok(!again.commands.includes("titer.evil"), "mutating one init must not poison the catalogue");
  ok(init.commands !== again.commands, "each init gets its own commands array");
});
await check("D11 pluginWebviewFrameKey: FNV-1a KAT and identity sensitivity", () => {
  const base = { pluginId: "example.x", launchedAt: "2026-01-01T00:00:00.000Z", source: "" } as PluginWebviewSession;
  strictEqual(pluginWebviewFrameKey(base), "example.x@2026-01-01T00:00:00.000Z#811c9dc5");
  strictEqual(pluginWebviewFrameKey({ ...base }), pluginWebviewFrameKey(base), "stable for identical identity");
  ok(pluginWebviewFrameKey({ ...base, source: "x" }) !== pluginWebviewFrameKey(base), "source change rekeys");
  ok(pluginWebviewFrameKey({ ...base, launchedAt: "2026-01-02T00:00:00.000Z" }) !== pluginWebviewFrameKey(base), "relaunch rekeys");
  ok(pluginWebviewFrameKey({ ...base, pluginId: "example.y" }) !== pluginWebviewFrameKey(base), "plugin change rekeys");
  teardownAllPluginWebviews();
});

// ── E: channel platform/arch UA seams + decide/fetch gap rows ───────────
const origNavigator = (globalThis as { navigator?: unknown }).navigator;
function stubUa(ua: string | null): void {
  if (ua === null) {
    delete (globalThis as { navigator?: unknown }).navigator;
  } else {
    Object.defineProperty(globalThis, "navigator", { value: { userAgent: ua }, configurable: true, writable: true });
  }
}
function restoreNavigator(): void {
  if (origNavigator === undefined) stubUa(null);
  else Object.defineProperty(globalThis, "navigator", { value: origNavigator, configurable: true, writable: true });
}

await check("E1 platform/arch UA sniff matrix (no shell in the Node env)", async () => {
  try {
    stubUa("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)");
    strictEqual(currentPlatform(), "macos");
    strictEqual(isMacOs(), true);
    strictEqual(await currentArch(), "x64", "Intel UA reads x64 through the fallback sniff");
    stubUa("Mozilla/5.0 (Macintosh; Tablet; arm64)");
    strictEqual(await currentArch(), "arm64");
    stubUa("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
    strictEqual(currentPlatform(), "windows");
    strictEqual(isMacOs(), false);
    strictEqual(await currentArch(), "x64");
    stubUa("Mozilla/5.0 (X11; Linux aarch64)");
    strictEqual(currentPlatform(), "linux");
    strictEqual(await currentArch(), "arm64");
    stubUa("Mozilla/5.0 (X11; Linux)");
    strictEqual(await currentArch(), "unknown");
    stubUa(null);
    strictEqual(currentPlatform(), "linux", "no navigator reads linux");
    strictEqual(isMacOs(), false);
    strictEqual(await currentArch(), "unknown");
  } finally {
    restoreNavigator();
  }
});
await check("E2 decideUpdate malformed-shape throws the manifest errors miss", () => {
  const asManifest = (v: unknown): ChannelManifest => v as ChannelManifest;
  const throwsMsg = (fn: () => unknown, re: RegExp): boolean => {
    try { fn(); return false; } catch (e) { return re.test(e instanceof Error ? e.message : String(e)); }
  };
  ok(throwsMsg(() => decideUpdate("2.0.40", asManifest({ version: "2.0.41", startup: "x" }), true), /startup is not an object/), "startup string throws");
  ok(throwsMsg(() => decideUpdate("2.0.40", asManifest({ version: "2.0.41", startup: { platforms: [] } }), true), /platforms is not an object/), "platforms array throws");
  ok(
    throwsMsg(
      () => decideUpdate("2.0.40", asManifest({ version: "2.0.41", startup: { platforms: { mac: "yes" } } }), true),
      /platform entry is not an object/,
    ),
    "platform entry string throws",
  );
});
await check("E3 decideUpdate precedence: quiet beats forced; current == floor is optional", () => {
  const m = (minVersion: string) =>
    ({
      version: "2.0.41",
      startup: { platforms: { mac: { latestVersion: "2.0.41", minVersion } } },
    }) as ChannelManifest;
  deepStrictEqual(decideUpdate("2.0.41", m("2.0.42"), true), { kind: "quiet" }, "already on latest: quiet even below a raised floor");
  deepStrictEqual(decideUpdate("2.0.40", m("2.0.40"), true), { kind: "optional", version: "2.0.41" }, "current == minVersion is not forced");
  deepStrictEqual(decideUpdate("2.0.40", m("2.0.41"), true), { kind: "forced", version: "2.0.41" });
});
await check("E4 fetchChannelManifest: startup-shape rejects and error/cache flag transitions", async () => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, String(v)); },
      removeItem: (k: string) => { store.delete(k); },
    },
    configurable: true,
    writable: true,
  });
  const fetchCase = (body: unknown, cache?: string) => {
    store.clear();
    if (cache !== undefined) store.set("titer.updateManifest", cache);
    return fetchChannelManifest(async () => (typeof body === "string" ? body : JSON.stringify(body)));
  };
  try {
    strictEqual(await fetchCase({ version: "2.0.41", startup: "x" }), null, "non-object startup rejected");
    strictEqual(await fetchCase({ version: "2.0.41", startup: { disabledMessage: 42 } }), null, "non-string disabledMessage rejected");
    const good = await fetchCase({ version: "2.0.41" });
    strictEqual(good?.version, "2.0.41");
    strictEqual(lastChannelManifestWasCached(), false, "live answer is not cache");
    strictEqual(lastChannelFetchError(), null, "live answer clears the error");
    // Live throw with a corrupt cache: null, unflagged, named error.
    store.clear();
    store.set("titer.updateManifest", "{not json");
    const corrupt = await fetchChannelManifest(async () => { throw new TypeError("net down"); });
    strictEqual(corrupt, null);
    strictEqual(lastChannelManifestWasCached(), false);
    strictEqual(lastChannelFetchError(), "TypeError: net down");
    // Live throw with a valid cache: stale bytes, flagged as cache.
    store.set("titer.updateManifest", JSON.stringify({ version: "2.0.40" }));
    const cached = await fetchChannelManifest(async () => { throw "oops"; });
    strictEqual(cached?.version, "2.0.40");
    strictEqual(lastChannelManifestWasCached(), true);
    strictEqual(lastChannelFetchError(), "oops", "non-Error throws stringify into the reason");
    // Unparseable answer: the SyntaxError is the named reason, no cache to serve.
    strictEqual(await fetchCase("<html>nope</html>"), null);
    ok((lastChannelFetchError() ?? "").startsWith("SyntaxError:"), "unparseable answer names the parse error");
    // Answered-but-not-a-manifest names what arrived, then serves cache.
    const answered = await fetchCase({ hello: 1 }, JSON.stringify({ version: "2.0.39" }));
    strictEqual(answered?.version, "2.0.39");
    strictEqual(lastChannelManifestWasCached(), true);
    ok((lastChannelFetchError() ?? "").startsWith("the channel answered, but not with a manifest"), "wrong-shape answer is named");
  } finally {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

console.log(`\nplane21/d: ${passed} passed / ${failed} failed`);
process.exitCode = failed > 0 ? 1 : 0;
