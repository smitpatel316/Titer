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
  /** The Intel Mac build linked on the site. Intel ships per release
   *  (x64 DMG alongside aarch64 since 2.0.36), so this is normally the
   *  current version; name an older one only if Intel lags a cut. */
  intelMacVersion?: string;
  /** The version the in-app updater must offer an upgrade from, e.g.
   *  "2.0.21" for the 2.0.22 cut. Skips the offer check when omitted. */
  previousVersion?: string;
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

/** Whether `haystack` contains `needle` not immediately followed by a
 *  version/filename-continuing character (sweep 137): a plain substring
 *  match let the v2.7.4 release-notes check pass on a v2.7.40 tag link,
 *  and the Intel download check pass on `Titer-<v>-x64.dmg.evil`. */
function containsExact(haystack: string, needle: string): boolean {
  for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, at + 1)) {
    const next = haystack[at + needle.length];
    if (next === undefined || !/[0-9A-Za-z._+-]/.test(next)) return true;
  }
  return false;
}

function linksExactTag(href: string, version: string): boolean {
  return containsExact(href, `/releases/tag/v${version}`);
}

function linksExactDownload(html: string, version: string, file: string): boolean {
  return containsExact(html, `/releases/download/v${version}/${file}`);
}

/** Whether `url` names exactly `version` in a `Titer-<version>` asset
 *  name (sweep 131/132): a plain substring match let 2.6.1 match a
 *  Titer-2.6.10 asset, and a letter/dot/underscore suffix
 *  (Titer-2.6.1a-mac.zip, Titer-2.6.1.-mac.zip) still passed. What
 *  follows must be a real asset delimiter: end, `-` (…-aarch64.dmg),
 *  an extension dot before a letter (….zip), or a URL boundary. */
function namesVersion(url: string, version: string): boolean {
  // Anchor to the final path segment (sweep 133): a query or
  // fragment naming the version (…/evil.zip?x=Titer-2.6.1-mac.zip)
  // must not vouch for an asset whose own name does not.
  const segment = url.split(/[?#]/)[0]!.split("/").pop() ?? "";
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^Titer-${escaped}(?=$|-|\\.[A-Za-z])`).test(segment);
}

function checkAsset(
  issues: string[],
  label: string,
  asset: { url: string; sha256: string; size: number; signature?: string } | undefined,
  versionInName: string,
): void {
  if (!asset) {
    issues.push(`channel manifest names no ${label} asset`);
    return;
  }
  if (!isChannelHostUrl(asset.url)) {
    issues.push(`channel ${label} asset URL is off the channel host: ${asset.url}`);
  }
  if (!namesVersion(asset.url, versionInName)) {
    issues.push(`channel ${label} asset URL does not name version ${versionInName}: ${asset.url}`);
  }
  if (!isSha256Hex(asset.sha256)) {
    issues.push(`channel ${label} asset sha256 is malformed: ${asset.sha256}`);
  }
  if (!(asset.size > 0)) {
    issues.push(`channel ${label} asset size is not positive: ${asset.size}`);
  }
  // Sweep 134: a present publisher signature must at least be the
  // canonical base64 shape of a 64-byte Ed25519 signature (88 chars,
  // `==` padding) — the client rejects a malformed one loud, so a
  // cut publishing one is a dead update path this verifier exists
  // to catch. Absent stays fine during the compat window.
  // Sweep 135: canonical means the 86th char's low 4 bits are zero
  // (only A/Q/g/w) — the client's isValidSignature requires the
  // exact re-encode, so e.g. `…AB==` is a dead update path the
  // shape-only regex passed.
  if (asset.signature !== undefined && !/^[A-Za-z0-9+/]{85}[AQgw]==$/.test(asset.signature)) {
    issues.push(`channel ${label} asset signature is malformed: ${asset.signature}`);
  }
}

/** Whether an asset URL's filename names an arch token (`arm64`,
 *  `aarch64`, `x64`, `x86_64`, `x86-64`, `amd64`, `intel`) as a
 *  delimited segment (sweep 135; sweep 136 adds the Intel spellings
 *  `x86-64`/`amd64`/`intel`, which previously slipped both ways). */
function namesArchToken(url: string, tokens: string[]): boolean {
  const segment = url.split(/[?#]/)[0]!.split("/").pop() ?? "";
  return tokens.some((token) =>
    new RegExp(`(?:^|[-_.])${token}(?:[-_.]|$)`, "i").test(segment),
  );
}

const ARM_TOKENS = ["arm64", "aarch64"];
const INTEL_TOKENS = ["x64", "x86_64", "x86-64", "amd64", "intel"];

/** Arch naming for one per-arch update entry (sweep 135 nested,
 *  sweep 136 flat too): the arm64 zip is `Titer-<v>.zip` or names
 *  arm64/aarch64, never an Intel token; the x64 entry names an
 *  Intel token, never arm64/aarch64. Swapped entries are refused
 *  only by the apply-time Mach-O guard after a full download. */
function checkArchNaming(
  issues: string[],
  label: string,
  asset: { url: string } | undefined,
  arch: "arm64" | "x64",
): void {
  if (!asset) return;
  if (arch === "arm64") {
    if (namesArchToken(asset.url, INTEL_TOKENS)) {
      issues.push(`channel ${label} asset URL names an Intel (x64) asset: ${asset.url}`);
    }
  } else if (namesArchToken(asset.url, ARM_TOKENS)) {
    issues.push(
      `channel ${label} asset URL names an Apple Silicon (arm64) asset: ${asset.url}`,
    );
  } else if (!namesArchToken(asset.url, INTEL_TOKENS)) {
    issues.push(`channel ${label} asset URL does not name an x64 asset: ${asset.url}`);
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
  if (linuxBlock?.updateUrl && !namesVersion(linuxBlock.updateUrl, linux)) {
    issues.push(`channel linux updateUrl does not name version ${linux}: ${linuxBlock.updateUrl}`);
  }
  // The windows block is checked when present (the publish script
  // writes mac/linux only, so absence is the healthy live shape —
  // windows clients fall back to the top-level version). A present
  // block that lags the cut is exactly the split-ship error the mac
  // and linux checks exist to catch; it was silently passed before
  // the Round 9 plane9/release-surface audit closed this hole.
  const windowsBlock = manifest.startup?.platforms?.windows;
  const windows = expectedWindowsVersion(expected);
  if (windowsBlock && windowsBlock.latestVersion !== windows) {
    issues.push(`channel windows latestVersion is ${windowsBlock.latestVersion}, expected ${windows}`);
  }
  if (windowsBlock && expected.build !== undefined && windowsBlock.latestBuild !== undefined && windowsBlock.latestBuild !== expected.build) {
    issues.push(`channel windows latestBuild is ${windowsBlock.latestBuild}, expected build ${expected.build}`);
  }
  if (windowsBlock?.updateUrl && !namesVersion(windowsBlock.updateUrl, windows)) {
    issues.push(`channel windows updateUrl does not name version ${windows}: ${windowsBlock.updateUrl}`);
  }
  if (macBlock?.updateUrl && manifest.update && macBlock.updateUrl !== manifest.update.url) {
    issues.push(`channel mac updateUrl disagrees with the update asset URL: ${macBlock.updateUrl} vs ${manifest.update.url}`);
  }
  checkAsset(issues, "update", manifest.update, expected.version);
  checkAsset(issues, "full", manifest.full, mac);
  // fullZip is optional in the manifest type (older shapes omit it);
  // when present it must name the cut on the channel host like the
  // other assets — an off-host or malformed fullZip was silently
  // passed before (same Round 9 audit).
  if (manifest.fullZip !== undefined) {
    checkAsset(issues, "fullZip", manifest.fullZip, mac);
  }
  // The per-arch update assets (sweep 133) are what Macs actually
  // download since the arch split; an off-host/misnamed/malformed
  // one was silently passed while only the legacy `update` zip was
  // checked. Optional in the manifest type, checked when present,
  // naming the cut like `update` does.
  // Sweep 136 (L1): the flat pair gets the nested block's arch-naming
  // and completeness checks — flat fields are what Macs download when
  // no `updateByArch` block exists, so swapped flat entries (or an
  // arm-only flat pair stranding Intel on the legacy arm zip) passed
  // clean. When either flat field is present the other is required,
  // the x64 entry excused only when Intel lags the cut.
  // Sweep 136 (L5): Intel lagging is judged against the cut version
  // (not the possibly-lagging mac version), and a PRESENT x64 entry
  // naming the lagging intelMacVersion is checked against that
  // version, not the cut — excusing only a missing entry forced
  // removing a correct lagging entry.
  const intelLags =
    expected.intelMacVersion !== undefined && expected.intelMacVersion !== expected.version;
  const intelVersion = expected.intelMacVersion ?? expected.version;
  if (manifest.updateArm64 !== undefined || manifest.updateX64 !== undefined) {
    checkAsset(issues, "updateArm64", manifest.updateArm64, expected.version);
    if (manifest.updateX64 !== undefined || !intelLags) {
      checkAsset(issues, "updateX64", manifest.updateX64, intelVersion);
    }
    checkArchNaming(issues, "updateArm64", manifest.updateArm64, "arm64");
    checkArchNaming(issues, "updateX64", manifest.updateX64, "x64");
  }
  // The nested per-arch block (sweep 134): Lane B clients select
  // ONLY their arch's `updateByArch` entry when the block is
  // present, so an off-host/misnamed/malformed entry there is the
  // asset those Macs actually download — it was silently passed
  // while only the flat fields above were checked.
  // Sweep 135: a present block must name BOTH entries — a missing
  // one silently leaves that arch on the manual path (the x64
  // entry is excused only when Intel lags the cut, which
  // intelMacVersion already encodes) — and each entry must name
  // its own arch (see checkArchNaming).
  if (manifest.updateByArch !== undefined) {
    checkAsset(issues, "updateByArch.arm64", manifest.updateByArch.arm64, expected.version);
    if (manifest.updateByArch.x64 !== undefined || !intelLags) {
      checkAsset(issues, "updateByArch.x64", manifest.updateByArch.x64, intelVersion);
    }
    checkArchNaming(issues, "updateByArch.arm64", manifest.updateByArch.arm64, "arm64");
    checkArchNaming(issues, "updateByArch.x64", manifest.updateByArch.x64, "x64");
  }
  return issues;
}

interface SiteCard {
  label: string;
  file: string | null;
  href: string | null;
}

/** The download cards (`article.download-card`) on the site, in page
 *  order. The simplified site (Dec 4, 670bb9f6) names no filenames and
 *  shows no shas: each card is an `<h3>` label plus a "Download for …"
 *  button, so the filename is read off the button's download href. */
export function parseSiteCards(html: string): SiteCard[] {
  const cards: SiteCard[] = [];
  for (const match of html.matchAll(/<article class="download-card"[^>]*>([\s\S]*?)<\/article>/g)) {
    const body = match[1];
    const label = body.match(/<h3>([^<]+)<\/h3>/)?.[1]?.trim() ?? "";
    const href = body.match(/<a[^>]*href="([^"]+)"[^>]*>Download/)?.[1] ?? null;
    const file = href?.split("/").pop() ?? null;
    cards.push({ label, file, href });
  }
  return cards;
}

/** (b) The site shows the right version per platform, with no stale
 *  references. Anchors are the structured bits the manual check read:
 *  the download intro ("Version X" + the release-notes link) and the
 *  download cards (label + download link, whose filename names the
 *  version). The simplified page (Dec 4, 670bb9f6) shows no
 *  per-platform versions in prose and no per-file shas — site/README.md:
 *  "Per-file SHA-256 values are NOT shown on the page itself" — so the
 *  sha cross-check lives with the release-notes link: the intro must
 *  link the tag for the version being cut, where the shas live. Prose
 *  is deliberately not checked — the page legitimately mentions older
 *  versions in its history ("2.0.0 is our public launch") — so
 *  staleness is judged only on download filenames and links. */
export function verifySiteCards(html: string, expected: ReleaseExpectation): string[] {
  const issues: string[] = [];
  const mac = expectedMacVersion(expected);
  const linux = expectedLinuxVersion(expected);
  const windows = expectedWindowsVersion(expected);
  const allowed = new Set([mac, linux, windows, expected.intelMacVersion].filter((v): v is string => v !== undefined));

  // The download intro: "Version X · Release notes and checksums".
  // It names the single current version (the cut) even when a
  // platform lags — the per-platform versions live on the cards.
  const intro = html.match(/<p class="section-intro">([\s\S]*?)<\/p>/)?.[1];
  if (!intro) {
    issues.push("site has no download intro to check the version against");
  } else {
    const text = intro.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    // The intro must name this exact version: "Version 2.0.220" does not
    // count for cut 2.0.22. Plain substring search (no RegExp built from
    // the version string) with the same digit-boundary rule.
    const needle = `Version ${expected.version}`;
    let named = false;
    for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + 1)) {
      const next = text[at + needle.length];
      if (next === undefined || next < "0" || next > "9") {
        named = true;
        break;
      }
    }
    if (!named) {
      issues.push(`site download intro does not name Version ${expected.version}`);
    }
    const notesHref = intro.match(/<a[^>]*href="([^"]+)"[^>]*>Release notes/)?.[1];
    if (!notesHref) {
      issues.push("site download intro has no release-notes link to check the shas against");
    } else if (!linksExactTag(notesHref, expected.version)) {
      issues.push(`site release-notes link points at ${notesHref}, expected the v${expected.version} tag (where the shas live)`);
    }
  }

  // The cards: one per platform, label + download link whose filename
  // names the platform's version.
  const cards = parseSiteCards(html);
  const expectedCards: { match: RegExp; file: string; platform: string; version: string }[] = [
    { match: /^Mac$/, file: `Titer-${mac}-aarch64.dmg`, platform: "Mac", version: mac },
    { match: /^Windows$/, file: `Titer-${windows}-windows-x64.exe`, platform: "Windows", version: windows },
    { match: /^Linux$/, file: `Titer-${linux}-linux.AppImage`, platform: "Linux", version: linux },
  ];
  for (const want of expectedCards) {
    const card = cards.find((c) => want.match.test(c.label));
    if (!card) {
      issues.push(`site has no ${want.platform} download card`);
      continue;
    }
    if (card.file !== want.file) {
      issues.push(`site ${want.platform} card links ${card.file ?? "no file"}, expected ${want.file}`);
    }
    if (card.href && !card.href.includes(`/releases/download/v${want.version}/${want.file}`)) {
      issues.push(`site ${want.platform} card links ${card.href}, expected a download of ${want.file}`);
    }
    if (!card.href) {
      issues.push(`site ${want.platform} card has no download link`);
    }
  }

  // The Intel build: the install note links its x64 DMG.
  if (expected.intelMacVersion) {
    const intelFile = `Titer-${expected.intelMacVersion}-x64.dmg`;
    if (!linksExactDownload(html, expected.intelMacVersion, intelFile)) {
      issues.push(`site does not link the Intel build ${intelFile}`);
    }
  }

  // Stale references: every download filename/link on the page must be
  // for one of the expected per-platform versions (the Intel build
  // included — it ships per release, but may lag a cut). A
  // current-version Linux artifact when Linux lags, or a link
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

/** The assets a GitHub release for this cut is expected to carry when
 *  the caller names none: everything the site links on that release —
 *  the aarch64 DMG, the Intel x64 DMG, the update zip, the Windows
 *  exe, and the Linux AppImage. Each platform's assets count only
 *  when its version IS the cut version: a lagging platform's asset
 *  lives on the older release the site links, so expecting it here
 *  would false-fail every split-ship cut. (Sweep 114: the old
 *  default named only the DMG, zip, and exe, so a release missing the
 *  site-linked Intel DMG or AppImage verified clean. Sweep 117: the
 *  lag rule now covers Mac and Windows too — Windows is
 *  download-only and never gates Mac, so a Windows-lagging cut
 *  false-failed on the missing exe.) */
export function defaultGithubAssets(expected: ReleaseExpectation): string[] {
  const version = expected.version;
  const intel = expected.intelMacVersion ?? expectedMacVersion(expected);
  const macCurrent = expectedMacVersion(expected) === version;
  return [
    ...(macCurrent ? [`Titer-${version}-aarch64.dmg`] : []),
    ...(intel === version ? [`Titer-${version}-x64.dmg`] : []),
    ...(macCurrent ? [`Titer-${version}.zip`] : []),
    ...(expectedWindowsVersion(expected) === version
      ? [`Titer-${version}-windows-x64.exe`]
      : []),
    ...(expectedLinuxVersion(expected) === version ? [`Titer-${version}-linux.AppImage`] : []),
  ];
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
    const prefix = `Titer-${expected.version}`;
    if (!asset.name.startsWith(`${prefix}-`) && !asset.name.startsWith(`${prefix}.`)) {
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
    // Sweep 137: a previous version below the manifest's minVersion
    // floor is offered the cut as "forced", not "optional" — that is
    // still offered exactly the new version, not a failed cut.
    const offered =
      (onOld.kind === "optional" || onOld.kind === "forced") && onOld.version === mac;
    if (!offered) {
      issues.push(`a Mac on ${expected.previousVersion} is not offered ${mac}: ${JSON.stringify(onOld)}`);
    }
  }
  const linuxOnExpected = decideUpdate(linux, manifest, false);
  if (linuxOnExpected.kind !== "quiet") {
    issues.push(`Linux on ${linux} is not quiet against the live channel: ${JSON.stringify(linuxOnExpected)}`);
  }
  return issues;
}
