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
            Self::Anthropic => name.starts_with("claude-") && !blocked,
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
    /// qualify; the generic endpoint uses the same name rule. Muse
    /// Ember supports every effort level (seq 697), so `muse-ember*`
    /// qualifies on the Muse provider; Spark/Wonder effort support is
    /// unverified and stays out. Every other provider's reasoning
    /// control is a different parameter and is out of scope here.
    /// Mirrors `modelSupportsEffort` in `src/lib/ai-providers.ts` —
    /// keep the two in step.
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
            Self::Muse => model.starts_with("muse-ember"),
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
    const FALLBACK: &str =
        "Could not list models. Check your API key, API access, and connection.";
    let mut models = if provider == AiProvider::Gemini {
        // genai's Gemini `all_model_names` reads one page only, and
        // Gemini pages its catalog (50 by default): a model past page
        // one never reached the picker (seq 735). List it ourselves,
        // following `nextPageToken` until exhausted.
        let api_key = auth.single_key_value().map_err(|_| FALLBACK.to_string())?;
        let raw = fetch_gemini_models(endpoint.base_url(), &api_key)
            .await
            .map_err(|status| status_error_message(status, FALLBACK))?;
        raw.iter()
            .filter_map(|model| model.get("name")?.as_str())
            .map(|name| name.strip_prefix("models/").unwrap_or(name).to_string())
            .collect()
    } else {
        client
            .all_model_names(provider.adapter_kind(), (endpoint, auth))
            .await
            .map_err(|err| provider_error_message(&err, FALLBACK))?
    };
    models.retain(|name| provider.is_text_model(name));
    models.sort_unstable();
    models.dedup();
    if models.is_empty() {
        return Err("This API account did not return any supported text models.".into());
    }
    Ok(models)
}

/// Every model object on Google Gemini's catalog, across all pages:
/// `GET {base}models?pageSize=1000`, then `pageToken=<nextPageToken>`
/// until the catalog stops handing out a token (seq 735 — the list
/// was read as a single 50-model page, so later models were invisible
/// to both the picker and the tool-capability check). The page cap
/// and the repeated-token break keep a misbehaving catalog from
/// looping forever; what was collected by then is returned. The error
/// is the HTTP status when the catalog answered with one, `None` for
/// a transport / parse failure — the body is never surfaced.
async fn fetch_gemini_models(
    base_url: &str,
    api_key: &str,
) -> Result<Vec<serde_json::Value>, Option<StatusCode>> {
    const MAX_PAGES: usize = 20;
    let client = http_client(false).map_err(|_| None)?;
    let mut models: Vec<serde_json::Value> = Vec::new();
    let mut page_token: Option<String> = None;
    for _ in 0..MAX_PAGES {
        let mut url = format!("{base_url}models?pageSize=1000");
        if let Some(token) = &page_token {
            let encoded =
                percent_encoding::utf8_percent_encode(token, percent_encoding::NON_ALPHANUMERIC);
            url.push_str(&format!("&pageToken={encoded}"));
        }
        let response = client
            .get(&url)
            .header("x-goog-api-key", api_key)
            .send()
            .await
            .map_err(|_| None)?;
        if !response.status().is_success() {
            return Err(Some(response.status()));
        }
        let catalog: serde_json::Value = response.json().await.map_err(|_| None)?;
        let page = catalog.get("models").and_then(|m| m.as_array()).ok_or(None)?;
        models.extend(page.iter().cloned());
        let next = catalog
            .get("nextPageToken")
            .and_then(|t| t.as_str())
            .filter(|t| !t.is_empty())
            .map(str::to_string);
        match next {
            Some(token) if page_token.as_deref() != Some(token.as_str()) => {
                page_token = Some(token);
            }
            _ => break,
        }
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
/// no key is sent. Reached through `list_hosted_tool_models` (design
/// §1): no provider is added to chat tools without its own support
/// check.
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

/// Which models on Anthropic's catalog support tool calling, from the
/// authenticated `GET {base}models`. The catalog carries no
/// `supported_parameters` field, so the check is the list itself:
/// tool use is generally available across every current Claude model
/// (Anthropic, May 2024), so every listed text model is tool-capable
/// and anything the text filter drops is not. The API requires the
/// key in `x-api-key` (not Bearer) and the `anthropic-version`
/// header on every request — without the version header the request
/// is rejected even with a valid key. Best-effort like the OpenRouter
/// check: any failure returns `None` (unknown), never an error. The
/// key goes only to the provider's own models endpoint.
pub(crate) async fn list_anthropic_tool_models(base_url: &str, api_key: &str) -> Option<Vec<String>> {
    let response = http_client(false)
        .ok()?
        .get(format!("{base_url}models"))
        .header("x-api-key", api_key)
        .header("anthropic-version", "2023-06-01")
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let catalog: serde_json::Value = response.json().await.ok()?;
    let models = catalog.get("data")?.as_array()?;
    let mut tools: Vec<String> = models
        .iter()
        .filter_map(|model| model.get("id")?.as_str())
        .filter(|id| AiProvider::Anthropic.is_text_model(id))
        .map(str::to_string)
        .collect();
    tools.sort();
    tools.dedup();
    Some(tools)
}

/// Whether an OpenAI text model belongs to the legacy families that do not
/// accept function/tool calls (`gpt-3.5-turbo-instruct`, `o1-mini`, `o1-preview`).
fn is_legacy_non_tool_openai_model(id: &str) -> bool {
    let base = id.strip_prefix("ft:").unwrap_or(id);
    base.starts_with("gpt-3.5-turbo-instruct")
        || base.starts_with("o1-mini")
        || base.starts_with("o1-preview")
}

/// Which models on an OpenAI-compatible catalog support tool calling, from
/// the authenticated `GET {base}models` (`Authorization: Bearer <key>`). Keeps
/// text models for the requested provider (excluding OpenAI's legacy non-tool
/// families `o1-mini`, `o1-preview`, `gpt-3.5-turbo-instruct`). Best-effort:
/// any failure returns `None` (unknown) so a catalog hiccup degrades
/// gracefully to plain text instead of breaking connect.
pub(crate) async fn list_openai_compat_tool_models(
    provider: AiProvider,
    base_url: &str,
    api_key: &str,
) -> Option<Vec<String>> {
    let response = http_client(false)
        .ok()?
        .get(format!("{base_url}models"))
        .bearer_auth(api_key)
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let catalog: serde_json::Value = response.json().await.ok()?;
    let models = catalog.get("data")?.as_array()?;
    let mut tools: Vec<String> = models
        .iter()
        .filter_map(|model| model.get("id")?.as_str())
        .filter(|id| {
            provider.is_text_model(id)
                && !(provider == AiProvider::OpenAi && is_legacy_non_tool_openai_model(id))
        })
        .map(str::to_string)
        .collect();
    tools.sort();
    tools.dedup();
    Some(tools)
}

pub(crate) async fn list_openai_tool_models(base_url: &str, api_key: &str) -> Option<Vec<String>> {
    list_openai_compat_tool_models(AiProvider::OpenAi, base_url, api_key).await
}

/// Which models on Google Gemini's catalog support tool calling, from the
/// authenticated `GET {base}models` (`x-goog-api-key: <key>`), following
/// `nextPageToken` across every page (seq 735). Requires
/// `generateContent` when `supportedGenerationMethods` is listed, filters to
/// text Gemini models, and excludes deprecated `gemini-1.0` variants.
/// Best-effort like the other catalog checks: any failure is `None`.
pub(crate) async fn list_gemini_tool_models(base_url: &str, api_key: &str) -> Option<Vec<String>> {
    let models = fetch_gemini_models(base_url, api_key).await.ok()?;
    let mut tools: Vec<String> = models
        .iter()
        .filter(|model| {
            model
                .get("supportedGenerationMethods")
                .and_then(|methods| methods.as_array())
                .is_none_or(|methods| methods.iter().any(|m| m.as_str() == Some("generateContent")))
        })
        .filter_map(|model| {
            let raw = model.get("name")?.as_str()?;
            Some(raw.strip_prefix("models/").unwrap_or(raw))
        })
        .filter(|id| AiProvider::Gemini.is_text_model(id) && !id.starts_with("gemini-1.0"))
        .map(str::to_string)
        .collect();
    tools.sort();
    tools.dedup();
    Some(tools)
}

/// The per-provider tool-capability check behind `ai_connect_hosted`
/// and `ai_restore_hosted`: which of the provider's listed models the
/// chat may offer tools on (`None` = unknown, so the chat is
/// text-only). OpenRouter reads its public catalog; Anthropic, OpenAI,
/// Google Gemini, and OpenAI-compatible text catalogs (DeepSeek, Qwen,
/// Kimi, GLM, Muse) read their authenticated models lists; Custom
/// endpoints read as unknown until probed/explicitly checked.
pub(crate) async fn list_hosted_tool_models(
    provider: AiProvider,
    base_url: &str,
    api_key: &str,
) -> Option<Vec<String>> {
    match provider {
        AiProvider::OpenRouter => list_openrouter_tool_models(base_url).await,
        AiProvider::Anthropic => list_anthropic_tool_models(base_url, api_key).await,
        AiProvider::OpenAi => list_openai_tool_models(base_url, api_key).await,
        AiProvider::Gemini => list_gemini_tool_models(base_url, api_key).await,
        AiProvider::DeepSeek
        | AiProvider::Qwen
        | AiProvider::Kimi
        | AiProvider::Glm
        | AiProvider::Muse => list_openai_compat_tool_models(provider, base_url, api_key).await,
        AiProvider::Ollama | AiProvider::Custom => None,
    }
}

/// Translate the status code into a safe message. Provider bodies and
/// headers may echo request data and never reach the renderer or logs.
pub(crate) fn provider_error_message(error: &genai::Error, fallback: &str) -> String {
    status_error_message(error.status(), fallback)
}

fn status_error_message(status: Option<StatusCode>, fallback: &str) -> String {
    match status {
        Some(StatusCode::UNAUTHORIZED) => "The provider rejected the API key (401 Unauthorized). Check the key and reconnect.",
        Some(StatusCode::FORBIDDEN) => "The provider refused the request. Check the key's access.",
        Some(StatusCode::PAYMENT_REQUIRED) => "The provider needs billing or credits for this request.",
        Some(StatusCode::TOO_MANY_REQUESTS) => "The provider rate-limited the request. Wait a moment and try again.",
        Some(StatusCode::NOT_FOUND) => "The provider could not find the model or endpoint. Check the connection settings.",
        _ => fallback,
    }.into()
}

/// A tool input schema in the subset Gemini's function declarations
/// accept (seq 735). The MCP schemas are schemars output — full JSON
/// Schema — and Gemini's stricter function schema rejects keywords it
/// does not know (`additionalProperties`, `$schema`, …) and `format`
/// values outside its own list (`uint32`, `uuid`, …), which errored
/// every chat turn that offered tools. Strip the rejected keywords,
/// keep only Gemini's `format` values, and collapse the schemars
/// nullable-type pair (`["integer", "null"]`) to the plain type — an
/// optional argument stays omittable via `required`. Literal values
/// (`default`, `const`, `enum`, `examples`) are data, not schema, and
/// pass through untouched. Keys under `properties` and its kin are
/// argument names, not keywords, so they are never stripped or
/// treated as literals — only their schemas are sanitized. Other
/// providers keep the raw schema.
pub(crate) fn sanitize_schema_for_gemini(schema: &serde_json::Value) -> serde_json::Value {
    const STRIPPED_KEYS: [&str; 5] = [
        "$schema",
        "$id",
        "$comment",
        "additionalProperties",
        "unevaluatedProperties",
    ];
    const LITERAL_KEYS: [&str; 4] = ["default", "const", "enum", "examples"];
    // Keywords whose value is a map from a *name* to a schema: under
    // these, keys are argument/definition names, not schema keywords,
    // so keyword rules must never be applied to them — a tool argument
    // literally named `format` (six exist in the MCP args) is not the
    // `format` keyword, and one named `default` is not a literal.
    // Only each value is sanitized, as a schema.
    const NAME_MAP_KEYS: [&str; 4] = ["properties", "patternProperties", "$defs", "definitions"];
    const GEMINI_FORMATS: [&str; 8] = [
        "int32", "int64", "float", "double", "date", "date-time", "byte", "duration",
    ];
    match schema {
        serde_json::Value::Object(map) => {
            let mut out = serde_json::Map::with_capacity(map.len());
            for (key, value) in map {
                if STRIPPED_KEYS.contains(&key.as_str()) {
                    continue;
                }
                if key == "format" {
                    if value.as_str().is_some_and(|f| GEMINI_FORMATS.contains(&f)) {
                        out.insert(key.clone(), value.clone());
                    }
                    continue;
                }
                // Draft-4 boolean exclusive bounds: Gemini expects a
                // number, so a boolean one is dropped, not sent.
                if (key == "exclusiveMinimum" || key == "exclusiveMaximum") && value.is_boolean() {
                    continue;
                }
                if key == "type" {
                    if let Some(types) = value.as_array() {
                        let non_null: Vec<&serde_json::Value> =
                            types.iter().filter(|t| t.as_str() != Some("null")).collect();
                        if types.len() == 2 && non_null.len() == 1 {
                            out.insert(key.clone(), non_null[0].clone());
                            continue;
                        }
                    }
                }
                if NAME_MAP_KEYS.contains(&key.as_str()) {
                    if let serde_json::Value::Object(named) = value {
                        out.insert(
                            key.clone(),
                            serde_json::Value::Object(
                                named
                                    .iter()
                                    .map(|(name, subschema)| {
                                        (name.clone(), sanitize_schema_for_gemini(subschema))
                                    })
                                    .collect(),
                            ),
                        );
                        continue;
                    }
                }
                if LITERAL_KEYS.contains(&key.as_str()) {
                    out.insert(key.clone(), value.clone());
                } else {
                    out.insert(key.clone(), sanitize_schema_for_gemini(value));
                }
            }
            serde_json::Value::Object(out)
        }
        serde_json::Value::Array(items) => {
            serde_json::Value::Array(items.iter().map(sanitize_schema_for_gemini).collect())
        }
        other => other.clone(),
    }
}

/// Whether a provider failure is the model rejecting tool calling
/// itself (seq 735): catalog presence inferred tool support, but the
/// model refuses the tools at request time — "tools is not supported
/// with this model", Gemini's `INVALID_ARGUMENT` on the function
/// declarations, and their kin. The chat loop degrades such a turn to
/// text-only instead of erroring every turn. Classification only: the
/// provider body is read here to decide, and never surfaced or logged
/// (the surfaced text still comes from `provider_error_message`).
pub(crate) fn is_tool_rejection_error(error: &genai::Error) -> bool {
    let text = match error {
        genai::Error::ChatResponse { body, .. } => body.to_string(),
        genai::Error::ChatResponseGeneration { cause, response_body, .. } => {
            format!("{cause} {response_body}")
        }
        genai::Error::WebStream { cause, .. } => cause.clone(),
        genai::Error::HttpError { body, .. } => body.clone(),
        genai::Error::WebModelCall { webc_error, .. }
        | genai::Error::WebAdapterCall { webc_error, .. } => match webc_error {
            genai::webc::Error::ResponseFailedStatus { body, .. } => body.clone(),
            genai::webc::Error::ResponseFailedNotJson { body, .. } => body.clone(),
            genai::webc::Error::ResponseFailedInvalidJson { body, cause } => {
                format!("{cause} {body}")
            }
            other => other.to_string(),
        },
        other => other.to_string(),
    }
    .to_lowercase();
    let mentions_tools = [
        "tool",
        "function_call",
        "function calling",
        "functiondeclaration",
        "function_declaration",
        "function declaration",
    ]
    .iter()
    .any(|needle| text.contains(needle));
    if !mentions_tools {
        return false;
    }
    // Auth and rate-limit failures are never tool rejections, however
    // they are worded: degrading would only double-send the turn
    // text-only against the same wall.
    if matches!(
        error.status(),
        Some(StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN | StatusCode::TOO_MANY_REQUESTS)
    ) {
        return false;
    }
    // A rejection phrase is required in every case. A bare 400/422
    // that merely mentions tools (a malformed tool-call history, an
    // unknown tool name in the transcript, …) is a real error in this
    // request, not the model refusing tool calling — degrading it
    // would hide the failure and resend. Gemini's function-declaration
    // refusal carries `INVALID_ARGUMENT` / "unknown name", so it is
    // covered by the phrases below.
    [
        "not support",
        "unsupported",
        "not enabled",
        "not available for this model",
        "invalid argument",
        "invalid_argument",
        "unknown name",
    ]
    .iter()
    .any(|phrase| text.contains(phrase))
}

/// The most the provider's own error says about a failed reply, in a
/// form that is safe to show the user and to write to the local error
/// log. Provider bodies and headers may echo request data, so this
/// never returns a raw body, payload, or header: it extracts only the
/// safe piece of each error shape — the error event's own message, a
/// generation/stream cause, or the HTTP status line — and drops the
/// rest. `None` means the error carries no safe detail (the bare
/// fallback is all there is to say). Dec 5, 2026 (Smit: "see what went
/// wrong here"): a mid-stream failure showed only the fixed fallback
/// because the genai error's detail was discarded here.
fn provider_error_detail(error: &genai::Error) -> Option<String> {
    let detail = match error {
        // The SSE error event. OpenAI's streamer unwraps
        // `{"error": {...}}`, so the body IS the inner error object
        // (`{"message", "type", "code"}`); Anthropic's keeps the
        // `{"error": {"message", ...}}` nesting, and Bedrock's can
        // be `{"error": "<text>"}`. Only the message string is
        // taken — never the whole body.
        genai::Error::ChatResponse { body, .. } => {
            body.get("message")
                .and_then(|m| m.as_str())
                .or_else(|| body.get("error").and_then(|e| e.get("message")).and_then(|m| m.as_str()))
                .or_else(|| body.get("error").and_then(|e| e.as_str()))
                .map(str::to_string)?
        }
        // The generation failure carries the request payload and the
        // response body alongside the cause: only the cause is safe.
        genai::Error::ChatResponseGeneration { cause, .. } => cause.clone(),
        genai::Error::WebStream { cause, .. } => cause.clone(),
        genai::Error::HttpError { status, canonical_reason, .. } => {
            format!("HTTP {status} {canonical_reason}")
        }
        genai::Error::StreamResponseNotSse { status, content_type, .. } => {
            format!("HTTP {status}: the reply was not a stream ({content_type})")
        }
        genai::Error::WebModelCall { webc_error, .. }
        | genai::Error::WebAdapterCall { webc_error, .. } => match webc_error {
            // The webc Display embeds the response body; the status
            // line is the safe part.
            genai::webc::Error::ResponseFailedStatus { status, .. } => {
                let reason = status.canonical_reason().unwrap_or_default();
                if reason.is_empty() {
                    format!("HTTP {status}")
                } else {
                    format!("HTTP {status} {reason}")
                }
            }
            genai::webc::Error::Reqwest(err) => err.to_string(),
            genai::webc::Error::JsonValueExt(err) => err.to_string(),
            // ResponseFailedNotJson / ResponseFailedInvalidJson carry
            // the body in the error: nothing safe to show.
            _ => return None,
        },
        // Every other variant's Display carries no provider body or
        // request payload (request validation, auth, stream parsing,
        // client build, adapter support): the message itself is the
        // cause.
        other => other.to_string(),
    };
    Some(sanitize_error_detail(&detail))
}

/// Collapse a detail to one line and cap its length, so a long
/// provider message cannot flood the chat error line or the log.
fn sanitize_error_detail(detail: &str) -> String {
    const MAX_DETAIL_CHARS: usize = 300;
    let one_line: String = detail.split_whitespace().collect::<Vec<_>>().join(" ");
    if one_line.chars().count() <= MAX_DETAIL_CHARS {
        one_line
    } else {
        let mut out: String = one_line.chars().take(MAX_DETAIL_CHARS).collect();
        out.push('…');
        out
    }
}

/// The surfaced text for a failed reply: the status-mapped message (or
/// the fallback) plus the provider's own cause, when the error carries
/// one that is safe to show. A mapped status message already names the
/// failure, so the bare "HTTP <status>" detail is not repeated onto it.
pub(crate) fn provider_error_message_with_detail(error: &genai::Error, fallback: &str) -> String {
    let base = provider_error_message(error, fallback);
    let Some(detail) = provider_error_detail(error) else {
        return base;
    };
    if base.contains(&detail) {
        return base;
    }
    if base != fallback && detail.starts_with("HTTP ") {
        return base;
    }
    format!("{base} ({detail})")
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
        assert!(AiProvider::Anthropic.is_text_model("claude-sonnet-4-5"));
        assert!(!AiProvider::Anthropic.is_text_model("gpt-test"));
        // The shared non-text blocklist applies to Anthropic too (seq
        // 684): a `claude-` id that names a non-text kind is not a
        // text model, so the tool check never offers tools on it.
        assert!(!AiProvider::Anthropic.is_text_model("claude-embedding"));
        // Seq 696: Ember is a text model, so the catalog tool check
        // offers tools on it — pin both shipped ember ids.
        assert!(AiProvider::Muse.is_text_model("muse-ember-1.0"));
        assert!(AiProvider::Muse.is_text_model("muse-ember-1.1"));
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
    fn stream_error_names_the_provider_cause() {
        // Smit's Dec 5, 2026 case: OpenAI `gpt-6-luna`, prompt asked to
        // list tools + analyze the open project; the reply died
        // mid-stream with zero assistant text and the UI showed only
        // the bare fallback "The provider interrupted the reply." The
        // surfaced text must name the provider's own cause instead.
        // (genai's OpenAI streamer unwraps the SSE `{"error": ...}`
        // event, so the ChatResponse body is the inner error object.)
        let model = ModelIden::new(AdapterKind::OpenAI, "gpt-6-luna");
        let err = genai::Error::ChatResponse {
            model_iden: model.clone(),
            body: serde_json::json!({
                "message": "The model `gpt-6-luna` does not exist.",
                "type": "invalid_request_error",
                "code": "model_not_found",
            }),
        };
        // The old path returned the bare fallback for this error (its
        // status is None): that is the bug this pin records.
        assert_eq!(
            provider_error_message(&err, "The provider interrupted the reply."),
            "The provider interrupted the reply."
        );
        let message = provider_error_message_with_detail(&err, "The provider interrupted the reply.");
        assert!(message.contains("gpt-6-luna"), "a mid-stream error must name the provider's cause, got: {message}");
        assert!(
            message.starts_with("The provider interrupted the reply."),
            "the cause appends to the fallback, got: {message}"
        );

        // Anthropic's error event keeps the `{"error": {"message"}}`
        // nesting — the same cause must surface from there too.
        let err = genai::Error::ChatResponse {
            model_iden: model.clone(),
            body: serde_json::json!({
                "type": "error",
                "error": { "type": "overloaded_error", "message": "Overloaded" },
            }),
        };
        let message = provider_error_message_with_detail(&err, "The provider interrupted the reply.");
        assert!(message.contains("Overloaded"), "Anthropic error message must surface, got: {message}");

        // A generation failure carries the request payload and the
        // response body next to the cause: only the cause may surface.
        let err = genai::Error::ChatResponseGeneration {
            model_iden: model.clone(),
            request_payload: Box::new(serde_json::json!({"messages": [{"content": "SECRET-PROMPT"}]})),
            response_body: Box::new(serde_json::json!({"secret": "SECRET-BODY"})),
            cause: "connection reset".into(),
        };
        let message = provider_error_message_with_detail(&err, "The provider interrupted the reply.");
        assert!(message.contains("connection reset"), "the cause must surface, got: {message}");
        assert!(!message.contains("SECRET-PROMPT"), "request payload must never surface, got: {message}");
        assert!(!message.contains("SECRET-BODY"), "response body must never surface, got: {message}");

        // An unmapped HTTP status surfaces its status line, never the body.
        let err = genai::Error::HttpError {
            status: StatusCode::INTERNAL_SERVER_ERROR,
            canonical_reason: "Internal Server Error".into(),
            body: "SECRET-BODY".into(),
            headers: Box::default(),
        };
        let message = provider_error_message_with_detail(&err, "The provider interrupted the reply.");
        assert!(message.contains("HTTP 500"), "unmapped status must surface, got: {message}");
        assert!(!message.contains("SECRET-BODY"), "provider body must never surface, got: {message}");

        // A mapped status keeps its mapped message without a redundant
        // "HTTP <status>" repeat.
        let err = genai::Error::WebModelCall {
            model_iden: model.clone(),
            webc_error: genai::webc::Error::ResponseFailedStatus {
                status: StatusCode::TOO_MANY_REQUESTS,
                body: "SECRET-BODY".into(),
                headers: Box::default(),
            },
        };
        assert_eq!(
            provider_error_message_with_detail(&err, "The provider interrupted the reply."),
            "The provider rate-limited the request. Wait a moment and try again."
        );
        // ... while an unmapped one gains its status line.
        let err = genai::Error::WebModelCall {
            model_iden: model,
            webc_error: genai::webc::Error::ResponseFailedStatus {
                status: StatusCode::SERVICE_UNAVAILABLE,
                body: "SECRET-BODY".into(),
                headers: Box::default(),
            },
        };
        let message = provider_error_message_with_detail(&err, "The provider interrupted the reply.");
        assert!(message.contains("HTTP 503"), "unmapped webc status must surface, got: {message}");
        assert!(!message.contains("SECRET-BODY"), "provider body must never surface, got: {message}");

        // A plain genai failure with no provider body surfaces its own message.
        let err = genai::Error::NoChatResponse { model_iden: ModelIden::new(AdapterKind::OpenAI, "gpt-6-luna") };
        let message = provider_error_message_with_detail(&err, "The provider interrupted the reply.");
        assert!(message.contains("No chat response"), "plain genai cause must surface, got: {message}");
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
        // Seq 697: Ember supports every effort level; Spark/Wonder are
        // unverified and stay out, and the ember name alone does not
        // qualify another provider.
        assert!(AiProvider::Muse.supports_reasoning_effort("muse-ember-1.0"));
        assert!(AiProvider::Muse.supports_reasoning_effort("muse-ember-1.1"));
        assert!(!AiProvider::Muse.supports_reasoning_effort("muse-spark-1.1"));
        assert!(!AiProvider::Muse.supports_reasoning_effort("muse-spark-1.2"));
        assert!(!AiProvider::Muse.supports_reasoning_effort("muse-wonder-1.0"));
        assert!(!AiProvider::OpenAi.supports_reasoning_effort("muse-ember-1.1"));
        assert!(!AiProvider::Custom.supports_reasoning_effort("muse-ember-1.1"));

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

    /// The Anthropic tool-capability check (seq 684): the catalog has
    /// no `supported_parameters`, so the listed text models are the
    /// tool models — tool use is generally available across every
    /// current Claude model. The request must carry the key as
    /// `x-api-key` and the `anthropic-version` header the API requires
    /// on every request; a missing version header is rejected even
    /// with a valid key. Any catalog failure reads as unknown, never
    /// an error that breaks connect.
    #[tokio::test]
    async fn anthropic_tool_models_come_from_the_models_list() {
        let catalog = r#"{"data":[
            {"id":"claude-sonnet-4-5","created_at":"2025-09-29T00:00:00Z","display_name":"Claude Sonnet 4.5","type":"model"},
            {"id":"claude-haiku-4-5-20251001","created_at":"2025-10-01T00:00:00Z","display_name":"Claude Haiku 4.5","type":"model"},
            {"id":"claude-sonnet-4-5"},
            {"id":"gpt-test"},
            {"id":"claude-embedding"}
        ],"has_more":false,"first_id":"claude-sonnet-4-5","last_id":"claude-embedding"}"#;
        let router = Router::new().route(
            "/models",
            get(move |request: Request| async move {
                // The two headers the Anthropic API insists on — the
                // ones most people get wrong on their first attempt.
                assert_eq!(request.headers()["x-api-key"], "test-only");
                assert_eq!(request.headers()["anthropic-version"], "2023-06-01");
                ([(header::CONTENT_TYPE, "application/json")], catalog)
            }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/", listener.local_addr().unwrap());
        let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
        let tools = list_anthropic_tool_models(&base, "test-only").await.expect("catalog reads");
        assert_eq!(tools, ["claude-haiku-4-5-20251001", "claude-sonnet-4-5"]);
        server.abort();

        // A failing catalog is unknown, not an error: the chat still
        // connects, just without tools.
        let failing = Router::new().route(
            "/models",
            get(move || async move { (axum::http::StatusCode::UNAUTHORIZED, "bad key") }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/", listener.local_addr().unwrap());
        let server = tokio::spawn(async move { axum::serve(listener, failing).await.unwrap() });
        assert_eq!(list_anthropic_tool_models(&base, "test-only").await, None);
        server.abort();
        // An unreachable catalog is unknown the same way.
        assert_eq!(list_anthropic_tool_models("http://127.0.0.1:1/", "test-only").await, None);
    }

    /// The dispatcher behind connect/restore: OpenRouter keeps its
    /// public-catalog check, Anthropic gets the authenticated models
    /// list, and a provider with no check of its own reads as unknown
    /// without ever touching the network.
    #[tokio::test]
    async fn hosted_tool_models_dispatch_per_provider() {
        let catalog = r#"{"data":[
            {"id":"claude-sonnet-4-5"},
            {"id":"gpt-test"}
        ],"has_more":false}"#;
        let router = Router::new().route(
            "/models",
            get(move |request: Request| async move {
                assert_eq!(request.headers()["x-api-key"], "test-only");
                ([(header::CONTENT_TYPE, "application/json")], catalog)
            }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/", listener.local_addr().unwrap());
        let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
        assert_eq!(
            list_hosted_tool_models(AiProvider::Anthropic, &base, "test-only").await,
            Some(vec!["claude-sonnet-4-5".to_string()])
        );
        server.abort();

        let openai_catalog = r#"{"data":[{"id":"gpt-4o"},{"id":"gpt-5"},{"id":"o1-mini"}]}"#;
        let openai_router = Router::new().route(
            "/models",
            get(move |request: Request| async move {
                assert_eq!(request.headers()["authorization"], "Bearer test-only");
                ([(header::CONTENT_TYPE, "application/json")], openai_catalog)
            }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/", listener.local_addr().unwrap());
        let server = tokio::spawn(async move { axum::serve(listener, openai_router).await.unwrap() });
        assert_eq!(
            list_hosted_tool_models(AiProvider::OpenAi, &base, "test-only").await,
            Some(vec!["gpt-4o".to_string(), "gpt-5".to_string()])
        );
        server.abort();

        let gemini_catalog = r#"{"models":[
            {"name":"models/gemini-2.5-pro","supportedGenerationMethods":["generateContent"]},
            {"name":"models/gemini-embedding-001","supportedGenerationMethods":["embedContent"]}
        ]}"#;
        let gemini_router = Router::new().route(
            "/models",
            get(move |request: Request| async move {
                assert_eq!(request.headers()["x-goog-api-key"], "test-only");
                ([(header::CONTENT_TYPE, "application/json")], gemini_catalog)
            }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/", listener.local_addr().unwrap());
        let server = tokio::spawn(async move { axum::serve(listener, gemini_router).await.unwrap() });
        assert_eq!(
            list_hosted_tool_models(AiProvider::Gemini, &base, "test-only").await,
            Some(vec!["gemini-2.5-pro".to_string()])
        );
        server.abort();

        // Custom endpoints remain unknown (`None`) with no request made — an
        // unreachable base must still answer at once.
        assert_eq!(
            list_hosted_tool_models(AiProvider::Custom, "http://127.0.0.1:1/", "test-only").await,
            None
        );
    }

    #[tokio::test]
    async fn openai_tool_models_come_from_the_models_list() {
        let catalog = r#"{"data":[
            {"id":"gpt-4o"},
            {"id":"gpt-5"},
            {"id":"o3-mini"},
            {"id":"ft:gpt-4o:lab"},
            {"id":"gpt-4o"},
            {"id":"gpt-realtime"},
            {"id":"gpt-3.5-turbo-instruct"},
            {"id":"o1-mini"},
            {"id":"o1-preview-2024-09-12"},
            {"id":"claude-sonnet-4-5"}
        ]}"#;
        let router = Router::new().route(
            "/models",
            get(move |request: Request| async move {
                assert_eq!(request.headers()["authorization"], "Bearer test-only");
                ([(header::CONTENT_TYPE, "application/json")], catalog)
            }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/", listener.local_addr().unwrap());
        let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
        let tools = list_openai_tool_models(&base, "test-only").await.expect("catalog reads");
        assert_eq!(tools, ["ft:gpt-4o:lab", "gpt-4o", "gpt-5", "o3-mini"]);
        server.abort();

        let failing = Router::new().route(
            "/models",
            get(move || async move { (axum::http::StatusCode::UNAUTHORIZED, "bad key") }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/", listener.local_addr().unwrap());
        let server = tokio::spawn(async move { axum::serve(listener, failing).await.unwrap() });
        assert_eq!(list_openai_tool_models(&base, "test-only").await, None);
        server.abort();
        assert_eq!(list_openai_tool_models("http://127.0.0.1:1/", "test-only").await, None);
    }

    #[tokio::test]
    async fn gemini_tool_models_come_from_the_models_list() {
        let catalog = r#"{"models":[
            {"name":"models/gemini-2.5-pro","supportedGenerationMethods":["generateContent","countTokens"]},
            {"name":"models/gemini-2.5-flash","supportedGenerationMethods":["generateContent"]},
            {"name":"models/gemini-2.5-pro","supportedGenerationMethods":["generateContent"]},
            {"name":"models/gemini-embedding-001","supportedGenerationMethods":["embedContent"]},
            {"name":"models/gemini-2.0-flash-live","supportedGenerationMethods":["bidiGenerateContent"]},
            {"name":"models/gemini-1.0-pro","supportedGenerationMethods":["generateContent"]},
            {"name":"models/gemini-2.5-flash-nogenerate","supportedGenerationMethods":["countTokens"]}
        ]}"#;
        let router = Router::new().route(
            "/models",
            get(move |request: Request| async move {
                assert_eq!(request.headers()["x-goog-api-key"], "test-only");
                ([(header::CONTENT_TYPE, "application/json")], catalog)
            }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/", listener.local_addr().unwrap());
        let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
        let tools = list_gemini_tool_models(&base, "test-only").await.expect("catalog reads");
        assert_eq!(tools, ["gemini-2.5-flash", "gemini-2.5-pro"]);
        server.abort();

        let failing = Router::new().route(
            "/models",
            get(move || async move { (axum::http::StatusCode::UNAUTHORIZED, "bad key") }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/", listener.local_addr().unwrap());
        let server = tokio::spawn(async move { axum::serve(listener, failing).await.unwrap() });
        assert_eq!(list_gemini_tool_models(&base, "test-only").await, None);
        server.abort();
        assert_eq!(list_gemini_tool_models("http://127.0.0.1:1/", "test-only").await, None);
    }

    /// Seq 735: Gemini pages its catalog (50 by default) and the list
    /// was read as one page — models past page one were invisible to
    /// the picker and never offered tools. Both listings now follow
    /// `nextPageToken` until exhausted, with the opaque token
    /// percent-encoded into `pageToken`.
    #[tokio::test]
    async fn gemini_model_lists_follow_next_page_token() {
        use std::sync::{
            atomic::{AtomicUsize, Ordering},
            Arc,
        };
        let requests = Arc::new(AtomicUsize::new(0));
        let counted = requests.clone();
        let router = Router::new().route(
            "/models",
            get(move |request: Request| {
                let counted = counted.clone();
                async move {
                    assert_eq!(request.headers()["x-goog-api-key"], "test-only");
                    counted.fetch_add(1, Ordering::SeqCst);
                    let query = request.uri().query().unwrap_or_default().to_string();
                    let catalog = if query.contains("pageToken=") {
                        // The token is opaque and may carry reserved
                        // characters; it must arrive percent-encoded.
                        assert!(
                            query.contains("pageToken=tok%2F2%2B%3D"),
                            "pageToken must be percent-encoded, got query: {query}"
                        );
                        r#"{"models":[
                            {"name":"models/gemini-2.5-flash","supportedGenerationMethods":["generateContent"]},
                            {"name":"models/gemini-embedding-001","supportedGenerationMethods":["embedContent"]}
                        ]}"#
                    } else {
                        r#"{"models":[
                            {"name":"models/gemini-2.5-pro","supportedGenerationMethods":["generateContent"]}
                        ],"nextPageToken":"tok/2+="}"#
                    };
                    ([(header::CONTENT_TYPE, "application/json")], catalog)
                }
            }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/", listener.local_addr().unwrap());
        let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });

        // The tool-capability list sees page two's model.
        let tools = list_gemini_tool_models(&base, "test-only").await.expect("catalog reads");
        assert_eq!(tools, ["gemini-2.5-flash", "gemini-2.5-pro"]);
        assert_eq!(requests.load(Ordering::SeqCst), 2, "both pages must be fetched");

        // The connect-time model list paginates the same way (genai's
        // own Gemini listing reads one page only).
        let client = ai_client(false).unwrap();
        let models = list_hosted_models(
            &client,
            AiProvider::Gemini,
            Endpoint::from_owned(base.clone()),
            AuthData::from_single("test-only"),
        )
        .await
        .expect("catalog reads");
        assert_eq!(models, ["gemini-2.5-flash", "gemini-2.5-pro"]);
        assert_eq!(requests.load(Ordering::SeqCst), 4, "the hosted list must fetch both pages too");
        server.abort();
    }

    /// Seq 735: a representative schemars MCP tool schema — `$schema`,
    /// `additionalProperties`, unsupported `format` values, a nullable
    /// type pair — sanitizes to the subset Gemini's function
    /// declarations accept, while supported keywords and literal
    /// values survive untouched.
    #[test]
    fn gemini_schema_sanitizer_strips_rejected_keywords() {
        let raw = serde_json::json!({
            "$schema": "https://json-schema.org/draft/2020-12/schema",
            "title": "ReadTableSummaryArgs",
            "type": "object",
            "properties": {
                "table_id": { "type": "string", "format": "uuid" },
                "max_rows": { "type": ["integer", "null"], "format": "uint32", "minimum": 0 },
                "threshold": { "type": "number", "format": "double" },
                "since": { "type": "string", "format": "date-time" },
                "options": {
                    "type": "object",
                    "additionalProperties": { "type": "string" },
                    "properties": { "mode": { "type": "string", "enum": ["a", "b"], "default": "a" } }
                },
                "tags": { "type": "array", "items": { "type": "string", "format": "uri" } }
            },
            "required": ["table_id"],
            "additionalProperties": false
        });
        let clean = sanitize_schema_for_gemini(&raw);
        assert_eq!(
            clean,
            serde_json::json!({
                "title": "ReadTableSummaryArgs",
                "type": "object",
                "properties": {
                    "table_id": { "type": "string" },
                    "max_rows": { "type": "integer", "minimum": 0 },
                    "threshold": { "type": "number", "format": "double" },
                    "since": { "type": "string", "format": "date-time" },
                    "options": {
                        "type": "object",
                        "properties": { "mode": { "type": "string", "enum": ["a", "b"], "default": "a" } }
                    },
                    "tags": { "type": "array", "items": { "type": "string" } }
                },
                "required": ["table_id"]
            })
        );
        // Literal data is not schema: a default that happens to carry
        // a stripped keyword as data passes through untouched.
        let literal = serde_json::json!({
            "type": "object",
            "properties": { "filter": { "type": "object", "default": { "additionalProperties": false } } }
        });
        assert_eq!(sanitize_schema_for_gemini(&literal), literal);
        // Sweep 114: keys under `properties` are argument names, not
        // keywords. An argument named `format` must survive (six real
        // MCP args are named that), and one named `default` is a
        // schema to sanitize, not a literal to pass through — its
        // nested `additionalProperties` still strips and its own
        // `format`-named property still survives. Same for the other
        // name maps (`$defs` here).
        let named = serde_json::json!({
            "type": "object",
            "properties": {
                "format": { "type": "string", "enum": ["hlx", "prism", "pzfx"] },
                "default": {
                    "type": "object",
                    "additionalProperties": false,
                    "properties": { "format": { "type": "string", "format": "uuid" } }
                }
            },
            "$defs": {
                "format": { "type": "string", "format": "date-time" },
                "additionalProperties": { "type": "boolean" }
            },
            "required": ["format"]
        });
        assert_eq!(
            sanitize_schema_for_gemini(&named),
            serde_json::json!({
                "type": "object",
                "properties": {
                    "format": { "type": "string", "enum": ["hlx", "prism", "pzfx"] },
                    "default": {
                        "type": "object",
                        "properties": { "format": { "type": "string" } }
                    }
                },
                "$defs": {
                    "format": { "type": "string", "format": "date-time" },
                    "additionalProperties": { "type": "boolean" }
                },
                "required": ["format"]
            })
        );
    }

    /// Seq 735: the tool-rejection classifier behind the text-only
    /// degradation — provider refusals of tool calling itself match;
    /// auth, rate-limit, and unrelated failures do not.
    #[test]
    fn tool_rejection_classifier_matches_only_tool_refusals() {
        let model = ModelIden::new(AdapterKind::OpenAI, "acme-chat");
        let rejection = |status: StatusCode, body: &str| genai::Error::WebModelCall {
            model_iden: model.clone(),
            webc_error: genai::webc::Error::ResponseFailedStatus {
                status,
                body: body.to_string(),
                headers: Box::default(),
            },
        };
        // OpenAI-compatible refusal.
        assert!(is_tool_rejection_error(&rejection(
            StatusCode::BAD_REQUEST,
            r#"{"error":{"message":"tools is not supported with this model"}}"#,
        )));
        // Gemini's invalid-argument on the function declarations.
        assert!(is_tool_rejection_error(&rejection(
            StatusCode::BAD_REQUEST,
            r#"{"error":{"code":400,"message":"Invalid JSON payload received. Unknown name \"additionalProperties\" at 'tools[0].function_declarations[0].parameters': Cannot find field.","status":"INVALID_ARGUMENT"}}"#,
        )));
        // A refusal with no HTTP status still matches on its wording.
        let streamed = genai::Error::ChatResponse {
            model_iden: model.clone(),
            body: serde_json::json!({ "message": "Function calling is not enabled for this model" }),
        };
        assert!(is_tool_rejection_error(&streamed));
        // Auth and rate-limit failures are not tool rejections, even
        // when the body mentions tools.
        assert!(!is_tool_rejection_error(&rejection(
            StatusCode::UNAUTHORIZED,
            r#"{"error":{"message":"invalid api key for tool access"}}"#,
        )));
        assert!(!is_tool_rejection_error(&rejection(
            StatusCode::TOO_MANY_REQUESTS,
            r#"{"error":{"message":"rate limit exceeded for tool requests"}}"#,
        )));
        // An unrelated bad request does not degrade the turn.
        assert!(!is_tool_rejection_error(&rejection(
            StatusCode::BAD_REQUEST,
            r#"{"error":{"message":"context length exceeded"}}"#,
        )));
        // Sweep 114: a bare 400/422 that mentions tools but carries no
        // rejection phrase is a malformed request (here, tool-call
        // history), not the model refusing tool calling — it must
        // surface, not degrade and double-send.
        assert!(!is_tool_rejection_error(&rejection(
            StatusCode::BAD_REQUEST,
            r#"{"error":{"message":"messages with role 'tool' must follow an assistant tool_calls message"}}"#,
        )));
        assert!(!is_tool_rejection_error(&rejection(
            StatusCode::UNPROCESSABLE_ENTITY,
            r#"{"error":{"message":"tool_call_id does not match any tool call"}}"#,
        )));
        // Sweep 114: auth/rate-limit statuses never classify, even
        // with rejection wording — the retry would hit the same wall.
        for status in [
            StatusCode::UNAUTHORIZED,
            StatusCode::FORBIDDEN,
            StatusCode::TOO_MANY_REQUESTS,
        ] {
            assert!(!is_tool_rejection_error(&rejection(
                status,
                r#"{"error":{"message":"tools is not supported with this model"}}"#,
            )));
        }
    }

    #[tokio::test]
    async fn openai_compat_providers_tool_models_dispatch() {
        let cases: &[(AiProvider, &str, &[&str])] = &[
            (
                AiProvider::DeepSeek,
                r#"{"data":[{"id":"deepseek-chat"},{"id":"deepseek-reasoner"},{"id":"deepseek-embedding"},{"id":"gpt-4o"}]}"#,
                &["deepseek-chat", "deepseek-reasoner"],
            ),
            (
                AiProvider::Qwen,
                r#"{"data":[{"id":"qwen-plus"},{"id":"qwen-max"},{"id":"qwen-audio-turbo"}]}"#,
                &["qwen-max", "qwen-plus"],
            ),
            (
                AiProvider::Kimi,
                r#"{"data":[{"id":"kimi-k2"},{"id":"moonshot-v1-8k"},{"id":"kimi-tts"}]}"#,
                &["kimi-k2", "moonshot-v1-8k"],
            ),
            (
                AiProvider::Glm,
                r#"{"data":[{"id":"glm-4-plus"},{"id":"glm-4-tts"}]}"#,
                &["glm-4-plus"],
            ),
            (
                AiProvider::Muse,
                r#"{"data":[{"id":"muse-wonder"},{"id":"muse-transcribe"}]}"#,
                &["muse-wonder"],
            ),
        ];

        for &(provider, catalog, expected) in cases {
            let body = catalog.to_string();
            let router = Router::new().route(
                "/models",
                get(move |request: Request| {
                    let body = body.clone();
                    async move {
                        assert_eq!(request.headers()["authorization"], "Bearer test-only");
                        ([(header::CONTENT_TYPE, "application/json")], body)
                    }
                }),
            );
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let base = format!("http://{}/", listener.local_addr().unwrap());
            let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
            let tools = list_hosted_tool_models(provider, &base, "test-only")
                .await
                .expect("catalog reads");
            let want: Vec<String> = expected.iter().map(|s| (*s).to_string()).collect();
            assert_eq!(tools, want, "provider {provider:?}");
            server.abort();
            assert_eq!(list_hosted_tool_models(provider, "http://127.0.0.1:1/", "test-only").await, None);
        }
    }
}
