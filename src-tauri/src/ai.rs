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
    sync::{Mutex, OnceLock},
};
use tauri::{ipc::Channel, Manager, WebviewWindow};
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
    Ok(models)
}

#[tauri::command]
pub fn ai_disconnect_hosted(window: WebviewWindow, provider: AiProvider) {
    if let Ok(mut windows) = window_chats().lock() {
        if windows.hosted.get(window.label()).is_some_and(|connection| connection.provider == provider) {
            windows.hosted.remove(window.label());
        }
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
}
