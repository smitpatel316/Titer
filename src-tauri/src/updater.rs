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
fn update_check_url() -> String {
    let platform = if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(target_os = "windows") {
        "windows"
    } else {
        "linux"
    };
    format!(
        "{}?v={}&p={}",
        CHANNEL_MANIFEST_URL,
        env!("CARGO_PKG_VERSION"),
        platform
    )
}

/// True only for a semver-shaped version: a digits-and-dots core with an
/// optional `-prerelease` (the repo ships `2.0.2-rc.1`-style versions)
/// and an optional `+build` suffix (legal semver, and part of the Cargo
/// version string `update_check_url` sends), nothing else — no separator
/// that could smuggle a second parameter into the query string.
fn is_semver_shape(version: &str) -> bool {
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
    !core.is_empty()
        && core
            .split('.')
            .all(|segment| !segment.is_empty() && segment.bytes().all(|b| b.is_ascii_digit()))
        && pre.is_none_or(|pre| {
            !pre.is_empty()
                && pre
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
        })
        && build.is_none_or(|build| {
            !build.is_empty()
                && build
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
        })
}

/// True only for the channel manifest URL, bare or with the telemetry
/// query the updater itself builds: exactly `v=<semver>` and
/// `p=<macos|windows|linux>`, in either order, nothing else. The bare
/// URL stays accepted (old callers, and the graceful path if the page
/// ever passes it) — the worker counts a param-less fetch into the
/// aggregate bucket. The version and platform are coarse public facts
/// about the app binary, not the user — but a compromised page could
/// still lie about them, so they are validated for shape only and never
/// trusted for anything but counting.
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
    for pair in query.split('&') {
        let Some((key, value)) = pair.split_once('=') else {
            return false;
        };
        match key {
            "v" if version.is_none() => version = Some(value),
            "p" if platform.is_none() => platform = Some(value),
            _ => return false,
        }
    }
    let Some(version) = version else {
        return false;
    };
    let Some(platform) = platform else {
        return false;
    };
    is_semver_shape(version) && matches!(platform, "macos" | "windows" | "linux")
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
/// it. Parsed with serde_json (already a direct dependency) — no new
/// crates.
#[derive(serde::Deserialize)]
struct ChannelUpdateAsset {
    url: String,
    sha256: String,
    size: u64,
}

#[derive(serde::Deserialize)]
struct ChannelManifestDoc {
    version: String,
    update: Option<ChannelUpdateAsset>,
    // Per-arch installable assets (Dec 16 2026 update-path audit): the
    // single `update` zip is built for one processor, and the arch
    // guard (lane L5) rightly refuses it on the other — so with only
    // `update`, one Mac arch can never update in place. When the
    // channel names the per-arch assets, each Mac downloads its own
    // build; `update` stays the fallback for older manifests (and the
    // only field older clients read). Additive: old clients ignore
    // these fields entirely.
    #[serde(rename = "updateArm64")]
    update_arm64: Option<ChannelUpdateAsset>,
    #[serde(rename = "updateX64")]
    update_x64: Option<ChannelUpdateAsset>,
}

/// The manifest's promised version + installable asset, validated: the
/// asset must be present, its URL must be the channel host over https,
/// its sha256 must be 64 hex digits, and its size must be positive.
/// Pure, so the tests can drive it without network.
fn parse_channel_manifest(text: &str) -> Result<(String, String, String, u64), String> {
    parse_channel_manifest_for_host(text, host_cpu_type())
}

/// `parse_channel_manifest` with the host CPU explicit, so the tests
/// can drive both Mac archs: an Apple Silicon host (including an
/// x86_64 build running translated — `host_cpu_type` already maps
/// that to arm64) takes `updateArm64`, an Intel host takes
/// `updateX64`, and either falls back to the single `update` asset
/// when the channel names no per-arch asset for it.
fn parse_channel_manifest_for_host(
    text: &str,
    host: u32,
) -> Result<(String, String, String, u64), String> {
    let doc: ChannelManifestDoc =
        serde_json::from_str(text).map_err(|e| format!("channel manifest isn't JSON: {e}"))?;
    let per_arch = match host {
        0x0100_000c => doc.update_arm64,
        0x0100_0007 => doc.update_x64,
        _ => None,
    };
    let asset = per_arch
        .or(doc.update)
        .ok_or("channel manifest names no installable update")?;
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
    let version = doc
        .version
        .strip_prefix('v')
        .or_else(|| doc.version.strip_prefix('V'))
        .unwrap_or(&doc.version)
        .to_string();
    if !is_semver_shape(&version) {
        return Err("channel manifest's version is malformed".to_string());
    }
    Ok((version, asset.url, asset.sha256, asset.size))
}

/// Fetches the channel manifest and returns its promised version +
/// installable asset. The download/apply commands resolve the artifact
/// through this — never through caller-supplied values — so a compromised
/// or malicious webview cannot point the updater at an arbitrary host or
/// a hash of its own choosing.
fn channel_update_asset() -> Result<(String, String, String, u64), String> {
    let text = fetch_channel_manifest_sync(update_check_url())?;
    parse_channel_manifest(&text)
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
}

static ARMED_UPDATE: std::sync::Mutex<Option<ArmedUpdate>> = std::sync::Mutex::new(None);

fn armed_update_lock() -> std::sync::MutexGuard<'static, Option<ArmedUpdate>> {
    ARMED_UPDATE.lock().unwrap_or_else(|e| e.into_inner())
}

/// True while a swap helper is armed and waiting on this process.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn update_already_armed() -> bool {
    armed_update_lock().is_some()
}

/// Whether the held claim's helper has actually started: `Some(true)`
/// staged (quit installs it), `Some(false)` still staging (quit would
/// kill extraction before any helper spawns — Low#158), `None` free.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn armed_helper_started() -> Option<bool> {
    armed_update_lock().as_ref().map(|a| a.helper_started)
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
    let mut armed = armed_update_lock();
    if let Some(existing) = armed.as_ref() {
        return Err(armed_refusal(existing.helper_started));
    }
    *armed = Some(ArmedUpdate {
        marker,
        download_dir,
        helper_started: false,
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
                eprintln!("titer: couldn't disarm the update helper ({marker:?}): {e}");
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
/// Compiled on every platform (dead off macOS) so the script's tests
/// run on every gate, not just the Mac's.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn swap_helper_script(pid: u32, stage: &Path, download_dir: &Path, bundle: &Path, new_bundle: &Path) -> String {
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
         rm -rf \"$BACKUP\"\n\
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
    if update_already_armed() {
        // Low#158: worded by helper state — still-staging applies must
        // not talk the frontend into quitting before the helper spawns.
        return Err(armed_refusal(armed_helper_started().unwrap_or(false)));
    }
    let asset = Path::new(&path);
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
    let _in_flight = register_in_flight_download(download_dir);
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
            let script = swap_helper_script(std::process::id(), &stage, download_dir, &bundle, &new_bundle);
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
        assert_eq!(
            url,
            format!(
                "{}?v={}&p={}",
                CHANNEL_MANIFEST_URL,
                env!("CARGO_PKG_VERSION"),
                if cfg!(target_os = "macos") {
                    "macos"
                } else if cfg!(target_os = "windows") {
                    "windows"
                } else {
                    "linux"
                }
            )
        );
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
        let script = swap_helper_script(12345, stage, download_dir, bundle, &new_bundle);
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
        // stage), and after the swap and the relaunch — five removals,
        // none reachable while the app is still running. A slow quit
        // reaches none of them early: it waits, marker in place.
        assert_eq!(script.matches("exit 0").count(), 1, "{script}");
        assert_eq!(
            script
                .matches("rm -rf \"/tmp/titer-update-2.0.32-abcdefghijklmnop\"")
                .count(),
            5,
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
            5,
            "{script}"
        );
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
        let script = swap_helper_script(12345, stage, download_dir, bundle, &new_bundle);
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
    #[test]
    fn armed_update_refuses_a_second_claim_until_disarmed() {
        // Serialised with any other armed-state test via the state
        // itself: start from a clean slate whatever ran before.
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
        let script = swap_helper_script(12345, stage, stage, bundle, &new_bundle);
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
        let script = swap_helper_script(pid, &fx.stage, &fx.download_dir, &fx.bundle, &new_bundle);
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
        assert!(!backup_path(&fx.bundle).exists(), "backup removed after a good swap");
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
}
