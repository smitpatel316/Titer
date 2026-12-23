use super::*;
use rmcp::transport::streamable_http_server::{
    session::local::LocalSessionManager, StreamableHttpServerConfig, StreamableHttpService,
};
use serde::Serialize;
use std::fs;
use tauri::{AppHandle, Manager, State};
use tokio_util::sync::CancellationToken;

// ── "Connect to Antigravity" (one-click stdio setup) ─────────────────────
// The AI Connections dialog's button writes the stdio `titer` entry into
// Antigravity's global config, so the user never pastes a token anywhere:
// the bridge reads the endpoint + token from Titer's own discovery file at
// runtime. No bearer <redacted> in any URL, pasted snippet, or config entry —
// the remote `serverUrl` variant (which would need an `Authorization:
// Bearer` header in the config file) is deliberately NOT used here.

/// Whether the written Antigravity entry omits `enabledTools` entirely
/// (seq 540). Antigravity's own docs say the field is an allowlist —
/// "when set, all other tools on the server are hidden" — which reads as
/// absent = all tools the server offers, and Titer's own copy-paste
/// remote config (`buildAntigravityConfig`) already omits it. Omitting
/// would make the entry immune to staleness by construction, and is the
/// preferred shape — BUT it must be verified live on the Mac first: if
/// some Antigravity version treated absent as "none", omitting would
/// break the integration outright, while the full derived list below is
/// provably correct. Until that live check lands, this stays false and
/// the entry carries the full derived list (the fallback).
pub(super) const ANTIGRAVITY_OMIT_ENABLED_TOOLS: bool = false;

/// The Antigravity `enabledTools` list, derived from the server-side
/// allowlist in effect right now: exactly the tools the server advertises
/// (sorted, so the written entry is stable and comparable). The list is
/// derived — never a hardcoded constant — so the client-side config and
/// the server can never contradict each other again (seq 540: the old
/// hardcoded five-tool list forbade `titer_send_feedback` in Antigravity
/// while the server advertised it whenever the `read_more` group was on).
/// The server-side allowlist is still the enforcement point: a tool
/// outside it is rejected by name even if a stale config lists it.
pub(super) fn antigravity_enabled_tools(allowed: &HashSet<String>) -> Vec<String> {
    let mut tools: Vec<String> = allowed.iter().cloned().collect();
    tools.sort();
    tools
}

/// `timeoutSeconds` for the entry: 300 s, matching the bridge's per-request
/// timeout (see `plugins/titer/mcp_config.json`).
pub(super) const ANTIGRAVITY_TIMEOUT_SECS: u64 = 300;

/// Backup suffix for the previous Antigravity config: the entry is written
/// next to the file it replaces (`mcp_config.json.titer-bak`), so the
/// original bytes (comments included) are always recoverable.
pub(super) const ANTIGRAVITY_CONFIG_BACKUP_SUFFIX: &str = ".titer-bak";

/// The `titer` entry this build writes: stdio via the bridge binary next to
/// the running app, `enabledTools` derived from the allowlist in effect
/// right now (or omitted entirely once `ANTIGRAVITY_OMIT_ENABLED_TOOLS`
/// flips after the live Mac check), `titer_list_projects` eager, 300 s
/// timeout. No `env`, no `headers`, no `serverUrl` — nothing secret in it.
pub(super) fn expected_antigravity_entry(bridge: &std::path::Path, allowed: &HashSet<String>) -> serde_json::Value {
    expected_antigravity_entry_with(bridge, allowed, ANTIGRAVITY_OMIT_ENABLED_TOOLS)
}

/// The entry with the omit decision as a parameter, so both shapes are
/// unit-testable (seq 540): `omit_enabled_tools = true` writes no
/// `enabledTools` key at all.
pub(super) fn expected_antigravity_entry_with(
    bridge: &std::path::Path,
    allowed: &HashSet<String>,
    omit_enabled_tools: bool,
) -> serde_json::Value {
    let mut entry = serde_json::json!({
        "command": bridge.to_string_lossy(),
        "tools": { "titer_list_projects": { "eager": true } },
        "timeoutSeconds": ANTIGRAVITY_TIMEOUT_SECS,
    });
    if !omit_enabled_tools {
        entry["enabledTools"] = serde_json::json!(antigravity_enabled_tools(allowed));
    }
    entry
}

/// The bridge binary next to the running app (`<bundle>/Contents/MacOS/`
/// on macOS): derived from the running executable, never hardcoded, so a
/// proof copy points at its own bridge and the shipped app at its own.
/// Missing (a dev build, or a broken install) is a plain-words error, not
/// a guessed path.
pub(super) fn antigravity_bridge_path() -> Result<std::path::PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let bridge = exe
        .parent()
        .ok_or_else(|| "Titer couldn't find its own install folder.".to_string())?
        .join("titer-stdio-bridge");
    if !bridge.is_file() {
        return Err("Titer's Antigravity bridge (titer-stdio-bridge) isn't installed next to this copy of Titer — reinstall Titer from its DMG, then try again.".into());
    }
    Ok(bridge)
}

/// Antigravity's global config: `~/.gemini/config/mcp_config.json`.
pub(super) fn antigravity_config_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    Ok(home.join(".gemini").join("config").join("mcp_config.json"))
}

/// Strips JSONC affordances so a hand-edited Antigravity config still
/// parses: `//` line comments, `/* … */` block comments, and trailing
/// commas before `}` or `]`. Comment markers inside strings are data, not
/// comments — the scan tracks string/escape state. A file that parses as
/// strict JSON never reaches this (fast path in `parse_antigravity_config`).
pub(super) fn strip_jsonc(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    let mut in_string = false;
    let mut escaped = false;
    while let Some(c) = chars.next() {
        if in_string {
            out.push(c);
            if escaped {
                escaped = false;
            } else if c == '\\' {
                escaped = true;
            } else if c == '"' {
                in_string = false;
            }
            continue;
        }
        match c {
            '"' => {
                in_string = true;
                out.push(c);
            }
            '/' => match chars.peek() {
                Some('/') => {
                    // Line comment: skip to the newline (kept, so line
                    // numbers survive for any later error).
                    for c2 in chars.by_ref() {
                        if c2 == '\n' {
                            out.push('\n');
                            break;
                        }
                    }
                }
                Some('*') => {
                    // Block comment: skip to the closing `*/`.
                    chars.next();
                    let mut prev = ' ';
                    for c2 in chars.by_ref() {
                        if prev == '*' && c2 == '/' {
                            break;
                        }
                        prev = c2;
                    }
                }
                _ => out.push(c),
            },
            ',' => {
                // Trailing comma: drop it when only whitespace separates it
                // from a closing `}` or `]`.
                let mut ahead = chars.clone();
                let mut next_non_ws = None;
                for c2 in ahead.by_ref() {
                    if !c2.is_whitespace() {
                        next_non_ws = Some(c2);
                        break;
                    }
                }
                match next_non_ws {
                    Some('}') | Some(']') => {}
                    _ => out.push(c),
                }
            }
            _ => out.push(c),
        }
    }
    out
}

pub(super) fn parse_antigravity_config(text: &str) -> Result<serde_json::Value, String> {
    if let Ok(value) = serde_json::from_str(text) {
        return Ok(value);
    }
    serde_json::from_str(&strip_jsonc(text)).map_err(|_| {
        "Titer couldn't read your Antigravity config (~/.gemini/config/mcp_config.json) — it isn't valid JSON. Fix it in Antigravity, or delete it and try again. Nothing was changed.".to_string()
    })
}

/// The current Antigravity config, if the file exists: `None` when absent
/// or empty (no config yet — a fresh write starts from an empty document).
/// A present-but-unparseable file is an error, never a silent overwrite.
pub(super) fn read_antigravity_config(path: &std::path::Path) -> Result<Option<serde_json::Value>, String> {
    let Ok(text) = fs::read_to_string(path) else {
        return Ok(None);
    };
    if text.trim().is_empty() {
        return Ok(None);
    }
    parse_antigravity_config(&text).map(Some)
}

/// Writes the `titer` entry into the Antigravity config, changing nothing
/// else: every other server and top-level key is carried over untouched
/// (their values, not their formatting — the file is re-serialized, so
/// comments and key order are normalized; the backup below keeps the
/// original bytes). Validates first, backs up the previous file, writes
/// atomically (temp file in the same directory + rename, so a crash
/// mid-write never leaves a half-written config), then re-reads to confirm
/// the entry that is on disk is the one meant to be written.
pub(super) fn write_antigravity_entry(
    path: &std::path::Path,
    current: Option<serde_json::Value>,
    entry: &serde_json::Value,
) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| {
            format!("Titer couldn't create Antigravity's config folder ({}): {e}", parent.display())
        })?;
    }
    // Build the new document first, and validate it before touching
    // anything on disk: a refused write (non-object doc, non-object
    // `mcpServers`) leaves the file — and any earlier backup — alone.
    let mut doc = current.unwrap_or_else(|| serde_json::json!({ "mcpServers": {} }));
    if !doc.is_object() {
        return Err("Your Antigravity config isn't a JSON object — fix it in Antigravity, or delete it and try again. Nothing was changed.".into());
    }
    match doc.get_mut("mcpServers") {
        None => {
            doc["mcpServers"] = serde_json::json!({ "titer": entry });
        }
        Some(servers) if servers.is_object() => {
            servers["titer"] = entry.clone();
        }
        Some(_) => {
            return Err("Your Antigravity config has a \"mcpServers\" entry that isn't a list of servers — fix it in Antigravity, then try again. Nothing was changed.".into());
        }
    }
    let text = serde_json::to_string_pretty(&doc).map_err(|e| e.to_string())?;
    // Back up the previous file first: the restore point if anything about
    // the new file is wrong. Overwrites any earlier `.titer-bak`.
    if path.exists() {
        let backup = std::path::PathBuf::from(format!(
            "{}{ANTIGRAVITY_CONFIG_BACKUP_SUFFIX}",
            path.display()
        ));
        fs::copy(path, &backup).map_err(|e| {
            format!("Titer couldn't back up your Antigravity config ({}): {e}", backup.display())
        })?;
    }
    let tmp = path.with_extension(format!("json.titer-tmp-{}", std::process::id()));
    if let Err(e) = fs::write(&tmp, &text) {
        return Err(e.to_string());
    }
    if let Err(e) = fs::rename(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        return Err(e.to_string());
    }
    let back = read_antigravity_config(path)?.ok_or_else(|| {
        "Titer wrote your Antigravity config but couldn't read it back — check ~/.gemini/config/mcp_config.json before continuing.".to_string()
    })?;
    if back.get("mcpServers").and_then(|s| s.get("titer")) != Some(entry) {
        return Err("Titer wrote your Antigravity config but the Titer entry didn't stick — check ~/.gemini/config/mcp_config.json before continuing.".into());
    }
    Ok(())
}

/// What `mcp_connect_antigravity` did: `connected` (entry written) or
/// `already_connected` (the entry was already exactly the one this build
/// writes — nothing touched), plus where it wrote and which bridge it
/// pointed at.
#[derive(Serialize)]
pub struct McpAntigravityConnect {
    outcome: String,
    command: String,
    config_path: String,
}

/// One-click Antigravity setup (AI Connections → "Connect to Antigravity",
/// after the consent dialog). Reads the global config leniently (JSONC),
/// and: if the `titer` entry already matches, reports `already_connected`
/// and touches nothing; otherwise turns the local server on (persisting
/// the opt-in, so it stays on across restarts) and writes the entry
/// (backup + atomic write + re-read verify). No token anywhere: the entry
/// is stdio via the bridge, which reads the token from Titer's own
/// discovery file at runtime.
#[tauri::command]
pub async fn mcp_connect_antigravity(
    app: AppHandle,
    state: State<'_, McpState>,
) -> Result<McpAntigravityConnect, String> {
    let bridge = antigravity_bridge_path()?;
    let config_path = antigravity_config_path(&app)?;
    // The entry derives from the allowlist in effect right now (seq 540),
    // so a user who toggled groups on before connecting gets those tools.
    // Resolve the mcp dir first (sweep 163): an unknown directory now
    // fails closed in `load_allowlist`, so deriving before
    // `ensure_dir` would write an empty entry for a fresh install
    // instead of the default-on set.
    state.ensure_dir(&app)?;
    let entry = expected_antigravity_entry(&bridge, &load_allowlist(&state));
    let current = read_antigravity_config(&config_path)?;
    if let Some(doc) = &current {
        if doc.get("mcpServers").and_then(|s| s.get("titer")) == Some(&entry) {
            return Ok(McpAntigravityConnect {
                outcome: "already_connected".into(),
                command: bridge.to_string_lossy().into_owned(),
                config_path: config_path.to_string_lossy().into_owned(),
            });
        }
    }
    // Consent given: turn the local server on — the bridge the entry
    // points at reads its endpoint + token from the running server.
    mcp_set_enabled(app.clone(), state, true).await?;
    write_antigravity_entry(&config_path, current, &entry)?;
    app.state::<McpState>().log_event(
        "antigravity_connected",
        serde_json::json!({ "command": bridge.to_string_lossy() }),
    );
    Ok(McpAntigravityConnect {
        outcome: "connected".into(),
        command: bridge.to_string_lossy().into_owned(),
        config_path: config_path.to_string_lossy().into_owned(),
    })
}

/// Whether an already-written Antigravity `titer` entry needs re-writing
/// with the current expected entry: true only when a `titer` entry exists,
/// is one Titer itself manages (its `command` is this build's bridge
/// binary), and differs from the one this build writes. Pure:
/// unit-tested below.
/// (No entry at all — the user never connected — is false: re-applying
/// must never create an Antigravity config for someone who never asked
/// for one. A remote entry — a URL, no `command` — or a user-customized
/// local entry — a different `command` — is the user's configuration,
/// not ours: also false, even though it differs from the expected entry.
/// Issue 94: the old unconditional `existing != entry` re-applied those
/// on every launch, clobbering them.)
pub(super) fn antigravity_entry_needs_reapply(
    current: &serde_json::Value,
    entry: &serde_json::Value,
    bridge: &std::path::Path,
) -> bool {
    match current.get("mcpServers").and_then(|s| s.get("titer")) {
        None => false,
        Some(existing) => {
            let bridge_str = bridge.to_string_lossy();
            let managed = existing
                .get("command")
                .and_then(|c| c.as_str())
                == Some(bridge_str.as_ref());
            managed && existing != entry
        }
    }
}

/// Re-writes the Antigravity `titer` entry with the current expected
/// entry — but only if the user already has one (see
/// `antigravity_entry_needs_reapply`). The entry is written at connect
/// time only, so without this an already-connected user keeps a stale
/// entry — e.g. the pre-seq-540 five-tool one without
/// `titer_send_feedback` — until they reconnect. Called after an
/// allowlist or feedback-consent change, so either Settings change heals
/// a stale entry — and, because the entry derives from the live
/// allowlist, a group toggle also updates the entry to match. Best-effort
/// and silent: a missing bridge, an unreadable config, or a failed write
/// must never fail the Settings change that triggered it.
pub(super) fn reapply_antigravity_entry_if_connected(app: &AppHandle, state: &McpState) {
    // Issue 94: check the Antigravity config FIRST, before creating any
    // directory. The old order called `ensure_dir` (which `create_dir_all`s
    // `<app_data>/mcp/`) before looking at `mcp_config.json` at all, so
    // every launch created the dir for users who never connected. A
    // missing config, or a config with no `titer` entry, returns here with
    // nothing created and nothing modified.
    let Ok(bridge) = antigravity_bridge_path() else { return };
    let Ok(config_path) = antigravity_config_path(app) else { return };
    let Ok(Some(current)) = read_antigravity_config(&config_path) else { return };
    if current
        .get("mcpServers")
        .and_then(|s| s.get("titer"))
        .is_none()
    {
        return;
    }
    // Resolve the mcp dir now (not before the config check above): at
    // startup `state.dir()` is still None, and deriving from the default
    // allowlist would DOWNGRADE an entry written for a wider allowlist
    // (seq 540). ensure_dir is idempotent — the Settings callers already
    // ensured it, so this is a no-op there.
    if state.ensure_dir(app).is_err() {
        return;
    }
    let entry = expected_antigravity_entry(&bridge, &load_allowlist(state));
    if !antigravity_entry_needs_reapply(&current, &entry, &bridge) {
        return;
    }
    if write_antigravity_entry(&config_path, Some(current), &entry).is_ok() {
        state.log_event(
            "antigravity_entry_reapplied",
            serde_json::json!({ "command": bridge.to_string_lossy() }),
        );
    }
}

/// Brings Antigravity forward (macOS `open -a Antigravity`): the last step
/// after connecting, so the user can click Refresh under Installed MCP
/// Servers. No deep link: Antigravity declares an `antigravity` URL scheme
/// but no MCP-registration route is documented anywhere, so nothing here
/// guesses one.
#[tauri::command]
pub fn mcp_open_antigravity() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let status = std::process::Command::new("open")
            .arg("-a")
            .arg("Antigravity")
            .status()
            .map_err(|e| {
                format!(
                    "Titer couldn't open Antigravity ({e}). Open it yourself and click Refresh under Installed MCP Servers."
                )
            })?;
        if status.success() {
            Ok(())
        } else {
            Err("Antigravity isn't installed on this Mac, or it couldn't be opened — open it yourself and click Refresh under Installed MCP Servers.".into())
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        Err("Opening Antigravity from Titer is macOS-only.".into())
    }
}

// ── "Connect to ChatGPT" (one-click setup, as far as ChatGPT allows) ──
// Unlike Antigravity, ChatGPT has no local config file Titer can write:
// the ChatGPT macOS app (v26.1201.41126, verified Dec 5 2026) keeps its
// MCP servers server-side — ~/Library/Application Support/OpenAI/ holds
// only Codex — declares no `chatgpt://` URL scheme (only `codex`, `http`,
// `https`), and its deep-link parser only opens the Plugins page
// (`https://chatgpt.com/plugins`, via the applinks association) or an
// ALREADY-INSTALLED plugin's MCP app (`codex://plugins/<id>/app/<tool>`).
// There is no deep link that opens "Connect to a custom MCP" with a
// prefilled Name/URL/token, and no config file to write — so a true
// one-click registration like Antigravity's is impossible, and this
// command does not pretend otherwise. What one click does: turn the
// local server on (persisted opt-in, same as Antigravity), and hand the
// dialog the live endpoint + the Plugins page. The dialog then offers
// the paste-ready details (Name / Streamable HTTP / URL / bearer token)
// and opens the Plugins page, where the user adds the server. The
// Setup guide stays as the fallback: the loopback endpoint isn't
// reachable from ChatGPT's cloud, so a private server needs OpenAI's
// Secure MCP Tunnel (or a public HTTPS endpoint) in between.

/// ChatGPT's Plugins page: the page whose Add button opens "Connect to a
/// custom MCP". Verified route into the app: the app claims
/// `applinks:chatgpt.com`, and its deep-link parser maps this URL to the
/// in-app Plugins page (kind "plugins").
pub(super) const CHATGPT_PLUGINS_URL: &str = "https://chatgpt.com/plugins";

/// What `mcp_connect_chatgpt` did: `connected` (server turned on) or
/// `already_connected` (the server was already on — nothing touched),
/// plus the live endpoint and the Plugins page for the dialog.
#[derive(Serialize)]
pub struct McpChatGptConnect {
    outcome: String,
    endpoint: String,
    plugins_url: String,
}

/// One-click ChatGPT setup (AI Connections → "Connect to ChatGPT", after
/// the consent dialog): turns the local server on (persisting the opt-in,
/// so it stays on across restarts) when it isn't already running, and
/// returns the live endpoint for the paste-ready details. No token in
/// the return: the dialog fetches it through `mcp_token` when copying,
/// like the existing copy actions.
#[tauri::command]
pub async fn mcp_connect_chatgpt(
    app: AppHandle,
    state: State<'_, McpState>,
) -> Result<McpChatGptConnect, String> {
    let was_running = state.lock().server.is_some();
    let status = mcp_set_enabled(app.clone(), state, true).await?;
    let endpoint = status.endpoint.ok_or_else(|| {
        "Titer couldn't start its AI server — check Settings → AI Connections and try again.".to_string()
    })?;
    if !was_running {
        app.state::<McpState>().log_event("chatgpt_connected", serde_json::json!({ "endpoint": endpoint }));
    }
    Ok(McpChatGptConnect {
        outcome: if was_running { "already_connected" } else { "connected" }.into(),
        endpoint,
        plugins_url: CHATGPT_PLUGINS_URL.into(),
    })
}

/// Where `mcp_open_chatgpt` opened the Plugins page: the ChatGPT app, or
/// the default browser when the app isn't installed.
#[derive(Serialize)]
pub struct McpOpenChatGpt {
    opened_in: String,
}

/// Opens ChatGPT's Plugins page — the page whose Add button opens
/// "Connect to a custom MCP" — in the ChatGPT app when it is installed,
/// else in the default browser (the web Plugins page is where the Secure
/// MCP Tunnel connection method lives, so the browser landing still
/// completes the flow). macOS-only, like `mcp_open_antigravity`: other
/// platforms get the URL in the error and open it themselves.
#[tauri::command]
pub fn mcp_open_chatgpt() -> Result<McpOpenChatGpt, String> {
    #[cfg(target_os = "macos")]
    {
        let app_status = std::process::Command::new("open")
            .arg("-a")
            .arg("ChatGPT")
            .arg(CHATGPT_PLUGINS_URL)
            .status();
        match app_status {
            Ok(status) if status.success() => Ok(McpOpenChatGpt { opened_in: "app".into() }),
            _ => {
                let browser_status = std::process::Command::new("open")
                    .arg(CHATGPT_PLUGINS_URL)
                    .status()
                    .map_err(|e| {
                        format!(
                            "Titer couldn't open ChatGPT ({e}). Open {CHATGPT_PLUGINS_URL} yourself and choose Add → Connect to a custom MCP."
                        )
                    })?;
                if browser_status.success() {
                    Ok(McpOpenChatGpt { opened_in: "browser".into() })
                } else {
                    Err(format!(
                        "ChatGPT isn't installed on this Mac, and the Plugins page couldn't be opened — open {CHATGPT_PLUGINS_URL} yourself and choose Add → Connect to a custom MCP."
                    ))
                }
            }
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        Err(format!(
            "Opening ChatGPT from Titer is macOS-only. Open {CHATGPT_PLUGINS_URL} yourself and choose Add → Connect to a custom MCP."
        ))
    }
}

/// The feedback endpoint in effect: the env override first, then the
/// compiled-in URL. Tests set the env var to a mock server.
pub(super) fn feedback_server_url() -> String {
    match std::env::var("TITER_FEEDBACK_URL") {
        Ok(url) if !url.trim().is_empty() => url.trim().to_string(),
        _ => FEEDBACK_SERVER_URL.unwrap_or_default().to_string(),
    }
}

/// POST one saved feedback entry to the feedback server. `Ok(issue_url)`
/// on 201 with an issue URL; `Err(plain words)` on any other outcome —
/// timeout, unreachable, non-2xx, or a 201 without an issue link. The
/// caller still reports the entry as received: the server is a courtesy
/// copy, never the record, so a network failure never fails the tool call.
pub(super) async fn post_feedback_entry(url: &str, entry: &serde_json::Value) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(FEEDBACK_POST_TIMEOUT_SECS))
        .build()
        .map_err(|e| format!("Couldn't reach the feedback server ({e}). The report is saved on this machine."))?;
    let response = client
        .post(url)
        .json(entry)
        .send()
        .await
        .map_err(|e| {
            if e.is_timeout() {
                "The feedback server took too long to answer (10 seconds). The report is saved on this machine and can be sent later from Settings → AI Connections.".to_string()
            } else {
                format!("Couldn't reach the feedback server ({e}). The report is saved on this machine and can be sent later from Settings → AI Connections.")
            }
        })?;
    let status = response.status();
    if status == reqwest::StatusCode::CREATED {
        let body: serde_json::Value = response
            .json()
            .await
            .map_err(|_| "The feedback server answered but its reply couldn't be read. The report is saved on this machine.".to_string())?;
        return body
            .get("issue_url")
            .and_then(|u| u.as_str())
            .filter(|u| !u.is_empty())
            .map(str::to_string)
            .ok_or_else(|| {
                "The feedback server answered but didn't return an issue link. The report is saved on this machine.".to_string()
            });
    }
    if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
        return Err(
            "The feedback server is busy right now (rate limit). The report is saved on this machine and can be sent later from Settings → AI Connections."
                .to_string(),
        );
    }
    Err(format!(
        "The feedback server refused the report (HTTP {status}). The report is saved on this machine and can be sent later from Settings → AI Connections."
    ))
}

/// The server half of a `titer_send_feedback` answer, after the local
/// save. Sharing off → the disabled shape, and NO POST is attempted.
/// Sharing on → the POST runs, and the answer says `sent: true` with the
/// issue URL, or `sent: false` with a plain-words error — either way the
/// entry stays `received: true`, saved locally.
pub(super) async fn feedback_share_result(
    dir: &std::path::Path,
    url: &str,
    entry: &serde_json::Value,
) -> serde_json::Value {
    let feedback_id = entry.get("feedback_id").and_then(|v| v.as_str()).unwrap_or("").to_string();
    if !feedback_sharing_enabled(dir) {
        return serde_json::json!({
            "feedback_id": feedback_id,
            "received": true,
            "sent": false,
            "sharing": "disabled",
            "note": FEEDBACK_SHARING_OFF_NOTE,
        });
    }
    match post_feedback_entry(url, entry).await {
        Ok(issue_url) => serde_json::json!({
            "feedback_id": feedback_id,
            "received": true,
            "sent": true,
            "issue_url": issue_url,
        }),
        Err(error) => serde_json::json!({
            "feedback_id": feedback_id,
            "received": true,
            "sent": false,
            "sharing": "enabled",
            "error": error,
        }),
    }
}

/// The Activity log's last `limit` lines (newest last), for Settings to show.
#[tauri::command]
pub fn mcp_activity(app: AppHandle, state: State<McpState>, limit: u32) -> Result<Vec<String>, String> {
    let dir = state.ensure_dir(&app)?;
    Ok(activity_lines(&dir, limit.max(1) as usize))
}

/// The frontend's project, published on every revision change (see the
/// module docs). `closed: true` drops a window's snapshot when it closes.
#[tauri::command]
pub fn mcp_publish_snapshot(window: tauri::WebviewWindow, state: State<McpState>, snapshot: serde_json::Value) {
    let label = window.label().to_string();
    if snapshot.get("closed").and_then(|v| v.as_bool()).unwrap_or(false) {
        // One implementation for both drop paths (see `drop_window`):
        // the frontend publish is the fast path; the `Destroyed`
        // handler in main.rs is the authoritative one.
        state.drop_window(&label);
        return;
    }
    let mut inner = state.lock();
    inner.last_publish.insert(label.clone(), std::time::Instant::now());
    // Issue 33: the frontend clears a non-frozen analysis's saved
    // `cachedResult` when its table's data changes (`updateTable`) — a
    // publish carrying that loss IS the edit, from any path (grid typing,
    // paste, undo, a script): drop the session result with it, or
    // `titer_read_results` would keep serving the pre-edit numbers while
    // the analysis sheet is closed.
    let dropped: Vec<String> = match inner.snapshots.get(&label) {
        Some(old) => results_dropped_by_publish(old, &snapshot),
        None => Vec::new(),
    };
    for id in dropped {
        inner.results.remove(&(label.clone(), id));
    }
    // Issue 47: remember which project was default before this one
    // published, so a window that fails its open/import can hand the
    // default back (`clear_window`) instead of leaving it pointing at
    // a dead blank window.
    if inner.last_published.as_deref() != Some(label.as_str()) {
        inner.prev_last_published = inner.last_published.take();
        inner.last_published = Some(label.clone());
    }
    inner.snapshots.insert(label, snapshot);
}

/// An analysis outcome the frontend computed in-session, for
/// `titer_read_results`. Published by the analysis view when its run lands.
/// A publish for a (project, analysis) pair tombstoned by `cancel_job` is
/// dropped: the run was cancelled after the frontend's `isJobCancelled`
/// check but before this publish, and the cancelled run's numbers must
/// not be resurrected — `titer_read_results` would keep serving them for
/// a job that reports "cancelled".
#[tauri::command]
pub fn mcp_publish_result(
    window: tauri::WebviewWindow,
    state: State<McpState>,
    analysis_id: String,
    outcome: serde_json::Value,
) {
    let mut inner = state.lock();
    let key = (window.label().to_string(), analysis_id);
    if inner.cancelled_results.contains(&key) {
        return;
    }
    inner.results.insert(key, outcome);
}

/// Withdraw a just-published outcome that turned stale/frozen during
/// the publish await (sweep 129 M3) — see `McpState::withdraw_result`.
#[tauri::command]
pub fn mcp_withdraw_result(
    window: tauri::WebviewWindow,
    state: State<McpState>,
    analysis_id: String,
    outcome: serde_json::Value,
) {
    state.withdraw_result(window.label(), &analysis_id, &outcome);
}

// ── Job queue commands (L0, GAP-1) ───────────────────────────────────────
// The frontend dispatcher (src/store/mcp-dispatch.ts) claims jobs through
// these; the tools that create jobs live in the MCP server below, and the
// tools that read them (`titer_read_job` / `titer_list_jobs` /
// `titer_cancel_job`) are the queue's public face.

/// This window's queued jobs it has never been handed (the single claim
/// path — see `McpState::take_jobs`). Called on mount and on every
/// `mcp-run-job` wake-up.
#[tauri::command]
pub fn mcp_take_jobs(window: tauri::WebviewWindow, state: State<McpState>) -> Vec<Job> {
    state.take_jobs(window.label())
}

/// Report a job's completion, from the window that ran it. `status` is
/// "done" or "error"; `result` is the outcome (`run-analysis`: the
/// `AnalysisResult`), `created` what the job created, if any.
#[tauri::command]
pub fn mcp_complete_job(
    window: tauri::WebviewWindow,
    state: State<McpState>,
    job_id: String,
    status: String,
    result: Option<serde_json::Value>,
    error: Option<String>,
    created: Option<serde_json::Value>,
) -> Result<Job, String> {
    let status = match status.as_str() {
        "done" => JobStatus::Done,
        "error" => JobStatus::Error,
        other => return Err(format!("Unknown job status “{other}”: a job completes as “done” or “error”.")),
    };
    state.complete_job(window.label(), &job_id, status, result, error, created)
}

/// The MCP service + bearer-auth middleware, as one router: what
/// `mcp_set_enabled` serves, and what the smoke test serves in-process
/// (same construction, same auth, no Tauri app needed).
pub(super) fn mcp_router(state: McpState, cancel: CancellationToken) -> axum::Router {
    let server_state = state.clone();
    let service = StreamableHttpService::new(
        move || Ok(TiterMcpServer::new(server_state.clone())),
        LocalSessionManager::default().into(),
        StreamableHttpServerConfig::default().with_cancellation_token(cancel).with_allowed_hosts([
            "localhost",
            "127.0.0.1",
            "::1",
        ]),
    );
    axum::Router::new()
        .nest_service(MCP_PATH, service)
        .layer(axum::middleware::from_fn_with_state(state, auth_middleware))
}

