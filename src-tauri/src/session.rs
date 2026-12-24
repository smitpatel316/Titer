use crate::diag::diag_eprintln;
use crate::{front_window, new_window, open, opening_for, write_atomically, Projects};
use std::{fs, path::Path};
use tauri::{AppHandle, Manager};

// ── Session ──────────────────────────────────────────────────────────────
// The project files still open when Titer quits, reopened at the next launch, each
// in its window (as Pages does). A project closed before quitting doesn't come back.

/// The open-projects session file, in Titer's data folder.
pub(crate) fn session_file(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_data_dir().ok().map(|dir| dir.join("open-projects"))
}

/// B-45: the session format is length-prefixed — `<byte-len>:<path>`
/// repeated, no separators — so a path containing a newline (or a
/// colon) survives the round trip instead of being split in two at
/// restore. Paths are UTF-8 (they arrive as Rust `String`s), and the
/// length counts bytes, so the parser slices on byte boundaries.
pub(crate) fn encode_session_paths(paths: &[String]) -> String {
    let mut text = String::new();
    for path in paths {
        text.push_str(&path.len().to_string());
        text.push(':');
        text.push_str(path);
    }
    text
}

/// Parse `encode_session_paths` output. Returns None when the text is
/// not in that format (an older newline-joined session file, or a
/// truncated write), so the caller can fall back to the old lines.
pub(crate) fn decode_session_paths(text: &str) -> Option<Vec<String>> {
    let bytes = text.as_bytes();
    let mut paths = Vec::new();
    let mut at = 0;
    while at < bytes.len() {
        let colon = bytes[at..].iter().position(|b| *b == b':')? + at;
        let len: usize = text[at..colon].parse().ok()?;
        let start = colon + 1;
        let end = start.checked_add(len)?;
        if end > bytes.len() {
            return None;
        }
        // Fallible slicing (B-45/F4): a corrupt length landing
        // mid-UTF-8-char must return None (malformed input), not panic.
        paths.push(text.get(start..end)?.to_string());
        at = end;
    }
    Some(paths)
}

/// The session's paths: the length-prefixed format above, with the
/// pre-B-45 newline-joined format (one path per line) still read for
/// sessions written by older builds.
pub(crate) fn session_paths(text: &str) -> Vec<String> {
    decode_session_paths(text)
        .unwrap_or_else(|| text.lines().map(str::to_string).collect())
}

// Called by the macOS quit hook and by `quit_app` (B-23: every platform's
// quit, so Linux/Windows restore the session too, not just macOS).
pub(crate) fn save_session(app: &AppHandle) {
    let text = {
        let state = app.state::<Projects>();
        let projects = state.lock();
        let mut open: Vec<_> = projects.documents.iter().filter_map(|(label, d)| Some((label, d.path.as_ref()?))).collect();
        // In the order they were opened: "project-2" before "project-10".
        open.sort_by_key(|(label, _)| label.trim_start_matches("project-").parse::<u32>().unwrap_or(0));
        let paths: Vec<String> = open.iter().map(|(_, path)| path.to_string()).collect();
        encode_session_paths(&paths)
    };
    if let Some(file) = session_file(app) {
        if let Some(parent) = file.parent() {
            if let Err(e) = fs::create_dir_all(parent) {
                diag_eprintln!("titer: failed to create session directory: {e}");
            }
        }
        // B-45: atomic write (temp + rename + sync, via `write_atomically`)
        // so a crash/power loss mid-write never truncates the session.
        if let Err(e) = write_atomically(&file, text.as_bytes()) {
            diag_eprintln!("titer: failed to save session: {e}");
        }
    }
}

/// The `.hlx` / `.pzt` project files from the command line (already
/// validated by the CLI plugin — see `cli::validate_open_path`): opens
/// them like the Finder's Opened event on macOS (which has no Linux twin
/// — the argv was silently ignored, Q-77). Before restore_session, so a
/// file the last session also held is opened once (`open` dedupes by
/// path) and no blank window is made when a file was given.
pub(crate) fn open_cli_files(app: &AppHandle, files: Vec<String>) {
    for path in files {
        let _ = open(app, None, opening_for(&path));
    }
}

/// Reopens the last session's projects that are still there, else a blank project. Like the
/// Finder's, each goes through `open`: a file already opened (Titer launched by opening it)
/// isn't opened twice. A project that can't be reopened never stops Titer.
pub(crate) fn restore_session(app: &AppHandle) {
    let text = session_file(app).and_then(|file| fs::read_to_string(file).ok()).unwrap_or_default();
    for path in session_paths(&text).into_iter().filter(|path| Path::new(path).is_file()) {
        let _ = open(app, None, opening_for(&path));
    }
    let opened = !app.state::<Projects>().lock().documents.is_empty();
    if !opened && front_window(app).is_none() {
        let _ = new_window(app, None);
    }
}

