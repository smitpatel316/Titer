// Provider routes and GenAI requests, shared by the window transport and
// synthetic HTTP protocol tests.
use genai::{
    adapter::AdapterKind,
    chat::{ChatMessage as GenaiMessage, ChatRequest},
    resolver::{AuthData, Endpoint},
    Client, ModelIden, ServiceTarget,
};
use reqwest_ai::{redirect::Policy, Client as HttpClient, StatusCode};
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

/// Validate an OpenRouter key against the authenticated `GET /auth/key`
/// endpoint. OpenRouter's `GET /models` is public (no auth required), so
/// model listing alone accepts any non-empty string and a bad key only
/// fails later, at chat time, as a cryptic stream error. The other
/// providers' `/models` endpoints already require auth, so only
/// OpenRouter needs this extra check. The model list still comes from
/// `/models` — this call only proves the key is accepted.
pub(crate) async fn validate_openrouter_key(base_url: &str, api_key: &str) -> Result<(), String> {
    let url = format!("{}/auth/key", base_url.trim_end_matches('/'));
    let response = http_client(false)?
        .get(url)
        .bearer_auth(api_key)
        .send()
        .await
        .map_err(|_| "Could not verify the API key. Check your connection and try again.".to_string())?;
    match response.status() {
        status if status.is_success() => Ok(()),
        StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => {
            Err("This API key was rejected by OpenRouter. Check the key and try again.".into())
        }
        _ => Err("Could not verify the API key. Check your connection and try again.".into()),
    }
}

/// Map a provider failure to a user-facing cause, when the cause is
/// recognizable (auth, billing, rate limit, unknown model). The match is
/// on the genai error's Debug text, which carries the HTTP status and the
/// provider's error body — never any key material. Returns `None` for
/// unrecognized failures; callers keep their own context-specific
/// fallback line.
pub(crate) fn describe_stream_failure(debug: &str) -> Option<String> {
    if debug.contains("401") || debug.contains("Unauthorized") {
        Some("The provider rejected the API key (401 Unauthorized). Check the key and reconnect.".into())
    } else if debug.contains("403") || debug.contains("Forbidden") {
        Some("The provider refused this request (403). Check the key's access and try again.".into())
    } else if debug.contains("402") || debug.contains("Payment Required") {
        Some("The provider needs billing or credits for this request (402). Check the account and try again.".into())
    } else if debug.contains("429") || debug.contains("Too Many Requests") {
        Some("The provider rate-limited this request (429). Wait a moment and try again.".into())
    } else if debug.contains("404") {
        Some("The provider could not find this model (404). Reconnect and choose another model.".into())
    } else {
        None
    }
}

/// Log the full genai error for diagnosis (stderr; the Debug text holds
/// status, headers, and the provider body, never the key) and return the
/// surfaced message, falling back to `fallback` when the cause is
/// unrecognized.
pub(crate) fn stream_error_message(error: &genai::Error, fallback: &str) -> String {
    eprintln!("ai stream error: {error:?}");
    describe_stream_failure(&format!("{error:?}")).unwrap_or_else(|| fallback.to_string())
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

    #[test]
    fn stream_failure_names_auth_billing_and_rate_limit_causes() {
        // Verbatim shape of the Dec 1 repro's 401 WebStream Debug: status
        // + provider body, no key material.
        let unauthorized = "WebStream { model_iden: ModelIden { adapter_kind: OpenRouter, \
            model_name: ModelName(Shared(\"nvidia/nemotron-3-ultra-550b-a55b:free\")) }, \
            cause: \"HTTP error.\\nStatus: 401 Unauthorized Unauthorized\\nBody: \
            {\\\"error\\\":{\\\"message\\\":\\\"Missing Authentication header\\\",\\\"code\\\":401}}\", \
            error: HttpError { status: 401, canonical_reason: \"Unauthorized\" } }";
        let message = describe_stream_failure(unauthorized).expect("401 must map");
        assert!(message.contains("API key"), "{message}");
        assert!(message.contains("401"), "{message}");
        assert!(describe_stream_failure("status: 429 Too Many Requests").unwrap().contains("429"));
        assert!(describe_stream_failure("status: 402 Payment Required").unwrap().contains("402"));
        assert!(describe_stream_failure("status: 403 Forbidden").unwrap().contains("403"));
        assert!(describe_stream_failure("status: 404 Not Found").unwrap().contains("404"));
        assert!(describe_stream_failure("connection reset by peer").is_none());
    }

    #[tokio::test]
    async fn openrouter_key_validation_rejects_bad_keys_that_model_listing_accepts() {
        // Regression: GET /models is public, so list_hosted_models alone
        // accepts any key and the bad paste only fails later, at chat
        // time. GET /auth/key is the authenticated check that must fail.
        let router = Router::new()
            .route(
                "/models",
                get(|| async {
                    ([(header::CONTENT_TYPE, "application/json")], r#"{"data":[{"id":"openrouter/free"}]}"#)
                }),
            )
            .route(
                "/auth/key",
                get(|request: Request| async move {
                    if request.headers().get(header::AUTHORIZATION).is_some_and(|v| v == "Bearer test-only-key") {
                        (
                            axum::http::StatusCode::OK,
                            [(header::CONTENT_TYPE, "application/json")],
                            r#"{"data":{"label":"test-only-key","usage":0,"limit":0,"is_free_tier":true}}"#,
                        )
                    } else {
                        (
                            axum::http::StatusCode::UNAUTHORIZED,
                            [(header::CONTENT_TYPE, "application/json")],
                            r#"{"error":{"message":"Missing Authentication header","code":401}}"#,
                        )
                    }
                }),
            );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/", listener.local_addr().unwrap());
        let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
        let client = ai_client(false).unwrap();
        let endpoint = Endpoint::from_owned(base.clone());
        // The gap: the public model list accepts the bad key.
        let models = list_hosted_models(&client, AiProvider::OpenRouter, endpoint, AuthData::from_single("bad-key"))
            .await
            .unwrap();
        assert_eq!(models, ["openrouter/free"]);
        // The fix: the authenticated check rejects it, accepts the good one.
        let err = validate_openrouter_key(&base, "bad-key").await.unwrap_err();
        assert!(err.contains("rejected"), "{err}");
        assert!(validate_openrouter_key(&base, "test-only-key").await.is_ok());
        server.abort();
    }

    #[tokio::test]
    async fn openrouter_stream_401_surfaces_the_auth_error() {
        // A stream that 401s must surface the auth error, not the generic
        // "The provider interrupted the reply." line.
        let router = Router::new()
            .route(
                "/models",
                get(|| async {
                    ([(header::CONTENT_TYPE, "application/json")], r#"{"data":[{"id":"openrouter/free"}]}"#)
                }),
            )
            .route(
                "/chat/completions",
                post(|| async {
                    (
                        axum::http::StatusCode::UNAUTHORIZED,
                        [(header::CONTENT_TYPE, "application/json")],
                        r#"{"error":{"message":"Missing Authentication header","code":401}}"#,
                    )
                }),
            );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let mut target =
            service_target(AiProvider::OpenRouter, "openrouter/free".into(), AuthData::from_single("bad-key"));
        target.endpoint = Endpoint::from_owned(format!("http://{}/", listener.local_addr().unwrap()));
        let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
        let client = ai_client(true).unwrap();
        let options = ChatOptions::default().with_max_tokens(64);
        let message = match client.exec_chat_stream(target, chat_request(vec![user("Synthetic question")]), Some(&options)).await {
            Ok(response) => {
                let mut stream = response.stream;
                // genai yields a leading Start event (and possibly empty
                // chunks) before the provider error surfaces in the
                // stream — poll like the production loop does until the
                // error arrives, and fail if the stream ends first.
                loop {
                    match stream.next().await {
                        Some(Err(err)) => break stream_error_message(&err, "The provider interrupted the reply."),
                        Some(Ok(ChatStreamEvent::End(_))) | None => {
                            panic!("401 stream ended without surfacing the auth error")
                        }
                        Some(Ok(_)) => continue,
                    }
                }
            }
            Err(err) => stream_error_message(&err, "The provider could not start the reply."),
        };
        server.abort();
        assert!(message.contains("API key"), "{message}");
        assert!(message.contains("401"), "{message}");
    }
}
