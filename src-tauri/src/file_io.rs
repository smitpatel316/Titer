use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use std::{
    ffi::OsStr,
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};
use tauri::ipc::{InvokeBody, Request};

// ── Files ────────────────────────────────────────────────────────────────

/// Only the file types Titer actually reads or writes, so even a compromised
/// page can't touch anything else on disk.
pub(crate) fn check_extension(path: &str, allowed: &[&str]) -> Result<(), String> {
    let ext = Path::new(path).extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase);
    match ext {
        Some(ext) if allowed.contains(&ext.as_str()) => Ok(()),
        _ => Err(format!("Titer can't access {path}")),
    }
}


/// A file's text, with a leading UTF-8 BOM stripped (FF-F11): a BOM `.hlx`
/// used to fail JSON parsing as "damaged", and a non-UTF-8 file used to fail
/// `read_to_string` with the same bare I/O error as a missing file — so the
/// page misreported it as "gone" and dropped it from Open Recent. The error
/// says what went wrong instead: a missing file is "not found:", a file that
/// exists but isn't UTF-8 is "not UTF-8:" — the page tells them apart by the
/// prefix, and only a missing file leaves Open Recent.
//
// Sync helper: the `read_text` / `read_prism_text` commands below run it on
// a blocking-pool thread (seq 248), so the tests call this directly.
/// B-46: the canonical path for a read command, with the extension
/// allowlist checked on the GIVEN path and on the canonical
/// (symlink-resolved) target — a `.csv` link to a differently-extensioned
/// file must not slip past the allowlist just because its link name
/// looks right (mirrors `check_openable_file`). A missing file with a
/// good extension is "not found: <path>" (the page tells it apart from
/// a refusal); a missing file with a bad extension is the refusal, as
/// before.
pub(crate) fn canonical_checked_path(path: &str, allowed: &[&str]) -> Result<PathBuf, String> {
    match fs::canonicalize(path) {
        Ok(canonical) => {
            check_extension(path, allowed)?;
            check_extension(&canonical.to_string_lossy(), allowed)?;
            Ok(canonical)
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            check_extension(path, allowed)?;
            Err(format!("not found: {path}"))
        }
        Err(e) => Err(e.to_string()),
    }
}

/// Decode UTF-16LE/BE bytes (a BOM marks the byte order; without one,
/// the second byte of each pair being NUL for printable ASCII is the
/// usual Excel/instrument shape, so LE is tried when the odd bytes are
/// mostly NUL). Unpaired surrogates become U+FFFD.
pub(crate) fn decode_utf16_fallback(bytes: &[u8]) -> String {
    let (body, little_endian) = if bytes.starts_with(&[0xff, 0xfe]) {
        (&bytes[2..], true)
    } else if bytes.starts_with(&[0xfe, 0xff]) {
        (&bytes[2..], false)
    } else if bytes.len() >= 2 && bytes.len().is_multiple_of(2) {
        let odd_nuls = bytes[1..].iter().step_by(2).filter(|b| **b == 0).count();
        let even_nuls = bytes[..].iter().step_by(2).filter(|b| **b == 0).count();
        // No BOM: LE when the high bytes are the NULs, BE when the low
        // bytes are. Anything else is not confidently UTF-16.
        let pairs = bytes.len() / 2;
        if odd_nuls * 2 > pairs && even_nuls == 0 {
            (bytes, true)
        } else if even_nuls * 2 > pairs && odd_nuls == 0 {
            (bytes, false)
        } else {
            (bytes, true)
        }
    } else {
        (bytes, true)
    };
    let units: Vec<u16> = body
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| if little_endian { u16::from_le_bytes([pair[0], pair[1]]) } else { u16::from_be_bytes([pair[0], pair[1]]) })
        .collect();
    char::decode_utf16(units).map(|r| r.unwrap_or(char::REPLACEMENT_CHARACTER)).collect()
}

/// B-22: decode data-file bytes — UTF-16LE/BE (BOM or the no-BOM Excel
/// shape) detected FIRST, then strict UTF-8 (BOM stripped), then
/// windows-1252 (the single-byte encoding Excel/instruments write for
/// µ, é, °…; the same fallback `src/lib/pzf.ts` uses). The UTF-16 check
/// must precede the UTF-8 return: BOM-less UTF-16LE of ASCII text is
/// itself valid UTF-8 (ASCII bytes interleaved with NULs), so a
/// UTF-8-first decode handed the importer NUL-laden cells. Ordinary
/// UTF-8 text does not match the UTF-16 shape (a majority of NUL high
/// bytes on one side, none on the other), so it is unaffected.
pub(crate) fn decode_data_bytes(bytes: Vec<u8>) -> String {
    if bytes.starts_with(&[0xff, 0xfe])
        || bytes.starts_with(&[0xfe, 0xff])
        || looks_like_utf16(&bytes)
    {
        return decode_utf16_fallback(&bytes);
    }
    match String::from_utf8(bytes) {
        Ok(text) => text.strip_prefix('\u{feff}').unwrap_or(&text).to_owned(),
        Err(err) => err.into_bytes().iter().map(|&b| windows_1252_char(b)).collect(),
    }
}

/// Whether BOM-less bytes have the UTF-16 shape (even length, NUL high
/// bytes on one side of most pairs, printable lows on the other).
/// Sweep 105: the majority rule, matching `decode_utf16_fallback`'s own
/// no-BOM test — the old all-pairs strictness contradicted the decoder,
/// so its majority branch was unreachable and BOM-less UTF-16 with any
/// character above U+00FF (e.g. €, high byte 0x20) fell through to
/// windows-1252 as garbage with embedded NULs.
pub(crate) fn looks_like_utf16(bytes: &[u8]) -> bool {
    if bytes.len() < 4 || !bytes.len().is_multiple_of(2) {
        return false;
    }
    let pairs = bytes.len() / 2;
    let odd_nuls = bytes[1..].iter().step_by(2).filter(|b| **b == 0).count();
    let even_nuls = bytes.iter().step_by(2).filter(|b| **b == 0).count();
    (odd_nuls * 2 > pairs && even_nuls == 0) || (even_nuls * 2 > pairs && odd_nuls == 0)
}

/// One windows-1252 byte as a char: ASCII and Latin-1 identity, with
/// the 0x80–0x9F range mapped to its punctuation/printable code points
/// (the five undefined slots map to the C1 controls, as browsers do).
pub(crate) fn windows_1252_char(byte: u8) -> char {
    const HIGH: [char; 32] = [
        '\u{20ac}', '\u{0081}', '\u{201a}', '\u{0192}', '\u{201e}', '\u{2026}', '\u{2020}', '\u{2021}',
        '\u{02c6}', '\u{2030}', '\u{0160}', '\u{2039}', '\u{0152}', '\u{008d}', '\u{017d}', '\u{008f}',
        '\u{0090}', '\u{2018}', '\u{2019}', '\u{201c}', '\u{201d}', '\u{2022}', '\u{2013}', '\u{2014}',
        '\u{02dc}', '\u{2122}', '\u{0161}', '\u{203a}', '\u{0153}', '\u{009d}', '\u{017e}', '\u{0178}',
    ];
    if (0x80..0xa0).contains(&byte) {
        HIGH[(byte - 0x80) as usize]
    } else {
        byte as char
    }
}

pub(crate) fn read_text_with_bom(path: String, allowed: &[&str]) -> Result<String, String> {
    read_file_text(&path, allowed, false)
}

/// A data file's text (B-22): like `read_text_with_bom`, but a
/// non-UTF-8 data file (windows-1252, UTF-16) is decoded instead of
/// refused — project/Prism files keep the strict UTF-8 rule above.
pub(crate) fn read_data_text_with_bom(path: String, allowed: &[&str]) -> Result<String, String> {
    read_file_text(&path, allowed, true)
}

/// B-61 (F2): the read-stage cap — the same 64 MiB as `MAX_IMPORT_CHARS`
/// in `src/lib/tabular-import.ts`. That cap sits in the JS parser, after
/// the bytes are already in memory; the shell refuses oversized files
/// BEFORE allocating, so a multi-GB file is a clean error, not an OOM at
/// `fs::read`. Bytes, not chars: a 64 MiB byte file decodes to at most
/// 64 M chars, so nothing the JS parser would accept is refused here.
pub(crate) const MAX_READ_BYTES: u64 = 64 * 1024 * 1024;

/// The project-file read cap: a project Titer itself saved must stay
/// reopenable, so `.hlx`/`.pzt`/`.pzm` reads allow far more than the
/// 64 MiB data-import cap (a duplicated table can legitimately push a
/// project past it — saving then refusing to reopen was the trap).
/// The write path mirrors this bound (`MAX_PROJECT_FILE_BYTES` in
/// native.ts) and refuses oversized project text BEFORE reporting a
/// successful save. Still a real cap: a multi-GB "project" is refused
/// at stat, not allocated.
pub(crate) const MAX_PROJECT_READ_BYTES: u64 = 512 * 1024 * 1024;

/// Read a file's bytes, refusing anything over `MAX_READ_BYTES` before
/// allocating for it (B-61/F2). The length comes from the file's metadata,
/// so a multi-GB file is refused at `stat`; the read itself is also
/// bounded with `take`, so a file that grows between the stat and the
/// read can't OOM the shell either. The error mirrors the JS import cap's
/// wording (`MAX_IMPORT_CHARS` in `src/lib/tabular-import.ts`), so the
/// page reports an oversized file instead of the app dying. A missing
/// file stays "not found: <path>" (the page tells it apart from a
/// refusal — see `isGoneReadError` in `src/store/use-document.ts`).
pub(crate) fn read_capped_bytes(canonical: &Path, display: &str) -> Result<Vec<u8>, String> {
    read_capped_bytes_with_cap(canonical, display, MAX_READ_BYTES)
}

/// `read_capped_bytes` under an explicit cap (the project read path uses
/// `MAX_PROJECT_READ_BYTES`): same stat-then-bounded-read shape, same
/// "not found:" distinction for a missing file.
pub(crate) fn read_capped_bytes_with_cap(
    canonical: &Path,
    display: &str,
    cap: u64,
) -> Result<Vec<u8>, String> {
    use std::io::Read as _; // `take` below
    let file = fs::File::open(canonical).map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            format!("not found: {display}")
        } else {
            e.to_string()
        }
    })?;
    let len = file.metadata().map_err(|e| e.to_string())?.len();
    if len > cap {
        return Err(oversize_read_error_cap(cap));
    }
    // Bound the read itself: a file that grows after the stat above
    // still can't make this allocate past the cap (+1, to detect it).
    let mut capped = file.take(cap + 1);
    let mut bytes = Vec::with_capacity(len as usize);
    std::io::Read::read_to_end(&mut capped, &mut bytes).map_err(|e| e.to_string())?;
    if bytes.len() as u64 > cap {
        return Err(oversize_read_error_cap(cap));
    }
    Ok(bytes)
}

pub(crate) fn oversize_read_error_cap(cap: u64) -> String {
    format!("This file is too large to read — over {cap} bytes. Split it or trim it, then try again.")
}

/// Seq 702: a Prism-native project container's magic — a Prism 10+
/// project is a ZIP (the `.prism` reader's format), older Prism binary
/// files are OLE2 compound files. Titer's own `.pzt`/`.pzm` are JSON
/// text and never start with either.
pub(crate) fn is_prism_container(bytes: &[u8]) -> bool {
    const ZIP_MAGICS: [&[u8]; 3] = [b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08"];
    const OLE2_MAGIC: &[u8] = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1";
    ZIP_MAGICS.iter().any(|magic| bytes.starts_with(magic)) || bytes.starts_with(OLE2_MAGIC)
}

/// The read cap for one canonical file (sweep 131 Low #12): project
/// files Titer itself saved (`.hlx`/`.pzt`/`.pzm`, strict UTF-8) read
/// under the 512 MiB project cap so a saved project stays reopenable;
/// everything else — data imports and the `.pzfx` Prism import, which
/// previously inherited the project cap merely by sharing the
/// strict-UTF-8 path — keeps the 64 MiB import cap, matching
/// `read_prism_bytes` for `.prism`/`.pzf`.
pub(crate) fn read_cap_for(canonical: &Path, fallback_decode: bool) -> u64 {
    let ext = canonical
        .extension()
        .and_then(|ext| ext.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    if !fallback_decode && matches!(ext.as_str(), "hlx" | "pzt" | "pzm") {
        MAX_PROJECT_READ_BYTES
    } else {
        MAX_READ_BYTES
    }
}

pub(crate) fn read_file_text(path: &str, allowed: &[&str], fallback_decode: bool) -> Result<String, String> {
    let canonical = canonical_checked_path(path, allowed)?;
    let cap = read_cap_for(&canonical, fallback_decode);
    let bytes = read_capped_bytes_with_cap(&canonical, path, cap)?;
    if fallback_decode {
        return Ok(decode_data_bytes(bytes));
    }
    // Seq 702: a Prism-native `.pzt`/`.pzm` is binary, so it can never
    // reach the page as text to be explained there. Mark it by content
    // (the container magic, not the extension alone); the page turns
    // the marker into the clear message (`prismTemplateReadMessage` in
    // src/lib/template.ts).
    let ext = canonical
        .extension()
        .and_then(|ext| ext.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    if (ext == "pzt" || ext == "pzm") && is_prism_container(&bytes) {
        return Err(format!("prism-template: {path}"));
    }
    let text = String::from_utf8(bytes).map_err(|_| format!("not UTF-8: {path}"))?;
    Ok(text.strip_prefix('\u{feff}').unwrap_or(&text).to_owned())
}

/// Reads a project file's text off the main thread (seq 248): a sync
/// command runs on macOS's main thread via the WKWebView URL-scheme
/// handler, and the first read of a file under ~/Documents (or
/// ~/Desktop, ~/Downloads) blocks in `open()` on a TCC consent prompt
/// until the user answers — parking the main thread and wedging the whole
/// app (no windows, no job claims, 0% CPU). `spawn_blocking` parks a
/// blocking-pool thread instead; the app stays responsive.
#[tauri::command]
pub(crate) async fn read_text(path: String) -> Result<String, String> {
    // FCS Lane C: `.wsp` (FlowJo workspace XML) rides the same strict
    // UTF-8 read; its cap stays the 64 MiB import bound (`read_cap_for`
    // only grants the project bound to hlx/pzt/pzm).
    tokio::task::spawn_blocking(move || read_text_with_bom(path, &["hlx", "pzt", "pzm", "wsp"]))
        .await
        .map_err(|e| e.to_string())?
}

/// A Prism `.pzfx` file's text, for import. Only `.pzfx` — project files
/// (`.hlx`, `.pzt`, `.pzm`) go through `read_text`. Async, like
/// `read_text` (seq 248): a TCC-blocked read must never park the main thread.
/// Capped at the 64 MiB import bound (`read_cap_for`), not the 512 MiB
/// project bound (sweep 131 Low #12).
#[tauri::command]
pub(crate) async fn read_prism_text(path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || read_text_with_bom(path, &["pzfx"]))
        .await
        .map_err(|e| e.to_string())?
}

/// A Prism `.prism` or `.pzf` file's bytes, for import — a `.prism` file is
/// a ZIP and a `.pzf` file is binary, so text won't do for either. Base64,
/// not a JSON number array: a 40 MB file would be a 40 M-number array the
/// webview would have to parse one number at a time.
/// Async, like `read_text` (seq 248): a TCC-blocked read must never park
/// the main thread.
/// Seq 329: `.pzm` is admitted too — a Prism ZIP-format method file is a
/// Prism project in a ZIP, read here as bytes so Apply Method can convert
/// it through the `.prism` reader (a Titer `.pzm` is text and never comes
/// this way; a Prism `.pzt` still refuses at the text read).
#[tauri::command]
pub(crate) async fn read_prism_bytes(path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let canonical = canonical_checked_path(&path, &["prism", "pzf", "pzm"])?;
        read_capped_bytes(&canonical, &path).map(|bytes| BASE64.encode(bytes))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The linked-image containment boundary, on canonical paths: a read is
/// allowed when the user picked the (absolute) file in Titer itself
/// (`approved_absolute` — consent stamped at Link/Locate time), or when
/// the canonical target sits inside the canonical project file's
/// folder. A project-supplied path alone — relative escaping via `..`,
/// an absolute path another party saved into the project, or one an
/// MCP client chose programmatically — never authorizes the read:
/// escapes are refused loudly, never silently rebased into the project.
///
/// Trust boundary, stated plainly (sweep 131 Med #2): Rust cannot
/// verify the pick — the Link/Locate panel is shown by the JS side
/// through the dialog plugin, so `approved_absolute` arrives as a
/// caller-asserted boolean, not proof of consent. The guarantee
/// therefore rests on the TS side stamping it only at pick time and
/// stripping it from project files on load, so a path another party
/// saved cannot carry its own approval in. What Rust enforces
/// regardless: the approval counts only for an absolute given path
/// (a relative escape can never be approved into validity), the
/// image-extension allowlist on the canonical target, and the read
/// cap. Requiring project containment unconditionally would break
/// legitimately picked images outside the project folder, which is
/// the feature this flag exists for; a Rust-side pick registry (the
/// panel moving behind a Rust command that records picked paths) is
/// the stronger fix if the threat model ever demands it.
pub(crate) fn linked_image_read_allowed(
    canonical_target: &Path,
    canonical_project_file: &Path,
    approved_absolute: bool,
    given_is_absolute: bool,
) -> bool {
    if approved_absolute && given_is_absolute {
        return true;
    }
    match canonical_project_file.parent() {
        Some(dir) => canonical_target.starts_with(dir),
        None => false,
    }
}

/// A linked figure image's bytes (seq 725), for display and for
/// embedding at export. Image extensions only, base64 like
/// `read_prism_bytes`, capped by `read_capped_bytes`, and contained by
/// `linked_image_read_allowed` (project folder, or a user-picked
/// absolute target). Async, like `read_text` (seq 248).
#[tauri::command]
pub(crate) async fn read_image_bytes(
    path: String,
    project_path: Option<String>,
    approved_absolute: bool,
) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let canonical = canonical_checked_path(
            &path,
            &["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "tif", "tiff"],
        )?;
        let given_is_absolute = Path::new(&path).is_absolute();
        let allowed = if approved_absolute && given_is_absolute {
            true
        } else {
            match &project_path {
                Some(project) => {
                    let project_canonical = fs::canonicalize(project).map_err(|e| {
                        format!("refused: the project file “{project}” can't be located to check the linked image against ({e})")
                    })?;
                    linked_image_read_allowed(&canonical, &project_canonical, approved_absolute, given_is_absolute)
                }
                None => false,
            }
        };
        if !allowed {
            return Err(format!(
                "refused: the linked image “{path}” is outside the project folder and was not picked in Titer — a path stored in a project file doesn't by itself permit reading that file. Move the image into the project folder, or locate it again with Link/Locate."
            ));
        }
        read_capped_bytes(&canonical, &path).map(|bytes| BASE64.encode(bytes))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The shell process's working directory, for resolving relative
/// MCP/script save targets against the folder the native writer would
/// use (a relative write lands relative to this directory).
#[tauri::command]
pub(crate) fn app_current_dir() -> Result<String, String> {
    std::env::current_dir()
        .map(|p| p.to_string_lossy().into_owned())
        .map_err(|e| e.to_string())
}

/// A data file's (`.csv`, `.tsv`, `.txt`, `.dat`, `.prn`) text, for import. Only those —
/// `.xlsx` goes through `read_data_bytes` (a ZIP, so text won't do), and
/// project files (`.hlx`, `.pzt`, `.pzm`) through `read_text`. Async, like
/// `read_text` (seq 248): a TCC-blocked read must never park the main thread.
#[tauri::command]
pub(crate) async fn read_data_text(path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || read_data_text_with_bom(path, &["csv", "tsv", "txt", "dat", "prn"]))
        .await
        .map_err(|e| e.to_string())?
}

/// Raw workbook, CSV and Office-document bytes for import, digest comparison and relink. Base64, like
/// `read_prism_bytes`: a JSON number array would make the webview parse a
/// large file one number at a time. Async, like `read_text` (seq 248): a
/// TCC-blocked read must never park the main thread.
#[tauri::command]
pub(crate) async fn read_data_bytes(path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let canonical = canonical_checked_path(&path, &["xlsx", "csv", "docx", "pptx"])?;
        read_capped_bytes(&canonical, &path).map(|bytes| BASE64.encode(bytes))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Extensions the export-preflight inspector reads (sweep 176 D2):
/// exactly the formats `titer_inspect_export_preflight` accepts.
/// Kept separate from `read_data_bytes` so widening preflight does
/// not widen every data/office read to PDF/EPS/TIFF.
pub(crate) const PREFLIGHT_READ_EXTENSIONS: &[&str] = &["pdf", "eps", "tif", "tiff"];

/// An exported figure file's bytes for journal print-preflight
/// inspection (`.pdf`/`.eps`/`.tif`/`.tiff` only), base64 like
/// `read_data_bytes`, canonical-checked and capped the same way.
/// Async, like `read_text` (seq 248).
#[tauri::command]
pub(crate) async fn read_preflight_bytes(path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let canonical = canonical_checked_path(&path, PREFLIGHT_READ_EXTENSIONS)?;
        read_capped_bytes(&canonical, &path).map(|bytes| BASE64.encode(bytes))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Extensions `write_file` may write: every format the app saves or
/// exports, including the table-export formats the MCP tools advertise
/// (csv/xlsx/txt/xml). A format missing here fails at the gate before its
/// writer runs (v1.6 BUG D: xlsx was missing, so every xlsx export failed).
pub(crate) const WRITE_FILE_EXTENSIONS: &[&str] = &[
    "hlx", "prism", "pzt", "pzm", "pzfx", "png", "jpg", "jpeg", "svg", "pdf", "tif", "tiff", "bmp", "eps", "csv", "txt", "xlsx",
    "xml", "docx", "pptx", "wsp", "fcs", "r", "zip", "json",
];

/// Sweep 175 C14: `zip`/`json` joined WRITE_FILE_EXTENSIONS for the
/// RO-Crate archive and provenance manifest, but that widened
/// `write_file` to overwriting ANY .json (including the app's own
/// auth.json / consent records) with arbitrary bytes. Scope the two:
/// a .json write must carry JSON and must never name an app record;
/// a .zip write must carry ZIP bytes. Other extensions are unchanged.
fn check_write_payload(path: &str, data: &[u8]) -> Result<(), String> {
    let ext = Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase);
    match ext.as_deref() {
        Some("json") => {
            let name = Path::new(path)
                .file_name()
                .map(|n| n.to_string_lossy().to_ascii_lowercase())
                .unwrap_or_default();
            // Derived from the record constants themselves (sweep
            // 176 D3): the hand-kept list missed the consent and
            // discovery records, so an export could clobber them.
            const APP_RECORDS: &[&str] = &[
                crate::ai::HOSTED_CONNECTION_FILE,
                crate::ai::LEGACY_HOSTED_CONNECTION_FILE,
                crate::ai::LEGACY_KEYCHAIN_CLEANUP_FILE,
                crate::ai_chat_tools::CHAT_TOOLS_FILE,
                crate::mcp::ALLOWLIST_FILE,
                crate::mcp::OPT_IN_FILE,
                crate::mcp::DISCOVERY_FILE,
                crate::mcp::FEEDBACK_CONSENT_FILE,
                crate::mcp::ERROR_LOG_CONSENT_FILE,
            ];
            if APP_RECORDS.contains(&name.as_str()) {
                return Err(format!(
                    "refused: {name} is one of Titer's own records and can't be overwritten by an export"
                ));
            }
            if serde_json::from_slice::<serde_json::Value>(data).is_err() {
                return Err("refused: a .json export must contain JSON".to_string());
            }
            Ok(())
        }
        Some("zip") => {
            if data.starts_with(b"PK\x03\x04") || data.starts_with(b"PK\x05\x06") {
                Ok(())
            } else {
                Err("refused: a .zip export must contain ZIP bytes".to_string())
            }
        }
        _ => Ok(()),
    }
}

/// Create an export folder (and its parents) for a bulk export batch:
/// the dialogs default to a `<project-stem> Exports` folder that may not
/// exist yet, and `write_file` deliberately does not create parents
/// (sweep 139 — the first bulk export into the default folder failed
/// every write). Async on the blocking pool, like `write_file`: creating
/// a folder under ~/Documents can block on a macOS TCC prompt.
#[tauri::command]
pub(crate) async fn create_export_dir(path: String) -> Result<(), String> {
    if path.trim().is_empty() {
        return Err("missing export folder".to_string());
    }
    tokio::task::spawn_blocking(move || {
        fs::create_dir_all(Path::new(&path)).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Writes the raw request body to the (URL-encoded) `path` header, atomically.
/// Async (seq 248): a save into ~/Documents, ~/Desktop or ~/Downloads can
/// block in `open()` on a macOS TCC consent prompt, which would park the
/// main thread if this were a sync command — so the write runs on a
/// blocking-pool thread. Only the header/body are read here (no I/O).
#[tauri::command]
pub(crate) async fn write_file(request: Request<'_>) -> Result<(), String> {
    let header = request.headers().get("path").and_then(|v| v.to_str().ok()).ok_or("missing path")?;
    let path = percent_encoding::percent_decode_str(header).decode_utf8().map_err(|e| e.to_string())?.into_owned();
    check_extension(&path, WRITE_FILE_EXTENSIONS)?;
    let InvokeBody::Raw(data) = request.body() else { return Err("expected raw bytes".into()) };
    check_write_payload(&path, data)?;
    let data = data.clone();
    tokio::task::spawn_blocking(move || write_atomically(Path::new(&path), &data))
        .await
        .map_err(|e| e.to_string())?
}

/// A temp file renamed over `path`, so a save is never left half-written: its bytes are
/// on the disk (`sync_all`, a full flush on macOS) before the name points at them, and the
/// parent directory is synced too, so the rename itself — not just the bytes — survives
/// a power cut. The temp name is unique per write (pid + counter): two concurrent saves
/// to the same path used to share one `<name>.tmp` file, and `File::create` truncates —
/// so an autosave racing a manual save could interleave bytes before the rename.
/// `pub(crate)`: the FCS export command (`flow_export.rs`) writes through it too, and
/// `backup` / `cloud` share the temp-name and dir-sync helpers below.
pub(crate) fn write_atomically(path: &Path, data: &[u8]) -> Result<(), String> {
    // Seq 947 (safer saving): a read-only target must fail loud, not
    // be silently replaced — rename(2) over a 0444 file succeeds
    // whenever the directory is writable, so without this check a
    // "read-only" project saved without a word and lost its
    // protection. The caller's dirty state survives the refusal.
    let existing = fs::metadata(path).ok();
    if let Some(meta) = &existing {
        if meta.permissions().readonly() {
            return Err(format!(
                "{} is read-only — save to another name or make it writable first.",
                path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
            ));
        }
    }
    let tmp = unique_tmp_path(path);
    let write = || -> std::io::Result<()> {
        let mut file = fs::File::create(&tmp)?;
        std::io::Write::write_all(&mut file, data)?;
        // Seq 947: the temp file carries default permissions, so the
        // rename used to strip a restrictive mode (0600 -> 0644) on
        // every save. Carry the existing file's permission bits
        // (never setuid/setgid/sticky) onto the temp before renaming.
        // Sweep 146: chmod BEFORE the fsync — syncing first left the
        // mode change itself unsynced, so a power cut after the
        // rename could resurrect the temp's default mode.
        #[cfg(unix)]
        if let Some(meta) = &existing {
            use std::os::unix::fs::PermissionsExt;
            let mode = meta.permissions().mode() & 0o777;
            fs::set_permissions(&tmp, fs::Permissions::from_mode(mode))?;
        }
        file.sync_all()?;
        fs::rename(&tmp, path)?;
        sync_parent_dir(path);
        Ok(())
    };
    write().map_err(|e| {
        let _ = fs::remove_file(&tmp); // a failed save leaves nothing behind
        e.to_string()
    })
}

/// Counter for `unique_tmp_path`: process-wide, so no two atomic writes —
/// even on different threads — ever share a temp name.
static ATOMIC_WRITE_COUNTER: AtomicU64 = AtomicU64::new(0);

/// A temp path beside `path` that no other write can share: `<name>.tmp-<pid>-<n>`.
/// Same directory as the target, so the rename stays atomic; the pid + counter
/// suffix is what keeps concurrent writes to one path from truncating each
/// other's temp file (the old fixed `<name>.tmp` did exactly that).
pub(crate) fn unique_tmp_path(path: &Path) -> PathBuf {
    let n = ATOMIC_WRITE_COUNTER.fetch_add(1, Ordering::Relaxed);
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    path.with_file_name(format!("{name}.tmp-{}-{n}", std::process::id()))
}

/// Best-effort fsync of the directory holding `path`: without it, the file
/// data is durable but the rename itself may not be, and a power cut right
/// after can leave the old name (or no name) in place. Unix only — opening
/// a directory to fsync it is not a thing on Windows, where the rename is
/// journaled instead. Never fails the caller: durability is best-effort
/// here, the write itself already succeeded.
pub(crate) fn sync_parent_dir(path: &Path) {
    #[cfg(unix)]
    if let Some(parent) = path.parent() {
        if let Ok(dir) = fs::File::open(parent) {
            let _ = dir.sync_all();
        }
    }
    #[cfg(not(unix))]
    let _ = path;
}

/// Moves a project file on disk: File ▸ Rename… (same folder) and Move To…
/// (a new folder) share it. The destination must not exist — a collision is
/// an error, never an overwrite — and the source must exist. The format
/// never changes with the name: the destination keeps the source's
/// extension. A cross-device move (another volume) falls back to copy +
/// delete, since rename(2) can't cross devices. Async, on the blocking
/// pool (same class as seq 248's `write_file`: a move into ~/Documents or
/// ~/Desktop can block on a macOS TCC consent prompt).
#[tauri::command]
pub(crate) async fn move_file(from: String, to: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || move_file_blocking(&from, &to))
        .await
        .map_err(|e| e.to_string())?
}

/// Lists the `.pzt` template files directly inside a folder (seq 167
/// remainder, M6): the Welcome dialog's shared-template gallery. Only the
/// folder itself — never its subfolders — and only `.pzt` files, in name
/// order. A missing or unreadable folder is an error, never a silent
/// empty gallery. Async, on the blocking pool (seq 248's class: a read
/// under ~/Documents or ~/Desktop can block on a macOS TCC consent prompt).
#[tauri::command]
pub(crate) async fn list_template_files(path: String) -> Result<Vec<String>, String> {
    tokio::task::spawn_blocking(move || {
        let mut files = Vec::new();
        let entries = fs::read_dir(&path).map_err(|e| e.to_string())?;
        for entry in entries {
            let entry = entry.map_err(|e| e.to_string())?;
            let file_type = entry.file_type().map_err(|e| e.to_string())?;
            if !file_type.is_file() {
                continue;
            }
            let file_path = entry.path();
            if file_path.extension().map(|ext| ext.eq_ignore_ascii_case("pzt")).unwrap_or(false) {
                files.push(file_path.to_string_lossy().into_owned());
            }
        }
        files.sort();
        Ok(files)
    })
    .await
    .map_err(|e| e.to_string())?
}

pub(crate) fn move_file_blocking(from: &str, to: &str) -> Result<(), String> {
    // Gated like every other file command: only a file type Titer itself
    // reads or writes may move — the extension-equality check below then
    // keeps the format across the rename.
    check_extension(from, WRITE_FILE_EXTENSIONS)?;
    let from_path = Path::new(from);
    let to_path = Path::new(to);
    if !from_path.exists() {
        return Err("The file couldn't be found. It may have been moved or deleted.".into());
    }
    if to_path.exists() {
        if is_case_only_rename(from_path, to_path)? {
            return fs::rename(from_path, to_path).map_err(|e| e.to_string());
        }
        return Err(collision_error(to_path));
    }
    if !extensions_match(from_path, to_path) {
        return Err("The file keeps its extension — renaming never changes the format.".into());
    }
    // No-overwrite, decided by the kernel where possible: `hard_link`
    // fails with AlreadyExists when the destination exists instead of
    // overwriting it — `rename(2)` would clobber a file created after
    // the exists() check above, so the check alone can never hold the
    // "a collision is an error, never an overwrite" contract. Same
    // filesystem only; a cross-device link fails with CrossesDevices
    // and falls through to copy + delete below.
    match fs::hard_link(from_path, to_path) {
        Ok(()) => {
            // The file now exists at both paths; if removing the old
            // name fails, the new link goes away too (best effort) so a
            // failed move never leaves a duplicate behind.
            if let Err(e) = fs::remove_file(from_path) {
                let _ = fs::remove_file(to_path);
                return Err(e.to_string());
            }
            Ok(())
        }
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => Err(collision_error(to_path)),
        Err(e) if e.kind() == std::io::ErrorKind::CrossesDevices => {
            move_file_cross_device(from_path, to_path)
        }
        Err(_) => {
            // Filesystems that refuse hard links outright (some network
            // / FAT volumes, or a hardened kernel's protected-hardlink
            // rule): fall back to rename after a fresh exists check.
            // The check-then-rename window is narrowed to this call,
            // but on Unix rename(2) still overwrites a destination
            // created inside it — std offers no no-replace rename, so
            // this is the best the platform gives here.
            if to_path.exists() {
                return Err(collision_error(to_path));
            }
            fs::rename(from_path, to_path).map_err(|e| e.to_string())
        }
    }
}

/// On a case-insensitive volume the requested spelling resolves to the
/// source, even though there is no separate destination directory entry.
pub(crate) fn is_case_only_rename(from: &Path, to: &Path) -> Result<bool, String> {
    let (Some(parent), Some(source), Some(destination)) =
        (from.parent(), from.file_name(), to.file_name())
    else {
        return Ok(false);
    };
    if to.parent() != Some(parent) || source == destination || !names_equal_folded(source, destination) {
        return Ok(false);
    }
    let directory = if parent.as_os_str().is_empty() { Path::new(".") } else { parent };
    let mut found_source = false;
    for entry in fs::read_dir(directory).map_err(|e| e.to_string())? {
        let name = entry.map_err(|e| e.to_string())?.file_name();
        // Exact match only: a distinct file spelled exactly like the
        // destination is still a real collision, even though a
        // differently-cased spelling of the source is not.
        if name == destination {
            return Ok(false);
        }
        // Folded: `from` may arrive spelled with different case than the
        // on-disk entry, and that must not defeat a legitimate rename.
        found_source |= names_equal_folded(&name, source);
    }
    Ok(found_source)
}

/// Case-insensitive file-name comparison with full Unicode folding:
/// `eq_ignore_ascii_case` is ASCII-only, so a non-ASCII case-only
/// rename (`café.hlx` → `CAFÉ.hlx`) was rejected as a collision on a
/// case-insensitive volume. `str::to_lowercase` folds per character
/// (`É` → `é`). Non-UTF-8 names fall back to ASCII-only folding — the
/// old `eq_ignore_ascii_case` behaviour — so an ASCII case-only rename
/// of a non-UTF-8 name (`caf\xe9.hlx` → `CAF\xe9.hlx`) still counts;
/// exact bytes would have regressed it to "already exists".
pub(crate) fn names_equal_folded(a: &OsStr, b: &OsStr) -> bool {
    match (a.to_str(), b.to_str()) {
        (Some(a), Some(b)) => a.to_lowercase() == b.to_lowercase(),
        _ => a.eq_ignore_ascii_case(b),
    }
}

/// The "name is taken" error for a move destination, shared by every
/// collision return so the wording stays identical.
pub(crate) fn collision_error(to_path: &Path) -> String {
    let name = to_path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    format!("A file named “{name}” already exists there. Choose a different name.")
}

/// Cross-device move: copy + delete, since rename(2) can't cross
/// devices. If the copy fails partway, or the delete of the source
/// fails, the copied destination is removed again (best effort) before
/// the error returns — otherwise the file exists at both paths while
/// the caller believes the move failed.
pub(crate) fn move_file_cross_device(from_path: &Path, to_path: &Path) -> Result<(), String> {
    // Fresh exists check, like the rename fallback above: a file created
    // at the destination after the top-level check would otherwise be
    // silently truncated by the copy — the exact outcome the hard_link
    // path was added to make impossible. The check-then-copy window is
    // narrowed to this call, but a destination created inside it still
    // races us — std offers no no-replace copy, so this is the best the
    // platform gives here.
    if to_path.exists() {
        return Err(collision_error(to_path));
    }
    if let Err(e) = fs::copy(from_path, to_path) {
        let _ = fs::remove_file(to_path);
        return Err(e.to_string());
    }
    if let Err(e) = fs::remove_file(from_path) {
        let _ = fs::remove_file(to_path);
        return Err(e.to_string());
    }
    Ok(())
}

/// The source and destination extensions, equal ignoring ASCII case:
/// `Data.HLX` → `Data.hlx` keeps the format, and `check_extension`
/// lowercases too, so the rename must not be stricter than the gate.
/// Non-UTF-8 names fall back to exact bytes.
pub(crate) fn extensions_match(from_path: &Path, to_path: &Path) -> bool {
    match (from_path.extension(), to_path.extension()) {
        (Some(a), Some(b)) => match (a.to_str(), b.to_str()) {
            (Some(a), Some(b)) => a.eq_ignore_ascii_case(b),
            _ => a == b,
        },
        (None, None) => true,
        _ => false,
    }
}

#[cfg(test)]
mod fd_lane_tests {
    use super::*;

    fn utf16le(text: &str) -> Vec<u8> {
        text.encode_utf16().flat_map(|u| u.to_le_bytes()).collect()
    }

    #[test]
    fn bom_less_utf16le_decodes_as_text_not_nul_cells() {
        // ASCII + NUL interleave is valid UTF-8 — the regression was
        // returning it verbatim with embedded NULs.
        assert_eq!(decode_data_bytes(utf16le("a,b\n1,2")), "a,b\n1,2");
    }

    #[test]
    fn bom_less_utf16be_decodes_as_text() {
        let bytes: Vec<u8> = "ab".encode_utf16().flat_map(|u| u.to_be_bytes()).collect();
        assert_eq!(decode_data_bytes(bytes), "ab");
    }

    #[test]
    fn ordinary_utf8_and_bom_utf8_unchanged() {
        assert_eq!(decode_data_bytes("héllo".as_bytes().to_vec()), "héllo");
        assert_eq!(decode_data_bytes(vec![0xef, 0xbb, 0xbf, b'a']), "a");
        assert_eq!(decode_data_bytes(b"plain,csv\n1,2".to_vec()), "plain,csv\n1,2");
    }

    #[test]
    fn project_cap_exceeds_data_cap_and_with_cap_refuses() {
        const { assert!(MAX_PROJECT_READ_BYTES > MAX_READ_BYTES) };
        let path = std::env::temp_dir().join(format!("titer-fd-cap-{}", std::process::id()));
        fs::write(&path, b"12345678").unwrap();
        let refused = read_capped_bytes_with_cap(&path, "cap-test", 4).unwrap_err();
        assert!(refused.contains("over 4 bytes"), "{refused}");
        let ok = read_capped_bytes_with_cap(&path, "cap-test", 1024).unwrap();
        assert_eq!(ok, b"12345678");
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn containment_allows_inside_or_user_picked_absolute_only() {
        let project = Path::new("/lab/proj/p.hlx");
        // Inside the project folder: allowed unapproved.
        assert!(linked_image_read_allowed(Path::new("/lab/proj/img.png"), project, false, true));
        assert!(linked_image_read_allowed(Path::new("/lab/proj/sub/img.png"), project, false, false));
        // Outside, unapproved (project-supplied or MCP-chosen): refused.
        assert!(!linked_image_read_allowed(Path::new("/lab/evil.png"), project, false, true));
        assert!(!linked_image_read_allowed(Path::new("/etc/pic.png"), project, false, true));
        // Outside but user-picked absolute in Titer: allowed.
        assert!(linked_image_read_allowed(Path::new("/elsewhere/pic.png"), project, true, true));
        // Approval on a RELATIVE given path does not authorize an escape.
        assert!(!linked_image_read_allowed(Path::new("/lab/evil.png"), project, true, false));
    }

    #[cfg(unix)]
    #[test]
    fn atomic_save_preserves_permissions_and_refuses_readonly_seq947() {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("titer-seq947-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("dose.hlx");
        fs::write(&path, b"old").unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o600)).unwrap();
        write_atomically(&path, b"new").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"new");
        assert_eq!(
            fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o600,
            "a 0600 project must stay 0600 after save"
        );
        // Read-only: refuse loud, original whole, no temp left behind.
        fs::set_permissions(&path, fs::Permissions::from_mode(0o444)).unwrap();
        let err = write_atomically(&path, b"clobber").unwrap_err();
        assert!(err.contains("read-only"), "{err}");
        assert_eq!(fs::read(&path).unwrap(), b"new", "original intact after refusal");
        let leftovers: Vec<_> = fs::read_dir(&dir).unwrap().flatten().collect();
        assert_eq!(leftovers.len(), 1, "no temp file left: {leftovers:?}");
        fs::set_permissions(&path, fs::Permissions::from_mode(0o600)).unwrap();
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn write_payload_refuses_every_app_record_json() {
        // Sweep 176 D3: every *_FILE json record the app owns —
        // auth, consent, discovery (carries the MCP token),
        // allowlist/opt-in, chat tools, legacy cleanup — is refused
        // as an export target, case-insensitively, in any folder.
        for name in [
            crate::ai::HOSTED_CONNECTION_FILE,
            crate::ai::LEGACY_HOSTED_CONNECTION_FILE,
            crate::ai::LEGACY_KEYCHAIN_CLEANUP_FILE,
            crate::ai_chat_tools::CHAT_TOOLS_FILE,
            crate::mcp::ALLOWLIST_FILE,
            crate::mcp::OPT_IN_FILE,
            crate::mcp::DISCOVERY_FILE,
            crate::mcp::FEEDBACK_CONSENT_FILE,
            crate::mcp::ERROR_LOG_CONSENT_FILE,
        ] {
            assert!(
                check_write_payload(&format!("/exports/{name}"), b"{\"sharing\":true}").is_err(),
                "{name} must be refused"
            );
            assert!(
                check_write_payload(&format!("/exports/{}", name.to_ascii_uppercase()), b"{}").is_err(),
                "{name} must be refused case-insensitively"
            );
        }
        // Ordinary exports still pass; non-JSON .json and non-ZIP
        // .zip payloads stay refused.
        assert!(check_write_payload("/exports/provenance.json", b"{\"ok\":true}").is_ok());
        assert!(check_write_payload("/exports/provenance.json", b"not json").is_err());
        assert!(check_write_payload("/exports/crate.zip", b"PK\x03\x04rest").is_ok());
        assert!(check_write_payload("/exports/crate.zip", b"not zip").is_err());
        assert!(check_write_payload("/exports/figure.pdf", b"%PDF").is_ok());
    }

    #[test]
    fn preflight_reader_admits_exactly_the_preflight_formats() {
        // Sweep 176 D2: every format titer_inspect_export_preflight
        // accepts must pass its native reader, and nothing else may
        // ride along (the data reader's formats stay refused here).
        let dir = std::env::temp_dir().join(format!("titer-preflight-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        for ext in PREFLIGHT_READ_EXTENSIONS {
            let path = dir.join(format!("figure.{ext}"));
            fs::write(&path, b"x").unwrap();
            assert!(
                canonical_checked_path(path.to_str().unwrap(), PREFLIGHT_READ_EXTENSIONS).is_ok(),
                ".{ext} must be readable for preflight"
            );
        }
        for ext in ["xlsx", "csv", "docx", "pptx", "hlx", "json"] {
            let path = dir.join(format!("figure.{ext}"));
            fs::write(&path, b"x").unwrap();
            assert!(
                canonical_checked_path(path.to_str().unwrap(), PREFLIGHT_READ_EXTENSIONS).is_err(),
                ".{ext} must stay refused by the preflight reader"
            );
        }
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn pzfx_reads_under_import_cap_not_project_cap() {
        // Sweep 131 Low #12: .pzfx shared the strict-UTF-8 path and
        // silently inherited the 512 MiB project cap.
        assert_eq!(read_cap_for(Path::new("/x/a.pzfx"), false), MAX_READ_BYTES);
        assert_eq!(read_cap_for(Path::new("/x/a.PZFX"), false), MAX_READ_BYTES);
        assert_eq!(read_cap_for(Path::new("/x/a.hlx"), false), MAX_PROJECT_READ_BYTES);
        assert_eq!(read_cap_for(Path::new("/x/a.pzt"), false), MAX_PROJECT_READ_BYTES);
        assert_eq!(read_cap_for(Path::new("/x/a.csv"), true), MAX_READ_BYTES);
    }
}
