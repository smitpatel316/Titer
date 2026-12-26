use super::*;
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, fs, time::Duration};
use tauri::{AppHandle, Manager, State};

// ── Tauri commands (the app's own Settings page calls these) ─────────────

#[derive(Serialize)]
pub struct McpStatus {
    pub enabled: bool,
    pub running: bool,
    pub port: Option<u16>,
    pub endpoint: Option<String>,
    pub has_token: bool,
}

pub(super) fn status_of(state: &McpState) -> McpStatus {
    let inner = state.lock();
    let port = inner.server.as_ref().map(|s| s.port);
    McpStatus {
        enabled: inner.enabled,
        running: inner.server.is_some(),
        port,
        endpoint: port.map(|p| format!("http://127.0.0.1:{p}{MCP_PATH}")),
        has_token: inner.token.is_some(),
    }
}

#[tauri::command]
pub fn mcp_status(app: AppHandle, state: State<McpState>) -> Result<McpStatus, String> {
    let _ = state.ensure_dir(&app)?;
    Ok(status_of(&state))
}

/// Starts the server when the user opts in, stops it when they opt out.
/// Starting generates the local token on first enable (see ensure_token).
#[tauri::command]
pub async fn mcp_set_enabled(app: AppHandle, state: State<'_, McpState>, enabled: bool) -> Result<McpStatus, String> {
    let dir = state.ensure_dir(&app)?;
    // The toggle IS the opt-in: record the choice before touching the
    // server, so disk and runtime never disagree about what the user asked
    // for. A write failure surfaces as an error and the server is left
    // untouched. On the enable path a start failure afterwards (ports busy)
    // leaves `enabled: true` on disk with the runtime still off — the
    // opt-in is not silently lost; the next launch retries the autostart.
    write_opt_in_file(&dir.join(OPT_IN_FILE), enabled)?;
    if !enabled {
        let stopped = state.disable_server();
        if let Some(server) = stopped {
            server.cancel.cancel();
            // Give in-flight requests (and the SSE stream) a moment to end
            // gracefully; the abort is the backstop, not the plan.
            tokio::time::sleep(Duration::from_millis(100)).await;
            server.handle.abort();
        }
        let _ = fs::remove_file(dir.join(DISCOVERY_FILE));
        state.log_event("server_stopped", serde_json::json!({}));
        return Ok(status_of(&state));
    }
    if state.lock().server.is_some() {
        return Ok(status_of(&state));
    }
    let token = state.ensure_token(&dir)?;
    // Bind first, then build the service: the port in the discovery file is
    // the one actually listening.
    let mut bound: Option<(tokio::net::TcpListener, u16)> = None;
    for port in PORTS {
        if let Ok(listener) = tokio::net::TcpListener::bind(("127.0.0.1", *port)).await {
            bound = Some((listener, *port));
            break;
        }
    }
    let Some((listener, port)) = bound else {
        return Err("Titer couldn't start its AI server: ports 18741–18750 on 127.0.0.1 are all in use.".into());
    };
    let shared = state.inner.clone();
    let server_state = McpState { inner: shared };
    let cancel = CancellationToken::new();
    let router = mcp_router(server_state, cancel.child_token());
    let shutdown = cancel.clone();
    let handle = tauri::async_runtime::spawn(async move {
        let _ = axum::serve(listener, router).with_graceful_shutdown(async move { shutdown.cancelled().await }).await;
    });
    {
        let mut inner = state.lock();
        inner.enabled = true;
        inner.server = Some(RunningServer { handle, cancel, port });
    }
    // The discovery file is how the stdio bridge (a separate lane, and a
    // separate process the user owns) finds the endpoint and its token.
    // Owner-only (0600): the token in it is the same secret as token file.
    let discovery = serde_json::json!({
        "endpoint": format!("http://127.0.0.1:{port}{MCP_PATH}"),
        "token": token,
        "protocol_versions": ["2025-11-25", "2025-06-18"],
        "server": "titer",
        "version": env!("CARGO_PKG_VERSION"),
    });
    fs::write(dir.join(DISCOVERY_FILE), serde_json::to_string_pretty(&discovery).unwrap_or_default())
        .map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(dir.join(DISCOVERY_FILE), fs::Permissions::from_mode(0o600));
    }
    state.log_event("server_started", serde_json::json!({ "port": port }));
    Ok(status_of(&state))
}

/// The token, for the app's own Settings page to show. Never returned by
/// any MCP tool, and never written to the Activity log.
#[tauri::command]
pub fn mcp_token(app: AppHandle, state: State<McpState>) -> Result<String, String> {
    let dir = state.ensure_dir(&app)?;
    state.ensure_token(&dir)
}

/// Rotates the token. Only while the server is stopped: a running server
/// would keep serving the old token while the discovery file says the new
/// one. Clients must re-pair after a rotation (the Settings page says so).
#[tauri::command]
pub fn mcp_regenerate_token(app: AppHandle, state: State<McpState>) -> Result<String, String> {
    if state.lock().server.is_some() {
        return Err("Stop the AI server first, then regenerate the token.".into());
    }
    let dir = state.ensure_dir(&app)?;
    let mut bytes = [0u8; 32];
    fs::File::open("/dev/urandom").map_err(|e| e.to_string())?.read_exact(&mut bytes).map_err(|e| e.to_string())?;
    let token = B64.encode(bytes);
    fs::write(dir.join(TOKEN_FILE), &token).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(dir.join(TOKEN_FILE), fs::Permissions::from_mode(0o600));
    }
    state.lock().token = Some(token.clone());
    state.log_event("token_regenerated", serde_json::json!({}));
    Ok(token)
}

/// The one command Claude Code needs, for Settings to copy:
/// `claude mcp add --transport http titer <endpoint> --header "Authorization: Bearer <token>"`
/// (`--scope user` makes it available in every project on the machine.)
#[tauri::command]
pub fn mcp_claude_code_command(app: AppHandle, state: State<McpState>) -> Result<String, String> {
    let dir = state.ensure_dir(&app)?;
    let status = status_of(&state);
    let Some(endpoint) = status.endpoint else {
        return Err("Turn on “Allow AI apps to connect” first — the server isn't running.".into());
    };
    let token = state.ensure_token(&dir)?;
    Ok(format!(
        "claude mcp add --transport http --scope user titer {endpoint} --header \"Authorization: Bearer {token}\""
    ))
}

/// The Activity log's last `limit` lines (newest last), as stored (JSONL).
/// A missing log reads as no lines.
pub(super) fn activity_lines(dir: &std::path::Path, limit: usize) -> Vec<String> {
    let text = fs::read_to_string(dir.join(ACTIVITY_FILE)).unwrap_or_default();
    let lines: Vec<String> = text.lines().map(str::to_string).collect();
    let skip = lines.len().saturating_sub(limit.max(1));
    lines[skip..].to_vec()
}

/// A feedback entry's id: "fb-" + unix time + 4 random bytes as hex.
/// Randomness (not a counter) so two reports in the same second — or
/// after the file was cleared — never collide.
pub(super) fn new_feedback_id() -> String {
    let mut bytes = [0u8; 4];
    let random = fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut bytes)).is_ok();
    if random {
        format!("fb-{}-{}", now_ts(), bytes.iter().map(|b| format!("{b:02x}")).collect::<String>())
    } else {
        format!("fb-{}-00000000", now_ts())
    }
}

/// The last few Activity lines, reduced to tool names + ok flags, for a
/// feedback entry's context. Args are dropped here (a summary only in
/// the log, and still not the feedback entry's business), and a line
/// that doesn't parse is skipped, not surfaced.
pub(super) fn recent_activity_context(dir: &std::path::Path) -> Vec<serde_json::Value> {
    activity_lines(dir, FEEDBACK_CONTEXT_LINES)
        .iter()
        .filter_map(|line| serde_json::from_str::<serde_json::Value>(line).ok())
        .filter_map(|v| {
            let tool = v.get("tool")?.as_str()?.to_string();
            let mut item = serde_json::json!({ "tool": tool });
            if let Some(ts) = v.get("ts").and_then(|t| t.as_u64()) {
                item["ts"] = serde_json::Value::from(ts);
            }
            if let Some(ok) = v.get("ok").and_then(|o| o.as_bool()) {
                item["ok"] = serde_json::Value::Bool(ok);
            }
            Some(item)
        })
        .collect()
}

/// One saved feedback entry, as Settings lists it (newest first).
#[derive(Serialize)]
pub struct FeedbackEntry {
    pub feedback_id: String,
    pub ts: u64,
    pub kind: String,
    pub summary: String,
    pub details: String,
    pub context: serde_json::Value,
}

/// The saved feedback entries (newest first), for Settings to show.
/// Malformed lines are skipped, not surfaced — a hand-edited file must
/// not break the dialog.
#[tauri::command]
pub fn mcp_feedback(app: AppHandle, state: State<McpState>) -> Result<Vec<FeedbackEntry>, String> {
    let dir = state.ensure_dir(&app)?;
    let text = fs::read_to_string(dir.join(FEEDBACK_FILE)).unwrap_or_default();
    let mut entries: Vec<FeedbackEntry> = text
        .lines()
        .filter_map(|line| serde_json::from_str::<serde_json::Value>(line).ok())
        .filter_map(|v| {
            Some(FeedbackEntry {
                feedback_id: v.get("feedback_id")?.as_str()?.to_string(),
                ts: v.get("ts")?.as_u64()?,
                kind: v.get("kind")?.as_str()?.to_string(),
                summary: v.get("summary")?.as_str()?.to_string(),
                details: v.get("details")?.as_str()?.to_string(),
                context: v.get("context").cloned().unwrap_or(serde_json::Value::Null),
            })
        })
        .collect();
    entries.sort_by_key(|e| std::cmp::Reverse(e.ts));
    Ok(entries)
}

/// Whether the user has opted in to sharing feedback with the Titer team.
/// Missing, unreadable, or malformed record means "no" — sharing is off
/// until the user explicitly says Share (first-run prompt, or the
/// Settings toggle). Default-off is the whole point: nothing leaves the
/// machine on a guess.
pub(super) fn feedback_sharing_enabled(dir: &std::path::Path) -> bool {
    let Ok(text) = fs::read_to_string(dir.join(FEEDBACK_CONSENT_FILE)) else {
        return false;
    };
    serde_json::from_str::<serde_json::Value>(&text)
        .ok()
        .and_then(|v| v.get("sharing")?.as_bool())
        .unwrap_or(false)
}

/// The user's feedback-sharing choice, if they have made one: `Some(true)`
/// Share, `Some(false)` Don't share, `None` never asked (fresh install or
/// upgrade — the first-run prompt shows). A malformed record reads as
/// never asked, so the prompt shows again rather than erroring.
/// The recorded feedback-sharing choice in one `mcp/` directory, if
/// made — the shared read behind the dialog command and the MCP
/// listing in `titer_get_preferences`.
pub(super) fn read_feedback_consent(dir: &std::path::Path) -> Option<bool> {
    let text = fs::read_to_string(dir.join(FEEDBACK_CONSENT_FILE)).ok()?;
    if text.trim().is_empty() {
        return None;
    }
    serde_json::from_str::<serde_json::Value>(&text)
        .ok()
        .and_then(|v| v.get("sharing")?.as_bool())
}

#[tauri::command]
pub fn mcp_feedback_consent(app: AppHandle, state: State<McpState>) -> Result<Option<bool>, String> {
    let dir = state.ensure_dir(&app)?;
    Ok(read_feedback_consent(&dir))
}

/// Record the feedback-sharing choice in one `mcp/` directory — the
/// shared write behind the dialog command and
/// `titer_set_feedback_sharing` (feedback group, opt-in). Owner-only
/// (0600) like the token.
pub(super) fn write_feedback_consent(dir: &std::path::Path, sharing: bool) -> Result<(), String> {
    let record = serde_json::json!({ "sharing": sharing, "ts": now_ts() });
    let text = serde_json::to_string(&record).map_err(|e| e.to_string())?;
    fs::write(dir.join(FEEDBACK_CONSENT_FILE), text).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(dir.join(FEEDBACK_CONSENT_FILE), fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

/// Records the user's feedback-sharing choice (first-run prompt, or the
/// Settings toggle). Overwrites any earlier record; the file is owner-only
/// (0600) like the token. Returns the choice now in effect.
#[tauri::command]
pub fn mcp_set_feedback_consent(app: AppHandle, state: State<McpState>, sharing: bool) -> Result<Option<bool>, String> {
    let dir = state.ensure_dir(&app)?;
    write_feedback_consent(&dir, sharing)?;
    // Heal a stale Antigravity entry (e.g. pre-seq-540, without
    // `titer_send_feedback`) for an already-connected user.
    reapply_antigravity_entry_if_connected(&app, &state);
    Ok(Some(sharing))
}

// ── Anonymous error logging (seq 452) ──────────────────────────────────
// Opt-in only, same consent model as feedback (default off, first-run
// prompt alongside feedback, Settings toggle) but a separate record.
// Capture writes a scrubbed entry to a local rotating log, always; the
// feedback channel only ever sees it when the user opted in.

//
// Seq 453 adds the crash path on top of this log: the crash-report
// dialog reads the log with `mcp_error_log` (unsent entries are the
// previous run's leftovers) and sends them with `mcp_flush_error_log`.
// The scrubber, the log shape and the constants below are shared with
// seq 452's lane — the two lanes converge on these exact names at
// merge, so keep them identical here.

/// A path token ends at whitespace, a quote, a closing bracket, a comma,
/// a semicolon, or a colon (the `:12:3` of a stack location survives —
/// line numbers carry no user data). Mirrors `scrubErrorText` in
/// src/lib/error-log.ts; the two must stay in agreement.
pub(super) fn error_token_end(text: &[char], mut i: usize) -> usize {
    while i < text.len() {
        match text[i] {
            ' ' | '\t' | '\n' | '\r' | '"' | '\'' | ')' | ']' | ',' | ';' | ':' => break,
            _ => i += 1,
        }
    }
    i
}

/// A path only starts at a token boundary (start of text, whitespace, or
/// punctuation) — the `/` in a relative path like `src/lib/foo.ts` is a
/// separator mid-word, not an absolute path, and must survive.
pub(super) fn error_token_start(text: &[char], i: usize) -> bool {
    if i == 0 {
        return true;
    }
    matches!(
        text[i - 1],
        ' ' | '\t' | '\n' | '\r' | '"' | '\'' | '(' | '[' | '{' | ',' | ';' | ':' | '='
    )
}

/// Strip user-identifying paths from error text before it is stored or
/// sent. Home directories (`/Users/<name>/`, `/home/<name>/`,
/// `C:\Users\<name>\`), `file://` URLs, and any other absolute path
/// become `[path]`; relative paths (`src/lib/foo.ts:12:3`) survive — they
/// name app code, not the user.
pub(super) fn scrub_error_text(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < chars.len() {
        let rest: String = chars[i..].iter().collect();
        if rest.starts_with("file://") && error_token_start(&chars, i) {
            out.push_str("[path]");
            i = error_token_end(&chars, i + "file://".len());
            continue;
        }
        if (rest.starts_with("/Users/")
            || rest.starts_with("/home/")
            || rest.starts_with("C:\\Users\\")
            || rest.starts_with("C:/Users/"))
            && error_token_start(&chars, i)
        {
            out.push_str("[path]");
            // A Windows path starts with a drive letter (`C:`) — the
            // token skip must start past that colon, or it stops there
            // and leaks the rest of the path (`\Users\smit\...`). The
            // `:line` suffix still ends the token, so it survives.
            let after_drive = if chars.get(i + 1) == Some(&':') { i + 2 } else { i };
            i = error_token_end(&chars, after_drive);
            continue;
        }
        if chars[i].is_ascii_alphabetic()
            && chars.get(i + 1) == Some(&':')
            && (chars.get(i + 2) == Some(&'\\') || chars.get(i + 2) == Some(&'/'))
            && error_token_start(&chars, i)
        {
            out.push_str("[path]");
            i = error_token_end(&chars, i + 2);
            continue;
        }
        if chars[i] == '/' && error_token_start(&chars, i) {
            let end = error_token_end(&chars, i);
            if chars[i + 1..end].contains(&'/') {
                out.push_str("[path]");
                i = end;
                continue;
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    truncate_chars(&out, MAX_ERROR_MESSAGE_CHARS)
}

/// Cap a string at `max` characters (never split a char), appending a
/// marker when truncated. The message cap doubles as the whole-text cap
/// for the scrubber, whose input is already short.
pub(super) fn truncate_chars(text: &str, max: usize) -> String {
    if text.chars().count() <= max {
        return text.to_string();
    }
    let mut out: String = text.chars().take(max).collect();
    out.push_str("… [truncated]");
    out
}

/// One captured error, as stored in `error-log.jsonl` and shown in
/// Settings (newest first). `sent` says whether it went to the Titer
/// team through the feedback channel.
#[derive(Serialize, Deserialize, Clone)]
pub struct ErrorLogEntry {
    pub error_id: String,
    pub ts: u64,
    pub kind: String,
    pub error_type: String,
    pub message: String,
    pub stack: String,
    pub action: String,
    pub app_version: String,
    pub os: String,
    pub sent: bool,
    /// Extended log detail (user agent + location URL, #144): local-only,
    /// never read into a remote payload. `#[serde(default)]` so log
    /// lines written before this field existed still parse.
    #[serde(default)]
    pub extended: Option<String>,
}

/// An error entry's id: "err-" + unix time + 4 random bytes as hex.
/// Same shape as `new_feedback_id` so two errors in the same second
/// never collide.
pub(super) fn new_error_id() -> String {
    let mut bytes = [0u8; 4];
    let random = fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut bytes)).is_ok();
    if random {
        format!("err-{}-{}", now_ts(), bytes.iter().map(|b| format!("{b:02x}")).collect::<String>())
    } else {
        format!("err-{}-00000000", now_ts())
    }
}

/// The stored error-log entries, oldest first (file order). Malformed
/// lines are skipped, not surfaced — a hand-edited file must not break
/// the dialog or the flush.
pub(super) fn error_log_entries(dir: &std::path::Path) -> Vec<ErrorLogEntry> {
    let text = fs::read_to_string(dir.join(ERROR_LOG_FILE)).unwrap_or_default();
    text.lines().filter_map(|line| serde_json::from_str::<ErrorLogEntry>(line).ok()).collect()
}

/// Rewrite the whole error log (used by the flush, which updates `sent`
/// flags, and by the trim below). The file is owner-only (0600) like
/// its neighbours.
pub(super) fn write_error_log_entries(dir: &std::path::Path, entries: &[ErrorLogEntry]) -> Result<(), String> {
    let mut text = String::new();
    for entry in entries {
        let line = serde_json::to_string(entry).map_err(|e| e.to_string())?;
        text.push_str(&line);
        text.push('\n');
    }
    fs::write(dir.join(ERROR_LOG_FILE), text).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(dir.join(ERROR_LOG_FILE), fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

/// Append one entry to the local log, trimming to the newest
/// `MAX_ERROR_LOG_ENTRIES` so the file never grows without bound.
/// Creates the directory when it does not exist yet (the panic hook
/// runs before any command has called `ensure_dir`).
pub(super) fn append_error_log_entry(dir: &std::path::Path, entry: &ErrorLogEntry) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let mut entries = error_log_entries(dir);
    entries.push(entry.clone());
    if entries.len() > MAX_ERROR_LOG_ENTRIES {
        let skip = entries.len() - MAX_ERROR_LOG_ENTRIES;
        entries.drain(..skip);
    }
    write_error_log_entries(dir, &entries)
}

/// Whether the user has opted in to sharing anonymous error reports.
/// Missing, unreadable, or malformed record means "no" — sharing is off
/// until the user explicitly says Share (first-run prompt, or the
/// Settings toggle). Default-off is the whole point: nothing leaves the
/// machine on a guess.
pub(super) fn error_log_sharing_enabled(dir: &std::path::Path) -> bool {
    let Ok(text) = fs::read_to_string(dir.join(ERROR_LOG_CONSENT_FILE)) else {
        return false;
    };
    serde_json::from_str::<serde_json::Value>(&text)
        .ok()
        .and_then(|v| v.get("sharing")?.as_bool())
        .unwrap_or(false)
}

/// The user's error-report-sharing choice, if they have made one:
/// `Some(true)` Share, `Some(false)` Don't share, `None` never asked.
/// A malformed record reads as never asked, so the prompt shows again
/// rather than erroring.
#[tauri::command]
pub fn mcp_error_log_consent(app: AppHandle, state: State<McpState>) -> Result<Option<bool>, String> {
    let dir = state.ensure_dir(&app)?;
    let Ok(text) = fs::read_to_string(dir.join(ERROR_LOG_CONSENT_FILE)) else {
        return Ok(None);
    };
    if text.trim().is_empty() {
        return Ok(None);
    }
    Ok(serde_json::from_str::<serde_json::Value>(&text)
        .ok()
        .and_then(|v| v.get("sharing")?.as_bool()))
}

/// Records the user's error-report-sharing choice (first-run prompt, or
/// the Settings toggle). Overwrites any earlier record; the file is
/// owner-only (0600) like the token. Returns the choice now in effect.
#[tauri::command]
pub fn mcp_set_error_log_consent(app: AppHandle, state: State<McpState>, sharing: bool) -> Result<Option<bool>, String> {
    let dir = state.ensure_dir(&app)?;
    let record = serde_json::json!({ "sharing": sharing, "ts": now_ts() });
    let text = serde_json::to_string(&record).map_err(|e| e.to_string())?;
    fs::write(dir.join(ERROR_LOG_CONSENT_FILE), text).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(dir.join(ERROR_LOG_CONSENT_FILE), fs::Permissions::from_mode(0o600));
    }
    Ok(Some(sharing))
}

/// The saved error-log entries (newest first), for Settings to show.
/// Malformed lines are skipped, not surfaced.
#[tauri::command]
pub fn mcp_error_log(app: AppHandle, state: State<McpState>) -> Result<Vec<ErrorLogEntry>, String> {
    let dir = state.ensure_dir(&app)?;
    let mut entries = error_log_entries(&dir);
    entries.sort_by_key(|e| std::cmp::Reverse(e.ts));
    Ok(entries)
}

/// Strip any inline `[extended] ...` line from an error message (#144).
/// The frontend sends the extended detail (user agent + location URL)
/// in its own local-only field now, but an older frontend — or a
/// hand-edited caller — can still inline it in the message, so the
/// remote payload and the dedup key must strip it either way. A varying
/// URL must neither leak to the feedback server nor defeat dedup.
pub(super) fn message_without_extended(message: &str) -> String {
    message
        .lines()
        .filter(|line| !line.trim_start().starts_with("[extended]"))
        .collect::<Vec<_>>()
        .join("\n")
}

/// One error entry as a feedback-server entry (seq 452). The feedback
/// endpoint needs no new shape: kind "bug", a one-line summary, scrubbed
/// details, and scalar-only context — the server's validation admits all
/// of it, so the report lands as a `[feedback]` Plane issue like any
/// other. The summary carries the error type so triage can group by it.
/// The local-only extended detail (#144) is never included: the payload
/// is built from the message with any inline `[extended]` line stripped,
/// and the separate extended field is never read here.
pub(super) fn error_feedback_entry(entry: &ErrorLogEntry) -> serde_json::Value {
    let clean_message = message_without_extended(&entry.message);
    let first_line = clean_message.lines().next().unwrap_or("error");
    let summary = truncate_chars(
        &format!("[error] {}: {}", entry.error_type, first_line),
        MAX_FEEDBACK_SUMMARY_CHARS,
    );
    let details = truncate_chars(
        &format!(
            "{}\n\nStack (paths scrubbed):\n{}\n\nAction: {}",
            clean_message, entry.stack, entry.action
        ),
        MAX_FEEDBACK_DETAILS_CHARS,
    );
    serde_json::json!({
        "feedback_id": entry.error_id,
        "ts": entry.ts,
        "kind": "bug",
        "summary": summary,
        "details": details,
        "context": {
            "app_version": entry.app_version,
            "os": entry.os,
            "source": "error-log",
            "action": entry.action,
        },
    })
}

/// What one error entry's send attempt came to. The caller (log or
/// flush) decides what stays unsent from this, so a failed POST and a
/// duplicate must not look alike: only a genuine failure leaves an
/// entry `sent: false` for the next retry.
#[derive(Debug, PartialEq)]
pub(super) enum ErrorSendOutcome {
    /// The server took this entry.
    Sent,
    /// An identical error already reached the team within the dedup
    /// window — nothing more to send for this entry.
    Duplicate,
    /// Sharing is off, or the POST failed: still unsent, retry later.
    Unsent,
}

/// Attempt to send one entry through the feedback channel. Gated ONLY
/// on error-report sharing (`error-log-consent.json`): error reports
/// are independent of feedback sharing, so this posts directly with
/// `post_feedback_entry` and never consults `feedback_share_result`
/// (which refuses unless feedback sharing is on too — the old path
/// silently sent nothing with feedback sharing off). Sharing off — or
/// an identical error already sent within the hour — means no POST at
/// all. The entry still stays in the local log either way: the server
/// is a courtesy copy, never the record.
pub(super) async fn try_send_error_entry(
    dir: &std::path::Path,
    url: &str,
    entry: &ErrorLogEntry,
) -> ErrorSendOutcome {
    if !error_log_sharing_enabled(dir) {
        return ErrorSendOutcome::Unsent;
    }
    let already_sent = error_log_entries(dir).iter().any(|e| {
        e.sent
            && e.error_type == entry.error_type
            && message_without_extended(&e.message) == message_without_extended(&entry.message)
            && entry.ts.saturating_sub(e.ts) < ERROR_LOG_DEDUP_WINDOW_SECS
    });
    if already_sent {
        return ErrorSendOutcome::Duplicate;
    }
    let error_entry = error_feedback_entry(entry);
    match post_feedback_entry(url, &error_entry).await {
        Ok(_) => ErrorSendOutcome::Sent,
        Err(_) => ErrorSendOutcome::Unsent,
    }
}

/// Send one captured error and append it to the local log: the
/// `mcp_log_error` body minus the Tauri shell, so tests can drive the
/// real append path without an `AppHandle`. Serialized on
/// `ERROR_LOG_FLUSH_LOCK` with the flush (#72): the send attempt and
/// the append both run under the lock, so an entry can never land
/// while a flush is mid-POST and be wiped by the flush's stale
/// full-file rewrite.
pub(super) async fn log_error_entry(
    dir: &std::path::Path,
    url: &str,
    entry: &mut ErrorLogEntry,
) -> Result<(), String> {
    let _guard = ERROR_LOG_FLUSH_LOCK.lock().await;
    entry.sent = matches!(
        try_send_error_entry(dir, url, entry).await,
        ErrorSendOutcome::Sent
    );
    append_error_log_entry(dir, entry)
}

/// Report one captured error: scrubbed, appended to the local rotating
/// log, and — only when error-report sharing is on — sent through the
/// feedback channel. The answer says what happened to it; a failed send
/// never fails the call (the entry is saved locally and retried by the
/// next flush).
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn mcp_log_error(
    app: AppHandle,
    state: State<'_, McpState>,
    kind: String,
    error_type: String,
    message: String,
    stack: String,
    action: String,
    extended: Option<String>,
) -> Result<serde_json::Value, String> {
    let dir = state.ensure_dir(&app)?;
    let entry = ErrorLogEntry {
        error_id: new_error_id(),
        ts: now_ts(),
        kind: truncate_chars(kind.trim(), MAX_ERROR_FIELD_CHARS),
        error_type: truncate_chars(&scrub_error_text(error_type.trim()), MAX_ERROR_FIELD_CHARS),
        message: truncate_chars(&scrub_error_text(message.trim()), MAX_ERROR_MESSAGE_CHARS),
        stack: truncate_chars(&scrub_error_text(stack.trim()), MAX_ERROR_STACK_CHARS),
        action: truncate_chars(&scrub_error_text(action.trim()), MAX_ERROR_FIELD_CHARS),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        os: std::env::consts::OS.to_string(),
        sent: false,
        // Local-only (#144): scrubbed like everything else, stored in
        // the local log, and never read into a remote payload.
        extended: extended.map(|e| truncate_chars(&scrub_error_text(e.trim()), MAX_ERROR_MESSAGE_CHARS)),
    };
    let mut entry = entry;
    log_error_entry(&dir, &feedback_server_url(), &mut entry).await?;
    Ok(serde_json::json!({
        "error_id": entry.error_id,
        "received": true,
        "sent": entry.sent,
        "sharing": if error_log_sharing_enabled(&dir) { "enabled" } else { "disabled" },
    }))
}

/// One error-log flush at a time, ever: the startup flush, the crash
/// dialog, and Settings → AI Connections all flush the same file, and
/// without this lock their POSTs and `sent` writes interleave. The lock
/// is process-wide — there is one app-data dir — and it is held across
/// the POSTs, so a second flush waits instead of racing the first.
/// It also serializes the appends: `log_error_entry` (the
/// `mcp_log_error` path) holds it across its send attempt + append,
/// and the panic hook takes it with bounded `try_lock` retries — an
/// entry appended while a flush is mid-POST would otherwise be wiped
/// by the flush's stale full-file rewrite (#72).
pub(super) static ERROR_LOG_FLUSH_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// Send unsent error-log entries (e.g. from a previous run's crash) —
/// only when error-report sharing is on, a few at a time. Entries that
/// turn out to be duplicates (an identical error already sent within
/// the hour, or sent earlier in this flush) are marked handled (`sent`)
/// too: they reached the team already, so leaving them `sent: false`
/// would re-trigger the crash dialog on every launch forever. Only a
/// genuinely failed POST leaves an entry unsent. Returns how many were
/// considered, sent, deduplicated, and left failed.
pub(super) async fn flush_error_log_entries(dir: &std::path::Path, url: &str) -> Result<serde_json::Value, String> {
    let _guard = ERROR_LOG_FLUSH_LOCK.lock().await;
    if !error_log_sharing_enabled(dir) {
        return Ok(serde_json::json!({ "flushed": 0, "sent": 0, "duplicates": 0, "failed": 0, "sharing": "disabled" }));
    }
    let mut entries = error_log_entries(dir);
    let mut sent_this_flush: Vec<(String, String)> = Vec::new();
    let mut sent_count = 0;
    let mut duplicate_count = 0;
    let mut failed_count = 0;
    let mut flushed_count = 0;
    for entry in entries.iter_mut().filter(|e| !e.sent).take(ERROR_LOG_FLUSH_BATCH) {
        flushed_count += 1;
        if sent_this_flush.iter().any(|(t, m)| *t == entry.error_type && *m == message_without_extended(&entry.message)) {
            entry.sent = true;
            duplicate_count += 1;
            continue;
        }
        match try_send_error_entry(dir, url, entry).await {
            ErrorSendOutcome::Sent => {
                entry.sent = true;
                sent_count += 1;
                sent_this_flush.push((entry.error_type.clone(), message_without_extended(&entry.message)));
            }
            ErrorSendOutcome::Duplicate => {
                entry.sent = true;
                duplicate_count += 1;
            }
            ErrorSendOutcome::Unsent => {
                failed_count += 1;
            }
        }
    }
    write_error_log_entries(dir, &entries)?;
    Ok(serde_json::json!({
        "flushed": flushed_count,
        "sent": sent_count,
        "duplicates": duplicate_count,
        "failed": failed_count,
        "sharing": "enabled",
    }))
}

/// Send unsent error-log entries (e.g. from a previous run's crash) now
/// that the app is up — only when error-report sharing is on, a few at a
/// time. Serialized on the flush lock, so the startup flush and the
/// crash dialog can never race each other. Returns how many were
/// considered, sent, deduplicated, and left failed.
#[tauri::command]
pub async fn mcp_flush_error_log(app: AppHandle, state: State<'_, McpState>) -> Result<serde_json::Value, String> {
    let dir = state.ensure_dir(&app)?;
    flush_error_log_entries(&dir, &feedback_server_url()).await
}

/// How long the sync append path waits for the error-log lock before
/// falling back to an append-only write: 200 tries x 10 ms = 2 s. A
/// flush holds the lock across its POSTs (up to the 10 s post
/// timeout), so a panic that lands mid-flush usually acquires the
/// lock on a retry once the flush finishes; the fallback only covers
/// a flush that outlasts the whole budget.
pub(super) const ERROR_LOG_FLUSH_LOCK_SYNC_RETRIES: usize = 200;
pub(super) const ERROR_LOG_FLUSH_LOCK_SYNC_RETRY_DELAY_MS: u64 = 10;

/// Append one entry to the local error log from sync code — the panic
/// hook in main.rs, which cannot await the tokio flush lock. Best
/// effort, like the hook: every failure is swallowed. Serialized on
/// `ERROR_LOG_FLUSH_LOCK` with the flush (#72): bounded `try_lock`
/// retries, then an append-only single-line write as a fallback, so
/// the panic is still recorded unless the flush's final rewrite lands
/// in the same instant. No trim on the fallback path — the next
/// locked append or flush trims the file back down.
pub(super) fn append_error_log_entry_from_sync(dir: &std::path::Path, entry: &ErrorLogEntry) {
    for _ in 0..ERROR_LOG_FLUSH_LOCK_SYNC_RETRIES {
        match ERROR_LOG_FLUSH_LOCK.try_lock() {
            Ok(_guard) => {
                let _ = append_error_log_entry(dir, entry);
                return;
            }
            Err(_) => std::thread::sleep(std::time::Duration::from_millis(
                ERROR_LOG_FLUSH_LOCK_SYNC_RETRY_DELAY_MS,
            )),
        }
    }
    let _ = (|| -> Result<(), ()> {
        use std::io::Write;
        let line = serde_json::to_string(entry).map_err(|_| ())?;
        let mut file = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(dir.join(ERROR_LOG_FILE))
            .map_err(|_| ())?;
        writeln!(file, "{line}").map_err(|_| ())?;
        Ok(())
    })();
}

/// Append a Rust panic to the local error log (seq 452). Called from the
/// panic hook installed in main.rs: best-effort only — every failure is
/// swallowed, because a hook must never panic itself. Local only; the
/// entry is sent on the next launch by `mcp_flush_error_log`, if the
/// user opted in to error-report sharing.
pub(crate) fn record_rust_panic(dir: &std::path::Path, info: &std::panic::PanicHookInfo<'_>) {
    let message = if let Some(s) = info.payload().downcast_ref::<&str>() {
        (*s).to_string()
    } else if let Some(s) = info.payload().downcast_ref::<String>() {
        s.clone()
    } else {
        "panic (no message)".to_string()
    };
    let location = info
        .location()
        .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
        .unwrap_or_default();
    let entry = ErrorLogEntry {
        error_id: new_error_id(),
        ts: now_ts(),
        kind: "rust-panic".to_string(),
        error_type: "panic".to_string(),
        message: truncate_chars(&scrub_error_text(&message), MAX_ERROR_MESSAGE_CHARS),
        stack: truncate_chars(&scrub_error_text(&location), MAX_ERROR_STACK_CHARS),
        action: String::new(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        os: std::env::consts::OS.to_string(),
        sent: false,
        extended: None,
    };
    append_error_log_entry_from_sync(dir, &entry);
}

/// Append one backend-captured error to the local rotating error log
/// (seq 452), scrubbed and truncated exactly like the `mcp_log_error`
/// path. Local only — nothing is sent here; the next flush sends it if
/// the user opted in to error-report sharing. Async, so it takes the
/// flush lock instead of the panic hook's bounded sync retries: an
/// append must never land while a flush is mid-POST (#72).
/// Best-effort: every failure is swallowed, so logging can never fail
/// the reply it describes.
pub(crate) async fn record_backend_error(
    dir: &std::path::Path,
    kind: &str,
    error_type: &str,
    message: &str,
    action: &str,
) {
    let _guard = ERROR_LOG_FLUSH_LOCK.lock().await;
    let entry = ErrorLogEntry {
        error_id: new_error_id(),
        ts: now_ts(),
        kind: truncate_chars(kind.trim(), MAX_ERROR_FIELD_CHARS),
        error_type: truncate_chars(&scrub_error_text(error_type.trim()), MAX_ERROR_FIELD_CHARS),
        message: truncate_chars(&scrub_error_text(message.trim()), MAX_ERROR_MESSAGE_CHARS),
        stack: String::new(),
        action: truncate_chars(&scrub_error_text(action.trim()), MAX_ERROR_FIELD_CHARS),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        os: std::env::consts::OS.to_string(),
        sent: false,
        extended: None,
    };
    let _ = append_error_log_entry(dir, &entry);
}

/// Append one feedback entry to the local file (owner-only write is the
/// caller's job on first creation; the file lives in the 0700 `mcp/`
/// directory like its neighbours). Shared by the MCP tool and the direct
/// UI send below, so both save exactly the same way.
pub(super) fn append_feedback_entry(dir: &std::path::Path, entry: &serde_json::Value) -> Result<(), String> {
    let line = serde_json::to_string(entry).map_err(|e| format!("Couldn't record the feedback ({e})."))?;
    {
        use std::io::Write;
        let mut file = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(dir.join(FEEDBACK_FILE))
            .map_err(|e| format!("Couldn't save the feedback ({e})."))?;
        writeln!(file, "{line}").map_err(|e| format!("Couldn't save the feedback ({e})."))?;
    }
    Ok(())
}

/// One UI-submitted feedback entry (Help ▸ Send Feedback): exactly what
/// the dialog promises — the text the user typed, plus the app version
/// and OS for triage. No project file name, no recent activity: the
/// dialog says "Only the text below is ever shared", and the UI send
/// must keep that promise. (`titer_send_feedback`, the AI tool, attaches
/// its own context separately — this is the UI path only.)
pub(super) fn new_ui_feedback_entry(kind: &str, summary: &str, details: &str) -> serde_json::Value {
    serde_json::json!({
        "feedback_id": new_feedback_id(),
        "ts": now_ts(),
        "kind": kind,
        "summary": summary,
        "details": details,
        "context": {
            "app_version": env!("CARGO_PKG_VERSION"),
            "os": std::env::consts::OS,
        },
    })
}

/// Send feedback straight from the UI (seq 453) — the Help ▸ Send
/// Feedback dialog, no AI needed. Same validation, same local-first save
/// and same context (kind + app version + OS, so the Scout/PM pipeline
/// can triage it into a lane) as `titer_send_feedback`; the server copy
/// goes through `feedback_share_result`, so it is consent-gated exactly
/// like the tool's: sharing off means saved locally, nothing leaves the
/// machine.
#[tauri::command]
pub async fn mcp_send_feedback(
    app: AppHandle,
    state: State<'_, McpState>,
    kind: String,
    summary: String,
    details: String,
) -> Result<serde_json::Value, String> {
    let kind = kind.trim();
    if !matches!(kind, "bug" | "missing-feature" | "other") {
        return Err("kind must be one of \"bug\", \"missing-feature\", \"other\".".into());
    }
    let summary = summary.trim();
    if summary.is_empty() {
        return Err("summary is required — one short line saying what is missing or broken.".into());
    }
    if summary.chars().count() > MAX_FEEDBACK_SUMMARY_CHARS {
        return Err(format!(
            "summary is too long ({0} characters) — keep it to {1} characters or fewer.",
            summary.chars().count(),
            MAX_FEEDBACK_SUMMARY_CHARS
        ));
    }
    let details = details.trim();
    if details.is_empty() {
        return Err("details is required — say what was tried, what happened, and what was expected.".into());
    }
    if details.chars().count() > MAX_FEEDBACK_DETAILS_CHARS {
        return Err(format!(
            "details is too long ({0} characters) — keep it to {1} characters or fewer.",
            details.chars().count(),
            MAX_FEEDBACK_DETAILS_CHARS
        ));
    }
    let dir = state.ensure_dir(&app)?;
    let entry = new_ui_feedback_entry(kind, summary, details);
    append_feedback_entry(&dir, &entry)?;
    Ok(feedback_share_result(&dir, &feedback_server_url(), &entry).await)
}

/// Send one SAVED feedback entry to the team (seq 453): Settings → AI
/// Connections lists saved reports, and this is the direct send that
/// replaces the old pre-filled GitHub issue (Issues are off on the repo).
/// No duplicate save — the entry is already in the file; the server copy
/// goes through `feedback_share_result`, so it is consent-gated like
/// every other send.
#[tauri::command]
pub async fn mcp_send_saved_feedback(
    app: AppHandle,
    state: State<'_, McpState>,
    feedback_id: String,
) -> Result<serde_json::Value, String> {
    let dir = state.ensure_dir(&app)?;
    let text = fs::read_to_string(dir.join(FEEDBACK_FILE)).unwrap_or_default();
    let entry = text
        .lines()
        .filter_map(|line| serde_json::from_str::<serde_json::Value>(line).ok())
        .find(|v| v.get("feedback_id").and_then(|v| v.as_str()) == Some(feedback_id.as_str()));
    let Some(entry) = entry else {
        return Err("That feedback report is no longer saved on this machine.".into());
    };
    Ok(feedback_share_result(&dir, &feedback_server_url(), &entry).await)
}


/// The persisted MCP opt-in record: `<app_data>/mcp/mcp-opt-in.json`,
/// `{"enabled": bool, "ts": <unix seconds>}`. The same shape as the
/// feedback-consent record beside it (a boolean needs no secrecy, but the
/// file lives in the same 0700 directory as the token and is written
/// owner-only (0600) like its neighbour, so the whole directory stays
/// uniformly private). A missing, unreadable, or malformed record reads as
/// "never opted in" — off — so the v1.6 off-by-default decision still holds
/// for every user who never turned the server on.
pub(super) fn read_opt_in_file(path: &std::path::Path) -> bool {
    fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .and_then(|v| v.get("enabled")?.as_bool())
        .unwrap_or(false)
}

pub(super) fn write_opt_in_file(path: &std::path::Path, enabled: bool) -> Result<(), String> {
    let record = serde_json::json!({ "enabled": enabled, "ts": now_ts() });
    let text = serde_json::to_string(&record).map_err(|e| e.to_string())?;
    fs::write(path, text).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(path, fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

/// Whether the user has opted in to the MCP server (persisted choice).
/// Reads the record without creating anything: a fresh install has no
/// `mcp/` directory at all, and that reads as off.
pub fn mcp_opted_in(app: &AppHandle) -> bool {
    let Ok(dir) = app.path().app_data_dir() else {
        return false;
    };
    read_opt_in_file(&dir.join("mcp").join(OPT_IN_FILE))
}

/// Launch autostart: if the user previously opted in, start the server, so
/// Antigravity can connect shortly after launch with no toggle-flip. Called
/// once from `setup` in main.rs. A start failure (e.g. all ports 18741–18750
/// busy) is logged to the Activity log, not fatal: the opt-in stays recorded,
/// so the next launch retries.
///
/// The Antigravity entry is re-synced on every launch first (seq 540): a
/// new version may have added tools, so the entry written by the old
/// version is stale — the comparison against the current derived entry
/// rewrites it when it differs, so new tools appear without any manual
/// step. This runs opted in or not: the entry belongs to the user from an
/// earlier connect, and its tool list should match the current server
/// whether the server is on or not.
pub async fn mcp_autostart_if_opted_in(app: AppHandle) {
    {
        let state = app.state::<McpState>();
        reapply_antigravity_entry_if_connected(&app, &state);
    }
    if !mcp_opted_in(&app) {
        return;
    }
    let handle = app.clone();
    let state = app.state::<McpState>();
    if let Err(e) = mcp_set_enabled(handle, state, true).await {
        app.state::<McpState>()
            .log_event("server_autostart_failed", serde_json::json!({ "error": e }));
    }
}

// ── Tool allowlist (v1.7.4) ─────────────────────────────────────────────
// The audit (~/workspace/.helix-mcp-audit/MCP-AUDIT-REPORT.md §5) proved
// the 5-tool `enabledTools` in Antigravity's config is advisory only: the
// server advertised all 52 tools and any client could call them. The
// allowlist makes that list real, server-side: `tools/list` advertises
// only the allowed tools, and a call to any other tool is rejected with a
// message naming the tool and its group (see `call_tool` below). The
// stdio bridge is untouched — it stays a byte-forwarder (contract
// §11.2) and naturally advertises only what the server advertises.
//
// Groups, not one checkbox per tool: every tool belongs to exactly one group
// (the unit test `allowlist_groups_cover_all_tools_once` pins the
// inventory), so the enabled groups fully determine the advertised set.
// The `destructive` group holds the tools that delete a whole node,
// run arbitrary scripts, or persist one with a run-on-open/close hook
// (`titer_delete_node`, `titer_run_script`, `titer_save_saved_script`,
// `titer_delete_saved_script`);
// deleting and overwriting also live elsewhere — `titer_delete_layout`,
// `titer_delete_drawing_object` and `titer_delete_floating_note` in
// `graphs`, closing in `project`
// / `tabs`, cloud overwrites in `cloud` — each toggle grants only its
// own area.

/// One allowlist group: the toggle the user sees in Settings → AI
/// Connections, and the tools it unlocks.
pub(crate) struct AllowlistGroup {
    pub(crate) id: &'static str,
    pub(crate) label: &'static str,
    pub(crate) description: &'static str,
    pub(crate) tools: &'static [&'static str],
}

/// Default-on policy (Smit, Dec 2026): every tool group is on by
/// default except the external-effect groups — `destructive`,
/// `export`, `cloud`, `project` and `feedback` stay opt-in, and
/// `flow` stays opt-in with the FlowJo module toggle. A persisted
/// allowlist record is honoured exactly as written once it
/// carries `ALLOWLIST_VERSION`; the one exception is the one-time
/// migration of a pre-2.16 unversioned record holding exactly the
/// old `["read"]` default (sweep 163), which gains this set. This
/// also sets the fresh-install / missing-record default. Note: the
/// Antigravity entry below derives its `enabledTools` from this
/// allowlist (seq 540) — there is no separate hardcoded list.
pub(super) const ALLOWLIST_DEFAULT_GROUPS: &[&str] = &[
    "read",
    "read_more",
    "discovery",
    "tabs",
    "tables",
    "analyses",
    "graphs",
    "settings",
];

/// The persisted allowlist record version. Records written before
/// 2.16 carry no `version`; every write now stamps this, which is
/// what makes the `["read"]` migration one-time: a version-1
/// record holding exactly `["read"]` is an explicit choice made
/// after the migration and is honoured as written.
pub(super) const ALLOWLIST_VERSION: u64 = 1;

/// The pre-2.16 fresh-install default: the read group only. An
/// unversioned record holding exactly this never chose anything
/// beyond what a fresh install started with.
const ALLOWLIST_OLD_DEFAULT_GROUPS: &[&str] = &["read"];

pub(crate) const ALLOWLIST_GROUPS: &[AllowlistGroup] = &[
    AllowlistGroup {
        id: "read",
        label: "Read project data",
        description: "List projects, tables, plugin analyses, automatic backups, the graph gallery and the scripts saved in the project; read summaries, results, graphs and the provenance manifest.",
        tools: &[
            "titer_list_projects",
            "titer_list_tables",
            "titer_list_gallery",
            "titer_list_saved_scripts",
            "titer_read_table_summary",
            "titer_read_results",
            "titer_read_graph",
            "titer_list_backups",
            "titer_list_plugin_analyses",
            "titer_read_provenance",
        ],
    },
    AllowlistGroup {
        id: "read_more",
        label: "Read more",
        description: "Figures, info sheets, and the activity and error logs.",
        tools: &["titer_read_figure", "titer_read_info_sheet", "titer_read_activity", "titer_read_error_log"],
    },
    AllowlistGroup {
        id: "feedback",
        label: "Send feedback",
        description: "Report a missing feature or a bug to the Titer team, and set whether feedback is shared with the team. Not a read: the report is always saved on this machine, and sent to the feedback server only when feedback sharing is on.",
        tools: &["titer_send_feedback", "titer_set_feedback_sharing"],
    },
    AllowlistGroup {
        id: "discovery",
        label: "Discover projects and params",
        description: "Summarise projects, search nodes by name, list templates, and look up an analysis type's valid params before running it.",
        tools: &["titer_project_summary", "titer_search", "titer_get_analysis_params", "titer_list_templates"],
    },
    AllowlistGroup {
        id: "project",
        label: "Open and save projects",
        description: "Create, open, save, close, import and merge projects; diff this project against another .hlx file; inspect the Titer graphs embedded in a Word/PowerPoint file and the print readiness of a PDF/EPS/TIFF export, at paths the assistant names.",
        tools: &[
            "titer_create_project",
            "titer_open_project",
            "titer_save_project",
            "titer_close_project",
            "titer_import_prism",
            "titer_import_data_file",
            "titer_merge_project",
            "titer_diff_project",
            "titer_inspect_office_document",
            "titer_inspect_export_preflight",
        ],
    },
    AllowlistGroup {
        id: "tabs",
        label: "Manage tabs",
        description: "List, open, close, switch and reorder the window's tabs.",
        tools: &[
            "titer_list_tabs",
            "titer_open_tab",
            "titer_close_tab",
            "titer_activate_tab",
            "titer_move_tab",
        ],
    },
    AllowlistGroup {
        id: "tables",
        label: "Edit tables",
        description: "Create, write, edit, convert, freeze, duplicate, rename and reorder tables; organise tables into folders; update sheet metadata (note, tags, highlight) and activate a sheet; undo and redo.",
        tools: &[
            "titer_create_table",
            "titer_write_table",
            "titer_edit_table",
            "titer_check_table_compatibility",
            "titer_convert_to_nested",
            "titer_convert_nested_import",
            "titer_freeze_table",
            "titer_refresh_linked_data",
            "titer_duplicate_table_family",
            "titer_rename_node",
            "titer_reorder_nodes",
            "titer_list_table_folders",
            "titer_create_table_folder",
            "titer_update_table_folder",
            "titer_delete_table_folder",
            "titer_set_table_folder",
            "titer_update_sheet_metadata",
            "titer_activate_node",
            "titer_undo",
            "titer_redo",
        ],
    },
    AllowlistGroup {
        id: "analyses",
        label: "Run analyses",
        description: "Run, re-run and freeze analyses, simulate data, apply methods and the wand; check job status.",
        tools: &[
            "titer_run_analysis",
            "titer_rerun_analysis",
            "titer_run_plugin_analysis",
            "titer_freeze_analysis",
            "titer_set_result_cell_background",
            "titer_clone_analysis",
            "titer_repoint_analysis",
            "titer_simulate_data",
            "titer_sample_size_power",
            "titer_run_workbench_calculator",
            "titer_recommend_tests",
            "titer_apply_method",
            "titer_apply_wand",
            "titer_batch_run_analysis",
            "titer_run_workflow",
            "titer_draft_workflow",
            "titer_read_job",
            "titer_list_jobs",
            "titer_cancel_job",
        ],
    },
    AllowlistGroup {
        id: "graphs",
        label: "Build graphs and figures",
        description: "Build, update and clone graphs; save, apply and manage graph layouts; make figures and info sheets; freeze graphs and figures; draw and add sticky notes.",
        tools: &[
            "titer_build_graph",
            "titer_create_graph",
            "titer_update_graph",
            "titer_clone_graph",
            "titer_unify_graphs",
            "titer_clone_figure",
            "titer_freeze_graph",
            "titer_freeze_figure",
            "titer_add_drawing_object",
            "titer_update_drawing_object",
            "titer_delete_drawing_object",
            "titer_arrange_drawing_objects",
            "titer_read_floating_notes",
            "titer_add_floating_note",
            "titer_update_floating_note",
            "titer_delete_floating_note",
            "titer_create_figure",
            "titer_update_figure",
            "titer_create_info_sheet",
            "titer_update_info_sheet",
            "titer_list_regenerable_graphs",
            "titer_regenerate_graphs",
            "titer_list_layouts",
            "titer_duplicate_gallery_graphs",
            "titer_save_layout",
            "titer_apply_layout",
            "titer_rename_layout",
            "titer_update_layout",
            "titer_delete_layout",
        ],
    },
    AllowlistGroup {
        id: "export",
        label: "Export",
        description: "Export graphs, figures and tables to files, export a FAIR RO-Crate archive, save the project as a template/example/method file, and copy graphs and tables to the clipboard.",
        tools: &[
            "titer_save_as_template",
            "titer_export_graph",
            "titer_export_figure",
            "titer_export_office",
            "titer_export_table_data",
            "titer_export_all_graphs",
            "titer_copy_graph_image",
            "titer_copy_table",
            "titer_export_ro_crate",
        ],
    },
    AllowlistGroup {
        id: "cloud",
        label: "Cloud (Box)",
        description: "List, download and upload files in connected Box storage.",
        tools: &[
            "titer_cloud_status",
            "titer_cloud_list",
            "titer_cloud_metadata",
            "titer_cloud_revisions",
            "titer_cloud_download",
            "titer_cloud_upload",
            "titer_cloud_upload_new",
            "titer_cloud_create_folder",
            "titer_cloud_move",
        ],
    },
    AllowlistGroup {
        id: "destructive",
        label: "Destructive actions",
        description: "Delete nodes, run scripts, dry-run preview a script (it still executes the script engine on a copy), save or delete scripts stored in the project (a saved script can run automatically when the project opens or closes), update graph pictures inside Word/PowerPoint documents in place, and apply a selective merge from another project file.",
        tools: &[
            "titer_relink_office_document",
            "titer_delete_node",
            "titer_run_script",
            "titer_preview_script",
            "titer_save_saved_script",
            "titer_delete_saved_script",
            "titer_apply_selective_merge",
        ],
    },
    AllowlistGroup {
        id: "flow",
        label: "Flow cytometry (FlowJo)",
        description: "Import FCS files as flow samples, compensate spillover, transform and gate populations, compute statistics, and export FlowJo workspaces and FCS files.",
        tools: &["titer_import_fcs", "titer_apply_flow_compensation", "titer_transform_flow_parameter", "titer_flow_population_stats", "titer_create_flow_gate", "titer_list_flow_gates", "titer_apply_flow_gates", "titer_export_flow_workspace", "titer_export_flow_fcs"],
    },
    AllowlistGroup {
        id: "settings",
        label: "Preferences and update status",
        description: "Read and set the Preferences-dialog settings (autosave, theme, fonts, units, decimal separator, FlowJo module, print settings, new-graph defaults, default folders, clipboard options), manage template folders, list AI providers (metadata only, never keys) and read the update status. Telemetry consent, feedback sharing and installing updates stay with the user unless the feedback group is on.",
        tools: &[
            "titer_get_preferences",
            "titer_set_preference",
            "titer_update_status",
            "titer_list_ai_providers",
            "titer_manage_template_folders",
        ],
    },
];

/// The group a tool belongs to, if it is a real tool at all.
pub(super) fn allowlist_group_of(tool: &str) -> Option<&'static AllowlistGroup> {
    ALLOWLIST_GROUPS.iter().find(|g| g.tools.contains(&tool))
}

/// The tools a set of enabled groups unlocks. Pure: unit-tested below.
pub(super) fn allowed_tools(groups: &HashSet<String>) -> HashSet<String> {
    ALLOWLIST_GROUPS
        .iter()
        .filter(|g| groups.contains(g.id))
        .flat_map(|g| g.tools.iter().map(|t| t.to_string()))
        .collect()
}

/// Serialises every allowlist record read-modify-write in this
/// process (sweep 167): the migration inside `read_allowlist_groups`
/// and the Settings save through `write_allowlist_file` hold it, so
/// a migrating read can never overwrite a Settings choice saved at
/// the same moment (and vice versa). The byte-recheck loop alone
/// left that window open between the recheck and the write. Same
/// pattern as the chat record lock in `ai_chat_tools.rs`.
static ALLOWLIST_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

pub(super) fn allowlist_guard() -> std::sync::MutexGuard<'static, ()> {
    // A poisoned lock only means some holder panicked; the record on
    // disk is still the authority, so keep going rather than wedging
    // every later tools/list and Settings read.
    ALLOWLIST_LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

/// Cross-process companion to `ALLOWLIST_LOCK`: a lockfile beside
/// the record, created with `create_new` (atomic on the filesystems
/// the app profile lives on), held across the migration's
/// recheck-and-write and across a Settings save, so a second app
/// instance on the same profile cannot swap the record between the
/// recheck and the write and have its choice overwritten by the
/// migrated defaults (sweep 167, mirroring the chat record lock).
/// Best-effort by design: if the lock cannot be taken within the
/// wait — contention past any plausible critical section, or a
/// stale lockfile from a crashed instance younger than the stale
/// bound — the caller proceeds unlocked (exactly the recheck-loop
/// behaviour) rather than wedging every tools/list; a lockfile
/// older than the stale bound is stolen (removed and re-created),
/// since no live holder keeps one that long. The critical section
/// is a few small file reads/writes, so the bounds are generous.
pub(super) struct AllowlistFileLock {
    path: std::path::PathBuf,
    pub(super) held: bool,
    /// Ownership token written into the lockfile on create: `Drop` claims the file by rename and removes it only
    /// while the claimed copy still carries this token (chat-lock lesson),
    /// so a holder stolen from after the stale bound cannot delete
    /// the stealer's fresh lockfile and admit a third holder.
    /// Empty when unheld.
    token: String,
}

const ALLOWLIST_FILE_LOCK_WAIT: Duration = Duration::from_millis(500);
const ALLOWLIST_FILE_LOCK_STALE: Duration = Duration::from_secs(10);

/// A token no other holder mints: pid + a process counter + the
/// wall-clock nanosecond. Uniqueness is all that matters — it is
/// compared, never parsed.
fn allowlist_lock_token() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!(
        "{}-{}-{}",
        std::process::id(),
        COUNTER.fetch_add(1, Ordering::Relaxed),
        nanos
    )
}

fn allowlist_lock_is_stale(path: &std::path::Path, stale_after: Duration) -> bool {
    std::fs::metadata(path)
        .and_then(|m| m.modified())
        .map(|modified| modified.elapsed().is_ok_and(|age| age > stale_after))
        .unwrap_or(false)
}

pub(super) fn acquire_allowlist_file_lock(dir: &std::path::Path, max_wait: Duration) -> AllowlistFileLock {
    acquire_allowlist_file_lock_with_stale(dir, max_wait, ALLOWLIST_FILE_LOCK_STALE)
}

/// The claim name a lockfile is renamed to while its ownership is
/// checked (steal / release): unique per attempt via the attempter's
/// token, beside the lockfile so the rename stays on one filesystem.
fn allowlist_lock_claim_path(path: &std::path::Path, kind: &str, token: &str) -> std::path::PathBuf {
    let mut claim = path.as_os_str().to_owned();
    claim.push(format!(".{kind}-{token}"));
    std::path::PathBuf::from(claim)
}

/// Remove a claim file, retrying briefly (a just-renamed file can be
/// momentarily busy on Windows). Every claim path ends here or in
/// `restore_allowlist_lock_claim`, so claim files never leak on a
/// completed steal/release (chat-lock lesson).
fn remove_allowlist_lock_claim(claim: &std::path::Path) {
    for attempt in 0..20 {
        match std::fs::remove_file(claim) {
            Ok(()) => return,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return,
            Err(_) if attempt < 19 => std::thread::sleep(Duration::from_millis(5)),
            Err(_) => return,
        }
    }
}

/// Put a claimed lockfile back at `path` without overwriting
/// anything newer, then remove the claim copy (chat-lock lesson). The
/// hard-link fails while the path is taken — a third holder may
/// have created its lockfile in the gap between our claim-by-rename
/// and this restore (the steal-restore gap: removing
/// the claim copy anyway, deleting the fresh holder's lockfile
/// from under it and admitting the third holder alongside it).
/// Retry briefly instead: the third holder's critical section is a
/// few small file writes, so it releases and the claimed file goes
/// back before its owner's `Drop` looks for it. The claim copy is
/// removed on every exit — restored, un-restorable, or timed out —
/// so no claim file leaks.
fn restore_allowlist_lock_claim(claim: &std::path::Path, path: &std::path::Path) {
    for attempt in 0..100 {
        match std::fs::hard_link(claim, path) {
            Ok(()) => {
                remove_allowlist_lock_claim(claim);
                return;
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists && attempt < 99 => {
                std::thread::sleep(Duration::from_millis(5));
            }
            Err(_) => break,
        }
    }
    // Hard-link unavailable (or the path stayed taken past the
    // bound): restore by copying through a `create_new` file, which
    // is atomic no-overwrite — the old exists-check-then-rename
    // fallback (chat-lock lesson) could overwrite a third holder that
    // created its lockfile between the check and the rename, the
    // exact gap this restore exists to close. If the path is taken
    // (or the copy fails) the claim copy is removed rather than
    // leaked, and whatever holds the path is left untouched.
    let _ = restore_allowlist_lock_claim_by_copy(claim, path);
    remove_allowlist_lock_claim(claim);
}

/// The copy fallback of `restore_allowlist_lock_claim`, split out
/// so its mtime preservation is unit-testable without forcing a
/// hard-link failure. Returns true when the claim's contents are
/// back at `path`.
///
/// the copy is a NEW inode, unlike the hard-link — a
/// holder that created the lockfile but has not yet written its
/// token writes into the renamed claim inode, leaving an empty
/// lockfile at `path` no Drop can prove ownership of (waiters
/// proceed unlocked after their bound; the stale bound reclaims
/// it — the documented best-effort). What the copy must not do is
/// also reset the stale clock: the claim's mtime is restored on
/// the new file, so a lock already near/past the stale bound is
/// stealable on its original schedule, not a full bound later.
fn restore_allowlist_lock_claim_by_copy(claim: &std::path::Path, path: &std::path::Path) -> bool {
    use std::io::Write as _;
    let Ok(contents) = std::fs::read(claim) else {
        return false;
    };
    let claim_modified = std::fs::metadata(claim).and_then(|m| m.modified()).ok();
    let Ok(mut restored) = std::fs::OpenOptions::new().write(true).create_new(true).open(path)
    else {
        return false;
    };
    if restored.write_all(&contents).is_err() {
        // A failed copy leaves at most a partial-token file at the
        // path; removing it here could delete a replacement
        // holder's lockfile, so the stale bound reclaims it.
        return false;
    }
    if let Some(modified) = claim_modified {
        // Best-effort: the contents are restored either way; a
        // filesystem that refuses the timestamp keeps the fresh
        // mtime and the stale bound still reclaims the lock.
        let _ = restored.set_modified(modified);
    }
    true
}

/// Release the lockfile at `path` if it is still `token`'s, by
/// claiming it first (chat-lock lesson): rename to a unique claim
/// name, verify the token on the CLAIMED copy, then remove it — or
/// restore it untouched when it belongs to someone else. The old
/// read-compare-remove `Drop` had a TOCTOU window between the read
/// and the remove in which a stealer could replace the file and
/// have its fresh lockfile deleted by the stolen-from holder. The
/// rename is atomic, so exactly the file verified is the file
/// removed/restored. `allow_unwritten` is for the create path whose
/// token write just failed: an empty/partial prefix of our token is
/// our own just-created file, not a stealer's.
fn release_allowlist_lockfile(path: &std::path::Path, token: &str, allow_unwritten: bool) {
    if token.is_empty() {
        return;
    }
    let claim = allowlist_lock_claim_path(path, "release", token);
    if std::fs::rename(path, &claim).is_err() {
        // Already gone (stolen and released, or never created):
        // nothing claimed, no claim file created.
        return;
    }
    let contents = std::fs::read_to_string(&claim).unwrap_or_default();
    let contents = contents.trim();
    // Sweep 134: an EMPTY claimed file is not proof of ownership on
    // the unwritten path — a foreign holder's just-created lockfile
    // (created, token not yet written) is empty too, and deleting it
    // would admit a second holder beside it. Only a non-empty
    // proper prefix of our token reads as our partial write; an
    // empty file is restored and the stale bound reclaims it if it
    // really was ours.
    if contents == token
        || (allow_unwritten && !contents.is_empty() && token.starts_with(contents))
    {
        remove_allowlist_lock_claim(&claim);
    } else {
        restore_allowlist_lock_claim(&claim, path);
    }
}

fn acquire_allowlist_file_lock_with_stale(
    dir: &std::path::Path,
    max_wait: Duration,
    stale_after: Duration,
) -> AllowlistFileLock {
    use std::io::Write as _;
    let path = dir.join(format!("{ALLOWLIST_FILE}.lock"));
    let token = allowlist_lock_token();
    let deadline = std::time::Instant::now() + max_wait;
    // Steals are bounded as well as waited (chat-lock lesson): a stale
    // lockfile that cannot be claimed must not spin the loop at
    // 100% CPU holding `ALLOWLIST_LOCK` — the documented contract
    // is to proceed unlocked rather than wedge.
    let mut steals = 0u32;
    loop {
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                if file.write_all(token.as_bytes()).is_err() {
                    // Our own just-created file: remove it rather
                    // than leave a tokenless lockfile no Drop can
                    // prove ownership of, and proceed unlocked.
                    // Claim-by-rename (chat-lock lesson), so a stealer's
                    // replacement in the meantime is restored, not
                    // deleted.
                    drop(file);
                    release_allowlist_lockfile(&path, &token, true);
                    return AllowlistFileLock { path, held: false, token: String::new() };
                }
                return AllowlistFileLock { path, held: true, token };
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
                if steals < 3 && allowlist_lock_is_stale(&path, stale_after) {
                    steals += 1;
                    // Claim the stale file by renaming it to a name
                    // only this attempt uses (chat-lock lesson): the rename
                    // is atomic, so of two waiters judging the lock
                    // stale exactly one claims the file at the path,
                    // and the other's rename fails (or claims a
                    // later file, caught by the age re-check) instead
                    // of blindly deleting the winner's fresh
                    // lockfile. A failed rename (read-only profile
                    // dir, sharing violation) falls through to the
                    // deadline/sleep below — never a spin.
                    let claim = allowlist_lock_claim_path(&path, "steal", &token);
                    if std::fs::rename(&path, &claim).is_ok() {
                        if allowlist_lock_is_stale(&claim, stale_after) {
                            remove_allowlist_lock_claim(&claim);
                        } else {
                            // The file claimed is fresh — it was
                            // re-created after our stale check and
                            // belongs to a live holder. Put it back
                            // (chat-lock lesson).
                            restore_allowlist_lock_claim(&claim, &path);
                        }
                        continue;
                    }
                }
                if std::time::Instant::now() >= deadline {
                    return AllowlistFileLock { path, held: false, token: String::new() };
                }
                std::thread::sleep(Duration::from_millis(10));
            }
            // Any other failure (missing dir, permissions): proceed
            // unlocked — the record read/write surfaces it as before.
            Err(_) => return AllowlistFileLock { path, held: false, token: String::new() },
        }
    }
}

impl Drop for AllowlistFileLock {
    fn drop(&mut self) {
        // Remove only our own lockfile, claimed by rename first
        // (chat-lock lesson): if this holder
        // outlived the stale bound and was stolen from, the file at
        // the path is the stealer's and is restored untouched.
        if self.held {
            release_allowlist_lockfile(&self.path, &self.token, false);
        }
    }
}

/// The enabled groups from the persisted record: the `groups` array, with
/// unknown ids dropped. Only a missing file (never visited Settings)
/// reads as the default-on set (`ALLOWLIST_DEFAULT_GROUPS`). Fail
/// closed otherwise: an unreadable file, malformed JSON, or a record
/// without a `groups` array enables nothing — a corrupt record must
/// never widen access to the default-on set. An explicit empty array
/// is honoured (nothing advertised).
///
/// One-time migration (sweep 163): an unversioned (pre-2.16) record
/// holding exactly the old `["read"]` default gains the default-on
/// set and is rewritten stamped `ALLOWLIST_VERSION`, so existing
/// installs get the 96 default-on tools instead
/// of staying read-only forever. Any other unversioned set is an
/// explicit custom choice: preserved exactly, only stamped. A
/// versioned record (or one whose `version` is not a number) is
/// honoured exactly as written and never rewritten, so turning
/// groups back off after the migration — down to exactly `["read"]`
/// — is respected. The rewrite is best-effort and rechecked against
/// the bytes read, so a concurrent Settings save is honoured
/// instead of clobbered; if the rewrite fails the migrated groups
/// still apply this read and the next read retries. The whole
/// read-migrate-write holds `ALLOWLIST_LOCK` plus its lockfile
/// companion (sweep 167), shared with the Settings save, so the
/// recheck-to-write window cannot be raced in this process (and,
/// best-effort, not by a second instance either).
pub(super) fn read_allowlist_groups(dir: &std::path::Path) -> HashSet<String> {
    // Sweep 170 fast path: this read runs on every tools/list and
    // tools/call, but the sweep-167 mutex + lockfile exist only to
    // serialise the one-time migration write against a Settings
    // save. Taking them on every read serialised the hot path
    // behind any holder — and behind a stale lockfile younger than
    // the stale bound, every call waited the full lock wait before
    // proceeding unlocked. A record that needs no migration (the
    // steady state: versioned, missing, or unreadable/malformed —
    // all honoured exactly as written, never rewritten) is read
    // unlocked; only a record that actually needs the migration
    // write takes the locks, and the locked path re-reads and
    // rechecks before writing, so a Settings save landing between
    // this probe and the lock is still honoured.
    match fs::read_to_string(dir.join(ALLOWLIST_FILE)) {
        Ok(text) => {
            let Ok(value) = serde_json::from_str::<serde_json::Value>(&text) else {
                return HashSet::new();
            };
            let Some(groups) = value.get("groups").and_then(|v| v.as_array()) else {
                return HashSet::new();
            };
            let needs_migration = match value.get("version") {
                None => true,
                Some(version) => matches!(version.as_u64(), Some(v) if v < ALLOWLIST_VERSION),
            };
            if !needs_migration {
                return groups
                    .iter()
                    .filter_map(|v| v.as_str())
                    .filter(|id| ALLOWLIST_GROUPS.iter().any(|g| g.id == *id))
                    .map(str::to_string)
                    .collect();
            }
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            return ALLOWLIST_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect();
        }
        Err(_) => return HashSet::new(),
    }
    read_allowlist_groups_migrating(dir)
}

/// The locked read-migrate-write, entered only when the unlocked
/// probe above saw a record needing the one-time migration.
fn read_allowlist_groups_migrating(dir: &std::path::Path) -> HashSet<String> {
    let _guard = allowlist_guard();
    let _file_lock = acquire_allowlist_file_lock(dir, ALLOWLIST_FILE_LOCK_WAIT);
    let default: HashSet<String> = ALLOWLIST_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect();
    // Bounded re-read loop for the migration recheck: a writer that
    // does not take the lock (or a lock wait that timed out) could
    // still swap the record between our read and the migration
    // write. If it did, honour the newer record instead.
    for _ in 0..3 {
        let text = match fs::read_to_string(dir.join(ALLOWLIST_FILE)) {
            Ok(text) => text,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return default,
            Err(_) => return HashSet::new(),
        };
        let Ok(value) = serde_json::from_str::<serde_json::Value>(&text) else {
            return HashSet::new();
        };
        let Some(groups) = value.get("groups").and_then(|v| v.as_array()) else {
            return HashSet::new();
        };
        let groups: HashSet<String> = groups
            .iter()
            .filter_map(|v| v.as_str())
            .filter(|id| ALLOWLIST_GROUPS.iter().any(|g| g.id == *id))
            .map(str::to_string)
            .collect();
        let needs_migration = match value.get("version") {
            None => true,
            Some(version) => matches!(version.as_u64(), Some(v) if v < ALLOWLIST_VERSION),
        };
        if !needs_migration {
            return groups;
        }
        let old_default: HashSet<String> =
            ALLOWLIST_OLD_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect();
        let migrated = if groups == old_default { default.clone() } else { groups };
        match fs::read_to_string(dir.join(ALLOWLIST_FILE)) {
            Ok(current) if current == text => {
                let _ = write_allowlist_file_locked(dir, &migrated);
                return migrated;
            }
            Ok(_) => continue,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return default,
            Err(_) => return migrated,
        }
    }
    // The record kept changing under us: honour the latest read
    // without stamping it; the next read retries the migration.
    match fs::read_to_string(dir.join(ALLOWLIST_FILE)) {
        Ok(text) => {
            let Ok(value) = serde_json::from_str::<serde_json::Value>(&text) else {
                return HashSet::new();
            };
            let Some(groups) = value.get("groups").and_then(|v| v.as_array()) else {
                return HashSet::new();
            };
            let groups: HashSet<String> = groups
                .iter()
                .filter_map(|v| v.as_str())
                .filter(|id| ALLOWLIST_GROUPS.iter().any(|g| g.id == *id))
                .map(str::to_string)
                .collect();
            let old_default: HashSet<String> =
                ALLOWLIST_OLD_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect();
            let unversioned = value.get("version").is_none()
                || matches!(
                    value.get("version").and_then(|v| v.as_u64()),
                    Some(v) if v < ALLOWLIST_VERSION
                );
            if unversioned && groups == old_default {
                default
            } else {
                groups
            }
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => default,
        Err(_) => HashSet::new(),
    }
}

/// Record a Settings choice (`mcp_set_allowlist`) under the same
/// `ALLOWLIST_LOCK` + lockfile the migration read holds (sweep
/// 167), so a save can never land between a migrating read's
/// recheck and its write and be overwritten by the migrated
/// defaults.
pub(super) fn write_allowlist_file(dir: &std::path::Path, groups: &HashSet<String>) -> Result<(), String> {
    let _guard = allowlist_guard();
    let _file_lock = acquire_allowlist_file_lock(dir, ALLOWLIST_FILE_LOCK_WAIT);
    write_allowlist_file_locked(dir, groups)
}

/// The allowlist write itself. Callers hold `ALLOWLIST_LOCK` (the
/// migration read above, and `write_allowlist_file`).
fn write_allowlist_file_locked(dir: &std::path::Path, groups: &HashSet<String>) -> Result<(), String> {
    let mut sorted: Vec<&String> = groups.iter().collect();
    sorted.sort();
    let record =
        serde_json::json!({ "groups": sorted, "ts": now_ts(), "version": ALLOWLIST_VERSION });
    let text = serde_json::to_string(&record).map_err(|e| e.to_string())?;
    // Atomic temp + rename via `write_private_record` (sweep 163):
    // a pid+nanos temp name opened `create_new` at mode 0600 and
    // fsynced before the rename, so concurrent saves cannot share
    // one pid-only temp path and a crash mid-write can never leave
    // a truncated record (which reads fail-closed as no groups).
    crate::ai::write_private_record(&dir.join(ALLOWLIST_FILE), text.as_bytes())
        .map_err(|e| e.to_string())
}

/// The tools this server may advertise and run, from the persisted
/// record. No `mcp/` directory known yet (`dir` unset) fails closed
/// with nothing advertised (sweep 163, mirroring the chat side's
/// sweep-117 rule): only a known directory with a genuinely
/// missing record is a fresh install earning the default-on set —
/// an unknown directory must not widen to the 96 default-on tools.
pub(super) fn load_allowlist(state: &McpState) -> HashSet<String> {
    match state.dir() {
        Some(dir) => allowed_tools(&read_allowlist_groups(&dir)),
        None => HashSet::new(),
    }
}

/// The rejection a disallowed call gets: names the tool and the group
/// that gates it, and points at the toggle that enables it. Returned as
/// a tool-level error (`isError: true`) so the caller's client renders
/// the message instead of an opaque protocol error.
pub(super) fn allowlist_rejection(tool: &str) -> String {
    let group = allowlist_group_of(tool).map(|g| g.label).unwrap_or("unknown");
    format!(
        "“{tool}” is not enabled: it belongs to the “{group}” tool group, which is off. The destructive, export, cloud, project, feedback and flow groups are opt-in. To let your AI use it, turn “{group}” on in Titer → Settings → AI Connections, then reconnect your AI app."
    )
}

/// One allowlist group as Settings shows it: id, label, description, the
/// tools it unlocks, and whether it is on right now.
#[derive(Serialize)]
pub struct McpAllowlistGroup {
    pub id: String,
    pub label: String,
    pub description: String,
    pub tools: Vec<String>,
    pub enabled: bool,
}

pub(super) fn allowlist_groups_for_ui(enabled: &HashSet<String>) -> Vec<McpAllowlistGroup> {
    ALLOWLIST_GROUPS
        .iter()
        .map(|g| McpAllowlistGroup {
            id: g.id.to_string(),
            label: g.label.to_string(),
            description: g.description.to_string(),
            tools: g.tools.iter().map(|t| t.to_string()).collect(),
            enabled: enabled.contains(g.id),
        })
        .collect()
}

/// The allowlist groups with their current on/off state, for Settings →
/// AI Connections to render as toggles.
#[tauri::command]
pub fn mcp_allowlist(app: AppHandle, state: State<McpState>) -> Result<Vec<McpAllowlistGroup>, String> {
    let dir = state.ensure_dir(&app)?;
    Ok(allowlist_groups_for_ui(&read_allowlist_groups(&dir)))
}

/// Records the user's allowlist choice (Settings → AI Connections).
/// Unknown group ids are dropped; an empty list is a valid explicit
/// choice (nothing advertised). Returns the groups now in effect. Takes
/// effect immediately: `tools/list` and `tools/call` read the allowlist
/// live, and connected clients get `notifications/tools/list_changed`
/// (seq 540) — no reconnect needed for a client that honors it. The
/// Antigravity config entry is re-applied too, so its `enabledTools`
/// matches the new allowlist.
#[tauri::command]
pub fn mcp_set_allowlist(
    app: AppHandle,
    state: State<'_, McpState>,
    groups: Vec<String>,
) -> Result<Vec<McpAllowlistGroup>, String> {
    let dir = state.ensure_dir(&app)?;
    let enabled: HashSet<String> =
        groups.into_iter().filter(|g| ALLOWLIST_GROUPS.iter().any(|def| def.id == *g)).collect();
    write_allowlist_file(&dir, &enabled)?;
    let mut sorted: Vec<&String> = enabled.iter().collect();
    sorted.sort();
    state.log_event("allowlist_changed", serde_json::json!({ "groups": sorted }));
    // Heal a stale Antigravity entry (e.g. pre-seq-540, without
    // `titer_send_feedback`) for an already-connected user.
    reapply_antigravity_entry_if_connected(&app, &state);
    // Tell live sessions the list changed, so clients that honor the
    // notification re-list without a restart (seq 540).
    state.notify_tool_list_changed();
    Ok(allowlist_groups_for_ui(&enabled))
}

