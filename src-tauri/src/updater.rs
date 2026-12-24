//! In-app auto-update: download + verify + apply + relaunch (v2, item 77).
//!
//! The check itself lives in the frontend (`src/updates.ts`, `src/lib/channel.ts`);
//! this module owns what a web page cannot do: fetch the asset, check it,
//! swap the app bundle in, and relaunch. No new crates, so `Cargo.lock` is
//! untouched: downloads go through `curl`, hashes through the system's
//! `shasum`/`sha256sum`, unzipping through `ditto` (macOS).
//!
//! The apply path is macOS-only: the release artifact is a ditto zip of
//! `Titer.app` (`Titer-<version>[-<arch>].zip`, published next to the DMG),
//! and the bundle swap is a rename the running app cannot do to itself.
//! Linux ships an AppImage and Windows an exe, but neither installs
//! in-place, so their updaters stop at the manual download.
//! The download refuses off macOS as well (BUG-REPORT #121): an asset the
//! platform cannot install must never be fetched in the first place.
//!
//! The 1.0.4 guard (UPDATE-LOOP-105.md): the staged bundle's own version
//! stamp must say the version the manifest promised, or nothing is swapped.
//! A payload whose stamp still says the old version would make the updater
//! re-offer the same update forever — so a mismatch refuses the swap before
//! anything is moved, and the second launch after a good swap is quiet.
//!
//! Trust model (Round 2 Issue 46): the artifact is resolved strictly
//! inside Rust from `CHANNEL_MANIFEST_URL` — `download_update` takes no
//! URL, hash, or size from the page, and `apply_update` re-hashes the
//! staged zip against the manifest before anything is swapped. The page
//! can never point the updater at an arbitrary host or a hash of its own
//! choosing. Both commands are `async` via `spawn_blocking`, so curl's
//! `--max-time 900` and the `ditto` extraction never park macOS's main
//! thread. No codesign check: releases are unsigned (no Apple Developer
//! Program — DMGs stay unsigned), so `codesign --verify` would reject
//! every legitimate update; the manifest hash is the verification that
//! applies here.

use crate::diag::diag_eprintln;
use std::path::PathBuf;
use std::path::Path;
use std::process::Command;

/// Runs a command, returning its stdout on success, or the command's
/// stderr on failure.
fn run(cmd: &str, args: &[&str]) -> Result<String, String> {
    let output = Command::new(cmd)
        .args(args)
        .output()
        .map_err(|e| format!("couldn't run {cmd}: {e}"))?;
    if !output.status.success() {
        return Err(format!("{cmd} failed: {}", String::from_utf8_lossy(&output.stderr).trim()));
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

/// A fresh temp dir per purpose, with a random suffix: the path must
/// not be guessable in advance (Round 2 Issue 46 remainder), or a
/// local attacker could plant a payload at the predictable
/// `titer-update-{purpose}` path before the update runs. `rand` is
/// already a direct dependency, so no new crates and `Cargo.lock` is
/// untouched by this change. The purpose is sanitised: it comes from
/// the channel manifest, and a `..` in it must never escape the temp dir.
fn staging_dir(purpose: &str) -> PathBuf {
    use rand::distributions::{Alphanumeric, DistString};
    let safe: String = purpose
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '-' { c } else { '_' })
        .collect();
    let random = Alphanumeric.sample_string(&mut rand::thread_rng(), 16);
    std::env::temp_dir().join(format!("titer-update-{safe}-{random}"))
}

/// True when `dir` is a download staging dir this updater created: a
/// direct child of the temp dir named `titer-update-download-` plus
/// the 16-character random suffix `staging_dir` appends. The dir can
/// no longer be recomputed (each call mints a fresh suffix), so apply
/// verifies the shape of the path the download returned instead of
/// re-deriving it — the old predictable `titer-update-download` path
/// no longer counts.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn is_download_staging_dir(dir: &Path) -> bool {
    const PREFIX: &str = "titer-update-download-";
    let Some(name) = dir.file_name().and_then(|n| n.to_str()) else {
        return false;
    };
    let Some(suffix) = name.strip_prefix(PREFIX) else {
        return false;
    };
    if suffix.len() != 16 || !suffix.chars().all(|c| c.is_ascii_alphanumeric()) {
        return false;
    }
    match (dir.parent().map(|p| p.canonicalize()), std::env::temp_dir().canonicalize()) {
        (Some(Ok(parent)), Ok(tmp)) => parent == tmp,
        _ => false,
    }
}

/// A path, quoted for a double-quoted shell string. Only the macOS
/// apply path quotes a path (the Linux `apply_update` is a stub), but
/// the helper-script builder below is compiled everywhere so its
/// tests run on every platform's gate, not just the Mac's.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn sh_quote(path: &Path) -> String {
    let raw = path.to_string_lossy();
    let mut out = String::with_capacity(raw.len() + 2);
    out.push('"');
    for c in raw.chars() {
        if matches!(c, '\\' | '"' | '$' | '`') {
            out.push('\\');
        }
        out.push(c);
    }
    out.push('"');
    out
}

/// The update channel's manifest: the one URL the shell fetches for the
/// page. Fixed, not a free choice: the shell must never become a fetch
/// proxy for arbitrary hosts (localhost services included) — the page can
/// only ever ask for this address, and anything else is refused before
/// curl runs.
const CHANNEL_MANIFEST_URL: &str = "https://titer.smitpatel.net/channel/version.json";

/// The update-check URL: the channel manifest address with the running
/// app's version and platform as query params, so the channel can count
/// adoption per version and per platform (privacy-safe telemetry, Dec
/// 2026 — see Plans/titer-telemetry-privacy-safe.md). Built from
/// compile-time constants only: the page never supplies these values.
/// The download path fetches this URL; the frontend builds the same
/// string in `updateCheckUrl` (src/lib/channel.ts) for the startup
/// check.
/// This build's CPU architecture label for the channel: `arm64`,
/// `x64`, or `unknown` (Lane B). From the compile-time arch, so it is
/// authoritative where the webview user agent is not. The frontend
/// reads the same label through the `update_host_arch` command.
fn host_arch_label() -> &'static str {
    arch_label_for(std::env::consts::ARCH, running_translated())
}

/// The channel arch label for a build arch + translation state
/// (sweep 134): an x86_64 build translated on Apple Silicon is an
/// arm64 Mac — the pre-Lane B resolver selected through
/// `host_cpu_type`, which maps that case to arm64, but the Lane B
/// label read the compile-time arch alone, so a translated install
/// downloaded the x64 zip and the staged-bundle arch guard then
/// refused it ("built for Intel but this Mac is Apple Silicon").
/// Pure, so the matrix is pinned without a translated process.
fn arch_label_for(arch: &str, translated: bool) -> &'static str {
    match arch {
        "aarch64" => "arm64",
        "x86_64" if translated => "arm64",
        "x86_64" => "x64",
        _ => "unknown",
    }
}

fn update_check_url() -> String {
    let platform = if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(target_os = "windows") {
        "windows"
    } else {
        "linux"
    };
    let base = format!(
        "{}?v={}&p={}",
        CHANNEL_MANIFEST_URL,
        env!("CARGO_PKG_VERSION"),
        platform
    );
    // Lane B: carry the arch when known (`a=arm64|x64`), so the channel
    // can publish per-arch assets and count them; unknown-arch builds
    // omit it and keep the legacy aggregate bucket, like shipped
    // clients that never send it.
    match host_arch_label() {
        arch @ ("arm64" | "x64") => format!("{base}&a={arch}"),
        _ => base,
    }
}

/// True only for a semver-shaped version: a digits-and-dots core with an
/// optional `-prerelease` (the repo ships `2.0.2-rc.1`-style versions)
/// and an optional `+build` suffix (legal semver, and part of the Cargo
/// version string `update_check_url` sends), nothing else — no separator
/// that could smuggle a second parameter into the query string.
fn is_semver_shape(version: &str) -> bool {
    // Sweep 137: mirror the web client's `isValidVersion`
    // (src/lib/version.ts) exactly — at most 100 characters, core
    // segments of 1-20 digits, and prerelease/build as dot-separated
    // non-empty identifiers. The looser shape accepted versions the
    // web parser rejects whole (`2.7.4-rc..1`, a 21-digit core
    // segment, an overlong string), so the shell could resolve an
    // asset from a manifest the page had already refused.
    if version.is_empty() || version.len() > 100 {
        return false;
    }
    // Build metadata first: it follows the core and/or the prerelease
    // (`2.0.22-rc.1+build.5`), and a `+` anywhere else is not legal.
    let (version, build) = match version.split_once('+') {
        Some((version, build)) => (version, Some(build)),
        None => (version, None),
    };
    let (core, pre) = match version.split_once('-') {
        Some((core, pre)) => (core, Some(pre)),
        None => (version, None),
    };
    let identifiers_ok = |part: &str| {
        part.split('.').all(|identifier| {
            !identifier.is_empty()
                && identifier
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-')
        })
    };
    !core.is_empty()
        && core.split('.').all(|segment| {
            !segment.is_empty()
                && segment.len() <= 20
                && segment.bytes().all(|b| b.is_ascii_digit())
        })
        && pre.is_none_or(identifiers_ok)
        && build.is_none_or(identifiers_ok)
}

/// True only for the channel manifest URL, bare or with the telemetry
/// query the updater itself builds: `v=<semver>` and
/// `p=<macos|windows|linux>` — plus, from Lane B, an optional
/// `a=<arm64|x64>` — in any order, nothing else. The bare URL and the
/// arch-less parameterized URL stay accepted (shipped clients send
/// exactly those, and the worker counts a param-less fetch into the
/// aggregate bucket). The version, platform, and arch are coarse
/// public facts about the app binary, not the user — but a compromised
/// page could still lie about them, so they are validated for shape
/// only and never trusted for anything but counting; the download
/// path builds its own URL from compile-time constants regardless.
fn is_manifest_fetch_url(url: &str) -> bool {
    let Some(query) = url.strip_prefix(CHANNEL_MANIFEST_URL) else {
        return false;
    };
    if query.is_empty() {
        return true;
    }
    let Some(query) = query.strip_prefix('?') else {
        return false;
    };
    let mut version = None;
    let mut platform = None;
    let mut arch = None;
    for pair in query.split('&') {
        let Some((key, value)) = pair.split_once('=') else {
            return false;
        };
        match key {
            "v" if version.is_none() => version = Some(value),
            "p" if platform.is_none() => platform = Some(value),
            "a" if arch.is_none() => arch = Some(value),
            _ => return false,
        }
    }
    let Some(version) = version else {
        return false;
    };
    let Some(platform) = platform else {
        return false;
    };
    is_semver_shape(version)
        && matches!(platform, "macos" | "windows" | "linux")
        && arch.is_none_or(|arch| matches!(arch, "arm64" | "x64"))
}

/// Fetches the channel manifest through the shell's curl, not the
/// webview's fetch: the webview enforces CORS, and the channel host sends
/// no Access-Control-Allow-Origin, so the in-page fetch failed fast while
/// curl answered 200 — the P0 that sent every Check for Updates to GitHub
/// (Nov 19 2026). Same approach as `download_update`: curl -fsSL with a
/// timeout, so a hung network fails instead of hanging. Returns the body
/// text; the page parses it as JSON. Async, like `read_text` (seq 248):
/// a sync command runs on macOS's main thread, and a hung fetch would
/// park it — the curl runs on a blocking-pool thread instead.
#[tauri::command]
pub async fn fetch_channel_manifest(url: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || fetch_channel_manifest_sync(url))
        .await
        .map_err(|e| e.to_string())?
}

/// The fetch itself, sync so the tests can drive it without a runtime.
fn fetch_channel_manifest_sync(url: String) -> Result<String, String> {
    if !is_manifest_fetch_url(&url) {
        return Err("the channel manifest lives at titer.smitpatel.net".to_string());
    }
    run(
        "curl",
        &["-fsSL", "--proto", "=https", "--proto-redir", "=https", "--max-time", "10", url.as_str()],
    )
}

/// The channel host: the only host the updater ever fetches from. The
/// manifest lives here (CHANNEL_MANIFEST_URL) and the manifest's
/// `update.url` points at this host's /downloads/ path. Nothing else is
/// fetchable — the page can never point the updater at another host, a
/// local file, or plain http.
const CHANNEL_HOST: &str = "titer.smitpatel.net";

/// True only for an https URL whose authority is exactly the channel
/// host — no port, no userinfo, no lookalike suffix (`titer.smitpatel.net.evil.com`
/// has a different authority; `titer.smitpatel.net@evil.com` does too).
fn is_channel_host_url(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://") else {
        return false;
    };
    let authority = rest.split('/').next().unwrap_or("");
    authority == CHANNEL_HOST
}

/// True only for a 64-digit hex string: the shape a sha256 must have
/// before it is trusted as the manifest's hash for an asset.
fn is_sha256_hex(sha: &str) -> bool {
    sha.len() == 64 && sha.bytes().all(|b| b.is_ascii_hexdigit())
}

/// The channel manifest's installable asset, as the shell understands
/// it. Parsed with serde_json (already a direct dependency). Lane B
/// adds the optional per-asset `signature` (base64 Ed25519) — serde
/// ignores unknown fields by default, so shipped clients parse signed
/// manifests exactly as unsigned ones (pinned in tests).
#[derive(serde::Deserialize)]
struct ChannelUpdateAsset {
    url: String,
    sha256: String,
    size: u64,
    // Present-vs-absent matters (sweep 137): a `signature: null` is a
    // malformed signed manifest the web parser rejects whole, not an
    // absent signature inside the compat window. The nested Option
    // keeps the two apart — outer None = field absent, Some(None) =
    // explicit null, Some(Some(_)) = the signature string.
    #[serde(default, deserialize_with = "de_present")]
    signature: Option<Option<String>>,
}

/// Deserialize a field that may be absent (outer `None`, via
/// `#[serde(default)]`), explicitly `null` (`Some(None)`), or present
/// (`Some(Some(_))`) — plain `Option<T>` collapses the first two.
fn de_present<'de, D, T>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    D: serde::Deserializer<'de>,
    T: serde::Deserialize<'de>,
{
    <Option<T> as serde::Deserialize>::deserialize(deserializer).map(Some)
}

#[derive(serde::Deserialize)]
struct ChannelManifestDoc {
    version: String,
    // Installable entries ride as opaque JSON (sweep 137, extending
    // the updateByArch rule below to the flat/legacy fields): only
    // the SELECTED entry is deserialized as an asset, so a malformed
    // entry for another arch — or a malformed legacy entry shadowed
    // by a per-arch block — cannot reject a manifest this client can
    // install from. Present-vs-null is kept apart (de_present): an
    // explicit null is malformed, never absent.
    #[serde(default, deserialize_with = "de_present")]
    update: Option<Option<serde_json::Value>>,
    // Per-arch installable assets (Dec 16 2026 update-path audit): the
    // single `update` zip is built for one processor, and the arch
    // guard (lane L5) rightly refuses it on the other — so with only
    // `update`, one Mac arch can never update in place. When the
    // channel names the per-arch assets, each Mac downloads its own
    // build; `update` stays the fallback for older manifests (and the
    // only field older clients read). Additive: old clients ignore
    // these fields entirely.
    #[serde(rename = "updateArm64", default, deserialize_with = "de_present")]
    update_arm64: Option<Option<serde_json::Value>>,
    #[serde(rename = "updateX64", default, deserialize_with = "de_present")]
    update_x64: Option<Option<serde_json::Value>>,
    /// Per-architecture assets (Lane B, additive-only), keyed by the
    /// arch labels clients send (`arm64`, `x64`). Present → this
    /// client resolves only its own arch's entry; absent → the flat
    /// per-arch fields above, else the legacy single `update` asset,
    /// as shipped clients always did.
    #[serde(rename = "updateByArch", default, deserialize_with = "de_present")]
    // Entries ride as opaque JSON: only the SELECTED arch's entry is
    // deserialized as an asset (see parse_channel_manifest_for_arch),
    // so a malformed entry for another/future arch cannot reject a
    // manifest this client could install from.
    update_by_arch: Option<Option<std::collections::BTreeMap<String, serde_json::Value>>>,
}

/// The manifest's promised version + the installable asset selected
/// for one arch (Lane B), validated: the asset must be present, its
/// URL must be the channel host over https, its sha256 must be 64 hex
/// digits, and its size must be positive. `arch_label` is the label
/// bound into the signature payload: the client's arch for a per-arch
/// entry, `legacy` for the single-asset fallback. Pure, so the tests
/// can drive it without network.
#[derive(Debug)]
struct ParsedChannelAsset {
    version: String,
    url: String,
    sha256: String,
    size: u64,
    signature: Option<String>,
    arch_label: String,
}

fn parse_channel_manifest_for_arch(text: &str, arch: &str) -> Result<ParsedChannelAsset, String> {
    let doc: ChannelManifestDoc =
        serde_json::from_str(text).map_err(|e| format!("channel manifest isn't JSON: {e}"))?;
    // Selection mirrors `assetForArch` in src/lib/channel.ts exactly:
    // a manifest WITH per-arch entries resolves only this arch's entry
    // (never the legacy zip, which may be the other processor); only a
    // manifest with no per-arch block at all falls back to `update`.
    // Only the selected entry is deserialized (sweep 137): every
    // installable field rides opaque until selection, and an
    // explicit null selected entry is malformed, not absent.
    let decode_asset = |value: &serde_json::Value, label: &str| {
        serde_json::from_value::<ChannelUpdateAsset>(value.clone()).map_err(|e| {
            format!("channel manifest's {label} update asset is malformed: {e}")
        })
    };
    let (asset, arch_label) = match &doc.update_by_arch {
        Some(Some(by_arch)) => {
            let label = match arch {
                "arm64" => Some("arm64"),
                "x64" => Some("x64"),
                _ => None,
            }
            .ok_or("channel manifest is per-architecture but this app's architecture is unknown")?;
            let value = by_arch
                .get(label)
                .ok_or("channel manifest names no installable update for this architecture")?;
            (decode_asset(value, label)?, label.to_string())
        }
        Some(None) => {
            return Err("channel manifest's updateByArch is malformed: null".to_string());
        }
        None => {
            // Flat per-arch fields (Dec 16 2026, main): this arch's
            // entry when named, else the legacy `update` fallback —
            // mirrors `assetForArch` in src/lib/channel.ts.
            let flat = match arch {
                "arm64" => doc.update_arm64.as_ref(),
                "x64" => doc.update_x64.as_ref(),
                _ => None,
            };
            match flat {
                Some(Some(value)) => (decode_asset(value, arch)?, arch.to_string()),
                Some(None) => {
                    return Err(format!(
                        "channel manifest's {arch} update asset is malformed: null"
                    ));
                }
                None => match &doc.update {
                    Some(Some(value)) => (decode_asset(value, "legacy")?, "legacy".to_string()),
                    Some(None) => {
                        return Err(
                            "channel manifest's legacy update asset is malformed: null"
                                .to_string(),
                        );
                    }
                    None => {
                        return Err("channel manifest names no installable update".to_string());
                    }
                },
            }
        }
    };
    let asset = &asset;
    if !is_channel_host_url(&asset.url) {
        return Err("channel manifest points the updater off the channel host".to_string());
    }
    if !is_sha256_hex(&asset.sha256) {
        return Err("channel manifest's update sha256 is malformed".to_string());
    }
    if asset.size == 0 {
        return Err("channel manifest's update size is zero".to_string());
    }
    // The promised version must be a version: normalise a leading "v"
    // to the bare stamp the bundle carries, and refuse anything else —
    // a garbage promise must never reach the version comparisons.
    // The 100-char limit applies to the original string (`v`
    // included), like the web client (sweep 137).
    if doc.version.len() > 100 {
        return Err("channel manifest's version is malformed".to_string());
    }
    let version = doc
        .version
        .strip_prefix('v')
        .or_else(|| doc.version.strip_prefix('V'))
        .unwrap_or(&doc.version)
        .to_string();
    if !is_semver_shape(&version) {
        return Err("channel manifest's version is malformed".to_string());
    }
    let signature = match &asset.signature {
        None => None,
        Some(Some(signature)) => Some(signature.clone()),
        Some(None) => {
            return Err("channel manifest's publisher signature is malformed".to_string());
        }
    };
    Ok(ParsedChannelAsset {
        version,
        url: asset.url.clone(),
        sha256: asset.sha256.clone(),
        size: asset.size,
        signature,
        arch_label,
    })
}

/// The manifest's promised version + installable asset for this build's
/// arch, validated (the pre-Lane B entry point, kept for its pins).
/// Test-only: the production resolver calls
/// `parse_channel_manifest_for_arch` directly, and an un-gated wrapper
/// is dead code in the non-test binary (the clippy gate refused it).
#[cfg(test)]
fn parse_channel_manifest(text: &str) -> Result<(String, String, String, u64), String> {
    let parsed = parse_channel_manifest_for_arch(text, host_arch_label())?;
    Ok((parsed.version, parsed.url, parsed.sha256, parsed.size))
}

/// `parse_channel_manifest` with the host CPU explicit, so the tests
/// can drive both Mac archs: an Apple Silicon host (including an
/// x86_64 build running translated — `host_cpu_type` already maps
/// that to arm64) takes the arm64 asset, an Intel host takes the x64
/// asset, and either falls back to the single `update` asset when the
/// channel names no per-arch asset for it. Delegates to
/// `parse_channel_manifest_for_arch` (Lane B) so both manifest shapes
/// select through one code path. Test-only, like
/// `parse_channel_manifest` above: no production caller remains.
#[cfg(test)]
fn parse_channel_manifest_for_host(
    text: &str,
    host: u32,
) -> Result<(String, String, String, u64), String> {
    let arch = match host {
        0x0100_000c => "arm64",
        0x0100_0007 => "x64",
        _ => "unknown",
    };
    let parsed = parse_channel_manifest_for_arch(text, arch)?;
    Ok((parsed.version, parsed.url, parsed.sha256, parsed.size))
}

/// The pinned publisher public key (base64 Ed25519, raw 32 bytes).
/// Pinned at the Dec 16, 2026 key ceremony: generated on Smit's Mac,
/// private half held only there (~/.titer/, 600) and backed up by
/// Smit offline — it never enters this repo or any build. SHA-256
/// fingerprint of the DER public key:
/// b6c81ee5b31fbb11b2ce8d98a0a4c0530566bbc922606205ca42758c415d5ef9.
/// The frontend carries the same constant in src/lib/channel.ts.
const PUBLISHER_PUBLIC_KEY_B64: &str = "QIg4pUjDLWfw2ZohSfZcNfZWeGUgLlEIGPw1CHJM9f0=";

/// Whether an unsigned manifest is refused outright. FALSE during the
/// compat window (see the frontend twin): the ceremony flips this only
/// after the public key above has shipped and the live channel is
/// verified to sign every asset.
const REQUIRE_MANIFEST_SIGNATURE: bool = false;

/// The canonical bytes a publisher signature covers: the asset's
/// identity, newline-joined. Must stay byte-identical to
/// `canonicalAssetPayload` in src/lib/channel.ts — the shared TEST
/// vectors in the tests below pin both implementations. The sha256 is
/// lower-cased (manifests carry both cases; the hash check is
/// case-insensitive).
fn canonical_asset_payload(parsed: &ParsedChannelAsset) -> String {
    [
        "TiterUpdate1",
        parsed.version.as_str(),
        parsed.arch_label.as_str(),
        parsed.url.as_str(),
        parsed.sha256.to_lowercase().as_str(),
        &parsed.size.to_string(),
    ]
    .join("\n")
}

/// The publisher-signature gate for one parsed asset (Lane B), pure
/// over its inputs except ring's verify. Policy, mirroring
/// `verifyAssetSignature` in channel.ts:
/// - signature present, no key configured → refuse LOUD (never skip);
/// - signature present, key configured, malformed bytes → refuse;
/// - signature present, key configured, bad signature → refuse;
/// - signature present and valid → proceed;
/// - signature absent → proceed only inside the compat window
///   (`REQUIRE_MANIFEST_SIGNATURE == false`); required → refuse.
fn verify_asset_signature(
    public_key_b64: &str,
    require_signature: bool,
    signature: Option<&str>,
    payload: &str,
) -> Result<(), String> {
    use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
    let Some(signature) = signature else {
        return if require_signature {
            Err(
                "channel manifest carries no publisher signature and this build requires one"
                    .to_string(),
            )
        } else {
            Ok(())
        };
    };
    if public_key_b64.is_empty() {
        return Err(
            "channel manifest is signed, but this build has no publisher key configured to verify it"
                .to_string(),
        );
    }
    let key_bytes = BASE64
        .decode(public_key_b64)
        .map_err(|_| "configured publisher public key is malformed".to_string())?;
    if key_bytes.len() != 32 {
        return Err("configured publisher public key is malformed".to_string());
    }
    let sig_bytes = BASE64
        .decode(signature)
        .map_err(|_| "channel manifest's publisher signature is malformed".to_string())?;
    if sig_bytes.len() != 64 {
        return Err("channel manifest's publisher signature is malformed".to_string());
    }
    let key = ring::signature::UnparsedPublicKey::new(&ring::signature::ED25519, &key_bytes);
    key.verify(payload.as_bytes(), &sig_bytes)
        .map_err(|_| "channel manifest's publisher signature doesn't verify".to_string())
}

/// Fetches the channel manifest and returns its promised version +
/// installable asset. The download/apply commands resolve the artifact
/// through this — never through caller-supplied values — so a compromised
/// or malicious webview cannot point the updater at an arbitrary host or
/// a hash of its own choosing.
fn channel_update_asset() -> Result<(String, String, String, u64), String> {
    let text = fetch_channel_manifest_sync(update_check_url())?;
    let parsed = parse_channel_manifest_for_arch(&text, host_arch_label())?;
    // Lane B: the signature gate runs here, inside the one resolver the
    // download and apply paths both funnel through — a refused
    // signature never reaches curl, let alone the swap.
    verify_asset_signature(
        PUBLISHER_PUBLIC_KEY_B64,
        REQUIRE_MANIFEST_SIGNATURE,
        parsed.signature.as_deref(),
        &canonical_asset_payload(&parsed),
    )?;
    Ok((parsed.version, parsed.url, parsed.sha256, parsed.size))
}

/// The sha256 of a file, via the system tool (macOS `shasum`, Linux
/// `sha256sum`) — the same tooling the download check already used, now
/// shared with apply so the staged zip is re-verified against the
/// manifest before anything is swapped.
fn sha256_file(path: &str) -> Result<String, String> {
    let sum = if cfg!(target_os = "macos") {
        run("shasum", &["-a", "256", path])?
    } else {
        run("sha256sum", &[path])?
    };
    Ok(sum.split_whitespace().next().unwrap_or("").to_string())
}

/// True when `candidate` (which must exist) sits inside `dir`: both
/// sides are canonicalised first, so `..` and symlinked temp dirs
/// cannot smuggle a path outside. Used to prove an apply request names
/// the file `download_update` itself wrote, not an arbitrary zip the
/// caller planted.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn path_is_within(dir: &Path, candidate: &Path) -> bool {
    match (dir.canonicalize(), candidate.canonicalize()) {
        (Ok(dir), Ok(cand)) => cand.starts_with(dir),
        _ => false,
    }
}

/// The download's size + sha256 check against the manifest, pure over
/// the staged file so tests can drive it without curl or the network: a
/// download whose bytes or hash disagree with the manifest is refused,
/// never installed. `download_update_sync` runs it after curl lands the
/// file; the apply path re-hashes separately before anything is swapped.
fn verify_downloaded_asset(path: &str, size: u64, sha256: &str) -> Result<(), String> {
    let actual = std::fs::metadata(path).map_err(|e| format!("download vanished: {e}"))?.len();
    if actual != size {
        return Err(format!("download is {actual} bytes, the manifest says {size}"));
    }
    let actual_sha = sha256_file(path)?;
    if !actual_sha.eq_ignore_ascii_case(sha256) {
        return Err("download's sha256 doesn't match the manifest".to_string());
    }
    Ok(())
}

/// The curl arguments that fetch the update asset: `-f` refuses HTTP
/// error statuses (a 404 body never lands as the zip), redirects stay on
/// https, the whole transfer is capped at 900 s, and a stalled transfer
/// aborts instead of dripping until that cap: below 1 KB/s averaged over
/// 60 s curl gives up with "Operation too slow" — at that rate the
/// ~137 MB asset would take over a day, so failing loud (the frontend
/// offers a retry or the manual download) beats fifteen minutes of
/// silent "Downloading…" followed by the same failure. Pure, so the
/// tests pin the flags without a network.
fn download_curl_args(url: &str, file: &str) -> Vec<String> {
    [
        "-fsSL",
        "--proto",
        "=https",
        "--proto-redir",
        "=https",
        "--max-time",
        "900",
        "--speed-limit",
        "1024",
        "--speed-time",
        "60",
        "-o",
        file,
        url,
    ]
    .iter()
    .map(|arg| arg.to_string())
    .collect()
}

/// Creates a fresh staging dir (`staging_dir`) with owner-only
/// permissions on Unix: the staged zip is verified here, then handed
/// to `apply_update`, which re-hashes it — between those checks another
/// local user must not be able to read or swap the file, and a 0700
/// dir denies traversal outright. The random suffix already stops a
/// plant at a guessed path; this stops tampering with the real one.
fn create_staging_dir(purpose: &str) -> Result<PathBuf, String> {
    let dir = staging_dir(purpose);
    std::fs::create_dir_all(&dir).map_err(|e| format!("couldn't make {dir:?}: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700))
            .map_err(|e| format!("couldn't protect {dir:?}: {e}"))?;
    }
    Ok(dir)
}

/// Removes a staging dir and everything in it, best-effort: a failed
/// download or apply must leave no partial zip behind for the next
/// attempt to trip over — and no ~137 MB leak per failure. The caller
/// surfaces the original error either way.
fn cleanup_staging_dir(dir: &Path) {
    let _ = std::fs::remove_dir_all(dir);
}

/// Downloads the update asset to a temp file, checks its size and sha256
/// against the channel manifest, and returns the temp path. The artifact
/// is resolved strictly inside Rust from CHANNEL_MANIFEST_URL: the
/// command takes no URL, hash, or size, so no caller can point it at an
/// arbitrary host or a hash of its own choosing. Redirects are restricted
/// to https (`--proto-redir =https`), so a manifest URL can never
/// downgrade the fetch to plain http mid-flight.
#[tauri::command]
pub async fn download_update() -> Result<String, String> {
    tokio::task::spawn_blocking(download_update_sync)
        .await
        .map_err(|e| e.to_string())?
}

/// The download itself, sync so it can run on a blocking-pool thread:
/// a sync command runs on macOS's main thread, and curl's `--max-time
/// 900` would park the UI for up to 15 minutes.
/// One update download at a time, process-wide (lane L7): the
/// frontend's in-flight join (`inFlightCheck`) is per-window JS state,
/// so two windows — or a manual check racing the launch check in
/// another window — could each start the ~137 MB download. Each
/// writes its own random staging dir, so nothing corrupts, but the
/// second download is pure waste and its apply is refused later by
/// the armed slot, surfacing in its window as a failed install.
/// Claiming here refuses the second download up front, loudly; the
/// frontend turns that refusal into an info notice (the first
/// window's flow owns the update). Released on every exit path of
/// `download_update_sync`, success or failure.
static UPDATE_DOWNLOADING: std::sync::Mutex<bool> = std::sync::Mutex::new(false);

fn claim_update_download() -> Result<(), String> {
    let mut downloading = UPDATE_DOWNLOADING.lock().unwrap_or_else(|e| e.into_inner());
    if *downloading {
        return Err(
            "an update is already downloading in another window; wait for it to finish".to_string(),
        );
    }
    *downloading = true;
    Ok(())
}

fn release_update_download() {
    let mut downloading = UPDATE_DOWNLOADING.lock().unwrap_or_else(|e| e.into_inner());
    *downloading = false;
}

fn download_update_sync() -> Result<String, String> {
    // In-place updates are macOS-only: the channel's asset is a macOS
    // .app.zip and apply_update is a stub off macOS, so there is nothing
    // a download could install. Refuse before touching the network, so
    // a caller that skips the frontend's platform check can never start
    // a ~137 MB macOS download on Linux (BUG-REPORT #121).
    if !cfg!(target_os = "macos") {
        return Err("in-place updates are macOS-only; download the release instead".to_string());
    }
    claim_update_download()?;
    let outcome = download_update_inner();
    release_update_download();
    outcome
}

fn download_update_inner() -> Result<String, String> {
    let (_version, url, sha256, size) = channel_update_asset()?;
    let dir = create_staging_dir("download")?;
    let file = dir.join("Titer-update.zip");
    let outcome = (|| -> Result<String, String> {
        let _ = std::fs::remove_file(&file);
        let file_str = file.to_str().ok_or("temp path isn't UTF-8")?;
        let args = download_curl_args(url.as_str(), file_str);
        let refs: Vec<&str> = args.iter().map(|arg| arg.as_str()).collect();
        run("curl", &refs)?;
        verify_downloaded_asset(file_str, size, &sha256)?;
        Ok(file.to_string_lossy().into_owned())
    })();
    if outcome.is_err() {
        // A failed download leaves nothing behind: the staging dir holds
        // the ~137 MB partial zip, and every failed attempt would leak
        // another one. Best-effort — the download error is what matters.
        // The next attempt starts from a fresh dir (`staging_dir`), so a
        // partial is never resumed or reused poisonously either.
        cleanup_staging_dir(&dir);
    }
    outcome
}

/// The still-wanted marker inside a staged update's stage dir: written
/// when the swap helper is armed, checked by the helper after the app
/// PID exits and before it touches the bundle (seq 692). Removing it
/// disarms the helper — that is what a cancelled quit does, through
/// `disarm_armed_update` — so the helper cleans up its stage and exits
/// without swapping or relaunching. A genuine slow quit (the save
/// dialog, the user walking away) never removes it, so the helper's
/// unbounded wait (2.0.32) still applies the update when the quit
/// finally lands. The marker is how "quit cancelled, app still
/// running normally" is told apart from "quit in progress": only the
/// cancel path (`cancel_quit` in main.rs) removes it, and it runs
/// while the app is still alive, long before the helper wakes.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn armed_marker_path(stage: &Path) -> PathBuf {
    stage.join("still-wanted")
}

/// The armed helper's marker path, while a swap helper is waiting on
/// this process. One at a time: a second apply while armed is refused,
/// because two helpers would race the backup rename (`rm -rf
/// "$BACKUP"` / `mv "$OLD" "$BACKUP"`) on quit. Compiled on every
/// platform so `cancel_quit` can disarm unconditionally; off macOS
/// nothing ever arms it.
/// The armed claim: the winner's still-wanted marker AND the
/// download dir its apply will extract from. Recording the download
/// dir lets a claim loser tell "my archive is the winner's own"
/// (shared — hands off) from "mine is a distinct download" (safe to
/// reclaim, CR on #229) without a second lock or a race window.
struct ArmedUpdate {
    marker: PathBuf,
    download_dir: PathBuf,
    /// False from claim until the swap helper actually spawns: the
    /// claim precedes extraction, so a second apply refused in that
    /// window is "already staging", not "already staged" — quitting
    /// then kills staging before any helper exists (Low#158).
    helper_started: bool,
    /// True when the claim belongs to the rollback helper (Lane B
    /// review): apply and rollback share this one slot, so either
    /// operation refuses while the other is claimed — in either order.
    rollback: bool,
}

static ARMED_UPDATE: std::sync::Mutex<Option<ArmedUpdate>> = std::sync::Mutex::new(None);

fn armed_update_lock() -> std::sync::MutexGuard<'static, Option<ArmedUpdate>> {
    ARMED_UPDATE.lock().unwrap_or_else(|e| e.into_inner())
}

/// The held claim's (helper_started, rollback) pair, or None when free
/// (sweep 134): the early apply refusal must tell a rollback claim
/// apart from a staged update — quitting installs the rollback, not
/// an update, and the wording must say so.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn armed_claim_state() -> Option<(bool, bool)> {
    armed_update_lock()
        .as_ref()
        .map(|a| (a.helper_started, a.rollback))
}

/// The early-apply refusal for a held claim (sweep 134).
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn armed_claim_refusal(helper_started: bool, rollback: bool) -> String {
    if rollback && !helper_started {
        // Sweep 135 (Medium): the rollback claim precedes bundle
        // resolution and the helper spawn, so a refusal in that
        // window is still staging — worded like the staged-update
        // staging case, the frontend must keep Titer open; the
        // under-way wording talked a forced floor into quitting
        // before any helper existed, losing the rollback entirely.
        "a rollback is already staging in another window and its helper has not started yet; keep Titer open until staging finishes, then restart into the rolled-back version"
            .to_string()
    } else if rollback {
        "a rollback is already under way; restart into the rolled-back version before updating again"
            .to_string()
    } else {
        armed_refusal(helper_started)
    }
}

/// The refusal a second apply hears for the state it found, worded so
/// the frontend can tell "quit installs it" (helper started) from
/// "keep Titer open" (still staging) by substring.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn armed_refusal(helper_started: bool) -> String {
    if helper_started {
        "an update is already staged and waiting for Titer to quit; quit to install it, or cancel the quit and check again"
            .to_string()
    } else {
        "an update is already staging in another window and its installer has not started yet; keep Titer open until staging finishes, then quit to install it"
            .to_string()
    }
}

/// Claims the armed slot for `marker`, or refuses when a helper is
/// already armed. The claim is taken before the helper is spawned, so
/// two racing applies cannot both arm a helper: the loser is refused
/// here and stages nothing.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn claim_armed_update(marker: PathBuf, download_dir: PathBuf) -> Result<(), String> {
    claim_armed_as(marker, download_dir, false)
}

/// The rollback twin of `claim_armed_update`: the SAME slot, so a
/// rollback claimed first makes a following apply refuse (and vice
/// versa) — one helper waiting on this PID at a time, whoever armed
/// first. Released on setup failure by the caller, like apply's.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn claim_armed_rollback(marker: PathBuf, download_dir: PathBuf) -> Result<(), String> {
    claim_armed_as(marker, download_dir, true)
}

fn claim_armed_as(
    marker: PathBuf,
    download_dir: PathBuf,
    rollback: bool,
) -> Result<(), String> {
    let mut armed = armed_update_lock();
    if let Some(existing) = armed.as_ref() {
        return Err(if existing.rollback {
            if !existing.helper_started {
                // Sweep 135: still staging (see armed_claim_refusal) —
                // never the under-way wording a quit would act on.
                "a rollback is already staging in another window and its helper has not started yet; keep Titer open until staging finishes, then restart into the rolled-back version"
                    .to_string()
            } else if rollback {
                "a rollback is already under way".to_string()
            } else {
                "a rollback is already under way; restart into the rolled-back version before updating again"
                    .to_string()
            }
        } else if rollback {
            if !existing.helper_started {
                // Sweep 136: symmetric to the rollback-staging branch
                // above — the update is still staging, so quitting now
                // kills it before its helper spawns (Low#158); never
                // the "already staged… let it install" wording.
                "an update is already staging in another window and its installer has not started yet; keep Titer open until staging finishes, then quit to install it, before rolling back"
                    .to_string()
            } else {
                "an update is already staged and waiting for Titer to quit; let it install, or cancel the quit and check again, before rolling back"
                    .to_string()
            }
        } else {
            armed_refusal(existing.helper_started)
        });

    }
    *armed = Some(ArmedUpdate {
        marker,
        download_dir,
        helper_started: false,
        rollback,
    });
    Ok(())
}

/// Releases the armed slot after a failed apply, but only the claim
/// that names `marker` — a failure must never disarm a helper another
/// apply armed in the meantime.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn release_armed_update(marker: &Path) {
    let mut armed = armed_update_lock();
    if armed.as_ref().map(|a| a.marker.as_path()) == Some(marker) {
        *armed = None;
    }
}

/// Download dirs with an apply in flight, by dir (sweep 132): two
/// applies racing on the same downloaded asset share one download
/// dir, and BEFORE either claims the armed slot a failing apply's
/// cleanup deleted the shared zip out from under the other. Each
/// apply registers its dir for its whole run; cleanup only removes
/// a dir no OTHER apply is still using.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
static IN_FLIGHT_DOWNLOADS: std::sync::Mutex<Option<std::collections::HashMap<PathBuf, usize>>> =
    std::sync::Mutex::new(None);

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn in_flight_downloads_lock(
) -> std::sync::MutexGuard<'static, Option<std::collections::HashMap<PathBuf, usize>>> {
    IN_FLIGHT_DOWNLOADS.lock().unwrap_or_else(|e| e.into_inner())
}

/// One apply's registration in `IN_FLIGHT_DOWNLOADS`; dropping it
/// ends the registration. The count includes the cleaning apply
/// itself, so a dir is shared exactly while the count exceeds one.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
struct InFlightDownload {
    download_dir: PathBuf,
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn register_in_flight_download(download_dir: &Path) -> InFlightDownload {
    let mut in_flight = in_flight_downloads_lock();
    *in_flight
        .get_or_insert_with(std::collections::HashMap::new)
        .entry(download_dir.to_path_buf())
        .or_insert(0) += 1;
    InFlightDownload { download_dir: download_dir.to_path_buf() }
}

impl Drop for InFlightDownload {
    fn drop(&mut self) {
        let mut in_flight = in_flight_downloads_lock();
        if let Some(counts) = in_flight.as_mut() {
            match counts.get_mut(&self.download_dir) {
                Some(count) if *count > 1 => *count -= 1,
                Some(_) => {
                    counts.remove(&self.download_dir);
                }
                None => {}
            }
        }
    }
}

/// Removes a claim loser's download dir unless it IS the armed
/// winner's (shared asset path) or another apply is still in flight
/// on it (sweep 132, the pre-claim half of the same race) — the
/// check and the removal happen under BOTH locks, so neither a
/// release/re-claim (claim lock, CR on #229; preserves the Low #160
/// shared-download protection) nor a fresh in-flight registration
/// can interleave and put a new apply on the loser's archive
/// mid-clean (sweep 133: the in-flight guard used to drop at the
/// end of the `shared` check, before `remove_dir_all`, so a
/// registering apply could slip in during the removal and have its
/// zip deleted under it). Lock order is claim-then-in-flight;
/// registration and drop take only the in-flight lock, so holding
/// both here cannot deadlock against them — they simply wait out
/// the removal.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn clean_download_unless_armed(download_dir: &Path) {
    clean_download_unless_armed_with(download_dir, |dir| {
        let _ = std::fs::remove_dir_all(dir);
    });
}

/// `clean_download_unless_armed` with the removal injected, so the
/// sweep-133 pin can prove both locks are still held while the
/// removal runs.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn clean_download_unless_armed_with(download_dir: &Path, remove: impl FnOnce(&Path)) {
    let armed = armed_update_lock();
    let in_flight = in_flight_downloads_lock();
    let shared = armed
        .as_ref()
        .is_some_and(|a| a.download_dir == download_dir)
        || in_flight
            .as_ref()
            .and_then(|counts| counts.get(download_dir))
            .is_some_and(|count| *count > 1);
    if !shared {
        remove(download_dir);
    }
    drop(in_flight);
    drop(armed);
}

/// Writes the still-wanted marker and starts the swap helper, but
/// only while the armed slot still holds this apply's claim. The
/// claim is taken before extraction and stamp verification, and that
/// window is long enough for a quit to be cancelled in the meantime:
/// `disarm_armed_update` then takes the slot and its marker removal
/// finds no file yet (the marker is only written here), so without
/// this re-check the apply would write the marker and spawn the
/// helper anyway — armed despite the cancelled quit, ready to swap
/// and relaunch on a later, unrelated quit (seq 692 defeated). The
/// check, the marker write, and the helper start all run under the
/// armed lock, so a disarm lands either before (slot empty or
/// replaced: abort, write nothing, start nothing) or after (marker
/// on disk for the disarm to remove, so the spawned helper no-ops).
/// The caller cleans up its stage on the error, as for any failed
/// apply; `release_armed_update` there only frees its own claim, so
/// a replacement claim is never disturbed.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn arm_update_helper_if_still_claimed(
    marker: &Path,
    start_helper: impl FnOnce() -> Result<(), String>,
) -> Result<(), String> {
    let mut armed = armed_update_lock();
    if armed.as_ref().map(|a| a.marker.as_path()) != Some(marker) {
        return Err(
            "the update was called off while it was being staged; check for updates again to retry"
                .to_string(),
        );
    }
    std::fs::write(marker, b"").map_err(|e| format!("couldn't arm the update helper: {e}"))?;
    let outcome = start_helper();
    // Low#158: from a successful spawn the claim is "staged" — a quit
    // now installs. Recorded under the same lock, before dropping it,
    // so a racing refusal never reads started=false for a live helper.
    if outcome.is_ok() {
        if let Some(a) = armed.as_mut() {
            if a.marker == marker {
                a.helper_started = true;
            }
        }
    }
    drop(armed);
    outcome
}

/// Disarms the waiting swap helper: removes its still-wanted marker,
/// so when this process eventually exits the helper finds no marker,
/// cleans up its stage, and leaves the bundle — and the relaunch —
/// alone. Called by `cancel_quit` when a quit that was in flight is
/// cancelled (seq 692): the user said not now, so the accepted update
/// must not apply itself on some later, unrelated quit. Frees the
/// armed slot, so a later manual check can stage the update again;
/// the disarmed helper no-ops on its missing marker, so re-applying
/// never races it. A no-op when nothing is armed. If the apply is
/// still staging (claim taken, marker not yet written), the removal
/// finds no file and the apply's arm step sees the empty slot and
/// aborts instead of writing the marker after the fact.
pub fn disarm_armed_update() {
    let marker = armed_update_lock().take().map(|a| a.marker);
    if let Some(marker) = marker {
        if let Err(e) = std::fs::remove_file(&marker) {
            if e.kind() != std::io::ErrorKind::NotFound {
                diag_eprintln!("titer: couldn't disarm the update helper ({marker:?}): {e}");
            }
        }
    }
}

/// The running app's bundle: the executable is `<bundle>/Contents/MacOS/titer`.
#[cfg(target_os = "macos")]
fn current_bundle() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| format!("couldn't find this app: {e}"))?;
    let bundle = exe
        .parent() // MacOS
        .and_then(|p| p.parent()) // Contents
        .and_then(|p| p.parent()) // Titer.app
        .ok_or("this app isn't in a bundle")?
        .to_path_buf();
    if !bundle.join("Contents").join("Info.plist").is_file() {
        return Err("this app isn't in a bundle".to_string());
    }
    Ok(bundle)
}

/// The Mach-O architectures in a binary head: thin (one cputype at
/// offset 4) or fat (the slice table's cputypes). Empty when the head
/// is not a recognised Mach-O. Pure over the header bytes, so the
/// tests drive it without a bundle. Compiled everywhere (dead off
/// macOS) like the swap-script builder, so its tests run on every
/// gate, not just the Mac's.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn macho_architectures(head: &[u8]) -> Vec<u32> {
    fn u32_at(head: &[u8], at: usize, be: bool) -> Option<u32> {
        let s = head.get(at..at + 4)?;
        Some(if be {
            u32::from_be_bytes([s[0], s[1], s[2], s[3]])
        } else {
            u32::from_le_bytes([s[0], s[1], s[2], s[3]])
        })
    }
    match head.get(0..4) {
        // Fat: magic (BE), narch, then 20-byte (fat32) or 32-byte
        // (fat64) arch entries, each starting with the cputype.
        Some([0xca, 0xfe, 0xba, 0xbe]) | Some([0xca, 0xfe, 0xba, 0xbf]) => {
            let entry = if head[3] == 0xbf { 32 } else { 20 };
            let Some(n) = u32_at(head, 4, true) else { return Vec::new() };
            // `n` is untrusted header data: stop at the first entry
            // whose cputype falls outside `head` instead of walking
            // all `n` (a corrupt header claiming billions of archs
            // must fail closed at once, not spin on the apply thread).
            (0..n)
                .map_while(|i| u32_at(head, 8 + i as usize * entry, true))
                .collect()
        }
        // Thin little-endian (the shipped form on modern Macs).
        Some([0xcf, 0xfa, 0xed, 0xfe]) | Some([0xce, 0xfa, 0xed, 0xfe]) => {
            u32_at(head, 4, false).into_iter().collect()
        }
        // Thin big-endian.
        Some([0xfe, 0xed, 0xfa, 0xcf]) | Some([0xfe, 0xed, 0xfa, 0xce]) => {
            u32_at(head, 4, true).into_iter().collect()
        }
        _ => Vec::new(),
    }
}

/// This Mac's CPU type for Mach-O comparison, or 0 when the build's
/// architecture is neither of the two the updater ships. The apply
/// path is macOS-only, whose builds are always one of the two.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn host_cpu_type() -> u32 {
    cpu_type_for(std::env::consts::ARCH, running_translated())
}

/// Whether this process runs translated (Rosetta) on Apple Silicon:
/// an x86_64 build there still reports `ARCH = "x86_64"`, but the Mac
/// is arm64 and must be offered the arm64 update (Low #159). Any probe
/// failure reads as not translated — the pre-existing behaviour.
#[cfg(target_os = "macos")]
fn running_translated() -> bool {
    std::process::Command::new("/usr/sbin/sysctl")
        .args(["-n", "sysctl.proc_translated"])
        .output()
        .map(|out| String::from_utf8_lossy(&out.stdout).trim() == "1")
        .unwrap_or(false)
}

#[cfg(not(target_os = "macos"))]
#[allow(dead_code)]
fn running_translated() -> bool {
    false
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn cpu_type_for(arch: &str, translated: bool) -> u32 {
    match arch {
        "aarch64" => 0x0100_000c,
        "x86_64" => {
            if translated {
                0x0100_000c
            } else {
                0x0100_0007
            }
        }
        _ => 0,
    }
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn macho_arch_name(cpu: u32) -> String {
    match cpu {
        0x0100_0007 => "Intel".to_string(),
        0x0100_000c => "Apple Silicon".to_string(),
        other => format!("cpu {other:#x}"),
    }
}

/// The arch guard's verdict on a staged binary head (lane L5): a
/// channel zip is built for a single processor (per-arch assets
/// since the Dec 16 2026 audit; the single `update` fallback before
/// that), so without this check a Mac on the other
/// processor swapped in a bundle
/// that cannot launch — the helper then deleted the only good copy
/// and `open` failed silently. Refuses (with the recovery in the
/// message) when the head's architectures are known and exclude this
/// Mac's, and fails closed when the head cannot be parsed at all —
/// never swap a binary whose processor is unverified. An unknown
/// host arch (0) skips the guard: off-Mac builds never reach apply.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn staged_bundle_arch_error(head: &[u8], host: u32) -> Option<String> {
    if host == 0 {
        return None;
    }
    let archs = macho_architectures(head);
    if archs.contains(&host) {
        return None;
    }
    if archs.is_empty() {
        return Some(
            "the staged update's app binary couldn't be verified as a Mac app for this processor — nothing was changed; check for updates again, or download the release from GitHub instead"
                .to_string(),
        );
    }
    let mut names: Vec<String> = Vec::new();
    for cpu in &archs {
        let name = macho_arch_name(*cpu);
        if !names.contains(&name) {
            names.push(name);
        }
    }
    Some(format!(
        "this update is built for {} but this Mac is {} — nothing was changed; your current Titer is untouched. Download the build for this Mac from GitHub if one is published for this version.",
        names.join(" / "),
        macho_arch_name(host)
    ))
}

/// Verifies the downloaded asset against the channel manifest and
/// stages the bundle swap. Returns once the swap is staged; the caller
/// then quits through the normal flow, and a helper swaps the bundle
/// once this process has exited and opens the new app.
///
/// The verification binds the zip to the channel three ways: the path
/// must be the file `download_update` itself wrote (inside its staging
/// dir, under the name it uses — no caller-planted zip), the manifest's
/// promised version must be the version the caller asked to install, and
/// the file's sha256 must equal the manifest's hash for that version. A
/// zip that is merely stamped with the right version — the old hole —
/// fails the hash check unless it also matches the manifest, which
/// requires controlling the channel host. No codesign check: releases
/// are unsigned (no Apple Developer Program — DMGs stay unsigned), so
/// `codesign --verify` would reject every legitimate update; the
/// manifest hash is the verification that applies here.
#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn apply_update(path: String, version: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || apply_update_sync(path, version))
        .await
        .map_err(|e| e.to_string())?
}

/// Builds the detached swap helper's script: wait for the app PID to
/// exit, then move the old bundle aside, move the new one in, and open
/// it. Pure string building, so tests can drive it without a bundle
/// or a quit.
///
/// The wait is UNBOUNDED on purpose — 2.0.32, the 2.0.25 → 2.0.31
/// in-place proof: the quit took minutes behind the unsaved-changes
/// save dialog, the old 60 s cap expired, and the helper deleted the
/// verified staged bundle and gave up, so the update never applied.
/// A quit's length is user-driven (save dialogs, unsaved work, the
/// user walking away), so any fixed cap can be exceeded; the helper is
/// detached with stdio closed, so waiting costs one sleeping shell
/// and nothing user-visible. There is deliberately no timeout branch:
/// deleting a good staged bundle just because the quit was slow is
/// the bug.
///
/// A CANCELLED quit is a different signal from a slow one, and the
/// still-wanted marker is what tells them apart (seq 692). The marker
/// is written when the helper is armed and removed only by
/// `disarm_armed_update`, which `cancel_quit` calls when a quit in
/// flight is cancelled. The helper checks it after the PID exits and
/// before touching the bundle: marker present (slow quit, crash,
/// force-quit — the update was accepted and never called off) swaps
/// and relaunches as before; marker gone (the user cancelled the
/// quit and kept working) cleans up the stage and exits, so a later,
/// unrelated quit neither swaps the bundle nor relaunches Titer
/// unprompted. The backup lifecycle is unchanged: the old bundle is
/// kept aside until the new one is in place, and restored if the new
/// bundle cannot be moved in. Before opening the swapped-in bundle
/// the helper strips any com.apple.quarantine flag (ditto preserves
/// the xattr through the release zip; the bundle is sha256-verified
/// against the channel manifest by then, so a quarantined copy must
/// not stay shut behind Gatekeeper with its backup already gone —
/// lane L5). The manual DMG path is untouched and keeps its
/// documented first-open flow.
/// unprompted. The backup lifecycle: the old bundle is kept aside
/// until the new one is in place, and restored if the new bundle
/// cannot be moved in — removing any partial copy at OLD first,
/// because a plain `mv` onto an existing directory would nest the
/// backup inside it instead of restoring it. If a prior swap died
/// between moving OLD aside and moving the new bundle in (OLD
/// missing, backup holding the only good copy), the backup is
/// restored rather than deleted: never destroy the only good copy.
/// The success exit also removes the download staging dir (~137 MB
/// zip) as a backstop; the normal cleanup is apply-side (the zip is
/// removed once staging settles, before the quit is even asked for),
/// which nothing did before — a successful download leaked it. The
/// failure exits remove the stage and download dirs too, so a failed
/// swap leaks neither — except when a restore `mv` itself fails:
/// then nothing further is deleted, leaving the backup (and the
/// staged new bundle) in place for manual recovery.
///
/// Lane B (clean-launch probation): a successful swap no longer
/// deletes the backup before opening the new app. The backup stays
/// beside the bundle — with a pending marker naming the version just
/// swapped in — until the new app confirms its first clean
/// interactive launch; only then does the app delete backup and
/// markers (`update_mark_clean_launch`). A crash loop in between
/// offers a rollback to that backup instead of stranding the user on
/// a build that cannot start, with no way back. The pre-swap
/// `rm -rf "$BACKUP"` above stays: by the time a later swap runs, the
/// previous probation has always concluded (confirming requires a
/// mounted app, which is also what accepts updates), so it only ever
/// clears leftovers of a finished cycle -- never a pending rollback
/// copy. If the markers somehow outlive their backup, the app says
/// so loudly and discards only the markers. If the crash-counter
/// reset or the pending-marker write itself fails, the helper
/// restores the backup and exits without launching: a new bundle
/// opened without its probation marker could neither be confirmed
/// clean nor rolled back, so probation must be recorded before the
/// new app ever starts.
///
/// Compiled on every platform (dead off macOS) so the script's tests
/// run on every gate, not just the Mac's.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn swap_helper_script(
    pid: u32,
    stage: &Path,
    download_dir: &Path,
    bundle: &Path,
    new_bundle: &Path,
    version: &str,
) -> String {
    format!(
        "#!/bin/sh\n\
         # Titer update helper: swap the bundle once the old app has exited,\n\
         # unless the quit was cancelled (the still-wanted marker is gone).\n\
         while kill -0 {pid} 2>/dev/null; do sleep 1; done\n\
         if [ ! -f {marker} ]; then rm -rf {stage}; rm -rf {download_dir}; exit 0; fi\n\
         OLD={bundle}\n\
         BACKUP=\"$OLD.titer-update-backup\"\n\
         if [ ! -d \"$OLD\" ] && [ -d \"$BACKUP\" ]; then if mv \"$BACKUP\" \"$OLD\"; then rm -rf {stage}; rm -rf {download_dir}; fi; exit 1; fi\n\
         rm -rf \"$BACKUP\"\n\
         if ! mv \"$OLD\" \"$BACKUP\"; then rm -rf {stage}; rm -rf {download_dir}; exit 1; fi\n\
         if ! mv {new_bundle} \"$OLD\"; then rm -rf \"$OLD\"; if mv \"$BACKUP\" \"$OLD\"; then rm -rf {stage}; rm -rf {download_dir}; fi; exit 1; fi\n\
         if ! rm -f {counter} || ! printf '%s\\n' {version} > {pending}; then rm -rf \"$OLD\"; if mv \"$BACKUP\" \"$OLD\"; then rm -rf {stage}; rm -rf {download_dir}; fi; exit 1; fi\n\
         xattr -dr com.apple.quarantine \"$OLD\" 2>/dev/null || true\n\
         open \"$OLD\"\n\
         rm -rf {download_dir}\n\
         rm -rf {stage}\n",
        pid = pid,
        stage = sh_quote(stage),
        download_dir = sh_quote(download_dir),
        marker = sh_quote(&armed_marker_path(stage)),
        bundle = sh_quote(bundle),
        new_bundle = sh_quote(new_bundle),
        version = sh_quote(Path::new(version)),
        counter = sh_quote(&crash_counter_path(bundle)),
        pending = sh_quote(&pending_marker_path(bundle)),
    )
}

#[cfg(target_os = "macos")]
fn apply_update_sync(path: String, version: String) -> Result<String, String> {
    use std::os::unix::fs::PermissionsExt;

    // One armed helper at a time (seq 692): a second apply while a
    // helper is already waiting on this process would spawn a second
    // helper, and the two would race the backup rename on quit.
    // Refuse before anything is staged; the claim below is the atomic
    // half for two applies racing past this check together. (After a
    // cancelled quit the slot is free again — `cancel_quit` disarms —
    // so a manual check can stage the update afresh.)
    if let Some((helper_started, rollback)) = armed_claim_state() {
        // Low#158: worded by helper state — still-staging applies must
        // not talk the frontend into quitting before the helper spawns.
        // Sweep 134: a rollback claim is worded as a rollback, not as
        // a staged update the quit would install.
        return Err(armed_claim_refusal(helper_started, rollback));
    }
    let asset = Path::new(&path);
    // Sweep 134 (cycle-133 owed pre-registration window): register
    // the in-flight download as soon as its dir is known, BEFORE the
    // shape checks below — a racing apply failing pre-claim could
    // otherwise clean the shared download dir while this apply was
    // still in those checks, before it registered, and this apply
    // then failed on the missing zip. Registration is only a map
    // entry, so registering a bogus path's parent is harmless; the
    // guard drops on every early return below.
    let download_dir_early = asset.parent().ok_or("update asset has no parent dir")?;
    let _in_flight = register_in_flight_download(download_dir_early);
    if !asset.is_file() {
        return Err("downloaded update is missing".to_string());
    }
    // The file must be the one download_update wrote: inside the
    // download staging dir it created, under the name it uses. The
    // dir's random suffix means it cannot be recomputed here, so the
    // path's shape is verified instead — and `path_is_within` still
    // proves the file itself (not a symlink to elsewhere) sits inside
    // it. Anything else is refused before the manifest is even fetched.
    let download_dir = asset.parent().ok_or("update asset has no parent dir")?;
    if asset.file_name().map(|n| n != "Titer-update.zip").unwrap_or(true)
        || !is_download_staging_dir(download_dir)
        || !path_is_within(download_dir, asset)
    {
        return Err("update asset isn't the file download_update wrote".to_string());
    }
    // The zip has done its job once staging settles — success or
    // failure — and nothing else removes its ~137 MB staging dir (the
    // download step only cleans up after its own failures), so every
    // exit below cleans it. Sweep 131 Low #9: EVERY clean goes
    // through `clean_download_unless_armed`, including the pre-claim
    // exits — two applies racing on the same downloaded asset share
    // one download dir, and a pre-claim failure (manifest/sha/bundle
    // checks) in the loser must not delete the winner's zip from
    // under its staging. Sweep 132: that protection only held once
    // the winner had CLAIMED; while both applies were still
    // pre-claim, the first to fail deleted the shared dir. The
    // in-flight registration covers the whole run, so a clean sees
    // the other apply and leaves the dir to it (the last apply out
    // cleans, or the armed winner's helper does). On success this
    // apply IS the armed winner, so the clean is a no-op and the
    // helper script removes the download dir on its swap /
    // called-off exits.
    // (Registered above, sweep 134 — before the shape checks.)
    let clean_download = || clean_download_unless_armed(download_dir);
    // The channel's word on this version: the manifest must promise this
    // version, and the file must hash to the manifest's sha256.
    let (manifest_version, _url, sha256, _size) =
        channel_update_asset().inspect_err(|_| clean_download())?;
    if manifest_version != version {
        clean_download();
        return Err(format!("channel manifest promises {manifest_version}, not {version}"));
    }
    let asset_str = asset.to_str().ok_or_else(|| { clean_download(); "asset path isn't UTF-8" })?;
    let actual_sha = sha256_file(asset_str).inspect_err(|_| clean_download())?;
    if !actual_sha.eq_ignore_ascii_case(&sha256) {
        clean_download();
        return Err("update asset's sha256 doesn't match the channel manifest".to_string());
    }
    let bundle = current_bundle().inspect_err(|_| clean_download())?;
    // Lane B: a rollback helper waiting on this PID (its rejected
    // bundle already set aside, or about to be) must not race a fresh
    // swap on the same quit. The rolled-back app relaunches first;
    // updating again is possible from there.
    let rejected_path = PathBuf::from(format!("{}.titer-update-rejected", bundle.display()));
    if rejected_path.exists() {
        clean_download();
        return Err(
            "a rollback is already under way; restart into the rolled-back version before updating again"
                .to_string(),
        );
    }
    let parent = bundle.parent().ok_or_else(|| { clean_download(); "Titer isn't in a folder" })?.to_path_buf();
    // The swap needs to write beside the running bundle: prove it now, so
    // a read-only /Applications fails here, before anything is staged.
    let probe = parent.join(".titer-update-write-test");
    std::fs::write(&probe, b"").map_err(|e| { clean_download(); format!("can't write beside Titer ({parent:?}): {e}") })?;
    let _ = std::fs::remove_file(&probe);

    let stage = create_staging_dir(&version).inspect_err(|_| clean_download())?;
    // Claim the armed slot before the helper exists (seq 692): a
    // racing apply that lost the claim stages nothing and spawns no
    // second helper. Released below if this apply fails; kept on
    // success until `cancel_quit` disarms it or the process exits.
    let marker = armed_marker_path(&stage);
    if let Err(e) = claim_armed_update(marker.clone(), download_dir.to_path_buf()) {
        // Low #160 + CR on #229: the loser removes its OWN staging dir
        // (unique per apply) and reclaims its download dir only when
        // it is NOT the winner's — two applies racing on the same
        // downloaded asset share one download dir, and deleting it
        // here would pull the winner's zip out from under its
        // staging; a distinct loser's archive is otherwise orphaned
        // (nobody else cleans it).
        cleanup_staging_dir(&stage);
        clean_download_unless_armed(download_dir);
        return Err(e);
    }
    let outcome = (|| -> Result<String, String> {
        let stage_str = stage.to_str().ok_or("stage path isn't UTF-8")?;
        run("ditto", &["-x", "-k", asset_str, stage_str])?;
        let new_bundle = stage.join("Titer.app");
        if !new_bundle.is_dir() {
            return Err("update asset holds no Titer.app".to_string());
        }
        // The 1.0.4 guard: the staged bundle's own stamp must say the version
        // the manifest promised, or nothing is swapped.
        let plist = new_bundle.join("Contents").join("Info.plist");
        let plist_str = plist.to_str().ok_or("plist path isn't UTF-8")?;
        let stamp = run("/usr/libexec/PlistBuddy", &["-c", "Print :CFBundleShortVersionString", plist_str])?;
        if stamp.trim() != version {
            return Err(format!("update is stamped {}, not {version}", stamp.trim()));
        }
        // The arch guard (lane L5): the stamp says nothing about the
        // processor, and the channel's single zip is built for one
        // processor only — a Mac on the other processor must refuse
        // here, before the helper is armed,
        // rather than swap in a bundle it cannot launch (the helper
        // would then delete the only good copy). The refusal rides
        // the normal apply-error path: stage cleaned up, claim
        // released, current app untouched, manual download offered.
        {
            use std::io::Read;
            let bin = new_bundle
                .join("Contents")
                .join("MacOS")
                .join("titer");
            let mut file = std::fs::File::open(&bin)
                .map_err(|e| format!("couldn't read the staged app binary to verify it: {e}"))?;
            let mut head = vec![0u8; 8192];
            let n = file
                .read(&mut head)
                .map_err(|e| format!("couldn't read the staged app binary to verify it: {e}"))?;
            head.truncate(n);
            if let Some(err) = staged_bundle_arch_error(&head, host_cpu_type()) {
                return Err(err);
            }
        }
        // The swap runs in a helper after this process exits: a running app
        // cannot move its own bundle. The helper waits for our PID with no
        // time cap (see swap_helper_script), moves the old bundle aside,
        // moves the new one in, and opens it. The still-wanted marker is
        // written before the helper starts: it is the helper's proof the
        // update is still wanted when the PID exits, and `cancel_quit`
        // removes it if the user calls the quit off (seq 692). Marker and
        // helper are armed only if this apply's claim still holds the
        // slot: extraction and stamp verification above gave a cancelled
        // quit time to disarm, and arming anyway would resurrect the
        // update the user called off.
        arm_update_helper_if_still_claimed(&marker, || {
            let helper = stage.join("swap.sh");
            let script = swap_helper_script(std::process::id(), &stage, download_dir, &bundle, &new_bundle, &version);
            std::fs::write(&helper, script)
                .map_err(|e| format!("couldn't write the update helper: {e}"))?;
            std::fs::set_permissions(&helper, std::fs::Permissions::from_mode(0o755))
                .map_err(|e| format!("couldn't make the update helper executable: {e}"))?;
            Command::new("/bin/sh")
                .arg(&helper)
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .spawn()
                .map_err(|e| format!("couldn't start the update helper: {e}"))?;
            Ok(())
        })?;
        Ok("restarting".to_string())
    })();
    if outcome.is_err() {
        // A failed apply leaves nothing behind: the stage dir holds the
        // extracted bundle, and every failed attempt would leak another
        // one. Best-effort — the apply error is what matters. (On
        // success the helper removes the stage dir after the swap.)
        // The armed claim goes too, so a retry is not refused by a
        // helper that never started.
        release_armed_update(&marker);
        cleanup_staging_dir(&stage);
    }
    // Failure: reclaim the zip (the claim was just released, unless a
    // racing winner now owns this same download dir). Success: this
    // apply is the armed winner, so `clean_download` leaves the zip
    // for the helper script's exits to remove (sweep 131 Low #9).
    clean_download();
    outcome
}

/// The previous bundle the swap helper moved aside (Lane B: kept
/// after a successful swap until the new app confirms a clean launch,
/// instead of being deleted before the new app even opened).
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn backup_bundle_path(bundle: &Path) -> PathBuf {
    PathBuf::from(format!("{}.titer-update-backup", bundle.display()))
}

/// The pending-confirmation marker beside the bundle: written by the
/// swap helper after a successful swap (its content is the version
/// swapped in), removed when the new app confirms a clean interactive
/// launch or when a rollback completes. Outside the bundle, so it
/// survives the swap it describes.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn pending_marker_path(bundle: &Path) -> PathBuf {
    PathBuf::from(format!("{}.titer-update-pending", bundle.display()))
}

/// The crash counter beside the bundle: how many consecutive launches
/// found the pending marker (each such launch increments it in the
/// setup hook; a confirmed-clean launch deletes it with the marker).
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn crash_counter_path(bundle: &Path) -> PathBuf {
    PathBuf::from(format!("{}.titer-update-crashes", bundle.display()))
}

/// What the frontend needs to decide the launch watch (Lane B):
/// whether a swap awaits confirmation, how many launches died before
/// confirming, whether the backup to roll back to still exists, and
/// the version that was swapped in.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub struct UpdatePendingState {
    pending: bool,
    crashes: u32,
    backup_present: bool,
    version: Option<String>,
}

/// Reads the pending state beside `bundle` (pure over the filesystem
/// shape, so tests drive it with temp bundles). A counter file that
/// does not parse reads as 0 — the marker's presence, not the
/// counter's precision, is what probation tracks; corruption here
/// must never break startup.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn read_pending_state(bundle: &Path) -> UpdatePendingState {
    let pending_path = pending_marker_path(bundle);
    let pending = pending_path.is_file();
    let crashes = std::fs::read_to_string(crash_counter_path(bundle))
        .ok()
        .and_then(|text| text.trim().parse::<u32>().ok())
        .unwrap_or(0);
    let version = if pending {
        std::fs::read_to_string(&pending_path)
            .ok()
            .map(|text| text.trim().to_string())
            .filter(|text| !text.is_empty())
    } else {
        None
    };
    UpdatePendingState {
        pending,
        crashes,
        backup_present: backup_bundle_path(bundle).is_dir(),
        version,
    }
}

/// One launch finding the pending marker: increments and returns the
/// crash counter. No pending marker → 0, nothing written. A write
/// failure is logged loud (the count may under-read next launch) but
/// never fails the launch.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn note_pending_launch(bundle: &Path) -> u32 {
    if !pending_marker_path(bundle).is_file() {
        return 0;
    }
    let next = read_pending_state(bundle).crashes.saturating_add(1);
    if let Err(e) = std::fs::write(crash_counter_path(bundle), next.to_string()) {
        diag_eprintln!("titer: couldn't record the post-update launch count ({:?}): {e}", bundle);
    }
    next
}

/// The pending launch count for app setup (called once per process
/// from main.rs, GUI launches only): bumps the counter while a swap
/// awaits confirmation, so launches that die before the frontend
/// confirms are counted even when the frontend never loads. Silent
/// no-op off macOS (no in-place swaps there, so nothing is pending).
pub fn note_launch_for_update_rollback() {
    #[cfg(target_os = "macos")]
    {
        if let Ok(bundle) = current_bundle() {
            let state = read_pending_state(&bundle);
            if state.pending {
                let count = note_pending_launch(&bundle);
                diag_eprintln!(
                    "titer: post-update launch #{count} awaiting clean confirmation (version {})",
                    state.version.as_deref().unwrap_or("unknown")
                );
            }
        }
    }
}

/// Clean-launch confirmation (Lane B): the new app reached interactive
/// use, so probation ends — the backup bundle (kept exactly for a
/// crash loop) and both markers are deleted. Idempotent: a second
/// window confirming after the first finds no marker and succeeds as
/// a no-op. A backup deletion that fails refuses loud and leaves the
/// markers in place for the next launch to retry — never delete the
/// markers while the only rollback copy still sits beside the app.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn mark_clean_launch_at(bundle: &Path) -> Result<(), String> {
    let pending = pending_marker_path(bundle);
    match std::fs::symlink_metadata(&pending) {
        // No marker at all: probation already confirmed (or never
        // started) — the idempotent no-op.
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(format!("couldn't inspect the update marker {pending:?}: {e}")),
        // Sweep 135: a marker that exists but is not a regular file
        // (a directory, a dangling link) used to read as no marker
        // at all — backup kept, probation never confirmed, nothing
        // logged. Attempt its removal BEFORE deleting the backup,
        // so a removal failure is loud and the backup is retained.
        Ok(_) if !pending.is_file() => remove_marker(&pending)?,
        Ok(_) => {}
    }
    let backup = backup_bundle_path(bundle);
    if backup.is_dir() {
        std::fs::remove_dir_all(&backup)
            .map_err(|e| format!("couldn't remove the previous version's backup: {e}"))?;
    }
    // Sweep 134: a marker that cannot be removed is loud, not
    // swallowed — silently leaving the pending marker after the
    // backup is gone makes the next launch report a missing backup
    // for a probation that actually confirmed clean. NotFound is
    // already-gone (a racing confirm), not a failure.
    remove_marker(&pending)?;
    remove_marker(&crash_counter_path(bundle))?;
    Ok(())
}

/// Removes one probation marker; already-gone is success (sweep 134).
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn remove_marker(path: &Path) -> Result<(), String> {
    match std::fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("couldn't remove the update marker {path:?}: {e}")),
    }
}

/// Discards only the pending markers — never the backup bundle. Used
/// when the backup is already gone (nothing left to roll back to): the
/// user was told plainly, and the markers must not linger into a false
/// crash-loop dialog on a later launch.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn discard_pending_markers(bundle: &Path) -> Result<(), String> {
    // Sweep 134: propagate removal failures (see mark_clean_launch_at)
    // — a silently lingering marker re-alerts "backup missing" on
    // every launch with no trace of why.
    remove_marker(&pending_marker_path(bundle))?;
    remove_marker(&crash_counter_path(bundle))?;
    Ok(())
}

/// Builds the detached rollback helper's script: wait for the app PID
/// to exit, set the crashing bundle aside, move the backup back in,
/// clear the probation markers, and reopen. Pure string building like
/// the swap helper. Failure exits restore or leave files in place —
/// nothing is deleted on a failed rollback except a fully-restored
/// rejected bundle's staging:
/// - quit cancelled before the helper woke (its still-wanted marker
///   gone — `cancel_quit` disarmed the claim) → stage cleaned, exit 0,
///   bundle untouched: the user called the rollback off, and a later
///   unrelated quit must not restore the old bundle unprompted;
/// - can't set the current bundle aside → exit 1, nothing moved;
/// - backup won't move in → the rejected bundle goes back first
///   (best effort), exit 1, backup and rejected copy left in place;
/// - success → markers removed, app reopened, rejected copy removed.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn rollback_helper_script(pid: u32, stage: &Path, bundle: &Path) -> String {
    format!(
        "#!/bin/sh\n\
         # Titer rollback helper: restore the previous bundle once the\n\
         # crashing app has exited.\n\
         while kill -0 {pid} 2>/dev/null; do sleep 1; done\n\
         if [ ! -f {marker} ]; then rm -rf {stage}; exit 0; fi\n\
         OLD={bundle}\n\
         BACKUP=\"$OLD.titer-update-backup\"\n\
         REJECTED=\"$OLD.titer-update-rejected\"\n\
         if ! mv \"$OLD\" \"$REJECTED\"; then exit 1; fi\n\
         if ! mv \"$BACKUP\" \"$OLD\"; then mv \"$REJECTED\" \"$OLD\" 2>/dev/null || true; exit 1; fi\n\
         rm -f {pending} {counter}\n\
         xattr -dr com.apple.quarantine \"$OLD\" 2>/dev/null || true\n\
         open \"$OLD\"\n\
         rm -rf \"$REJECTED\"\n\
         rm -rf {stage}\n",
        pid = pid,
        stage = sh_quote(stage),
        marker = sh_quote(&armed_marker_path(stage)),
        bundle = sh_quote(bundle),
        pending = sh_quote(&pending_marker_path(bundle)),
        counter = sh_quote(&crash_counter_path(bundle)),
    )
}

/// This build's arch label for the frontend's per-arch selection
/// (Lane B). All platforms: the compile-time arch is the authority.
#[tauri::command]
pub fn update_host_arch() -> String {
    host_arch_label().to_string()
}

/// The post-update probation state for the frontend's launch watch.
#[cfg(target_os = "macos")]
#[tauri::command]
pub fn update_pending_state() -> Result<UpdatePendingState, String> {
    Ok(read_pending_state(&current_bundle()?))
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub fn update_pending_state() -> Result<UpdatePendingState, String> {
    Ok(UpdatePendingState {
        pending: false,
        crashes: 0,
        backup_present: false,
        version: None,
    })
}

/// Confirms a clean interactive launch (see `mark_clean_launch_at`).
#[cfg(target_os = "macos")]
#[tauri::command]
pub fn update_mark_clean_launch() -> Result<(), String> {
    mark_clean_launch_at(&current_bundle()?)
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub fn update_mark_clean_launch() -> Result<(), String> {
    Ok(())
}

/// Discards the pending markers only (see `discard_pending_markers`).
#[cfg(target_os = "macos")]
#[tauri::command]
pub fn update_discard_pending() -> Result<(), String> {
    discard_pending_markers(&current_bundle()?)
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub fn update_discard_pending() -> Result<(), String> {
    Ok(())
}

/// Arms the rollback to the backup bundle (Lane B). Refuses loudly —
/// deleting nothing — when no backup exists or a rollback is already
/// under way. The caller quits through the normal flow afterwards;
/// the helper swaps once this process has exited and reopens the
/// previous version.
#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn rollback_update() -> Result<String, String> {
    tokio::task::spawn_blocking(rollback_update_sync)
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(target_os = "macos")]
fn rollback_update_sync() -> Result<String, String> {
    use std::os::unix::fs::PermissionsExt;
    // One armed claim for BOTH helpers (Lane B review): a staged swap
    // helper and a rollback helper waiting on this PID would race the
    // bundle renames on quit. The old code only CHECKED the slot
    // (a bare armed check) without claiming it, so a rollback
    // followed by an apply — whose rejected-bundle check passes
    // because the rejected copy does not exist until after exit —
    // armed a second helper on the same quit. Claim first,
    // atomically, in either order; the loser refuses. The claim also
    // precedes bundle resolution, so the refusal stays the armed
    // error even where no bundle can be resolved (its tests).
    let stage = create_staging_dir("rollback")?;
    let marker = armed_marker_path(&stage);
    if let Err(e) = claim_armed_rollback(marker.clone(), stage.clone()) {
        cleanup_staging_dir(&stage);
        return Err(e);
    }
    let outcome = (|| -> Result<String, String> {
        let bundle = current_bundle()?;
        if !backup_bundle_path(&bundle).is_dir() {
            return Err(
                "the previous version's backup is missing, so Titer can't roll back automatically — nothing was changed"
                    .to_string(),
            );
        }
        let rejected = PathBuf::from(format!("{}.titer-update-rejected", bundle.display()));
        if rejected.exists() {
            return Err("a rollback is already under way".to_string());
        }
        // Arm under the slot lock, as apply does: a quit cancelled
        // while staging disarms the claim (`cancel_quit` removes the
        // marker and frees the slot), and the arm step then aborts
        // instead of writing the marker and spawning a helper a later
        // unrelated quit would wake. A cancel AFTER arming removes
        // the marker the helper re-checks after the PID exits, so it
        // no-ops the same way the swap helper does.
        arm_update_helper_if_still_claimed(&marker, || {
            let helper = stage.join("rollback.sh");
            let script = rollback_helper_script(std::process::id(), &stage, &bundle);
            std::fs::write(&helper, script)
                .map_err(|e| format!("couldn't write the rollback helper: {e}"))?;
            std::fs::set_permissions(&helper, std::fs::Permissions::from_mode(0o755))
                .map_err(|e| format!("couldn't make the rollback helper executable: {e}"))?;
            Command::new("/bin/sh")
                .arg(&helper)
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .spawn()
                .map_err(|e| format!("couldn't start the rollback helper: {e}"))?;
            Ok(())
        })
        .map(|()| "restarting".to_string())
    })();
    if outcome.is_err() {
        release_armed_update(&marker);
        cleanup_staging_dir(&stage);
    }
    outcome
}


/// In-place apply is macOS-only (Linux ships an AppImage, Windows an
/// exe — both manual downloads), so there is nothing to swap in here:
/// the frontend offers the manual download instead of calling this. Async
/// like the macOS command, so the frontend's invoke shape is identical
/// on every platform.
#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub async fn apply_update(_path: String, _version: String) -> Result<String, String> {
    Err("in-place updates are macOS-only; download the release instead".to_string())
}

/// Off macOS there is no in-place swap, hence no backup to roll back
/// to — the frontend's invoke shape stays identical everywhere.
#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub async fn rollback_update() -> Result<String, String> {
    Err("rollback is macOS-only; in-place updates are macOS-only too".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cpu_type_detects_rosetta_on_apple_silicon() {
        // Low #159: an x86_64 process translated on Apple Silicon is an
        // arm64 Mac for update purposes; a real Intel Mac stays Intel.
        assert_eq!(cpu_type_for("x86_64", true), 0x0100_000c);
        assert_eq!(cpu_type_for("x86_64", false), 0x0100_0007);
        assert_eq!(cpu_type_for("aarch64", false), 0x0100_000c);
        assert_eq!(cpu_type_for("riscv64", true), 0);
    }

    // The allowlist is the whole point of taking a URL at all: the shell
    // must never fetch an arbitrary host for the page. No network is
    // touched here — a refused URL fails before curl runs.
    #[test]
    fn fetch_channel_manifest_refuses_any_other_url() {
        for url in [
            "http://127.0.0.1:9/version.json",
            "https://raw.githubusercontent.com/smitpatel316/Titer/main/package.json",
            "http://titer.smitpatel.net/channel/version.json",
        ] {
            let err = fetch_channel_manifest_sync(url.to_string()).unwrap_err();
            assert!(err.contains("titer.smitpatel.net"), "{url}: {err}");
        }
    }

    // Telemetry (Dec 2026): the update check carries the running app's
    // version and platform as query params so the channel counts
    // adoption per version and per platform — no identifier, just coarse
    // public facts about the app binary. Pre-fix FAIL: the manifest was
    // fetched bare (no params) and a parameterized URL was refused
    // outright by the exact-equality check, so the channel could never
    // tell 2.0.20 from 2.0.21.
    #[test]
    fn update_check_url_carries_version_and_platform() {
        let url = update_check_url();
        let platform = if cfg!(target_os = "macos") {
            "macos"
        } else if cfg!(target_os = "windows") {
            "windows"
        } else {
            "linux"
        };
        let mut expected = format!(
            "{}?v={}&p={}",
            CHANNEL_MANIFEST_URL,
            env!("CARGO_PKG_VERSION"),
            platform
        );
        // Lane B: a known build arch rides along as `a=`; unknown-arch
        // builds omit it (the legacy aggregate bucket).
        if let arch @ ("arm64" | "x64") = host_arch_label() {
            expected = format!("{expected}&a={arch}");
        }
        assert_eq!(url, expected);
        assert!(is_manifest_fetch_url(&url), "{url}");
    }

    #[test]
    fn is_manifest_fetch_url_accepts_bare_and_parameterized() {
        assert!(is_manifest_fetch_url(CHANNEL_MANIFEST_URL));
        assert!(is_manifest_fetch_url(&format!(
            "{}?v=2.0.20&p=macos",
            CHANNEL_MANIFEST_URL
        )));
        assert!(is_manifest_fetch_url(&format!(
            "{}?p=windows&v=2.0.21-rc.1",
            CHANNEL_MANIFEST_URL
        )));
    }

    // Sweep cycle 77: `is_semver_shape` rejected `+build` metadata, so
    // for a legal Cargo version carrying build metadata the updater
    // refused its own URL — `update_check_url` builds
    // `?v={CARGO_PKG_VERSION}` with the full version string, and
    // `is_manifest_fetch_url` rejected it, breaking both the download
    // path and the frontend startup check. Pre-fix FAIL: the `+build`
    // URLs below were refused. The frontend already agrees: `isNewer`
    // in `src/lib/version.ts` strips `+build` before comparing.
    #[test]
    fn is_manifest_fetch_url_accepts_build_metadata_versions() {
        // The shape `update_check_url` would build for a `+build`
        // version: the running version with build metadata appended.
        let url = format!(
            "{}?v={}+build&p=macos",
            CHANNEL_MANIFEST_URL,
            env!("CARGO_PKG_VERSION")
        );
        assert!(is_manifest_fetch_url(&url), "{url}");
        assert!(is_semver_shape("2.0.22+build"));
        assert!(is_semver_shape("2.0.22-rc.1+build.5"));
        assert!(is_semver_shape("2.0.22+20261203"));
        assert!(is_manifest_fetch_url(&format!(
            "{}?v=2.0.22+build&p=macos",
            CHANNEL_MANIFEST_URL
        )));
        assert!(is_manifest_fetch_url(&format!(
            "{}?v=2.0.22-rc.1+build.5&p=linux",
            CHANNEL_MANIFEST_URL
        )));
        // Malformed build metadata is still refused: empty, a second
        // `+`, or a `&` smuggling a second parameter.
        assert!(!is_semver_shape("2.0.22+"));
        assert!(!is_semver_shape("2.0.22+build+more"));
        assert!(!is_semver_shape("2.0.22++build"));
        assert!(!is_semver_shape("+build"));
        assert!(!is_manifest_fetch_url(&format!(
            "{}?v=2.0.22+&p=macos",
            CHANNEL_MANIFEST_URL
        )));
        assert!(!is_manifest_fetch_url(&format!(
            "{}?v=2.0.22+build%26x=1&p=macos",
            CHANNEL_MANIFEST_URL
        )));
    }

    #[test]
    fn is_manifest_fetch_url_refuses_anything_else() {
        for url in [
            "http://titer.smitpatel.net/channel/version.json".to_string(),
            "https://titer.smitpatel.net.evil.com/channel/version.json".to_string(),
            format!("{}?v=2.0.20", CHANNEL_MANIFEST_URL),
            format!("{}?p=macos", CHANNEL_MANIFEST_URL),
            format!("{}?v=2.0.20&p=macos&x=1", CHANNEL_MANIFEST_URL),
            format!("{}?v=2.0.20&v=2.0.19&p=macos", CHANNEL_MANIFEST_URL),
            format!("{}?v=abc&p=macos", CHANNEL_MANIFEST_URL),
            format!("{}?v=2.0.20&p=mac", CHANNEL_MANIFEST_URL),
            format!("{}?v=2.0.20%26p=macos&p=macos", CHANNEL_MANIFEST_URL),
            format!("{}?", CHANNEL_MANIFEST_URL),
            format!("{}/", CHANNEL_MANIFEST_URL),
        ] {
            assert!(!is_manifest_fetch_url(&url), "{url}");
        }
        // A parameterized bad URL is refused before curl runs, like any
        // other non-manifest URL.
        let err =
            fetch_channel_manifest_sync(format!("{}?v=abc&p=macos", CHANNEL_MANIFEST_URL))
                .unwrap_err();
        assert!(err.contains("titer.smitpatel.net"), "{err}");
    }

    // Round 2 Issue 46: the updater resolves the artifact strictly from
    // the channel manifest, so the asset URL must be the channel host
    // over https — lookalikes, userinfo, subdomains, and ports are all
    // a different authority and must be refused.
    #[test]
    fn is_channel_host_url_allows_only_the_channel_host() {
        assert!(is_channel_host_url(
            "https://titer.smitpatel.net/downloads/Titer-2.0.0.zip"
        ));
        assert!(is_channel_host_url("https://titer.smitpatel.net/channel/version.json"));
        for url in [
            "http://titer.smitpatel.net/downloads/Titer-2.0.0.zip",
            "https://titer.smitpatel.net.evil.com/downloads/x.zip",
            "https://evil.com/downloads/x.zip",
            "https://titer.smitpatel.net@evil.com/downloads/x.zip",
            "https://sub.titer.smitpatel.net/downloads/x.zip",
            "https://titer.smitpatel.net:8443/downloads/x.zip",
            "file:///tmp/Titer-update.zip",
        ] {
            assert!(!is_channel_host_url(url), "{url}");
        }
    }

    // The live manifest shape (2.0.0, channel build 25) parses to the
    // exact asset the release published. No network is touched.
    #[test]
    fn parse_channel_manifest_accepts_the_live_shape() {
        let text = r#"{"version":"2.0.0","build":25,"update":{"url":"https://titer.smitpatel.net/downloads/Titer-2.0.0.zip","sha256":"b04cbff806def5a34b2304ff2a5b6c5a76228366f7582be9959721d0e3af7875","size":137190059}}"#;
        let (version, url, sha, size) = parse_channel_manifest(text).unwrap();
        assert_eq!(version, "2.0.0");
        assert_eq!(url, "https://titer.smitpatel.net/downloads/Titer-2.0.0.zip");
        assert_eq!(
            sha,
            "b04cbff806def5a34b2304ff2a5b6c5a76228366f7582be9959721d0e3af7875"
        );
        assert_eq!(size, 137190059);
    }

    // Lane B review: only the SELECTED arch's entry is deserialized
    // as an asset. A malformed entry under another/future arch key
    // (`ia64: "garbage-from-the-future"`, as the frontend pin feeds)
    // must not reject a manifest this client can install from.
    // Pre-fix FAIL: serde deserialized every map value, so the whole
    // document was refused before selection. A malformed SELECTED
    // entry, or a map with no selected entry, still refuses.
    #[test]
    fn parse_ignores_a_malformed_entry_for_another_arch() {
        let sha = "a".repeat(64);
        let text = format!(
            r#"{{"version":"2.6.2","updateByArch":{{"arm64":{{"url":"https://titer.smitpatel.net/downloads/Titer-2.6.2.zip","sha256":"{sha}","size":137190059}},"ia64":"garbage-from-the-future"}}}}"#
        );
        let parsed = parse_channel_manifest_for_arch(&text, "arm64")
            .expect("selected arch parses despite a malformed ia64 entry");
        assert_eq!(parsed.version, "2.6.2");
        assert!(parsed.url.ends_with("Titer-2.6.2.zip"), "{}", parsed.url);
        let bad_selected =
            r#"{"version":"2.6.2","updateByArch":{"arm64":"garbage","ia64":"garbage"}}"#;
        assert!(parse_channel_manifest_for_arch(bad_selected, "arm64").is_err());
        let missing = r#"{"version":"2.6.2","updateByArch":{"ia64":"garbage"}}"#;
        assert!(parse_channel_manifest_for_arch(missing, "arm64").is_err());
    }

    // Sweep 137: the opaque-entry rule covers the flat/legacy fields
    // too — a malformed unselected entry must not reject a manifest
    // this client can install from, while an explicit null (selected
    // entry, updateByArch block, or signature) is malformed, never
    // absent. Pre-fix FAIL: serde typed the flat/legacy assets (any
    // malformed one rejected the whole document) and collapsed
    // `signature: null` / `updateByArch: null` into absent.
    #[test]
    fn parse_ignores_malformed_unselected_flat_and_legacy_entries() {
        let sha = "a".repeat(64);
        let arm = format!(
            r#"{{"url":"https://titer.smitpatel.net/downloads/Titer-2.6.2.zip","sha256":"{sha}","size":1}}"#
        );
        // Malformed flat x64 + malformed legacy, valid nested arm64.
        let text = format!(
            r#"{{"version":"2.6.2","update":"garbage","updateX64":"garbage","updateByArch":{{"arm64":{arm},"x64":{arm}}}}}"#
        );
        assert!(parse_channel_manifest_for_arch(&text, "arm64").is_ok());
        // Malformed legacy shadowed by a valid flat arm64 entry.
        let text = format!(
            r#"{{"version":"2.6.2","update":{{"url":7}},"updateArm64":{arm}}}"#
        );
        assert!(parse_channel_manifest_for_arch(&text, "arm64").is_ok());
        // Explicit nulls are malformed, not absent.
        let text = format!(
            r#"{{"version":"2.6.2","update":null,"updateArm64":{arm}}}"#
        );
        assert!(parse_channel_manifest_for_arch(&text, "x64").is_err(), "null legacy");
        let text = format!(
            r#"{{"version":"2.6.2","update":{arm},"updateByArch":null}}"#
        );
        assert!(parse_channel_manifest_for_arch(&text, "arm64").is_err(), "null updateByArch");
        let signed_null = format!(
            r#"{{"url":"https://titer.smitpatel.net/downloads/Titer-2.6.2.zip","sha256":"{sha}","size":1,"signature":null}}"#
        );
        let text = format!(r#"{{"version":"2.6.2","update":{signed_null}}}"#);
        assert!(parse_channel_manifest_for_arch(&text, "arm64").is_err(), "null signature");
    }

    // Sweep 137: the shell's version shape mirrors the web client's
    // isValidVersion — empty prerelease/build identifiers, core
    // segments over 20 digits, and over-100-char versions (the `v`
    // counts) are malformed here too.
    #[test]
    fn semver_shape_mirrors_the_web_client() {
        for good in ["2.7.4", "2.7.4-rc.1", "2.7.4-rc.1+build.5", "1.0"] {
            assert!(is_semver_shape(good), "{good}");
        }
        for bad in [
            "2.7.4-rc..1",
            "2.7.4-rc.",
            "2.7.4+build..5",
            "123456789012345678901.7.4",
            "",
        ] {
            assert!(!is_semver_shape(bad), "{bad}");
        }
        assert!(!is_semver_shape(&format!("2.7.4-{}", "a".repeat(120))));
        // The manifest gate counts the leading v toward the limit.
        let sha = "a".repeat(64);
        let text = format!(
            r#"{{"version":"v2.7.4-{}","update":{{"url":"https://titer.smitpatel.net/downloads/Titer-2.7.4.zip","sha256":"{sha}","size":1}}}}"#,
            "a".repeat(94)
        );
        assert!(parse_channel_manifest_for_arch(&text, "arm64").is_err());
    }

    // Per-arch assets (Dec 16 2026 audit): each Mac host downloads its
    // own build; a host with no per-arch asset falls back to the
    // single `update` zip, and a per-arch-only manifest still parses.
    // Pre-fix: the parser read only `update`, so the x64 zip was
    // downloaded on Apple Silicon and then refused by the arch guard.
    #[test]
    fn parse_channel_manifest_selects_the_host_arch_asset() {
        let sha = "a".repeat(64);
        let asset = |name: &str| {
            format!(
                r#"{{"url":"https://titer.smitpatel.net/downloads/{name}","sha256":"{sha}","size":1}}"#
            )
        };
        let text = format!(
            r#"{{"version":"2.6.2","update":{},"updateArm64":{},"updateX64":{}}}"#,
            asset("Titer-2.6.2-x64.zip"),
            asset("Titer-2.6.2.zip"),
            asset("Titer-2.6.2-x64.zip")
        );
        let (_, arm_url, ..) = parse_channel_manifest_for_host(&text, 0x0100_000c).unwrap();
        assert!(arm_url.ends_with("Titer-2.6.2.zip"), "{arm_url}");
        let (_, intel_url, ..) = parse_channel_manifest_for_host(&text, 0x0100_0007).unwrap();
        assert!(intel_url.ends_with("Titer-2.6.2-x64.zip"), "{intel_url}");
        // No per-arch asset for this host: the single update zip.
        let text = format!(
            r#"{{"version":"2.6.2","update":{}}}"#,
            asset("Titer-2.6.2-x64.zip")
        );
        let (_, url, ..) = parse_channel_manifest_for_host(&text, 0x0100_000c).unwrap();
        assert!(url.ends_with("Titer-2.6.2-x64.zip"), "{url}");
        // Per-arch only, no single update asset.
        let text = format!(
            r#"{{"version":"2.6.2","updateArm64":{}}}"#,
            asset("Titer-2.6.2.zip")
        );
        assert!(parse_channel_manifest_for_host(&text, 0x0100_000c).is_ok());
        assert!(parse_channel_manifest_for_host(&text, 0x0100_0007).is_err());
    }

    // A v-prefixed manifest version normalises to the bare stamp the
    // bundle carries, and a non-version string is refused — the shell
    // must never compare a garbage promise against the offered version.
    #[test]
    fn parse_channel_manifest_normalises_v_prefix_and_rejects_garbage_version() {
        let sha = "a".repeat(64);
        let text = format!(
            r#"{{"version":"v2.0.41","update":{{"url":"https://titer.smitpatel.net/downloads/Titer-2.0.41.zip","sha256":"{sha}","size":1}}}}"#
        );
        let (version, ..) = parse_channel_manifest(&text).unwrap();
        assert_eq!(version, "2.0.41");
        let text = format!(
            r#"{{"version":"abc","update":{{"url":"https://titer.smitpatel.net/downloads/Titer-2.0.41.zip","sha256":"{sha}","size":1}}}}"#
        );
        assert!(parse_channel_manifest(&text).is_err());
    }

    // A manifest that names no asset, points off the channel host, or
    // carries a malformed hash/size must fail before curl ever runs.
    #[test]
    fn parse_channel_manifest_rejects_off_channel_or_malformed_assets() {
        let base = |update: &str| format!(r#"{{"version":"2.0.0","update":{update}}}"#);
        assert!(parse_channel_manifest(r#"{"version":"2.0.0"}"#).is_err());
        for url in [
            "https://evil.com/downloads/x.zip",
            "http://titer.smitpatel.net/downloads/x.zip",
            "https://titer.smitpatel.net@evil.com/x.zip",
        ] {
            let text = base(&format!(
                r#"{{"url":"{url}","sha256":"{}","size":1}}"#,
                "a".repeat(64)
            ));
            assert!(parse_channel_manifest(&text).is_err(), "{url}");
        }
        let text = base(&format!(
            r#"{{"url":"https://titer.smitpatel.net/downloads/x.zip","sha256":"{}","size":1}}"#,
            "z".repeat(64)
        ));
        assert!(parse_channel_manifest(&text).is_err());
        let text = base(
            r#"{"url":"https://titer.smitpatel.net/downloads/x.zip","sha256":"aabb","size":1}"#,
        );
        assert!(parse_channel_manifest(&text).is_err());
        let text = base(&format!(
            r#"{{"url":"https://titer.smitpatel.net/downloads/x.zip","sha256":"{}","size":0}}"#,
            "a".repeat(64)
        ));
        assert!(parse_channel_manifest(&text).is_err());
        assert!(parse_channel_manifest("not json").is_err());
    }

    // Round 2 Issue 46 (remainder): the Linux staging dir must not be
    // predictable — two updates must land in different dirs, and neither
    // may be the guessable `titer-update-download` path an attacker
    // could plant a zip at in advance.
    #[test]
    fn staging_dir_is_unpredictable_per_update() {
        let first = staging_dir("download");
        let second = staging_dir("download");
        let predictable = std::env::temp_dir().join("titer-update-download");
        assert_ne!(first, predictable, "staging dir is the predictable path");
        assert_ne!(second, predictable, "staging dir is the predictable path");
        assert_ne!(first, second, "two updates must not share a staging dir");
    }

    // The apply-path check recognises only dirs the updater itself
    // minted: the old predictable path, a short suffix, a wrong
    // prefix, or a right-shaped name under a different parent do not
    // count. No filesystem writes, no network.
    #[test]
    fn download_staging_dir_recognises_only_updater_dirs() {
        let tmp = std::env::temp_dir();
        assert!(is_download_staging_dir(&staging_dir("download")));
        assert!(!is_download_staging_dir(&tmp.join("titer-update-download")));
        assert!(!is_download_staging_dir(&tmp.join("titer-update-download-abc")));
        assert!(!is_download_staging_dir(&tmp.join("titer-update-other-abcdefghijklmnop")));
        assert!(!is_download_staging_dir(&tmp.join("elsewhere").join("titer-update-download-abcdefghijklmnop")));
    }

    // The apply-path confinement: only a file inside the download
    // staging dir counts — a sibling, a `..` escape, or a missing file
    // does not. No network is touched.
    #[test]
    fn path_is_within_confines_to_the_dir() {
        let root = std::env::temp_dir().join(format!("titer-updater-test-{}", std::process::id()));
        let inside_dir = root.join("download");
        let outside_dir = root.join("other");
        std::fs::create_dir_all(&inside_dir).unwrap();
        std::fs::create_dir_all(&outside_dir).unwrap();
        let inside = inside_dir.join("Titer-update.zip");
        let outside = outside_dir.join("Titer-update.zip");
        let escape = inside_dir.join("..").join("other").join("Titer-update.zip");
        std::fs::write(&inside, b"x").unwrap();
        std::fs::write(&outside, b"x").unwrap();
        assert!(path_is_within(&inside_dir, &inside));
        assert!(!path_is_within(&inside_dir, &outside));
        assert!(!path_is_within(&inside_dir, &escape));
        assert!(!path_is_within(&inside_dir, &inside_dir.join("missing.zip")));
        let _ = std::fs::remove_dir_all(&root);
    }

    // BUG-REPORT #121: the download command was not platform-gated the
    // way apply_update is, so Linux could download the macOS .app.zip
    // it can never install. Off macOS it refuses before any network is
    // touched — the manifest is never even fetched.
    #[cfg(not(target_os = "macos"))]
    #[test]
    fn download_update_refuses_off_macos() {
        let err = download_update_sync().unwrap_err();
        assert!(err.contains("macOS-only"), "{err}");
    }

    /// Sweep-baseline atomicity-lows: the download verification refuses
    /// a file whose size or sha256 disagrees with the manifest. The check
    /// is extracted from `download_update_sync` so it is drivable without
    /// curl or the network (the full download is macOS-only and resolves
    /// its asset from the live channel manifest, so no end-to-end pin
    /// can run on Linux). Pre-fix FAIL: without the check a mismatched
    /// file would be accepted for install.
    #[test]
    fn verify_downloaded_asset_refuses_size_and_sha_mismatches() {
        let dir = std::env::temp_dir().join(format!("titer-updater-verify-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("Titer-update.zip");
        std::fs::write(&file, b"not the update").unwrap();
        let path = file.to_str().unwrap();
        let sha = sha256_file(path).expect("fixture hashes");
        let size = std::fs::metadata(&file).unwrap().len();
        // Wrong size: refused on size, naming both figures.
        let err = verify_downloaded_asset(path, size + 1, &sha).expect_err("a size mismatch must be refused");
        assert!(err.contains("manifest says"), "{err}");
        // Right size, wrong hash: refused on sha256.
        let err = verify_downloaded_asset(path, size, &"0".repeat(64)).expect_err("a sha mismatch must be refused");
        assert!(err.contains("sha256"), "{err}");
        // Right size + right hash: accepted — and the hash comparison
        // is case-insensitive, so an uppercase manifest hash matches.
        assert!(verify_downloaded_asset(path, size, &sha).is_ok());
        assert!(verify_downloaded_asset(path, size, &sha.to_uppercase()).is_ok());
        // A missing file is refused, never treated as an empty match.
        assert!(verify_downloaded_asset(dir.join("missing.zip").to_str().unwrap(), 0, &sha).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    // 2.0.32 updater bug: the swap helper waited at most 60 s for the
    // app PID, then DELETED the verified staged bundle and gave up. The
    // 2.0.25 → 2.0.31 in-place proof quit behind the unsaved-changes
    // save dialog, so the 60 s expired and the update never applied.
    // Pre-fix FAIL: the script carried the `-lt 60` cap and the
    // timeout `rm -rf` of the stage. The wait is now unbounded and
    // there is no timeout cleanup at all — a slow quit delays the
    // swap, never abandons it. (Seq 692 added the still-wanted marker
    // check pinned below: the only early exit is a cancelled quit,
    // never a slow one.) The backup lifecycle is unchanged: the
    // old bundle is kept aside until the new one is in place, and
    // restored if the new bundle cannot be moved in.
    #[test]
    fn swap_helper_waits_for_a_slow_quit_without_abandoning_the_stage() {
        let stage = Path::new("/tmp/titer-update-2.0.32-abcdefghijklmnop");
        let download_dir = Path::new("/tmp/titer-update-download-abcdefghijklmnop");
        let bundle = Path::new("/Applications/Titer.app");
        let new_bundle = stage.join("Titer.app");
        let script = swap_helper_script(12345, stage, download_dir, bundle, &new_bundle, "2.0.32");
        // Unbounded wait for the app PID: no counter, no cap.
        assert!(
            script.contains("while kill -0 12345 2>/dev/null; do sleep 1; done"),
            "{script}"
        );
        assert!(!script.contains("-lt"), "{script}");
        // No timeout branch: the only early exit is the seq-692
        // cancelled-quit marker check (pinned in detail below). The
        // stage is removed on the disarm branch, on each failure exit
        // below (sweep 127: a failed swap must not leak the extracted
        // stage), after the swap and the relaunch, and on the
        // probation-record failure exit below — six removals,
        // none reachable while the app is still running. A slow quit
        // reaches none of them early: it waits, marker in place.
        assert_eq!(script.matches("exit 0").count(), 1, "{script}");
        assert_eq!(
            script
                .matches("rm -rf \"/tmp/titer-update-2.0.32-abcdefghijklmnop\"")
                .count(),
            6,
            "{script}"
        );
        // Backup lifecycle: the old bundle is moved aside, restored if
        // the new bundle cannot be moved in, and removed only after a
        // good swap; the new app is opened. Lane L2: the restore first
        // removes any partial copy at OLD (a plain `mv` onto an
        // existing dir would nest the backup inside it), and a missing
        // OLD with a backup present restores the backup — the only
        // good copy — instead of deleting it. Sweep 127: each failure
        // exit also removes the stage and download staging dirs, but
        // only once its restore `mv` has succeeded — a failed restore
        // deletes nothing further, leaving the backup and the staged
        // bundle for manual recovery. The success exit removes the
        // download staging dir (apply-side cleanup is the normal
        // path; this covers a crash between arming and that cleanup).
        assert!(
            script.contains(
                "if ! mv \"$OLD\" \"$BACKUP\"; then rm -rf \"/tmp/titer-update-2.0.32-abcdefghijklmnop\"; rm -rf \"/tmp/titer-update-download-abcdefghijklmnop\"; exit 1; fi"
            ),
            "{script}"
        );
        assert!(
            script.contains(
                "if ! mv \"/tmp/titer-update-2.0.32-abcdefghijklmnop/Titer.app\" \"$OLD\"; then rm -rf \"$OLD\"; if mv \"$BACKUP\" \"$OLD\"; then rm -rf \"/tmp/titer-update-2.0.32-abcdefghijklmnop\"; rm -rf \"/tmp/titer-update-download-abcdefghijklmnop\"; fi; exit 1; fi"
            ),
            "{script}"
        );
        assert!(
            script.contains(
                "if [ ! -d \"$OLD\" ] && [ -d \"$BACKUP\" ]; then if mv \"$BACKUP\" \"$OLD\"; then rm -rf \"/tmp/titer-update-2.0.32-abcdefghijklmnop\"; rm -rf \"/tmp/titer-update-download-abcdefghijklmnop\"; fi; exit 1; fi"
            ),
            "{script}"
        );
        assert_eq!(
            script.matches("rm -rf \"/tmp/titer-update-download-abcdefghijklmnop\"").count(),
            6,
            "{script}"
        );
        // Lane B review: probation is recorded before the new bundle
        // opens — if the crash-counter reset or the pending-marker
        // write fails, the helper restores the backup and exits
        // without launching. Pre-fix FAIL: both writes were unchecked
        // and the script opened the new bundle regardless.
        let probation_guard = "if ! rm -f \"/Applications/Titer.app.titer-update-crashes\" || ! printf '%s\\n' \"2.0.32\" > \"/Applications/Titer.app.titer-update-pending\"; then rm -rf \"$OLD\"; if mv \"$BACKUP\" \"$OLD\"; then";
        assert!(script.contains(probation_guard), "{script}");
        let guard_at = script.find(probation_guard).unwrap();
        let open_at = script.find("open \"$OLD\"").unwrap();
        let swap_in_at = script.find("mv \"/tmp/titer-update-2.0.32-abcdefghijklmnop/Titer.app\"").unwrap();
        assert!(swap_in_at < guard_at && guard_at < open_at, "{script}");
        assert!(script.contains("open \"$OLD\""), "{script}");
    }

    // Seq 692: the unbounded wait (2.0.32) left the helper armed after
    // a CANCELLED quit — hours or days later, the next quit swapped the
    // bundle and relaunched Titer unprompted, and a second apply in the
    // meantime spawned a second helper racing the first on the backup.
    // The helper now verifies a still-wanted marker after the PID
    // exits and before touching the bundle: `cancel_quit` removes the
    // marker (disarm_armed_update), so a cancelled quit makes the
    // helper clean up its stage and exit without swapping or
    // relaunching, while a genuine slow quit (save dialog, no cancel)
    // leaves the marker in place and the unbounded wait still applies
    // the update. Pre-fix FAIL: the script had no marker check at all.
    #[test]
    fn swap_helper_checks_the_still_wanted_marker_before_swapping() {
        let stage = Path::new("/tmp/titer-update-2.0.36-abcdefghijklmnop");
        let download_dir = Path::new("/tmp/titer-update-download-abcdefghijklmnop");
        let bundle = Path::new("/Applications/Titer.app");
        let new_bundle = stage.join("Titer.app");
        let script = swap_helper_script(12345, stage, download_dir, bundle, &new_bundle, "2.0.32");
        // Still unbounded: a slow quit is not a cancelled quit.
        assert!(
            script.contains("while kill -0 12345 2>/dev/null; do sleep 1; done"),
            "{script}"
        );
        // After the PID exits, before the bundle is touched: no marker,
        // no swap — the stage is cleaned up and the helper exits.
        let marker_check = "if [ ! -f \"/tmp/titer-update-2.0.36-abcdefghijklmnop/still-wanted\" ]; then rm -rf \"/tmp/titer-update-2.0.36-abcdefghijklmnop\"; rm -rf \"/tmp/titer-update-download-abcdefghijklmnop\"; exit 0; fi";
        assert!(script.contains(marker_check), "{script}");
        let wait_at = script.find("while kill -0").unwrap();
        let marker_at = script.find(marker_check).unwrap();
        let backup_at = script.find("rm -rf \"$BACKUP\"").unwrap();
        assert!(wait_at < marker_at && marker_at < backup_at, "{script}");
    }

    // Seq 692, the armed-state half: a second apply while a helper is
    // already armed is refused (two helpers would race the backup
    // rename on quit); disarming — the cancelled quit — removes the
    // marker file the helper checks and frees the slot, so a later
    // manual check can stage the update again. The old helper then
    // finds no marker and no-ops, so re-applying never races it.
    // Lane B review: tests that mutate the process-wide ARMED_UPDATE
    // slot must not interleave — one test's disarm could free another
    // test's claim mid-assertion and flake its expect_err. Serialise
    // the whole bodies under one lock.
    static ARMED_STATE_TEST_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
    fn armed_state_test_guard() -> std::sync::MutexGuard<'static, ()> {
        ARMED_STATE_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner())
    }

    #[test]
    fn armed_update_refuses_a_second_claim_until_disarmed() {
        let _armed_guard = armed_state_test_guard();
        // Start from a clean slate whatever ran before.
        disarm_armed_update();
        let dir = std::env::temp_dir().join(format!("titer-updater-armed-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let marker = dir.join("still-wanted");
        std::fs::write(&marker, b"").unwrap();
        claim_armed_update(marker.clone(), dir.join("winner-download")).expect("first claim arms the helper");
        let err = claim_armed_update(dir.join("other-still-wanted"), dir.join("loser-download"))
            .expect_err("a second apply while armed must be refused");
        // Low#158: claimed but helper not yet spawned (extraction still
        // running) is "already staging" — quitting then would kill
        // staging before any helper exists, so the frontend must not
        // hear "already staged" (its quit-to-install cue) yet.
        assert!(err.contains("already staging"), "{err}");
        assert!(!err.contains("already staged"), "{err}");
        arm_update_helper_if_still_claimed(&marker, || Ok(()))
            .expect("the winner's helper starts once staging succeeds");
        let err = claim_armed_update(dir.join("other-still-wanted"), dir.join("loser-download"))
            .expect_err("a second apply while staged must be refused");
        assert!(err.contains("already staged"), "{err}");
        // The cancelled quit: marker gone, slot free, re-apply allowed.
        disarm_armed_update();
        assert!(!marker.exists(), "disarm removes the marker the helper checks");
        claim_armed_update(marker.clone(), dir.join("winner-download")).expect("re-apply after a cancelled quit arms again");
        disarm_armed_update();
        // Sweep 113: the claim is taken before extraction and stamp
        // verification, but the marker is only written when the helper
        // is armed. A quit cancelled in between disarms a slot whose
        // marker file does not exist yet (removal is a no-op) — the
        // apply must then abort at arm time instead of writing the
        // marker and spawning the helper anyway, which would leave it
        // armed despite the cancelled quit. Pre-fix FAIL: the apply
        // wrote the marker unconditionally after disarm.
        claim_armed_update(marker.clone(), dir.join("winner-download")).expect("apply claims the slot before staging");
        assert!(!marker.exists(), "the marker is only written when the helper is armed");
        disarm_armed_update();
        let mut helper_started = false;
        let err = arm_update_helper_if_still_claimed(&marker, || {
            helper_started = true;
            Ok(())
        })
        .expect_err("an apply disarmed while staging must not arm the helper");
        assert!(err.contains("called off"), "{err}");
        assert!(!helper_started, "the helper must not start after a cancelled quit");
        assert!(!marker.exists(), "an aborted apply writes no marker for a later quit to swap on");
        // The replaced claim: the first apply is disarmed while
        // staging and a second apply claims the slot; the first must
        // not arm over the second, and the second arms normally.
        claim_armed_update(marker.clone(), dir.join("winner-download")).expect("first apply claims the slot");
        disarm_armed_update();
        let replacement = dir.join("replacement-still-wanted");
        claim_armed_update(replacement.clone(), dir.join("replacement-download")).expect("second apply claims the freed slot");
        let err = arm_update_helper_if_still_claimed(&marker, || {
            helper_started = true;
            Ok(())
        })
        .expect_err("a replaced apply must not arm over the replacement claim");
        assert!(err.contains("called off"), "{err}");
        assert!(!helper_started && !marker.exists(), "the replaced apply arms nothing");
        arm_update_helper_if_still_claimed(&replacement, || {
            helper_started = true;
            Ok(())
        })
        .expect("the replacement claim arms its helper");
        assert!(helper_started && replacement.exists(), "arming writes the marker and starts the helper");
        disarm_armed_update();
        assert!(!replacement.exists(), "disarm removes the replacement's marker");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn claim_loser_cleans_only_a_distinct_download() {
        let _armed_guard = armed_state_test_guard();
        // CR on #229: a loser whose download dir is not the armed
        // winner's reclaims it; the winner's own (shared) download
        // dir is never touched by the loser's cleanup.
        disarm_armed_update();
        let base = std::env::temp_dir().join(format!("titer-updater-loser-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let winner_download = base.join("winner-download");
        let loser_download = base.join("loser-download");
        std::fs::create_dir_all(&winner_download).unwrap();
        std::fs::create_dir_all(&loser_download).unwrap();
        std::fs::write(winner_download.join("Titer-update.zip"), b"zip").unwrap();
        std::fs::write(loser_download.join("Titer-update.zip"), b"zip").unwrap();
        claim_armed_update(
            base.join("still-wanted"),
            winner_download.clone(),
        )
        .expect("winner claims the slot");
        // Shared path: hands off the winner's archive.
        clean_download_unless_armed(&winner_download);
        assert!(winner_download.exists(), "the shared download must survive the loser's cleanup");
        // Distinct path: the loser's archive is reclaimed.
        clean_download_unless_armed(&loser_download);
        assert!(!loser_download.exists(), "a distinct loser's download is cleaned");
        disarm_armed_update();
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn pre_claim_failure_keeps_a_shared_download_for_the_other_apply() {
        // Sweep 132 Low: two applies racing on one asset, both still
        // pre-claim — the first to fail (manifest fetch, sha check)
        // cleaned the shared download dir out from under the second.
        // While another apply is in flight on the dir the clean is a
        // no-op; the last apply out reclaims it.
        let base = std::env::temp_dir().join(format!("titer-updater-inflight-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let download = base.join("shared-download");
        std::fs::create_dir_all(&download).unwrap();
        std::fs::write(download.join("Titer-update.zip"), b"zip").unwrap();
        let first = register_in_flight_download(&download);
        let second = register_in_flight_download(&download);
        // First apply fails pre-claim and cleans: hands off.
        clean_download_unless_armed(&download);
        assert!(download.exists(), "pre-claim clean deleted a download another apply is using");
        drop(first);
        // Second apply fails too; now it is the last one out.
        clean_download_unless_armed(&download);
        assert!(!download.exists(), "the last apply out reclaims the download dir");
        drop(second);
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn clean_download_holds_the_in_flight_lock_across_removal() {
        // Sweep 133 Low: the in-flight guard dropped before
        // remove_dir_all, so register_in_flight_download could slip
        // a new apply onto the dir mid-removal. The injected removal
        // runs exactly where remove_dir_all runs: the in-flight lock
        // must still be held there (a registration would block),
        // and free again once the clean returns.
        let base = std::env::temp_dir().join(format!("titer-updater-cleanlock-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let download = base.join("loser-download");
        std::fs::create_dir_all(&download).unwrap();
        let own = register_in_flight_download(&download);
        let mut removal_ran = false;
        clean_download_unless_armed_with(&download, |dir| {
            removal_ran = true;
            assert_eq!(dir, download.as_path());
            assert!(
                matches!(
                    IN_FLIGHT_DOWNLOADS.try_lock(),
                    Err(std::sync::TryLockError::WouldBlock)
                ),
                "in-flight lock released before the removal ran"
            );
        });
        assert!(removal_ran, "an unshared download dir is removed");
        // Freed after the clean (retry: a parallel test may hold the
        // lock for its own register/drop in the same instant).
        let mut freed = false;
        for _ in 0..100 {
            if IN_FLIGHT_DOWNLOADS.try_lock().is_ok() {
                freed = true;
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        assert!(freed, "in-flight lock freed after the clean");
        drop(own);
        let _ = std::fs::remove_dir_all(&base);
    }

    // Download-integrity lane (L1): the curl flags are the download's
    // first line of defence — `-f` keeps HTTP error bodies out of the
    // zip, the proto pins keep redirects on https, `--max-time` bounds
    // the whole transfer, and the speed limit aborts a stalled drip
    // (`--speed-time 60` under 1 KB/s) instead of hanging on the
    // frontend's static "Downloading…" status until the 900 s cap.
    // Pre-fix FAIL: no `--speed-*` flags existed, so a dripping server
    // held the download for the full fifteen minutes (reproduced with
    // a local stub server: base flags still running at 25 s against a
    // 1-byte/3 s drip; the speed flags abort at ~60 s).
    #[test]
    fn download_curl_args_abort_a_stalled_transfer() {
        let args = download_curl_args(
            "https://titer.smitpatel.net/downloads/Titer-9.9.9.zip",
            "/tmp/titer-update-download-x/Titer-update.zip",
        );
        let joined = args.join(" ");
        for needle in [
            "-fsSL",
            "--proto =https",
            "--proto-redir =https",
            "--max-time 900",
            "--speed-limit 1024",
            "--speed-time 60",
            "-o /tmp/titer-update-download-x/Titer-update.zip",
        ] {
            assert!(joined.contains(needle), "{needle} missing from: {joined}");
        }
        assert_eq!(
            args.last().map(|s| s.as_str()),
            Some("https://titer.smitpatel.net/downloads/Titer-9.9.9.zip"),
            "{joined}"
        );
    }

    // Download-integrity lane (L1): every bad body a broken transfer
    // can land in the staging file must be refused by the verify gate
    // before `apply_update` ever sees it — truncated at 50%, a clean
    // short chunked end, a same-size bit flip, a 200 HTML error page,
    // an empty body, and a vanished file. The manifest's size+sha are
    // the good zip's, exactly as `download_update_sync` holds them after
    // curl lands. Behaviour pins: the gate already refused these (see
    // `verify_downloaded_asset_refuses_size_and_sha_mismatches`); this
    // widens the crafted-body coverage so a future refactor cannot
    // quietly admit one.
    #[test]
    fn verify_downloaded_asset_refuses_crafted_bad_bodies() {
        let dir = std::env::temp_dir().join(format!("titer-updater-crafted-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let good: Vec<u8> = (0..10_000u32).map(|i| (i % 251) as u8).collect();
        let good_file = dir.join("good.zip");
        std::fs::write(&good_file, &good).unwrap();
        let good_path = good_file.to_str().unwrap();
        let good_sha = sha256_file(good_path).unwrap();
        let good_size = good.len() as u64;
        assert!(verify_downloaded_asset(good_path, good_size, &good_sha).is_ok());

        // Truncated mid-download (50%) and a clean-but-short chunked
        // end land the same way: fewer bytes than the manifest says.
        let mut flipped = good.clone();
        flipped[123] ^= 0xFF;
        let cases: Vec<(&str, Vec<u8>)> = vec![
            ("truncated.zip", good[..good.len() / 2].to_vec()),
            ("bitflipped.zip", flipped),
            ("error-page.zip", b"<html><body>Bad Gateway</body></html>".to_vec()),
            ("empty.zip", Vec::new()),
        ];
        for (name, bytes) in cases {
            let file = dir.join(name);
            std::fs::write(&file, &bytes).unwrap();
            let err = verify_downloaded_asset(file.to_str().unwrap(), good_size, &good_sha)
                .expect_err("a crafted bad body must be refused");
            assert!(err.contains("manifest says") || err.contains("sha256"), "{name}: {err}");
        }
        // A file that vanishes between curl and verify is refused, not
        // treated as an empty match.
        assert!(verify_downloaded_asset(
            dir.join("vanished.zip").to_str().unwrap(),
            good_size,
            &good_sha
        )
        .is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    // Download-integrity lane (L1): staging dirs are owner-only on
    // Unix, so another local user cannot traverse in and swap the zip
    // between the download verify and apply's re-hash. Pre-fix FAIL:
    // dirs were created with the umask default (world-traversable).
    #[cfg(unix)]
    #[test]
    fn create_staging_dir_is_owner_only() {
        use std::os::unix::fs::PermissionsExt;
        let dir = create_staging_dir("download").unwrap();
        let mode = std::fs::metadata(&dir).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o700, "{dir:?} mode {mode:o}");
        cleanup_staging_dir(&dir);
        assert!(!dir.exists());
    }

    // Download-integrity lane (L1): a failed download's staging dir —
    // partial zip and all — is removed whole, and the next attempt
    // gets a fresh dir, so a partial is never resumed or reused.
    #[test]
    fn cleanup_staging_dir_removes_the_partial_and_restart_is_fresh() {
        let first = create_staging_dir("download").unwrap();
        std::fs::write(first.join("Titer-update.zip"), b"partial").unwrap();
        cleanup_staging_dir(&first);
        assert!(!first.exists(), "the failed download's dir must be gone");
        let second = create_staging_dir("download").unwrap();
        assert_ne!(first, second, "a retry must not reuse the failed dir");
        cleanup_staging_dir(&second);
        assert!(!second.exists());
    }

    // Lane L7: one download at a time, process-wide. The frontend
    // in-flight join is per-window, so a second window's download
    // previously ran the full ~137 MB fetch only to be refused at
    // apply time. The claim refuses it up front instead; releasing
    // (success or failure exits through `download_update_sync`) lets
    // the next download proceed. Pre-fix FAIL: no claim existed — a
    // second concurrent download was accepted.
    #[test]
    fn update_download_claim_refuses_a_second_concurrent_download() {
        release_update_download();
        claim_update_download().expect("first download claims the slot");
        let err = claim_update_download().expect_err("a second concurrent download must be refused");
        assert!(err.contains("already downloading"), "{err}");
        release_update_download();
        claim_update_download().expect("the slot frees after the first download settles");
        release_update_download();
    }

    // L5 (update/platform-install-paths): the shipped update zip is
    // arm64-only (verified on the 2.0.41 asset with `lipo -info`), and
    // the manifest names that single zip for every Mac. Before this
    // guard the swap installed the arm64 bundle on Intel Macs: the
    // stamp check passes regardless of arch, the helper deleted the
    // only good (Intel) copy, and `open` failed silently — app broken.
    // The guard refuses a staged binary whose Mach-O slices do not
    // include this Mac's architecture, before anything is moved, so
    // the failure surfaces as a loud dialog with the current app
    // untouched. Pre-fix FAIL: no arch check existed at all.
    #[test]
    fn staged_bundle_arch_guard_refuses_a_foreign_arch() {
        const INTEL: u32 = 0x0100_0007;
        const ARM64: u32 = 0x0100_000c;
        // Thin Mach-O 64 LE head: magic then cputype at offset 4.
        let thin = |cpu: u32| {
            let mut head = vec![0u8; 32];
            head[0..4].copy_from_slice(&[0xcf, 0xfa, 0xed, 0xfe]);
            head[4..8].copy_from_slice(&cpu.to_le_bytes());
            head
        };
        // Same arch: installs.
        assert!(staged_bundle_arch_error(&thin(INTEL), INTEL).is_none());
        assert!(staged_bundle_arch_error(&thin(ARM64), ARM64).is_none());
        // Foreign arch: refused, naming the built-for arch, with the
        // recovery (nothing changed; the manual download is the way).
        let err = staged_bundle_arch_error(&thin(ARM64), INTEL)
            .expect("an arm64 bundle must not swap onto an Intel Mac");
        assert!(err.contains("Apple Silicon"), "{err}");
        assert!(err.contains("nothing was changed"), "{err}");
        let err = staged_bundle_arch_error(&thin(INTEL), ARM64)
            .expect("an Intel bundle must not swap onto an Apple Silicon Mac");
        assert!(err.contains("Intel"), "{err}");
        // Fat binary carrying both slices runs on either host.
        let mut fat = vec![0u8; 8 + 2 * 20];
        fat[0..4].copy_from_slice(&[0xca, 0xfe, 0xba, 0xbe]);
        fat[4..8].copy_from_slice(&2u32.to_be_bytes());
        fat[8..12].copy_from_slice(&INTEL.to_be_bytes());
        fat[28..32].copy_from_slice(&ARM64.to_be_bytes());
        assert!(staged_bundle_arch_error(&fat, INTEL).is_none());
        assert!(staged_bundle_arch_error(&fat, ARM64).is_none());
        // Sweep 127: a corrupt fat header claiming billions of archs
        // stops at the entries the head actually holds instead of
        // walking all `n` (pre-fix this spun for minutes).
        let mut corrupt = fat.clone();
        corrupt[4..8].copy_from_slice(&u32::MAX.to_be_bytes());
        assert_eq!(macho_architectures(&corrupt), vec![INTEL, ARM64]);
        // Unparseable head: fail closed — never swap a binary whose
        // processor cannot be verified. An unknown HOST arch (0)
        // skips the guard instead (off-Mac builds never reach apply).
        assert!(staged_bundle_arch_error(b"not a mach-o", INTEL).is_some());
        assert!(staged_bundle_arch_error(&[], INTEL).is_some());
        assert!(staged_bundle_arch_error(&thin(ARM64), 0).is_none());
    }

    // L5: ditto preserves the com.apple.quarantine xattr through a
    // zip round trip (verified by execution on macOS), and the helper
    // opened the swapped-in bundle with no quarantine handling — a
    // quarantined bundle (repackaged zip) would stay closed with the
    // backup already deleted. The bundle is sha256-verified against
    // the channel manifest before the swap, so stripping quarantine
    // from the installed copy is safe; the manual DMG path keeps its
    // documented Gatekeeper flow untouched. Pre-fix FAIL: the script
    // had no xattr step.
    #[test]
    fn swap_helper_strips_quarantine_from_the_verified_bundle_before_open() {
        let stage = Path::new("/tmp/titer-update-2.0.41-abcdefghijklmnop");
        let bundle = Path::new("/Applications/Titer.app");
        let new_bundle = stage.join("Titer.app");
        let script = swap_helper_script(12345, stage, stage, bundle, &new_bundle, "2.0.41");
        let strip = "xattr -dr com.apple.quarantine \"$OLD\" 2>/dev/null || true";
        assert!(script.contains(strip), "{script}");
        let strip_at = script.find(strip).unwrap();
        let open_at = script.find("open \"$OLD\"").unwrap();
        let mv_at = script.find("mv \"/tmp/titer-update-2.0.41-abcdefghijklmnop/Titer.app\" \"$OLD\"").unwrap();
        assert!(mv_at < strip_at && strip_at < open_at, "{script}");
    }

    // Lane L2 (update/swap-apply-slow-quit): behavioral pins that run the
    // real helper script against fake bundles in a temp dir — a fake
    // `open` records relaunches, a fake long-lived process stands in for
    // the quitting app. The string-shape pins above prove the script's
    // text; these prove its effects: a slow quit never loses the staged
    // bundle (the 2.0.32 past bug), a cancelled quit never swaps, a
    // failed move-in restores the running bundle instead of leaving a
    // partial copy, and a missing old bundle never costs the backup.
    #[cfg(unix)]
    struct SwapFixture {
        root: PathBuf,
        stage: PathBuf,
        bundle: PathBuf,
        download_dir: PathBuf,
        open_log: PathBuf,
        bin: PathBuf,
    }

    #[cfg(unix)]
    fn swap_fixture(name: &str, marker: bool, old_present: bool, backup_present: bool) -> SwapFixture {
        use std::os::unix::fs::PermissionsExt;
        let root = std::env::temp_dir().join(format!("titer-swap-lane-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let stage = root.join("stage");
        let new_bundle = stage.join("Titer.app");
        std::fs::create_dir_all(&new_bundle).unwrap();
        std::fs::write(new_bundle.join("NEW"), b"new").unwrap();
        if marker {
            std::fs::write(armed_marker_path(&stage), b"").unwrap();
        }
        let bundle = root.join("Titer.app");
        if old_present {
            std::fs::create_dir_all(&bundle).unwrap();
            std::fs::write(bundle.join("OLD"), b"old").unwrap();
        }
        if backup_present {
            let backup = PathBuf::from(format!("{}.titer-update-backup", bundle.display()));
            std::fs::create_dir_all(&backup).unwrap();
            std::fs::write(backup.join("OLD"), b"old").unwrap();
        }
        let download_dir = root.join("download");
        std::fs::create_dir_all(&download_dir).unwrap();
        std::fs::write(download_dir.join("Titer-update.zip"), b"zip").unwrap();
        let bin = root.join("bin");
        std::fs::create_dir_all(&bin).unwrap();
        let open_log = root.join("open.log");
        let open_stub = bin.join("open");
        std::fs::write(&open_stub, format!("#!/bin/sh\necho \"$@\" >> {}\n", sh_quote(&open_log))).unwrap();
        std::fs::set_permissions(&open_stub, std::fs::Permissions::from_mode(0o755)).unwrap();
        SwapFixture { root, stage, bundle, download_dir, open_log, bin }
    }

    #[cfg(unix)]
    fn backup_path(bundle: &Path) -> PathBuf {
        PathBuf::from(format!("{}.titer-update-backup", bundle.display()))
    }

    #[cfg(unix)]
    fn run_swap_script(fx: &SwapFixture, pid: u32) -> std::process::Child {
        let new_bundle = fx.stage.join("Titer.app");
        let script = swap_helper_script(pid, &fx.stage, &fx.download_dir, &fx.bundle, &new_bundle, "9.9.9");
        let script_path = fx.root.join("swap.sh");
        std::fs::write(&script_path, script).unwrap();
        std::process::Command::new("/bin/sh")
            .arg(&script_path)
            .env("PATH", format!("{}:/usr/bin:/bin", fx.bin.display()))
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn()
            .unwrap()
    }

    #[cfg(unix)]
    fn dead_pid() -> u32 {
        let mut child = std::process::Command::new("sleep").arg("30").spawn().unwrap();
        let pid = child.id();
        child.kill().unwrap();
        let _ = child.wait();
        pid
    }

    #[cfg(unix)]
    fn wait_child(child: &mut std::process::Child, secs: u64) -> Option<std::process::ExitStatus> {
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(secs);
        loop {
            if let Ok(Some(status)) = child.try_wait() {
                return Some(status);
            }
            if std::time::Instant::now() > deadline {
                return None;
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
    }

    // Lane B review: probation must be recorded BEFORE the new bundle
    // launches. With the pending-marker path unwritable (a directory
    // sits there), the helper restores the previous bundle and exits
    // nonzero without opening anything. Pre-fix FAIL: the write
    // result was ignored, the new bundle opened with no marker, and
    // the script exited 0.
    #[cfg(unix)]
    #[test]
    fn swap_helper_restores_the_backup_when_the_probation_marker_cannot_be_written() {
        let fx = swap_fixture("probation-write-fails", true, true, false);
        std::fs::create_dir_all(pending_marker_path(&fx.bundle)).unwrap();
        let mut helper = run_swap_script(&fx, dead_pid());
        let status =
            wait_child(&mut helper, 10).expect("helper exits after the failed marker write");
        assert!(!status.success(), "an unrecorded probation must fail loud: {status}");
        assert!(fx.bundle.join("OLD").is_file(), "previous bundle restored in place");
        assert!(
            !fx.bundle.join("NEW").exists(),
            "new bundle must not stay swapped in without probation"
        );
        assert!(!fx.open_log.exists(), "helper must not launch the unprobated bundle");
        let _ = std::fs::remove_dir_all(&fx.root);
    }

    #[cfg(unix)]
    #[test]
    fn swap_helper_survives_a_slow_quit_then_swaps() {
        let fx = swap_fixture("slow-quit", true, true, false);
        let mut sleeper = std::process::Command::new("sleep").arg("60").spawn().unwrap();
        let mut helper = run_swap_script(&fx, sleeper.id());
        std::thread::sleep(std::time::Duration::from_millis(2500));
        assert!(helper.try_wait().unwrap().is_none(), "helper gave up waiting on a slow quit");
        assert!(fx.bundle.join("OLD").exists(), "running bundle touched before the quit landed");
        assert!(fx.stage.exists(), "stage deleted during a slow quit (the 2.0.32 bug)");
        sleeper.kill().unwrap();
        let _ = sleeper.wait();
        let status = wait_child(&mut helper, 10).expect("helper finishes after the quit");
        assert!(status.success(), "{status}");
        assert!(fx.bundle.join("NEW").exists(), "new bundle swapped in after the slow quit");
        assert!(!fx.bundle.join("OLD").exists(), "old bundle replaced");
        // Lane B: the backup is KEPT after a good swap, until the new
        // app confirms a clean launch — deleting it here (pre-fix)
        // stranded crash-looping builds with no way back. The pending
        // marker naming the swapped-in version is written with it.
        assert!(backup_path(&fx.bundle).exists(), "backup kept for clean-launch probation (Lane B)");
        assert!(fx.bundle.join("OLD").exists() || backup_path(&fx.bundle).join("OLD").exists(), "old bundle preserved in the backup");
        let pending = std::fs::read_to_string(pending_marker_path(&fx.bundle))
            .expect("pending marker written by the swap (Lane B)");
        assert_eq!(pending.trim(), "9.9.9", "pending marker names the swapped-in version");
        assert!(!fx.stage.exists(), "stage cleaned after the swap");
        assert!(!fx.download_dir.exists(), "download staging dir leaked (137 MB per update)");
        let opened = std::fs::read_to_string(&fx.open_log).expect("helper relaunches the new app");
        assert!(opened.contains("Titer.app"), "{opened}");
        let _ = std::fs::remove_dir_all(&fx.root);
    }

    #[cfg(unix)]
    #[test]
    fn swap_helper_disarmed_quit_leaves_bundle_and_cleans_stage() {
        let fx = swap_fixture("cancelled-quit", false, true, false);
        let mut helper = run_swap_script(&fx, dead_pid());
        let status = wait_child(&mut helper, 10).expect("disarmed helper exits promptly");
        assert!(status.success(), "{status}");
        assert!(fx.bundle.join("OLD").exists(), "running bundle untouched by a disarmed helper");
        assert!(!fx.bundle.join("NEW").exists(), "disarmed helper must not swap");
        assert!(!fx.stage.exists(), "disarmed helper cleans its stage");
        // No download-dir assertion here: in the real flow apply removes
        // the zip staging dir when staging settles, before the quit is
        // asked for — the disarmed helper never sees it. The script-side
        // removal lives on the success exit only (pinned above).
        assert!(!fx.open_log.exists(), "disarmed helper must not relaunch");
        let _ = std::fs::remove_dir_all(&fx.root);
    }

    // A failed move-in (disk full mid-copy across volumes leaves a
    // partial bundle at OLD) must restore the backup bundle itself —
    // not nest it inside the partial copy, which is what a plain
    // `mv "$BACKUP" "$OLD"` does when OLD already exists as a dir.
    #[cfg(unix)]
    #[test]
    fn swap_helper_restores_the_backup_when_the_new_bundle_cannot_move_in() {
        use std::os::unix::fs::PermissionsExt;
        let fx = swap_fixture("disk-full", true, true, false);
        let new_bundle = fx.stage.join("Titer.app");
        let mv_stub = fx.bin.join("mv");
        std::fs::write(
            &mv_stub,
            format!(
                "#!/bin/sh\nif [ \"$1\" = {} ]; then mkdir -p \"$2\"; echo partial > \"$2/PARTIAL\"; exit 1; fi\nexec /bin/mv \"$@\"\n",
                sh_quote(&new_bundle)
            ),
        )
        .unwrap();
        std::fs::set_permissions(&mv_stub, std::fs::Permissions::from_mode(0o755)).unwrap();
        let mut helper = run_swap_script(&fx, dead_pid());
        let status = wait_child(&mut helper, 10).expect("helper exits after the failed move-in");
        assert!(!status.success(), "a failed swap must exit nonzero: {status}");
        assert!(
            fx.bundle.join("OLD").is_file(),
            "old bundle restored after a failed move-in (got: {:?})",
            std::fs::read_dir(&fx.bundle).map(|d| d.count())
        );
        assert!(!fx.bundle.join("PARTIAL").exists(), "partial new bundle left at OLD");
        assert!(!backup_path(&fx.bundle).exists(), "backup consumed by the restore");
        // Sweep 127: the failure exit cleans the stage and download
        // dirs once the restore has landed (pre-fix both leaked).
        assert!(!fx.stage.exists(), "failed swap leaked its stage");
        assert!(!fx.download_dir.exists(), "failed swap leaked its download staging dir");
        assert!(!fx.open_log.exists(), "a failed swap must not relaunch");
        let _ = std::fs::remove_dir_all(&fx.root);
    }

    // A prior swap that died between moving OLD aside and moving the
    // new bundle in leaves OLD missing and the backup holding the only
    // good copy of the app. The next helper must restore that copy —
    // blindly `rm -rf`-ing the backup first would delete the only good
    // bundle and leave no app at all.
    #[cfg(unix)]
    #[test]
    fn swap_helper_never_deletes_the_only_good_copy_when_old_is_missing() {
        let fx = swap_fixture("missing-old", true, false, true);
        let mut helper = run_swap_script(&fx, dead_pid());
        let status = wait_child(&mut helper, 10).expect("helper exits after restoring the only copy");
        assert!(!status.success(), "a half-completed prior swap must exit nonzero: {status}");
        assert!(fx.bundle.join("OLD").is_file(), "the only good copy restored instead of deleted");
        assert!(!backup_path(&fx.bundle).exists(), "backup consumed by the restore");
        // Sweep 127: this failure exit cleans the stage and download
        // dirs once the restore has landed (pre-fix both leaked).
        assert!(!fx.stage.exists(), "missing-old restore leaked its stage");
        assert!(!fx.download_dir.exists(), "missing-old restore leaked its download staging dir");
        assert!(!fx.open_log.exists(), "a restored old bundle is not relaunched by the helper");
        let _ = std::fs::remove_dir_all(&fx.root);
    }

    // ── Lane B: arch parameter ──────────────────────────────────────────

    #[test]
    fn is_manifest_fetch_url_accepts_the_arch_param() {
        for url in [
            format!("{}?v=2.0.41&p=macos&a=arm64", CHANNEL_MANIFEST_URL),
            format!("{}?a=x64&p=windows&v=2.0.41", CHANNEL_MANIFEST_URL),
            format!("{}?v=2.0.41&a=arm64&p=linux", CHANNEL_MANIFEST_URL),
        ] {
            assert!(is_manifest_fetch_url(&url), "{url}");
        }
        for url in [
            format!("{}?v=2.0.41&p=macos&a=arm32", CHANNEL_MANIFEST_URL),
            format!("{}?v=2.0.41&p=macos&a=arm64&a=x64", CHANNEL_MANIFEST_URL),
            format!("{}?v=2.0.41&p=macos&a=", CHANNEL_MANIFEST_URL),
            // The arch param never substitutes for the required pair.
            format!("{}?v=2.0.41&a=arm64", CHANNEL_MANIFEST_URL),
            format!("{}?v=2.0.41&p=macos&a=arm64&x=1", CHANNEL_MANIFEST_URL),
        ] {
            assert!(!is_manifest_fetch_url(&url), "{url}");
        }
    }

    // Lane B: a per-arch manifest resolves only the client's own arch —
    // never the legacy zip (which may be built for the other processor,
    // the #108 bricking shape) and never the other arch's entry. A
    // manifest with NO per-arch block falls back to the legacy asset
    // for every arch, which is what shipped clients do today.
    #[test]
    fn parse_for_arch_selects_only_the_clients_arch() {
        let sha_a = "a".repeat(64);
        let sha_x = "b".repeat(64);
        let sha_l = "c".repeat(64);
        let text = format!(
            r#"{{"version":"2.0.41","update":{{"url":"https://titer.smitpatel.net/downloads/Titer-2.0.41.zip","sha256":"{sha_l}","size":3}},"updateByArch":{{"arm64":{{"url":"https://titer.smitpatel.net/downloads/Titer-2.0.41-arm64.zip","sha256":"{sha_a}","size":1}},"x64":{{"url":"https://titer.smitpatel.net/downloads/Titer-2.0.41-x64.zip","sha256":"{sha_x}","size":2}}}}}}"#
        );
        let arm = parse_channel_manifest_for_arch(&text, "arm64").unwrap();
        assert_eq!(arm.url, "https://titer.smitpatel.net/downloads/Titer-2.0.41-arm64.zip");
        assert_eq!(arm.size, 1);
        assert_eq!(arm.arch_label, "arm64");
        let intel = parse_channel_manifest_for_arch(&text, "x64").unwrap();
        assert_eq!(intel.url, "https://titer.smitpatel.net/downloads/Titer-2.0.41-x64.zip");
        assert_eq!(intel.arch_label, "x64");
        // Unknown client arch against a per-arch manifest: refuse, never guess.
        assert!(parse_channel_manifest_for_arch(&text, "unknown").is_err());
        // Per-arch manifest missing this client's entry: refuse — the
        // legacy zip in the same manifest must NOT be substituted.
        let arm_only = format!(
            r#"{{"version":"2.0.41","update":{{"url":"https://titer.smitpatel.net/downloads/Titer-2.0.41.zip","sha256":"{sha_l}","size":3}},"updateByArch":{{"arm64":{{"url":"https://titer.smitpatel.net/downloads/Titer-2.0.41-arm64.zip","sha256":"{sha_a}","size":1}}}}}}"#
        );
        let err = parse_channel_manifest_for_arch(&arm_only, "x64").unwrap_err();
        assert!(err.contains("architecture"), "{err}");
        // Legacy-only manifest: every arch gets the legacy asset.
        let legacy = format!(
            r#"{{"version":"2.0.41","update":{{"url":"https://titer.smitpatel.net/downloads/Titer-2.0.41.zip","sha256":"{sha_l}","size":3}}}}"#
        );
        for arch in ["arm64", "x64", "unknown"] {
            let parsed = parse_channel_manifest_for_arch(&legacy, arch).unwrap();
            assert_eq!(parsed.arch_label, "legacy", "{arch}");
            assert_eq!(parsed.size, 3, "{arch}");
        }
        // Neither block: refused, as before.
        assert!(parse_channel_manifest_for_arch(r#"{"version":"2.0.41"}"#, "arm64").is_err());
    }

    // Lane B backward compatibility, old-client direction: the shipped
    // (pre-Lane B) parser shape — version + update{url,sha256,size} —
    // reads a new-schema manifest (per-arch block + signatures) and
    // yields the same legacy asset it always did. Serde's unknown-field
    // tolerance is the mechanism; this pins it so a future
    // `deny_unknown_fields` or required-field change trips here first.
    #[test]
    fn shipped_parser_shape_reads_a_lane_b_manifest() {
        #[allow(dead_code)]
        #[derive(serde::Deserialize)]
        struct OldAsset {
            url: String,
            sha256: String,
            size: u64,
        }
        #[derive(serde::Deserialize)]
        struct OldDoc {
            version: String,
            update: Option<OldAsset>,
        }
        let sha = "a".repeat(64);
        let text = format!(
            r#"{{"version":"2.0.41","update":{{"url":"https://titer.smitpatel.net/downloads/Titer-2.0.41.zip","sha256":"{sha}","size":7,"signature":"AAAA"}},"updateByArch":{{"arm64":{{"url":"https://titer.smitpatel.net/downloads/Titer-2.0.41-arm64.zip","sha256":"{sha}","size":8}}}}}}"#
        );
        let doc: OldDoc = serde_json::from_str(&text).unwrap();
        assert_eq!(doc.version, "2.0.41");
        let asset = doc.update.expect("legacy asset still resolves for shipped clients");
        assert_eq!(asset.url, "https://titer.smitpatel.net/downloads/Titer-2.0.41.zip");
        assert_eq!(asset.size, 7);
    }

    // ── Lane B: publisher signature ─────────────────────────────────────
    //
    // TEST-ONLY keypair (generated for these pins; the private key was
    // discarded and signs nothing real). The public key + signature
    // below are the shared vectors with tests/plane6/updater-hardening.ts:
    // both implementations must verify the same bytes.

    const TEST_PUBKEY_B64: &str = "ENwNg4u4my2FEW1QbOpqBEyn30/8bVFEfi3ljSGWehU=";
    const TEST_ARM64_SIGNATURE_B64: &str =
        "8XojJDlXwlZZT3SE713a36CX+JzY61XYyTMZif2/Cleyqvmh//0E34c3FMlS93Ol8nXBwrKs7fM3NHWLssQJCQ==";
    const TEST_ARM64_PAYLOAD: &str = "TiterUpdate1\n2.0.41\narm64\nhttps://titer.smitpatel.net/downloads/Titer-2.0.41-arm64.zip\naaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n137190059";

    #[test]
    fn canonical_payload_matches_the_shared_test_vector() {
        let parsed = ParsedChannelAsset {
            version: "2.0.41".to_string(),
            url: "https://titer.smitpatel.net/downloads/Titer-2.0.41-arm64.zip".to_string(),
            sha256: "A".repeat(64), // uppercase in the wild; payload lower-cases
            size: 137190059,
            signature: None,
            arch_label: "arm64".to_string(),
        };
        assert_eq!(canonical_asset_payload(&parsed), TEST_ARM64_PAYLOAD);
    }

    #[test]
    fn verify_asset_signature_matrix() {
        // Signed-ok.
        assert!(verify_asset_signature(
            TEST_PUBKEY_B64,
            false,
            Some(TEST_ARM64_SIGNATURE_B64),
            TEST_ARM64_PAYLOAD
        )
        .is_ok());
        // Signed-bad: one flipped payload byte refuses.
        let tampered = TEST_ARM64_PAYLOAD.replace("137190059", "137190058");
        let err = verify_asset_signature(TEST_PUBKEY_B64, false, Some(TEST_ARM64_SIGNATURE_B64), &tampered)
            .unwrap_err();
        assert!(err.contains("doesn't verify"), "{err}");
        // Signed but NO production key configured: fail loud, never skip.
        let err = verify_asset_signature("", false, Some(TEST_ARM64_SIGNATURE_B64), TEST_ARM64_PAYLOAD)
            .unwrap_err();
        assert!(err.contains("no publisher key"), "{err}");
        // Absent signature: compat window accepts, required refuses.
        assert!(verify_asset_signature(TEST_PUBKEY_B64, false, None, TEST_ARM64_PAYLOAD).is_ok());
        assert!(verify_asset_signature("", false, None, TEST_ARM64_PAYLOAD).is_ok());
        let err = verify_asset_signature(TEST_PUBKEY_B64, true, None, TEST_ARM64_PAYLOAD).unwrap_err();
        assert!(err.contains("no publisher signature"), "{err}");
        // Malformed signature bytes / malformed configured key: refuse.
        let err = verify_asset_signature(TEST_PUBKEY_B64, false, Some("AA=="), TEST_ARM64_PAYLOAD).unwrap_err();
        assert!(err.contains("malformed"), "{err}");
        let err = verify_asset_signature("AA==", false, Some(TEST_ARM64_SIGNATURE_B64), TEST_ARM64_PAYLOAD)
            .unwrap_err();
        assert!(err.contains("configured publisher public key is malformed"), "{err}");
        // The production constants as shipped today: unsigned legacy
        // manifests proceed (compat), signed ones fail loud.
        assert!(verify_asset_signature(
            PUBLISHER_PUBLIC_KEY_B64,
            REQUIRE_MANIFEST_SIGNATURE,
            None,
            TEST_ARM64_PAYLOAD
        )
        .is_ok());
        assert!(verify_asset_signature(
            PUBLISHER_PUBLIC_KEY_B64,
            REQUIRE_MANIFEST_SIGNATURE,
            Some(TEST_ARM64_SIGNATURE_B64),
            TEST_ARM64_PAYLOAD
        )
        .is_err());
    }

    // ── Lane B: clean-launch probation + rollback ───────────────────────

    #[test]
    fn pending_state_lifecycle_over_a_temp_bundle() {
        let root = std::env::temp_dir().join(format!("titer-laneb-pending-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let bundle = root.join("Titer.app");
        std::fs::create_dir_all(&bundle).unwrap();
        // No pending marker: nothing counts, nothing is written.
        assert_eq!(note_pending_launch(&bundle), 0);
        assert!(!crash_counter_path(&bundle).exists());
        let clean = read_pending_state(&bundle);
        assert!(!clean.pending && !clean.backup_present && clean.version.is_none());
        // A swap landed: backup + pending marker naming the version.
        let backup = backup_bundle_path(&bundle);
        std::fs::create_dir_all(&backup).unwrap();
        std::fs::write(backup.join("OLD"), b"old").unwrap();
        std::fs::write(pending_marker_path(&bundle), "2.0.41\n").unwrap();
        let state = read_pending_state(&bundle);
        assert!(state.pending && state.backup_present);
        assert_eq!(state.version.as_deref(), Some("2.0.41"));
        assert_eq!(state.crashes, 0);
        // Two launches die before confirming: the counter climbs.
        assert_eq!(note_pending_launch(&bundle), 1);
        assert_eq!(note_pending_launch(&bundle), 2);
        assert_eq!(read_pending_state(&bundle).crashes, 2);
        // Clean-launch confirmation ends probation: backup and markers go.
        mark_clean_launch_at(&bundle).unwrap();
        assert!(!backup.exists(), "confirmed clean launch deletes the backup");
        assert!(!pending_marker_path(&bundle).exists());
        assert!(!crash_counter_path(&bundle).exists());
        // Idempotent: a second window confirming is a no-op success.
        mark_clean_launch_at(&bundle).unwrap();
        // Discard removes ONLY the markers, never a backup that exists.
        std::fs::create_dir_all(&backup).unwrap();
        std::fs::write(backup.join("OLD"), b"old").unwrap();
        std::fs::write(pending_marker_path(&bundle), "2.0.42").unwrap();
        std::fs::write(crash_counter_path(&bundle), "7").unwrap();
        discard_pending_markers(&bundle).unwrap();
        assert!(backup.exists(), "discard must never delete the backup bundle");
        assert!(!pending_marker_path(&bundle).exists());
        assert!(!crash_counter_path(&bundle).exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn rollback_helper_script_shape_restores_then_opens() {
        let stage = Path::new("/tmp/titer-rollback-abcdefghijklmnop");
        let bundle = Path::new("/Applications/Titer.app");
        let script = rollback_helper_script(777, stage, bundle);
        assert!(
            script.contains("while kill -0 777 2>/dev/null; do sleep 1; done"),
            "{script}"
        );
        let aside_at = script.find("mv \"$OLD\" \"$REJECTED\"").unwrap();
        // Cancelled-quit check (Lane B review): after the PID exits
        // and before the bundle is touched, a missing still-wanted
        // marker (the quit was cancelled and the claim disarmed)
        // cleans the stage and exits without restoring anything.
        let marker_check = "if [ ! -f \"/tmp/titer-rollback-abcdefghijklmnop/still-wanted\" ]; then rm -rf \"/tmp/titer-rollback-abcdefghijklmnop\"; exit 0; fi";
        assert!(script.contains(marker_check), "{script}");
        let wait_at = script.find("while kill -0 777").unwrap();
        let marker_at = script.find(marker_check).unwrap();
        assert!(wait_at < marker_at && marker_at < aside_at, "{script}");
        let restore_at = script.find("mv \"$BACKUP\" \"$OLD\"").unwrap();
        let markers_at = script.find("rm -f \"/Applications/Titer.app.titer-update-pending\"").unwrap();
        let open_at = script.find("open \"$OLD\"").unwrap();
        assert!(aside_at < restore_at && restore_at < markers_at && markers_at < open_at, "{script}");
        // A failed move-in puts the rejected bundle back before exiting.
        assert!(
            script.contains("mv \"$REJECTED\" \"$OLD\" 2>/dev/null || true; exit 1"),
            "{script}"
        );
    }

    // Behavioral rollback: the real helper script against fake bundles —
    // a crash-looping new bundle is set aside, the backup goes back in,
    // the markers clear, and the restored app is opened. A missing
    // backup at script level restores the current bundle untouched.
    #[cfg(unix)]
    fn rollback_fixture(name: &str, backup_present: bool) -> (PathBuf, PathBuf, PathBuf, PathBuf) {
        use std::os::unix::fs::PermissionsExt;
        let root = std::env::temp_dir().join(format!("titer-laneb-rollback-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let bundle = root.join("Titer.app");
        std::fs::create_dir_all(&bundle).unwrap();
        std::fs::write(bundle.join("NEW"), b"new").unwrap();
        if backup_present {
            let backup = backup_bundle_path(&bundle);
            std::fs::create_dir_all(&backup).unwrap();
            std::fs::write(backup.join("OLD"), b"old").unwrap();
        }
        std::fs::write(pending_marker_path(&bundle), "9.9.9").unwrap();
        std::fs::write(crash_counter_path(&bundle), "3").unwrap();
        let stage = root.join("stage");
        std::fs::create_dir_all(&stage).unwrap();
        // The armed claim's still-wanted marker: production writes it
        // when the rollback helper is armed, before spawning it.
        std::fs::write(armed_marker_path(&stage), b"").unwrap();
        let bin = root.join("bin");
        std::fs::create_dir_all(&bin).unwrap();
        let open_log = root.join("open.log");
        let open_stub = bin.join("open");
        std::fs::write(&open_stub, format!("#!/bin/sh\necho \"$@\" >> {}\n", sh_quote(&open_log))).unwrap();
        std::fs::set_permissions(&open_stub, std::fs::Permissions::from_mode(0o755)).unwrap();
        (root, bundle, stage, bin)
    }

    #[cfg(unix)]
    fn run_rollback_script(root: &Path, stage: &Path, bundle: &Path, bin: &Path, pid: u32) -> std::process::Child {
        let script_path = root.join("rollback.sh");
        std::fs::write(&script_path, rollback_helper_script(pid, stage, bundle)).unwrap();
        std::process::Command::new("/bin/sh")
            .arg(&script_path)
            .env("PATH", format!("{}:/usr/bin:/bin", bin.display()))
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn()
            .unwrap()
    }

    // Lane B review: a rollback whose quit was cancelled (the
    // still-wanted marker removed by `cancel_quit`'s disarm) no-ops
    // when the process eventually exits — bundle untouched, backup
    // kept, stage cleaned, nothing relaunched. Pre-fix FAIL: the
    // script had no marker check, so a later unrelated quit restored
    // the old bundle unprompted.
    #[cfg(unix)]
    #[test]
    fn rollback_helper_disarmed_by_a_cancelled_quit_leaves_the_bundle() {
        let (root, bundle, stage, bin) = rollback_fixture("cancelled-quit", true);
        std::fs::remove_file(armed_marker_path(&stage)).unwrap();
        let mut helper = run_rollback_script(&root, &stage, &bundle, &bin, dead_pid());
        let status = wait_child(&mut helper, 10).expect("disarmed rollback helper exits");
        assert!(status.success(), "{status}");
        assert!(bundle.join("NEW").is_file(), "current bundle untouched by a disarmed rollback");
        assert!(
            backup_bundle_path(&bundle).is_dir(),
            "backup kept for a later, deliberate rollback"
        );
        assert!(!root.join("open.log").exists(), "disarmed helper must not relaunch");
        assert!(!stage.exists(), "rollback stage cleaned");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[cfg(unix)]
    #[test]
    fn rollback_helper_restores_the_backup_bundle() {
        let (root, bundle, stage, bin) = rollback_fixture("restore", true);
        let mut helper = run_rollback_script(&root, &stage, &bundle, &bin, dead_pid());
        let status = wait_child(&mut helper, 10).expect("rollback helper exits");
        assert!(status.success(), "{status}");
        assert!(bundle.join("OLD").is_file(), "previous bundle restored in place");
        assert!(!bundle.join("NEW").exists(), "crashing bundle set aside, not left running");
        let rejected = PathBuf::from(format!("{}.titer-update-rejected", bundle.display()));
        assert!(!rejected.exists(), "rejected bundle cleaned after a good rollback");
        assert!(!pending_marker_path(&bundle).exists(), "markers cleared by the rollback");
        assert!(!crash_counter_path(&bundle).exists());
        assert!(!backup_bundle_path(&bundle).exists(), "backup consumed by the restore");
        let opened = std::fs::read_to_string(root.join("open.log")).expect("restored app reopened");
        assert!(opened.contains("Titer.app"), "{opened}");
        assert!(!stage.exists(), "rollback stage cleaned");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[cfg(unix)]
    #[test]
    fn rollback_helper_without_a_backup_leaves_the_current_bundle() {
        let (root, bundle, stage, bin) = rollback_fixture("no-backup", false);
        let mut helper = run_rollback_script(&root, &stage, &bundle, &bin, dead_pid());
        let status = wait_child(&mut helper, 10).expect("rollback helper exits");
        assert!(!status.success(), "a backup-less rollback must fail loud: {status}");
        assert!(bundle.join("NEW").is_file(), "current bundle restored after the failed move-in");
        assert!(!root.join("open.log").exists(), "a failed rollback must not relaunch");
        let _ = std::fs::remove_dir_all(&root);
    }

    // Lane B review: ONE armed claim for apply and rollback, in
    // either order. A claimed rollback refuses a following apply and
    // a second rollback; releasing frees the slot for apply again.
    // Pre-fix FAIL: rollback only checked the slot, never claimed it,
    // so apply-after-rollback armed a second helper on the same quit.
    #[test]
    fn rollback_claim_refuses_apply_and_second_rollback() {
        let _armed_guard = armed_state_test_guard();
        disarm_armed_update();
        let dir =
            std::env::temp_dir().join(format!("titer-laneb-rbclaim-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let marker = dir.join("still-wanted");
        std::fs::write(&marker, b"").unwrap();
        claim_armed_rollback(marker.clone(), dir.join("rollback-stage"))
            .expect("rollback claims the slot");
        let err = claim_armed_update(dir.join("apply-still-wanted"), dir.join("apply-download"))
            .expect_err("apply must refuse while a rollback is claimed");
        // Sweep 135: the claim's helper has not started, so the
        // refusal is the staging wording, never under-way.
        assert!(err.contains("rollback is already staging"), "{err}");
        assert!(!err.contains("already under way"), "{err}");
        let err = claim_armed_rollback(
            dir.join("other-still-wanted"),
            dir.join("other-stage"),
        )
        .expect_err("a second rollback must refuse while one is claimed");
        assert!(err.contains("rollback is already staging"), "{err}");
        assert!(!err.contains("already under way"), "{err}");
        release_armed_update(&marker);
        claim_armed_update(marker.clone(), dir.join("apply-download"))
            .expect("apply claims the freed slot");
        disarm_armed_update();
        claim_armed_rollback(marker.clone(), dir.join("rollback-stage"))
            .expect("rollback claims the freed slot");
        disarm_armed_update();
        let _ = std::fs::remove_dir_all(&dir);
    }

    // Sweep 134: a translated x86_64 build on Apple Silicon selects
    // the arm64 asset (the pre-Lane B host_cpu_type behaviour the
    // compile-time label dropped).
    #[test]
    fn arch_label_for_maps_translated_x86_64_to_arm64() {
        assert_eq!(arch_label_for("aarch64", false), "arm64");
        assert_eq!(arch_label_for("x86_64", true), "arm64");
        assert_eq!(arch_label_for("x86_64", false), "x64");
        assert_eq!(arch_label_for("riscv64", true), "unknown");
    }

    // Sweep 134: the early-apply refusal words a rollback claim as a
    // rollback, never as a staged update a quit would install.
    #[test]
    fn armed_claim_refusal_words_rollback_as_rollback() {
        let err = armed_claim_refusal(true, true);
        assert!(err.contains("rollback is already under way"), "{err}");
        assert!(!err.contains("already staged"), "{err}");
        assert!(armed_claim_refusal(true, false).contains("already staged"));
        assert!(armed_claim_refusal(false, false).contains("already staging"));
        // Sweep 135: a rollback claim whose helper has not started is
        // staging (keep Titer open), never under way (quit installs).
        let staging = armed_claim_refusal(false, true);
        assert!(staging.contains("rollback is already staging"), "{staging}");
        assert!(staging.contains("keep Titer open"), "{staging}");
        assert!(!staging.contains("already under way"), "{staging}");
    }

    // Sweep 134: marker removal failures propagate; already-gone is Ok.
    #[test]
    fn remove_marker_propagates_failures_and_tolerates_missing() {
        let root = std::env::temp_dir().join(format!("titer-s134-marker-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        assert!(remove_marker(&root.join("missing")).is_ok());
        // A directory where the marker file belongs cannot be removed
        // as a file — that failure must surface, not read as success.
        let dir_marker = root.join("pending");
        std::fs::create_dir_all(&dir_marker).unwrap();
        assert!(remove_marker(&dir_marker).is_err());
        let _ = std::fs::remove_dir_all(&root);
    }

    // Sweep 135: a pending marker that exists as a directory must
    // reach the loud removal — the old is_file early return read it
    // as no marker, silently keeping the backup and the probation.
    // The backup is retained when the removal fails; a missing
    // marker stays the idempotent Ok no-op.
    #[test]
    fn mark_clean_launch_directory_marker_is_loud_and_keeps_backup() {
        let root = std::env::temp_dir().join(format!("titer-s135-marker-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let bundle = root.join("Titer.app");
        std::fs::create_dir_all(&bundle).unwrap();
        // Missing marker: Ok no-op, backup untouched either way.
        let backup = backup_bundle_path(&bundle);
        std::fs::create_dir_all(&backup).unwrap();
        std::fs::write(backup.join("OLD"), b"old").unwrap();
        mark_clean_launch_at(&bundle).expect("missing marker is a no-op");
        assert!(backup.exists(), "no marker, no confirmation, backup kept");
        // Directory marker: loud Err, backup retained.
        std::fs::create_dir_all(pending_marker_path(&bundle)).unwrap();
        assert!(
            mark_clean_launch_at(&bundle).is_err(),
            "a directory pending marker must not read as confirmed"
        );
        assert!(backup.join("OLD").is_file(), "backup retained on marker failure");
        let _ = std::fs::remove_dir_all(&root);
    }

    // Lane B: a rollback must not arm while a swap helper is already
    // waiting on this PID — two helpers would race the bundle renames
    // on quit. (macOS-only entry point; the guard runs before bundle
    // resolution so it is testable anywhere, like the armed claim.)
    #[cfg(target_os = "macos")]
    #[test]
    fn rollback_refuses_while_a_swap_is_armed() {
        let _armed_guard = armed_state_test_guard();
        disarm_armed_update();
        let dir = std::env::temp_dir().join(format!("titer-laneb-armed-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let marker = dir.join("still-wanted");
        std::fs::write(&marker, b"").unwrap();
        claim_armed_update(marker, dir.join("rollback-download")).expect("stage a swap helper");
        let err = rollback_update_sync().expect_err("rollback must refuse while a swap is armed");
        // Sweep 136: the claim's helper has not started, so the
        // refusal is the staging wording, never "already staged".
        assert!(err.contains("already staging"), "{err}");
        assert!(!err.contains("already staged"), "{err}");
        disarm_armed_update();
        let _ = std::fs::remove_dir_all(&dir);
    }

    // Sweep 136: a rollback refused by a still-staging update is
    // worded "already staging" (keep Titer open), never "already
    // staged… let it install" — quitting then kills staging before
    // the helper spawns. Once the helper has started, the staged
    // wording is the true one.
    #[test]
    fn rollback_refusal_words_staging_update_as_staging() {
        let _armed_guard = armed_state_test_guard();
        disarm_armed_update();
        let dir =
            std::env::temp_dir().join(format!("titer-s136-rb-staging-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let marker = dir.join("still-wanted");
        std::fs::write(&marker, b"").unwrap();
        claim_armed_update(marker.clone(), dir.join("apply-download"))
            .expect("update claims the slot before staging");
        let err = claim_armed_rollback(dir.join("rb-still-wanted"), dir.join("rb-stage"))
            .expect_err("rollback must refuse while an update is staging");
        assert!(err.contains("already staging"), "{err}");
        assert!(!err.contains("already staged"), "{err}");
        if let Some(a) = armed_update_lock().as_mut() {
            a.helper_started = true;
        }
        let err = claim_armed_rollback(dir.join("rb-still-wanted"), dir.join("rb-stage"))
            .expect_err("rollback must refuse while an update is staged");
        assert!(err.contains("already staged"), "{err}");
        disarm_armed_update();
        let _ = std::fs::remove_dir_all(&dir);
    }
}
