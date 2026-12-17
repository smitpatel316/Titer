/// <reference types="node" />
// Lane D (Round 9, plane9/release-surface): release-surface audit pins.
//
// Base: origin/main c122cf5d (Titer 2.4.0, channel build 71 live).
// Audited read-only against the live channel, the live site, and the
// GitHub v2.4.0 release (tests/release-channel.ts PASS, see PR body).
//
// What is pinned here:
// 1. Version pins agree with the live channel (2.4.0): package.json,
//    Cargo.toml, Cargo.lock, CITATION.cff, tauri.conf.json (via
//    ../package.json), whats-new newest entry, site version + card
//    links, README Intel-DMG claim. The channel BUILD number has no
//    repo pin by design (scripts/publish-v1.2.py increments the live
//    manifest's build) — asserted only as script behaviour below.
// 2. No stale present-tense release claims in shipped text: Linux
//    DOES ship an AppImage (site card, GH asset, channel linux
//    updateUrl), and the channel's single update zip is the x64 zip
//    (live manifest `update.url`), not arm64-only. Pre-fix these
//    phrases described the pre-AppImage / arm64-zip era as current.
// 3. Channel-manifest backward compatibility, shipped-parser side:
//    `src/lib/channel.ts` at v2.3.0 is byte-identical to this tree
//    (git diff empty at audit time), so THIS parser is the old
//    shipped client. A future manifest carrying #185's additive
//    fields (`updateByArch`, per-asset `signature`, a windows
//    platform block) must be accepted and decide exactly as the
//    legacy live shape does; a malformed signature is ignored by the
//    shipped parser (unknown field) — #185's parser rejects it loud,
//    that asymmetry is the #185 hardening, pinned there. The Rust
//    shipped parser tolerates unknown fields by serde default (no
//    deny_unknown_fields on the manifest structs) — text-pinned.
//    #185-side behaviour (per-arch selection, signature verdicts,
//    clean-launch rollback) is pinned by tests/plane6/
//    updater-hardening.ts on that branch (36/0 at febaecf7, run in a
//    temp worktree for this audit; see PR body — this PR is based on
//    main, not stacked, because #185 sits on the 2.3.0 tree where
//    the 2.4.0 pins above legitimately fail).
// 4. Release-verifier holes closed: verifyChannelManifest now checks
//    a present windows platform block and a present fullZip asset
//    (it already checked mac/linux/full/update). A healthy live
//    shape — which has NO windows block — must still verify clean.
// 5. Updater paths on the live shape: every platform decides from
//    its own block or the top-level fallback; 2.3.0 is offered
//    2.4.0, 2.4.0 is quiet (in-place install itself is macOS-only
//    in src/updates.ts and covered by tests/updates/).
//
// Run: node --import tsx tests/plane9/release-surface.ts
import { readFileSync } from "node:fs";
import {
  decideUpdate,
  fetchChannelManifest,
  type ChannelManifest,
} from "../../src/lib/channel";
import {
  defaultGithubAssets,
  verifyChannelManifest,
  verifyGithubRelease,
  verifySiteCards,
} from "../../src/lib/release-verify";
import { WHAT_S_NEW } from "../../src/lib/whats-new";

const LIVE_VERSION = "2.4.0";
const LIVE_BUILD = 71;
// Repo pins track the tree's own version (the next cut), not the live
// channel — they legitimately lead the channel between bump and publish.
const REPO_VERSION = (JSON.parse(readFileSync("package.json", "utf8")) as { version: string }).version;

const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  },
});
const origError = console.error;
console.error = () => {};

let pass = 0;
const failures: string[] = [];
function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  return (async () => {
    try {
      await fn();
      pass++;
      process.stdout.write(`PASS ${name}\n`);
    } catch (err) {
      failures.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
      process.stdout.write(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}\n`);
    }
  })();
}
function eq(actual: unknown, expected: unknown, what = "value"): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${what}: got ${a}, want ${e}`);
}
function ok(cond: boolean, what: string): void {
  if (!cond) throw new Error(what);
}
const read = (p: string) => readFileSync(p, "utf8");
/** Source prose with comment markers stripped and whitespace collapsed,
 *  so a phrase split across comment lines still matches. */
const prose = (text: string) => text.replace(/\/\/+/g, " ").replace(/\s+/g, " ").trim();

// ── Fixtures mirroring the LIVE channel manifest (fetched read-only at
// audit time; values are the public release facts) ─────────────────────
const LIVE = {
  version: "2.4.0",
  build: 71,
  notes: "Prism parity round: more graph types, analyses, format controls, plus a launch fix for managed Macs.",
  released: "2026-12-16T03:03:52.958050+00:00",
  update: {
    url: "https://titer.smitpatel.net/downloads/Titer-2.4.0-x64.zip",
    sha256: "de7477133dc816b347f3ba8c5fde045a1fedba56369cc1d25742e4a1ccbaaf16",
    size: 147567995,
  },
  full: {
    url: "https://titer.smitpatel.net/downloads/Titer-2.4.0-aarch64.dmg",
    sha256: "ccc19007a5433c89d1f394f73591b08d612c2638fa2ee7105417c3afcc399604",
    size: 145736534,
  },
  fullZip: {
    url: "https://titer.smitpatel.net/downloads/Titer-2.4.0-x64.zip",
    sha256: "de7477133dc816b347f3ba8c5fde045a1fedba56369cc1d25742e4a1ccbaaf16",
    size: 147567995,
  },
  startup: {
    schema: 1,
    enabled: true,
    disabledMessage: "Titer updates are paused right now.",
    message: "",
    platforms: {
      mac: {
        latestVersion: "2.4.0",
        latestBuild: 71,
        minVersion: "1.0.0",
        minBuild: 1,
        updateUrl: "https://titer.smitpatel.net/downloads/Titer-2.4.0-x64.zip",
      },
      linux: {
        latestVersion: "2.4.0",
        latestBuild: 71,
        minVersion: "1.0.0",
        minBuild: 1,
        updateUrl: "https://titer.smitpatel.net/downloads/Titer-2.4.0-linux.AppImage",
      },
      // No windows block in the live manifest (publish script writes
      // mac/linux only) — windows clients fall back to top-level.
    },
  },
};
const SIG64 = Buffer.alloc(64, 7).toString("base64");
const FUTURE = {
  ...LIVE,
  futureTopLevel: { schema: 99 },
  update: { ...LIVE.update, signature: SIG64 },
  updateByArch: {
    arm64: {
      url: "https://titer.smitpatel.net/downloads/Titer-2.4.0-arm64.zip",
      sha256: "a".repeat(64),
      size: 145368946,
      signature: SIG64,
    },
    x64: { ...LIVE.update, signature: SIG64 },
  },
  startup: {
    ...LIVE.startup,
    platforms: {
      ...LIVE.startup.platforms,
      windows: {
        latestVersion: "2.4.0",
        latestBuild: 71,
        minVersion: "1.0.0",
        minBuild: 1,
        updateUrl: "https://titer.smitpatel.net/downloads/Titer-2.4.0-windows-x64.exe",
      },
    },
  },
};

async function fetchCase(body: unknown): Promise<ChannelManifest | null> {
  store.clear();
  return fetchChannelManifest(async () => JSON.stringify(body));
}

async function main(): Promise<void> {
  // ── 1. Version pins ──────────────────────────────────────────────────
  await check("pins: package.json = Cargo.toml = Cargo.lock = CITATION = whats-new newest = repo version", () => {
    const pkg = JSON.parse(read("package.json")) as { version: string };
    eq(pkg.version, REPO_VERSION, "package.json");
    const cargo = read("src-tauri/Cargo.toml");
    ok(new RegExp(`^version = "${REPO_VERSION}"`, "m").test(cargo), "Cargo.toml version is not the repo version");
    const lock = read("src-tauri/Cargo.lock");
    const m = lock.match(/name = "titer"\nversion = "([^"]+)"/);
    eq(m?.[1], REPO_VERSION, "Cargo.lock titer version");
    const citation = read("CITATION.cff");
    ok(new RegExp(`^version: ${REPO_VERSION}`, "m").test(citation), "CITATION.cff version is not the repo version");
    eq(WHAT_S_NEW[0]?.version, REPO_VERSION, "whats-new newest entry");
  });
  await check("pins: tauri.conf.json version resolves through ../package.json", () => {
    const conf = JSON.parse(read("src-tauri/tauri.conf.json")) as { version: string };
    eq(conf.version, "../package.json", "tauri.conf.json version");
  });
  await check("pins: site names Version ${REPO_VERSION} and links only live v2.4.0 assets", () => {
    const site = read("site/index.html");
    ok(site.includes(`Version ${REPO_VERSION}`), "site intro does not name Version ${REPO_VERSION}");
    ok(site.includes(`/releases/tag/v${REPO_VERSION}`), "site release-notes link is not the repo tag");
    for (const file of [
      `Titer-${REPO_VERSION}-aarch64.dmg`,
      `Titer-${REPO_VERSION}-x64.dmg`,
      `Titer-${REPO_VERSION}-windows-x64.exe`,
      `Titer-${REPO_VERSION}-linux.AppImage`,
    ]) {
      ok(site.includes(`/releases/download/v${REPO_VERSION}/${file}`), `site does not link ${file}`);
    }
    eq(verifySiteCards(site, { version: REPO_VERSION, build: REPO_VERSION === LIVE_VERSION ? LIVE_BUILD : LIVE_BUILD + 1 }), [], "verifySiteCards(repo site)");
  });
  await check("pins: README Intel DMG claim names the repo version", () => {
    const readme = read("README.md");
    ok(
      readme.includes(`/releases/download/v${REPO_VERSION}/Titer-${REPO_VERSION}-x64.dmg`),
      "README latest Intel Mac DMG link is not the repo version",
    );
  });
  await check("pins: channel build has no repo pin — publish script increments the live build", () => {
    const pub = read("scripts/publish-v1.2.py");
    ok(pub.includes('int((current or {}).get("build") or 0) + 1'), "publish script no longer increments the live build");
    ok(pub.includes('"build": build'), "publish script no longer writes the incremented build");
  });

  // ── 2. No stale present-tense release claims ─────────────────────────
  await check("text: shipped TS no longer claims Linux has no shipped artifact", () => {
    ok(!prose(read("src/lib/channel.ts")).includes("no shipped artifact yet"), "channel.ts still claims an unshipped platform artifact (Linux ships an AppImage)");
    ok(!prose(read("src/native.ts")).includes("(Linux today)"), "native.ts still says no installable asset '(Linux today)'");
  });
  await check("text: updater.rs no longer claims Linux unshipped or the single zip arm64-only", () => {
    const p = prose(read("src-tauri/src/updater.rs"));
    ok(!p.includes("Linux has no shipped artifact yet"), "updater.rs still claims Linux has no shipped artifact");
    ok(!p.includes("channel's single zip is arm64-only"), "updater.rs still claims the channel zip is arm64-only (live zip is x64)");
    ok(!p.includes("the shipped zip is arm64-only"), "updater.rs arch-guard doc still claims the shipped zip is arm64-only");
    ok(p.includes("staged_bundle_arch_error"), "arch guard itself must remain (text pin only)");
  });

  // ── 3. Backward compatibility through the shipped (2.3.0-identical) parser ──
  await check("compat: shipped parser accepts the live shape and decides 2.3.0->offer, 2.4.0->quiet on every platform", async () => {
    const m = await fetchCase(LIVE);
    eq(m?.version, LIVE_VERSION, "live shape accepted");
    for (const platform of ["macos", "windows", "linux"] as const) {
      eq(decideUpdate("2.3.0", m!, platform === "macos", platform), { kind: "optional", version: "2.4.0" }, `${platform} on 2.3.0`);
      eq(decideUpdate("2.4.0", m!, platform === "macos", platform), { kind: "quiet" }, `${platform} on 2.4.0`);
    }
    eq(decideUpdate("2.5.0", m!, true, "macos"), { kind: "quiet" }, "newer-than-channel is quiet, never downgraded");
  });
  await check("compat: shipped parser tolerates a #185-shaped future manifest (updateByArch + signatures + windows block) with identical verdicts", async () => {
    const m = await fetchCase(FUTURE);
    eq(m?.version, LIVE_VERSION, "future shape accepted by shipped parser");
    eq(m?.update?.url, LIVE.update.url, "shipped clients still resolve the legacy update asset");
    for (const platform of ["macos", "windows", "linux"] as const) {
      eq(decideUpdate("2.3.0", m!, platform === "macos", platform), { kind: "optional", version: "2.4.0" }, `${platform} future verdict`);
      eq(decideUpdate("2.4.0", m!, platform === "macos", platform), { kind: "quiet" }, `${platform} future quiet`);
    }
  });
  // Lane B (#185): this parser validates a present signature as
  // canonical padded 64-byte base64 and rejects the manifest loud
  // when malformed — the shipped-parser unknown-field tolerance
  // above remains the main-branch pin for old builds. Flipped from
  // the main pin (which asserted tolerance through THIS parser)
  // when the drain exposed it via CI on c692b7ad.
  await check("compat: malformed signature rejects loud in the #185 parser (shipped builds tolerate it)", async () => {
    const m = await fetchCase({ ...LIVE, update: { ...LIVE.update, signature: "AA==" } });
    eq(m, null, "malformed signature must reject the manifest loud");
  });
  await check("compat: Rust shipped manifest structs carry no deny_unknown_fields (serde default tolerates additive fields)", () => {
    const rs = read("src-tauri/src/updater.rs");
    const region = rs.slice(rs.indexOf("struct ChannelUpdateAsset"), rs.indexOf("fn parse_channel_manifest"));
    ok(region.length > 100, "manifest struct region not found");
    ok(!region.includes("deny_unknown_fields"), "shipped Rust parser would reject #185 additive fields");
  });

  // ── 4. Release verifier: windows block + fullZip now checked ─────────
  await check("verify: healthy live shape (no windows block) verifies clean for 2.4.0 build 71", () => {
    eq(verifyChannelManifest(LIVE as ChannelManifest, { version: LIVE_VERSION, build: LIVE_BUILD }), [], "live shape issues");
    eq(verifyChannelManifest(FUTURE as unknown as ChannelManifest, { version: LIVE_VERSION, build: LIVE_BUILD }), [], "future shape issues");
  });
  await check("verify: a stale windows block is now flagged (was silently passed)", () => {
    const stale = structuredClone(LIVE) as unknown as ChannelManifest;
    (stale.startup!.platforms as Record<string, { latestVersion: string }>).windows = { latestVersion: "2.0.0" };
    const issues = verifyChannelManifest(stale, { version: LIVE_VERSION, build: LIVE_BUILD });
    ok(issues.some((i) => i.includes("windows")), `no windows issue in: ${JSON.stringify(issues)}`);
  });
  await check("verify: a malformed/off-host fullZip is now flagged (was silently passed)", () => {
    const bad = structuredClone(LIVE) as unknown as ChannelManifest;
    bad.fullZip = { url: "https://example.com/Titer-2.4.0-x64.zip", sha256: "zz", size: 0 };
    const issues = verifyChannelManifest(bad, { version: LIVE_VERSION, build: LIVE_BUILD });
    ok(issues.some((i) => i.includes("fullZip")), `no fullZip issue in: ${JSON.stringify(issues)}`);
  });
  await check("verify: default GitHub assets for the cut are exactly the five live v2.4.0 assets", () => {
    eq(
      defaultGithubAssets({ version: LIVE_VERSION }).sort(),
      [
        `Titer-${LIVE_VERSION}-aarch64.dmg`,
        `Titer-${LIVE_VERSION}-x64.dmg`,
        `Titer-${LIVE_VERSION}.zip`,
        `Titer-${LIVE_VERSION}-windows-x64.exe`,
        `Titer-${LIVE_VERSION}-linux.AppImage`,
      ].sort(),
      "defaultGithubAssets(2.4.0)",
    );
    const release = {
      tag_name: "v2.4.0",
      assets: defaultGithubAssets({ version: LIVE_VERSION }).map((name) => ({ name, size: 1 })),
    };
    eq(verifyGithubRelease(release, { version: LIVE_VERSION, assets: defaultGithubAssets({ version: LIVE_VERSION }) }), [], "verifyGithubRelease(live asset names)");
  });

  // ── 5. Updater decision edges on the live shape ──────────────────────
  await check("decide: paused channel disables every platform; forced floor still forces", () => {
    const paused = structuredClone(LIVE) as unknown as ChannelManifest;
    paused.startup!.enabled = false;
    eq(decideUpdate("2.3.0", paused, true, "macos").kind, "disabled", "macos disabled");
    eq(decideUpdate("2.3.0", paused, false, "windows").kind, "disabled", "windows disabled");
    const floored = structuredClone(LIVE) as unknown as ChannelManifest;
    floored.startup!.platforms!.mac!.minVersion = "2.4.0";
    eq(decideUpdate("2.3.0", floored, true, "macos"), { kind: "forced", version: "2.4.0" }, "macos forced at floor");
    eq(decideUpdate("2.3.0", floored, false, "linux"), { kind: "optional", version: "2.4.0" }, "linux keeps its own floor");
  });

  console.error = origError;
  process.stdout.write(`\n${pass} passed, ${failures.length} failed\n`);
  if (failures.length > 0) process.exit(1);
}

void main();
