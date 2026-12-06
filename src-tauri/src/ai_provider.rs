// Provider routes and GenAI requests, shared by the window transport and
// synthetic HTTP protocol tests.
use genai::{
    adapter::AdapterKind,
    chat::{ChatMessage as GenaiMessage, ChatRequest, ReasoningEffort},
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
    /// Meta Model API (dev.meta.ai): the HTTP API behind Muse Code.
    /// OpenAI-compatible Chat Completions at https://api.meta.ai/v1/
    /// with a Bearer MODEL_API_KEY — no genai adapter exists for it,
    /// so it rides the OpenAI adapter like the other named providers.
    /// This is the API, not the `muse` CLI agent: driving that agent
    /// (ACP/CLI subprocess, executes code) stays out of this lane.
    #[serde(rename = "muse")]
    Muse,
    #[serde(rename = "openrouter")]
    OpenRouter,
    #[serde(rename = "deepseek")]
    DeepSeek,
    #[serde(rename = "qwen")]
    Qwen,
    #[serde(rename = "kimi")]
    Kimi,
    #[serde(rename = "glm")]
    Glm,
    /// Any OpenAI-compatible API: the endpoint comes from the user, not
    /// a constant. The adapter is OpenAI's — genai documents it for
    /// OpenAI-compatible APIs — and the URL is validated before any
    /// request (see `validate_custom_endpoint`).
    #[serde(rename = "custom-openai")]
    Custom,
}

impl AiProvider {
    pub(crate) fn adapter_kind(self) -> AdapterKind {
        match self {
            Self::Ollama => AdapterKind::Ollama,
            Self::OpenAi => AdapterKind::OpenAI,
            Self::Anthropic => AdapterKind::Anthropic,
            Self::Gemini => AdapterKind::Gemini,
            Self::Muse => AdapterKind::OpenAI,
            Self::OpenRouter => AdapterKind::OpenRouter,
            Self::DeepSeek => AdapterKind::DeepSeek,
            Self::Qwen => AdapterKind::Aliyun,
            Self::Kimi => AdapterKind::Kimi,
            Self::Glm => AdapterKind::Zai,
            Self::Custom => AdapterKind::OpenAI,
        }
    }

    /// The baked-in base URL, with its trailing slash. `None` for
    /// Custom: the user supplies the endpoint, and it is validated by
    /// `validate_custom_endpoint`. These are genai's own defaults for
    /// the named adapters (see `genai::adapter::Adapter::default_endpoint`).
    pub(crate) fn default_endpoint(self) -> Option<&'static str> {
        match self {
            Self::Ollama => Some("http://127.0.0.1:11434/"),
            Self::OpenAi => Some("https://api.openai.com/v1/"),
            Self::Anthropic => Some("https://api.anthropic.com/v1/"),
            Self::Gemini => Some("https://generativelanguage.googleapis.com/v1beta/"),
            Self::Muse => Some("https://api.meta.ai/v1/"),
            Self::OpenRouter => Some("https://openrouter.ai/api/v1/"),
            Self::DeepSeek => Some("https://api.deepseek.com/v1/"),
            Self::Qwen => Some("https://dashscope.aliyuncs.com/compatible-mode/v1/"),
            Self::Kimi => Some("https://api.moonshot.ai/v1/"),
            Self::Glm => Some("https://api.z.ai/api/paas/v4/"),
            Self::Custom => None,
        }
    }

    /// The endpoint a request goes to. Named providers always use
    /// their baked-in address — a caller-supplied URL for one is a
    /// caller error, rejected rather than silently ignored. Custom
    /// requires the validated user URL.
    pub(crate) fn resolve_endpoint(self, custom: Option<Endpoint>) -> Result<Endpoint, String> {
        match self {
            Self::Custom => custom.ok_or_else(|| "Enter the provider's base URL.".to_string()),
            _ => {
                if custom.is_some() {
                    return Err("This provider uses its own address.".into());
                }
                Ok(Endpoint::from_static(self.default_endpoint().expect("named provider has an endpoint")))
            }
        }
    }

    pub(crate) fn is_text_model(self, name: &str) -> bool {
        // Slash names (`vendor/model`) exist for Ollama, OpenRouter,
        // and the generic endpoint; every other provider's model ids
        // are slash-free.
        let slash_ok = matches!(self, Self::Ollama | Self::OpenRouter | Self::Custom);
        if name.is_empty()
            || name.len() > 160
            || !name
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b".-_:".contains(&c) || (slash_ok && c == b'/'))
        {
            return false;
        }
        // Non-text model kinds, by name fragment. The named providers
        // below share this blocklist; OpenAI and Gemini keep their own
        // (unchanged) lists.
        const NON_TEXT: [&str; 6] = ["embedding", "image", "audio", "tts", "realtime", "rerank"];
        let blocked = NON_TEXT.iter().any(|part| name.contains(part));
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
                // OpenRouter ids are `vendor/model` — one slash, both
                // sides non-empty.
                let Some((vendor, model)) = name.split_once('/') else { return false };
                !vendor.is_empty() && !model.is_empty() && !model.contains('/') && !blocked
            }
            Self::DeepSeek => name.starts_with("deepseek-") && !blocked,
            Self::Qwen => name.starts_with("qwen-") && !blocked,
            Self::Kimi => (name.starts_with("moonshot-") || name.starts_with("kimi-")) && !blocked,
            Self::Glm => name.starts_with("glm-") && !blocked,
            // Muse serves chat models (Wonder, Spark, Ember) plus
            // image / voice-transcribe lines on the same API; the
            // prefix admits the chat lines, the blocklist keeps the
            // non-text ones out.
            Self::Muse => {
                name.starts_with("muse-") && !blocked && !name.contains("transcribe")
            }
            // The generic endpoint serves unknown catalogs: accept any
            // well-formed id that is not a non-text kind.
            Self::Custom => !blocked && !name.contains("::"),
        }
    }

    /// Whether the model offers a reasoning-effort level — the Effort
    /// selector shows only then, and `ai_chat_start` only accepts an
    /// effort for one. OpenAI reasoning families (gpt-5, gpt-6, the
    /// o-series), verified against OpenAI's reasoning guide (gpt-6-luna
    /// takes none/low/medium/high/xhigh/max, default medium). OpenRouter
    /// rides the OpenAI adapter, so only its `openai/` vendor ids
    /// qualify; the generic endpoint uses the same name rule. Every
    /// other provider's reasoning control is a different parameter and
    /// is out of scope here. Mirrors `modelSupportsEffort` in
    /// `src/lib/ai-providers.ts` — keep the two in step.
    pub(crate) fn supports_reasoning_effort(self, model: &str) -> bool {
        fn reasoning_name(name: &str) -> bool {
            let base = name.strip_prefix("ft:").unwrap_or(name);
            base.starts_with("gpt-5")
                || base.starts_with("gpt-6")
                || (base.as_bytes().first() == Some(&b'o')
                    && base.as_bytes().get(1).is_some_and(u8::is_ascii_digit))
        }
        match self {
            Self::OpenAi | Self::Custom => reasoning_name(model),
            Self::OpenRouter => model
                .split_once('/')
                .is_some_and(|(vendor, name)| vendor == "openai" && reasoning_name(name)),
            _ => false,
        }
    }
}

/// Parse an effort level from the frontend (`"low" | "medium" |
/// `"high"` — the three the panel offers). Anything else is a caller
/// error, never silently coerced.
pub(crate) fn parse_reasoning_effort(value: &str) -> Option<ReasoningEffort> {
    match value {
        "low" => Some(ReasoningEffort::Low),
        "medium" => Some(ReasoningEffort::Medium),
        "high" => Some(ReasoningEffort::High),
        _ => None,
    }
}

/// Longest base URL accepted for the generic provider: a typed URL is
/// short; anything longer is a paste error, not an endpoint.
const MAX_CUSTOM_ENDPOINT_LEN: usize = 2048;

/// Validate a user-supplied base URL for the generic provider, before
/// any request goes to it. `https` only — plain `http` only for
/// loopback — no userinfo, no query, no fragment. Normalized to a
/// trailing slash: genai appends `models` to the base by string
/// concatenation and joins `chat/completions` onto it, so a missing
/// slash would send `/v1models` / drop the last path segment. The
/// path itself is the user's — a bare host stays a bare host; no
/// `/v1/` is forced, since providers differ (`/v1/`, `/api/paas/v4/`,
/// `/compatible-mode/v1/`, …).
pub(crate) fn validate_custom_endpoint(raw: &str) -> Result<Endpoint, String> {
    let url = raw.trim();
    if url.is_empty() {
        return Err("Enter the provider's base URL.".into());
    }
    if url.len() > MAX_CUSTOM_ENDPOINT_LEN {
        return Err("That base URL is too long.".into());
    }
    let authority = url
        .split_once("://")
        .and_then(|(_, address)| address.split(['/', '?', '#']).next())
        .filter(|authority| !authority.is_empty())
        .ok_or_else(|| "Enter a base URL with a host name.".to_string())?;
    if authority.contains('@') {
        return Err("A base URL must not contain a username or password.".into());
    }
    if url.contains('\\') || url.chars().any(char::is_whitespace) {
        return Err("Enter a valid base URL without spaces or backslashes.".into());
    }
    let mut parsed = reqwest_ai::Url::parse(url)
        .map_err(|_| "Enter a valid base URL, starting with https://.".to_string())?;
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("A base URL must not contain a username or password.".into());
    }
    if parsed.query().is_some() || parsed.fragment().is_some() {
        return Err("A base URL must not contain a query or fragment.".into());
    }
    let host = parsed.host_str().ok_or_else(|| "Enter a base URL with a host name.".to_string())?;
    // `host_str()` keeps IPv6 brackets (`[::1]`), so strip them
    // before parsing: `[::1]` is loopback, `[::1]` with brackets is
    // not a parseable IP literal.
    let is_loopback = host == "localhost"
        || host.trim_matches(['[', ']']).parse::<std::net::IpAddr>().is_ok_and(|ip| ip.is_loopback());
    match parsed.scheme() {
        "https" => {}
        "http" if is_loopback => {}
        _ => return Err("A base URL must use https (plain http only on this computer).".into()),
    }
    if !parsed.path().ends_with('/') {
        let path = format!("{}/", parsed.path());
        parsed.set_path(&path);
    }
    Ok(Endpoint::from_owned(parsed.to_string()))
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

pub(crate) fn service_target(
    provider: AiProvider,
    model: String,
    auth: AuthData,
    endpoint: Endpoint,
) -> ServiceTarget {
    // Zai delegates chat to OpenAI but replaces the resolved endpoint in
    // genai 0.7.6. Use its underlying protocol for chat so discovery and
    // streaming both honor the same endpoint and credential boundary.
    let adapter = match provider {
        AiProvider::Glm => AdapterKind::OpenAI,
        _ => provider.adapter_kind(),
    };
    ServiceTarget { endpoint, auth, model: ModelIden::new(adapter, model) }
}

pub(crate) async fn list_hosted_models(
    client: &Client,
    provider: AiProvider,
    endpoint: Endpoint,
    auth: AuthData,
) -> Result<Vec<String>, String> {
    let mut models = client
        .all_model_names(provider.adapter_kind(), (endpoint, auth))
        .await
        .map_err(|err| provider_error_message(&err, "Could not list models. Check your API key, API access, and connection."))?;
    models.retain(|name| provider.is_text_model(name));
    models.sort_unstable();
    models.dedup();
    if models.is_empty() {
        return Err("This API account did not return any supported text models.".into());
    }
    Ok(models)
}

// OpenRouter's catalog is public. The authenticated key endpoint actually
// checks the supplied key before the panel reports a successful connect.
pub(crate) async fn validate_openrouter_key(base_url: &str, api_key: &str) -> Result<(), String> {
    let response = http_client(false)?
        .get(format!("{base_url}auth/key"))
        .bearer_auth(api_key)
        .send()
        .await
        .map_err(|_| "Could not verify the OpenRouter API key.".to_string())?;
    if response.status().is_success() {
        return Ok(());
    }
    Err(match response.status() {
        StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => "OpenRouter rejected the API key.",
        _ => "Could not verify the OpenRouter API key.",
    }.into())
}

/// Which models on an OpenRouter-compatible catalog support tool
/// calling, from the catalog's public `GET {base}models`
/// (`supported_parameters` containing `"tools"`). Best-effort: any
/// failure — unreachable, non-2xx, unparseable — returns `None`
/// (unknown), never an error, so a catalog hiccup degrades the chat to
/// plain text instead of breaking the connect. The catalog is public:
/// no key is sent. Only OpenRouter gets this check (design §1): no
/// other provider is added to chat tools without its own support check.
pub(crate) async fn list_openrouter_tool_models(base_url: &str) -> Option<Vec<String>> {
    let response = http_client(false).ok()?.get(format!("{base_url}models")).send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    let catalog: serde_json::Value = response.json().await.ok()?;
    let models = catalog.get("data")?.as_array()?;
    let mut tools: Vec<String> = models
        .iter()
        .filter(|model| {
            model
                .get("supported_parameters")
                .and_then(|params| params.as_array())
                .is_some_and(|params| params.iter().any(|p| p.as_str() == Some("tools")))
        })
        .filter_map(|model| model.get("id")?.as_str().map(str::to_string))
        .collect();
    tools.sort();
    tools.dedup();
    Some(tools)
}

/// Translate the status code into a safe message. Provider bodies and
/// headers may echo request data and never reach the renderer or logs.
pub(crate) fn provider_error_message(error: &genai::Error, fallback: &str) -> String {
    match error.status() {
        Some(StatusCode::UNAUTHORIZED) => "The provider rejected the API key (401 Unauthorized). Check the key and reconnect.",
        Some(StatusCode::FORBIDDEN) => "The provider refused the request. Check the key's access.",
        Some(StatusCode::PAYMENT_REQUIRED) => "The provider needs billing or credits for this request.",
        Some(StatusCode::TOO_MANY_REQUESTS) => "The provider rate-limited the request. Wait a moment and try again.",
        Some(StatusCode::NOT_FOUND) => "The provider could not find the model or endpoint. Check the connection settings.",
        _ => fallback,
    }.into()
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
            (AiProvider::Muse, AdapterKind::OpenAI, "https://api.meta.ai/v1/", "muse-spark-1.3"),
            (AiProvider::OpenRouter, AdapterKind::OpenRouter, "https://openrouter.ai/api/v1/", "openai/gpt-test"),
            (AiProvider::DeepSeek, AdapterKind::DeepSeek, "https://api.deepseek.com/v1/", "deepseek-test"),
            (
                AiProvider::Qwen,
                AdapterKind::Aliyun,
                "https://dashscope.aliyuncs.com/compatible-mode/v1/",
                "qwen-test",
            ),
            (AiProvider::Kimi, AdapterKind::Kimi, "https://api.moonshot.ai/v1/", "moonshot-test"),
            (AiProvider::Glm, AdapterKind::Zai, "https://api.z.ai/api/paas/v4/", "glm-test"),
        ] {
            let resolved = provider.resolve_endpoint(None).unwrap();
            assert_eq!(resolved.base_url(), endpoint);
            let target =
                service_target(provider, model.into(), AuthData::from_single("test-only"), resolved);
            assert_eq!(provider.adapter_kind(), adapter);
            assert_eq!(target.endpoint.base_url(), endpoint);
            assert!(validate_chat(provider, model, &[user("Synthetic question")]).is_ok());
            assert!(validate_chat(provider, "https://example.invalid/", &[user("Test")]).is_err());
            assert!(validate_chat(provider, model, &[user("")]).is_err());
            assert!(validate_chat(provider, model, &[user(&"x".repeat(MAX_CHAT_BYTES + 1))]).is_err());
            // A caller-supplied URL never overrides a named provider's address.
            assert!(provider.resolve_endpoint(Some(Endpoint::from_static("https://example.invalid/v1/"))).is_err());
        }
        // The generic provider has no baked-in address: it needs the
        // validated user URL, and takes no other.
        assert!(AiProvider::Custom.default_endpoint().is_none());
        assert!(AiProvider::Custom.resolve_endpoint(None).is_err());
        assert!(AiProvider::Custom
            .resolve_endpoint(Some(validate_custom_endpoint("https://api.example.com/v1/").unwrap()))
            .is_ok());
        assert!(AiProvider::Ollama.is_text_model("org/model:latest"));
        assert!(!AiProvider::Ollama.is_text_model("gemma:cloud"));
        assert!(!AiProvider::OpenAi.is_text_model("gpt-realtime"));
        assert!(!AiProvider::Gemini.is_text_model("gemini-embedding-001"));
    }

    #[test]
    fn named_and_custom_model_filters_cover_each_provider() {
        assert!(AiProvider::OpenRouter.is_text_model("openai/gpt-test"));
        assert!(AiProvider::OpenRouter.is_text_model("deepseek/deepseek-test"));
        assert!(!AiProvider::OpenRouter.is_text_model("gpt-test"));
        assert!(!AiProvider::OpenRouter.is_text_model("openai/"));
        assert!(!AiProvider::OpenRouter.is_text_model("/gpt-test"));
        assert!(!AiProvider::OpenRouter.is_text_model("a/b/c"));
        assert!(!AiProvider::OpenRouter.is_text_model("openai/gpt-realtime"));
        assert!(AiProvider::DeepSeek.is_text_model("deepseek-test"));
        assert!(!AiProvider::DeepSeek.is_text_model("gpt-test"));
        assert!(!AiProvider::DeepSeek.is_text_model("deepseek-embedding"));
        assert!(AiProvider::Qwen.is_text_model("qwen-test"));
        assert!(!AiProvider::Qwen.is_text_model("deepseek-test"));
        assert!(!AiProvider::Qwen.is_text_model("qwen-audio"));
        assert!(AiProvider::Kimi.is_text_model("moonshot-test"));
        assert!(AiProvider::Kimi.is_text_model("kimi-test"));
        assert!(!AiProvider::Kimi.is_text_model("gpt-test"));
        assert!(!AiProvider::Kimi.is_text_model("kimi-image"));
        assert!(AiProvider::Glm.is_text_model("glm-test"));
        assert!(!AiProvider::Glm.is_text_model("qwen-test"));
        assert!(!AiProvider::Glm.is_text_model("glm-tts"));
        assert!(AiProvider::Muse.is_text_model("muse-spark-1.3"));
        assert!(AiProvider::Muse.is_text_model("muse-wonder-1.0"));
        assert!(AiProvider::Muse.is_text_model("muse-spark-1.2-contributor"));
        assert!(!AiProvider::Muse.is_text_model("gpt-test"));
        assert!(!AiProvider::Muse.is_text_model("muse-image-1.0"));
        assert!(!AiProvider::Muse.is_text_model("muse-voice-transcribe"));
        assert!(AiProvider::Custom.is_text_model("acme-chat"));
        assert!(AiProvider::Custom.is_text_model("vendor/acme-chat"));
        assert!(!AiProvider::Custom.is_text_model("acme-embedding"));
        assert!(!AiProvider::Custom.is_text_model("acme-realtime"));
        assert!(!AiProvider::Custom.is_text_model(""));
        assert!(!AiProvider::Custom.is_text_model("has space"));
        assert!(!AiProvider::Custom.is_text_model(&"x".repeat(161)));
    }

    #[test]
    fn custom_endpoint_validation_rejects_unsafe_urls_and_normalizes() {
        // Accepted, normalized to a trailing slash.
        assert_eq!(
            validate_custom_endpoint("https://api.example.com/v1").unwrap().base_url(),
            "https://api.example.com/v1/"
        );
        assert_eq!(
            validate_custom_endpoint("https://api.example.com").unwrap().base_url(),
            "https://api.example.com/"
        );
        assert_eq!(
            validate_custom_endpoint("  https://api.example.com/v1/  ").unwrap().base_url(),
            "https://api.example.com/v1/"
        );
        // Plain http only on loopback.
        assert!(validate_custom_endpoint("http://127.0.0.1:8080/v1/").is_ok());
        assert!(validate_custom_endpoint("http://localhost:8080/v1/").is_ok());
        assert!(validate_custom_endpoint("http://[::1]:8080/v1/").is_ok());
        assert!(validate_custom_endpoint("http://api.example.com/v1/").is_err());
        // Nothing else gets through.
        assert!(validate_custom_endpoint("").is_err());
        assert!(validate_custom_endpoint("ftp://api.example.com/v1/").is_err());
        assert!(validate_custom_endpoint("https://user:pass@api.example.com/v1/").is_err());
        assert!(validate_custom_endpoint("https://user@api.example.com/v1/").is_err());
        assert!(validate_custom_endpoint("https://api.example.com/v1/?key=x").is_err());
        assert!(validate_custom_endpoint("https://api.example.com/v1/#frag").is_err());
        assert!(validate_custom_endpoint("https:///v1/").is_err());
        assert!(validate_custom_endpoint(&format!("https://api.example.com/{}", "x".repeat(2048))).is_err());
    }

    #[test]
    fn local_version_gate_requires_supported_version() {
        assert!(supported_ollama_version("0.35.1"));
        assert!(supported_ollama_version("0.40.14-rc.1"));
        assert!(!supported_ollama_version("0.35.0"));
        assert!(!supported_ollama_version("unknown"));
    }

    #[test]
    fn reasoning_effort_gate_admits_reasoning_models_only() {
        // OpenAI reasoning families, per OpenAI's reasoning guide.
        for model in ["gpt-6-luna", "gpt-6-sol", "gpt-6.1-terra", "gpt-5", "gpt-5-mini", "o1", "o3-mini", "ft:gpt-6-luna"] {
            assert!(AiProvider::OpenAi.supports_reasoning_effort(model), "{model} must offer effort");
            assert!(AiProvider::Custom.supports_reasoning_effort(model), "custom {model} must offer effort");
        }
        // Non-reasoning models never get the selector.
        for model in ["gpt-4o", "gpt-4.1"] {
            assert!(!AiProvider::OpenAi.supports_reasoning_effort(model), "{model} must not offer effort");
        }
        assert!(!AiProvider::Anthropic.supports_reasoning_effort("claude-sonnet-4-5"));
        assert!(!AiProvider::Gemini.supports_reasoning_effort("gemini-2.5-pro"));
        assert!(!AiProvider::Ollama.supports_reasoning_effort("llama3.2:latest"));
        assert!(!AiProvider::DeepSeek.supports_reasoning_effort("deepseek-reasoner"));
        // OpenRouter rides the OpenAI adapter: the same name rule,
        // namespaced by vendor.
        assert!(AiProvider::OpenRouter.supports_reasoning_effort("openai/gpt-6-luna"));
        assert!(!AiProvider::OpenRouter.supports_reasoning_effort("openai/gpt-4o"));
        assert!(!AiProvider::OpenRouter.supports_reasoning_effort("anthropic/claude-sonnet-4-5"));
        assert!(!AiProvider::OpenRouter.supports_reasoning_effort("gpt-6-luna"));

        // The panel's three levels parse; anything else is rejected,
        // never silently coerced (no `none`/`xhigh`/`max` from the UI).
        assert!(matches!(parse_reasoning_effort("low"), Some(ReasoningEffort::Low)));
        assert!(matches!(parse_reasoning_effort("medium"), Some(ReasoningEffort::Medium)));
        assert!(matches!(parse_reasoning_effort("high"), Some(ReasoningEffort::High)));
        for bad in ["", "none", "xhigh", "max", "minimal", "HIGH", "low "] {
            assert!(parse_reasoning_effort(bad).is_none(), "{bad:?} must not parse");
        }
    }

    /// The wire proof for the effort selector: with
    /// `ChatOptions::with_reasoning_effort(High)` the OpenAI adapter
    /// puts `"reasoning_effort": "high"` in the chat-completions
    /// payload; without it, the payload carries no such field (plain
    /// `gpt-6-luna` infers nothing — genai only strips a trailing
    /// `-low`/`-medium`/… suffix). The backend's `ai_chat_start`
    /// builds exactly these options from the frontend's choice.
    #[tokio::test]
    async fn openai_reasoning_effort_reaches_the_chat_completions_payload() {
        use std::sync::{Arc, Mutex};

        async fn stream_once(effort: Option<ReasoningEffort>) -> Value {
            let seen: Arc<Mutex<Vec<Value>>> = Arc::new(Mutex::new(Vec::new()));
            let captured = seen.clone();
            let router = Router::new().route(
                "/chat/completions",
                post(move |request: Request| async move {
                    let body = to_bytes(request.into_body(), 64 * 1024).await.unwrap();
                    let payload: Value = serde_json::from_slice(&body).unwrap();
                    captured.lock().unwrap().push(payload);
                    (
                        [(header::CONTENT_TYPE, "text/event-stream")],
                        concat!(
                            "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"hello\"},\"finish_reason\":null}]}\n\n",
                            "data: [DONE]\n\n"
                        ),
                    )
                }),
            );
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let target = service_target(
                AiProvider::OpenAi,
                "gpt-6-luna".into(),
                AuthData::from_single("test-only"),
                Endpoint::from_owned(format!("http://{}/", listener.local_addr().unwrap())),
            );
            let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
            let client = ai_client(false).unwrap();
            let mut options = ChatOptions::default().with_max_tokens(64);
            if let Some(effort) = effort {
                options = options.with_reasoning_effort(effort);
            }
            let mut stream = client
                .exec_chat_stream(target, chat_request(vec![user("Synthetic question")]), Some(&options))
                .await
                .unwrap()
                .stream;
            let mut text = String::new();
            while let Some(event) = stream.next().await {
                if let ChatStreamEvent::Chunk(chunk) = event.unwrap() {
                    text.push_str(&chunk.content);
                }
            }
            server.abort();
            assert_eq!(text, "hello");
            let seen = seen.lock().unwrap();
            assert_eq!(seen.len(), 1, "exactly one chat request must go out");
            seen[0].clone()
        }

        let payload = stream_once(Some(ReasoningEffort::High)).await;
        assert_eq!(payload["model"], "gpt-6-luna");
        assert_eq!(payload["reasoning_effort"], "high", "the chosen effort must reach the payload");
        let payload = stream_once(None).await;
        assert!(payload.get("reasoning_effort").is_none(), "no effort chosen means no effort sent");
    }

    #[tokio::test]
    async fn hosted_adapters_discover_models_and_stream_from_a_synthetic_server() {
        for (provider, model, path, auth_header, auth_value, catalog, events) in [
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
            // Every named provider below delegates to the OpenAI
            // adapter in genai, so the wire shape is the same
            // (`GET /models`, `POST /chat/completions`, Bearer key) —
            // only the adapter kind and the baked-in endpoint differ.
            // Each case proves its adapter lists and streams from a
            // non-default base URL, with its own model filter applied.
            (
                AiProvider::OpenRouter,
                "openai/gpt-test",
                "/chat/completions",
                "authorization",
                "Bearer test-only",
                r#"{"data":[{"id":"openai/gpt-test"},{"id":"openai/gpt-realtime"}]}"#,
                concat!(
                    "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"hello\"},\"finish_reason\":null}]}\n\n",
                    "data: [DONE]\n\n"
                ),
            ),
            (
                AiProvider::DeepSeek,
                "deepseek-test",
                "/chat/completions",
                "authorization",
                "Bearer test-only",
                r#"{"data":[{"id":"deepseek-test"},{"id":"deepseek-embedding"}]}"#,
                concat!(
                    "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"hello\"},\"finish_reason\":null}]}\n\n",
                    "data: [DONE]\n\n"
                ),
            ),
            (
                AiProvider::Qwen,
                "qwen-test",
                "/chat/completions",
                "authorization",
                "Bearer test-only",
                r#"{"data":[{"id":"qwen-test"},{"id":"qwen-audio"}]}"#,
                concat!(
                    "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"hello\"},\"finish_reason\":null}]}\n\n",
                    "data: [DONE]\n\n"
                ),
            ),
            (
                AiProvider::Kimi,
                "moonshot-test",
                "/chat/completions",
                "authorization",
                "Bearer test-only",
                r#"{"data":[{"id":"moonshot-test"},{"id":"moonshot-embedding"}]}"#,
                concat!(
                    "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"hello\"},\"finish_reason\":null}]}\n\n",
                    "data: [DONE]\n\n"
                ),
            ),
            (
                AiProvider::Glm,
                "glm-test",
                "/chat/completions",
                "authorization",
                "Bearer test-only",
                r#"{"data":[{"id":"glm-test"},{"id":"glm-tts"}]}"#,
                concat!(
                    "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"hello\"},\"finish_reason\":null}]}\n\n",
                    "data: [DONE]\n\n"
                ),
            ),
            (
                AiProvider::Muse,
                "muse-spark-1.3",
                "/chat/completions",
                "authorization",
                "Bearer test-only",
                r#"{"data":[{"id":"muse-spark-1.3"},{"id":"muse-image-1.0"}]}"#,
                concat!(
                    "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"hello\"},\"finish_reason\":null}]}\n\n",
                    "data: [DONE]\n\n"
                ),
            ),
            (
                AiProvider::Custom,
                "acme-chat",
                "/chat/completions",
                "authorization",
                "Bearer test-only",
                r#"{"data":[{"id":"acme-chat"},{"id":"acme-embedding"}]}"#,
                concat!(
                    "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"hello\"},\"finish_reason\":null}]}\n\n",
                    "data: [DONE]\n\n"
                ),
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
                ([(header::CONTENT_TYPE, "text/event-stream")], events)
            }));
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let target = service_target(
                provider,
                model.into(),
                AuthData::from_single("test-only"),
                Endpoint::from_owned(format!("http://{}/", listener.local_addr().unwrap())),
            );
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

    /// The OpenRouter tool-capability check reads `supported_parameters`
    /// from the public catalog: a model with `"tools"` is offered tools,
    /// one without it (or without the field) is not, and any catalog
    /// failure reads as unknown — never an error that breaks connect.
    #[tokio::test]
    async fn openrouter_tool_models_come_from_supported_parameters() {
        let catalog = r#"{"data":[
            {"id":"vendor/with-tools","supported_parameters":["temperature","tools","tool_choice"]},
            {"id":"vendor/no-tools","supported_parameters":["temperature"]},
            {"id":"vendor/no-field"},
            {"id":"openrouter/free","supported_parameters":["tools"]}
        ]}"#;
        let router = Router::new().route(
            "/models",
            get(move || async move { ([(header::CONTENT_TYPE, "application/json")], catalog) }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/", listener.local_addr().unwrap());
        let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
        let tools = list_openrouter_tool_models(&base).await.expect("catalog reads");
        assert_eq!(tools, ["openrouter/free", "vendor/with-tools"]);
        server.abort();

        // A failing catalog is unknown, not an error: the chat still
        // connects, just without tools.
        let failing = Router::new().route(
            "/models",
            get(move || async move { (axum::http::StatusCode::INTERNAL_SERVER_ERROR, "boom") }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/", listener.local_addr().unwrap());
        let server = tokio::spawn(async move { axum::serve(listener, failing).await.unwrap() });
        assert_eq!(list_openrouter_tool_models(&base).await, None);
        server.abort();
        // An unreachable catalog is unknown the same way.
        assert_eq!(list_openrouter_tool_models("http://127.0.0.1:1/").await, None);
    }
}
