use super::*;

// ── Automatic backup (seq 226) ───────────────────────────────────────
#[tokio::test]
async fn list_backups_reads_the_app_data_store_not_the_mcp_dir() {
    // The Tauri commands in main.rs write backups to <app_data>/backups;
    // state.dir() is <app_data>/mcp. The tool must step up one level —
    // listing the mcp directory itself would always come back empty.
    // Pre-fix this test fails (0 backups listed).
    let app_data = std::env::temp_dir().join(format!("titer-backup-mcp-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&app_data);
    std::fs::create_dir_all(app_data.join("mcp")).expect("mcp dir");
    crate::backup::write_backup(
        &app_data,
        "file:/Research/Dose.hlx",
        "Dose.hlx",
        Some("/Research/Dose.hlx"),
        b"{\"project\": true}",
    )
    .expect("write backup");
    let state = job_state();
    state.lock().dir = Some(app_data.join("mcp"));
    let server = TiterMcpServer::new(state);
    let out = server.list_backups(Parameters(BackupListArgs {})).await.expect("list backups");
    let backups = out.0["backups"].as_array().expect("backups array");
    assert_eq!(backups.len(), 1, "the written backup should be listed: {backups:?}");
    assert_eq!(backups[0]["display_name"], "Dose.hlx");
    let _ = std::fs::remove_dir_all(&app_data);
}

#[test]
fn scrub_error_text_strips_user_paths_but_keeps_relative_ones() {
    // macOS / Linux home paths and any absolute path become [path];
    // relative source paths survive — they name app code, not the user.
    assert_eq!(
        scrub_error_text("Cannot read /Users/smitpatel316/Documents/foo.prism: boom"),
        "Cannot read [path]: boom"
    );
    assert_eq!(scrub_error_text("ENOENT /home/smit/work/data.csv"), "ENOENT [path]");
    assert_eq!(
        scrub_error_text("TypeError: x is not a function at src/lib/foo.ts:12:3"),
        "TypeError: x is not a function at src/lib/foo.ts:12:3"
    );
    // A Windows home path: the token skip must start past the drive
    // letter's colon, or it stops there and leaks `\\Users\\smit\\...`
    // (the `:line` suffix still survives).
    assert_eq!(
        scrub_error_text("failed at C:\\Users\\smit\\AppData\\x.js:1"),
        "failed at [path]:1"
    );
    assert!(!scrub_error_text("at /Users/smitpatel316/x.ts").contains("smitpatel316"));
}

// ── Feedback sharing (server mode, seq 276) ─────────────────────────
// The consent gate + POST live here, against a loopback mock server —
// never the live endpoint. The mock mirrors the broker mock in
// cloud_box.rs (same read-headers / read-body / canned-reply shape).

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::{Arc, Mutex};

/// One feedback entry, as `send_feedback` builds it.
fn feedback_entry() -> serde_json::Value {
    json!({
        "feedback_id": "fb-test-1",
        "ts": 1_700_000_000,
        "kind": "missing-feature",
        "summary": "No dark mode for graphs",
        "details": "Tried the graph options; expected a dark-mode toggle.",
        "context": { "app_version": "1.7.1", "os": "linux" },
    })
}

/// Writes a consent record the way the app does
/// (`{"sharing": …, "ts": …}`).
fn write_consent_record(dir: &std::path::Path, sharing: bool) {
    std::fs::write(
        dir.join(FEEDBACK_CONSENT_FILE),
        serde_json::to_string(&json!({ "sharing": sharing, "ts": 1 })).expect("consent json"),
    )
    .expect("consent record");
}

/// A loopback port nothing listens on (bind, take the port, drop it).
fn dead_port() -> u16 {
    let listener = TcpListener::bind(("127.0.0.1", 0)).expect("probe bind");
    let port = listener.local_addr().expect("probe addr").port();
    drop(listener);
    port
}

type RecordedPosts = Arc<Mutex<Vec<(String, String)>>>;
type StallingGate = Arc<(Mutex<bool>, std::sync::Condvar)>;

/// Starts a mock feedback server on an ephemeral loopback port, in a
/// detached thread: every request gets the same status + JSON payload.
/// Returns the full endpoint URL (base + `/api/v1/feedback`) and the
/// requests it saw (`(method path, body)`).
fn start_mock_feedback_server(status: u16, payload: &str) -> (String, RecordedPosts) {
    let listener = TcpListener::bind(("127.0.0.1", 0)).expect("mock feedback bind");
    let port = listener.local_addr().expect("mock feedback addr").port();
    let seen: Arc<Mutex<Vec<(String, String)>>> = Arc::new(Mutex::new(Vec::new()));
    let seen_for_thread = Arc::clone(&seen);
    let payload = payload.to_string();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue };
            let mut reader = BufReader::new(stream.try_clone().expect("mock feedback clone"));
            let mut request_line = String::new();
            if reader.read_line(&mut request_line).is_err() {
                continue;
            }
            let mut content_length = 0usize;
            loop {
                let mut line = String::new();
                match reader.read_line(&mut line) {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {
                        if line == "\r\n" {
                            break;
                        }
                        if let Some((k, v)) = line.split_once(':') {
                            if k.trim().eq_ignore_ascii_case("content-length") {
                                content_length = v.trim().parse().unwrap_or(0);
                            }
                        }
                    }
                }
            }
            let mut body = vec![0u8; content_length];
            if content_length > 0 {
                let _ = reader.read_exact(&mut body);
            }
            let body_text = String::from_utf8_lossy(&body).into_owned();
            let parts: Vec<&str> = request_line.split_whitespace().collect();
            let (method, path) = (parts.first().copied().unwrap_or(""), parts.get(1).copied().unwrap_or(""));
            seen_for_thread
                .lock()
                .expect("mock feedback seen lock")
                .push((format!("{method} {path}"), body_text));
            let response = format!(
                "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                payload.len(),
                payload
            );
            let _ = stream.write_all(response.as_bytes());
        }
    });
    (format!("http://127.0.0.1:{port}/api/v1/feedback"), seen)
}

#[test]
fn feedback_consent_defaults_to_off_and_round_trips() {
    let dir = feedback_test_dir("consent");
    // No record: sharing is off (default-off, never a guess).
    assert!(!feedback_sharing_enabled(&dir));
    write_consent_record(&dir, true);
    assert!(feedback_sharing_enabled(&dir));
    write_consent_record(&dir, false);
    assert!(!feedback_sharing_enabled(&dir));
    // A malformed record reads as off, not an error — the prompt
    // shows again rather than the tool breaking.
    std::fs::write(dir.join(FEEDBACK_CONSENT_FILE), "not json").expect("garbage consent");
    assert!(!feedback_sharing_enabled(&dir));
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn feedback_share_says_disabled_and_posts_nothing_when_consent_off() {
    let (url, seen) = start_mock_feedback_server(
        201,
        r#"{"feedback_id":"fb-test-1","issue_id":"iss-1","issue_url":"https://plane.example/issues/1"}"#,
    );
    let dir = feedback_test_dir("disabled");
    // No consent record at all: the answer must SAY sharing is
    // disabled, and the server must see nothing.
    let out = feedback_share_result(&dir, &url, &feedback_entry()).await;
    assert_eq!(out["feedback_id"], "fb-test-1");
    assert_eq!(out["received"], true);
    assert_eq!(out["sent"], false);
    assert_eq!(out["sharing"], "disabled");
    assert!(
        out["note"].as_str().unwrap_or("").contains("sharing is off"),
        "note says sharing is off: {out}"
    );
    assert!(seen.lock().expect("seen lock").is_empty(), "no POST when consent is off");
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn feedback_share_posts_entry_and_returns_issue_url_when_consent_on() {
    let (url, seen) = start_mock_feedback_server(
        201,
        r#"{"feedback_id":"fb-test-1","issue_id":"iss-1","issue_url":"https://plane.example/issues/1"}"#,
    );
    let dir = feedback_test_dir("enabled");
    write_consent_record(&dir, true);
    let out = feedback_share_result(&dir, &url, &feedback_entry()).await;
    assert_eq!(out["received"], true);
    assert_eq!(out["sent"], true);
    assert_eq!(out["issue_url"], "https://plane.example/issues/1");
    let seen = seen.lock().expect("seen lock");
    assert_eq!(seen.len(), 1, "exactly one POST");
    assert_eq!(seen[0].0, "POST /api/v1/feedback");
    let body: serde_json::Value = serde_json::from_str(&seen[0].1).expect("posted body is json");
    assert_eq!(body["feedback_id"], "fb-test-1");
    assert_eq!(body["summary"], "No dark mode for graphs");
    assert_eq!(body["kind"], "missing-feature");
    drop(seen);
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn feedback_share_still_received_when_server_unreachable() {
    let dir = feedback_test_dir("unreachable");
    write_consent_record(&dir, true);
    let url = format!("http://127.0.0.1:{}/api/v1/feedback", dead_port());
    let out = feedback_share_result(&dir, &url, &feedback_entry()).await;
    assert_eq!(out["feedback_id"], "fb-test-1");
    assert_eq!(out["received"], true, "a dead server never fails the tool call");
    assert_eq!(out["sent"], false);
    assert_eq!(out["sharing"], "enabled");
    let error = out["error"].as_str().unwrap_or("");
    assert!(!error.is_empty(), "a plain-words error is reported: {out}");
    assert!(error.contains("saved on this machine"), "error points at the local copy: {error}");
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn feedback_share_reports_server_error_without_failing() {
    let (url, seen) = start_mock_feedback_server(500, r#"{"error":"plane down"}"#);
    let dir = feedback_test_dir("server-error");
    write_consent_record(&dir, true);
    let out = feedback_share_result(&dir, &url, &feedback_entry()).await;
    assert_eq!(out["received"], true);
    assert_eq!(out["sent"], false);
    assert_eq!(out["sharing"], "enabled");
    assert!(
        out["error"].as_str().unwrap_or("").contains("HTTP 500"),
        "error names the status: {out}"
    );
    assert_eq!(seen.lock().expect("seen lock").len(), 1);
    let _ = std::fs::remove_dir_all(&dir);
}

/// Writes an error-log consent record the way the app does
/// (`{"sharing": …, "ts": …}`).
fn write_error_consent_record(dir: &std::path::Path, sharing: bool) {
    std::fs::write(
        dir.join(ERROR_LOG_CONSENT_FILE),
        serde_json::to_string(&json!({ "sharing": sharing, "ts": 1 })).expect("error consent json"),
    )
    .expect("error consent record");
}

/// One unsent error-log entry, as the shell stores it.
fn error_entry(id: &str, error_type: &str, message: &str, ts: u64) -> ErrorLogEntry {
    ErrorLogEntry {
        error_id: id.to_string(),
        ts,
        kind: "uncaught-exception".to_string(),
        error_type: error_type.to_string(),
        message: message.to_string(),
        stack: String::new(),
        action: "test".to_string(),
        app_version: "1.0.0".to_string(),
        os: "linux".to_string(),
        sent: false,
        extended: None,
    }
}

#[tokio::test]
async fn error_report_sends_without_feedback_sharing() {
    // #70: error-report sharing is independent — with error sharing
    // on and feedback sharing OFF (no record at all), the entry
    // still POSTs. Pre-fix, try_send_error_entry delegated to
    // feedback_share_result, which refused and sent nothing.
    let (url, seen) = start_mock_feedback_server(
        201,
        r#"{"feedback_id":"err-test-1","issue_id":"iss-1","issue_url":"https://plane.example/issues/1"}"#,
    );
    let dir = feedback_test_dir("error-no-feedback-sharing");
    write_error_consent_record(&dir, true);
    assert!(!feedback_sharing_enabled(&dir), "no feedback consent record");
    let entry = error_entry("err-test-1", "TypeError", "x is not a function", now_ts());
    let outcome = try_send_error_entry(&dir, &url, &entry).await;
    assert_eq!(outcome, ErrorSendOutcome::Sent, "error report sends");
    let seen = seen.lock().expect("seen lock");
    assert_eq!(seen.len(), 1, "exactly one POST");
    assert_eq!(seen[0].0, "POST /api/v1/feedback");
    drop(seen);
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn error_report_stays_local_when_error_sharing_off() {
    // #70, the other direction: feedback sharing ON must not send
    // an error report when error-report sharing is off.
    let (url, seen) = start_mock_feedback_server(
        201,
        r#"{"feedback_id":"err-test-1","issue_id":"iss-1","issue_url":"https://plane.example/issues/1"}"#,
    );
    let dir = feedback_test_dir("error-sharing-off");
    write_error_consent_record(&dir, false);
    write_consent_record(&dir, true);
    let entry = error_entry("err-off-1", "TypeError", "x is not a function", now_ts());
    let outcome = try_send_error_entry(&dir, &url, &entry).await;
    assert_eq!(outcome, ErrorSendOutcome::Unsent);
    assert!(seen.lock().expect("seen lock").is_empty(), "no POST when error sharing is off");
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn error_feedback_entry_excludes_extended_context() {
    // #144: the extended detail (user agent + location URL) is
    // local-only. The frontend sends it in the separate `extended`
    // field now, but an older frontend — or a hand-edited caller —
    // can still inline it in the message, so the remote payload must
    // strip it either way. Pre-fix, error_feedback_entry forwarded
    // the message verbatim and this payload carried the UA and URL.
    let mut entry = error_entry("err-ext-1", "TypeError", "boom", now_ts());
    entry.message =
        "boom\n[extended] Mozilla/5.0 TestAgent | https://example.com/private-doc".to_string();
    let payload = error_feedback_entry(&entry);
    let text = serde_json::to_string(&payload).expect("feedback entry json");
    assert!(!text.contains("Mozilla"), "no user agent in the remote payload: {text}");
    assert!(!text.contains("example.com"), "no location URL in the remote payload: {text}");
    assert!(text.contains("boom"), "the error itself still reaches the team");
}

#[tokio::test]
async fn error_report_dedup_ignores_extended_context() {
    // #144: two reports of the same error from different locations
    // must dedup — the varying URL used to defeat it. Pre-fix the
    // inline [extended] line made the messages differ, so both
    // POSTed; post-fix the dedup key ignores the extended line.
    let (url, seen) = start_mock_feedback_server(
        201,
        r#"{"feedback_id":"err-test-1","issue_id":"iss-1","issue_url":"https://plane.example/issues/1"}"#,
    );
    let dir = feedback_test_dir("error-extended-dedup");
    write_error_consent_record(&dir, true);
    let ts = now_ts();
    let mut e1 = error_entry("err-dedup-ext-1", "TypeError", "boom", ts);
    e1.message = "boom\n[extended] Mozilla/5.0 A | https://example.com/doc-a".to_string();
    let mut e2 = error_entry("err-dedup-ext-2", "TypeError", "boom", ts);
    e2.message = "boom\n[extended] Mozilla/5.0 B | https://example.com/doc-b".to_string();
    write_error_log_entries(&dir, &[e1, e2]).expect("write error log");
    let out = flush_error_log_entries(&dir, &url).await.expect("flush");
    assert_eq!(out["sent"], 1, "one POST for the same error at two locations");
    assert_eq!(out["duplicates"], 1, "the second location is a duplicate");
    assert_eq!(seen.lock().expect("seen lock").len(), 1, "exactly one POST");
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn error_report_flush_marks_duplicates_handled() {
    // #72: two identical unsent entries, then a third identical one
    // appended after the first flush — all three end up sent: true
    // with only one POST per distinct error, and the late duplicate
    // needs no POST either. Pre-fix, the duplicates stayed
    // sent: false forever and re-triggered the crash dialog on
    // every launch.
    let (url, seen) = start_mock_feedback_server(
        201,
        r#"{"feedback_id":"err-test-1","issue_id":"iss-1","issue_url":"https://plane.example/issues/1"}"#,
    );
    let dir = feedback_test_dir("error-duplicates");
    write_error_consent_record(&dir, true);
    let ts = now_ts();
    write_error_log_entries(
        &dir,
        &[
            error_entry("err-dup-1", "TypeError", "x is not a function", ts),
            error_entry("err-dup-2", "TypeError", "x is not a function", ts),
            error_entry("err-other-1", "RangeError", "out of range", ts),
        ],
    )
    .expect("write error log");
    let out = flush_error_log_entries(&dir, &url).await.expect("flush");
    assert_eq!(out["flushed"], 3);
    assert_eq!(out["sent"], 2);
    assert_eq!(out["duplicates"], 1);
    assert_eq!(out["failed"], 0);
    assert_eq!(out["sharing"], "enabled");
    assert_eq!(seen.lock().expect("seen lock").len(), 2, "one POST per distinct error");
    assert!(
        error_log_entries(&dir).iter().all(|e| e.sent),
        "every entry handled after the flush"
    );
    // A third identical entry, appended later, is a duplicate of the
    // one already sent within the hour — handled, no second POST.
    let mut entries = error_log_entries(&dir);
    entries.push(error_entry("err-dup-3", "TypeError", "x is not a function", ts));
    write_error_log_entries(&dir, &entries).expect("append duplicate");
    let out = flush_error_log_entries(&dir, &url).await.expect("second flush");
    assert_eq!(out["flushed"], 1);
    assert_eq!(out["sent"], 0);
    assert_eq!(out["duplicates"], 1);
    assert_eq!(out["failed"], 0);
    assert_eq!(seen.lock().expect("seen lock").len(), 2, "no POST for the duplicate");
    assert!(
        error_log_entries(&dir).iter().all(|e| e.sent),
        "the late duplicate is handled too"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn error_report_flush_keeps_failed_entries_unsent() {
    // #72: a failed POST must NOT be marked handled — only sent and
    // deduplicated entries are; the entry stays sent: false so the
    // next launch retries it.
    let dir = feedback_test_dir("error-failed");
    write_error_consent_record(&dir, true);
    write_error_log_entries(&dir, &[error_entry("err-fail-1", "TypeError", "boom", now_ts())])
        .expect("write error log");
    let url = format!("http://127.0.0.1:{}/api/v1/feedback", dead_port());
    let out = flush_error_log_entries(&dir, &url).await.expect("flush");
    assert_eq!(out["flushed"], 1);
    assert_eq!(out["sent"], 0);
    assert_eq!(out["duplicates"], 0);
    assert_eq!(out["failed"], 1);
    let entries = error_log_entries(&dir);
    assert_eq!(entries.len(), 1);
    assert!(!entries[0].sent, "a failed send stays unsent for the next retry");
    let _ = std::fs::remove_dir_all(&dir);
}

/// A mock feedback server whose FIRST request stalls until the test
/// opens the gate, while later requests answer 201 immediately —
/// so a test can park a flush mid-POST (past its read, before its
/// write) and append from a second task in between. Each
/// connection is handled on its own thread, so the stalled first
/// request never blocks the second. Returns the endpoint URL, the
/// requests seen, and the gate: set the flag and notify to let the
/// first request complete.
fn start_stalling_mock_feedback_server() -> (String, RecordedPosts, StallingGate) {
    use std::sync::atomic::{AtomicBool, Ordering};
    let listener = TcpListener::bind(("127.0.0.1", 0)).expect("stalling mock bind");
    let port = listener.local_addr().expect("stalling mock addr").port();
    let seen: Arc<Mutex<Vec<(String, String)>>> = Arc::new(Mutex::new(Vec::new()));
    let gate: Arc<(Mutex<bool>, std::sync::Condvar)> =
        Arc::new((Mutex::new(false), std::sync::Condvar::new()));
    let first = Arc::new(AtomicBool::new(true));
    let payload = r#"{"feedback_id":"err-test-1","issue_id":"iss-1","issue_url":"https://plane.example/issues/1"}"#.to_string();
    let seen_for_server = Arc::clone(&seen);
    let gate_for_server = Arc::clone(&gate);
    std::thread::spawn(move || {
        let seen = seen_for_server;
        let gate = gate_for_server;
        for stream in listener.incoming() {
            let Ok(stream) = stream else { continue };
            let seen = Arc::clone(&seen);
            let gate = Arc::clone(&gate);
            let first = Arc::clone(&first);
            let payload = payload.clone();
            std::thread::spawn(move || {
                let mut stream = stream;
                let mut reader = BufReader::new(stream.try_clone().expect("stalling mock clone"));
                let mut request_line = String::new();
                if reader.read_line(&mut request_line).is_err() {
                    return;
                }
                let mut content_length = 0usize;
                loop {
                    let mut line = String::new();
                    match reader.read_line(&mut line) {
                        Ok(0) | Err(_) => return,
                        Ok(_) => {
                            if line == "\r\n" {
                                break;
                            }
                            if let Some((k, v)) = line.split_once(':') {
                                if k.trim().eq_ignore_ascii_case("content-length") {
                                    content_length = v.trim().parse().unwrap_or(0);
                                }
                            }
                        }
                    }
                }
                let mut body = vec![0u8; content_length];
                if content_length > 0 {
                    let _ = reader.read_exact(&mut body);
                }
                let body_text = String::from_utf8_lossy(&body).into_owned();
                let parts: Vec<&str> = request_line.split_whitespace().collect();
                let (method, path) =
                    (parts.first().copied().unwrap_or(""), parts.get(1).copied().unwrap_or(""));
                seen.lock()
                    .expect("stalling mock seen lock")
                    .push((format!("{method} {path}"), body_text));
                // Only the first request stalls: park it until the
                // test opens the gate, so the flush sits mid-POST.
                if first.swap(false, Ordering::SeqCst) {
                    let (lock, cvar) = &*gate;
                    let mut open = lock.lock().expect("stalling mock gate lock");
                    while !*open {
                        open = cvar.wait(open).expect("stalling mock gate wait");
                    }
                }
                let response = format!(
                    "HTTP/1.1 201\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    payload.len(),
                    payload
                );
                let _ = stream.write_all(response.as_bytes());
            });
        }
    });
    (format!("http://127.0.0.1:{port}/api/v1/feedback"), seen, gate)
}

/// Open a stalling mock's gate: the parked first request completes.
fn open_stall_gate(gate: &Arc<(Mutex<bool>, std::sync::Condvar)>) {
    let (lock, cvar) = &**gate;
    *lock.lock().expect("stall gate lock") = true;
    cvar.notify_all();
}

/// Poll until the mock has seen `n` requests (or panic: the flush
/// never reached its POST, so the race was never staged).
async fn wait_until_seen(seen: &Arc<Mutex<Vec<(String, String)>>>, n: usize) {
    for _ in 0..500 {
        if seen.lock().expect("seen lock").len() >= n {
            return;
        }
        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
    }
    panic!("mock never saw {n} requests — the flush never reached its POST");
}

#[tokio::test]
async fn error_log_append_during_flush_is_not_lost() {
    // #72 remainder: an error appended while a flush is in flight
    // (past its read, still POSTing) must survive the flush's final
    // rewrite. Pre-fix, mcp_log_error appended without the flush
    // lock, so the flush's stale snapshot wiped the new entry.
    let (url, seen, gate) = start_stalling_mock_feedback_server();
    let dir = feedback_test_dir("error-race-append");
    write_error_consent_record(&dir, true);
    let ts = now_ts();
    write_error_log_entries(&dir, &[error_entry("err-race-a", "TypeError", "seed boom", ts)])
        .expect("seed error log");
    // Park the flush mid-POST, then open the gate on a delay so
    // the flush can only finish after the append below.
    let flush_dir = dir.clone();
    let flush_url = url.clone();
    let flush = tokio::spawn(async move {
        flush_error_log_entries(&flush_dir, &flush_url).await.expect("flush")
    });
    wait_until_seen(&seen, 1).await;
    let gate_for_opener = Arc::clone(&gate);
    tokio::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(300)).await;
        open_stall_gate(&gate_for_opener);
    });
    // The append, through the exact path mcp_log_error uses.
    let mut late = error_entry("err-race-b", "RangeError", "late boom", ts);
    log_error_entry(&dir, &url, &mut late).await.expect("late log");
    let out = flush.await.expect("flush task");
    assert_eq!(out["sent"], 1, "the seeded entry still flushes: {out}");
    let entries = error_log_entries(&dir);
    assert!(
        entries.iter().any(|e| e.error_id == "err-race-b"),
        "the entry appended during the flush survives it: {:?}",
        entries.iter().map(|e| e.error_id.clone()).collect::<Vec<_>>()
    );
    assert!(
        entries.iter().any(|e| e.error_id == "err-race-a" && e.sent),
        "the seeded entry is marked sent: {:?}",
        entries.iter().map(|e| (e.error_id.clone(), e.sent)).collect::<Vec<_>>()
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn error_log_panic_append_during_flush_is_not_lost() {
    // #72 remainder, sync side: record_rust_panic appends from the
    // panic hook, which cannot await the tokio flush lock — so it
    // takes it with bounded try_lock retries instead. Same
    // park-the-flush setup; the append goes through the sync
    // helper the hook uses. Pre-fix, the hook appended unlocked
    // and the flush wiped it.
    let (url, seen, gate) = start_stalling_mock_feedback_server();
    let dir = feedback_test_dir("error-race-panic");
    write_error_consent_record(&dir, true);
    let ts = now_ts();
    write_error_log_entries(&dir, &[error_entry("err-race-p-a", "TypeError", "seed boom", ts)])
        .expect("seed error log");
    let flush_dir = dir.clone();
    let flush_url = url.clone();
    let flush = tokio::spawn(async move {
        flush_error_log_entries(&flush_dir, &flush_url).await.expect("flush")
    });
    wait_until_seen(&seen, 1).await;
    let gate_for_opener = Arc::clone(&gate);
    tokio::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(300)).await;
        open_stall_gate(&gate_for_opener);
    });
    let panic_dir = dir.clone();
    let late = error_entry("err-race-p-b", "panic", "late panic", ts);
    tokio::task::spawn_blocking(move || {
        append_error_log_entry_from_sync(&panic_dir, &late);
    })
    .await
    .expect("sync append task");
    let out = flush.await.expect("flush task");
    assert_eq!(out["sent"], 1, "the seeded entry still flushes: {out}");
    let entries = error_log_entries(&dir);
    assert!(
        entries.iter().any(|e| e.error_id == "err-race-p-b"),
        "the panic entry appended during the flush survives it: {:?}",
        entries.iter().map(|e| e.error_id.clone()).collect::<Vec<_>>()
    );
    assert!(
        entries.iter().any(|e| e.error_id == "err-race-p-a" && e.sent),
        "the seeded entry is marked sent: {:?}",
        entries.iter().map(|e| (e.error_id.clone(), e.sent)).collect::<Vec<_>>()
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn ui_feedback_entry_shares_text_only() {
    // #76: the UI send keeps the dialog's promise — "Only the text
    // below is ever shared": app version + OS for triage, and
    // nothing else. No project file, no recent activity.
    let entry = new_ui_feedback_entry("bug", "Crash on save", "Clicked Save and it crashed.");
    let context = entry.get("context").expect("context");
    assert!(context.get("app_version").and_then(|v| v.as_str()).is_some());
    assert!(context.get("os").and_then(|v| v.as_str()).is_some());
    assert!(context.get("project_file").is_none(), "no project file in a UI-submitted entry");
    assert!(context.get("recent_activity").is_none(), "no recent activity in a UI-submitted entry");
    assert_eq!(
        context.as_object().map(|o| o.len()),
        Some(2),
        "context is exactly app_version + os"
    );
}

#[test]
fn feedback_server_url_prefers_env_override() {
    // Only this test touches TITER_FEEDBACK_URL; it restores it after.
    let prev = std::env::var("TITER_FEEDBACK_URL").ok();
    std::env::set_var("TITER_FEEDBACK_URL", "http://127.0.0.1:9/mock");
    assert_eq!(feedback_server_url(), "http://127.0.0.1:9/mock");
    match prev {
        Some(v) => std::env::set_var("TITER_FEEDBACK_URL", v),
        None => std::env::remove_var("TITER_FEEDBACK_URL"),
    }
    assert_eq!(feedback_server_url(), FEEDBACK_SERVER_URL.unwrap());
}

#[test]
fn opt_in_record_round_trips_and_defaults_to_off() {
    let dir = feedback_test_dir("opt-in");
    let path = dir.join(OPT_IN_FILE);
    // No record yet: a fresh install reads as off.
    assert!(!read_opt_in_file(&path), "missing record means never opted in");
    write_opt_in_file(&path, true).expect("write opt-in");
    assert!(read_opt_in_file(&path), "opting in persists");
    write_opt_in_file(&path, false).expect("write opt-out");
    assert!(!read_opt_in_file(&path), "opting out persists");
    // The record is a boolean only — no secret in it.
    let text = std::fs::read_to_string(&path).expect("opt-in text");
    assert!(text.contains("\"enabled\":false"), "record names the choice: {text}");
    assert!(!text.contains("token"), "record holds no token");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn opt_in_record_malformed_reads_as_off() {
    let dir = feedback_test_dir("opt-in-malformed");
    let path = dir.join(OPT_IN_FILE);
    for bad in ["", "not json", "{\"enabled\":\"yes\"}", "{\"other\":true}", "{}"] {
        std::fs::write(&path, bad).expect("bad record");
        assert!(!read_opt_in_file(&path), "malformed record reads as off: {bad}");
    }
    let _ = std::fs::remove_dir_all(&dir);
}

