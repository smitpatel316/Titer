// Release/website/updater verification as E2E checks (Plane seq 187).
//
// Until this lane, a release cut verified itself only by hand: the
// coordinator fetched the channel manifest, eyeballed the site cards,
// and listed the GitHub release (2.0.22, RELEASE-2.0.22.md: channel
// 2.0.22 build 48, Mac + Windows on 2.0.22, Linux carried over on
// 2.0.21, 3 GitHub assets). These are the pure verifiers behind that
// manual checklist — they take the live payloads as values and return
// the list of mismatches (empty = verified), so the gate can pin them
// with fixtures (tests/checks.ts, "release-verify: ...") and the live
// runner (tests/release-channel.ts) can drive them against the real
// channel, site, and GitHub release after a cut.
//
// Read-only by construction: everything here inspects values the
// caller fetched. Nothing here publishes, uploads, or mutates the
// channel, the site, or a GitHub release.
import { decideUpdate, type ChannelManifest } from "./channel";

/** What the release being cut is expected to look like, everywhere. */
export interface ReleaseExpectation {
  /** The version being cut, e.g. "2.0.22". */
  version: string;
  /** The channel build number the publish step printed, e.g. 48.
   *  Checked for equality when given; otherwise the manifest's build
   *  must just be a positive integer. */
  build?: number;
  /** Per-platform versions. Each defaults to `version`; split-ship is
   *  the rule (2.0.22 shipped Mac + Windows on 2.0.22 while Linux
   *  carried over on 2.0.21), so a platform that lags names its own. */
  macVersion?: string;
  linuxVersion?: string;
  windowsVersion?: string;
  /** The last Intel Mac build, pinned on the site (2.0.22: "1.2.0").
   *  The Intel card must name it, never the current version. */
  intelMacVersion?: string;
  /** The version the in-app updater must offer an upgrade from, e.g.
   *  "2.0.21" for the 2.0.22 cut. Skips the offer check when omitted. */
  previousVersion?: string;
  /** Known sha256 per download filename (from the channel manifest),
   *  for cross-checking the sha the site card displays. Only files
   *  present in the map are checked. */
  assetSha?: Record<string, string>;
}

export function expectedMacVersion(expected: ReleaseExpectation): string {
  return expected.macVersion ?? expected.version;
}

export function expectedLinuxVersion(expected: ReleaseExpectation): string {
  return expected.linuxVersion ?? expected.version;
}

export function expectedWindowsVersion(expected: ReleaseExpectation): string {
  return expected.windowsVersion ?? expected.version;
}

const CHANNEL_HOST = "titer.smitpatel.net";

function isSha256Hex(sha: string): boolean {
  return sha.length === 64 && [...sha].every((c) => /[0-9a-fA-F]/.test(c));
}

function isChannelHostUrl(url: string): boolean {
  const rest = url.startsWith("https://") ? url.slice("https://".length) : null;
  if (rest === null) return false;
  return rest.split("/")[0] === CHANNEL_HOST;
}

function checkAsset(
  issues: string[],
  label: string,
  asset: { url: string; sha256: string; size: number } | undefined,
  versionInName: string,
): void {
  if (!asset) {
    issues.push(`channel manifest names no ${label} asset`);
    return;
  }
  if (!isChannelHostUrl(asset.url)) {
    issues.push(`channel ${label} asset URL is off the channel host: ${asset.url}`);
  }
  if (!asset.url.includes(`Titer-${versionInName}`)) {
    issues.push(`channel ${label} asset URL does not name version ${versionInName}: ${asset.url}`);
  }
  if (!isSha256Hex(asset.sha256)) {
    issues.push(`channel ${label} asset sha256 is malformed: ${asset.sha256}`);
  }
  if (!(asset.size > 0)) {
    issues.push(`channel ${label} asset size is not positive: ${asset.size}`);
  }
}

/** (a) The channel manifest names the release being cut, per platform.
 *  The manifest is the updater's only source of truth, so a stale or
 *  split-wrong manifest here is a dead or lying update path. */
export function verifyChannelManifest(manifest: ChannelManifest, expected: ReleaseExpectation): string[] {
  const issues: string[] = [];
  const mac = expectedMacVersion(expected);
  const linux = expectedLinuxVersion(expected);
  if (manifest.version !== expected.version) {
    issues.push(`channel manifest version is ${manifest.version}, expected ${expected.version}`);
  }
  if (expected.build !== undefined) {
    if (manifest.build !== expected.build) {
      issues.push(`channel manifest build is ${manifest.build ?? "missing"}, expected build ${expected.build}`);
    }
  } else if (!(typeof manifest.build === "number" && manifest.build > 0)) {
    issues.push(`channel manifest build is ${manifest.build ?? "missing"}, expected a positive build number`);
  }
  if (manifest.startup?.enabled === false) {
    issues.push(`channel updates are paused: ${manifest.startup.disabledMessage ?? "no reason given"}`);
  }
  const macBlock = manifest.startup?.platforms?.mac;
  const linuxBlock = manifest.startup?.platforms?.linux;
  if (macBlock && macBlock.latestVersion !== mac) {
    issues.push(`channel mac latestVersion is ${macBlock.latestVersion}, expected ${mac}`);
  }
  if (macBlock && expected.build !== undefined && macBlock.latestBuild !== undefined && macBlock.latestBuild !== expected.build) {
    issues.push(`channel mac latestBuild is ${macBlock.latestBuild}, expected build ${expected.build}`);
  }
  if (linuxBlock && linuxBlock.latestVersion !== linux) {
    issues.push(`channel linux latestVersion is ${linuxBlock.latestVersion}, expected ${linux}`);
  }
  if (linuxBlock?.updateUrl && !linuxBlock.updateUrl.includes(`Titer-${linux}`)) {
    issues.push(`channel linux updateUrl does not name version ${linux}: ${linuxBlock.updateUrl}`);
  }
  if (macBlock?.updateUrl && manifest.update && macBlock.updateUrl !== manifest.update.url) {
    issues.push(`channel mac updateUrl disagrees with the update asset URL: ${macBlock.updateUrl} vs ${manifest.update.url}`);
  }
  checkAsset(issues, "update", manifest.update, expected.version);
  checkAsset(issues, "full", manifest.full, mac);
  return issues;
}

interface SiteCard {
  label: string;
  file: string | null;
  href: string | null;
  sha: string | null;
}

/** The download cards (`article.dl-card`) on the site, in page order. */
export function parseSiteCards(html: string): SiteCard[] {
  const cards: SiteCard[] = [];
  for (const match of html.matchAll(/<article class="dl-card"[^>]*>([\s\S]*?)<\/article>/g)) {
    const body = match[1];
    // The OS label carries an inline SVG icon before the text — strip
    // tags and collapse whitespace instead of regexing for the text
    // after a `>`, which only works when an icon is present.
    const osBlock = body.match(/<div class="dl-os">([\s\S]*?)<\/div>/)?.[1] ?? "";
    const label = osBlock.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const file = body.match(/<p class="dl-file">([^<]+)<\/p>/)?.[1]?.trim() ?? null;
    const href = body.match(/<a href="([^"]+)"[^>]*>Download/)?.[1] ?? null;
    const sha = body.match(/<code>([0-9a-fA-F]{64})<\/code>/)?.[1] ?? null;
    cards.push({ label, file, href, sha });
  }
  return cards;
}

/** (b) The site shows the right version per platform, with no stale
 *  references. Anchors are the structured bits the manual check read:
 *  the hero line, the download lede, and the download cards (filename,
 *  download link, displayed sha). Prose is deliberately not checked —
 *  the page legitimately mentions older versions in its history ("2.0.0
 *  is our public launch", "What's new since 1.9.0") — so staleness is
 *  judged only on download filenames and download links. */
export function verifySiteCards(html: string, expected: ReleaseExpectation): string[] {
  const issues: string[] = [];
  const mac = expectedMacVersion(expected);
  const linux = expectedLinuxVersion(expected);
  const windows = expectedWindowsVersion(expected);
  const allowed = new Set([mac, linux, windows, expected.intelMacVersion].filter((v): v is string => v !== undefined));

  // The hero line: "Mac 2.0.22 · Linux 2.0.21 · Windows 2.0.22 · ...".
  const hero = html.match(/<p class="hero-meta">([\s\S]*?)<\/p>/)?.[1];
  if (!hero) {
    issues.push("site has no hero-meta line to check versions against");
  } else {
    const text = hero.replace(/<[^>]+>/g, " ");
    for (const [platform, version] of [
      ["Mac", mac],
      ["Linux", linux],
      ["Windows", windows],
    ] as const) {
      if (!new RegExp(`${platform} ${version.replace(/\./g, "\\.")}(?!\\d)`).test(text)) {
        issues.push(`site hero line does not show ${platform} ${version}`);
      }
    }
  }

  // The download lede: "v2.0.22 for Mac ... v2.0.21 for Linux ...".
  const lede = html.match(/<p class="section-lede">([\s\S]*?)<\/p>/)?.[1];
  if (!lede) {
    issues.push("site has no download lede to check versions against");
  } else {
    const text = lede.replace(/<[^>]+>/g, " ");
    for (const [platform, version] of [
      ["Mac", mac],
      ["Linux", linux],
      ["Windows", windows],
    ] as const) {
      if (!new RegExp(`v${version.replace(/\./g, "\\.")} for ${platform}`).test(text)) {
        issues.push(`site download lede does not show v${version} for ${platform}`);
      }
    }
    if (expected.intelMacVersion && !text.includes(`v${expected.intelMacVersion}`)) {
      issues.push(`site download lede does not name the pinned Intel build v${expected.intelMacVersion}`);
    }
  }

  // The cards: one per platform, filename + link + sha each.
  const cards = parseSiteCards(html);
  const expectedCards: { match: RegExp; file: string; platform: string }[] = [
    { match: /Mac — Apple Silicon/, file: `Titer-${mac}-aarch64.dmg`, platform: "Mac" },
    { match: /Linux/, file: `Titer-${linux}-linux.AppImage`, platform: "Linux" },
    { match: /Windows/, file: `Titer-${windows}-windows-x64.exe`, platform: "Windows" },
  ];
  if (expected.intelMacVersion) {
    expectedCards.push({ match: /Mac — Intel/, file: `Titer-${expected.intelMacVersion}-x64.dmg`, platform: "Intel Mac" });
  }
  for (const want of expectedCards) {
    const card = cards.find((c) => want.match.test(c.label));
    if (!card) {
      issues.push(`site has no ${want.platform} download card`);
      continue;
    }
    if (card.file !== want.file) {
      issues.push(`site ${want.platform} card names ${card.file ?? "no file"}, expected ${want.file}`);
    }
    if (card.href && !card.href.includes(`/releases/download/v${want.file.split("-")[1]}/${want.file}`)) {
      issues.push(`site ${want.platform} card links ${card.href}, expected a download of ${want.file}`);
    }
    if (!card.href) {
      issues.push(`site ${want.platform} card has no download link`);
    }
    const knownSha = expected.assetSha?.[want.file];
    if (knownSha && card.sha && card.sha.toLowerCase() !== knownSha.toLowerCase()) {
      issues.push(`site ${want.platform} card sha256 ${card.sha} disagrees with the manifest's ${knownSha} for ${want.file}`);
    }
    if (knownSha && !card.sha) {
      issues.push(`site ${want.platform} card shows no sha256 for ${want.file}`);
    }
  }

  // Stale references: every download filename/link on the page must be
  // for one of the expected per-platform versions (or the pinned Intel
  // build). A current-version Linux artifact when Linux lags, or a link
  // to an older release, is stale even if the cards above look right.
  // Tokenize the filename first, then read its leading semver: letting
  // one regex capture the version swallows the platform ("2.0.22-windows"
  // out of Titer-2.0.22-windows-x64.exe) and flags a good file.
  for (const token of html.matchAll(/Titer-[^"'\s<>]*?\.(?:dmg|zip|exe|AppImage)/g)) {
    const found = token[0].match(/^Titer-(\d+\.\d+\.\d+)/)?.[1];
    if (found && !allowed.has(found)) {
      issues.push(`site references a stale download: ${token[0]} (expected ${[...allowed].join(", ")})`);
    }
  }
  // A placeholder where a download belongs is a missing release, not a
  // version string the checks above can catch.
  const downloadSection = html.match(/<section id="download">([\s\S]*?)<\/section>/)?.[1] ?? html;
  if (/Coming soon/i.test(downloadSection)) {
    issues.push('site download section still says "Coming soon"');
  }
  return issues;
}

export interface GithubReleaseDoc {
  tag_name: string;
  draft?: boolean;
  prerelease?: boolean;
  assets: { name: string; size: number }[];
}

/** (c) The GitHub release exists with the expected assets: the right
 *  tag, every expected asset present and non-empty, and nothing from
 *  another version riding along. */
export function verifyGithubRelease(
  release: GithubReleaseDoc,
  expected: ReleaseExpectation & { assets: string[] },
): string[] {
  const issues: string[] = [];
  if (release.tag_name !== `v${expected.version}`) {
    issues.push(`GitHub release tag is ${release.tag_name}, expected v${expected.version}`);
  }
  if (release.draft) {
    issues.push(`GitHub release v${expected.version} is still a draft`);
  }
  if (release.prerelease) {
    issues.push(`GitHub release v${expected.version} is marked prerelease`);
  }
  for (const name of expected.assets) {
    const asset = release.assets.find((a) => a.name === name);
    if (!asset) {
      issues.push(`GitHub release is missing asset ${name}`);
    } else if (!(asset.size > 0)) {
      issues.push(`GitHub release asset ${name} is empty (${asset.size} bytes)`);
    }
  }
  for (const asset of release.assets) {
    // This version's assets are Titer-<version>-... — except the zip,
    // which is Titer-<version>.zip (no dash before the extension).
    if (!new RegExp(`^Titer-${expected.version.replace(/\./g, "\\.")}(?:-|\\.)`).test(asset.name)) {
      issues.push(`GitHub release carries an asset from another version: ${asset.name}`);
    }
  }
  return issues;
}

/** (d) The in-app update path, as far as it can be checked without
 *  launching the app: the decision the app itself makes from the live
 *  manifest (`decideUpdate` in src/lib/channel.ts). A Mac on the new
 *  version must hear nothing; a Mac on the previous version must be
 *  offered exactly the new version; Linux on its expected version must
 *  hear nothing. A paused channel offers nothing to anyone, so it
 *  fails the cut. */
export function verifyUpdatePath(manifest: ChannelManifest, expected: ReleaseExpectation): string[] {
  const issues: string[] = [];
  const mac = expectedMacVersion(expected);
  const linux = expectedLinuxVersion(expected);
  if (manifest.startup?.enabled === false) {
    issues.push(`channel updates are paused, so the in-app update path offers nothing`);
    return issues;
  }
  const onNew = decideUpdate(mac, manifest, true);
  if (onNew.kind !== "quiet") {
    issues.push(`a Mac on ${mac} is not quiet against the live channel: ${JSON.stringify(onNew)}`);
  }
  if (expected.previousVersion) {
    const onOld = decideUpdate(expected.previousVersion, manifest, true);
    if (onOld.kind !== "optional" || (onOld.kind === "optional" && onOld.version !== mac)) {
      issues.push(`a Mac on ${expected.previousVersion} is not offered ${mac}: ${JSON.stringify(onOld)}`);
    }
  }
  const linuxOnExpected = decideUpdate(linux, manifest, false);
  if (linuxOnExpected.kind !== "quiet") {
    issues.push(`Linux on ${linux} is not quiet against the live channel: ${JSON.stringify(linuxOnExpected)}`);
  }
  return issues;
}
