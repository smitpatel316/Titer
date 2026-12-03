// Native IPC and session ownership for the project-window AI sidebar.
use crate::ai_provider::{
    ai_client, chat_request, http_client, list_hosted_models, provider_error_message, service_target,
    supported_ollama_version, validate_chat, validate_custom_endpoint, validate_openrouter_key, AiProvider, ChatMessage,
    OLLAMA_BASE,
};
use futures_util::StreamExt;
use genai::{
    chat::{ChatOptions, ChatStreamEvent, StreamChunk},
    resolver::{AuthData, Endpoint},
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
    /// The base URL the key was verified against. For named providers
    /// the baked-in address; for the generic provider the validated
    /// user URL. The connection is keyed by (provider, endpoint): a
    /// chat must present the same endpoint it connected with.
    endpoint: Endpoint,
    auth: AuthData,
    models: Vec<String>,
}

#[derive(Serialize)]
pub struct HostedConnect {
    models: Vec<String>,
    endpoint: Option<String>,
    model: Option<String>,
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
        endpoint: &Endpoint,
    ) -> Result<AuthData, String> {
        if !allow_hosted {
            return Err("Allow this chat to send messages to the selected provider first.".into());
        }
        self.hosted
            .get(label)
            .filter(|connection| {
                connection.provider == provider
                    && connection.endpoint.base_url() == endpoint.base_url()
                    && connection.models.iter().any(|name| name == model)
            })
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
    endpoint: Option<String>,
    model: Option<String>,
) -> Result<HostedConnect, String> {
    let key = api_key.trim();
    if provider == AiProvider::Ollama || key.is_empty() || key.len() > 4096 || key.chars().any(char::is_whitespace) {
        return Err("Enter a valid provider API key.".into());
    }
    // The generic provider's URL is validated here, before any request
    // goes to it; named providers always use their baked-in address.
    let custom_endpoint = match endpoint {
        Some(raw) => Some(validate_custom_endpoint(&raw)?),
        None => None,
    };
    let resolved = provider.resolve_endpoint(custom_endpoint)?;
    if let Some(model) = model.as_deref() {
        if provider != AiProvider::Custom || !provider.is_text_model(model) {
            return Err("Enter a valid text model ID for this endpoint.".into());
        }
    }
    if provider == AiProvider::OpenRouter {
        validate_openrouter_key(resolved.base_url(), key).await?;
    }
    let auth = AuthData::from_single(key);
    let models = list_hosted_models(&ai_client(false)?, provider, resolved.clone(), auth.clone()).await?;
    if model.as_ref().is_some_and(|model| !models.contains(model)) {
        return Err("The endpoint did not list that model. Check the model ID or leave it blank to list every model.".into());
    }
    let model = model.or_else(|| {
        const DEFAULT_OPENROUTER_MODEL: &str = "nvidia/nemotron-3-ultra-550b-a55b:free";
        (provider == AiProvider::OpenRouter && models.iter().any(|id| id == DEFAULT_OPENROUTER_MODEL))
            .then(|| DEFAULT_OPENROUTER_MODEL.to_string())
    });
    let endpoint = endpoint_for_frontend(provider, &resolved);
    let mut windows = window_chats().lock().map_err(|_| "Could not save the connection.".to_string())?;
    if window.app_handle().get_webview_window(window.label()).is_none() {
        return Err("The project window closed.".into());
    }
    windows.hosted.insert(
        window.label().to_string(),
        HostedConnection { provider, endpoint: resolved, auth, models: models.clone() },
    );
    save_stored_connection(window.app_handle(), &StoredHostedConnection {
        version: 1,
        provider,
        api_key: key.to_string(),
        endpoint: endpoint.clone(),
        models: models.clone(),
        model: model.clone(),
        allow_hosted: false,
    });
    Ok(HostedConnect { models, endpoint, model })
}

fn endpoint_for_frontend(provider: AiProvider, endpoint: &Endpoint) -> Option<String> {
    (provider == AiProvider::Custom).then(|| endpoint.base_url().to_string())
}

#[tauri::command]
pub fn ai_disconnect_hosted(window: WebviewWindow, provider: AiProvider) {
    if let Ok(mut windows) = window_chats().lock() {
        if windows.hosted.get(window.label()).is_some_and(|connection| connection.provider == provider) {
            if let Some(connection) = windows.hosted.remove(window.label()) {
                if read_stored_connection(window.app_handle()).is_some_and(|record| record_matches_connection(&record, &connection)) {
                    delete_stored_connection(window.app_handle());
                }
            }
        }
    }
}

#[derive(Serialize)]
pub struct HostedRestore {
    provider: AiProvider,
    models: Vec<String>,
    endpoint: Option<String>,
    model: Option<String>,
    allow_hosted: bool,
}

#[tauri::command]
pub fn ai_restore_hosted(window: WebviewWindow) -> Result<Option<HostedRestore>, String> {
    let mut windows = window_chats().lock().map_err(|_| "Could not restore the connection.".to_string())?;
    if windows.hosted.contains_key(window.label()) {
        return Ok(None);
    }
    let Some(record) = read_stored_connection(window.app_handle()) else { return Ok(None) };
    if window.app_handle().get_webview_window(window.label()).is_none() {
        return Err("The project window closed.".into());
    }
    let endpoint = record.resolved_endpoint()?;
    let restore = HostedRestore {
        provider: record.provider,
        models: record.models.clone(),
        endpoint: record.endpoint,
        model: record.model,
        allow_hosted: record.allow_hosted,
    };
    windows.hosted.insert(
        window.label().to_string(),
        HostedConnection {
            provider: record.provider,
            endpoint,
            auth: AuthData::from_single(record.api_key),
            models: record.models,
        },
    );
    Ok(Some(restore))
}

#[tauri::command]
pub fn ai_set_hosted_consent(window: WebviewWindow, allow_hosted: bool) {
    update_stored_connection(&window, |record| record.allow_hosted = allow_hosted);
}

#[tauri::command]
pub fn ai_set_hosted_model(window: WebviewWindow, model: Option<String>) {
    update_stored_connection(&window, |record| {
        if model.as_ref().is_none_or(|model| record.models.contains(model)) {
            record.model = model;
        }
    });
}

// One hosted connection per installation, persisted in application data.
const HOSTED_CONNECTION_FILE: &str = "hosted-connection.json";

#[derive(Serialize, Deserialize, PartialEq)]
struct StoredHostedConnection {
    version: u32,
    provider: AiProvider,
    api_key: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    endpoint: Option<String>,
    models: Vec<String>,
    model: Option<String>,
    allow_hosted: bool,
}

impl StoredHostedConnection {
    fn resolved_endpoint(&self) -> Result<Endpoint, String> {
        self.provider.resolve_endpoint(self.endpoint.as_deref().map(validate_custom_endpoint).transpose()?)
    }
}

fn decode_stored_connection(raw: &str) -> Option<StoredHostedConnection> {
    let record: StoredHostedConnection = serde_json::from_str(raw).ok()?;
    let endpoint = record.resolved_endpoint().ok()?;
    if record.version != 1
        || record.provider == AiProvider::Ollama
        || record.api_key.is_empty()
        || record.api_key.len() > 4096
        || record.api_key.chars().any(char::is_whitespace)
        || record.endpoint != endpoint_for_frontend(record.provider, &endpoint)
        || record.models.is_empty()
        || !record.models.iter().all(|model| record.provider.is_text_model(model))
        || record.model.as_ref().is_some_and(|model| !record.models.contains(model))
    {
        return None;
    }
    Some(record)
}

fn encode_stored_connection(record: &StoredHostedConnection) -> String {
    serde_json::to_string(record).unwrap_or_default()
}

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
    match write_private_record(path, encoded.as_bytes()) {
        Ok(()) => true,
        Err(err) => {
            eprintln!("ai hosted connection: could not write {path:?}: {err}");
            false
        }
    }
}

fn write_private_record(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    #[cfg(unix)]
    use std::os::unix::fs::OpenOptionsExt;

    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    let temporary = path.with_extension(format!("{}-{stamp}.tmp", std::process::id()));
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    options.mode(0o600);
    let mut file = options.open(&temporary)?;
    let result = file.write_all(bytes).and_then(|()| file.sync_all());
    drop(file);
    let result = result.and_then(|()| std::fs::rename(&temporary, path));
    if result.is_err() {
        let _ = std::fs::remove_file(&temporary);
    }
    result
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

fn record_matches_connection(record: &StoredHostedConnection, connection: &HostedConnection) -> bool {
    record.provider == connection.provider
        && record.endpoint == endpoint_for_frontend(connection.provider, &connection.endpoint)
        && connection.auth.single_key_value().is_ok_and(|key| key == record.api_key)
}

fn update_stored_connection(window: &WebviewWindow, mutate: impl FnOnce(&mut StoredHostedConnection)) {
    let Ok(windows) = window_chats().lock() else { return };
    let Some(connection) = windows.hosted.get(window.label()) else { return };
    let Some(mut record) = read_stored_connection(window.app_handle()) else { return };
    if record_matches_connection(&record, connection) {
        mutate(&mut record);
        save_stored_connection(window.app_handle(), &record);
    }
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
    endpoint: Option<String>,
    on_event: Channel<AiChatChunk>,
) -> Result<(), String> {
    validate_chat(provider, &model, &messages)?;
    let custom_endpoint = match endpoint {
        Some(raw) => Some(validate_custom_endpoint(&raw)?),
        None => None,
    };
    let resolved = provider.resolve_endpoint(custom_endpoint)?;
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
            windows.hosted_auth(&label, provider, &model, allow_hosted, &resolved)?
        };
        windows.active.insert(label.clone(), ActiveChat { request_id: request_id.clone(), cancel: cancel.clone() });
        auth
    };
    let client = ai_client(true);
    tauri::async_runtime::spawn(async move {
        let outcome = tokio::select! {
            biased;
            _ = cancel.cancelled() => None,
            result = stream_chat(client, provider, model, auth, resolved, messages, &on_event) => Some(result),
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
    endpoint: Endpoint,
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
            service_target(provider, model, auth, endpoint),
            request,
            (provider != AiProvider::Ollama).then_some(&options),
        )
        .await
        .map_err(|err| provider_error_message(
            &err,
            "The provider could not start the reply. Check model access, billing, and connectivity.",
        ))?
        .stream;

    while let Some(event) = stream.next().await {
        match event {
            Ok(ChatStreamEvent::Chunk(StreamChunk { content })) if !content.is_empty() => {
                channel
                    .send(AiChatChunk { content: Some(content), done: false, error: None, cancelled: false })
                    .map_err(|_| "The chat window closed.".to_string())?;
            }
            Ok(ChatStreamEvent::End(_)) => return Ok(()),
            Err(err) => return Err(provider_error_message(&err, "The provider interrupted the reply.")),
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
        let openai_endpoint = Endpoint::from_static("https://api.openai.com/v1/");
        let other_endpoint = Endpoint::from_static("https://api.example.com/v1/");
        let mut windows = WindowChats::default();
        windows.hosted.insert(
            "project-1".into(),
            HostedConnection {
                provider: AiProvider::OpenAi,
                endpoint: openai_endpoint.clone(),
                auth: AuthData::from_single("test-only"),
                models: vec!["gpt-test".into()],
            },
        );
        assert!(windows
            .hosted_auth("project-1", AiProvider::OpenAi, "gpt-test", true, &openai_endpoint)
            .is_ok());
        assert!(windows
            .hosted_auth("project-1", AiProvider::OpenAi, "gpt-test", false, &openai_endpoint)
            .is_err());
        assert!(windows
            .hosted_auth("project-2", AiProvider::OpenAi, "gpt-test", true, &openai_endpoint)
            .is_err());
        assert!(windows
            .hosted_auth("project-1", AiProvider::OpenAi, "gpt-other", true, &openai_endpoint)
            .is_err());
        assert!(windows
            .hosted_auth("project-1", AiProvider::Anthropic, "gpt-test", true, &openai_endpoint)
            .is_err());
        // Same provider and model, different endpoint: not the same
        // connection — a chat must present the endpoint it connected with.
        assert!(windows
            .hosted_auth("project-1", AiProvider::OpenAi, "gpt-test", true, &other_endpoint)
            .is_err());
        windows.hosted.remove("project-1");
        assert!(windows
            .hosted_auth("project-1", AiProvider::OpenAi, "gpt-test", true, &openai_endpoint)
            .is_err());
    }

    fn stored_openrouter() -> StoredHostedConnection {
        StoredHostedConnection {
            version: 1,
            provider: AiProvider::OpenRouter,
            api_key: "test-only-key".into(),
            endpoint: None,
            models: vec!["openrouter/free".into(), "vendor/model:free".into()],
            model: Some("openrouter/free".into()),
            allow_hosted: true,
        }
    }

    #[test]
    fn stored_connection_round_trips_through_the_file_format() {
        let record = stored_openrouter();
        let decoded = decode_stored_connection(&encode_stored_connection(&record)).expect("round-trip decodes");
        assert!(decoded == record);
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
        assert!(restored == record);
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
    fn stored_connection_is_discarded_when_it_no_longer_validates() {
        // Paid OpenRouter text models survive a relaunch.
        let mut paid = stored_openrouter();
        paid.model = Some("vendor/model".into());
        paid.models = vec!["vendor/model".into()];
        assert!(decode_stored_connection(&encode_stored_connection(&paid)).is_some());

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
