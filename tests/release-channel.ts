/// <reference types="node" />
// Release/website/updater verification as E2E checks (Plane seq 187).
//
// The live half of the manual checklist the release coordinator used
// to run by hand (2.0.22, RELEASE-2.0.22.md): fetch the channel
// manifest, the site, and the GitHub release, and run the pure
// verifiers in src/lib/release-verify.ts against them.
//
//   node --import tsx tests/release-channel.ts --version 2.0.22 --build 48 \
//     --linux-version 2.0.21 --previous-version 2.0.21
//
//   npm run test:release-channel -- --version 2.0.22 --build 48 \
//     --linux-version 2.0.21 --previous-version 2.0.21
//
// READ-ONLY: every request is a GET (curl for the channel/site, `gh api`
// for the release). Nothing here publishes, uploads, or mutates the
// channel, the site, or a GitHub release — it verifies, and exits 1 on
// any mismatch. Run it AFTER the channel + site + GitHub release are
// published: before that, the live channel still names the previous
// release and these checks correctly fail.
//
// Options:
//   --version X            release being cut (default: package.json version)
//   --build N              channel build the publish step printed; when
//                          omitted, only a positive build is required
//   --mac-version X        default: --version
//   --linux-version X      default: --version (split-ship: Linux may lag,
//                          e.g. 2.0.21 for the 2.0.22 cut)
//   --windows-version X    default: --version
//   --intel-mac-version X  Intel Mac build linked on the site
//                          (default: --mac-version, else --version;
//                          Intel ships per release since 2.0.36)
//   --previous-version X   version the updater must offer an upgrade
//                          from; the offer check is skipped when omitted
//   --github-assets a,b,c  expected release assets (default: everything
//                          the site links on this release — the aarch64
//                          DMG, the zip, and the Windows exe, plus the
//                          Intel x64 DMG and the Linux AppImage when
//                          their version is --version; a lagging
//                          platform's asset lives on its older release
//                          and is not expected here)
//   --expect-x64-dmg       also HEAD-check the channel's x64 DMG (the
//                          channel carries both DMGs; the GitHub-side
//                          x64 DMG is covered by the default
//                          --github-assets above when Intel is current)
//   --verify-download      also download the update zip to a temp dir and
//                          check its size + sha256, then delete it
//                          (opt-in: ~138 MB; off by default)
//   --channel-url URL      default: https://titer.smitpatel.net/channel/version.json
//   --site-url URL         default: https://titer.smitpatel.net/
//   --repo owner/name      default: smitpatel316/Titer
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { get } from "node:https";
import {
  defaultGithubAssets,
  verifyChannelManifest,
  verifyGithubRelease,
  verifySiteCards,
  verifyUpdatePath,
  type ReleaseExpectation,
} from "../src/lib/release-verify";
import type { ChannelManifest } from "../src/lib/channel";

const CHANNEL_MANIFEST_URL = "https://titer.smitpatel.net/channel/version.json";
const SITE_URL = "https://titer.smitpatel.net/";

function usage(): void {
  console.log(
    "Usage: node --import tsx tests/release-channel.ts --version 2.0.22 --build 48 [--linux-version 2.0.21 --previous-version 2.0.21] [options]\n" +
      "Read-only E2E verification of a published release: channel manifest, site cards, GitHub release, in-app update path.\n" +
      "Run AFTER publishing. Exits 1 on any mismatch. See the header comment for the full option list.",
  );
}

const args = new Map<string, string>();
const flags = new Set<string>();
{
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      usage();
      process.exit(0);
    }
    if (!arg.startsWith("--")) throw new Error(`unexpected argument: ${arg}`);
    const eq = arg.indexOf("=");
    if (eq !== -1) {
      args.set(arg.slice(0, eq), arg.slice(eq + 1));
      continue;
    }
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      args.set(arg, next);
      i++;
    } else {
      flags.add(arg);
    }
  }
}

function curlText(url: string): string {
  try {
    return execFileSync("curl", ["-fsSL", "--max-time", "30", url], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  } catch (err) {
    throw new Error(`curl ${url} failed: ${err instanceof Error ? err.message.split("\n").join(" ").slice(0, 200) : err}`);
  }
}

/** HEAD (following redirects): HTTP status + Content-Length, if any. */
function curlHead(url: string): { status: number; size: number | null } {
  const out = execFileSync("curl", ["-fsSL", "-I", "--max-time", "30", url], { encoding: "utf8" });
  const statuses = [...out.matchAll(/^HTTP\/[\d.]+ (\d+)/gm)].map((m) => Number(m[1]));
  const lengths = [...out.matchAll(/^content-length:\s*(\d+)/gim)].map((m) => Number(m[1]));
  return { status: statuses.at(-1) ?? 0, size: lengths.at(-1) ?? null };
}

function packageVersion(): string {
  const pkg = JSON.parse(readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8"));
  if (typeof pkg.version !== "string") throw new Error("package.json has no version string");
  return pkg.version;
}

const version = args.get("--version") ?? packageVersion();
const build = args.get("--build") ? Number(args.get("--build")) : undefined;
if (build !== undefined && (!Number.isInteger(build) || build <= 0)) throw new Error(`--build must be a positive integer, got ${args.get("--build")}`);
const expected: ReleaseExpectation = {
  version,
  build,
  macVersion: args.get("--mac-version"),
  linuxVersion: args.get("--linux-version"),
  windowsVersion: args.get("--windows-version"),
  intelMacVersion: args.get("--intel-mac-version") ?? args.get("--mac-version") ?? version,
  previousVersion: args.get("--previous-version"),
};
const repo = args.get("--repo") ?? "smitpatel316/Titer";
const channelUrl = args.get("--channel-url") ?? CHANNEL_MANIFEST_URL;
const siteUrl = args.get("--site-url") ?? SITE_URL;
const githubAssets = (args.get("--github-assets") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const expectedAssets = githubAssets.length > 0 ? githubAssets : defaultGithubAssets(expected);

const failures: string[] = [];
const notes: string[] = [];

function section(title: string): void {
  console.log(`\n== ${title} ==`);
}

function report(label: string, issues: string[]): void {
  if (issues.length === 0) {
    console.log(`✓ ${label}`);
  } else {
    for (const issue of issues) {
      console.log(`✗ ${issue}`);
      failures.push(issue);
    }
  }
}

function headCheck(label: string, url: string, expectedSize?: number): void {
  try {
    const { status, size } = curlHead(url);
    if (status !== 200) {
      const issue = `${label} answers HTTP ${status}, expected 200: ${url}`;
      console.log(`✗ ${issue}`);
      failures.push(issue);
      return;
    }
    if (expectedSize !== undefined && size !== null && size !== expectedSize) {
      const issue = `${label} is ${size} bytes, the manifest says ${expectedSize}: ${url}`;
      console.log(`✗ ${issue}`);
      failures.push(issue);
      return;
    }
    if (expectedSize !== undefined && size === null) {
      notes.push(`${label} answered 200 but sent no Content-Length to compare against ${expectedSize} bytes`);
      console.log(`✓ ${label} answers 200 (no Content-Length to compare)`);
      return;
    }
    console.log(`✓ ${label} answers 200${expectedSize !== undefined ? `, ${size} bytes as published` : ""}`);
  } catch (err) {
    const issue = `${label} HEAD check failed: ${err instanceof Error ? err.message.split("\n").join(" ").slice(0, 200) : err}`;
    console.log(`✗ ${issue}`);
    failures.push(issue);
  }
}

// (a) Channel manifest — fetched live, verified against the cut.
section(`channel manifest (${channelUrl})`);
const manifest: ChannelManifest = JSON.parse(curlText(channelUrl));
report(`manifest names ${version}${build !== undefined ? ` build ${build}` : ""}, per platform`, verifyChannelManifest(manifest, expected));
if (manifest.update) headCheck("update asset (the in-app updater's download)", manifest.update.url, manifest.update.size);
if (manifest.full) headCheck("full asset", manifest.full.url, manifest.full.size);
if (manifest.fullZip && manifest.fullZip.url !== manifest.update?.url) {
  headCheck("fullZip asset", manifest.fullZip.url, manifest.fullZip.size);
}
if (flags.has("--expect-x64-dmg")) {
  headCheck(
    "x64 DMG on the channel",
    `https://titer.smitpatel.net/downloads/Titer-${expected.macVersion ?? version}-x64.dmg`,
  );
}

// (b) Site cards — fetched live, checked against the cut. (The page
// shows no per-file shas — those live on the release page the intro
// links — so there is no manifest sha to cross-check here.)
section(`site (${siteUrl})`);
const siteHtml = curlText(siteUrl);
report(
  `site cards show Mac ${expected.macVersion ?? version} · Linux ${expected.linuxVersion ?? version} · Windows ${expected.windowsVersion ?? version}, no stale references`,
  verifySiteCards(siteHtml, expected),
);

// (c) GitHub release — read-only `gh api`, falling back to the public API.
section(`GitHub release (v${version})`);
let releaseJson: string | null = null;
const gh = spawnSync("gh", ["api", `repos/${repo}/releases/tags/v${version}`], { encoding: "utf8" });
if (gh.status === 0 && gh.stdout.trim()) {
  releaseJson = gh.stdout;
} else {
  notes.push(`gh api failed (${(gh.stderr ?? "").trim().slice(0, 120) || "no gh output"}); falling back to unauthenticated api.github.com`);
  try {
    releaseJson = await new Promise<string>((resolve, reject) => {
      get(`https://api.github.com/repos/${repo}/releases/tags/v${version}`, { headers: { "User-Agent": "titer-release-channel-check" } }, (res) => {
        let body = "";
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => (res.statusCode === 200 ? resolve(body) : reject(new Error(`api.github.com answered ${res.statusCode}`))));
      }).on("error", reject);
    });
  } catch (err) {
    releaseJson = null;
    const issue = `GitHub release v${version} does not exist or is unreachable: ${err instanceof Error ? err.message : err}`;
    console.log(`✗ ${issue}`);
    failures.push(issue);
  }
}
if (releaseJson !== null) {
  const release = JSON.parse(releaseJson);
  report(
    `release v${version} exists with ${expectedAssets.length} expected asset(s)`,
    verifyGithubRelease(release, { ...expected, assets: expectedAssets }),
  );
}

// (d) In-app update path — the decision the app itself makes from the
// live manifest, for the versions that matter to this cut.
section("in-app update path (Check for Updates, from the live manifest)");
report(
  `a Mac on ${expected.previousVersion ?? "(previous version not given — offer check skipped)"} is offered the update; the new version stays quiet`,
  verifyUpdatePath(manifest, expected),
);

// Opt-in: download the update zip and check its size + sha256, the way
// the in-app updater verifies it before swapping the bundle in.
if (flags.has("--verify-download") && manifest.update) {
  section("update download verification (--verify-download)");
  const dir = mkdtempSync(join(tmpdir(), "titer-release-check-"));
  try {
    const file = join(dir, "Titer-update.zip");
    execFileSync("curl", ["-fsSL", "--max-time", "900", "-o", file, manifest.update.url]);
    const bytes = readFileSync(file);
    const sha = createHash("sha256").update(bytes).digest("hex");
    if (sha !== manifest.update.sha256.toLowerCase()) {
      throw new Error(`downloaded zip sha256 ${sha} != manifest ${manifest.update.sha256}`);
    }
    if (bytes.length !== manifest.update.size) {
      throw new Error(`downloaded zip is ${bytes.length} bytes, manifest says ${manifest.update.size}`);
    }
    console.log(`✓ update zip downloads at ${bytes.length} bytes with the manifest's sha256`);
  } catch (err) {
    const issue = `update download verification failed: ${err instanceof Error ? err.message : err}`;
    console.log(`✗ ${issue}`);
    failures.push(issue);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

for (const note of notes) console.log(`\nnote: ${note}`);
console.log(
  failures.length === 0
    ? `\nPASS: channel, site, GitHub release, and update path all verify for ${version}.`
    : `\nFAIL: ${failures.length} release-verification issue(s) for ${version} — see above.`,
);
process.exit(failures.length === 0 ? 0 : 1);
