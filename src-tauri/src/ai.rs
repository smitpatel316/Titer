// The AI provider layer (Plane seq 462): the native half of the
// read-only AI Chat panel. The webview cannot reach Ollama directly —
// the CSP has no localhost entry — so the shell makes the calls on its
// behalf.
//
// The chat itself runs through `genai` (MIT/Apache-2.0), one ergonomic
// API for 25+ providers — but Titer wires exactly ONE of them, the local
// Ollama adapter, and pins it down hard:
// - the client is built with a `ServiceTargetResolver` that rewrites
//   EVERY target to `AdapterKind::Ollama` at `http://127.0.0.1:11434`
//   — no matter what model string reaches the command, the client can
//   only talk to the loopback daemon; the `ollama_cloud` adapter and
//   every hosted provider are unreachable from this code path;
// - before any chat payload, `ai_chat_start` re-checks
//   `GET /api/status` and requires `cloud.disabled: true` (the
//   frontend gates on the same field; this is the enforcement point);
// - model listing (`/api/tags`) and capabilities (`/api/show`) stay raw
//   reqwest calls, because genai's listing does not expose exact
//   installed names or capabilities.
//
// Fixed boundaries, unchanged from the brief: no custom URLs, no
// accounts, no API keys, no cloud fallback, no default downloads.
// Redirects and HTTP proxies are disabled on the reqwest client, so a
// request can never be rerouted to a remote host.
//
// Errors are generic strings only: they never echo request or response
// bodies, so conversation contents can never leak into a log through
// them.

use futures_util::StreamExt;
use genai::adapter::AdapterKind;
use genai::chat::{ChatMessage as GenaiMessage, ChatRequest, ChatStreamEvent, StreamChunk};
use genai::resolver::{Endpoint, ServiceTargetResolver};
use genai::{Client, ModelIden, ServiceTarget};
use reqwest::{redirect::Policy, Client as HttpClient};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::Duration,
};
use tauri::{AppHandle, Emitter};

/// The loopback Ollama daemon. Fixed — never user-configurable.
const OLLAMA_BASE: &str = "http://127.0.0.1:11434";

/// The only provider wired in v1. Hosted providers stay unwired until
/// a separate brief, behind explicit egress consent.
const PROVIDER_OLLAMA_LOCAL: &str = "ollama-local";

fn check_provider(provider: &str) -> Result<(), String> {
    if provider == PROVIDER_OLLAMA_LOCAL {
        Ok(())
    } else {
        Err("unknown AI provider".to_string())
    }
}

/// One client per call: cheap to build, and each call gets the same
/// no-proxy / no-redirect posture. Chat streams get no total timeout
/// (a reply can take minutes); the one-shot calls get 10 s.
fn http_client(streaming: bool) -> Result<HttpClient, String> {
    let mut builder = HttpClient::builder()
        .no_proxy()
        .redirect(Policy::none())
        .connect_timeout(Duration::from_secs(5));
    if !streaming {
        builder = builder.timeout(Duration::from_secs(10));
    }
    builder.build().map_err(|_| "failed to build the local Ollama client".to_string())
}

/// A genai client that can only talk to the loopback Ollama daemon.
/// The resolver rewrites every service target — endpoint AND adapter —
/// so even a bare or namespaced model string can never route to
/// `ollama_cloud` or any hosted provider.
fn ollama_client() -> Result<Client, String> {
    let resolver = ServiceTargetResolver::from_resolver_fn(
        |target: ServiceTarget| -> Result<ServiceTarget, genai::resolver::Error> {
            let ServiceTarget { model, auth, .. } = target;
            Ok(ServiceTarget {
                endpoint: Endpoint::from_static("http://127.0.0.1:11434/"),
                auth,
                model: ModelIden::new(AdapterKind::Ollama, model.model_name),
            })
        },
    );
    Client::builder()
        .with_service_target_resolver(resolver)
        .build()
        .map_err(|_| "failed to build the local AI client".to_string())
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

/// One chat message, as the frontend sends it.
#[derive(Serialize, Deserialize, Clone)]
pub struct ChatMessage {
    role: String,
    content: String,
}

/// A streaming chunk forwarded to the frontend as an `ai-chat-chunk`
/// event. `done` ends the reply; `error` carries a generic failure only.
#[derive(Serialize, Clone)]
pub struct AiChatChunk {
    request_id: String,
    content: Option<String>,
    done: bool,
    error: Option<String>,
    cancelled: bool,
}

/// In-flight chat streams, by request id, so `ai_chat_stop` can cancel
/// one without touching the others. A process-wide registry (not
/// managed state): the spawned stream task removes its own entry when
/// it ends, so the map never grows past the live streams.
static CHATS: std::sync::OnceLock<Mutex<HashMap<String, Arc<AtomicBool>>>> = std::sync::OnceLock::new();

fn chats() -> &'static Mutex<HashMap<String, Arc<AtomicBool>>> {
    CHATS.get_or_init(Default::default)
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
pub async fn ai_status(provider: String) -> Result<OllamaStatus, String> {
    check_provider(&provider)?;
    fetch_status().await
}

/// `GET /api/tags`: the locally installed models, as `name:tag` strings.
/// Cloud-backed entries are among them — the frontend filters them out.
#[tauri::command]
pub async fn ai_list_models(provider: String) -> Result<Vec<String>, String> {
    check_provider(&provider)?;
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
pub async fn ai_model_capabilities(provider: String, model: String) -> Result<Vec<String>, String> {
    check_provider(&provider)?;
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

/// Start a streaming chat through genai's local Ollama adapter, one
/// `ChatStreamEvent::Chunk` at a time, forwarded as `ai-chat-chunk`
/// events for this `request_id`. Returns once the stream is launched;
/// the reply arrives through events. `ai_chat_stop` cancels it
/// mid-stream. The cloud-disabled gate is enforced here, in Rust,
/// before any payload is sent — never the frontend's word alone.
#[tauri::command]
pub async fn ai_chat_start(
    app: AppHandle,
    provider: String,
    request_id: String,
    model: String,
    messages: Vec<ChatMessage>,
) -> Result<(), String> {
    check_provider(&provider)?;
    let status = fetch_status().await?;
    if !status.cloud_disabled {
        return Err(cloud_not_disabled());
    }
    if messages.is_empty() {
        return Err("no messages to send".to_string());
    }
    let chat_req = ChatRequest::new(
        messages
            .iter()
            .map(|m| match m.role.as_str() {
                "system" => GenaiMessage::system(m.content.clone()),
                "assistant" => GenaiMessage::assistant(m.content.clone()),
                _ => GenaiMessage::user(m.content.clone()),
            })
            .collect(),
    );
    let client = ollama_client()?;
    // The `ollama::` namespace forces the local adapter; the resolver
    // above makes that belt-and-braces — it cannot route elsewhere.
    let namespaced = format!("ollama::{model}");
    let chat_res = client
        .exec_chat_stream(&namespaced, chat_req, None)
        .await
        .map_err(|_| "Ollama refused the chat request".to_string())?;
    let cancel = Arc::new(AtomicBool::new(false));
    chats().lock().map_err(|_| "chat registry is unavailable".to_string())?.insert(request_id.clone(), cancel.clone());
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let emit = |chunk: AiChatChunk| {
            let _ = app.emit("ai-chat-chunk", chunk);
        };
        let mut stream = chat_res.stream;
        let finish = |error: Option<String>, cancelled: bool| {
            emit(AiChatChunk { request_id: request_id.clone(), content: None, done: true, error, cancelled });
        };
        loop {
            if cancel.load(Ordering::SeqCst) {
                // Dropping the stream here aborts the underlying request.
                finish(None, true);
                break;
            }
            match stream.next().await {
                Some(Ok(ChatStreamEvent::Chunk(StreamChunk { content }))) => {
                    if !content.is_empty() {
                        emit(AiChatChunk {
                            request_id: request_id.clone(),
                            content: Some(content),
                            done: false,
                            error: None,
                            cancelled: false,
                        });
                    }
                }
                Some(Ok(ChatStreamEvent::End(_))) => {
                    finish(None, false);
                    break;
                }
                Some(Ok(_)) => {
                    // Start, reasoning/thought-signature/tool chunks and
                    // heartbeats carry no user-facing text in v1.
                }
                Some(Err(_)) => {
                    finish(Some("Ollama reported an error for this chat".to_string()), false);
                    break;
                }
                None => {
                    finish(Some("Ollama closed the chat stream early".to_string()), false);
                    break;
                }
            }
        }
        if let Ok(mut guard) = chats().lock() {
            guard.remove(&request_id);
        }
    });
    Ok(())
}

/// Cancel an in-flight chat stream. A no-op when the request already
/// finished or never existed.
#[tauri::command]
pub fn ai_chat_stop(request_id: String) {
    if let Ok(guard) = chats().lock() {
        if let Some(flag) = guard.get(&request_id) {
            flag.store(true, Ordering::SeqCst);
        }
    }
}
