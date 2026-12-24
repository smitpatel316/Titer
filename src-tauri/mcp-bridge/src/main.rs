// titer-stdio-bridge — the pipe between an MCP client and Titer's in-app server.
//
// Claude Desktop (and any stdio MCP client) launches this binary as a
// subprocess and speaks newline-delimited JSON-RPC 2.0 over stdin/stdout.
// Titer's MCP server speaks Streamable HTTP on 127.0.0.1 (see
// `src-tauri/src/mcp.rs`). This bridge
// translates between the two transports and nothing else: it forwards each
// JSON-RPC message verbatim as one HTTP POST, and turns the HTTP reply back
// into one JSON-RPC message per line on stdout. It never interprets tool
// calls, results, or prompts, and it never touches the network beyond
// loopback.
//
// Token discovery (the decision): the app writes a discovery file,
// `<app_data_dir>/mcp/discovery.json`
// (`{"endpoint", "token", "protocol_versions", ...}`), atomically
// with mode 0600, when the user turns on AI connections in Settings; the
// bridge reads it at startup. No token is ever baked into the .mcpb bundle or
// into any AI client's config. `TITER_MCP_URL` / `TITER_MCP_TOKEN` /
// `TITER_MCP_DISCOVERY` env vars override individual fields, for dev and for
// Claude Code users who run the bridge by hand.
//
// The bridge sends an `MCP-Protocol-Version` header on every POST (contract
// §3): the spec requires it on all requests after `initialize`, and sending
// it on `initialize` too — with the value the client's `initialize` named —
// keeps one code path. The server no longer 400s an absent header (it
// negotiates from the `initialize` body / falls back to the session version),
// but a header naming an unsupported revision is still a 400, so the value
// comes from the client's `initialize` request when it names a 2025 revision
// the server speaks, else 2025-11-25.
//
// Failure behaviour (a requirement, not an accident):
//   * Discovery file missing/unreadable, or no token: print a clear message
//     to stderr and exit 2. Never hang, never panic, never emit a bare
//     "connection refused" — the user must be told to enable AI connections
//     in Titer Settings.
//   * Server down mid-session (app closed after the bridge started): each
//     affected request gets a JSON-RPC -32000 error carrying that same
//     message, and the bridge stays alive, so it works again as soon as the
//     user opens Titer — no restart of the AI client needed.
//   * stdin EOF, or stdout closed (client exited): exit 0, quietly.
//
// Deliberate Phase 1 limits (documented, not hidden):
//   * Sequential: one HTTP round-trip at a time, in stdin order. A slow tool
//     call blocks later messages (including `ping`). Acceptable for Phase 1:
//     the server itself dispatches on the app's main thread (roadmap §1), so
//     true concurrency buys nothing until the server does.
//   * No JSON-RPC batches: Streamable HTTP forbids them, so a batch line is
//     rejected with -32600 per member id.
//   * Protocol-version agnostic: the bridge forwards bytes, so it works with
//     any spec revision the server speaks (2025-06-18 / 2025-11-25 per the
//     roadmap; NOT 2026-07-28 until the clients adopt it).
//
// BUILD STATUS: built + verified in the v3/claude-desktop lane (cargo test,
// smoke test against a contract-faithful fake server, mcpb validate/pack).

use reqwest::blocking::Client;
use serde::Deserialize;
use serde_json::Value;
use std::{
    env, fs,
    io::{self, BufRead, BufReader, BufWriter, Write},
    path::{Path, PathBuf},
    process::ExitCode,
    time::Duration,
};

/// Best-effort diagnostic line to stderr (seq 972): the std
/// `eprintln!` panics when the write fails, so a client that closes
/// the bridge's stderr pipe would crash it on the next diagnostic.
/// Diagnostics are droppable; JSON-RPC stdout already goes through
/// `write_line`, which exits quietly on a closed pipe.
fn diag_eprintln_write(args: std::fmt::Arguments<'_>) {
    let _ = writeln!(io::stderr().lock(), "{args}");
}

macro_rules! diag_eprintln {
    ($($arg:tt)*) => {
        diag_eprintln_write(format_args!($($arg)*))
    };
}

/// Best-effort human-facing line to stdout (`--help`/`--version`/
/// `--check`): a closed pipe (`--help | head`) ends quietly instead
/// of panicking like `println!`. Never used for JSON-RPC.
fn print_stdout_line(args: std::fmt::Arguments<'_>) {
    let _ = writeln!(io::stdout().lock(), "{args}");
}

/// Titer's Tauri bundle identifier — the app-data directory is derived from
/// it, exactly as the app's own `app.path().app_data_dir()` does.
const APP_IDENTIFIER: &str = "net.smitpatel.titer";
/// Pre-2.5.0 identifier: discovery fallback until the migrated app has
/// written under the new directory.
const LEGACY_IDENTIFIER: &str = "net.smitpatel.helix";

/// Name of the discovery-file directory inside the app-data directory, and
/// of the file itself. Written by the app (v3/mcp-server lane); read by this
/// bridge. The file is `<app_data>/mcp/discovery.json`. The `mcp/` subdir also holds the token
/// file and the Activity log — all of them owner-only.
const DISCOVERY_DIR: &str = "mcp";
const DISCOVERY_FILE: &str = "discovery.json";

/// The protocol version sent in the `MCP-Protocol-Version` header when the
/// client has not (yet) named one in `initialize`. The server speaks
/// 2025-06-18 / 2025-11-25 only (contract §1); 2025-11-25 is its newest.
const DEFAULT_PROTOCOL_VERSION: &str = "2025-11-25";

/// One request may run a slow analysis; 5 minutes is generous without
/// letting a wedged server hang the client forever.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(300);

const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Protocol revisions the server negotiates. A client offering anything else
/// (e.g. 2026-07-28, which Claude Desktop does not speak yet) still gets a
/// 2025 header from the bridge — the server answers `initialize` with the
/// highest revision both sides support.
const SUPPORTED_PROTOCOL_VERSIONS: [&str; 2] = ["2025-11-25", "2025-06-18"];

/// The message the user sees whenever the server is not reachable. Wording
/// is the contract's (§1) canonical message, so the bridge, the Settings
/// page and the docs all name the same fix in the same words.
const SERVER_OFF_MESSAGE: &str = "Titer's AI connections are off or Titer isn't running. \
    Turn on 'Allow AI apps to connect' in Titer → Settings → AI connections, \
    then try again.";

/// Surfaced when the server answers 401 after a discovery re-read (contract
/// §3): the token in the discovery file no longer matches the running server.
const TOKEN_CHANGED_MESSAGE: &str = "The token changed — restart the bridge \
    (or re-check Titer → Settings → AI connections).";

/// What the app writes to `<app_data_dir>/mcp/discovery.json` when AI
/// connections are enabled. `endpoint` is the contract field (§2); `url`
/// and the singular `protocol_version` are the pre-contract draft names,
/// still accepted so a bridge built against the draft keeps working.
/// `protocol_versions` is informational only — the bridge forwards bytes
/// and negotiates nothing itself, but it sends the first listed revision
/// as the `MCP-Protocol-Version` header until the client's `initialize`
/// names one.
#[derive(Debug, Deserialize)]
struct Discovery {
    endpoint: Option<String>,
    #[serde(default)]
    url: Option<String>,
    token: String,
    #[serde(default)]
    protocol_versions: Option<Vec<String>>,
    #[serde(default)]
    protocol_version: Option<String>,
}

/// Resolved runtime config: where to POST, and with which bearer token.
/// `explicit_discovery` is remembered so a 401 can re-read the file and
/// retry once with a rotated token instead of failing the session.
#[derive(Debug)]
struct BridgeConfig {
    url: String,
    token: String,
    protocol_version: Option<String>,
    explicit_discovery: Option<PathBuf>,
}

/// Where Tauri puts the app-data directory for this bundle id, per OS.
/// Must match `app.path().app_data_dir()` in the app; verified at
/// integration time (the bridge cannot call Tauri — it is a standalone
/// binary, and duplicating three short paths is safer than a new dep).
fn default_app_data_dir() -> Option<PathBuf> {
    if cfg!(target_os = "macos") {
        // HOME is required here; on Windows it is usually unset, so the
        // Windows branch below must not depend on it.
        let home = env::var_os("HOME")?;
        Some(PathBuf::from(home).join("Library/Application Support").join(APP_IDENTIFIER))
    } else if cfg!(target_os = "windows") {
        // Tauri's app_data_dir on Windows is the roaming %APPDATA% dir.
        let appdata = env::var_os("APPDATA")?;
        Some(PathBuf::from(appdata).join(APP_IDENTIFIER))
    } else {
        // Linux: $XDG_DATA_HOME, else ~/.local/share.
        let home = env::var_os("HOME")?;
        match env::var_os("XDG_DATA_HOME") {
            Some(dir) if !dir.is_empty() => Some(PathBuf::from(dir).join(APP_IDENTIFIER)),
            _ => Some(PathBuf::from(home).join(".local/share").join(APP_IDENTIFIER)),
        }
    }
}

/// Discovery file candidates in preference order: an explicit
/// `--discovery` / `TITER_MCP_DISCOVERY` path is the only candidate
/// (the user named it); otherwise the current identifier's file
/// first, then the legacy identifier's. Sweep 131 Low #13: BOTH
/// default locations are candidates — preferring the new path merely
/// because it exists meant a stale migrated copy (unreadable, invalid
/// JSON, or missing its token) shadowed a live legacy file forever.
fn discovery_candidates(explicit: Option<&Path>) -> Vec<PathBuf> {
    if let Some(p) = explicit {
        return vec![p.to_path_buf()];
    }
    if let Some(p) = env::var_os("TITER_MCP_DISCOVERY") {
        if !p.is_empty() {
            return vec![PathBuf::from(p)];
        }
    }
    let Some(dir) = default_app_data_dir() else {
        return Vec::new();
    };
    let mut candidates = vec![dir.join(DISCOVERY_DIR).join(DISCOVERY_FILE)];
    if let Some(parent) = dir.parent() {
        candidates.push(parent.join(LEGACY_IDENTIFIER).join(DISCOVERY_DIR).join(DISCOVERY_FILE));
    }
    candidates
}

/// One candidate's discovery fields, or the user-facing error for
/// that candidate. A candidate that cannot supply a non-empty URL
/// and token (for whichever fields the env did not already supply)
/// is a failure the caller may fall through from.
struct DiscoveryFields {
    url: Option<String>,
    token: Option<String>,
    protocol_version: Option<String>,
}

fn read_discovery(path: &Path, need_url: bool, need_token: bool) -> Result<DiscoveryFields, String> {
    let text = fs::read_to_string(path).map_err(|e| match e.kind() {
        io::ErrorKind::NotFound => {
            format!("Titer's AI connection file was not found ({}). {SERVER_OFF_MESSAGE}", path.display())
        }
        _ => format!("Could not read Titer's AI connection file ({}): {e}. {SERVER_OFF_MESSAGE}", path.display()),
    })?;
    let disc: Discovery = serde_json::from_str(&text).map_err(|e| {
        format!(
            "Titer's AI connection file ({}) is not valid JSON: {e}. \
             Turn AI connections off and on again in Titer Settings to regenerate it.",
            path.display()
        )
    })?;
    // Contract field first, pre-contract draft name as fallback.
    let url = disc.endpoint.or(disc.url).filter(|v| !v.is_empty());
    let token = Some(disc.token).filter(|v| !v.is_empty());
    if (need_url && url.is_none()) || (need_token && token.is_none()) {
        return Err(format!(
            "Titer's AI connection file ({}) has no server URL or token. {SERVER_OFF_MESSAGE}",
            path.display()
        ));
    }
    let protocol_version = disc.protocol_versions.and_then(|vs| vs.into_iter().next()).or(disc.protocol_version);
    Ok(DiscoveryFields { url, token, protocol_version })
}

/// Load the config from explicit candidate paths and env overrides
/// (split from `load_config` so the fall-through is unit-testable
/// without touching process env).
fn load_config_from(
    candidates: &[PathBuf],
    env_url: Option<String>,
    env_token: Option<String>,
    explicit_discovery: Option<&Path>,
) -> Result<BridgeConfig, String> {
    let mut url = env_url;
    let mut token = env_token;
    let mut protocol_version = None;

    if url.is_none() || token.is_none() {
        if candidates.is_empty() {
            return Err(format!(
                "Could not locate Titer's app-data directory. {SERVER_OFF_MESSAGE} \
                 (TITER_MCP_DISCOVERY / TITER_MCP_URL + TITER_MCP_TOKEN can override this.)"
            ));
        }
        // Try each candidate in order; a stale/unreadable first
        // location falls through to the next (sweep 131 Low #13).
        // When every candidate fails, the FIRST candidate's error is
        // reported — it names the preferred location the user should
        // fix.
        let mut first_error: Option<String> = None;
        let mut loaded = false;
        for path in candidates {
            match read_discovery(path, url.is_none(), token.is_none()) {
                Ok(DiscoveryFields { url: disc_url, token: disc_token, protocol_version: disc_protocol }) => {
                    if url.is_none() {
                        url = disc_url;
                    }
                    if token.is_none() {
                        token = disc_token;
                    }
                    protocol_version = disc_protocol;
                    loaded = true;
                    break;
                }
                Err(e) => {
                    if first_error.is_none() {
                        first_error = Some(e);
                    }
                }
            }
        }
        if !loaded {
            return Err(first_error
                .unwrap_or_else(|| format!("Titer's AI connection has no server URL or token. {SERVER_OFF_MESSAGE}")));
        }
    }

    match (url, token) {
        (Some(url), Some(token)) if !url.is_empty() && !token.is_empty() => Ok(BridgeConfig {
            url,
            token,
            protocol_version,
            explicit_discovery: explicit_discovery.map(Path::to_path_buf),
        }),
        _ => Err(format!("Titer's AI connection has no server URL or token. {SERVER_OFF_MESSAGE}")),
    }
}

/// Load the config. Env vars override individual fields of the discovery
/// file, so a dev can point the bridge at a test server without touching
/// the file Titer owns. Returns a user-facing error string on failure — the
/// caller prints it to stderr and exits 2.
fn load_config(explicit_discovery: Option<&Path>) -> Result<BridgeConfig, String> {
    load_config_from(
        &discovery_candidates(explicit_discovery),
        env::var("TITER_MCP_URL").ok().filter(|v| !v.is_empty()),
        env::var("TITER_MCP_TOKEN").ok().filter(|v| !v.is_empty()),
        explicit_discovery,
    )
}

/// Shape one JSON-RPC error reply. `id` is cloned from the request so the
/// client can match it; `Value::Null` when the request had no usable id.
fn jsonrpc_error(id: &Value, code: i64, message: &str) -> String {
    serde_json::json!({
        "jsonrpc": "2.0",
        "id": id,
        "error": { "code": code, "message": message },
    })
    .to_string()
}

/// Split a `text/event-stream` body into its `data:` payloads. One blank
/// line separates events; multiple `data:` lines in one event are joined
/// with "\n" per the SSE spec (one JSON-RPC message per event for MCP).
/// Comment (`:`) and `event:` / `id:` lines are ignored.
fn sse_messages(body: &str) -> Vec<String> {
    let mut messages = Vec::new();
    let mut data_lines: Vec<&str> = Vec::new();
    for line in body.lines() {
        if line.is_empty() {
            if !data_lines.is_empty() {
                messages.push(data_lines.join("\n"));
                data_lines.clear();
            }
        } else if let Some(rest) = line.strip_prefix("data: ") {
            data_lines.push(rest);
        } else if let Some(rest) = line.strip_prefix("data:") {
            data_lines.push(rest);
        }
        // Anything else (": comment", "event: ...", "id: ...") is ignored.
    }
    if !data_lines.is_empty() {
        messages.push(data_lines.join("\n"));
    }
    messages
}

fn content_type_is(headers: &reqwest::header::HeaderMap, needle: &str) -> bool {
    headers
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|ct| ct.to_ascii_lowercase().contains(needle))
}

/// Outcome of forwarding one client message.
#[derive(Debug)]
enum ForwardOutcome {
    /// Messages to write to stdout, in order (usually exactly one).
    Messages(Vec<String>),
    /// Notification accepted (HTTP 202) — nothing to write back.
    NoResponse,
    /// The request failed; the string is a ready-to-send JSON-RPC error line.
    Failed(String),
}

/// One HTTP POST to the server. The `MCP-Protocol-Version` header is sent on
/// every POST (contract §3 — the spec requires it after `initialize`; the
/// server 400s a header naming an unsupported revision). The value is the
/// revision the client's `initialize` named, else the server's advertised
/// revision, else 2025-11-25 (see `initialize_protocol_version`).
fn post_once(
    client: &Client,
    cfg: &BridgeConfig,
    session_id: &Option<String>,
    protocol_version: &str,
    line: &str,
) -> Result<reqwest::blocking::Response, reqwest::Error> {
    let mut req = client
        .post(cfg.url.as_str())
        .header("Content-Type", "application/json")
        .header("Accept", "application/json, text/event-stream")
        .header("MCP-Protocol-Version", protocol_version)
        .header("Authorization", format!("Bearer {}", cfg.token))
        .body(line.to_string());
    if let Some(sid) = session_id.as_deref() {
        req = req.header("Mcp-Session-Id", sid);
    }
    req.send()
}

/// The protocol version the client names in `initialize` (contract §4),
/// when it is one the server speaks. The bridge forwards bytes and does not
/// negotiate — but the `MCP-Protocol-Version` header it sends must name a
/// revision the server accepts, so an unrecognised offer (e.g. 2026-07-28,
/// which no Desktop client speaks yet) falls back to the default instead of
/// being echoed back at a server that would reject it.
fn initialize_protocol_version(value: &Value) -> Option<String> {
    if value.get("method").and_then(Value::as_str) != Some("initialize") {
        return None;
    }
    let offered = value.get("params")?.get("protocolVersion")?.as_str()?;
    if SUPPORTED_PROTOCOL_VERSIONS.contains(&offered) {
        Some(offered.to_string())
    } else {
        None
    }
}

/// Close the server session when the client goes away (contract §4.5):
/// DELETE the endpoint with the session id. Best-effort — the server also
/// expires idle sessions — so every failure mode here is silent.
fn close_session(client: &Client, cfg: &BridgeConfig, protocol_version: &str, session_id: &str) {
    let _ = client
        .delete(cfg.url.as_str())
        .header("Accept", "application/json, text/event-stream")
        .header("MCP-Protocol-Version", protocol_version)
        .header("Authorization", format!("Bearer {}", cfg.token))
        .header("Mcp-Session-Id", session_id)
        .send();
}

/// The JSON-RPC error for a POST that never reached the server (or timed
/// out): the contract's server-off message, not reqwest's raw error.
/// Shared by the first attempt and the post-recovery retry (seq 540).
fn forward_post_error(e: &reqwest::Error, request_id: &Value, is_notification: bool) -> ForwardOutcome {
    // The server is down (or never started): the client gets the clear
    // message, not reqwest's "connection refused".
    let message = if e.is_connect() {
        SERVER_OFF_MESSAGE.to_string()
    } else if e.is_timeout() {
        "Titer took too long to answer (>5 min). The analysis may still be \
         running in Titer — check the Activity log there."
            .to_string()
    } else {
        format!("Could not reach Titer's MCP server: {e}. {SERVER_OFF_MESSAGE}")
    };
    if is_notification {
        diag_eprintln!("titer-stdio-bridge: notification failed: {message}");
        return ForwardOutcome::NoResponse;
    }
    ForwardOutcome::Failed(jsonrpc_error(request_id, -32000, &message))
}

/// The `initialize` request the bridge replays to re-establish a dead
/// session (seq 540): same shape as `--check`'s probe, with a synthetic
/// id — its result is consumed by the bridge, never forwarded to the
/// client. Pure: unit-tested below.
fn reinitialize_message(protocol_version: &str) -> String {
    serde_json::json!({
        "jsonrpc": "2.0",
        "id": "titer-bridge-reinit",
        "method": "initialize",
        "params": {
            "protocolVersion": protocol_version,
            "capabilities": {},
            "clientInfo": { "name": "titer-stdio-bridge", "version": VERSION },
        },
    })
    .to_string()
}

/// The `notifications/initialized` that completes the replayed handshake.
/// Pure: unit-tested below.
fn initialized_message() -> String {
    serde_json::json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }).to_string()
}

/// Re-establish a dead session: re-read the discovery file (a restarted
/// server listens on a new port, and may have a new token), replay
/// `initialize` + `notifications/initialized` for a fresh session, and
/// store the new session id. Returns false when any step fails — the
/// caller then reports the original 404 as a JSON-RPC error instead of
/// retrying forever, and the old session id is left untouched so the next
/// request can try recovery again (seq 560: clearing it first wedged the
/// bridge permanently after one transient initialize failure). Only ever
/// called after a 404 on a request that carried a session id.
fn recover_session(
    client: &Client,
    cfg: &mut BridgeConfig,
    session_id: &mut Option<String>,
    protocol_version: &str,
) -> bool {
    // Re-read discovery first: without it the replay would POST to the
    // dead endpoint. A failure here keeps the old config — the endpoint
    // may still be alive (a session can expire without a restart).
    if let Ok(fresh) = load_config(cfg.explicit_discovery.as_deref()) {
        *cfg = fresh;
    }
    // Keep the old session id until the replay fully succeeds (seq 560):
    // clearing it first wedged the bridge — a transient initialize
    // failure left session_id None, so no later request ever triggered
    // recovery again. The replay posts with a local None; the stored id
    // is replaced only once initialize + notifications/initialized both
    // succeed, so a failed attempt leaves recovery armed for the next
    // request.
    let no_session: Option<String> = None;
    let init = reinitialize_message(protocol_version);
    let resp = match post_once(client, cfg, &no_session, protocol_version, &init) {
        Ok(r) => r,
        Err(_) => return false,
    };
    if !resp.status().is_success() {
        return false;
    }
    let Some(sid) = resp.headers().get("mcp-session-id").and_then(|v| v.to_str().ok()) else {
        return false;
    };
    let new_sid = sid.to_string();
    // Consume the body so the connection is released, then complete the
    // handshake the spec requires after initialize.
    let _ = resp.text();
    let initialized_ok = match post_once(
        client,
        cfg,
        &Some(new_sid.clone()),
        protocol_version,
        &initialized_message(),
    ) {
        Ok(r) => r.status().is_success(),
        Err(_) => false,
    };
    if !initialized_ok {
        return false;
    }
    *session_id = Some(new_sid);
    true
}

/// Re-read the discovery file and adopt it when the URL or token changed
/// (a restart rebinds the ephemeral port and/or rotates the token, seq
/// 560). Returns false when the file cannot be read or nothing changed —
/// the caller keeps the old config and reports the original failure.
fn reload_config_if_changed(cfg: &mut BridgeConfig) -> bool {
    match load_config(cfg.explicit_discovery.as_deref()) {
        Ok(fresh) if fresh.token != cfg.token || fresh.url != cfg.url => {
            *cfg = fresh;
            true
        }
        _ => false,
    }
}

/// The contract's token-changed outcome: a JSON-RPC error for requests,
/// silence (plus a stderr note) for notifications.
fn token_changed_outcome(request_id: &Value, is_notification: bool) -> ForwardOutcome {
    if is_notification {
        diag_eprintln!("titer-stdio-bridge: notification failed: {TOKEN_CHANGED_MESSAGE}");
        return ForwardOutcome::NoResponse;
    }
    ForwardOutcome::Failed(jsonrpc_error(request_id, -32000, TOKEN_CHANGED_MESSAGE))
}

/// Forward one raw JSON-RPC line to the Streamable HTTP endpoint.
/// `session_id` is the `Mcp-Session-Id` the server returned at initialize
/// (if any); it is sent on every subsequent request and refreshed whenever
/// the server returns a new one.
fn forward(
    client: &Client,
    cfg: &mut BridgeConfig,
    session_id: &mut Option<String>,
    protocol_version: &str,
    line: &str,
    request_id: &Value,
    is_notification: bool,
) -> ForwardOutcome {
    let mut resp = match post_once(client, cfg, session_id, protocol_version, line) {
        Ok(r) => r,
        Err(e) => {
            // Port-change restart (seq 560): Titer rebound to a new
            // ephemeral port, so the old socket refuses connections.
            // Re-read discovery once and retry once at the new endpoint;
            // a reload that changes nothing (or fails) keeps the original
            // server-off error, and any other transport error is reported
            // as before.
            if !e.is_connect() {
                return forward_post_error(&e, request_id, is_notification);
            }
            if !reload_config_if_changed(cfg) {
                return forward_post_error(&e, request_id, is_notification);
            }
            match post_once(client, cfg, session_id, protocol_version, line) {
                Ok(r) => r,
                Err(e2) => return forward_post_error(&e2, request_id, is_notification),
            }
        }
    };

    // Session recovery (seq 540 + seq 560): a 401 means the token rotated
    // (reload + retry once with the fresh token); a 404 with a live
    // session id means the session died (re-initialize + retry once). A
    // 404 without a session id is not a dead session (initialize itself
    // cannot 404 one), so it falls through to the plain error below.
    // Either can follow the other — a rotated-token retry lands on a dead
    // session (401 then 404) — so run at most one of each, in whichever
    // order they arrive.
    let mut did_token_retry = false;
    let mut did_session_recovery = false;
    loop {
        if resp.status().as_u16() == 401 && !did_token_retry {
            did_token_retry = true;
            if !reload_config_if_changed(cfg) {
                return token_changed_outcome(request_id, is_notification);
            }
            match post_once(client, cfg, session_id, protocol_version, line) {
                Ok(r) => resp = r,
                Err(e) => return forward_post_error(&e, request_id, is_notification),
            }
            if resp.status().as_u16() == 401 {
                return token_changed_outcome(request_id, is_notification);
            }
            continue;
        }
        if resp.status().as_u16() == 404 && session_id.is_some() && !did_session_recovery {
            did_session_recovery = true;
            if recover_session(client, cfg, session_id, protocol_version) {
                match post_once(client, cfg, session_id, protocol_version, line) {
                    Ok(r) => resp = r,
                    Err(e) => return forward_post_error(&e, request_id, is_notification),
                }
            }
            // Recovery failed: fall through with the original 404 below.
            // Recovery succeeded but the retry came back 401: the loop
            // above handles the token retry.
            continue;
        }
        break;
    }

    if let Some(sid) = resp.headers().get("mcp-session-id").and_then(|v| v.to_str().ok()) {
        *session_id = Some(sid.to_string());
    }

    let status = resp.status();
    if status.as_u16() == 202 {
        // Accepted with no response body — the Streamable HTTP answer for
        // notifications (and responses to server requests). A *request*
        // answered 202 is a server bug: say so instead of hanging.
        if is_notification {
            return ForwardOutcome::NoResponse;
        }
        return ForwardOutcome::Failed(jsonrpc_error(
            request_id,
            -32000,
            "Titer's MCP server accepted the request but returned no response. \
             Try again; if it repeats, restart Titer.",
        ));
    }

    let is_json = content_type_is(resp.headers(), "application/json");
    let is_sse = content_type_is(resp.headers(), "text/event-stream");
    let body = match resp.text() {
        Ok(b) => b,
        Err(e) => {
            return ForwardOutcome::Failed(jsonrpc_error(
                request_id,
                -32000,
                &format!("Could not read Titer's MCP response: {e}"),
            ))
        }
    };

    if !status.is_success() {
        // If the server already shaped a JSON-RPC error, pass it through
        // verbatim; otherwise synthesise one with the HTTP status.
        if let Ok(v) = serde_json::from_str::<Value>(&body) {
            if v.get("error").is_some() {
                return ForwardOutcome::Messages(vec![body]);
            }
        }
        let snippet: String = body.chars().take(200).collect();
        return ForwardOutcome::Failed(jsonrpc_error(
            request_id,
            -32000,
            &format!("Titer's MCP server returned HTTP {}: {}", status.as_u16(), snippet.trim()),
        ));
    }

    if is_sse {
        let messages = sse_messages(&body);
        if messages.is_empty() {
            return ForwardOutcome::Failed(jsonrpc_error(
                request_id,
                -32000,
                "Titer's MCP server returned an empty event stream.",
            ));
        }
        ForwardOutcome::Messages(messages)
    } else if is_json || serde_json::from_str::<Value>(&body).is_ok() {
        // Single JSON message (application/json, or a JSON body even if the
        // server forgot the content type). One line out.
        ForwardOutcome::Messages(vec![body.trim().to_string()])
    } else {
        ForwardOutcome::Failed(jsonrpc_error(
            request_id,
            -32000,
            &format!(
                "Titer's MCP server returned an unreadable response \
                 (HTTP {}, {} bytes, content-type not JSON or SSE).",
                status.as_u16(),
                body.len()
            ),
        ))
    }
}

/// Write one line to stdout. Returns false when the client has gone away
/// (broken pipe) — the caller exits quietly.
fn write_line(out: &mut impl Write, line: &str) -> bool {
    match writeln!(out, "{line}") {
        Ok(()) => out.flush().is_ok(),
        Err(e) if e.kind() == io::ErrorKind::BrokenPipe => false,
        Err(e) => {
            diag_eprintln!("titer-stdio-bridge: failed to write to stdout: {e}");
            false
        }
    }
}

/// The main loop: read stdin lines, forward each, write replies. On stdin
/// EOF the client's session is closed on the server (contract §4.5) before
/// exiting 0.
fn run_loop(client: &Client, cfg: &mut BridgeConfig) -> i32 {
    let stdin = io::stdin();
    let lines = BufReader::new(stdin.lock()).lines();
    let stdout = io::stdout();
    let mut out = BufWriter::new(stdout.lock());
    let mut session_id: Option<String> = None;
    let mut negotiated_protocol: Option<String> = None;

    for next in lines {
        let line = match next {
            Ok(l) => l,
            Err(_) => break, // stdin closed or unreadable — exit quietly.
        };
        if line.trim().is_empty() {
            continue;
        }
        let value: Value = match serde_json::from_str(&line) {
            Ok(v) => v,
            Err(_) => {
                let err = jsonrpc_error(&Value::Null, -32700, "Parse error: expected one JSON-RPC message per line.");
                if !write_line(&mut out, &err) {
                    return 0;
                }
                continue;
            }
        };

        // Batches are forbidden over Streamable HTTP: reject per member.
        if let Some(members) = value.as_array() {
            for member in members {
                let id = member.get("id").cloned().unwrap_or(Value::Null);
                let err = jsonrpc_error(
                    &id,
                    -32600,
                    "Invalid Request: JSON-RPC batches are not supported by the Titer bridge.",
                );
                if !write_line(&mut out, &err) {
                    return 0;
                }
            }
            continue;
        }
        if !value.is_object() {
            let err = jsonrpc_error(&Value::Null, -32600, "Invalid Request: expected a JSON-RPC object.");
            if !write_line(&mut out, &err) {
                return 0;
            }
            continue;
        }

        let request_id = value.get("id").cloned().unwrap_or(Value::Null);
        let is_notification = value.get("method").is_some() && value.get("id").is_none();
        // Remember the protocol revision the client offered at initialize —
        // it becomes the `MCP-Protocol-Version` header from here on.
        // Owned (not a borrow of cfg): forward() takes &mut cfg for the
        // 401 retry, so a borrowed header value would not compile (E0502).
        if let Some(v) = initialize_protocol_version(&value) {
            negotiated_protocol = Some(v);
        }
        let protocol_version: String = negotiated_protocol
            .clone()
            .or(cfg.protocol_version.clone())
            .unwrap_or_else(|| DEFAULT_PROTOCOL_VERSION.to_string());
        match forward(client, cfg, &mut session_id, &protocol_version, &line, &request_id, is_notification) {
            ForwardOutcome::Messages(messages) => {
                for m in messages {
                    if !write_line(&mut out, &m) {
                        return 0;
                    }
                }
            }
            ForwardOutcome::NoResponse => {}
            ForwardOutcome::Failed(err) => {
                if !write_line(&mut out, &err) {
                    return 0;
                }
            }
        }
    }
    if let Some(sid) = session_id.as_deref() {
        let protocol_version =
            negotiated_protocol.as_deref().or(cfg.protocol_version.as_deref()).unwrap_or(DEFAULT_PROTOCOL_VERSION);
        close_session(client, cfg, protocol_version, sid);
    }
    0
}

/// `--check`: verify the bridge can reach the server with a real
/// `initialize` handshake (protocolVersion 2025-11-25), a `ping` on the
/// established session, then close the session again. A bare `ping` is NOT
/// a reliable probe: the server's session manager rejects non-initialize
/// requests without a session, so a ping would report a healthy server as
/// unreachable — initialize first (v3/claude-code fix), ping on that
/// session, then DELETE it (v3/claude-desktop). Exit 0 = ok,
/// 1 = server unreachable or handshake refused, 2 = no discovery/token.
fn probe(client: &Client, cfg: &mut BridgeConfig) -> i32 {
    let init = serde_json::json!({
        "jsonrpc": "2.0",
        "id": "titer-bridge-check",
        "method": "initialize",
        "params": {
            "protocolVersion": DEFAULT_PROTOCOL_VERSION,
            "capabilities": {},
            "clientInfo": { "name": "titer-stdio-bridge", "version": VERSION },
        },
    });
    let line = init.to_string();
    let mut session_id = None;
    match forward(client, cfg, &mut session_id, DEFAULT_PROTOCOL_VERSION, &line, &Value::Null, false) {
        ForwardOutcome::Messages(messages) => {
            // A valid initialize result proves the pipe end to end; a
            // JSON-RPC error means the server answered but refused the
            // handshake — still a failure, but a different one.
            let ok = messages
                .iter()
                .any(|m| serde_json::from_str::<Value>(m).map(|v| v.get("result").is_some()).unwrap_or(false));
            if !ok {
                diag_eprintln!("titer-stdio-bridge: server refused the initialize handshake.");
                return 1;
            }
            // Ping on the established session: proves the session id the
            // server issued round-trips (not just that initialize answered).
            let ping = serde_json::json!({
                "jsonrpc": "2.0",
                "id": "titer-bridge-check-ping",
                "method": "ping",
            });
            let ping_line = ping.to_string();
            match forward(client, cfg, &mut session_id, DEFAULT_PROTOCOL_VERSION, &ping_line, &Value::Null, false) {
                ForwardOutcome::Messages(_) => {}
                ForwardOutcome::NoResponse => {
                    diag_eprintln!("titer-stdio-bridge: server accepted ping but returned no response.");
                    if let Some(sid) = session_id.as_deref() {
                        close_session(client, cfg, DEFAULT_PROTOCOL_VERSION, sid);
                    }
                    return 1;
                }
                ForwardOutcome::Failed(err) => {
                    let message = serde_json::from_str::<Value>(&err)
                        .ok()
                        .and_then(|v| v.get("error")?.get("message")?.as_str().map(str::to_string))
                        .unwrap_or(err);
                    diag_eprintln!("titer-stdio-bridge: {message}");
                    if let Some(sid) = session_id.as_deref() {
                        close_session(client, cfg, DEFAULT_PROTOCOL_VERSION, sid);
                    }
                    return 1;
                }
            }
            if let Some(sid) = session_id.as_deref() {
                close_session(client, cfg, DEFAULT_PROTOCOL_VERSION, sid);
            }
            print_stdout_line(format_args!(
                "ok: Titer MCP server reachable at {}{}",
                cfg.url,
                cfg.protocol_version.as_deref().map(|v| format!(" (protocol {v})")).unwrap_or_default()
            ));
            0
        }
        ForwardOutcome::NoResponse => {
            diag_eprintln!("titer-stdio-bridge: server accepted initialize but returned no response.");
            1
        }
        ForwardOutcome::Failed(err) => {
            let message = serde_json::from_str::<Value>(&err)
                .ok()
                .and_then(|v| v.get("error")?.get("message")?.as_str().map(str::to_string))
                .unwrap_or(err);
            diag_eprintln!("titer-stdio-bridge: {message}");
            1
        }
    }
}

fn print_usage() {
    print_stdout_line(format_args!(
        "titer-stdio-bridge {VERSION}\n\
         \n\
         stdio-to-HTTP bridge for Titer's in-app MCP server. The AI client\n\
         launches this binary over stdio; it forwards each JSON-RPC message\n\
         to the server on 127.0.0.1 and writes replies back, one per line.\n\
         \n\
         USAGE\n\
         \x20 titer-stdio-bridge [--discovery <path>] [--check]\n\
         \n\
         OPTIONS\n\
         \x20 --discovery <path>  Read server URL + token from this file instead of\n\
         \x20                     <app-data>/mcp/discovery.json (TITER_MCP_DISCOVERY does the same).\n\
         \x20 --check             Initialize + ping probe, then close the session\n\
         \x20                     and exit (0 = reachable).\n\
         \x20 --help              Show this help.\n\
         \x20 --version           Show the version.\n\
         \n\
         ENVIRONMENT\n\
         \x20 TITER_MCP_URL       Override the server URL from the discovery file.\n\
         \x20 TITER_MCP_TOKEN     Override the bearer token from the discovery file.\n\
         \x20 TITER_MCP_DISCOVERY Override the discovery file path.\n\
         \n\
         The server URL and token normally come from <app-data>/mcp/discovery.json, written\n\
         by Titer when AI connections are enabled in Settings. If that file is\n\
         missing, the bridge exits 2 with instructions instead of hanging."
    ));
}

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    let mut explicit_discovery: Option<PathBuf> = None;
    let mut check = false;
    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--help" | "-h" => {
                print_usage();
                return ExitCode::from(0);
            }
            "--version" | "-V" => {
                print_stdout_line(format_args!("titer-stdio-bridge {VERSION}"));
                return ExitCode::from(0);
            }
            "--check" => check = true,
            "--discovery" => {
                i += 1;
                match args.get(i) {
                    Some(p) => explicit_discovery = Some(PathBuf::from(p)),
                    None => {
                        diag_eprintln!("titer-stdio-bridge: --discovery needs a path.");
                        return ExitCode::from(2);
                    }
                }
            }
            other => {
                diag_eprintln!("titer-stdio-bridge: unknown argument: {other}");
                diag_eprintln!("Run with --help for usage.");
                return ExitCode::from(2);
            }
        }
        i += 1;
    }

    let mut cfg = match load_config(explicit_discovery.as_deref()) {
        Ok(c) => c,
        Err(message) => {
            diag_eprintln!("titer-stdio-bridge: {message}");
            return ExitCode::from(2);
        }
    };
    let client = match Client::builder().timeout(REQUEST_TIMEOUT).build() {
        Ok(c) => c,
        Err(e) => {
            diag_eprintln!("titer-stdio-bridge: could not create HTTP client: {e}");
            return ExitCode::from(1);
        }
    };

    if check {
        return ExitCode::from(probe(&client, &mut cfg) as u8);
    }
    ExitCode::from(run_loop(&client, &mut cfg) as u8)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sse_single_event_single_message() {
        let body = "event: message\ndata: {\"jsonrpc\":\"2.0\",\"id\":1,\"result\":{}}\n\n";
        assert_eq!(sse_messages(body), vec!["{\"jsonrpc\":\"2.0\",\"id\":1,\"result\":{}}"]);
    }

    #[test]
    fn sse_comments_and_multiple_events() {
        let body = ": ping\n\ndata: {\"jsonrpc\":\"2.0\",\"method\":\"x\"}\n\ndata: {\"jsonrpc\":\"2.0\",\"id\":2,\"result\":1}\n\n";
        assert_eq!(
            sse_messages(body),
            vec!["{\"jsonrpc\":\"2.0\",\"method\":\"x\"}", "{\"jsonrpc\":\"2.0\",\"id\":2,\"result\":1}"]
        );
    }

    #[test]
    fn sse_trailing_event_without_blank_line() {
        let body = "data: {\"jsonrpc\":\"2.0\",\"id\":3,\"result\":null}\n";
        assert_eq!(sse_messages(body), vec!["{\"jsonrpc\":\"2.0\",\"id\":3,\"result\":null}"]);
    }

    #[test]
    fn sse_empty_body_has_no_messages() {
        assert!(sse_messages("").is_empty());
        assert!(sse_messages(": keep-alive\n\n").is_empty());
    }

    #[test]
    fn discovery_parses_contract_shape() {
        // The shape the server actually writes:
        // <app_data>/mcp/discovery.json with `endpoint` +
        // `protocol_versions`. The port below is arbitrary test data — the
        // real port always comes from the discovery file, never from a
        // constant in this crate.
        let full: Discovery = serde_json::from_str(
            r#"{"endpoint":"http://127.0.0.1:18741/mcp","token":"abc","protocol_versions":["2025-11-25","2025-06-18"],"server":"titer","version":"1.2.0"}"#,
        )
        .unwrap();
        assert_eq!(full.endpoint.as_deref(), Some("http://127.0.0.1:18741/mcp"));
        assert_eq!(full.token, "abc");
        assert_eq!(
            full.protocol_versions.as_deref(),
            Some(["2025-11-25".to_string(), "2025-06-18".to_string()].as_slice())
        );
    }

    #[test]
    fn discovery_parses_legacy_shape() {
        // Pre-contract draft names (`url`, singular `protocol_version`) are
        // still accepted so a bridge built against the draft keeps working.
        let full: Discovery = serde_json::from_str(
            r#"{"url":"http://127.0.0.1:47231/mcp","token":"abc","protocol_version":"2025-06-18"}"#,
        )
        .unwrap();
        assert_eq!(full.url.as_deref(), Some("http://127.0.0.1:47231/mcp"));
        assert_eq!(full.protocol_version.as_deref(), Some("2025-06-18"));
        let minimal: Discovery = serde_json::from_str(r#"{"url":"http://127.0.0.1:47231/mcp","token":"abc"}"#).unwrap();
        assert!(minimal.protocol_version.is_none());
        assert!(minimal.protocol_versions.is_none());
    }

    #[test]
    fn initialize_tracks_supported_version_only() {
        let init_2025 = serde_json::json!({
            "jsonrpc": "2.0", "id": 1, "method": "initialize",
            "params": { "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {} },
        });
        assert_eq!(initialize_protocol_version(&init_2025).as_deref(), Some("2025-06-18"));
        // A revision the server does not speak is NOT echoed back — the
        // bridge falls back to the default header instead.
        let init_2026 = serde_json::json!({
            "jsonrpc": "2.0", "id": 1, "method": "initialize",
            "params": { "protocolVersion": "2026-07-28", "capabilities": {}, "clientInfo": {} },
        });
        assert_eq!(initialize_protocol_version(&init_2026), None);
        let other = serde_json::json!({
            "jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {},
        });
        assert_eq!(initialize_protocol_version(&other), None);
    }

    #[test]
    fn error_reply_keeps_request_id() {
        let err = jsonrpc_error(&serde_json::json!(42), -32000, "boom");
        let v: Value = serde_json::from_str(&err).unwrap();
        assert_eq!(v["jsonrpc"], "2.0");
        assert_eq!(v["id"], 42);
        assert_eq!(v["error"]["code"], -32000);
        assert_eq!(v["error"]["message"], "boom");
    }

    #[test]
    fn server_off_message_names_the_fix() {
        assert!(SERVER_OFF_MESSAGE.contains("Settings"));
        assert!(SERVER_OFF_MESSAGE.contains("AI connections"));
    }

    #[test]
    fn reinit_message_is_a_fresh_initialize() {
        // Seq 540: the replayed handshake is a plain initialize with a
        // synthetic id — its result is consumed by the bridge, never
        // forwarded to the client.
        let v: Value = serde_json::from_str(&reinitialize_message("2025-06-18")).unwrap();
        assert_eq!(v["method"], "initialize");
        assert_eq!(v["params"]["protocolVersion"], "2025-06-18");
        assert_eq!(v["id"], "titer-bridge-reinit");
        assert_eq!(v["params"]["clientInfo"]["name"], "titer-stdio-bridge");
        let v: Value = serde_json::from_str(&initialized_message()).unwrap();
        assert_eq!(v["method"], "notifications/initialized");
        assert!(v.get("id").is_none(), "a notification has no id");
    }

    /// Read one HTTP request off a fake-server connection: headers +
    /// Content-Length body. Returns the headers and the body text.
    /// None on EOF or a malformed read.
    fn read_fake_request(
        stream: &mut std::net::TcpStream,
    ) -> Option<(Vec<(String, String)>, String)> {
        use std::io::Read;
        let mut header_buf = Vec::new();
        let mut byte = [0u8; 1];
        loop {
            match stream.read(&mut byte) {
                Ok(0) => return None,
                Ok(_) => {
                    header_buf.push(byte[0]);
                    if header_buf.ends_with(b"\r\n\r\n") {
                        break;
                    }
                    if header_buf.len() > 65536 {
                        return None;
                    }
                }
                Err(_) => return None,
            }
        }
        let header_text = String::from_utf8_lossy(&header_buf).into_owned();
        let mut headers = Vec::new();
        let mut content_length = 0usize;
        for line in header_text.lines().skip(1) {
            if let Some((k, v)) = line.split_once(':') {
                if k.trim().eq_ignore_ascii_case("content-length") {
                    content_length = v.trim().parse().unwrap_or(0);
                }
                headers.push((k.trim().to_string(), v.trim().to_string()));
            }
        }
        let mut body = vec![0u8; content_length];
        if content_length > 0 {
            stream.read_exact(&mut body).ok()?;
        }
        Some((headers, String::from_utf8(body).unwrap_or_default()))
    }

    /// A fake Streamable HTTP server for the session-recovery tests: it
    /// answers requests by ordinal from `script` — one
    /// (status, extra-headers, body) per request — and records each
    /// request's JSON-RPC method + `Mcp-Session-Id` header in `seen`.
    /// Runs on its own thread with a deadline so a test that never
    /// retries cannot hang the suite; the thread exits by itself.
    type FakeScript = Vec<(u16, Vec<(&'static str, String)>, String)>;
    type SeenRequests = std::sync::Arc<std::sync::Mutex<Vec<(String, Option<String>)>>>;

    fn run_fake_server(script: FakeScript) -> (String, SeenRequests) {
        use std::io::Write as _;
        let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("bind fake server");
        let addr = listener.local_addr().expect("fake addr");
        let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::<(String, Option<String>)>::new()));
        let seen_clone = seen.clone();
        std::thread::spawn(move || {
            listener.set_nonblocking(true).ok();
            let start = std::time::Instant::now();
            let mut count = 0usize;
            while count < script.len() && start.elapsed() < Duration::from_secs(10) {
                match listener.accept() {
                    Ok((mut stream, _)) => {
                        stream.set_nonblocking(false).ok();
                        stream.set_read_timeout(Some(Duration::from_secs(5))).ok();
                        stream.set_write_timeout(Some(Duration::from_secs(5))).ok();
                        while let Some((headers, body)) = read_fake_request(&mut stream) {
                            let method = serde_json::from_str::<Value>(&body)
                                .ok()
                                .and_then(|v| v.get("method")?.as_str().map(str::to_string))
                                .unwrap_or_default();
                            let session = headers
                                .iter()
                                .find(|(k, _)| k.eq_ignore_ascii_case("mcp-session-id"))
                                .map(|(_, v)| v.clone());
                            {
                                let mut seen = seen_clone.lock().unwrap();
                                seen.push((method, session));
                            }
                            let (status, extra, resp_body) = &script[count];
                            let mut out = format!(
                                "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n",
                                resp_body.len()
                            );
                            for (k, v) in extra {
                                out.push_str(&format!("{k}: {v}\r\n"));
                            }
                            out.push_str("\r\n");
                            out.push_str(resp_body);
                            if stream.write_all(out.as_bytes()).is_err() {
                                break;
                            }
                            let _ = stream.flush();
                            count += 1;
                            if count >= script.len() {
                                break;
                            }
                        }
                    }
                    Err(ref e) if e.kind() == io::ErrorKind::WouldBlock => {
                        std::thread::sleep(Duration::from_millis(10));
                    }
                    Err(_) => break,
                }
            }
        });
        (format!("http://{addr}/mcp"), seen)
    }

    /// A discovery file pointing at the fake server, so a recovery
    /// re-read finds the fake again instead of the real app-data file
    /// (or none at all). Env overrides are cleared first: they outrank
    /// the file in `load_config`.
    fn fake_discovery_file(tag: &str, url: &str) -> PathBuf {
        std::env::remove_var("TITER_MCP_URL");
        std::env::remove_var("TITER_MCP_TOKEN");
        std::env::remove_var("TITER_MCP_DISCOVERY");
        let path = std::env::temp_dir()
            .join(format!("titer-bridge-fake-discovery-{tag}-{}", std::process::id()));
        let text = serde_json::json!({ "endpoint": url, "token": "test-token" }).to_string();
        std::fs::write(&path, text).expect("fake discovery");
        path
    }

    #[test]
    fn forward_recovers_from_expired_session() {
        // Seq 540: the first tools/call 404s (dead session) — the bridge
        // re-reads discovery, replays initialize + notifications/initialized,
        // and retries the call on the fresh session, all transparently.
        let (url, seen) = run_fake_server(vec![
            (
                404,
                vec![],
                r#"{"jsonrpc":"2.0","id":7,"error":{"code":-32000,"message":"Session not found"}}"#.to_string(),
            ),
            (
                200,
                vec![("mcp-session-id", "new-session".to_string())],
                r#"{"jsonrpc":"2.0","id":"titer-bridge-reinit","result":{"protocolVersion":"2025-11-25","capabilities":{},"serverInfo":{"name":"titer","version":"1.9.0"}}}"#.to_string(),
            ),
            (202, vec![], String::new()),
            (
                200,
                vec![],
                r#"{"jsonrpc":"2.0","id":7,"result":{"content":[{"type":"text","text":"{}"}]}}"#.to_string(),
            ),
        ]);
        let client = Client::builder().timeout(Duration::from_secs(10)).build().expect("client");
        let discovery = fake_discovery_file("recover", &url);
        let mut cfg = BridgeConfig {
            url,
            token: "test-token".to_string(),
            protocol_version: None,
            explicit_discovery: Some(discovery.clone()),
        };
        let mut session_id = Some("old-session".to_string());
        let line = serde_json::json!({
            "jsonrpc": "2.0", "id": 7, "method": "tools/call",
            "params": { "name": "titer_list_projects", "arguments": {} },
        })
        .to_string();
        let outcome = forward(&client, &mut cfg, &mut session_id, "2025-11-25", &line, &serde_json::json!(7), false);
        match outcome {
            ForwardOutcome::Messages(messages) => {
                assert_eq!(messages.len(), 1, "one reply: {messages:?}");
                let v: Value = serde_json::from_str(&messages[0]).expect("result json");
                assert_eq!(v["id"], 7, "the retried call answers with its own id");
                assert!(v.get("result").is_some(), "the retried call succeeds: {}", messages[0]);
            }
            other => panic!("expected the retried result, got {other:?}"),
        }
        assert_eq!(session_id.as_deref(), Some("new-session"), "session id refreshed");
        let seen = seen.lock().unwrap();
        assert_eq!(seen.len(), 4, "four HTTP requests: {seen:?}");
        assert_eq!(seen[0].0, "tools/call");
        assert_eq!(seen[0].1.as_deref(), Some("old-session"));
        assert_eq!(seen[1].0, "initialize");
        assert_eq!(seen[1].1.as_deref(), None, "re-init carries no dead session id");
        assert_eq!(seen[2].0, "notifications/initialized");
        assert_eq!(seen[2].1.as_deref(), Some("new-session"));
        assert_eq!(seen[3].0, "tools/call");
        assert_eq!(seen[3].1.as_deref(), Some("new-session"), "retry uses the fresh session");
        let _ = std::fs::remove_file(&discovery);
    }

    #[test]
    fn forward_does_not_recover_without_a_session() {
        // A 404 with no session id is not a dead session: no replay, one
        // request, and the server's JSON-RPC error passed through
        // verbatim (the bridge's standing rule for server-shaped errors).
        let (url, seen) = run_fake_server(vec![(
            404,
            vec![],
            r#"{"jsonrpc":"2.0","id":1,"error":{"code":-32000,"message":"Not found"}}"#.to_string(),
        )]);
        let client = Client::builder().timeout(Duration::from_secs(10)).build().expect("client");
        let discovery = fake_discovery_file("no-session", &url);
        let mut cfg = BridgeConfig {
            url,
            token: "test-token".to_string(),
            protocol_version: None,
            explicit_discovery: Some(discovery.clone()),
        };
        let mut session_id = None;
        let line = serde_json::json!({
            "jsonrpc": "2.0", "id": 1, "method": "initialize",
            "params": { "protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {} },
        })
        .to_string();
        let outcome = forward(&client, &mut cfg, &mut session_id, "2025-11-25", &line, &serde_json::json!(1), false);
        match outcome {
            ForwardOutcome::Messages(messages) => {
                assert_eq!(messages.len(), 1, "the 404 error is passed through once");
                let v: Value =
                    serde_json::from_str(&messages[0]).expect("passed-through error is JSON");
                assert_eq!(v["error"]["code"], -32000, "server error code preserved");
                assert!(v["error"]["message"]
                    .as_str()
                    .unwrap_or("")
                    .contains("Not found"));
            }
            other => panic!("expected the 404 error passed through, got {other:?}"),
        }
        // Give the fake thread a moment to record, then check it saw one.
        std::thread::sleep(Duration::from_millis(200));
        assert_eq!(seen.lock().unwrap().len(), 1, "no replay without a session");
        let _ = std::fs::remove_file(&discovery);
    }

    #[test]
    fn forward_reloads_discovery_on_connect_error() {
        // Seq 560 (bug 1): Titer restarted on a new ephemeral port — the
        // old socket refuses connections. The bridge must re-read
        // discovery.json and retry at the new endpoint instead of failing
        // the request with the server-off message.
        let (url, seen) = run_fake_server(vec![(
            200,
            vec![],
            r#"{"jsonrpc":"2.0","id":3,"result":{"tools":[]}}"#.to_string(),
        )]);
        let client = Client::builder().timeout(Duration::from_secs(10)).build().expect("client");
        // A port nothing listens on: bind one, then drop it.
        let dead_port = {
            let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("dead port");
            listener.local_addr().expect("dead addr").port()
        };
        let dead_url = format!("http://127.0.0.1:{dead_port}/mcp");
        let discovery = fake_discovery_file("port-change", &dead_url);
        let mut cfg = BridgeConfig {
            url: dead_url,
            token: "test-token".to_string(),
            protocol_version: None,
            explicit_discovery: Some(discovery.clone()),
        };
        // Titer restarts: discovery now names the new port, same token.
        std::fs::write(&discovery, serde_json::json!({ "endpoint": url, "token": "test-token" }).to_string())
            .expect("rewrite discovery");
        let mut session_id = Some("old-session".to_string());
        let line = serde_json::json!({
            "jsonrpc": "2.0", "id": 3, "method": "tools/list", "params": {},
        })
        .to_string();
        let outcome = forward(&client, &mut cfg, &mut session_id, "2025-11-25", &line, &serde_json::json!(3), false);
        match outcome {
            ForwardOutcome::Messages(messages) => {
                assert_eq!(messages.len(), 1, "one reply: {messages:?}");
                let v: Value = serde_json::from_str(&messages[0]).expect("result json");
                assert_eq!(v["id"], 3, "the retried call answers with its own id");
                assert!(v.get("result").is_some(), "the retried call succeeds: {}", messages[0]);
            }
            other => panic!("expected the retried result, got {other:?}"),
        }
        assert_eq!(cfg.url, url, "config moved to the new port");
        assert_eq!(seen.lock().unwrap().len(), 1, "only the retried request reached the new server");
        let _ = std::fs::remove_file(&discovery);
    }

    #[test]
    fn forward_recovers_after_rotated_token_retry_404s() {
        // Seq 560 (bug 2): the token rotated AND the session died on
        // restart. The first request 401s; the bridge reloads the token
        // and retries with the stale session id, which 404s; that 404
        // must trigger session recovery, not a raw HTTP 404 error.
        let (url, seen) = run_fake_server(vec![
            (401, vec![], "unauthorized".to_string()),
            (
                404,
                vec![],
                r#"{"jsonrpc":"2.0","id":7,"error":{"code":-32000,"message":"Session not found"}}"#.to_string(),
            ),
            (
                200,
                vec![("mcp-session-id", "new-session".to_string())],
                r#"{"jsonrpc":"2.0","id":"titer-bridge-reinit","result":{"protocolVersion":"2025-11-25","capabilities":{},"serverInfo":{"name":"titer","version":"1.9.0"}}}"#.to_string(),
            ),
            (202, vec![], String::new()),
            (
                200,
                vec![],
                r#"{"jsonrpc":"2.0","id":7,"result":{"content":[{"type":"text","text":"{}"}]}}"#.to_string(),
            ),
        ]);
        let client = Client::builder().timeout(Duration::from_secs(10)).build().expect("client");
        let discovery = fake_discovery_file("rotated", &url);
        let mut cfg = BridgeConfig {
            url,
            token: "old-token".to_string(),
            protocol_version: None,
            explicit_discovery: Some(discovery.clone()),
        };
        let mut session_id = Some("old-session".to_string());
        let line = serde_json::json!({
            "jsonrpc": "2.0", "id": 7, "method": "tools/call",
            "params": { "name": "titer_list_projects", "arguments": {} },
        })
        .to_string();
        let outcome = forward(&client, &mut cfg, &mut session_id, "2025-11-25", &line, &serde_json::json!(7), false);
        match outcome {
            ForwardOutcome::Messages(messages) => {
                assert_eq!(messages.len(), 1, "one reply: {messages:?}");
                let v: Value = serde_json::from_str(&messages[0]).expect("result json");
                assert_eq!(v["id"], 7, "the retried call answers with its own id");
                assert!(v.get("result").is_some(), "the retried call succeeds: {}", messages[0]);
            }
            other => panic!("expected the retried result, got {other:?}"),
        }
        assert_eq!(session_id.as_deref(), Some("new-session"), "session id refreshed");
        let seen = seen.lock().unwrap();
        assert_eq!(seen.len(), 5, "five HTTP requests: {seen:?}");
        assert_eq!(seen[0].0, "tools/call");
        assert_eq!(seen[1].0, "tools/call", "token retry replays the call");
        assert_eq!(seen[2].0, "initialize");
        assert_eq!(seen[2].1.as_deref(), None, "re-init carries no dead session id");
        assert_eq!(seen[3].0, "notifications/initialized");
        assert_eq!(seen[4].0, "tools/call");
        assert_eq!(seen[4].1.as_deref(), Some("new-session"), "retry uses the fresh session");
        let _ = std::fs::remove_file(&discovery);
    }

    #[test]
    fn failed_recovery_keeps_session_armed() {
        // Seq 560 (bug 3): recovery's initialize fails once transiently
        // (HTTP 500). The old session id must survive so the NEXT request
        // still triggers recovery — otherwise the bridge wedges forever.
        let (url, seen) = run_fake_server(vec![
            (
                404,
                vec![],
                r#"{"jsonrpc":"2.0","id":7,"error":{"code":-32000,"message":"Session not found"}}"#.to_string(),
            ),
            (500, vec![], "boom".to_string()),
            (
                404,
                vec![],
                r#"{"jsonrpc":"2.0","id":7,"error":{"code":-32000,"message":"Session not found"}}"#.to_string(),
            ),
            (
                200,
                vec![("mcp-session-id", "new-session".to_string())],
                r#"{"jsonrpc":"2.0","id":"titer-bridge-reinit","result":{"protocolVersion":"2025-11-25","capabilities":{},"serverInfo":{"name":"titer","version":"1.9.0"}}}"#.to_string(),
            ),
            (202, vec![], String::new()),
            (
                200,
                vec![],
                r#"{"jsonrpc":"2.0","id":7,"result":{"content":[{"type":"text","text":"{}"}]}}"#.to_string(),
            ),
        ]);
        let client = Client::builder().timeout(Duration::from_secs(10)).build().expect("client");
        let discovery = fake_discovery_file("wedge", &url);
        let mut cfg = BridgeConfig {
            url,
            token: "test-token".to_string(),
            protocol_version: None,
            explicit_discovery: Some(discovery.clone()),
        };
        let mut session_id = Some("old-session".to_string());
        let line = serde_json::json!({
            "jsonrpc": "2.0", "id": 7, "method": "tools/call",
            "params": { "name": "titer_list_projects", "arguments": {} },
        })
        .to_string();
        // First attempt: recovery fails transiently; the 404 surfaces.
        let _first = forward(&client, &mut cfg, &mut session_id, "2025-11-25", &line, &serde_json::json!(7), false);
        assert_eq!(
            session_id.as_deref(),
            Some("old-session"),
            "a failed recovery must not clear the session id (seq 560 wedge)"
        );
        // Second attempt, server healthy now: recovery must fire again.
        let outcome = forward(&client, &mut cfg, &mut session_id, "2025-11-25", &line, &serde_json::json!(7), false);
        match outcome {
            ForwardOutcome::Messages(messages) => {
                assert_eq!(messages.len(), 1, "one reply: {messages:?}");
                let v: Value = serde_json::from_str(&messages[0]).expect("result json");
                assert!(v.get("result").is_some(), "the retried call succeeds: {}", messages[0]);
            }
            other => panic!("expected the retried result, got {other:?}"),
        }
        assert_eq!(session_id.as_deref(), Some("new-session"), "session id refreshed on retry");
        let seen = seen.lock().unwrap();
        assert_eq!(seen.len(), 6, "six HTTP requests: {seen:?}");
        assert_eq!(seen[1].0, "initialize", "first recovery attempted initialize");
        assert_eq!(seen[3].0, "initialize", "second recovery re-attempted initialize");
        assert_eq!(seen[5].1.as_deref(), Some("new-session"), "retry uses the fresh session");
        let _ = std::fs::remove_file(&discovery);
    }

    #[test]
    fn reload_config_if_changed_detects_port_and_token_moves() {
        // Seq 560 helper: a restart that rebinds the port or rotates the
        // token must be picked up; an unchanged file must not churn cfg.
        let discovery = fake_discovery_file("reload", "http://127.0.0.1:18741/mcp");
        let mut cfg = BridgeConfig {
            url: "http://127.0.0.1:11111/mcp".to_string(),
            token: "old-token".to_string(),
            protocol_version: None,
            explicit_discovery: Some(discovery.clone()),
        };
        assert!(reload_config_if_changed(&mut cfg), "new port + token are adopted");
        assert_eq!(cfg.url, "http://127.0.0.1:18741/mcp");
        assert_eq!(cfg.token, "test-token");
        assert!(!reload_config_if_changed(&mut cfg), "unchanged discovery reloads to nothing");
        std::fs::write(
            &discovery,
            serde_json::json!({ "endpoint": "http://127.0.0.1:18741/mcp", "token": "rotated" }).to_string(),
        )
        .expect("rewrite discovery");
        assert!(reload_config_if_changed(&mut cfg), "a rotated token alone is adopted");
        assert_eq!(cfg.token, "rotated");
        assert_eq!(cfg.url, "http://127.0.0.1:18741/mcp");
        let _ = std::fs::remove_file(&discovery);
    }
    #[test]
    fn stale_first_discovery_falls_through_to_second() {
        // Sweep 131 Low #13: a stale first candidate (invalid JSON,
        // then a missing-token file) must not shadow a live second.
        let dir = std::env::temp_dir().join(format!("titer-bridge-disc-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let stale = dir.join("stale.json");
        let live = dir.join("live.json");
        std::fs::write(&live, r#"{"endpoint":"http://127.0.0.1:18741/mcp","token":"live-token"}"#).unwrap();
        for stale_body in ["not json", r#"{"endpoint":"http://127.0.0.1:1/mcp"}"#, r#"{"endpoint":"","token":""}"#] {
            std::fs::write(&stale, stale_body).unwrap();
            let cfg = load_config_from(&[stale.clone(), live.clone()], None, None, None)
                .expect("falls through to the live candidate");
            assert_eq!(cfg.url, "http://127.0.0.1:18741/mcp");
            assert_eq!(cfg.token, "live-token");
        }
        // Every candidate failing reports the first candidate's error.
        let err = load_config_from(std::slice::from_ref(&stale), None, None, None).expect_err("no live candidate");
        assert!(err.contains("stale.json"), "{err}");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
