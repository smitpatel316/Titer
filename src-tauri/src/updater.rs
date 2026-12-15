//! In-app auto-update: download + verify + apply + relaunch (v2, item 77).
//!
//! The check itself lives in the frontend (`src/updates.ts`, `src/lib/channel.ts`);
//! this module owns what a web page cannot do: fetch the asset, check it,
//! swap the app bundle in, and relaunch. No new crates, so `Cargo.lock` is
//! untouched: downloads go through `curl`, hashes through the system's
//! `shasum`/`sha256sum`, unzipping through `ditto` (macOS).
//!
//! The apply path is macOS-only: the release artifact is a ditto zip of
//! `Titer.app` (`Titer-<version>.zip`, published next to the DMG), and the
//! bundle swap is a rename the running app cannot do to itself. Linux has
//! no shipped artifact yet, so its updater stops at the manual download.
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
}

/// The manifest's promised version + installable asset, validated: the
/// asset must be present, its URL must be the channel host over https,
/// its sha256 must be 64 hex digits, and its size must be positive.
/// Pure, so the tests can drive it without network.
fn parse_channel_manifest(text: &str) -> Result<(String, String, String, u64), String> {
    let doc: ChannelManifestDoc =
        serde_json::from_str(text).map_err(|e| format!("channel manifest isn't JSON: {e}"))?;
    let asset = doc.update.ok_or("channel manifest names no installable update")?;
    if !is_channel_host_url(&asset.url) {
        return Err("channel manifest points the updater off the channel host".to_string());
    }
    if !is_sha256_hex(&asset.sha256) {
        return Err("channel manifest's update sha256 is malformed".to_string());
    }
    if asset.size == 0 {
        return Err("channel manifest's update size is zero".to_string());
    }
    Ok((doc.version, asset.url, asset.sha256, asset.size))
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
fn download_update_sync() -> Result<String, String> {
    // In-place updates are macOS-only: the channel's asset is a macOS
    // .app.zip and apply_update is a stub off macOS, so there is nothing
    // a download could install. Refuse before touching the network, so
    // a caller that skips the frontend's platform check can never start
    // a ~137 MB macOS download on Linux (BUG-REPORT #121).
    if !cfg!(target_os = "macos") {
        return Err("in-place updates are macOS-only; download the release instead".to_string());
    }
    let (_version, url, sha256, size) = channel_update_asset()?;
    let dir = staging_dir("download");
    std::fs::create_dir_all(&dir).map_err(|e| format!("couldn't make {dir:?}: {e}"))?;
    let file = dir.join("Titer-update.zip");
    let outcome = (|| -> Result<String, String> {
        let _ = std::fs::remove_file(&file);
        let file_str = file.to_str().ok_or("temp path isn't UTF-8")?;
        run(
            "curl",
            &[
                "-fsSL",
                "--proto",
                "=https",
                "--proto-redir",
                "=https",
                "--max-time",
                "900",
                "-o",
                file_str,
                url.as_str(),
            ],
        )?;
        verify_downloaded_asset(file_str, size, &sha256)?;
        Ok(file.to_string_lossy().into_owned())
    })();
    if outcome.is_err() {
        // A failed download leaves nothing behind: the staging dir holds
        // the ~137 MB partial zip, and every failed attempt would leak
        // another one. Best-effort — the download error is what matters.
        let _ = std::fs::remove_dir_all(&dir);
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
static ARMED_UPDATE: std::sync::Mutex<Option<PathBuf>> = std::sync::Mutex::new(None);

fn armed_update_lock() -> std::sync::MutexGuard<'static, Option<PathBuf>> {
    ARMED_UPDATE.lock().unwrap_or_else(|e| e.into_inner())
}

/// True while a swap helper is armed and waiting on this process.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn update_already_armed() -> bool {
    armed_update_lock().is_some()
}

/// Claims the armed slot for `marker`, or refuses when a helper is
/// already armed. The claim is taken before the helper is spawned, so
/// two racing applies cannot both arm a helper: the loser is refused
/// here and stages nothing.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn claim_armed_update(marker: PathBuf) -> Result<(), String> {
    let mut armed = armed_update_lock();
    if armed.is_some() {
        return Err(
            "an update is already staged and waiting for Titer to quit; quit to install it, or cancel the quit and check again"
                .to_string(),
        );
    }
    *armed = Some(marker);
    Ok(())
}

/// Releases the armed slot after a failed apply, but only the claim
/// that names `marker` — a failure must never disarm a helper another
/// apply armed in the meantime.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn release_armed_update(marker: &Path) {
    let mut armed = armed_update_lock();
    if armed.as_deref() == Some(marker) {
        *armed = None;
    }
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
    let armed = armed_update_lock();
    if armed.as_deref() != Some(marker) {
        return Err(
            "the update was called off while it was being staged; check for updates again to retry"
                .to_string(),
        );
    }
    std::fs::write(marker, b"").map_err(|e| format!("couldn't arm the update helper: {e}"))?;
    let outcome = start_helper();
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
    let marker = armed_update_lock().take();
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
/// which nothing did before — a successful download leaked it.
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
         if [ ! -f {marker} ]; then rm -rf {stage}; exit 0; fi\n\
         OLD={bundle}\n\
         BACKUP=\"$OLD.titer-update-backup\"\n\
         if [ ! -d \"$OLD\" ] && [ -d \"$BACKUP\" ]; then mv \"$BACKUP\" \"$OLD\"; exit 1; fi\n\
         rm -rf \"$BACKUP\"\n\
         mv \"$OLD\" \"$BACKUP\" || exit 1\n\
         if ! mv {new_bundle} \"$OLD\"; then rm -rf \"$OLD\"; mv \"$BACKUP\" \"$OLD\"; exit 1; fi\n\
         rm -rf \"$BACKUP\"\n\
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
        return Err(
            "an update is already staged and waiting for Titer to quit; quit to install it, or cancel the quit and check again"
                .to_string(),
        );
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
    // exit below cleans it. The helper script removes it again on its
    // success exit, covering a crash between arming and the clean here.
    let clean_download = || {
        let _ = std::fs::remove_dir_all(download_dir);
    };
    // The channel's word on this version: the manifest must promise this
    // version, and the file must hash to the manifest's sha256.
    let (manifest_version, _url, sha256, _size) =
        channel_update_asset().map_err(|e| { clean_download(); e })?;
    if manifest_version != version {
        clean_download();
        return Err(format!("channel manifest promises {manifest_version}, not {version}"));
    }
    let asset_str = asset.to_str().ok_or_else(|| { clean_download(); "asset path isn't UTF-8" })?;
    let actual_sha = sha256_file(asset_str).map_err(|e| { clean_download(); e })?;
    if !actual_sha.eq_ignore_ascii_case(&sha256) {
        clean_download();
        return Err("update asset's sha256 doesn't match the channel manifest".to_string());
    }
    let bundle = current_bundle().map_err(|e| { clean_download(); e })?;
    let parent = bundle.parent().ok_or_else(|| { clean_download(); "Titer isn't in a folder" })?.to_path_buf();
    // The swap needs to write beside the running bundle: prove it now, so
    // a read-only /Applications fails here, before anything is staged.
    let probe = parent.join(".titer-update-write-test");
    std::fs::write(&probe, b"").map_err(|e| { clean_download(); format!("can't write beside Titer ({parent:?}): {e}") })?;
    let _ = std::fs::remove_file(&probe);

    let stage = staging_dir(&version);
    let _ = std::fs::remove_dir_all(&stage);
    std::fs::create_dir_all(&stage).map_err(|e| { clean_download(); format!("couldn't make {stage:?}: {e}") })?;
    // Claim the armed slot before the helper exists (seq 692): a
    // racing apply that lost the claim stages nothing and spawns no
    // second helper. Released below if this apply fails; kept on
    // success until `cancel_quit` disarms it or the process exits.
    let marker = armed_marker_path(&stage);
    if let Err(e) = claim_armed_update(marker.clone()) {
        let _ = std::fs::remove_dir_all(&stage);
        clean_download();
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
        let _ = std::fs::remove_dir_all(&stage);
    }
    // Success needs the zip gone too: extraction is done and the
    // helper works from the stage dir, never the zip.
    clean_download();
    outcome
}

/// Linux has no shipped artifact yet, so there is nothing to swap in: the
/// frontend offers the manual download instead of calling this. Async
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
        // cancelled-quit marker check (pinned in detail below), and
        // the stage is removed on exactly two paths — that disarm
        // branch, and after the swap and the relaunch. A slow quit
        // reaches neither early: it waits, marker in place.
        assert_eq!(script.matches("exit 0").count(), 1, "{script}");
        assert_eq!(
            script
                .matches("rm -rf \"/tmp/titer-update-2.0.32-abcdefghijklmnop\"")
                .count(),
            2,
            "{script}"
        );
        // Backup lifecycle: the old bundle is moved aside, restored if
        // the new bundle cannot be moved in, and removed only after a
        // good swap; the new app is opened. Lane L2: the restore first
        // removes any partial copy at OLD (a plain `mv` onto an
        // existing dir would nest the backup inside it), and a missing
        // OLD with a backup present restores the backup — the only
        // good copy — instead of deleting it. The success exit removes
        // the download staging dir (apply-side cleanup is the normal
        // path; this covers a crash between arming and that cleanup).
        assert!(script.contains("mv \"$OLD\" \"$BACKUP\" || exit 1"), "{script}");
        assert!(
            script.contains(
                "if ! mv \"/tmp/titer-update-2.0.32-abcdefghijklmnop/Titer.app\" \"$OLD\"; then rm -rf \"$OLD\"; mv \"$BACKUP\" \"$OLD\"; exit 1; fi"
            ),
            "{script}"
        );
        assert!(
            script.contains("if [ ! -d \"$OLD\" ] && [ -d \"$BACKUP\" ]; then mv \"$BACKUP\" \"$OLD\"; exit 1; fi"),
            "{script}"
        );
        assert_eq!(
            script.matches("rm -rf \"/tmp/titer-update-download-abcdefghijklmnop\"").count(),
            1,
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
        let marker_check = "if [ ! -f \"/tmp/titer-update-2.0.36-abcdefghijklmnop/still-wanted\" ]; then rm -rf \"/tmp/titer-update-2.0.36-abcdefghijklmnop\"; exit 0; fi";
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
        claim_armed_update(marker.clone()).expect("first claim arms the helper");
        let err = claim_armed_update(dir.join("other-still-wanted"))
            .expect_err("a second apply while armed must be refused");
        assert!(err.contains("already staged"), "{err}");
        // The cancelled quit: marker gone, slot free, re-apply allowed.
        disarm_armed_update();
        assert!(!marker.exists(), "disarm removes the marker the helper checks");
        claim_armed_update(marker.clone()).expect("re-apply after a cancelled quit arms again");
        disarm_armed_update();
        // Sweep 113: the claim is taken before extraction and stamp
        // verification, but the marker is only written when the helper
        // is armed. A quit cancelled in between disarms a slot whose
        // marker file does not exist yet (removal is a no-op) — the
        // apply must then abort at arm time instead of writing the
        // marker and spawning the helper anyway, which would leave it
        // armed despite the cancelled quit. Pre-fix FAIL: the apply
        // wrote the marker unconditionally after disarm.
        claim_armed_update(marker.clone()).expect("apply claims the slot before staging");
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
        claim_armed_update(marker.clone()).expect("first apply claims the slot");
        disarm_armed_update();
        let replacement = dir.join("replacement-still-wanted");
        claim_armed_update(replacement.clone()).expect("second apply claims the freed slot");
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
        assert!(!fx.open_log.exists(), "a restored old bundle is not relaunched by the helper");
        let _ = std::fs::remove_dir_all(&fx.root);
    }
}
