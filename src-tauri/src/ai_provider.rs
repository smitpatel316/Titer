// Provider routes and GenAI requests, shared by the window transport and
// synthetic HTTP protocol tests.
use genai::{
    adapter::AdapterKind,
    chat::{ChatMessage as GenaiMessage, ChatRequest},
    resolver::{AuthData, Endpoint},
    Client, ModelIden, ServiceTarget,
};
use reqwest_ai::{redirect::Policy, Client as HttpClient};
use serde::{Deserialize, Serialize};
use std::time::Duration;

pub(crate) const OLLAMA_BASE: &str = "http://127.0.0.1:11434";
const MAX_CHAT_BYTES: usize = 128 * 1024;

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub enum AiProvider {
    #[serde(rename = "ollama-local")]
    Ollama,
    #[serde(rename = "openai")]
    OpenAi,
    #[serde(rename = "anthropic")]
    Anthropic,
    #[serde(rename = "gemini")]
    Gemini,
    #[serde(rename = "openrouter")]
    OpenRouter,
}

impl AiProvider {
    pub(crate) fn route(self) -> (AdapterKind, &'static str) {
        match self {
            Self::Ollama => (AdapterKind::Ollama, "http://127.0.0.1:11434/"),
            Self::OpenAi => (AdapterKind::OpenAI, "https://api.openai.com/v1/"),
            Self::Anthropic => (AdapterKind::Anthropic, "https://api.anthropic.com/v1/"),
            Self::Gemini => (AdapterKind::Gemini, "https://generativelanguage.googleapis.com/v1beta/"),
            Self::OpenRouter => (AdapterKind::OpenRouter, "https://openrouter.ai/api/v1/"),
        }
    }

    pub(crate) fn endpoint(self) -> Endpoint {
        Endpoint::from_static(self.route().1)
    }

    pub(crate) fn is_text_model(self, name: &str) -> bool {
        if name.is_empty()
            || name.len() > 160
            || !name.bytes().all(|c| {
                c.is_ascii_alphanumeric()
                    || b".-_:".contains(&c)
                    || (matches!(self, Self::Ollama | Self::OpenRouter) && c == b'/')
            })
        {
            return false;
        }
        match self {
            Self::Ollama => !matches!(name.rsplit(':').next(), Some(tag) if tag == "cloud" || tag.ends_with("-cloud")),
            Self::Anthropic => name.starts_with("claude-"),
            Self::OpenAi => {
                (name.starts_with("gpt-")
                    || name.starts_with("ft:gpt-")
                    || (name.starts_with('o') && name.as_bytes().get(1).is_some_and(u8::is_ascii_digit)))
                    && !["audio", "realtime", "transcribe", "tts", "image", "search", "deep-research"]
                        .iter()
                        .any(|part| name.contains(part))
            }
            Self::Gemini => {
                name.starts_with("gemini-")
                    && !["embedding", "image", "live", "audio", "tts", "robotics", "deep-research"]
                        .iter()
                        .any(|part| name.contains(part))
            }
            Self::OpenRouter => {
                if name == "openrouter/free" {
                    return true;
                }
                let Some((vendor, model)) = name.split_once('/') else { return false };
                let Some(model) = model.strip_suffix(":free") else { return false };
                !vendor.is_empty()
                    && !model.is_empty()
                    && !model.contains(['/', ':'])
                    && !["embedding", "image", "audio", "tts", "rerank"].iter().any(|part| model.contains(part))
            }
        }
    }
}

/// One chat message, as the frontend sends it.
#[derive(Serialize, Deserialize, Clone)]
pub struct ChatMessage {
    pub(crate) role: String,
    pub(crate) content: String,
}

pub(crate) fn http_client(streaming: bool) -> Result<HttpClient, String> {
    let mut builder = HttpClient::builder()
        .no_proxy()
        .redirect(Policy::none())
        .connect_timeout(Duration::from_secs(5))
        .read_timeout(Duration::from_secs(120));
    if !streaming {
        builder = builder.timeout(Duration::from_secs(15));
    }
    builder.build().map_err(|_| "Could not start the AI connection.".to_string())
}

pub(crate) fn ai_client(streaming: bool) -> Result<Client, String> {
    Client::builder()
        .with_reqwest(http_client(streaming)?)
        .build()
        .map_err(|_| "Could not start the AI connection.".to_string())
}

pub(crate) fn service_target(provider: AiProvider, model: String, auth: AuthData) -> ServiceTarget {
    ServiceTarget { endpoint: provider.endpoint(), auth, model: ModelIden::new(provider.route().0, model) }
}

pub(crate) async fn list_hosted_models(
    client: &Client,
    provider: AiProvider,
    endpoint: Endpoint,
    auth: AuthData,
) -> Result<Vec<String>, String> {
    let mut models = client
        .all_model_names(provider.route().0, (endpoint, auth))
        .await
        .map_err(|_| "Could not list models. Check your API key, API access, and connection.".to_string())?;
    models.retain(|name| provider.is_text_model(name));
    models.sort_unstable();
    models.dedup();
    if models.is_empty() {
        return Err("This API account did not return any supported text models.".into());
    }
    Ok(models)
}

pub(crate) fn chat_request(messages: Vec<ChatMessage>) -> ChatRequest {
    ChatRequest::new(
        messages
            .into_iter()
            .map(|message| match message.role.as_str() {
                "system" => GenaiMessage::system(message.content),
                "assistant" => GenaiMessage::assistant(message.content),
                _ => GenaiMessage::user(message.content),
            })
            .collect(),
    )
}

pub(crate) fn validate_chat(provider: AiProvider, model: &str, messages: &[ChatMessage]) -> Result<(), String> {
    if !provider.is_text_model(model) {
        return Err("Choose a supported text model.".into());
    }
    if messages.last().is_none_or(|m| m.role != "user" || m.content.trim().is_empty())
        || messages.iter().any(|m| {
            !matches!(m.role.as_str(), "user" | "assistant" | "system")
                || (provider != AiProvider::Ollama && m.role == "system")
        })
    {
        return Err("This conversation cannot be sent.".into());
    }
    if messages.iter().map(|m| m.content.len()).sum::<usize>() > MAX_CHAT_BYTES {
        return Err("This conversation is too long. Start a new chat.".into());
    }
    Ok(())
}

pub(crate) fn supported_ollama_version(version: &str) -> bool {
    let mut parts = version.trim().split(['-', '+']).next().unwrap_or_default().split('.');
    let parsed = (|| {
        Some((
            parts.next()?.parse::<u32>().ok()?,
            parts.next()?.parse::<u32>().ok()?,
            parts.next()?.parse::<u32>().ok()?,
        ))
    })();
    parsed.is_some_and(|v| v >= (0, 35, 1))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        body::to_bytes,
        extract::Request,
        http::header,
        routing::{get, post},
        Router,
    };
    use futures_util::StreamExt;
    use genai::chat::{ChatOptions, ChatStreamEvent};
    use serde_json::Value;

    fn user(content: &str) -> ChatMessage {
        ChatMessage { role: "user".into(), content: content.into() }
    }

    #[test]
    fn routes_are_fixed_and_reject_non_text_or_untrusted_model_ids() {
        for (provider, adapter, endpoint, model) in [
            (AiProvider::OpenAi, AdapterKind::OpenAI, "https://api.openai.com/v1/", "gpt-test"),
            (AiProvider::Anthropic, AdapterKind::Anthropic, "https://api.anthropic.com/v1/", "claude-test"),
            (
                AiProvider::Gemini,
                AdapterKind::Gemini,
                "https://generativelanguage.googleapis.com/v1beta/",
                "gemini-test",
            ),
        ] {
            let target = service_target(provider, model.into(), AuthData::from_single("test-only"));
            assert_eq!(target.model.adapter_kind, adapter);
            assert_eq!(target.endpoint.base_url(), endpoint);
            assert!(validate_chat(provider, model, &[user("Synthetic question")]).is_ok());
            assert!(validate_chat(provider, "https://example.invalid/", &[user("Test")]).is_err());
            assert!(validate_chat(provider, model, &[user("")]).is_err());
            assert!(validate_chat(provider, model, &[user(&"x".repeat(MAX_CHAT_BYTES + 1))]).is_err());
        }
        assert!(AiProvider::Ollama.is_text_model("org/model:latest"));
        assert!(!AiProvider::Ollama.is_text_model("gemma:cloud"));
        assert!(!AiProvider::OpenAi.is_text_model("gpt-realtime"));
        assert!(!AiProvider::Gemini.is_text_model("gemini-embedding-001"));
        assert!(AiProvider::OpenRouter.is_text_model("openrouter/free"));
        assert!(AiProvider::OpenRouter.is_text_model("vendor/model:free"));
        for paid_or_invalid in ["vendor/model", "vendor/:free", "vendor/embedding:free", "vendor/a/b:free"] {
            assert!(validate_chat(AiProvider::OpenRouter, paid_or_invalid, &[user("Synthetic question")]).is_err());
        }
        assert_eq!(AiProvider::OpenRouter.endpoint().base_url(), "https://openrouter.ai/api/v1/");
    }

    #[test]
    fn local_version_gate_requires_supported_version() {
        assert!(supported_ollama_version("0.35.1"));
        assert!(supported_ollama_version("0.40.14-rc.1"));
        assert!(!supported_ollama_version("0.35.0"));
        assert!(!supported_ollama_version("unknown"));
    }

    #[tokio::test]
    async fn hosted_adapters_discover_models_and_stream_from_a_synthetic_server() {
        for (provider, model, path, auth_header, auth_value, catalog, events) in [
            (
                AiProvider::OpenRouter,
                "openrouter/free",
                "/chat/completions",
                "authorization",
                "Bearer test-only",
                r#"{"data":[{"id":"openrouter/free"},{"id":"vendor/paid"}]}"#,
                concat!(
                    "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"hello\"},\"finish_reason\":null}]}\n\n",
                    "data: [DONE]\n\n"
                ),
            ),
            (
                AiProvider::OpenAi,
                "gpt-test",
                "/chat/completions",
                "authorization",
                "Bearer test-only",
                r#"{"data":[{"id":"gpt-test"},{"id":"gpt-realtime"}]}"#,
                concat!(
                    "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"hello\"},\"finish_reason\":null}]}\n\n",
                    "data: [DONE]\n\n"
                ),
            ),
            (
                AiProvider::Anthropic,
                "claude-test",
                "/messages",
                "x-api-key",
                "test-only",
                r#"{"data":[{"id":"claude-test"},{"id":"claude-test"}],"has_more":false}"#,
                concat!(
                    "event: content_block_delta\n",
                    "data: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"hello\"}}\n\n",
                    "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n"
                ),
            ),
            (
                AiProvider::Gemini,
                "gemini-test",
                "/models/gemini-test:streamGenerateContent",
                "x-goog-api-key",
                "test-only",
                r#"{"models":[{"name":"models/gemini-test"},{"name":"models/gemini-embedding-001"}]}"#,
                "data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"hello\"}],\"role\":\"model\"},\"finishReason\":\"STOP\"}]}\n\n",
            ),
        ] {
            let router = Router::new()
              .route("/models", get(move |request: Request| async move {
                assert_eq!(request.headers()[auth_header], auth_value);
                ([(header::CONTENT_TYPE, "application/json")], catalog)
              }))
              .route(path, post(move |request: Request| async move {
                assert_eq!(request.headers()[auth_header], auth_value);
                let body = to_bytes(request.into_body(), 64 * 1024).await.unwrap();
                let payload: Value = serde_json::from_slice(&body).unwrap();
                assert!(payload.to_string().contains("Synthetic question"));
                if provider == AiProvider::OpenRouter {
                    assert_eq!(payload["model"], model);
                }
                ([(header::CONTENT_TYPE, "text/event-stream")], events)
            }));
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let mut target = service_target(provider, model.into(), AuthData::from_single("test-only"));
            target.endpoint = Endpoint::from_owned(format!("http://{}/", listener.local_addr().unwrap()));
            let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
            let client = ai_client(false).unwrap();
            let models = list_hosted_models(&client, provider, target.endpoint.clone(), target.auth.clone())
                .await
                .unwrap();
            assert_eq!(models, [model]);
            let options = ChatOptions::default().with_max_tokens(64);
            let mut stream = client
                .exec_chat_stream(target, chat_request(vec![user("Synthetic question")]), Some(&options))
                .await.unwrap().stream;
            let mut text = String::new();
            while let Some(event) = stream.next().await {
                if let ChatStreamEvent::Chunk(chunk) = event.unwrap() {
                    text.push_str(&chunk.content);
                }
            }
            server.abort();
            assert_eq!(text, "hello", "{provider:?}");
        }
    }
}
