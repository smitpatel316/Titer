use crate::{backup, check_extension, write_atomically};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use percent_encoding::percent_decode_str;
use serde::Serialize;
use std::{
    fs,
    path::{Path, PathBuf},
};
use tauri::{
    http::HeaderMap,
    ipc::{InvokeBody, Request},
    AppHandle, Manager,
};

/// An AppleScript string literal: backslashes and quotes escaped, line
/// breaks flattened — a literal line break inside "..." is a syntax
/// error in AppleScript. The shell builds every AppleScript it runs from
/// a fixed template with values passed through here, so no IPC string
/// ever reaches osascript as code. Mirrors `appleScriptString` in
/// src/lib/office-export.ts.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) fn escape_applescript_string(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 2);
    out.push('"');
    for ch in text.chars() {
        match ch {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '\r' | '\n' => out.push(' '),
            _ => out.push(ch),
        }
    }
    out.push('"');
    out
}

/// An AppleScript number: integers bare, fractions to two decimals —
/// never locale-formatted, never scientific. Mirrors
/// `appleScriptNumber` in src/lib/office-export.ts. Guarded (seq 539):
/// a non-finite or astronomically large value must never reach the
/// script as `inf`/`NaN` — `(value * 100.0).round()` overflows past
/// ~1.8e306 — and a tiny positive must not round to `0`, which would
/// divide by zero in the Keynote fit step. So the input is clamped
/// into the range the formatter renders exactly, and a positive value
/// that still rounds to zero renders as the smallest two-decimal size.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) fn applescript_number(value: f64) -> String {
    let value = if value.is_nan() { 0.0 } else { value.clamp(0.0, 1e5) };
    let mut rounded = (value * 100.0).round() / 100.0;
    if value > 0.0 && rounded == 0.0 {
        rounded = 0.01;
    }
    if rounded.fract() == 0.0 {
        format!("{}", rounded as i64)
    } else {
        format!("{rounded:.2}").trim_end_matches('0').to_string()
    }
}

/// An image size Keynote can actually lay out, in points (seq 539):
/// finite and within 1..=100000 pt. The old check — just `> 0.0` —
/// let 1e307 through, which overflowed `applescript_number` into
/// `set imgW to inf` (invalid AppleScript), and let 0.001 through,
/// which rounded to `0` (and divided by zero in the fit step).
/// `applescript_number` clamps as defence in depth, but the IPC gate
/// is here: a bad size is refused before any script is built.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) fn check_keynote_image_size(width_pt: f64, height_pt: f64) -> Result<(), String> {
    if !(width_pt.is_finite() && height_pt.is_finite()) {
        return Err("Send to Keynote needs a finite image size.".into());
    }
    if !(1.0..=1e5).contains(&width_pt) || !(1.0..=1e5).contains(&height_pt) {
        return Err("Send to Keynote needs an image size between 1 and 100000 points.".into());
    }
    Ok(())
}

/// The app's own temp dir, named for the bundle id: the only temp dir
/// the shell ever hands to osascript or deletes from (BUG-REPORT #1).
pub(crate) const APP_TEMP_DIR_NAME: &str = "net.smitpatel.helix";

/// The app's own temp dir: `$TMPDIR/net.smitpatel.helix/` — the only
/// temp dir the shell ever hands to osascript or deletes from. The
/// shared `$TMPDIR` holds every app's temp files, so confining the
/// clipboard/Keynote gate to it (as the old code did) let a compromised
/// page point those commands at — and delete — another app's `.png` or
/// `.pdf`. This dir is created on demand; it must be a real directory,
/// never a symlink — a planted symlink here would redirect every temp
/// file the app writes. Returns the canonical path.
pub(crate) fn app_temp_dir() -> Result<PathBuf, String> {
    let dir = std::env::temp_dir().join(APP_TEMP_DIR_NAME);
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    let meta = fs::symlink_metadata(&dir).map_err(|e| e.to_string())?;
    if !meta.is_dir() || meta.file_type().is_symlink() {
        return Err("Titer's temp dir is not a real directory".into());
    }
    dir.canonicalize().map_err(|e| e.to_string())
}

/// The app's temp dir path, for the page (`appTempDir` in
/// `src/native.ts`): the clipboard and Keynote helpers stage their
/// PNGs/PDFs here before handing them to the shell, so the shell's
/// gate (`canonicalize_in_temp_dir`) accepts them. Takes no arguments
/// and reveals nothing but a path under the OS temp dir.
#[tauri::command]
pub(crate) fn get_app_temp_dir() -> Result<String, String> {
    Ok(app_temp_dir()?.to_string_lossy().into_owned())
}

/// A path the shell may hand to osascript or delete: it must be a file
/// this app wrote to its own temp dir — a real file (never a symlink),
/// canonicalized and confined under `app_temp_dir()`, with one of the
/// given extensions. Anything else is refused, so a compromised page
/// can't point a clipboard or Keynote command at — or delete — an
/// arbitrary file on disk. The shared `$TMPDIR` holds every app's temp
/// files, so confining to it (as the old code did) let those commands
/// reach another app's `.png` or `.pdf`; and resolving symlinks let a
/// `.png` link to a file the app never wrote pass the extension check.
/// The extension is checked twice: once on the given path, and again
/// on the canonical path.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) fn canonicalize_in_temp_dir(path: &str, allowed: &[&str]) -> Result<PathBuf, String> {
    check_extension(path, allowed)?;
    // Refuse symlinks outright — never follow one to its target, even
    // when the target looks fine. A missing file surfaces as its I/O
    // error here (not a refusal): the caller tells "gone" apart from
    // "not allowed".
    let meta = fs::symlink_metadata(path).map_err(|e| e.to_string())?;
    if meta.file_type().is_symlink() || !meta.is_file() {
        return Err(format!("Titer can't access {path}"));
    }
    let app_dir = app_temp_dir()?;
    let canonical = Path::new(path).canonicalize().map_err(|e| e.to_string())?;
    if !canonical.starts_with(&app_dir) {
        return Err(format!("Titer can't access {path}"));
    }
    // Re-check the extension on the canonical path: the check above saw
    // the given name, not the resolved file.
    check_extension(&canonical.to_string_lossy(), allowed)?;
    Ok(canonical)
}


/// The AppleScript that makes the Keynote presentation: a new document,
/// its first slide carrying the title as a text item at the top and the
/// PNG centred below it at its physical size (fitted inside the slide,
/// never cropped), saved to `out_path`. The shell's own fixed template —
/// the same text `buildKeynoteScript` builds in
/// src/lib/office-export.ts, which the suite pins — with only the three
/// values interpolated, each through `escape_applescript_string`: the
/// webview passes data (paths, title, size), never a script, so no IPC
/// string ever reaches osascript as code. The slide size is read from the
/// document itself, so any theme — widescreen or 4:3 — lays out right.
/// Keynote stays open on the new presentation, as Prism leaves it: the
/// user continues there. No font styling is set — Keynote's default text
/// item — because the script dictionary's text styling was not verified
/// against a real Keynote in this lane; the Mac proof batch may add it.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) fn build_keynote_script(png_path: &str, out_path: &str, title: &str, width_pt: f64, height_pt: f64) -> String {
    let png = escape_applescript_string(png_path);
    let out = escape_applescript_string(out_path);
    let title = escape_applescript_string(title);
    let img_w = applescript_number(width_pt);
    let img_h = applescript_number(height_pt);
    [
        "tell application \"Keynote\"".to_string(),
        "\tactivate".to_string(),
        format!("\tset pngFile to POSIX file {png}"),
        format!("\tset outFile to POSIX file {out}"),
        "\tset doc to make new document".to_string(),
        "\tset slideW to width of doc".to_string(),
        "\tset slideH to height of doc".to_string(),
        "\tset mySlide to slide 1 of doc".to_string(),
        format!("\tset imgW to {img_w}"),
        format!("\tset imgH to {img_h}"),
        "\tset maxW to slideW - 72".to_string(),
        "\tset maxH to slideH - 108".to_string(),
        "\tif imgW > maxW then".to_string(),
        "\t\tset imgH to imgH * maxW / imgW".to_string(),
        "\t\tset imgW to maxW".to_string(),
        "\tend if".to_string(),
        "\tif imgH > maxH then".to_string(),
        "\t\tset imgW to imgW * maxH / imgH".to_string(),
        "\t\tset imgH to maxH".to_string(),
        "\tend if".to_string(),
        "\ttell mySlide".to_string(),
        format!("\t\tset titleBox to make new text item with properties {{object text: {title}}}"),
        "\t\tset position of titleBox to {36, 18}".to_string(),
        "\t\tset width of titleBox to slideW - 72".to_string(),
        "\t\tset height of titleBox to 36".to_string(),
        "\t\tset newImage to make new image with properties {file: pngFile}".to_string(),
        "\t\tset position of newImage to {(slideW - imgW) / 2, 72 + (maxH - imgH) / 2}".to_string(),
        "\t\tset width of newImage to imgW".to_string(),
        "\t\tset height of newImage to imgH".to_string(),
        "\tend tell".to_string(),
        "\tsave doc in outFile".to_string(),
        "end tell".to_string(),
    ]
    .join("\n")
}

/// The multi-image form of `build_keynote_script` (seq 217, Gallery
/// multi-select send): one slide per image, each with its title and its
/// PNG at its physical size, in order — and the TS
/// `buildKeynoteScriptMulti` (office-export.ts) builds the same text.
/// Like the single script, the multi-slide form is unverified on a real
/// Mac in this lane; the Mac proof batch owns the end-to-end check.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) fn build_keynote_script_multi(images: &[(String, String, f64, f64)], out_path: &str) -> String {
    let out = escape_applescript_string(out_path);
    let mut lines: Vec<String> = vec![
        "tell application \"Keynote\"".to_string(),
        "\tactivate".to_string(),
        format!("\tset outFile to POSIX file {out}"),
        "\tset doc to make new document".to_string(),
        "\tset slideW to width of doc".to_string(),
        "\tset slideH to height of doc".to_string(),
        "\tset maxW to slideW - 72".to_string(),
        "\tset maxH to slideH - 108".to_string(),
    ];
    for (i, (png_path, title, width_pt, height_pt)) in images.iter().enumerate() {
        let n = i + 1;
        let png = escape_applescript_string(png_path);
        let title = escape_applescript_string(title);
        let img_w = applescript_number(*width_pt);
        let img_h = applescript_number(*height_pt);
        lines.push(format!("\tset pngFile{n} to POSIX file {png}"));
        lines.push(format!("\tset imgW to {img_w}"));
        lines.push(format!("\tset imgH to {img_h}"));
        lines.push("\tif imgW > maxW then".to_string());
        lines.push("\t\tset imgH to imgH * maxW / imgW".to_string());
        lines.push("\t\tset imgW to maxW".to_string());
        lines.push("\tend if".to_string());
        lines.push("\tif imgH > maxH then".to_string());
        lines.push("\t\tset imgW to imgW * maxH / imgH".to_string());
        lines.push("\t\tset imgH to maxH".to_string());
        lines.push("\tend if".to_string());
        if i == 0 {
            lines.push("\tset mySlide to slide 1 of doc".to_string());
        } else {
            lines.push("\tset mySlide to make new slide".to_string());
        }
        lines.push("\ttell mySlide".to_string());
        lines.push(format!(
            "\t\tset titleBox to make new text item with properties {{object text: {title}}}"
        ));
        lines.push("\t\tset position of titleBox to {36, 18}".to_string());
        lines.push("\t\tset width of titleBox to slideW - 72".to_string());
        lines.push("\t\tset height of titleBox to 36".to_string());
        lines.push(format!(
            "\t\tset newImage to make new image with properties {{file: pngFile{n}}}"
        ));
        lines.push("\t\tset position of newImage to {(slideW - imgW) / 2, 72 + (maxH - imgH) / 2}".to_string());
        lines.push("\t\tset width of newImage to imgW".to_string());
        lines.push("\t\tset height of newImage to imgH".to_string());
        lines.push("\tend tell".to_string());
    }
    lines.push("\tsave doc in outFile".to_string());
    lines.push("end tell".to_string());
    lines.join("\n")
}

/// One image for `send_images_to_keynote`: the temp PNG the page wrote,
/// the slide title, and the image's physical size in points.
#[derive(Debug, serde::Deserialize)]
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) struct KeynoteImage {
    #[serde(rename = "pngPath")]
    png_path: String,
    title: String,
    #[serde(rename = "widthPt")]
    width_pt: f64,
    #[serde(rename = "heightPt")]
    height_pt: f64,
}

/// Send several graphs to Keynote (seq 217, Gallery multi-select send):
/// the same shell-built AppleScript as `send_to_keynote`, but one slide
/// per image. Same guards: the page passes values, never a script
/// string; every PNG must be one this app wrote to its own temp dir;
/// macOS only.
#[tauri::command]
pub(crate) async fn send_images_to_keynote(images: Vec<KeynoteImage>, path: String) -> Result<String, String> {
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (&images, &path);
        Err("Send to Keynote needs macOS with Keynote installed — this build cannot drive Keynote.".to_string())
    }
    #[cfg(target_os = "macos")]
    {
        tokio::task::spawn_blocking(move || send_images_to_keynote_blocking(images, &path))
            .await
            .map_err(|e| e.to_string())?
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn send_images_to_keynote_blocking(images: Vec<KeynoteImage>, path: &str) -> Result<String, String> {
    if images.is_empty() {
        return Err("Send to Keynote needs at least one graph.".to_string());
    }
    check_extension(path, &["key"])?;
    let mut staged: Vec<(String, String, f64, f64)> = Vec::with_capacity(images.len());
    let mut png_paths: Vec<std::path::PathBuf> = Vec::with_capacity(images.len());
    for image in &images {
        check_keynote_image_size(image.width_pt, image.height_pt)?;
        let png_path = canonicalize_in_temp_dir(&image.png_path, &["png"])?;
        png_paths.push(png_path.clone());
        staged.push((
            png_path.to_string_lossy().into_owned(),
            image.title.clone(),
            image.width_pt,
            image.height_pt,
        ));
    }
    let applescript = build_keynote_script_multi(&staged, path);
    let outcome = run_keynote_script(&applescript);
    for png_path in &png_paths {
        let _ = std::fs::remove_file(png_path);
    }
    outcome.map(|()| path.to_owned())
}
/// Send to Keynote (seq 217): the shell builds the AppleScript itself
/// from the values the page passes — the PNG's temp path, the .key
/// destination, the title, the image size in points — and runs it in
/// Keynote via `osascript`, so Keynote makes the presentation and saves
/// the real .key at `path`. The page never hands the shell a script
/// string: a compromised page could otherwise run arbitrary AppleScript
/// — including `do shell script` — in the shell's process. macOS only —
/// anywhere else this refuses outright, before touching anything (the
/// menu hides the item there, and the MCP tool refuses the target there
/// first). The script goes in a temp file, not an `osascript -e`
/// argument, so no shell quoting is involved; the temp script and the
/// temp PNG the page wrote are deleted once osascript finishes, whatever
/// it reports — but only after the PNG is proven to be this app's own
/// temp file (see `canonicalize_in_temp_dir`). Async, on the blocking
/// pool: osascript can take seconds while Keynote launches, and a save
/// into ~/Documents or ~/Desktop can block on a macOS TCC consent
/// prompt (same class as seq 248's `write_file`).
#[tauri::command]
pub(crate) async fn send_to_keynote(png_path: String, path: String, title: String, width_pt: f64, height_pt: f64) -> Result<String, String> {
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (&png_path, &path, &title, &width_pt, &height_pt);
        Err("Send to Keynote needs macOS with Keynote installed — this build cannot drive Keynote.".to_string())
    }
    #[cfg(target_os = "macos")]
    {
        tokio::task::spawn_blocking(move || send_to_keynote_blocking(&png_path, &path, &title, width_pt, height_pt))
            .await
            .map_err(|e| e.to_string())?
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn send_to_keynote_blocking(png_path: &str, path: &str, title: &str, width_pt: f64, height_pt: f64) -> Result<String, String> {
    // The PNG is one this app wrote to its own temp dir, and the .key
    // destination is a file Titer may write — both gated before anything
    // runs, so a compromised page can't point Keynote at, or delete, an
    // arbitrary file. The AppleScript is the shell's own fixed template
    // (`build_keynote_script`), never a string from the page.
    let png_path = canonicalize_in_temp_dir(png_path, &["png"])?;
    check_extension(path, &["key"])?;
    check_keynote_image_size(width_pt, height_pt)?;
    let applescript = build_keynote_script(&png_path.to_string_lossy(), path, title, width_pt, height_pt);
    let outcome = run_keynote_script(&applescript);
    let _ = std::fs::remove_file(&png_path);
    outcome.map(|()| path.to_owned())
}

/// B-47: a private temp file for a clipboard script — created with
/// `create_new` (never truncating a planted file) at mode 0600 on Unix,
/// like the Keynote path's `app_temp_dir` + `create_new` discipline, so
/// another local user on a shared /tmp can neither read the script
/// (it can carry full TSV/HTML) nor swap it before osascript runs it.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) fn create_private_temp_file(path: &Path) -> Result<fs::File, String> {
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options.open(path).map_err(|e| format!("Couldn't create the clipboard script: {e}"))
}

/// Wait for osascript's process status. A child it starts may keep inherited
/// descriptors open after osascript exits, so do not use Command::output()
/// (which also waits for stdout/stderr pipe EOF).
#[cfg(target_os = "macos")]
pub(crate) fn run_keynote_script(applescript: &str) -> Result<(), String> {
    use std::io::{Read, Write};
    use std::process::{Command, Stdio};

    let dir = app_temp_dir()?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    let script_path = dir.join(format!("titer-keynote-{stamp}.applescript"));
    let error_path = dir.join(format!("titer-keynote-{stamp}.stderr"));
    let mut script = fs::File::create_new(&script_path)
        .map_err(|error| format!("Couldn't create the Keynote script: {error}"))?;
    let outcome = (|| {
        script
            .write_all(applescript.as_bytes())
            .and_then(|()| script.sync_all())
            .map_err(|error| format!("Couldn't write the Keynote script: {error}"))?;
        drop(script);
        let error_file = fs::File::create_new(&error_path)
            .map_err(|error| format!("Couldn't create the Keynote diagnostic file: {error}"))?;
        let status = Command::new("/usr/bin/osascript")
            .arg(&script_path)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(error_file)
            .status();
        let mut detail = Vec::new();
        if status.as_ref().is_ok_and(|status| !status.success()) {
            if let Ok(file) = fs::File::open(&error_path) {
                let _ = file.take(8 * 1024).read_to_end(&mut detail);
            }
        }
        let _ = fs::remove_file(&error_path);
        let status = status
            .map_err(|error| format!("Couldn't run osascript (is Keynote installed?): {error}"))?;
        if status.success() {
            return Ok(());
        }
        let detail = String::from_utf8_lossy(&detail);
        let detail = detail.trim();
        if detail.is_empty() {
            Err(format!("Keynote couldn't make the presentation ({status})."))
        } else {
            Err(format!("Keynote couldn't make the presentation: {detail}"))
        }
    })();
    let _ = fs::remove_file(&script_path);
    outcome
}

/// Copy a PNG to the system clipboard (seq 296): the MCP copy tool's
/// write. The webview's `navigator.clipboard.write` refuses without a
/// user gesture (NotAllowedError), and the MCP path has no gesture, so
/// the headless copy cannot go through the webview. Instead the PNG the
/// page wrote to a temp file goes on the pasteboard via osascript
/// (`set the clipboard to (read POSIX file ... as «class PNGf»)`),
/// the same temp-file-no-shell-quoting pattern as `send_to_keynote`.
/// macOS only — anywhere else this refuses outright, before touching
/// anything (the MCP copy is a Mac-side behaviour). The script goes in
/// a temp file, not an `osascript -e` argument, so no shell quoting is
/// involved; the temp script and the temp PNG are deleted once osascript
/// finishes, whatever it reports. Async, on the blocking pool: osascript
/// can block on a macOS TCC consent prompt (same class as seq 248's
/// `write_file`).
#[tauri::command]
pub(crate) async fn copy_png_to_clipboard(png_path: String) -> Result<(), String> {
    #[cfg(not(target_os = "macos"))]
    {
        let _ = png_path;
        Err("Copying a graph image to the clipboard needs macOS — this build cannot write the system clipboard.".to_string())
    }
    #[cfg(target_os = "macos")]
    {
        tokio::task::spawn_blocking(move || copy_png_to_clipboard_blocking(&png_path))
            .await
            .map_err(|e| e.to_string())?
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn copy_png_to_clipboard_blocking(png_path: &str) -> Result<(), String> {
    use std::io::{Read, Write};
    // The PNG is one this app wrote to its own temp dir
    // (canonicalize_in_temp_dir resolves symlinks and confines it under
    // temp_dir) — a compromised page can't point the clipboard at, or
    // delete, an arbitrary file. The path reaches the script only as an
    // escaped literal, never interpolated raw.
    let png_path = canonicalize_in_temp_dir(png_path, &["png"])?;
    let png_literal = escape_applescript_string(&png_path.to_string_lossy());
    let script = format!("set the clipboard to (read POSIX file {png_literal} as «class PNGf»)");
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = app_temp_dir()?;
    let script_path = dir.join(format!("titer-clipboard-{stamp}.applescript"));
    let error_path = dir.join(format!("titer-clipboard-{stamp}.stderr"));
    // Seq 553: wait for osascript's process status, not for its pipes
    // to close — see run_keynote_script. Command::output() waits for
    // stdout/stderr pipe EOF, which never comes while a child osascript
    // starts keeps an inherited descriptor open, so the invoke never
    // resolves and the copy job wedges "running" after osascript exits.
    let outcome = (|| -> Result<(), String> {
        let mut script_file = create_private_temp_file(&script_path)?;
        script_file
            .write_all(script.as_bytes())
            .and_then(|()| script_file.sync_all())
            .map_err(|e| format!("Couldn't write the clipboard script: {e}"))?;
        drop(script_file);
        let error_file = fs::File::create_new(&error_path)
            .map_err(|error| format!("Couldn't create the clipboard diagnostic file: {error}"))?;
        let status = std::process::Command::new("osascript")
            .arg(&script_path)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(error_file)
            .status();
        let mut detail = Vec::new();
        if status.as_ref().is_ok_and(|status| !status.success()) {
            if let Ok(file) = fs::File::open(&error_path) {
                let _ = file.take(8 * 1024).read_to_end(&mut detail);
            }
        }
        let _ = fs::remove_file(&error_path);
        let status = status.map_err(|e| format!("Couldn't run osascript: {e}"))?;
        if status.success() {
            return Ok(());
        }
        let detail = String::from_utf8_lossy(&detail);
        let detail = detail.trim();
        if detail.is_empty() {
            Err(format!("Couldn't put the image on the clipboard ({status})."))
        } else {
            Err(format!("Couldn't put the image on the clipboard: {detail}"))
        }
    })();
    let _ = std::fs::remove_file(&script_path);
    let _ = std::fs::remove_file(&png_path);
    outcome
}

/// Copy a vector PDF plus its PNG fallback to the system clipboard
/// (seq 446, seq 457; BUG-REPORT #68/#75): the format panel's Copy button. The webview's
/// `ClipboardItem.supports("application/pdf")` is false on Mac WebKit
/// (proof batch #2 verified twice: the pasteboard holds PNG only, no
/// PDF, no error), so the web path can never write the PDF item — the
/// copy falls back to PNG-only "by design" and the vector PDF is lost.
/// The shell writes both flavours directly instead — but NOT with
/// AppleScript's `set the clipboard to {pdf, png}` (seq 457): that stores
/// ONE list item, and proof batch #3 showed Preview's "New from
/// Clipboard" disabled and TextEdit pasting nothing, even though the
/// bytes were on the board. The shell runs JavaScript for Automation
/// (`osascript -l JavaScript`) against NSPasteboard instead: a SINGLE
/// NSPasteboardItem carrying all three flavours — the PDF under
/// `com.adobe.pdf` (plus `public.pdf`) and the PNG under `public.png` —
/// written with `writeObjects($([item]))`, so an app that takes PDF
/// pastes the vector and one that doesn't pastes the bitmap. One item,
/// not one per flavour (BUG-REPORT #68): each NSPasteboardItem is a
/// distinct copied object, so the seq 457 two-item write pasted TWO
/// copies of the graph into multi-item apps (Keynote, Pages, Notes,
/// Mail, TextEdit, Word) and left single-item readers with no PNG
/// fallback on `pasteboardItems[0]`. macOS only
/// — anywhere else this refuses outright, before touching anything.
/// Same temp-file pattern as `copy_png_to_clipboard`: the script goes in
/// a temp file, not an `osascript -e` argument; the temp script and both
/// temp files are deleted once osascript finishes, whatever it reports.
/// Async, on the blocking pool: osascript can block on a macOS TCC
/// consent prompt.
#[tauri::command]
pub(crate) async fn copy_pdf_to_clipboard(pdf_path: String, png_path: String) -> Result<(), String> {
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (pdf_path, png_path);
        Err("Copying a vector PDF to the clipboard needs macOS — this build cannot write the system clipboard.".to_string())
    }
    #[cfg(target_os = "macos")]
    {
        tokio::task::spawn_blocking(move || copy_pdf_to_clipboard_blocking(&pdf_path, &png_path))
            .await
            .map_err(|e| e.to_string())?
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn copy_pdf_to_clipboard_blocking(pdf_path: &str, png_path: &str) -> Result<(), String> {
    use std::io::{Read, Write};
    // Both files are ones this app wrote to its own temp dir
    // (canonicalize_in_temp_dir resolves symlinks and confines them
    // under temp_dir) — a compromised page can't point the clipboard at,
    // or delete, arbitrary files. The paths reach the script only as
    // escaped literals, never interpolated raw.
    let pdf_path = canonicalize_in_temp_dir(pdf_path, &["pdf"])?;
    let png_path = canonicalize_in_temp_dir(png_path, &["png"])?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = app_temp_dir()?;
    let script_path = dir.join(format!("titer-clipboard-pdf-{stamp}.js"));
    let error_path = dir.join(format!("titer-clipboard-pdf-{stamp}.stderr"));
    // The canonicalized paths are JSON-escaped into the script, so a
    // stray quote or backslash in a temp path can never break out of the
    // string literal.
    let pdf_json = serde_json::to_string(&pdf_path.to_string_lossy())
        .map_err(|e| format!("Couldn't encode the PDF path: {e}"))?;
    let png_json = serde_json::to_string(&png_path.to_string_lossy())
        .map_err(|e| format!("Couldn't encode the PNG path: {e}"))?;
    // ONE pasteboard item (BUG-REPORT #68, superseding seq 457's two
    // items), via JavaScript for Automation: AppleScript's braced-list
    // form of `set the clipboard to` stores ONE list item, which no
    // consumer reads as PDF/PNG — and one NSPasteboardItem per flavour
    // is wrong the other way, because each item is a distinct copied
    // object and multi-item apps paste two copies. So all three
    // flavours live on a single item — the PDF under `com.adobe.pdf`
    // (plus the `public.pdf` alias some consumers ask for) and the PNG
    // under `public.png` — and `writeObjects($([item]))` puts that one
    // multi-flavour item on the board.
    // A failed read or write throws, so osascript exits non-zero and the
    // caller reports it instead of silently leaving a stale clipboard.
    // The read checks run BEFORE `pb.clearContents` (BUG-REPORT #75):
    // a nil NSData is a truthy JXA function proxy, so a `!pdfData`
    // truthiness test never fires and the old code cleared the user's
    // clipboard before throwing inside `setDataForType`. `isNil()` is
    // the real test.
    // JXA quirk (Mac proof batch #4, Nov 2026): zero-argument ObjC
    // methods must be read as bare properties — `pb.clearContents`,
    // `$.NSPasteboardItem.alloc.init` — never called with parens.
    // On this Mac's JXA, `pb.clearContents()` throws
    // `TypeError: Object is not a function`, so the whole native write
    // failed and the app silently fell back to PNG-only web copy.
    // Methods WITH arguments (`dataWithContentsOfFile`, `setDataForType`,
    // `writeObjects`) keep their parens. `isNil()` is the JXA bridge's
    // own nil test on the ObjC wrapper, not an ObjC method — it keeps
    // its parens too.
    let script = format!(
        "ObjC.import('AppKit');\n\
        var pdfData = $.NSData.dataWithContentsOfFile({pdf_json});\n\
        if (pdfData.isNil()) throw new Error('Could not read the PDF file for the clipboard');\n\
        var pngData = $.NSData.dataWithContentsOfFile({png_json});\n\
        if (pngData.isNil()) throw new Error('Could not read the PNG file for the clipboard');\n\
        var pb = $.NSPasteboard.generalPasteboard;\n\
        pb.clearContents;\n\
        var item = $.NSPasteboardItem.alloc.init;\n\
        item.setDataForType(pdfData, 'com.adobe.pdf');\n\
        item.setDataForType(pdfData, 'public.pdf');\n\
        item.setDataForType(pngData, 'public.png');\n\
        if (!pb.writeObjects($([item]))) throw new Error('Could not write the PDF and PNG to the clipboard');\n"
    );
    // Seq 553: wait for osascript's process status, not for its pipes
    // to close — see run_keynote_script. Command::output() waits for
    // stdout/stderr pipe EOF, which never comes while a child osascript
    // starts keeps an inherited descriptor open, so the invoke never
    // resolves and the graph copy hangs forever after osascript exits.
    let outcome = (|| -> Result<(), String> {
        let mut script_file = create_private_temp_file(&script_path)?;
        script_file
            .write_all(script.as_bytes())
            .and_then(|()| script_file.sync_all())
            .map_err(|e| format!("Couldn't write the clipboard script: {e}"))?;
        drop(script_file);
        let error_file = fs::File::create_new(&error_path)
            .map_err(|error| format!("Couldn't create the clipboard diagnostic file: {error}"))?;
        let status = std::process::Command::new("osascript")
            .arg("-l")
            .arg("JavaScript")
            .arg(&script_path)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(error_file)
            .status();
        let mut detail = Vec::new();
        if status.as_ref().is_ok_and(|status| !status.success()) {
            if let Ok(file) = fs::File::open(&error_path) {
                let _ = file.take(8 * 1024).read_to_end(&mut detail);
            }
        }
        let _ = fs::remove_file(&error_path);
        let status = status.map_err(|e| format!("Couldn't run osascript: {e}"))?;
        if status.success() {
            return Ok(());
        }
        let detail = String::from_utf8_lossy(&detail);
        let detail = detail.trim();
        if detail.is_empty() {
            Err(format!("Couldn't put the PDF on the clipboard ({status})."))
        } else {
            Err(format!("Couldn't put the PDF on the clipboard: {detail}"))
        }
    })();
    let _ = std::fs::remove_file(&script_path);
    let _ = std::fs::remove_file(&pdf_path);
    let _ = std::fs::remove_file(&png_path);
    outcome
}

/// The JXA script that puts a table on the pasteboard (seq 430, Prism
/// E3.5): one NSPasteboardItem carrying the TSV text under
/// `public.utf8-plain-text` and the HTML table under `public.html`, so
/// Word and Excel paste a real table and plain-text consumers take the
/// TSV. Pure function (no pasteboard, no files) so the node-side tests
/// can pin it: both contents are JSON-escaped into the script, so a
/// quote, backslash or `<` in a cell value can never break out of the
/// string literal. The JXA quirks are the PDF copy's (Nov 2026):
/// zero-argument ObjC methods are bare properties (`pb.clearContents`,
/// `$.NSPasteboardItem.alloc.init` — never called with parens), methods
/// with arguments keep their parens (`setStringForType`, `writeObjects`).
// Only called from the macOS-only blocking writer below, so a Linux
// check would flag it dead — but the unit tests pin it on every
// platform, so it stays ungated with the lint silenced here.
#[allow(dead_code)]
pub(crate) fn table_clipboard_script(tsv: &str, html: &str) -> Result<String, String> {
    let tsv_json = serde_json::to_string(tsv).map_err(|e| format!("Couldn't encode the TSV text: {e}"))?;
    let html_json = serde_json::to_string(html).map_err(|e| format!("Couldn't encode the HTML table: {e}"))?;
    Ok(format!(
        "ObjC.import('AppKit');\n\
        var pb = $.NSPasteboard.generalPasteboard;\n\
        pb.clearContents;\n\
        var item = $.NSPasteboardItem.alloc.init;\n\
        item.setStringForType({tsv_json}, 'public.utf8-plain-text');\n\
        item.setStringForType({html_json}, 'public.html');\n\
        if (!pb.writeObjects($([item]))) throw new Error('Could not write the table to the clipboard');\n"
    ))
}

/// Copy a table to the system clipboard as a real table (seq 430, Prism
/// E3.5): the MCP copy-table tool's write. The webview's
/// `navigator.clipboard.write` refuses without a user gesture, and the
/// MCP path has none, so the shell writes both flavours directly —
/// the same temp-file pattern as `copy_pdf_to_clipboard`: the page
/// writes the TSV text and the HTML table to temp files, the shell
/// reads them into one JXA pasteboard item and deletes both temp files
/// and the script file once osascript finishes, whatever it reports.
/// macOS only — anywhere else this refuses outright, before touching
/// anything (the MCP copy is a Mac-side behaviour). Async, on the
/// blocking pool: osascript can block on a macOS TCC consent prompt.
#[tauri::command]
pub(crate) async fn copy_table_to_clipboard(tsv_path: String, html_path: String) -> Result<(), String> {
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (tsv_path, html_path);
        Err("Copying a table to the clipboard needs macOS — this build cannot write the system clipboard.".to_string())
    }
    #[cfg(target_os = "macos")]
    {
        tokio::task::spawn_blocking(move || copy_table_to_clipboard_blocking(&tsv_path, &html_path))
            .await
            .map_err(|e| e.to_string())?
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn copy_table_to_clipboard_blocking(tsv_path: &str, html_path: &str) -> Result<(), String> {
    use std::io::{Read, Write};
    // Both files are ones this app wrote to its own temp dir
    // (canonicalize_in_temp_dir resolves symlinks and confines them
    // under temp_dir) — a compromised page can't point the clipboard at,
    // or delete, arbitrary files.
    let tsv_path = canonicalize_in_temp_dir(tsv_path, &["tsv"])?;
    let html_path = canonicalize_in_temp_dir(html_path, &["html"])?;
    let tsv = std::fs::read_to_string(&tsv_path).map_err(|e| format!("Couldn't read the TSV text for the clipboard: {e}"))?;
    let html = std::fs::read_to_string(&html_path).map_err(|e| format!("Couldn't read the HTML table for the clipboard: {e}"))?;
    let script = table_clipboard_script(&tsv, &html)?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = app_temp_dir()?;
    let script_path = dir.join(format!("titer-clipboard-table-{stamp}.js"));
    let error_path = dir.join(format!("titer-clipboard-table-{stamp}.stderr"));
    // Seq 553: wait for osascript's process status, not for its pipes
    // to close — see run_keynote_script. Command::output() waits for
    // stdout/stderr pipe EOF, which never comes while a child osascript
    // starts keeps an inherited descriptor open, so the invoke never
    // resolves and the copy job wedges "running" after osascript exits.
    let outcome = (|| -> Result<(), String> {
        let mut script_file = create_private_temp_file(&script_path)?;
        script_file
            .write_all(script.as_bytes())
            .and_then(|()| script_file.sync_all())
            .map_err(|e| format!("Couldn't write the clipboard script: {e}"))?;
        drop(script_file);
        let error_file = fs::File::create_new(&error_path)
            .map_err(|error| format!("Couldn't create the clipboard diagnostic file: {error}"))?;
        let status = std::process::Command::new("osascript")
            .arg("-l")
            .arg("JavaScript")
            .arg(&script_path)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(error_file)
            .status();
        let mut detail = Vec::new();
        if status.as_ref().is_ok_and(|status| !status.success()) {
            if let Ok(file) = fs::File::open(&error_path) {
                let _ = file.take(8 * 1024).read_to_end(&mut detail);
            }
        }
        let _ = fs::remove_file(&error_path);
        let status = status.map_err(|e| format!("Couldn't run osascript: {e}"))?;
        if status.success() {
            return Ok(());
        }
        let detail = String::from_utf8_lossy(&detail);
        let detail = detail.trim();
        if detail.is_empty() {
            Err(format!("Couldn't put the table on the clipboard ({status})."))
        } else {
            Err(format!("Couldn't put the table on the clipboard: {detail}"))
        }
    })();
    let _ = std::fs::remove_file(&script_path);
    let _ = std::fs::remove_file(&tsv_path);
    let _ = std::fs::remove_file(&html_path);
    outcome
}

/// The clipboard's text, HTML and internal-payload forms, for Paste Special
/// (seq 439, bug 129). `html` is the HTML-table flavour Excel writes (its
/// `x:num` attributes carry the full-precision values); `None` when the
/// clipboard holds no HTML. `cells` is Titer's own internal payload
/// (`application/x-titer-cells`, the copied cells exactly as stored, no
/// titles); `None` when the clipboard holds no Titer copy. All three `None`
/// means the clipboard holds none of them — nothing to paste.
#[derive(Serialize)]
pub(crate) struct ClipboardFormats {
    text: Option<String>,
    html: Option<String>,
    cells: Option<String>,
}

/// Read the clipboard's text, HTML and internal-payload forms (seq 439,
/// bug 129): the menu-bar entry
/// to Paste Special carries no page activation, so the webview's
/// `navigator.clipboard.read()` can never succeed from it — for real
/// users as well as synthetic input. The shell reads the pasteboard
/// directly instead, mirroring the seq 296 write workaround
/// (`copy_png_to_clipboard`): on macOS `pbpaste` gives the plain text and
/// `pbpaste -Prefer public.html` the HTML flavour. Seq 444: the flavour
/// must be asked for by its full UTI — `pbpaste -Prefer html` returns
/// PLAIN TEXT on macOS, so the old bare name left the html field holding
/// TSV and the many-digits option could never fire. Bug 129 adds the
/// third flavour: `pbpaste -Prefer application/x-titer-cells` fetches
/// Titer's own internal payload when the clipboard holds a Titer copy.
/// A flavour that isn't there is
/// `None`, not an error — only a clipboard with none of the three forms is
/// "nothing to paste", which the page reports as such. Async, on the
/// blocking pool: process spawn can block. macOS only — anywhere else
/// this refuses outright, before touching anything, and the page falls
/// back to the webview read.
#[tauri::command]
pub(crate) async fn read_clipboard_formats() -> Result<ClipboardFormats, String> {
    #[cfg(not(target_os = "macos"))]
    {
        Err("Reading the clipboard this way needs macOS — this build cannot read the system clipboard.".to_string())
    }
    #[cfg(target_os = "macos")]
    {
        tokio::task::spawn_blocking(read_clipboard_formats_blocking)
            .await
            .map_err(|e| e.to_string())?
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn read_clipboard_formats_blocking() -> Result<ClipboardFormats, String> {
    /// One pasteboard flavour via pbpaste; a flavour that isn't there
    /// (non-zero exit, or empty output) is None, not an error.
    fn flavour(args: &[&str]) -> Option<String> {
        let out = std::process::Command::new("pbpaste").args(args).output().ok()?;
        if !out.status.success() {
            return None;
        }
        let text = String::from_utf8_lossy(&out.stdout).into_owned();
        if text.is_empty() {
            None
        } else {
            Some(text)
        }
    }
    Ok(ClipboardFormats {
        text: flavour(&[]),
        html: flavour(&["-Prefer", "public.html"]),
        // Bug 129: Titer's own internal payload, written by the grid's
        // onCopy alongside the text and HTML forms — the copied cells
        // exactly, so an in-app paste never mistakes a title header or
        // row-title column for data.
        cells: flavour(&["-Prefer", "application/x-titer-cells"]),
    })
}

// ── My Palettes ──────────────────────────────────────────────────────────
// The palettes made on this Mac, for every project and window: JSON in Titer's data
// folder, read and checked by the page (src/store/my-palettes.ts).

pub(crate) const PALETTES_FILE: &str = "palettes.json";

/// The file's text, empty before the first palette. Async (seq 248):
/// same class as `read_text` — no blocking disk I/O on the main thread,
/// even though this file lives in the app-data folder.
#[tauri::command]
pub(crate) async fn read_my_palettes(app: AppHandle) -> String {
    let Some(file) = app.path().app_data_dir().ok().map(|dir| dir.join(PALETTES_FILE)) else {
        return String::new();
    };
    tokio::task::spawn_blocking(move || fs::read_to_string(file).unwrap_or_default())
        .await
        .unwrap_or_default()
}

#[tauri::command]
pub(crate) async fn write_my_palettes(app: AppHandle, text: String) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || {
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        write_atomically(&dir.join(PALETTES_FILE), text.as_bytes())
    })
    .await
    .map_err(|e| e.to_string())?
}

// ── Automatic backup (Plane seq 226, 1.8.0) ──────────────────────────────
// The commands behind src/lib/backup.ts + the frontend backup engine. All
// disk work runs on a blocking-pool thread (seq 248), like the palettes
// above; the store itself lives in backup.rs. Snapshot writes ride the raw
// request body (like `write_file`); reads cross as base64, like
// `read_prism_bytes` — restore is rare and lazy next to the write.

/// Writes (or overwrites) this project's backup snapshot.
#[tauri::command]
pub(crate) async fn backup_write(
    app: AppHandle,
    request: Request<'_>,
) -> Result<backup::BackupEntry, String> {
    let (identity, display_name, source_path) = backup_write_meta(request.headers())?;
    let InvokeBody::Raw(data) = request.body() else {
        return Err("expected raw bytes".into());
    };
    let bytes = data.clone();
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || {
        backup::write_backup(&dir, &identity, &display_name, source_path.as_deref(), &bytes)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The percent-encoded headers `backup_write` reads (the raw-body twin of
/// `write_file`'s `path` header): identity and display name are required
/// (absent or empty is an error), an absent or empty source path reads as
/// none (an untitled project has no source file).
fn backup_write_meta(headers: &HeaderMap) -> Result<(String, String, Option<String>), String> {
    let decode = |name: &str, required: bool| -> Result<Option<String>, String> {
        match headers.get(name) {
            Some(v) => {
                let s = percent_decode_str(v.to_str().map_err(|e| e.to_string())?)
                    .decode_utf8()
                    .map_err(|e| e.to_string())?
                    .into_owned();
                if s.is_empty() {
                    if required { Err(format!("empty {name} header")) } else { Ok(None) }
                } else {
                    Ok(Some(s))
                }
            }
            None if required => Err(format!("missing {name} header")),
            None => Ok(None),
        }
    };
    let identity = decode("identity", true)?.unwrap_or_default();
    let display_name = decode("display_name", true)?.unwrap_or_default();
    let source_path = decode("source_path", false)?;
    Ok((identity, display_name, source_path))
}

/// The backups on disk, newest first (stale and incomplete ones pruned).
#[tauri::command]
pub(crate) async fn backup_list(app: AppHandle) -> Result<Vec<backup::BackupEntry>, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || backup::list_backups(&dir)).await.map_err(|e| e.to_string())?
}

/// The backup for one project identity, if it has one within the keep.
#[tauri::command]
pub(crate) async fn backup_status(app: AppHandle, identity: String) -> Result<Option<backup::BackupEntry>, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || backup::backup_status(&dir, &identity))
        .await
        .map_err(|e| e.to_string())?
}

/// One backup's snapshot bytes, as base64, for restoring.
#[tauri::command]
pub(crate) async fn backup_read(app: AppHandle, key: String) -> Result<String, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || backup::read_backup(&dir, &key).map(|bytes| BASE64.encode(bytes)))
        .await
        .map_err(|e| e.to_string())?
}

/// Deletes a project's backup. Missing is fine.
#[tauri::command]
pub(crate) async fn backup_delete(app: AppHandle, key: String) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || backup::delete_backup(&dir, &key)).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod backup_write_tests {
    use super::*;

    fn headers(pairs: &[(&'static str, &str)]) -> HeaderMap {
        let mut h = HeaderMap::new();
        for (k, v) in pairs {
            h.insert(*k, v.parse().unwrap());
        }
        h
    }

    #[test]
    fn meta_decodes_percent_encoded_headers() {
        let h = headers(&[
            ("identity", "file%3A%2Ftmp%2Fa.hlx"),
            ("display_name", "My%20Project"),
            ("source_path", "%2Ftmp%2Fa.hlx"),
        ]);
        assert_eq!(
            backup_write_meta(&h).unwrap(),
            (
                "file:/tmp/a.hlx".to_string(),
                "My Project".to_string(),
                Some("/tmp/a.hlx".to_string())
            )
        );
    }

    #[test]
    fn meta_empty_source_path_is_none_and_missing_identity_errors() {
        let h = headers(&[("identity", "id1"), ("display_name", "P"), ("source_path", "")]);
        assert_eq!(backup_write_meta(&h).unwrap().2, None);
        assert!(backup_write_meta(&headers(&[("display_name", "P")])).is_err());
        assert!(backup_write_meta(&headers(&[("identity", "id1")])).is_err());
        // Present-but-empty required headers are errors too, not empty identities.
        assert!(backup_write_meta(&headers(&[("identity", ""), ("display_name", "P")])).is_err());
        assert!(backup_write_meta(&headers(&[("identity", "id1"), ("display_name", "")])).is_err());
    }
}

