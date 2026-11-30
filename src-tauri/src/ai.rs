// Local-only Ollama adapter (Plane seq 462): the native half of the
// read-only AI Chat panel. The webview cannot reach Ollama directly — the
// CSP has no localhost entry — so the shell makes the calls on its behalf.
//
// The adapter is deliberately tiny and fixed:
// - base URL is `http://127.0.0.1:11434` only — no custom URLs, no
//   accounts, no API keys, no cloud fallback;
// - redirects and HTTP proxies are disabled on the client, so a request
//   can never be rerouted to a remote host;
// - the frontend gates every chat payload on `GET /api/status` returning
//   `cloud.disabled: true` (see src/lib/ollama.ts); this module only
//   reports the raw status, it never decides policy.
//
// Errors are generic strings only: they never echo request or response
// bodies, so conversation contents can never leak into a log through
// them.

use futures_util::StreamExt;
use reqwest::{redirect::Policy, Client};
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

/// One client per call: cheap to build, and each call gets the same
/// no-proxy / no-redirect posture. Chat streams get no total timeout
/// (a reply can take minutes); the one-shot calls get 10 s.
fn client(streaming: bool) -> Result<Client, String> {
    let mut builder = Client::builder()
        .no_proxy()
        .redirect(Policy::none())
        .connect_timeout(Duration::from_secs(5));
    if !streaming {
        builder = builder.timeout(Duration::from_secs(10));
    }
    builder.build().map_err(|_| "failed to build the local Ollama client".to_string())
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

/// One chat message, as Ollama's `/api/chat` takes it.
#[derive(Serialize, Deserialize, Clone)]
pub struct ChatMessage {
    role: String,
    content: String,
}

/// One NDJSON line from `/api/chat` (streaming).
#[derive(Deserialize)]
struct ChatLine {
    message: Option<ChatLineMessage>,
    done: Option<bool>,
    #[allow(dead_code)]
    done_reason: Option<String>,
    error: Option<String>,
}

#[derive(Deserialize)]
struct ChatLineMessage {
    content: Option<String>,
}

/// A streaming chunk forwarded to the frontend as an `ollama-chat-chunk`
/// event. `done` ends the reply; `error` carries a generic failure only.
#[derive(Serialize, Clone)]
pub struct OllamaChatChunk {
    request_id: String,
    content: Option<String>,
    done: bool,
    error: Option<String>,
    cancelled: bool,
}

/// In-flight chat streams, by request id, so `ollama_chat_stop` can
/// cancel one without touching the others. A process-wide registry (not
/// managed state): the spawned stream task removes its own entry when
/// it ends, so the map never grows past the live streams.
static CHATS: std::sync::OnceLock<Mutex<HashMap<String, Arc<AtomicBool>>>> = std::sync::OnceLock::new();

fn chats() -> &'static Mutex<HashMap<String, Arc<AtomicBool>>> {
    CHATS.get_or_init(Default::default)
}

fn unreachable() -> String {
    "Ollama is not reachable on this computer (is it installed and running?)".to_string()
}

/// `GET /api/version` + `GET /api/status`, as one call: the version the
/// frontend pins against, and whether the daemon reports its cloud
/// features disabled.
#[tauri::command]
pub async fn ollama_status() -> Result<OllamaStatus, String> {
    let client = client(false)?;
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

/// `GET /api/tags`: the locally installed models, as `name:tag` strings.
/// Cloud-backed entries are among them — the frontend filters them out.
#[tauri::command]
pub async fn ollama_tags() -> Result<Vec<String>, String> {
    let client = client(false)?;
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
pub async fn ollama_show(model: String) -> Result<Vec<String>, String> {
    let client = client(false)?;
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

/// Start a streaming chat: `POST /api/chat` with `stream: true`, one
/// NDJSON line at a time, forwarded as `ollama-chat-chunk` events for
/// this `request_id`. Returns once the stream is launched; the reply
/// arrives through events. `ollama_chat_stop` cancels it mid-stream.
#[tauri::command]
pub async fn ollama_chat_start(
    app: AppHandle,
    request_id: String,
    model: String,
    messages: Vec<ChatMessage>,
) -> Result<(), String> {
    let client = client(true)?;
    let response = client
        .post(format!("{OLLAMA_BASE}/api/chat"))
        .json(&serde_json::json!({ "model": model, "messages": messages, "stream": true }))
        .send()
        .await
        .map_err(|_| unreachable())?;
    let response = response.error_for_status().map_err(|_| "Ollama refused the chat request".to_string())?;
    let cancel = Arc::new(AtomicBool::new(false));
    chats().lock().map_err(|_| "chat registry is unavailable".to_string())?.insert(request_id.clone(), cancel.clone());
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let emit = |chunk: OllamaChatChunk| {
            let _ = app.emit("ollama-chat-chunk", chunk);
        };
        let mut stream = response.bytes_stream();
        let mut buffer = String::new();
        let finish = |error: Option<String>, cancelled: bool| {
            emit(OllamaChatChunk { request_id: request_id.clone(), content: None, done: true, error, cancelled });
        };
        loop {
            if cancel.load(Ordering::SeqCst) {
                finish(None, true);
                break;
            }
            match stream.next().await {
                Some(Ok(bytes)) => {
                    buffer.push_str(&String::from_utf8_lossy(&bytes));
                    let mut stop = false;
                    while let Some(pos) = buffer.find('\n') {
                        let line: String = buffer.drain(..=pos).collect();
                        let line = line.trim();
                        if line.is_empty() {
                            continue;
                        }
                        match serde_json::from_str::<ChatLine>(line) {
                            Ok(parsed) => {
                                if let Some(err) = parsed.error {
                                    // Ollama's own error text can name a model
                                    // only — never conversation content — but
                                    // keep the surface generic anyway.
                                    let _ = err;
                                    finish(Some("Ollama reported an error for this chat".to_string()), false);
                                    stop = true;
                                    break;
                                }
                                if let Some(content) = parsed.message.and_then(|m| m.content) {
                                    if !content.is_empty() {
                                        emit(OllamaChatChunk {
                                            request_id: request_id.clone(),
                                            content: Some(content),
                                            done: false,
                                            error: None,
                                            cancelled: false,
                                        });
                                    }
                                }
                                if parsed.done.unwrap_or(false) {
                                    finish(None, false);
                                    stop = true;
                                    break;
                                }
                            }
                            Err(_) => {
                                finish(Some("Ollama returned a malformed chat reply".to_string()), false);
                                stop = true;
                                break;
                            }
                        }
                    }
                    if stop {
                        break;
                    }
                }
                Some(Err(_)) => {
                    finish(Some("the connection to Ollama was lost".to_string()), false);
                    break;
                }
                None => {
                    // Stream ended without a `done` line: treat a leftover
                    // partial line as a truncated reply.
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
pub fn ollama_chat_stop(request_id: String) {
    if let Ok(guard) = chats().lock() {
        if let Some(flag) = guard.get(&request_id) {
            flag.store(true, Ordering::SeqCst);
        }
    }
}
