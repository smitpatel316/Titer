// Native IPC and session ownership for the project-window AI sidebar.
use crate::ai_provider::{
    ai_client, chat_request, http_client, list_hosted_models, service_target, stream_error_message,
    supported_ollama_version, validate_chat, validate_openrouter_key, AiProvider, ChatMessage, OLLAMA_BASE,
};
use futures_util::StreamExt;
use genai::{
    chat::{ChatOptions, ChatStreamEvent, StreamChunk},
    resolver::AuthData,
    Client,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
};
use tauri::{ipc::Channel, AppHandle, Manager, WebviewWindow};
use tokio_util::sync::CancellationToken;

#[derive(Clone)]
struct HostedConnection {
    provider: AiProvider,
    auth: AuthData,
    models: Vec<String>,
}

struct ActiveChat {
    request_id: String,
    cancel: CancellationToken,
}

#[derive(Default)]
struct WindowChats {
    hosted: HashMap<String, HostedConnection>,
    active: HashMap<String, ActiveChat>,
}

impl WindowChats {
    fn hosted_auth(
        &self,
        label: &str,
        provider: AiProvider,
        model: &str,
        allow_hosted: bool,
    ) -> Result<AuthData, String> {
        if !allow_hosted {
            return Err("Allow this chat to send messages to the selected provider first.".into());
        }
        self.hosted
            .get(label)
            .filter(|connection| connection.provider == provider && connection.models.iter().any(|name| name == model))
            .map(|connection| connection.auth.clone())
            .ok_or_else(|| "Reconnect and choose a model for this provider.".into())
    }
}

fn window_chats() -> &'static Mutex<WindowChats> {
    static WINDOWS: OnceLock<Mutex<WindowChats>> = OnceLock::new();
    WINDOWS.get_or_init(Default::default)
}

pub fn forget_window(label: &str) {
    if let Ok(mut windows) = window_chats().lock() {
        windows.hosted.remove(label);
        if let Some(chat) = windows.active.remove(label) {
            chat.cancel.cancel();
        }
    }
}

#[tauri::command]
pub async fn ai_connect_hosted(
    window: WebviewWindow,
    provider: AiProvider,
    api_key: String,
) -> Result<Vec<String>, String> {
    let key = api_key.trim();
    if provider == AiProvider::Ollama || key.is_empty() || key.len() > 4096 || key.chars().any(char::is_whitespace) {
        return Err("Enter a valid provider API key.".into());
    }
    let auth = AuthData::from_single(key);
    // OpenRouter's model list is public, so it cannot prove the key is
    // accepted — validate the key first, so a bad paste fails here with
    // an invalid-key error instead of "Connected" + a failed stream.
    if provider == AiProvider::OpenRouter {
        validate_openrouter_key(provider.endpoint().base_url(), key).await?;
    }
    let models = list_hosted_models(&ai_client(false)?, provider, provider.endpoint(), auth.clone()).await?;
    let mut windows = window_chats().lock().map_err(|_| "Could not save the connection.".to_string())?;
    if window.app_handle().get_webview_window(window.label()).is_none() {
        return Err("The project window closed.".into());
    }
    windows.hosted.insert(window.label().to_string(), HostedConnection { provider, auth, models: models.clone() });
    // Persist so the connection survives an app restart (2.0.18): plain
    // JSON in the app-data dir (Smit, Dec 2 — the keychain-only store
    // never landed a record on this build). The write is best-effort
    // and logged: a failed write must not break a connect that already
    // succeeded in memory, but it must not fail silently either.
    save_stored_connection(window.app_handle(), &StoredHostedConnection {
        version: 1,
        provider,
        api_key: key.to_string(),
        models: models.clone(),
        model: None,
        allow_hosted: false,
    });
    Ok(models)
}

#[tauri::command]
pub fn ai_disconnect_hosted(window: WebviewWindow, provider: AiProvider) {
    // Whether this window holds the stored provider is decided BEFORE
    // forgetting it in memory: the stored record is single-provider
    // (last connect wins), so a disconnect from any other window must
    // not delete a live connection's persistence.
    let stored_provider = read_stored_connection(window.app_handle()).map(|record| record.provider);
    let mut forgets_stored = false;
    if let Ok(mut windows) = window_chats().lock() {
        if windows.hosted.get(window.label()).is_some_and(|connection| connection.provider == provider) {
            forgets_stored = disconnect_forgets_stored(stored_provider, provider);
            windows.hosted.remove(window.label());
        }
    }
    // Disconnect forgets the connection everywhere, including the
    // stored file — otherwise a relaunch would restore a connection
    // the user explicitly ended. But only when THIS window held the
    // stored provider: with two windows on different providers, the
    // stored record belongs to the other window's live connection,
    // and ending this one must leave it alone (same ownership rule as
    // `update_stored_connection` for consent and model).
    if forgets_stored {
        delete_stored_connection(window.app_handle());
    }
}

/// Whether disconnecting `provider` from a window that holds it in
/// memory should also forget the stored record: only when the stored
/// record is for that same provider — i.e. this window is the one
/// holding the stored connection. A stale window, or one connected to
/// another provider while the stored record belongs to a different
/// window's live connection, must not delete that persistence.
fn disconnect_forgets_stored(stored_provider: Option<AiProvider>, provider: AiProvider) -> bool {
    stored_provider == Some(provider)
}

/// What `ai_restore_hosted` returns: everything the panel needs to show
/// Connected, never the stored key — the frontend must never receive
/// the key value back.
#[derive(Serialize)]
pub struct HostedRestore {
    provider: AiProvider,
    models: Vec<String>,
    model: Option<String>,
    allow_hosted: bool,
}

/// Restore the stored hosted connection into this window's memory, if
/// one is stored and still validates. `None` when nothing is stored,
/// or when the stored record no longer validates (a bad record is
/// discarded so the panel falls back to the key form).
#[tauri::command]
pub fn ai_restore_hosted(window: WebviewWindow) -> Result<Option<HostedRestore>, String> {
    let Some(record) = read_stored_connection(window.app_handle()) else { return Ok(None) };
    if window.app_handle().get_webview_window(window.label()).is_none() {
        return Err("The project window closed.".into());
    }
    let restore = HostedRestore {
        provider: record.provider,
        models: record.models.clone(),
        model: record.model.clone(),
        allow_hosted: record.allow_hosted,
    };
    if let Ok(mut windows) = window_chats().lock() {
        windows.hosted.insert(
            window.label().to_string(),
            HostedConnection {
                provider: record.provider,
                auth: AuthData::from_single(&record.api_key),
                models: record.models,
            },
        );
    }
    Ok(Some(restore))
}

/// Persist the consent checkbox for the stored connection. A no-op
/// when nothing is stored, or when this window has no hosted
/// connection for the stored provider.
#[tauri::command]
pub fn ai_set_hosted_consent(window: WebviewWindow, allow_hosted: bool) -> Result<(), String> {
    update_stored_connection(&window, |record| record.allow_hosted = allow_hosted);
    Ok(())
}

/// Persist the selected model for the stored connection (`None`
/// clears it). A model must be a supported text model for the
/// provider and one of the models this window connected with; anything
/// else is ignored so a stale selection can never be stored.
#[tauri::command]
pub fn ai_set_hosted_model(window: WebviewWindow, model: Option<String>) -> Result<(), String> {
    update_stored_connection(&window, |record| match model {
        None => record.model = None,
        Some(model) => {
            let valid = record.provider.is_text_model(&model)
                && window_chats()
                    .lock()
                    .ok()
                    .and_then(|windows| windows.hosted.get(window.label()).cloned())
                    .is_some_and(|connection| {
                        connection.provider == record.provider && connection.models.iter().any(|name| name == &model)
                    });
            if valid {
                record.model = Some(model);
            }
        }
    });
    Ok(())
}

// ── Persisted hosted connection (2.0.18) ─────────────────────────────
// The hosted connection used to live only in window memory, so quitting
// the app dropped it and the key had to be re-pasted every launch. It
// is now stored as plain JSON in the app-data dir
// (`hosted-connection.json`, beside `mcp/`, `backups/` and
// `.window-state.json`). Smit chose this store on Dec 2, 2026: the
// keychain-only store (seq 465 R3 `plugin_secure_*`, service
// `net.smitpatel.helix.plugin-storage`) never landed a record on this
// build — the write failed silently and the connection was lost on
// every relaunch — so the file is the store. The key is a free-tier
// OpenRouter key with a $0 spending limit, and the file lives in the
// user's own private app-data dir; that trade-off is his call. The key
// never goes to localStorage, a log, or an error message, and the
// restore command returns provider, models, model and consent — never
// the key. Only this module ever reads the file.
//
// One record, not one per provider: the panel holds a single hosted
// connection at a time, and connecting to another provider overwrites
// it. Chat history stays session-only and is never persisted here.

/// The hosted-connection file in the app-data dir (see above).
const HOSTED_CONNECTION_FILE: &str = "hosted-connection.json";

/// The stored hosted connection, as serialized in `hosted-connection.json`.
#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
struct StoredHostedConnection {
    version: u32,
    provider: AiProvider,
    api_key: String,
    models: Vec<String>,
    model: Option<String>,
    allow_hosted: bool,
}

/// Serialize a stored connection. Pure, so the round-trip is testable
/// without touching disk.
fn encode_stored_connection(record: &StoredHostedConnection) -> String {
    serde_json::to_string(record).unwrap_or_default()
}

/// Parse and validate a stored connection. `None` for anything
/// malformed, stale, or no longer a supported free-only text model —
/// the caller discards such a record and falls back to the key form.
fn decode_stored_connection(raw: &str) -> Option<StoredHostedConnection> {
    let record: StoredHostedConnection = serde_json::from_str(raw).ok()?;
    if record.version != 1
        || record.api_key.is_empty()
        || record.api_key.len() > 4096
        || record.api_key.chars().any(char::is_whitespace)
        || record.provider == AiProvider::Ollama
        || record.models.is_empty()
        || !record.models.iter().all(|name| record.provider.is_text_model(name))
    {
        return None;
    }
    match &record.model {
        Some(model) if !record.provider.is_text_model(model) || !record.models.contains(model) => return None,
        _ => {}
    }
    Some(record)
}

/// Path of the hosted-connection file under an app-data dir.
fn hosted_connection_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join(HOSTED_CONNECTION_FILE)
}

/// Resolve the hosted-connection file path for this app. `None` when
/// the app-data dir cannot be resolved — callers treat that as "no
/// stored connection" (read) or a failed save (write).
fn stored_connection_path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|dir| hosted_connection_path(&dir))
}

/// Read the stored connection from disk. `None` when no file is stored
/// or it no longer validates. A malformed file is left in place (and
/// logged) so the failure stays diagnosable; the next connect
/// overwrites it. Never logs the file's contents — it holds the key.
fn read_stored_connection(app: &AppHandle) -> Option<StoredHostedConnection> {
    let path = stored_connection_path(app)?;
    read_stored_connection_from(&path)
}

/// Read + validate a stored connection from a file path. Pure over the
/// path, so the round-trip is testable without an app handle.
fn read_stored_connection_from(path: &Path) -> Option<StoredHostedConnection> {
    let raw = std::fs::read_to_string(path).ok()?;
    match decode_stored_connection(&raw) {
        Some(record) => Some(record),
        None => {
            eprintln!("ai hosted connection: stored file {path:?} is malformed; ignoring it");
            None
        }
    }
}

/// Write the stored connection to disk (atomic: temp file + rename, so
/// a kill mid-write never leaves a torn record). Best-effort: `false`
/// when the write failed, so callers can keep the in-memory connection
/// working — but the failure is logged, never swallowed silently.
fn save_stored_connection(app: &AppHandle, record: &StoredHostedConnection) -> bool {
    let Some(path) = stored_connection_path(app) else {
        eprintln!("ai hosted connection: could not resolve the app-data dir; connection not persisted");
        return false;
    };
    save_stored_connection_to(&path, record)
}

/// Write a stored connection to a file path. Pure over the path, so the
/// round-trip is testable without an app handle.
fn save_stored_connection_to(path: &Path, record: &StoredHostedConnection) -> bool {
    if let Some(parent) = path.parent() {
        if let Err(err) = std::fs::create_dir_all(parent) {
            eprintln!("ai hosted connection: could not create {}: {err}", parent.display());
            return false;
        }
    }
    let encoded = encode_stored_connection(record);
    match crate::write_atomically(path, encoded.as_bytes()) {
        Ok(()) => true,
        Err(err) => {
            eprintln!("ai hosted connection: could not write {path:?}: {err}");
            false
        }
    }
}

/// Delete the stored connection file. Best-effort.
fn delete_stored_connection(app: &AppHandle) {
    if let Some(path) = stored_connection_path(app) {
        delete_stored_connection_file(&path);
    }
}

/// Delete a stored-connection file. Best-effort.
fn delete_stored_connection_file(path: &Path) {
    let _ = std::fs::remove_file(path);
}

/// Apply a mutation to the stored record, if one is stored. The
/// mutation runs only when this window holds a hosted connection for
/// the stored provider, so a stale window can never rewrite a record
/// that belongs to a newer connect.
fn update_stored_connection(window: &WebviewWindow, mutate: impl FnOnce(&mut StoredHostedConnection)) {
    let Some(mut record) = read_stored_connection(window.app_handle()) else { return };
    let matches = window_chats().lock().map(|windows| {
        windows
            .hosted
            .get(window.label())
            .is_some_and(|connection| connection.provider == record.provider)
    });
    if !matches.unwrap_or(false) {
        return;
    }
    mutate(&mut record);
    save_stored_connection(window.app_handle(), &record);
}

/// What `GET /api/version` + `GET /api/status` report. `cloud_disabled`
/// is false when the field is missing — the frontend treats that as
/// unverifiable and blocks Send.
#[derive(Serialize, Clone)]
pub struct OllamaStatus {
    version: String,
    cloud_disabled: bool,
    cloud_source: String,
}

#[derive(Deserialize)]
struct VersionResponse {
    version: String,
}

#[derive(Deserialize)]
struct StatusResponse {
    cloud: Option<CloudStatus>,
}

#[derive(Deserialize)]
struct CloudStatus {
    disabled: Option<bool>,
    source: Option<String>,
}

#[derive(Deserialize)]
struct TagsResponse {
    models: Option<Vec<TagModel>>,
}

#[derive(Deserialize)]
struct TagModel {
    name: String,
}

#[derive(Deserialize)]
struct ShowResponse {
    capabilities: Option<Vec<String>>,
}

#[derive(Serialize)]
pub struct AiChatChunk {
    content: Option<String>,
    done: bool,
    error: Option<String>,
    cancelled: bool,
}

fn unreachable() -> String {
    "Ollama is not reachable on this computer (is it installed and running?)".to_string()
}

fn cloud_not_disabled() -> String {
    "Ollama's cloud features are on, so this chat stays blocked".to_string()
}

async fn fetch_status() -> Result<OllamaStatus, String> {
    let client = http_client(false)?;
    let version = client
        .get(format!("{OLLAMA_BASE}/api/version"))
        .send()
        .await
        .map_err(|_| unreachable())?
        .error_for_status()
        .map_err(|_| unreachable())?
        .json::<VersionResponse>()
        .await
        .map_err(|_| "Ollama returned an unreadable version".to_string())?;
    let status = client
        .get(format!("{OLLAMA_BASE}/api/status"))
        .send()
        .await
        .map_err(|_| unreachable())?
        .error_for_status()
        .map_err(|_| "Ollama returned no cloud status".to_string())?
        .json::<StatusResponse>()
        .await
        .map_err(|_| "Ollama returned an unreadable cloud status".to_string())?;
    Ok(OllamaStatus {
        version: version.version,
        cloud_disabled: status.cloud.as_ref().and_then(|c| c.disabled).unwrap_or(false),
        cloud_source: status.cloud.and_then(|c| c.source).unwrap_or_default(),
    })
}

/// `GET /api/version` + `GET /api/status`, as one call: the version the
/// frontend pins against, and whether the daemon reports its cloud
/// features disabled.
#[tauri::command]
pub async fn ai_status() -> Result<OllamaStatus, String> {
    fetch_status().await
}

/// `GET /api/tags`: the locally installed models, as `name:tag` strings.
/// Cloud-backed entries are among them — the frontend filters them out.
#[tauri::command]
pub async fn ai_list_models() -> Result<Vec<String>, String> {
    let client = http_client(false)?;
    let tags = client
        .get(format!("{OLLAMA_BASE}/api/tags"))
        .send()
        .await
        .map_err(|_| unreachable())?
        .error_for_status()
        .map_err(|_| unreachable())?
        .json::<TagsResponse>()
        .await
        .map_err(|_| "Ollama returned an unreadable model list".to_string())?;
    Ok(tags.models.unwrap_or_default().into_iter().map(|m| m.name).collect())
}

/// `POST /api/show`: the model's capabilities (`completion`, `tools`,
/// `vision`, …). The frontend keeps only chat-capable ones.
#[tauri::command]
pub async fn ai_model_capabilities(model: String) -> Result<Vec<String>, String> {
    let client = http_client(false)?;
    let shown = client
        .post(format!("{OLLAMA_BASE}/api/show"))
        .json(&serde_json::json!({ "model": model }))
        .send()
        .await
        .map_err(|_| unreachable())?
        .error_for_status()
        .map_err(|_| "Ollama has no such model".to_string())?
        .json::<ShowResponse>()
        .await
        .map_err(|_| "Ollama returned unreadable model details".to_string())?;
    Ok(shown.capabilities.unwrap_or_default())
}

#[tauri::command]
pub async fn ai_chat_start(
    window: WebviewWindow,
    provider: AiProvider,
    request_id: String,
    model: String,
    messages: Vec<ChatMessage>,
    allow_hosted: bool,
    on_event: Channel<AiChatChunk>,
) -> Result<(), String> {
    validate_chat(provider, &model, &messages)?;
    let label = window.label().to_string();
    let cancel = CancellationToken::new();
    let auth = {
        let mut windows = window_chats().lock().map_err(|_| "Chat unavailable.".to_string())?;
        if window.app_handle().get_webview_window(&label).is_none() {
            return Err("The project window closed.".into());
        }
        if windows.active.contains_key(&label) {
            return Err("Stop the current reply before sending another message.".into());
        }
        let auth = if provider == AiProvider::Ollama {
            AuthData::None
        } else {
            windows.hosted_auth(&label, provider, &model, allow_hosted)?
        };
        windows.active.insert(label.clone(), ActiveChat { request_id: request_id.clone(), cancel: cancel.clone() });
        auth
    };
    let client = ai_client(true);
    tauri::async_runtime::spawn(async move {
        let outcome = tokio::select! {
            biased;
            _ = cancel.cancelled() => None,
            result = stream_chat(client, provider, model, auth, messages, &on_event) => Some(result),
        };
        if let Ok(mut windows) = window_chats().lock() {
            if windows.active.get(&label).is_some_and(|active| active.request_id == request_id) {
                windows.active.remove(&label);
            }
        }
        let cancelled = outcome.is_none();
        let _ =
            on_event.send(AiChatChunk { content: None, done: true, error: outcome.and_then(Result::err), cancelled });
    });
    Ok(())
}

async fn stream_chat(
    client: Result<Client, String>,
    provider: AiProvider,
    model: String,
    auth: AuthData,
    messages: Vec<ChatMessage>,
    channel: &Channel<AiChatChunk>,
) -> Result<(), String> {
    let client = client?;
    if provider == AiProvider::Ollama {
        let status = fetch_status().await?;
        if !supported_ollama_version(&status.version) {
            return Err("Update Ollama to 0.35.1 or newer.".into());
        }
        if !status.cloud_disabled {
            return Err(cloud_not_disabled());
        }
        if !ai_list_models().await?.contains(&model)
            || !ai_model_capabilities(model.clone()).await?.iter().any(|c| c == "completion")
        {
            return Err("Choose an installed Ollama chat model.".into());
        }
    }
    let request = chat_request(messages);
    let options = ChatOptions::default().with_max_tokens(4096);
    let mut stream = client
        .exec_chat_stream(
            service_target(provider, model, auth),
            request,
            (provider != AiProvider::Ollama).then_some(&options),
        )
        .await
        .map_err(|err| {
            stream_error_message(&err, "The provider could not start the reply. Check model access, billing, and connectivity.")
        })?
        .stream;

    while let Some(event) = stream.next().await {
        match event {
            Ok(ChatStreamEvent::Chunk(StreamChunk { content })) if !content.is_empty() => {
                channel
                    .send(AiChatChunk { content: Some(content), done: false, error: None, cancelled: false })
                    .map_err(|_| "The chat window closed.".to_string())?;
            }
            Ok(ChatStreamEvent::End(_)) => return Ok(()),
            Err(err) => return Err(stream_error_message(&err, "The provider interrupted the reply.")),
            _ => {}
        }
    }
    Err("The provider closed the reply early.".into())
}

#[tauri::command]
pub fn ai_chat_stop(window: WebviewWindow, request_id: String) {
    if let Ok(mut windows) = window_chats().lock() {
        if windows.active.get(window.label()).is_some_and(|active| active.request_id == request_id) {
            if let Some(active) = windows.active.remove(window.label()) {
                active.cancel.cancel();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hosted_credentials_are_window_and_provider_scoped_and_require_consent() {
        let mut windows = WindowChats::default();
        windows.hosted.insert(
            "project-1".into(),
            HostedConnection {
                provider: AiProvider::OpenAi,
                auth: AuthData::from_single("test-only"),
                models: vec!["gpt-test".into()],
            },
        );
        assert!(windows.hosted_auth("project-1", AiProvider::OpenAi, "gpt-test", true).is_ok());
        assert!(windows.hosted_auth("project-1", AiProvider::OpenAi, "gpt-test", false).is_err());
        assert!(windows.hosted_auth("project-2", AiProvider::OpenAi, "gpt-test", true).is_err());
        assert!(windows.hosted_auth("project-1", AiProvider::OpenAi, "gpt-other", true).is_err());
        assert!(windows.hosted_auth("project-1", AiProvider::Anthropic, "gpt-test", true).is_err());
        windows.hosted.remove("project-1");
        assert!(windows.hosted_auth("project-1", AiProvider::OpenAi, "gpt-test", true).is_err());
    }

    fn stored_openrouter() -> StoredHostedConnection {
        StoredHostedConnection {
            version: 1,
            provider: AiProvider::OpenRouter,
            api_key: "test-only-key".into(),
            models: vec!["openrouter/free".into(), "vendor/model:free".into()],
            model: Some("openrouter/free".into()),
            allow_hosted: true,
        }
    }

    #[test]
    fn stored_connection_round_trips_through_the_file_format() {
        let record = stored_openrouter();
        let decoded = decode_stored_connection(&encode_stored_connection(&record)).expect("round-trip decodes");
        assert_eq!(decoded, record);
        // The encoded form carries the key (it is what the file
        // holds) — but nothing else in this module ever surfaces it.
        assert!(encode_stored_connection(&record).contains("test-only-key"));
    }

    /// A scratch app-data dir for the file-store tests. Unique per
    /// test (pid + name) so parallel `cargo test` workers never share
    /// one; removed at the end of each test.
    fn temp_hosted_connection_path(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("titer-ai-hosted-{}-{}", std::process::id(), name));
        let _ = std::fs::remove_dir_all(&dir);
        hosted_connection_path(&dir)
    }

    #[test]
    fn stored_connection_persists_to_a_file_and_restores() {
        // The pin for the Dec 2 persistence failure: the keychain-only
        // store never landed a record, so the connection was lost on
        // every relaunch. The file store must round-trip — write at
        // connect, read at restore — and the file must exist and parse.
        let path = temp_hosted_connection_path("round-trip");
        let record = stored_openrouter();
        assert!(save_stored_connection_to(&path, &record));
        assert!(path.exists(), "the file must exist after save");
        let parsed: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(&path).expect("file reads")).expect("file parses");
        assert_eq!(parsed["provider"], "openrouter");
        assert_eq!(parsed["model"], "openrouter/free");
        assert!(parsed["allow_hosted"].as_bool().unwrap());
        let restored = read_stored_connection_from(&path).expect("read restores the record");
        assert_eq!(restored, record);
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn stored_connection_file_is_ignored_when_malformed() {
        // A malformed file never restores — but it is left in place
        // (and logged) so the failure stays diagnosable instead of
        // silently deleting the evidence; the next connect overwrites it.
        let path = temp_hosted_connection_path("malformed");
        let parent = path.parent().unwrap().to_path_buf();
        std::fs::create_dir_all(&parent).expect("scratch dir");
        std::fs::write(&path, "{not json").expect("scratch file");
        assert!(read_stored_connection_from(&path).is_none());
        assert!(path.exists(), "a malformed file is left in place");
        let _ = std::fs::remove_dir_all(&parent);
    }

    #[test]
    fn stored_connection_file_delete_removes_it() {
        // Disconnect forgets the connection: the file goes away and a
        // later read finds nothing, so a relaunch shows the key form.
        let path = temp_hosted_connection_path("delete");
        assert!(save_stored_connection_to(&path, &stored_openrouter()));
        assert!(path.exists());
        delete_stored_connection_file(&path);
        assert!(!path.exists());
        assert!(read_stored_connection_from(&path).is_none());
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn disconnect_forgets_the_stored_record_only_for_the_window_holding_it() {
        // The stored record is single-provider (last connect wins): a
        // disconnect ends the stored connection only when the
        // disconnecting window holds that provider. Ending another
        // provider — or disconnecting with nothing stored — leaves the
        // other window's live connection persisted.
        assert!(disconnect_forgets_stored(Some(AiProvider::OpenRouter), AiProvider::OpenRouter));
        assert!(!disconnect_forgets_stored(Some(AiProvider::Anthropic), AiProvider::OpenRouter));
        assert!(!disconnect_forgets_stored(Some(AiProvider::OpenAi), AiProvider::OpenRouter));
        assert!(!disconnect_forgets_stored(None, AiProvider::OpenRouter));
    }

    #[test]
    fn stored_connection_is_discarded_when_it_no_longer_validates() {
        // A stored model that is no longer a supported free-only text
        // model (paid OpenRouter model) discards the whole record.
        let mut paid = stored_openrouter();
        paid.model = Some("vendor/model".into());
        paid.models = vec!["vendor/model".into()];
        assert!(decode_stored_connection(&encode_stored_connection(&paid)).is_none());

        // A model outside the stored model list is stale, not valid.
        let mut stale = stored_openrouter();
        stale.model = Some("other/model:free".into());
        assert!(decode_stored_connection(&encode_stored_connection(&stale)).is_none());

        // Ollama is never a hosted connection; a blank or whitespace
        // key, an empty model list, a wrong version, and malformed
        // JSON are all discarded the same way.
        let mut local = stored_openrouter();
        local.provider = AiProvider::Ollama;
        assert!(decode_stored_connection(&encode_stored_connection(&local)).is_none());
        let mut blank_key = stored_openrouter();
        blank_key.api_key = "has space".into();
        assert!(decode_stored_connection(&encode_stored_connection(&blank_key)).is_none());
        let mut no_models = stored_openrouter();
        no_models.models = vec![];
        no_models.model = None;
        assert!(decode_stored_connection(&encode_stored_connection(&no_models)).is_none());
        let mut versioned = stored_openrouter();
        versioned.version = 2;
        assert!(decode_stored_connection(&encode_stored_connection(&versioned)).is_none());
        assert!(decode_stored_connection("{not json").is_none());
        assert!(decode_stored_connection("").is_none());

        // Consent and the model survive the round-trip when valid.
        let mut no_consent = stored_openrouter();
        no_consent.allow_hosted = false;
        no_consent.model = None;
        let decoded = decode_stored_connection(&encode_stored_connection(&no_consent)).expect("valid record");
        assert!(!decoded.allow_hosted);
        assert_eq!(decoded.model, None);
    }
}
