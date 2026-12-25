use super::*;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use std::ffi::OsStr;
use std::path::PathBuf;
use tauri::async_runtime::channel;

fn fixture(name: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("tests").join("testdata").join(name)
}

#[test]
fn read_prism_text_reads_a_pzfx_fixture() {
    let path = fixture("column.pzfx");
    let text = read_text_with_bom(path.to_string_lossy().into_owned(), &["pzfx"]).expect("column.pzfx should read");
    assert!(text.contains("GraphPadPrismFile"), "fixture should be a Prism file");
    assert!(text.contains("Data 1"), "fixture should contain the Data 1 table");
}

#[test]
fn read_prism_text_rejects_other_extensions() {
    for bad in ["column.txt", "column.hlx", "column.pzfx.bak", "column"] {
        let err = read_text_with_bom(fixture(bad).to_string_lossy().into_owned(), &["pzfx"])
            .expect_err(&format!("{bad} should be rejected"));
        assert!(err.contains("can't access"), "error should name the refusal: {err}");
    }
}

#[test]
fn read_prism_text_accepts_uppercase_pzfx() {
    // check_extension lowercases, so .PZFX is a Prism file too.
    assert!(check_extension("/tmp/x.PZFX", &["pzfx"]).is_ok());
}

#[test]
fn write_file_accepts_every_export_format() {
    // titer_export_table_data advertises csv/xlsx/txt/xml (mcp.rs) and the
    // graph/figure/office exports write png/svg/pdf/docx/pptx — the
    // write gate must accept all of them (v1.6 BUG D: xlsx was missing
    // from the inline list, so every xlsx export failed at the gate).
    for ext in ["csv", "xlsx", "txt", "xml", "png", "svg", "pdf", "docx", "pptx", "hlx", "pzfx", "zip", "json"] {
        assert!(
            check_extension(&format!("/tmp/x.{ext}"), WRITE_FILE_EXTENSIONS).is_ok(),
            "{ext} should be writable"
        );
    }
    assert!(check_extension("/tmp/x.exe", WRITE_FILE_EXTENSIONS).is_err());
}

#[test]
fn read_prism_text_reports_a_missing_file() {
    let err = read_text_with_bom(fixture("no-such-file.pzfx").to_string_lossy().into_owned(), &["pzfx"])
        .expect_err("missing file should error");
    assert!(!err.contains("can't access"), "missing file is an I/O error, not a refusal: {err}");
}

// ── FF-F11: a non-UTF-8 / BOM `.hlx` is not "gone" ───────────────────
// A file that exists but can't be read as UTF-8 must report a read
// error, never the missing-file error — the page tells a missing file
// from an unreadable one by the error's prefix, and only a missing file
// leaves Open Recent. A UTF-8 BOM is stripped before parsing, so a
// BOM `.hlx` opens instead of failing as "damaged".
#[test]
fn read_text_strips_bom() {
    let text = read_text_with_bom(fixture("bom.hlx").to_string_lossy().into_owned(), &["hlx", "pzt", "pzm"]).expect("bom.hlx should read");
    assert!(!text.starts_with('\u{feff}'), "BOM should be stripped: {text:?}");
    assert!(text.starts_with('{'), "text should start at the JSON: {text:?}");
}

#[test]
fn read_text_distinguishes_missing_from_unreadable() {
    let missing = read_text_with_bom(fixture("no-such-file.hlx").to_string_lossy().into_owned(), &["hlx", "pzt", "pzm"])
        .expect_err("missing file should error");
    assert!(missing.starts_with("not found:"), "missing file must say so: {missing}");
    let unreadable = read_text_with_bom(fixture("latin1.hlx").to_string_lossy().into_owned(), &["hlx", "pzt", "pzm"])
        .expect_err("non-UTF-8 file should error");
    assert!(!unreadable.starts_with("not found:"), "unreadable file is not missing: {unreadable}");
    assert!(unreadable.contains("UTF-8"), "unreadable file must say it isn't UTF-8: {unreadable}");
}

#[test]
fn read_text_marks_a_prism_container_template() {
    // Seq 702: synthetic Prism-container bytes (ZIP magic + filler;
    // no Prism-authored .pzt fixture exists yet, seq 701) under a
    // .pzt/.pzm name are marked for the page's clear message, while
    // the same bytes as .hlx and a Titer JSON .pzt are untouched.
    let dir = move_scratch_dir("prism-template");
    // The trailing \xff\xfe\x80\x81 matter: the bare ZIP header bytes
    // are all < 0x80, hence valid UTF-8, so the .hlx leg below would
    // read successfully instead of hitting the generic UTF-8 refusal.
    let zip = b"PK\x03\x04\x14\x00\x06\x00\x08\x00\xff\xfe\x80\x81".to_vec();
    for name in ["prism.pzt", "prism.pzm"] {
        let path = dir.join(name);
        fs::write(&path, &zip).expect("fixture write");
        let err = read_text_with_bom(path.to_string_lossy().into_owned(), &["hlx", "pzt", "pzm"])
            .expect_err("a Prism container must not read as text");
        assert!(err.starts_with("prism-template:"), "{name} must be marked: {err}");
    }
    let hlx = dir.join("prism.hlx");
    fs::write(&hlx, &zip).expect("fixture write");
    let err = read_text_with_bom(hlx.to_string_lossy().into_owned(), &["hlx", "pzt", "pzm"])
        .expect_err("binary .hlx must not read as text");
    assert!(err.contains("UTF-8"), "a binary .hlx keeps the generic refusal: {err}");
    let own = dir.join("titer.pzt");
    fs::write(&own, br#"{"app":"titer","project":{}}"#).expect("fixture write");
    assert!(
        read_text_with_bom(own.to_string_lossy().into_owned(), &["hlx", "pzt", "pzm"]).is_ok(),
        "Titer's own .pzt envelope reads as before"
    );
    let _ = fs::remove_dir_all(&dir);
}

// ── B-22/B-45/B-46 ───────────────────────────────────────────────
#[test]
fn decode_data_bytes_falls_back_to_windows_1252_and_utf16() {
    // Windows-1252: µ (0xB5), é (0xE9), ° (0xB0), € (0x80).
    assert_eq!(decode_data_bytes(b"a\xb5b\xe9 \xb0 \x80".to_vec()), "aµb\u{e9} \u{b0} \u{20ac}");
    // UTF-16LE with BOM.
    let le: Vec<u8> = "a,b\n1,2".encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
    let mut with_bom = vec![0xff, 0xfe];
    with_bom.extend(le);
    assert_eq!(decode_data_bytes(with_bom), "a,b\n1,2");
    // UTF-16BE with BOM.
    let be: Vec<u8> = "x\ty".encode_utf16().flat_map(|u| u.to_be_bytes()).collect();
    let mut with_bom_be = vec![0xfe, 0xff];
    with_bom_be.extend(be);
    assert_eq!(decode_data_bytes(with_bom_be), "x\ty");
    // BOM-less UTF-16 with a character above U+00FF (sweep 105):
    // the € high byte is not NUL, so the old all-pairs gate
    // misrouted this to windows-1252.
    let le_nobom: Vec<u8> = "a€b".encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
    assert_eq!(decode_data_bytes(le_nobom), "a€b");
    let be_nobom: Vec<u8> = "a€b".encode_utf16().flat_map(|u| u.to_be_bytes()).collect();
    assert_eq!(decode_data_bytes(be_nobom), "a€b");
    // Valid UTF-8 (with BOM) is unchanged apart from the BOM strip.
    assert_eq!(decode_data_bytes("\u{feff}héllobackend".as_bytes().to_vec()), "héllobackend");
}

#[test]
fn session_paths_round_trip_newlines_and_read_the_old_format() {
    let paths = vec![
        "/tmp/with\nnewline.hlx".to_string(),
        "/tmp/with:colon.hlx".to_string(),
        "C:\\data\\plain.hlx".to_string(),
    ];
    assert_eq!(session_paths(&encode_session_paths(&paths)), paths);
    // Pre-B-45 files were one path per line.
    assert_eq!(
        session_paths("/tmp/a.hlx\n/tmp/b.hlx"),
        vec!["/tmp/a.hlx".to_string(), "/tmp/b.hlx".to_string()]
    );
    assert!(session_paths("").is_empty());
}

// ── B-45/F4: a corrupt length landing mid-UTF-8-char is malformed ──
// `decode_session_paths` must return None, not panic, when the length
// lands inside a multi-byte char — its doc promises None for
// malformed input. "1:é.hlx": the length says 1 byte, so the slice
// would end after the first byte of 'é' (0xC3), mid-char.
#[test]
fn decode_session_paths_returns_none_for_a_length_landing_mid_char() {
    assert_eq!(decode_session_paths("1:é.hlx"), None);
    // A corrupt length past the end is malformed too, not a panic.
    assert_eq!(decode_session_paths("99:é.hlx"), None);
    // And a valid multi-byte path still round-trips.
    let paths = vec!["/tmp/é.hlx".to_string(), "/tmp/plain.hlx".to_string()];
    assert_eq!(decode_session_paths(&encode_session_paths(&paths)), Some(paths));
}

#[test]
fn canonical_checked_path_refuses_a_csv_link_to_another_extension() {
    let dir = move_scratch_dir("canonical-checked");
    let target = dir.join("secret.command");
    fs::write(&target, b"x").expect("fixture");
    let link = dir.join("data.csv");
    std::os::unix::fs::symlink(&target, &link).expect("symlink");
    let err = canonical_checked_path(&link.to_string_lossy(), &["csv", "txt"])
        .expect_err("a .csv link to a .command must be refused");
    assert!(err.contains("can't access"), "{err}");
    // A link whose target keeps an allowed extension passes.
    let good_target = dir.join("real.csv");
    fs::write(&good_target, b"a,b").expect("fixture");
    let good_link = dir.join("link.csv");
    std::os::unix::fs::symlink(&good_target, &good_link).expect("symlink");
    assert!(canonical_checked_path(&good_link.to_string_lossy(), &["csv"]).is_ok());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn project_path_key_matches_symlink_and_case_variant() {
    let dir = move_scratch_dir("path-key");
    let target = dir.join("Results.HLX");
    fs::write(&target, b"{}").expect("fixture");
    let link = dir.join("link.hlx");
    std::os::unix::fs::symlink(&target, &link).expect("symlink");
    assert_eq!(project_path_key(&link.to_string_lossy()), project_path_key(&target.to_string_lossy()));
    let _ = fs::remove_dir_all(&dir);
}

// Sweep 105: on a case-sensitive filesystem (Linux) two files that
// differ only by case are distinct projects — the key must not fold
// them together. (On macOS/Windows the fold is correct and this
// spelling pair is one file, so the test is Linux-only.)
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
#[test]
fn project_path_key_keeps_case_variants_distinct_on_linux() {
    let dir = move_scratch_dir("path-key-case");
    let upper = dir.join("Results.HLX");
    let lower = dir.join("results.hlx");
    fs::write(&upper, b"{}").expect("fixture");
    fs::write(&lower, b"{}").expect("fixture");
    assert_ne!(
        project_path_key(&upper.to_string_lossy()),
        project_path_key(&lower.to_string_lossy())
    );
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn read_prism_text_strips_bom() {
    let text = read_text_with_bom(fixture("bom.pzfx").to_string_lossy().into_owned(), &["pzfx"])
        .expect("bom.pzfx should read");
    assert!(!text.starts_with('\u{feff}'), "BOM should be stripped: {text:?}");
    assert!(text.starts_with("<?xml"), "text should start at the XML: {text:?}");
}

// ── seq 248: the async file-IO commands (off the main thread) ───────
// `read_prism_bytes` is an async command whose blocking read runs on a
// blocking-pool thread, so a TCC-blocked `open()` parks that thread,
// never the main thread. This pins the async path itself (not just the
// sync helper above): a real `.prism` fixture must come back as
// base64 that decodes to the ZIP magic.
#[tokio::test]
async fn read_prism_bytes_async_reads_a_prism_fixture() {
    let path = fixture("prism").join("prism2R-demo_dataset.prism");
    let base64 = read_prism_bytes(path.to_string_lossy().into_owned()).await.expect("fixture should read");
    let bytes = BASE64.decode(base64).expect("command returns base64");
    assert!(bytes.starts_with(b"PK"), "a .prism file is a ZIP: {bytes:?}");
    assert!(!bytes.is_empty(), "fixture should have content");
}

// seq 218: the same async path for a `.pzf` fixture — base64 that
// decodes to the legacy binary magic, and a `.pzfx` path is refused
// (binary reader only: `.pzfx` goes through `read_prism_text`).
#[tokio::test]
async fn read_prism_bytes_async_reads_a_pzf_fixture() {
    let path = fixture("aggregates-size.pzf");
    let base64 = read_prism_bytes(path.to_string_lossy().into_owned()).await.expect("fixture should read");
    let bytes = BASE64.decode(base64).expect("command returns base64");
    assert!(bytes.starts_with(b"PCFFGRA4"), "a .pzf file starts with its magic: {bytes:?}");
    assert!(!bytes.is_empty(), "fixture should have content");
    let err = read_prism_bytes(fixture("column.pzfx").to_string_lossy().into_owned())
        .await
        .expect_err(".pzfx is not a bytes format");
    assert!(err.contains("can't access"), "{err}");
}

// Seq 329 (plane4 cancel-candidates): a Prism ZIP-format `.pzm` method file
// reads as bytes through the same command (Apply Method converts it),
// while a `.pzt` template path still refuses — template opening is not
// converted. Synthetic bytes with the ZIP magic in a scratch dir.
#[tokio::test]
async fn read_prism_bytes_reads_a_synthetic_pzm_and_refuses_pzt() {
    let dir = move_scratch_dir("read-pzm-bytes");
    let pzm = dir.join("method.pzm");
    fs::write(&pzm, b"PK\x03\x04synthetic").expect("scratch .pzm written");
    let base64 = read_prism_bytes(pzm.to_string_lossy().into_owned())
        .await
        .expect("a .pzm path reads as bytes (seq 329)");
    let bytes = BASE64.decode(base64).expect("command returns base64");
    assert!(bytes.starts_with(b"PK"), "a Prism method file is a ZIP: {bytes:?}");
    let pzt = dir.join("template.pzt");
    fs::write(&pzt, b"PK\x03\x04synthetic").expect("scratch .pzt written");
    let err = read_prism_bytes(pzt.to_string_lossy().into_owned())
        .await
        .expect_err(".pzt is not admitted to the bytes reader");
    assert!(err.contains("can't access"), "{err}");
    let _ = fs::remove_dir_all(&dir);
}

// ── B-61/F2: the read-stage cap refuses oversized files at stat ────
// A sparse file reports its logical size in metadata without the
// bytes existing on disk, so the oversize refusal is exercised
// without writing 64 MiB.
fn sparse_file(dir: &Path, name: &str, len: u64) -> PathBuf {
    let path = dir.join(name);
    let file = fs::File::create(&path).expect("sparse fixture");
    file.set_len(len).expect("sparse fixture size");
    path
}

#[test]
fn read_capped_bytes_refuses_oversize_and_accepts_under_cap() {
    let dir = move_scratch_dir("read-cap");
    let big = sparse_file(&dir, "big.csv", MAX_READ_BYTES + 1);
    let err = read_capped_bytes(&big, "big.csv").expect_err("over-cap file must be refused");
    assert!(err.contains("too large"), "refusal must say so: {err}");
    let at_cap = sparse_file(&dir, "at-cap.csv", MAX_READ_BYTES);
    assert!(read_capped_bytes(&at_cap, "at-cap.csv").is_ok(), "exactly at the cap reads");
    let small = dir.join("small.csv");
    fs::write(&small, b"a,b\n1,2").expect("fixture");
    assert_eq!(read_capped_bytes(&small, "small.csv").expect("small file reads"), b"a,b\n1,2");
    let missing = dir.join("no-such.csv");
    let err = read_capped_bytes(&missing, "no-such.csv").expect_err("missing file errors");
    assert!(err.starts_with("not found:"), "missing file must say so: {err}");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn read_file_text_refuses_an_oversize_csv() {
    let dir = move_scratch_dir("read-cap-text");
    let big = sparse_file(&dir, "big.csv", MAX_READ_BYTES + 1);
    let err = read_data_text_with_bom(big.to_string_lossy().into_owned(), &["csv", "tsv", "txt", "dat", "prn"])
        .expect_err("over-cap .csv must be refused before reading");
    assert!(err.contains("too large"), "refusal must say so: {err}");
    let _ = fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn read_prism_bytes_refuses_an_oversize_prism() {
    let dir = move_scratch_dir("read-cap-prism");
    let big = sparse_file(&dir, "big.prism", MAX_READ_BYTES + 1);
    let err = read_prism_bytes(big.to_string_lossy().into_owned())
        .await
        .expect_err("over-cap .prism must be refused before reading");
    assert!(err.contains("too large"), "refusal must say so: {err}");
    let _ = fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn read_data_bytes_refuses_an_oversize_xlsx() {
    let dir = move_scratch_dir("read-cap-xlsx");
    let big = sparse_file(&dir, "big.xlsx", MAX_READ_BYTES + 1);
    let err = read_data_bytes(big.to_string_lossy().into_owned())
        .await
        .expect_err("over-cap .xlsx must be refused before reading");
    assert!(err.contains("too large"), "refusal must say so: {err}");
    let _ = fs::remove_dir_all(&dir);
}

// ── CC-m6: r_ready must not re-send an in-flight evaluation ──────────
// `r_ready` used to re-emit EVERY waiting request, including ones
// `eval_r` had already sent directly and the engine was executing —
// a second `r_ready` for the same engine incarnation ran the same R
// code twice. `take_unsent` is the re-send set: only requests this
// incarnation never saw.
fn waiting_requests(ids: &[u64]) -> Requests {
    let mut requests = Requests::default();
    for id in ids {
        let (sender, _receiver) = channel(1);
        requests.waiting.insert(*id, (format!("code{id}"), None, "project".to_string(), sender));
    }
    requests
}

#[test]
fn r_ready_resends_only_requests_never_sent() {
    let mut requests = waiting_requests(&[1, 2, 3]);
    // Id 1 was emitted directly by eval_r (ready was true) and is
    // executing in the engine; 2 and 3 only queued while not ready.
    requests.sent.insert(1);
    let resent = requests.take_unsent();
    assert_eq!(
        resent,
        vec![(2, "code2".to_string(), None), (3, "code3".to_string(), None)],
        "an in-flight request must not be re-sent: {resent:?}"
    );
    // A second r_ready for the same incarnation re-sends nothing.
    assert!(requests.take_unsent().is_empty(), "second r_ready must re-send nothing");
}

#[test]
fn r_starting_clears_sent_so_a_restart_resends_everything() {
    let mut requests = waiting_requests(&[1, 2]);
    // Both were sent to the old engine incarnation; the new page has
    // none of these evaluations, so both must be sent again.
    requests.sent.insert(1);
    requests.sent.insert(2);
    requests.mark_starting();
    assert_eq!(requests.take_unsent().len(), 2, "a restart must re-send every waiting request");
}

// ── Q-77: files passed on the command line ───────────────────────────
// The hand-rolled parser is gone (2.0.22: the CLI plugin owns argv
// now) — its coverage lives in cli.rs: validate_open_path accepts
// .hlx/.pzt (any case), canonicalizes, and errors on a missing file
// or a wrong extension instead of silently skipping it.

// seq 297: File ▸ Rename… / Move To… — the shell's move_file: the file
// lands at the new path with its bytes intact, the old path is gone, a
// collision is an error that leaves both files untouched, and a missing
// source or a changed extension is refused outright.
fn move_scratch_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("titer-move-test-{}-{tag}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).expect("scratch dir");
    dir
}

#[test]
fn move_file_renames_and_moves_with_content_intact() {
    let dir = move_scratch_dir("rename");
    let from = dir.join("Dose Response.hlx");
    fs::write(&from, b"{\"project\":true}").expect("fixture");
    let to = dir.join("Dose Response 2.hlx");
    move_file_blocking(&from.to_string_lossy(), &to.to_string_lossy()).expect("rename should work");
    assert!(!from.exists(), "the old path must be gone");
    assert_eq!(fs::read(&to).expect("moved file"), b"{\"project\":true}", "content must survive the move");
    let other = dir.join("Archive");
    fs::create_dir_all(&other).expect("folder");
    let moved = other.join("Dose Response 2.hlx");
    move_file_blocking(&to.to_string_lossy(), &moved.to_string_lossy()).expect("move should work");
    assert!(!to.exists(), "the old path must be gone after a move");
    assert_eq!(fs::read(&moved).expect("moved file"), b"{\"project\":true}");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn move_file_collision_leaves_both_files_untouched() {
    let dir = move_scratch_dir("collision");
    let from = dir.join("Dose Response.hlx");
    let to = dir.join("Dose Response 2.hlx");
    fs::write(&from, b"mine").expect("fixture");
    fs::write(&to, b"theirs").expect("fixture");
    let err = move_file_blocking(&from.to_string_lossy(), &to.to_string_lossy())
        .expect_err("a collision must be an error, never an overwrite");
    assert!(err.contains("already exists"), "the error should say the name is taken: {err}");
    assert_eq!(fs::read(&from).expect("source"), b"mine", "the source must be untouched");
    assert_eq!(fs::read(&to).expect("destination"), b"theirs", "the destination must be untouched");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn move_file_refuses_a_missing_source_and_a_changed_extension() {
    let dir = move_scratch_dir("refusals");
    let missing = dir.join("Gone.hlx");
    let err = move_file_blocking(
        &missing.to_string_lossy(),
        &dir.join("Gone 2.hlx").to_string_lossy(),
    )
    .expect_err("a missing source must be an error");
    assert!(err.contains("couldn't be found"), "the error should say the file is gone: {err}");
    let from = dir.join("Dose Response.hlx");
    fs::write(&from, b"mine").expect("fixture");
    let err = move_file_blocking(
        &from.to_string_lossy(),
        &dir.join("Dose Response.prism").to_string_lossy(),
    )
    .expect_err("a changed extension must be an error");
    assert!(err.contains("extension"), "the error should say the extension stays: {err}");
    assert!(from.exists(), "a refused move leaves the source alone");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn move_file_refuses_an_ungated_extension() {
    // BUG-REPORT Round 2 Issue 1: move_file checked only extension
    // equality and never called the check_extension gate its sibling
    // commands use — a compromised page could move any file on disk.
    let dir = move_scratch_dir("gate");
    let from = dir.join("Setup.exe");
    fs::write(&from, b"mine").expect("fixture");
    let err = move_file_blocking(&from.to_string_lossy(), &dir.join("Setup 2.exe").to_string_lossy())
        .expect_err("an ungated extension must be refused");
    assert!(err.contains("can't access"), "the error should name the refusal: {err}");
    assert!(from.exists(), "a refused move leaves the source alone");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn move_file_allows_an_extension_case_change() {
    // The extension check is case-insensitive, like check_extension:
    // `Data.HLX` → `Data.hlx` keeps the format, it only changes the
    // case — the old byte-exact comparison refused it.
    let dir = move_scratch_dir("case");
    let from = dir.join("Data.HLX");
    fs::write(&from, b"mine").expect("fixture");
    let to = dir.join("Data.hlx");
    move_file_blocking(&from.to_string_lossy(), &to.to_string_lossy()).expect("case change should work");
    let names: Vec<_> = fs::read_dir(&dir)
        .expect("list renamed file")
        .map(|entry| entry.expect("directory entry").file_name())
        .collect();
    assert_eq!(names, [to.file_name().expect("destination name")]);
    assert_eq!(fs::read(&to).expect("moved file"), b"mine", "content must survive the move");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn move_file_allows_a_non_ascii_case_only_rename() {
    // `is_case_only_rename` used `eq_ignore_ascii_case`, which is
    // ASCII-only: on a case-insensitive volume (APFS) `café.hlx` →
    // `CAFÉ.hlx` was rejected as a collision ("already exists").
    // Unicode folding (`to_lowercase`) recognises the pair as a
    // case-only rename. On Linux this passes trivially — the
    // destination does not exist there, so the move never reaches
    // `is_case_only_rename` — and the macOS gate is the
    // discriminating run for it.
    let dir = move_scratch_dir("non-ascii-case");
    let from = dir.join("café.hlx");
    fs::write(&from, b"mine").expect("fixture");
    let to = dir.join("CAFÉ.hlx");
    move_file_blocking(&from.to_string_lossy(), &to.to_string_lossy()).expect("non-ASCII case change should work");
    let names: Vec<_> = fs::read_dir(&dir)
        .expect("list renamed file")
        .map(|entry| entry.expect("directory entry").file_name())
        .collect();
    assert_eq!(names, [to.file_name().expect("destination name")]);
    assert_eq!(fs::read(&to).expect("moved file"), b"mine", "content must survive the move");
    let _ = fs::remove_dir_all(&dir);
}

// Sweep cycle 77: `names_equal_folded` fell back to exact bytes
// for non-UTF-8 names, regressing the ASCII case-only rename the
// old `eq_ignore_ascii_case` code allowed — `caf\xe9.hlx` →
// `CAF\xe9.hlx` was rejected as a collision ("already exists").
// Pre-fix FAIL: the folded check returned false for the pair
// below. Unix-only: non-UTF-8 file names cannot be spelled on
// Windows. This leg is pure `OsStr` logic — no file ever touches
// the disk — so it runs on macOS too. The on-disk leg lives in
// the test below, gated off macOS: APFS rejects non-UTF-8 names
// with EILSEQ, so `fs::write` of `caf\xe9.hlx` fails there.
// (The original comment claimed the macOS gate was "unaffected
// either way" — wrong: the on-disk leg failed the Mac suite.)
#[cfg(unix)]
#[test]
fn names_equal_folded_folds_ascii_case_for_non_utf8_names() {
    use std::os::unix::ffi::OsStrExt;
    let lower = OsStr::from_bytes(b"caf\xe9.hlx");
    let upper = OsStr::from_bytes(b"CAF\xe9.hlx");
    assert!(names_equal_folded(lower, upper));
    assert!(names_equal_folded(upper, lower));
    // The fallback is ASCII-only: different non-ASCII bytes are
    // still different names, and a UTF-8 name never folds to a
    // non-UTF-8 one.
    assert!(!names_equal_folded(lower, OsStr::from_bytes(b"caf\xe8.hlx")));
    assert!(!names_equal_folded(lower, OsStr::new("café.hlx")));
}

// On-disk leg of the sweep-77 test above: the pair counts as a
// case-only rename when the source is on disk, so the move is not
// refused as a collision. Not macOS: APFS rejects non-UTF-8 file
// names (EILSEQ on create), so there is no on-disk non-UTF-8 name
// to rename there — the folding itself is covered by the pure
// test above on every Unix, and this leg runs on Linux.
#[cfg(all(unix, not(target_os = "macos")))]
#[test]
fn is_case_only_rename_recognises_non_utf8_case_only_rename() {
    use std::os::unix::ffi::OsStrExt;
    let lower = OsStr::from_bytes(b"caf\xe9.hlx");
    let upper = OsStr::from_bytes(b"CAF\xe9.hlx");
    let dir = move_scratch_dir("non-utf8-case");
    let from = dir.join(lower);
    fs::write(&from, b"mine").expect("fixture");
    assert!(
        is_case_only_rename(&from, &dir.join(upper)).expect("rename check"),
        "a non-UTF-8 ASCII case-only rename must be recognised"
    );
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn atomic_write_temp_names_are_unique_per_write() {
    // Two concurrent saves to one path used to share a single
    // `<name>.tmp` file and truncate each other: temp names must
    // never repeat, even back to back on one thread.
    let path = Path::new("/tmp/Data.hlx");
    let first = unique_tmp_path(path);
    let second = unique_tmp_path(path);
    assert_ne!(first, second, "two writes must not share a temp file");
    assert_ne!(first, path.with_file_name("Data.hlx.tmp"), "no write uses the old fixed temp name");
    assert_eq!(first.parent(), Some(Path::new("/tmp")), "the temp stays beside its target");
}

// BUG-REPORT Round 2 Issue 1: the shell's Keynote script is its own
// fixed template now — the webview passes data, never a script — so
// this pins the shell-built text against the same shape the suite
// pins for `buildKeynoteScript` in src/lib/office-export.ts.
#[test]
fn build_keynote_script_matches_the_pinned_shape() {
    let script = build_keynote_script(
        "/tmp/titer-keynote-1.png",
        "/Users/smit/Desktop/Dose response.key",
        "Dose response",
        576.0,
        288.0,
    );
    assert!(script.contains("tell application \"Keynote\""), "{script}");
    assert!(script.contains("POSIX file \"/tmp/titer-keynote-1.png\""), "{script}");
    assert!(script.contains("POSIX file \"/Users/smit/Desktop/Dose response.key\""), "{script}");
    assert!(script.contains("set imgW to 576") && script.contains("set imgH to 288"), "{script}");
    assert!(script.contains("make new image with properties {file: pngFile}"), "{script}");
    assert!(script.contains("save doc in outFile"), "{script}");
    assert!(!script.contains("pptx") && !script.contains("docx"), "{script}");
    // Seq 516: Keynote rejects `set size` as a {width, height} pair
    // on text items and images (-10006; AppleEvent timeout -1712 on
    // the live 2.0.1 Mac proof run) — width and height must be set
    // separately. The seq 516 fix 2c961c95 changed only the TS
    // `buildKeynoteScript`, which no app code calls — the live shell
    // builder below still emitted the `set size` pairs, and the Mac
    // proof gave NO-GO. This pins the LIVE builder, not the TS copy.
    assert!(script.contains("set width of titleBox to slideW - 72"), "{script}");
    assert!(script.contains("set height of titleBox to 36"), "{script}");
    assert!(script.contains("set width of newImage to imgW"), "{script}");
    assert!(script.contains("set height of newImage to imgH"), "{script}");
    assert!(!script.contains("set size of"), "{script}");
    // No IPC string survives as code: a hostile title is escaped,
    // never spliced raw into the script.
    let hostile = build_keynote_script("/tmp/a.png", "/tmp/b.key", "x\" \n tell application \"Finder\" to delete", 100.0, 50.0);
    assert!(!hostile.contains("tell application \"Finder\""), "{hostile}");
    assert!(hostile.contains("\\\""), "{hostile}");
}

#[test]
fn build_keynote_script_multi_matches_the_pinned_shape() {
    // Mirrors the suite pin for `buildKeynoteScriptMulti`: one slide
    // per image, in order, each with its title and its PNG at its
    // size. The live builder, not the TS copy.
    let script = build_keynote_script_multi(
        &[
            ("/tmp/titer-keynote-1.png".to_string(), "Dose response".to_string(), 576.0, 288.0),
            ("/tmp/titer-keynote-2.png".to_string(), "Growth curve".to_string(), 288.0, 288.0),
        ],
        "/Users/smit/Desktop/Gallery.key",
    );
    assert!(script.contains("tell application \"Keynote\""), "{script}");
    assert!(script.contains("POSIX file \"/tmp/titer-keynote-1.png\""), "{script}");
    assert!(script.contains("POSIX file \"/tmp/titer-keynote-2.png\""), "{script}");
    assert!(script.contains("POSIX file \"/Users/smit/Desktop/Gallery.key\""), "{script}");
    assert!(script.contains("set mySlide to slide 1 of doc"), "{script}");
    assert!(script.contains("set mySlide to make new slide"), "{script}");
    assert!(script.contains("set imgW to 576") && script.contains("set imgH to 288"), "{script}");
    assert!(script.contains("make new image with properties {file: pngFile1}"), "{script}");
    assert!(script.contains("make new image with properties {file: pngFile2}"), "{script}");
    assert!(script.contains("save doc in outFile"), "{script}");
    assert!(!script.contains("pptx") && !script.contains("docx"), "{script}");
    assert!(!script.contains("set size of"), "{script}");
}

#[test]
fn table_clipboard_script_carries_both_flavours_on_one_item() {
    // Seq 430 (Prism E3.5): the TSV text and the HTML table ride one
    // pasteboard item — Word pastes the HTML as a real table, a
    // plain-text consumer takes the TSV. The script is pure (no
    // pasteboard here), so this pins its shape exactly.
    let script = table_clipboard_script(
        "r1\t1.5\nr2\t3",
        "<table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1.5</td></tr></tbody></table>",
    )
    .expect("script builds");
    assert!(script.contains("setStringForType(\"r1\\t1.5\\nr2\\t3\", 'public.utf8-plain-text')"), "{script}");
    assert!(
        script.contains("setStringForType(\"<table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1.5</td></tr></tbody></table>\", 'public.html')"),
        "{script}"
    );
    assert!(script.contains("writeObjects($([item]))"), "one item, both flavours: {script}");
    assert_eq!(script.matches("NSPasteboardItem").count(), 1, "exactly one pasteboard item: {script}");
}

#[test]
fn table_clipboard_script_escapes_cell_values() {
    // A quote, backslash or `<` in a cell value must stay inside the
    // string literal — it must never break out of the script.
    let script = table_clipboard_script("a\"b\\c<d", "<td>a\"b\\c<d</td>").expect("script builds");
    assert!(script.contains("a\\\"b\\\\c<d"), "quotes and backslashes are JSON-escaped: {script}");
    assert!(!script.contains("\"a\"b"), "no unescaped quote breaks the literal: {script}");
}

#[test]
fn escape_applescript_string_escapes_quotes_backslashes_and_newlines() {
    // Mirrors the suite pin for `buildKeynoteScript`'s escaping.
    let escaped = escape_applescript_string("He said \"hi\" \\ bye\nSecond line");
    assert_eq!(escaped, "\"He said \\\"hi\\\" \\\\ bye Second line\"", "{escaped}");
}

// A scratch dir inside the app's own temp dir (BUG-REPORT #1): the
// gate only accepts files under app_temp_dir(), so gate fixtures
// live there, not in the shared temp dir.
fn app_temp_scratch(tag: &str) -> PathBuf {
    let dir = app_temp_dir()
        .expect("app temp dir")
        .join(format!("titer-gate-test-{}-{tag}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).expect("scratch dir");
    dir
}

#[test]
fn app_temp_dir_is_a_real_directory_under_the_temp_dir() {
    // BUG-REPORT #1 remainder: the gate's confinement target must be
    // the app's own subdir, named for the bundle id, and a real
    // directory — never a symlink a planted link could redirect.
    let dir = app_temp_dir().expect("app temp dir");
    assert!(
        dir.starts_with(std::env::temp_dir().canonicalize().unwrap()),
        "the app temp dir lives under temp_dir(): {dir:?}"
    );
    assert_eq!(
        dir.file_name().and_then(|n| n.to_str()),
        Some("net.smitpatel.titer"),
        "the app temp dir is named for the bundle id: {dir:?}"
    );
    let meta = fs::symlink_metadata(&dir).expect("metadata");
    assert!(
        meta.is_dir() && !meta.file_type().is_symlink(),
        "the app temp dir is a real directory, not a symlink"
    );
}

#[test]
fn canonicalize_in_temp_dir_confines_to_the_app_temp_dir() {
    // A real temp file with a gated extension, inside the app's own
    // temp dir, is accepted and canonicalized.
    let dir = app_temp_scratch("temp-gate");
    let png = dir.join("clipboard.png");
    fs::write(&png, b"fake png").expect("fixture");
    let got = canonicalize_in_temp_dir(&png.to_string_lossy(), &["png"]).expect("own temp file should pass");
    assert_eq!(got, fs::canonicalize(&png).unwrap(), "the gate returns the canonical path");
    // Wrong extension is refused before anything is read or deleted.
    let err = canonicalize_in_temp_dir(&png.to_string_lossy(), &["pdf"]).expect_err("a .png is not a .pdf");
    assert!(err.contains("can't access"), "{err}");
    // A missing file is refused (canonicalize has nothing to resolve).
    let err = canonicalize_in_temp_dir(&dir.join("gone.png").to_string_lossy(), &["png"]).expect_err("a missing file must fail");
    assert!(!err.contains("can't access"), "a missing file is an I/O error, not a refusal: {err}");
    // A real file outside the temp dir is refused even with a gated extension.
    let outside = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml");
    let err = canonicalize_in_temp_dir(&outside.to_string_lossy(), &["toml"]).expect_err("a file outside temp_dir must fail");
    assert!(err.contains("can't access"), "{err}");
    // BUG-REPORT #1 remainder: a real file in the SHARED temp dir —
    // any other app's .png — is refused too. Only the app's own
    // subdir counts.
    let shared = std::env::temp_dir().join(format!("titer-other-app-{}.png", std::process::id()));
    fs::write(&shared, b"not ours").expect("fixture");
    let err = canonicalize_in_temp_dir(&shared.to_string_lossy(), &["png"])
        .expect_err("another app's .png in the shared temp dir must fail");
    assert!(err.contains("can't access"), "{err}");
    let _ = fs::remove_file(&shared);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn canonicalize_in_temp_dir_rejects_symlinks() {
    // BUG-REPORT #1 remainder: the pre-fix gate resolved symlinks
    // and re-checked the target's extension, so a `.png` symlink to
    // a real `.png` passed — and was read, then deleted — even
    // though the app never wrote it. Symlinks are refused outright
    // now, whatever the target is.
    let dir = app_temp_scratch("temp-gate-symlink");
    let real = dir.join("real.png");
    fs::write(&real, b"fake png").expect("fixture");
    let link = dir.join("alias.png");
    std::os::unix::fs::symlink(&real, &link).expect("symlink fixture");
    let err = canonicalize_in_temp_dir(&link.to_string_lossy(), &["png"])
        .expect_err("a symlink must fail even when its target is a .png");
    assert!(err.contains("can't access"), "{err}");
    assert!(real.exists(), "a refused link leaves the target alone");
    // A `.png` symlink to a non-image file fails too.
    let secret = dir.join("secret.toml");
    fs::write(&secret, b"[x]").expect("fixture");
    let bad_link = dir.join("clipboard.png");
    std::os::unix::fs::symlink(&secret, &bad_link).expect("symlink fixture");
    let err = canonicalize_in_temp_dir(&bad_link.to_string_lossy(), &["png"])
        .expect_err("a .png link to a .toml must fail");
    assert!(err.contains("can't access"), "{err}");
    // A symlink inside the app temp dir pointing OUT to a shared-temp
    // .png fails as well — the target is not the app's file.
    let shared = std::env::temp_dir().join(format!("titer-other-app-{}.png", std::process::id()));
    fs::write(&shared, b"not ours").expect("fixture");
    let escape = dir.join("escape.png");
    std::os::unix::fs::symlink(&shared, &escape).expect("symlink fixture");
    let err = canonicalize_in_temp_dir(&escape.to_string_lossy(), &["png"])
        .expect_err("a link escaping the app temp dir must fail");
    assert!(err.contains("can't access"), "{err}");
    let _ = fs::remove_file(&shared);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn applescript_number_never_emits_inf_nan_or_zero_for_a_positive_size() {
    // Bug-report #81: pre-fix, (1e307 * 100.0).round() overflowed to
    // infinity and the script got `set imgW to inf` — invalid
    // AppleScript — and a tiny positive rounded to `0`.
    for bad in [f64::INFINITY, f64::NEG_INFINITY, f64::NAN, 1e307, -1e307] {
        let got = applescript_number(bad);
        assert!(
            !got.contains("inf") && !got.contains("NaN"),
            "applescript_number({bad}) must stay a finite number, got {got}"
        );
        assert!(got.parse::<f64>().is_ok_and(|v| v.is_finite()), "got {got}");
    }
    assert_eq!(applescript_number(0.001), "0.01", "a tiny positive renders as the smallest two-decimal size");
    // Ordinary values are unchanged.
    assert_eq!(applescript_number(576.0), "576");
    assert_eq!(applescript_number(288.5), "288.5");
    assert_eq!(applescript_number(100.25), "100.25");
    assert_eq!(applescript_number(0.0), "0");
}

#[test]
fn keynote_image_size_rejects_non_finite_tiny_and_huge_sizes() {
    // Bug-report #81: pre-fix, only `> 0.0` was checked, so 1e307
    // passed and overflowed `applescript_number` into `inf`, and
    // 0.001 passed and rounded to `0`.
    for (w, h) in [
        (f64::INFINITY, 100.0),
        (f64::NAN, 100.0),
        (100.0, f64::INFINITY),
        (1e307, 100.0),
        (100.0, 1e6),
        (0.001, 100.0),
        (100.0, 0.0),
        (-5.0, 100.0),
    ] {
        assert!(check_keynote_image_size(w, h).is_err(), "({w}, {h}) must be rejected");
    }
    // Ordinary slide-image sizes still pass, including the bounds.
    for (w, h) in [(576.0, 288.0), (1.0, 1.0), (1e5, 1e5)] {
        assert!(check_keynote_image_size(w, h).is_ok(), "({w}, {h}) must be accepted");
    }
}

// ── BUG-REPORT #98 (seq 570): `open_file` must refuse executables ───
// `check_openable_file` used to validate only `is_file()`, so a
// compromised webview could hand the OS launcher a `.command` /
// `.scpt` / `.pkg` / `.exe` — and a symlink named `.csv` could point
// at one. The gate is an extension allowlist on the given path AND
// on the canonical (symlink-resolved) target.
#[test]
fn check_openable_file_rejects_executable_extensions() {
    let dir = move_scratch_dir("openable-exec");
    for bad in ["run.command", "run.scpt", "run.terminal", "run.pkg", "run.dmg", "run.exe", "run.bat", "run.desktop"] {
        let path = dir.join(bad);
        fs::write(&path, b"x").expect("fixture");
        let err = check_openable_file(&path.to_string_lossy()).expect_err(&format!("{bad} must be refused"));
        assert!(err.contains("can't access"), "the error should name the refusal: {err}");
        assert!(path.exists(), "a refused open leaves the file alone");
    }
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn check_openable_file_accepts_data_extensions() {
    let dir = move_scratch_dir("openable-data");
    for good in ["data.csv", "data.tsv", "data.txt", "data.dat", "data.prn", "data.xlsx", "DATA.CSV"] {
        let path = dir.join(good);
        fs::write(&path, b"x").expect("fixture");
        assert!(check_openable_file(&path.to_string_lossy()).is_ok(), "{good} must open");
    }
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn check_openable_file_rejects_a_csv_symlink_to_an_executable() {
    let dir = move_scratch_dir("openable-symlink");
    let target = dir.join("run.command");
    fs::write(&target, b"x").expect("fixture");
    let link = dir.join("data.csv");
    std::os::unix::fs::symlink(&target, &link).expect("symlink");
    let err = check_openable_file(&link.to_string_lossy()).expect_err("a .csv link to a .command must be refused");
    assert!(err.contains("can't access"), "the error should name the refusal: {err}");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn check_openable_file_still_reports_a_missing_file() {
    let dir = move_scratch_dir("openable-missing");
    let err = check_openable_file(&dir.join("gone.csv").to_string_lossy()).expect_err("a missing file must error");
    assert!(err.contains("couldn't be found"), "a missing file must say so: {err}");
    let _ = fs::remove_dir_all(&dir);
}

// ── BUG-REPORT #106: the NULL guard behind `clipboard_text` ─────────
// -[NSString UTF8String] can return NULL (e.g. unpaired UTF-16
// surrogates on the pasteboard); CStr::from_ptr on NULL is immediate
// UB. The macOS `clipboard_text` reads through `utf8_ptr_to_string`,
// which bails on NULL — pinned here at the helper level, since the
// AppKit call itself only exists on macOS.
#[test]
fn utf8_ptr_to_string_rejects_null() {
    assert_eq!(utf8_ptr_to_string(std::ptr::null()), None);
}

#[test]
fn utf8_ptr_to_string_reads_a_valid_pointer() {
    let text = std::ffi::CString::new("pasted").expect("CString");
    assert_eq!(utf8_ptr_to_string(text.as_ptr()), Some("pasted".to_string()));
}

// ── Windows black window: project-window navigation allowlist ──────
// The app serves itself from `tauri://localhost` on macOS/Linux and from
// `http://tauri.localhost` on Windows/Android (wry's platform workaround;
// Tauri docs, "Webview Runtime": "wry uses http://tauri.localhost on
// Windows and Android and tauri://localhost elsewhere"). The old
// scheme-only check denied the Windows origin, so the initial navigation
// never happened and the webview sat on about:blank — a black window with
// no JS bridge (Dec 4, 2026: DevTools /json/list on the XPS showed the
// project window on about:blank while the engine window, which has no
// navigation filter, had loaded http://tauri.localhost/engine.html).
#[test]
fn project_navigation_allows_the_apps_own_origins() {
    for good in [
        "tauri://localhost/",
        "tauri://localhost/index.html",
        "http://tauri.localhost/",
        "http://tauri.localhost/index.html",
        "https://tauri.localhost/",
    ] {
        assert!(
            project_navigation_allowed(&tauri::Url::parse(good).unwrap()),
            "{good} is the app's own origin and must be allowed"
        );
    }
}

#[test]
fn project_navigation_denies_everything_else() {
    for bad in [
        "https://example.com/",
        "http://tauri.localhost.evil.com/",
        "http://evil-tauri.localhost/",
        "https://tauri.localhost.attacker.dev/",
        "file:///etc/passwd",
    ] {
        assert!(
            !project_navigation_allowed(&tauri::Url::parse(bad).unwrap()),
            "{bad} must be denied"
        );
    }
}

#[tokio::test]
async fn read_data_bytes_keeps_the_exact_csv_for_release_import() {
    let dir = move_scratch_dir("release-csv");
    let path = dir.join("results.csv");
    let csv = b"\xef\xbb\xbfSample,Value\r\nA,3\r\n";
    fs::write(&path, csv).unwrap();
    let raw = read_data_bytes(path.to_string_lossy().into_owned()).await.unwrap();
    assert_eq!(raw, BASE64.encode(csv));
    let _ = fs::remove_dir_all(&dir);
}
