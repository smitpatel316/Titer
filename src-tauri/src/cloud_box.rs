// Box provider (v2 backlog item 75, Box first). Custom App → User
// Authentication (OAuth 2.0). See docs/cloud-storage-box.md for the full
// design, the PKCE verdict, and the open decisions.
//
// ── Box PKCE verdict (verified 2026-11-13, Box's own sources) ──────────
// Box's authorization-server metadata
// (https://account.box.com/.well-known/oauth-authorization-server, fetched
// live) says BOTH:
//   "code_challenge_methods_supported": ["S256"]   — PKCE challenges accepted
//   "token_endpoint_auth_methods_supported":
//       ["client_secret_basic", "client_secret_post"]  — NO "none"
// So a PKCE challenge is accepted, but a secret-less public-client flow can
// NEVER complete: every token call (authorization_code AND refresh_token)
// mandates a client secret. The research doc's "public client, no client
// secret in the binary" design does not hold for Box, and no PKCE-only auth
// is built here. Instead this module implements Box's documented
// confidential-client authorization-code flow, with the PKCE S256 challenge
// kept as defence-in-depth (it protects the code on the loopback redirect,
// and Box advertises it), and the client secret sourced ONLY from:
//   (a) the Titer broker (`BOX_BROKER_URL`) — the default: the broker holds
//       the shared app's secret and exchanges codes / refreshes tokens, so
//       no secret ships in the app. The broker's client id comes from
//       `GET /config` per session, in memory only, never stored — a client
//       id is public, not a secret.
//   (b) BYO credentials — the user pastes their own Box app's client id +
//       secret in Settings → Connected Storage, stored in the OS keychain.
//       Used when the broker is unreachable, and for refreshes of tokens
//       the BYO credentials issued (Box refresh tokens are bound to the
//       issuing client id + secret — see `TokenSet::issued_via_broker`).
// No client secret is shipped in the app, and no Box developer app was
// created for this work. `BOX_CLIENT_ID` below is a clearly-marked
// placeholder, never a real id.
// ── Other Box facts used here ───────────────────────────────────────────
// - Access tokens live 60 min; refresh tokens 60 days and are SINGLE-USE:
//   the new refresh token is stored on every refresh, without exception.
// - Authorization codes expire after 30 seconds: the loopback exchange runs
//   immediately after capture.
// - Direct uploads cap at 50 MB (never binds for .hlx/.prism, kilobytes).
// - Download is a redirect to dl.boxcloud.com; reqwest follows it and drops
//   the Authorization header on the cross-host hop, as it should.
// - Conditional upload: Box honours `If-Match: <etag>` on a new-version
//   upload (412 on mismatch). The conflict token the file layer carries is
//   the file's `version_number` (+ sha1); this module translates it to the
//   current etag with a metadata read at save time, so the upload itself
//   stays conditional — no lost update between the check and the write.
//   A missing etag refuses the save instead of sending an unconditional
//   write (Box normally always returns one).
// - Enterprise tenants may require a Box Admin to enable an unpublished
//   OAuth app (UCSF check: settled by submitting the app, or one email
//   from Mansi to UCSF IT). Code must not depend on the answer.

use crate::cloud::{
    load_byo_credentials, load_tokens, new_pkce, new_state, save_tokens, url_encode, wait_for_code, ByoCredentials,
    CloudAccount, CloudError, CloudProvider, RemoteDownload, RemoteEntry, RemoteVersion, TokenSet,
};
use async_trait::async_trait;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use serde::Deserialize;
use std::net::TcpListener;

const BOX_AUTHORIZE_URL: &str = "https://account.box.com/api/oauth2/authorize";
const BOX_TOKEN_URL: &str = "https://api.box.com/oauth2/token";
const BOX_REVOKE_URL: &str = "https://api.box.com/oauth2/revoke";
const BOX_API: &str = "https://api.box.com/2.0";
const BOX_UPLOAD_API: &str = "https://upload.box.com/api/2.0";

/// Scopes requested at connect. `root_readwrite` is the feature as
/// described (open/edit/save anywhere the user can); `root_readonly` is the
/// read-only shape, used only if a read-only mode is ever offered.
pub const BOX_SCOPE_READWRITE: &str = "root_readwrite";
pub const BOX_SCOPE_READONLY: &str = "root_readonly";

/// Direct-upload cap, bytes (Box: 50 MB). Upload sessions are a later slice.
pub const BOX_DIRECT_UPLOAD_MAX: u64 = 50 * 1024 * 1024;

/// Folder-listing page size, entries. Box caps a page at 1,000; `list()`
/// pages through with `offset` instead of stopping there.
const BOX_LIST_PAGE_SIZE: usize = 1000;

/// Placeholder, NEVER a real client id. The real id comes from the Box app
/// Smit's call creates (research §7 Q2), via BYO credentials or the broker.
pub const BOX_CLIENT_ID_PLACEHOLDER: &str = "YOUR_BOX_CLIENT_ID";

/// The Titer token broker: a tiny server holding the shared Box app's
/// client secret and exchanging codes for tokens, so no secret ships in the
/// app. Live at box-broker.smitpatel.net (broker lane, deployed on the Pi).
/// The client id comes from `GET /config` per session, in memory only.
/// `TITER_BOX_BROKER_URL` (when set, non-empty) overrides this — dev/test
/// only, so tests can point at a local mock broker.
pub const BOX_BROKER_URL: Option<&str> = Some("https://box-broker.smitpatel.net");

/// How long a broker probe may take before connect falls back to BYO (or
/// reports the outage). The broker is a fast local-ish hop; 5 s bounds the
/// wait so a dead broker never hangs the Settings dialog.
const BROKER_PROBE_TIMEOUT_SECS: u64 = 5;

/// The broker base URL in effect: the env override first, then the
/// compiled-in URL. Tests set the env var to a mock broker.
fn broker_base_url() -> Option<String> {
    match std::env::var("TITER_BOX_BROKER_URL") {
        Ok(url) if !url.trim().is_empty() => Some(url.trim().to_string()),
        _ => BOX_BROKER_URL.map(str::to_string),
    }
}

/// The Box API base URL in effect: the env override first, then the
/// compiled-in URL — the same pattern as `broker_base_url`, and the
/// paging test's seam: `TITER_BOX_API_BASE` (when set, non-empty)
/// points `list()` at a local mock Box API. Production never sets it,
/// so live calls always go to api.box.com. Only `list()` reads this;
/// every other call uses `BOX_API` directly.
fn box_api_base() -> String {
    match std::env::var("TITER_BOX_API_BASE") {
        Ok(url) if !url.trim().is_empty() => url.trim().trim_end_matches('/').to_string(),
        _ => BOX_API.to_string(),
    }
}

/// Whether a broker is configured at all (URL set). Reachability is a
/// separate, live question — see `broker_available`.
pub fn broker_configured() -> bool {
    broker_base_url().is_some()
}

/// Live probe: does the broker answer `GET /config` right now? Used by the
/// Settings status line. A failure here is "unreachable", never a crash.
pub async fn broker_available() -> bool {
    let Some(base) = broker_base_url() else { return false };
    let Ok(http) = http_client() else { return false };
    broker_config(&http, &base).await.is_ok()
}

/// Where the client secret comes from for this connect.
#[derive(Debug, Clone, PartialEq, Eq)]
enum SecretSource {
    /// The user's own Box app credentials, from the OS keychain.
    Byo,
    /// The Titer broker (client id from /config, secret never leaves it).
    Broker,
}

/// What a connect uses: either the user's own credentials, or the broker's
/// client id (in memory only — never stored, never in the keychain).
#[derive(Debug, Clone, PartialEq, Eq)]
enum ResolvedCredentials {
    Byo(ByoCredentials),
    Broker { client_id: String },
}

impl ResolvedCredentials {
    fn client_id(&self) -> &str {
        match self {
            ResolvedCredentials::Byo(creds) => &creds.client_id,
            ResolvedCredentials::Broker { client_id } => client_id,
        }
    }

    fn source(&self) -> SecretSource {
        match self {
            ResolvedCredentials::Byo(_) => SecretSource::Byo,
            ResolvedCredentials::Broker { .. } => SecretSource::Broker,
        }
    }
}

/// The broker's `GET /config` answer: the shared app's client id (public).
#[derive(Debug, Deserialize)]
struct BrokerConfig {
    client_id: String,
}

/// One broker probe: `GET {base}/config` with a short timeout. A connect
/// error or timeout is the broker being unreachable (`Offline`); a non-200
/// or unreadable body is a broker problem (`Provider`).
async fn broker_config(http: &reqwest::Client, base_url: &str) -> Result<BrokerConfig, CloudError> {
    let url = format!("{base_url}/config");
    let response = http
        .get(&url)
        .timeout(std::time::Duration::from_secs(BROKER_PROBE_TIMEOUT_SECS))
        .send()
        .await
        .map_err(CloudError::from_http)?;
    let status = response.status();
    if !status.is_success() {
        return Err(CloudError::provider("The Titer Box broker returned an error."));
    }
    response.json::<BrokerConfig>().await.map_err(|_| {
        CloudError::provider("The Titer Box broker returned a configuration Titer couldn't read.")
    })
}

/// Resolves the credentials for a connect, against `broker_url` (`None` =
/// no broker configured). Precedence, unless `prefer_byo` is set: broker
/// first — probe `/config` with a short timeout; if it answers, the shared
/// app is the path. If the broker is unreachable, fall back to BYO when the
/// user has credentials saved; if neither is available, the error names the
/// broker outage AND the BYO alternative, so the user knows both halves.
///
/// With `prefer_byo` set (Settings → "Always use my own Box app"), the
/// broker is never probed: a tenant that hasn't enabled the shared Titer
/// app would otherwise hit a Box-side app-not-enabled error at authorize
/// time, with no way around it in-app. BYO credentials are required — there
/// is deliberately no silent fallback to the broker, or the preference
/// would do nothing. `load_byo` is a closure (not a direct keychain read)
/// so tests can inject credentials without a keychain.
async fn resolve_credentials_with(
    broker_url: Option<String>,
    http: &reqwest::Client,
    prefer_byo: bool,
    load_byo: impl Fn() -> Result<Option<ByoCredentials>, CloudError>,
) -> Result<ResolvedCredentials, CloudError> {
    if prefer_byo {
        if let Some(creds) = load_byo()? {
            return Ok(ResolvedCredentials::Byo(creds));
        }
        return Err(CloudError::NotConfigured {
            message: "Box isn't configured yet: you asked to use your own Box app, but no Box app credentials are saved. Add them in Settings → Connected Storage (they stay in the OS keychain), or turn off \"Always use my own Box app\" to use the Titer Box app instead.".into(),
        });
    }
    if let Some(base) = broker_url {
        match broker_config(http, &base).await {
            Ok(config) => return Ok(ResolvedCredentials::Broker { client_id: config.client_id }),
            Err(broker_err) => {
                if let Some(creds) = load_byo()? {
                    return Ok(ResolvedCredentials::Byo(creds));
                }
                let broker_note = match broker_err {
                    CloudError::Offline { .. } => {
                        "the Titer Box broker couldn't be reached (check the network, or the broker may be down)"
                    }
                    _ => "the Titer Box broker returned an error",
                };
                return Err(CloudError::NotConfigured {
                    message: format!(
                        "Box isn't configured yet: {broker_note}, and no Box app credentials are saved. Add your own Box app's client ID and secret in Settings → Connected Storage (they stay in the OS keychain) to connect anyway, or try again once the broker is back."
                    ),
                });
            }
        }
    }
    if let Some(creds) = load_byo()? {
        return Ok(ResolvedCredentials::Byo(creds));
    }
    Err(CloudError::NotConfigured {
        message: "Box isn't configured yet: no Box app credentials are saved. Add your own Box app's client ID and secret in Settings → Connected Storage (they stay in the OS keychain).".into(),
    })
}

async fn resolve_credentials(http: &reqwest::Client, prefer_byo: bool) -> Result<ResolvedCredentials, CloudError> {
    resolve_credentials_with(broker_base_url(), http, prefer_byo, || load_byo_credentials("box")).await
}

/// The token endpoint's answer.
#[derive(Debug, Deserialize)]
struct BoxTokenResponse {
    access_token: String,
    refresh_token: Option<String>,
    expires_in: Option<u64>,
    #[allow(dead_code)]
    token_type: Option<String>,
}

/// A Box file or folder, as the API returns it (snake_case, as Box sends).
#[derive(Debug, Clone, Deserialize)]
struct BoxItem {
    id: String,
    #[serde(rename = "type")]
    kind: String,
    name: String,
    size: Option<u64>,
    modified_at: Option<String>,
    sha1: Option<String>,
    etag: Option<String>,
    version_number: Option<String>,
    path_collection: Option<BoxPathCollection>,
    parent: Option<BoxParent>,
}

#[derive(Debug, Clone, Deserialize)]
struct BoxParent {
    id: String,
    #[allow(dead_code)]
    name: String,
}

#[derive(Debug, Clone, Deserialize)]
struct BoxPathCollection {
    entries: Vec<BoxPathEntry>,
}

#[derive(Debug, Clone, Deserialize)]
struct BoxPathEntry {
    #[allow(dead_code)]
    id: String,
    name: String,
}

#[derive(Debug, Deserialize)]
struct BoxListResponse {
    /// Total entries in the folder, across all pages. Box returns it on
    /// folder listings; upload answers reuse this struct and omit it.
    #[serde(default)]
    total_count: Option<u64>,
    entries: Vec<BoxItem>,
}

#[derive(Debug, Deserialize)]
struct BoxUser {
    id: String,
    login: String,
    name: String,
}

#[derive(Debug, Deserialize)]
struct BoxVersionEntry {
    id: String,
    sha1: Option<String>,
    modified_at: Option<String>,
}

#[derive(Debug, Deserialize)]
struct BoxVersionsResponse {
    entries: Vec<BoxVersionEntry>,
}

impl BoxItem {
    /// Display path from the parent chain ("/Research/Data.hlx"). Root items
    /// have an empty parent chain — Box names the root "All Files" (id "0"),
    /// which is not part of a path.
    fn display_path(&self) -> String {
        let mut parts: Vec<&str> = self
            .path_collection
            .as_ref()
            .map(|c| c.entries.iter().filter(|e| e.id != "0").map(|e| e.name.as_str()).collect())
            .unwrap_or_default();
        parts.push(&self.name);
        format!("/{}", parts.join("/"))
    }

    fn to_entry(&self) -> RemoteEntry {
        RemoteEntry {
            id: self.id.clone(),
            kind: self.kind.clone(),
            name: self.name.clone(),
            path: self.display_path(),
            size: self.size,
            modified_at: self.modified_at.clone(),
            version: if self.kind == "file" { self.version_number.clone() } else { None },
            sha1: self.sha1.clone(),
            parent_id: self.parent.as_ref().map(|p| p.id.clone()),
        }
    }
}

/// The Box client for one account: HTTP + tokens from the keychain.
/// Tokens live behind a short-held `Mutex` (never across an await): a
/// refresh replaces the pair in memory AND in the keychain at once — Box
/// refresh tokens are single-use, so the new one must be stored on every
/// refresh, or the next refresh fails and the user is signed out.
/// Refreshes serialize on `refresh_lock`, which IS held across the
/// refresh await (that is the point: only one refresh per account is ever
/// in flight, and a second caller re-checks expiry after acquiring it
/// instead of racing the same single-use refresh token).
pub struct BoxClient {
    http: reqwest::Client,
    account: CloudAccount,
    tokens: std::sync::Mutex<TokenSet>,
    /// Serializes refreshes for this account (held across the refresh
    /// await — see `access_token`).
    refresh_lock: tokio::sync::Mutex<()>,
}

/// One shared client per Box account, for the life of the process.
/// `cloud_provider` used to build a fresh `BoxClient` per IPC call, and
/// two calls racing a refresh each spent the same single-use refresh
/// token — the loser then deleted the winner's fresh pair. Sharing the
/// client (and its refresh lock) makes the refresh single-flight per
/// account. Evicted on disconnect / reconnect (`drop_cached_box_client`),
/// so a stale in-memory pair can never outlive the keychain pair.
static BOX_CLIENTS: std::sync::OnceLock<
    std::sync::Mutex<std::collections::HashMap<String, std::sync::Arc<BoxClient>>>,
> = std::sync::OnceLock::new();

/// The shared client for `account_id`, building it from the keychain on
/// first use. Every `cloud_*` call for the account goes through this one
/// client, so token refreshes serialize instead of racing.
pub fn cached_box_client(account_id: &str, login: &str, name: &str) -> Result<std::sync::Arc<BoxClient>, CloudError> {
    let clients = BOX_CLIENTS.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()));
    let mut guard = clients.lock().expect("box client cache lock");
    if let Some(client) = guard.get(account_id) {
        return Ok(std::sync::Arc::clone(client));
    }
    let client = std::sync::Arc::new(BoxClient::from_account(account_id, login, name)?);
    guard.insert(account_id.to_string(), std::sync::Arc::clone(&client));
    Ok(client)
}

/// Drops the shared client for `account_id` (disconnect / reconnect): the
/// next call rebuilds it from the keychain pair, never from stale memory.
pub fn drop_cached_box_client(account_id: &str) {
    if let Some(clients) = BOX_CLIENTS.get() {
        if let Ok(mut guard) = clients.lock() {
            guard.remove(account_id);
        }
    }
}

fn http_client() -> Result<reqwest::Client, CloudError> {
    reqwest::Client::builder()
        .user_agent("Titer/1.0.7")
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| CloudError::provider(format!("Couldn't build the Box client: {e}")))
}

fn now_unix() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

/// One token exchange (code or refresh) against Box directly, with the
/// user's own credentials. The client secret goes ONLY to Box's token
/// endpoint, over HTTPS, from Rust — never to the webview, never to a log.
/// `code_verifier` is sent when this is a code exchange (PKCE S256, which
/// Box advertises); refresh exchanges carry no verifier.
async fn exchange_token_byo(
    http: &reqwest::Client,
    creds: &ByoCredentials,
    params: &[(&str, &str)],
    code_verifier: Option<&str>,
) -> Result<BoxTokenResponse, CloudError> {
    let mut form: Vec<(&str, &str)> =
        vec![("client_id", creds.client_id.as_str()), ("client_secret", creds.client_secret.as_str())];
    form.extend_from_slice(params);
    if let Some(verifier) = code_verifier {
        form.push(("code_verifier", verifier));
    }
    let response = http.post(BOX_TOKEN_URL).form(&form).send().await.map_err(CloudError::from_http)?;
    token_response(response).await
}

/// One token exchange through the broker: `POST {base}/exchange` (code) or
/// `POST {base}/refresh` (refresh token), JSON in, Box token JSON out. The
/// secret never leaves the broker; the request carries no credentials at
/// all. Contract (broker v1): invalid_grant → 400, Box unreachable → 502,
/// rate-limited → 429.
async fn exchange_token_broker(
    http: &reqwest::Client,
    base_url: &str,
    endpoint: &str,
    body: serde_json::Value,
) -> Result<BoxTokenResponse, CloudError> {
    let url = format!("{base_url}/{endpoint}");
    let response = http.post(&url).json(&body).send().await.map_err(CloudError::from_http)?;
    token_response(response).await
}

/// Revokes one token through the broker: `POST {base}/revoke`, JSON
/// `{"token"}` in, `{"revoked":true}` out. The broker revokes it at Box
/// with the shared app's secret. A 502 means Box was unreachable through
/// the broker (`Offline`, retryable); any other non-2xx is a provider
/// error — the caller still deletes the local tokens, but must say the
/// Box-side token may still be valid.
async fn revoke_token_broker(http: &reqwest::Client, base_url: &str, token: &str) -> Result<(), CloudError> {
    let url = format!("{base_url}/revoke");
    let response = http
        .post(&url)
        .json(&serde_json::json!({ "token": token }))
        .send()
        .await
        .map_err(CloudError::from_http)?;
    let status = response.status();
    if status.is_success() {
        return Ok(());
    }
    if status.as_u16() == 502 {
        return Err(CloudError::offline(
            "Box couldn't be reached through the Titer broker. Check the network and try again.",
        ));
    }
    Err(CloudError::from_status(status))
}

/// Reads a token endpoint's answer — Box's directly, or the broker's
/// pass-through of it. A 400 carrying `invalid_grant` is "signed out"
/// (revoked/expired refresh token, or a used/expired code): the stored
/// tokens are dead, so the caller deletes them, never retries. A 502 from
/// the broker means Box was unreachable — that is `Offline` (retryable),
/// not signed-out. Anything else non-2xx is a provider error.
async fn token_response(response: reqwest::Response) -> Result<BoxTokenResponse, CloudError> {
    let status = response.status();
    if status.is_success() {
        return response
            .json::<BoxTokenResponse>()
            .await
            .map_err(|_| CloudError::provider("Box returned a token response Titer couldn't read."));
    }
    if status.as_u16() == 502 {
        return Err(CloudError::offline(
            "Box couldn't be reached through the Titer broker. Check the network and try again.",
        ));
    }
    if status.as_u16() == 400 {
        if let Ok(body) = response.text().await {
            if body.contains("invalid_grant") {
                return Err(CloudError::NotAuthenticated {
                    message:
                        "The Box sign-in expired or was revoked. Reconnect Box to keep working on remote files."
                            .into(),
                });
            }
        }
        return Err(CloudError::provider("Box refused the sign-in. Try connecting again."));
    }
    Err(CloudError::from_status(status))
}

/// Starts the Box connect flow: loopback listener, system-browser authorize,
/// immediate code exchange, then `/users/me` for the account. Blocks until
/// the user completes sign-in (5-minute timeout) or cancels. The caller
/// (the `cloud_connect_box` command) records the account in the registry.
///
/// The credential source is resolved first: broker when it answers
/// `/config` (its client id goes on the authorize URL, in memory only, and
/// the code is exchanged through `POST /exchange`), BYO when the broker is
/// unreachable and the user has credentials saved — or whenever
/// `prefer_byo` is set (Settings → "Always use my own Box app"), in which
/// case the broker is never probed. The issued tokens are
/// recorded with their source, so refreshes go back through the same one.
pub async fn connect_box(prefer_byo: bool) -> Result<CloudAccount, CloudError> {
    let http = http_client()?;
    let resolved = resolve_credentials(&http, prefer_byo).await?;
    let client_id = resolved.client_id().to_string();
    let source = resolved.source();
    let pkce = new_pkce();
    let state = new_state();
    // Bind the loopback listener BEFORE opening the browser: the old
    // bind-drop-rebind race let a cached-consent redirect arrive before
    // the listener existed. The listener is handed to wait_for_code,
    // which never re-binds.
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .map_err(|e| CloudError::provider(format!("Couldn't start the sign-in listener: {e}")))?;
    let port = listener
        .local_addr()
        .map_err(|e| CloudError::provider(format!("Couldn't start the sign-in listener: {e}")))?
        .port();
    let redirect_uri = format!("http://127.0.0.1:{port}/callback");
    let authorize = format!(
        "{BOX_AUTHORIZE_URL}?response_type=code&client_id={}&redirect_uri={}&state={}&scope={}&code_challenge={}&code_challenge_method=S256",
        url_encode(&client_id),
        url_encode(&redirect_uri),
        url_encode(&state),
        url_encode(BOX_SCOPE_READWRITE),
        url_encode(&pkce.challenge),
    );
    crate::cloud::open_browser_url(&authorize)?;
    // Box codes expire after 30 seconds: exchange the moment it arrives.
    // The blocking wait runs on Tokio's blocking pool, never a worker.
    let code =
        tokio::task::spawn_blocking(move || wait_for_code(listener, &state, std::time::Duration::from_secs(300)))
            .await
            .map_err(|e| CloudError::provider(format!("Sign-in wait failed: {e}")))??;
    let tokens = match &resolved {
        ResolvedCredentials::Broker { .. } => {
            let base = broker_base_url().ok_or_else(|| CloudError::provider("The Titer Box broker went away."))?;
            exchange_token_broker(
                &http,
                &base,
                "exchange",
                serde_json::json!({
                    "code": code,
                    "code_verifier": pkce.verifier,
                    "redirect_uri": redirect_uri,
                }),
            )
            .await?
        }
        ResolvedCredentials::Byo(creds) => {
            exchange_token_byo(
                &http,
                creds,
                &[("grant_type", "authorization_code"), ("code", code.as_str()), ("redirect_uri", redirect_uri.as_str())],
                Some(pkce.verifier.as_str()),
            )
            .await?
        }
    };
    let access = tokens.access_token.clone();
    let user: BoxUser = http
        .get(format!("{BOX_API}/users/me"))
        .bearer_auth(&access)
        .send()
        .await
        .map_err(CloudError::from_http)?
        .error_for_status()
        .map_err(|e| CloudError::from_status(e.status().unwrap_or(reqwest::StatusCode::INTERNAL_SERVER_ERROR)))?
        .json()
        .await
        .map_err(|_| CloudError::provider("Box returned a user response Titer couldn't read."))?;
    let account = CloudAccount {
        provider: "box".into(),
        id: user.id.clone(),
        login: user.login.clone(),
        name: user.name.clone(),
    };
    save_tokens(
        "box",
        &user.id,
        &TokenSet {
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
            expires_at_unix: now_unix() + tokens.expires_in.unwrap_or(3600) as i64,
            scope: BOX_SCOPE_READWRITE.into(),
            issued_via_broker: source == SecretSource::Broker,
        },
    )?;
    Ok(account)
}

impl BoxClient {
    /// Loads the saved tokens for `account_id` (signed-out if there are none).
    pub fn from_account(account_id: &str, login: &str, name: &str) -> Result<Self, CloudError> {
        let tokens = load_tokens("box", account_id)?;
        Ok(BoxClient {
            http: http_client()?,
            account: CloudAccount {
                provider: "box".into(),
                id: account_id.into(),
                login: login.into(),
                name: name.into(),
            },
            tokens: std::sync::Mutex::new(tokens),
            refresh_lock: tokio::sync::Mutex::new(()),
        })
    }

    /// A live access token, refreshing proactively when under 2 minutes are
    /// left. The refreshed pair is stored (keychain + memory) before it is
    /// returned — Box refresh tokens are single-use.
    ///
    /// The refresh goes through the source that ISSUED the tokens
    /// (`issued_via_broker` on the stored pair): Box binds a refresh token
    /// to its issuing client id + secret, so the other source answers
    /// invalid_grant. A broker refresh needs no `/config` — `POST /refresh`
    /// takes only the refresh token. A broker outage at refresh time is
    /// `Offline` (retryable): the stored tokens are untouched, never
    /// deleted, never treated as signed-out.
    ///
    /// Refreshes for one account serialize on `refresh_lock`, held across
    /// the refresh await: Box refresh tokens are single-use, so two
    /// overlapping refreshes race and the loser's `invalid_grant` used to
    /// delete the winner's fresh pair from the keychain. After acquiring
    /// the lock the expiry is re-checked — another caller may have
    /// refreshed already. A failed refresh NEVER deletes the keychain
    /// tokens: the stored pair may be another request's fresh pair, and
    /// deleting it signs the user out; a dead refresh token simply fails
    /// again on the next call, and reconnecting overwrites the pair.
    async fn access_token(&self) -> Result<String, CloudError> {
        // Fast path: a fresh token needs no lock and no refresh.
        if let Some(access) = self.fresh_access_token() {
            return Ok(access);
        }
        let _refresh_guard = self.refresh_lock.lock().await;
        // Re-check: another caller may have refreshed while we waited.
        if let Some(access) = self.fresh_access_token() {
            return Ok(access);
        }
        let snapshot = self.tokens.lock().expect("box token lock").clone();
        let refresh_token = snapshot.refresh_token.ok_or_else(|| CloudError::NotAuthenticated {
            message: "The Box sign-in expired. Reconnect Box to keep working on remote files.".into(),
        })?;
        let tokens = self.refresh_tokens(&refresh_token, snapshot.issued_via_broker).await?;
        let stored = TokenSet {
            access_token: tokens.access_token.clone(),
            refresh_token: tokens.refresh_token,
            expires_at_unix: now_unix() + tokens.expires_in.unwrap_or(3600) as i64,
            scope: BOX_SCOPE_READWRITE.into(),
            issued_via_broker: snapshot.issued_via_broker,
        };
        save_tokens("box", &self.account.id, &stored)?;
        *self.tokens.lock().expect("box token lock") = stored.clone();
        Ok(stored.access_token)
    }

    /// The live access token when it has more than 2 minutes left, else
    /// `None` (a refresh is due). Short-held lock, never across an await.
    fn fresh_access_token(&self) -> Option<String> {
        let tokens = self.tokens.lock().expect("box token lock");
        if tokens.expires_at_unix - now_unix() > 120 {
            Some(tokens.access_token.clone())
        } else {
            None
        }
    }

    /// Refreshes one pair through the source that issued it. Broker-side:
    /// `POST /refresh` with only the refresh token (no `/config` needed).
    /// BYO-side: Box's token endpoint with the saved credentials. A missing
    /// BYO credential set (user deleted it after connecting) is
    /// NotConfigured, as before — the broker is NOT substituted, because a
    /// BYO-issued refresh token cannot be refreshed through the broker.
    async fn refresh_tokens(
        &self,
        refresh_token: &str,
        issued_via_broker: bool,
    ) -> Result<BoxTokenResponse, CloudError> {
        if issued_via_broker {
            let base = broker_base_url()
                .ok_or_else(|| CloudError::provider("The Titer Box broker isn't configured."))?;
            return exchange_token_broker(
                &self.http,
                &base,
                "refresh",
                serde_json::json!({ "refresh_token": refresh_token }),
            )
            .await;
        }
        let creds = load_byo_credentials("box")?.ok_or_else(|| CloudError::NotConfigured {
            message: "Box isn't configured yet: the saved Box app credentials are gone. Re-enter them in Settings → Connected Storage.".into(),
        })?;
        exchange_token_byo(
            &self.http,
            &creds,
            &[("grant_type", "refresh_token"), ("refresh_token", refresh_token)],
            None,
        )
        .await
    }

    /// Revokes a broker-issued pair through the broker (`POST /revoke`
    /// with the refresh token when there is one, else the access token),
    /// then deletes the local tokens whatever happens. On broker failure
    /// the local tokens are still deleted — the account IS disconnected —
    /// but the error says so plainly: the Box-side token may still be
    /// valid until it expires, and the user can revoke it at box.com.
    /// `broker_url` is a parameter (not read from the environment here)
    /// so tests can point at a mock broker without touching process env.
    async fn revoke_broker_issued(&self, broker_url: Option<String>) -> Result<(), CloudError> {
        let (access, refresh) = {
            let tokens = self.tokens.lock().expect("box token lock");
            (tokens.access_token.clone(), tokens.refresh_token.clone())
        };
        let token = refresh.as_deref().unwrap_or(&access);
        let result = match broker_url {
            Some(base) => revoke_token_broker(&self.http, &base, token).await,
            None => Err(CloudError::provider("The Titer Box broker isn't configured.")),
        };
        let _ = crate::cloud::delete_tokens("box", &self.account.id);
        match result {
            Ok(()) => Ok(()),
            Err(e) => {
                let why = match e {
                    CloudError::Offline { .. } => "the broker couldn't be reached",
                    _ => "the broker refused the revocation",
                };
                Err(CloudError::provider(format!(
                    "Box sign-in removed from this computer, but the token on Box's side could not be revoked ({why}). It stays valid until it expires — revoke it at box.com if you want it gone now."
                )))
            }
        }
    }

    /// Sends `build` with a live token; on 401, refreshes once (forcing it
    /// by expiring the stored token) and retries once. `build` is a closure
    /// so the request is rebuilt fresh for the retry (no stale body).
    async fn send_authed<F>(&self, build: F) -> Result<reqwest::Response, CloudError>
    where
        F: Fn(&reqwest::Client, &str) -> reqwest::RequestBuilder,
    {
        let token = self.access_token().await?;
        let response = build(&self.http, &token).send().await.map_err(CloudError::from_http)?;
        if response.status() != reqwest::StatusCode::UNAUTHORIZED {
            return Ok(response);
        }
        // One retry after a forced refresh: the token may have been revoked
        // between the proactive check and the call. Expire the stored
        // token ONLY if it is still the one that got the 401: a
        // concurrent request may already have refreshed it, and
        // unconditionally zeroing the expiry would clobber the fresh
        // pair's expiry — forcing a spurious refresh (and, with
        // single-use refresh tokens, a needless rotation).
        self.expire_token_if_current(&token);
        let token = self.access_token().await?;
        build(&self.http, &token).send().await.map_err(CloudError::from_http)
    }

    /// On a 401, expire the stored access token ONLY if it is still the
    /// token that failed. Returns `true` when the stored token was the
    /// failing one (and is now expired); `false` when another request
    /// already refreshed — the stored pair is fresh and untouched, so the
    /// caller's next `access_token()` returns it without refreshing.
    fn expire_token_if_current(&self, failing_token: &str) -> bool {
        let mut tokens = self.tokens.lock().expect("box token lock");
        if tokens.access_token == failing_token {
            tokens.expires_at_unix = 0;
            true
        } else {
            false
        }
    }

    /// Testable core of `revoke` (same shape as the free
    /// `resolve_credentials_with`): the BYO credential loader and the
    /// local token delete are injected so tests can fail the loader
    /// without touching the keychain. `delete_local` runs whatever the
    /// revocation attempt returns — including a credential-load failure —
    /// so a broken credential store can never skip the local delete and
    /// leave a zombie token behind. NOTE: this must live in the inherent
    /// `impl BoxClient`, not the `impl CloudProvider` block — a trait
    /// impl cannot hold non-trait methods (E0407). The `Send` bounds are
    /// required by `async_trait`: `revoke`'s future must be `Send`.
    async fn revoke_with<F, G>(&self, load_byo: F, delete_local: G) -> Result<(), CloudError>
    where
        F: FnOnce() -> Result<Option<ByoCredentials>, CloudError> + Send,
        G: FnOnce() -> Result<(), CloudError> + Send,
    {
        let (access, refresh, issued_via_broker) = {
            let tokens = self.tokens.lock().expect("box token lock");
            (tokens.access_token.clone(), tokens.refresh_token.clone(), tokens.issued_via_broker)
        };
        // Broker-issued tokens: revoked at Box through the broker
        // (`POST /revoke`), then deleted locally. If the broker can't be
        // reached or refuses, the local tokens are STILL deleted and the
        // error says the Box-side token may still be valid — the caller
        // (cloud_disconnect) drops the account from the registry either
        // way and surfaces that warning, never "revoked and removed".
        // BYO-issued tokens keep the old path: revoke at Box with the saved
        // credentials, then delete locally whatever happens.
        // If the BYO credentials are gone (user deleted them first), there
        // is nothing to revoke with: the local entry is still deleted, and
        // the server-side token simply expires on its own.
        // If the BYO credentials can't even be LOADED (keychain failure,
        // damaged entry), there is likewise nothing to revoke with — but
        // the local entry is STILL deleted below: the old early `?` here
        // returned before `delete_tokens` and left the token behind.
        let revoke_result = if issued_via_broker {
            self.revoke_broker_issued(broker_base_url()).await
        } else {
            match load_byo() {
                Ok(Some(creds)) => {
                    let token = refresh.as_deref().unwrap_or(&access);
                    match self
                        .http
                        .post(BOX_REVOKE_URL)
                        .form(&[
                            ("client_id", creds.client_id.as_str()),
                            ("client_secret", creds.client_secret.as_str()),
                            ("token", token),
                        ])
                        .send()
                        .await
                    {
                        Ok(r) if r.status().is_success() => Ok(()),
                        Ok(r) => Err(CloudError::from_status(r.status())),
                        Err(e) => Err(CloudError::from_http(e)),
                    }
                }
                Ok(None) => Ok(()),
                Err(e) => Err(e),
            }
        };
        let _ = delete_local();
        revoke_result
    }

    /// A JSON response, or the sorted error for its status. Bodies are never
    /// surfaced (they can echo request details).
    async fn json_or_error<T: for<'de> Deserialize<'de>>(&self, response: reqwest::Response) -> Result<T, CloudError> {
        let status = response.status();
        if !status.is_success() {
            return Err(CloudError::from_status(status));
        }
        response.json::<T>().await.map_err(|_| CloudError::provider("Box returned a response Titer couldn't read."))
    }

    async fn get_item(&self, id: &str) -> Result<BoxItem, CloudError> {
        let fields = "id,type,name,size,modified_at,sha1,etag,version_number,path_collection,parent";
        let response = self
            .send_authed(|http, token| {
                http.get(format!("{BOX_API}/files/{id}")).query(&[("fields", fields)]).bearer_auth(token)
            })
            .await?;
        if response.status() == reqwest::StatusCode::NOT_FOUND {
            // Maybe a folder: the trait's metadata call doesn't say which.
            let response = self
                .send_authed(|http, token| {
                    http.get(format!("{BOX_API}/folders/{id}")).query(&[("fields", fields)]).bearer_auth(token)
                })
                .await?;
            return self.json_or_error(response).await;
        }
        self.json_or_error(response).await
    }

    /// The remote version for a `Conflict` error, from fresh metadata.
    async fn conflict_for(&self, file_id: &str) -> CloudError {
        match self.get_item(file_id).await {
            Ok(item) => CloudError::Conflict {
                remote_version: item.version_number.unwrap_or_default(),
                remote_modified_at: item.modified_at,
                remote_sha1: item.sha1,
                message: "The file changed in Box since it was opened.".into(),
            },
            Err(_) => CloudError::Conflict {
                remote_version: String::new(),
                remote_modified_at: None,
                remote_sha1: None,
                message: "The file changed in Box since it was opened.".into(),
            },
        }
    }
}

/// The etag a version upload must send `If-Match` on. A forced overwrite
/// sends none, by design. A non-forced upload with no etag is refused:
/// Box normally always returns one, and without it the write would go
/// out unconditional — a concurrent edit between the metadata read and
/// the upload would be silently overwritten, the exact lost update the
/// conditional upload exists to prevent.
fn conditional_upload_etag(meta: &BoxItem, force: bool) -> Result<Option<String>, CloudError> {
    if force {
        return Ok(None);
    }
    meta.etag.clone().ok_or_else(|| {
        CloudError::provider(
            "Box didn't return a version tag for this file, so the save can't be checked against the current version. Re-download the file and try again.",
        )
    }).map(Some)
}

#[async_trait]
impl CloudProvider for BoxClient {
    fn provider_id(&self) -> &'static str {
        "box"
    }

    fn account(&self) -> &CloudAccount {
        &self.account
    }

    async fn list(&self, folder_id: &str) -> Result<Vec<RemoteEntry>, CloudError> {
        let fields = "id,type,name,size,modified_at,sha1,etag,version_number,path_collection";
        // Box caps a folder listing at 1,000 entries per page, so page
        // through with `offset` until `total_count` is reached. A single
        // page used to silently drop everything past the first 1,000 —
        // files beyond the cap were invisible in the picker.
        let mut entries = Vec::new();
        let mut offset = 0usize;
        loop {
            let offset_param = offset.to_string();
            let response = self
                .send_authed(|http, token| {
                    http.get(format!("{}/folders/{folder_id}/items", box_api_base()))
                        .query(&[("fields", fields), ("limit", "1000"), ("offset", offset_param.as_str())])
                        .bearer_auth(token)
                })
                .await?;
            let list: BoxListResponse = self.json_or_error(response).await?;
            let page_len = list.entries.len();
            entries.extend(list.entries.iter().map(BoxItem::to_entry));
            offset += page_len;
            // Stop when a page comes back short/empty (total_count
            // absent, or the folder shrank under us) or when Box says
            // the folder is fully fetched — never loop forever on a
            // listing that keeps returning nothing new.
            if page_len == 0 || page_len < BOX_LIST_PAGE_SIZE {
                break;
            }
            if let Some(total) = list.total_count {
                if offset as u64 >= total {
                    break;
                }
            }
        }
        Ok(entries)
    }

    async fn download(&self, file_id: &str) -> Result<RemoteDownload, CloudError> {
        let meta = self.get_item(file_id).await?;
        if meta.kind == "folder" {
            return Err(CloudError::provider("A folder can't be downloaded."));
        }
        let response = self
            .send_authed(|http, token| http.get(format!("{BOX_API}/files/{file_id}/content")).bearer_auth(token))
            .await?;
        let status = response.status();
        if !status.is_success() {
            return Err(CloudError::from_status(status));
        }
        let bytes = response.bytes().await.map_err(CloudError::from_http)?;
        Ok(RemoteDownload {
            base64: BASE64.encode(&bytes),
            name: meta.name,
            version: meta.version_number,
            sha1: meta.sha1,
            modified_at: meta.modified_at,
        })
    }

    async fn upload_new(&self, folder_id: &str, name: &str, bytes: &[u8]) -> Result<RemoteEntry, CloudError> {
        if bytes.len() as u64 > BOX_DIRECT_UPLOAD_MAX {
            return Err(CloudError::TooLarge {
                message: "That file is over Box's 50 MB direct-upload limit. Upload sessions aren't built yet.".into(),
            });
        }
        let attributes = serde_json::json!({ "name": name, "parent": { "id": folder_id } }).to_string();
        let owned_bytes = bytes.to_vec();
        let owned_name = name.to_string();
        let response = self
            .send_authed(|http, token| {
                // Rebuilt fresh on a retry: a multipart form can't be re-sent.
                let form = reqwest::multipart::Form::new()
                    .text("attributes", attributes.clone())
                    .part("file", reqwest::multipart::Part::bytes(owned_bytes.clone()).file_name(owned_name.clone()));
                http.post(format!("{BOX_UPLOAD_API}/files/content")).multipart(form).bearer_auth(token)
            })
            .await?;
        let list: BoxListResponse = self.json_or_error(response).await?;
        list.entries
            .into_iter()
            .next()
            .map(|item| item.to_entry())
            .ok_or_else(|| CloudError::provider("Box accepted the upload but didn't return the file."))
    }

    async fn upload_version(
        &self,
        file_id: &str,
        bytes: &[u8],
        expected_version: Option<&str>,
        force: bool,
    ) -> Result<RemoteVersion, CloudError> {
        if bytes.len() as u64 > BOX_DIRECT_UPLOAD_MAX {
            return Err(CloudError::TooLarge {
                message: "That file is over Box's 50 MB direct-upload limit. Upload sessions aren't built yet.".into(),
            });
        }
        // Conditional on the version seen at open/last-save: read the current
        // metadata, refuse on mismatch, and upload with If-Match on the
        // current etag so the upload itself is conditional too — unless this
        // is the conflict dialog's explicit force-overwrite, which skips
        // both checks AND the If-Match header (a racing etag must not fail
        // an overwrite the user explicitly chose). An UNKNOWN version
        // without force is refused as a conflict: the caller must
        // re-download and let the user choose, never silently clobber
        // remote edits. A MISSING etag without force is likewise refused
        // (see `conditional_upload_etag`): without If-Match the write
        // would be unconditional and a racing edit silently lost.
        let meta = self.get_item(file_id).await?;
        if !force {
            match expected_version {
                Some(expected) if meta.version_number.as_deref() != Some(expected) => {
                    return Err(self.conflict_for(file_id).await);
                }
                Some(_) => {}
                None => return Err(self.conflict_for(file_id).await),
            }
        }
        let attributes = serde_json::json!({ "name": meta.name.clone() }).to_string();
        let owned_bytes = bytes.to_vec();
        let owned_name = meta.name.clone();
        let etag = conditional_upload_etag(&meta, force)?;
        let response = self
            .send_authed(|http, token| {
                // Rebuilt fresh on a retry: a multipart form can't be re-sent.
                let form = reqwest::multipart::Form::new()
                    .text("attributes", attributes.clone())
                    .part("file", reqwest::multipart::Part::bytes(owned_bytes.clone()).file_name(owned_name.clone()));
                let mut req =
                    http.post(format!("{BOX_UPLOAD_API}/files/{file_id}/content")).multipart(form).bearer_auth(token);
                if let Some(etag) = etag.as_deref() {
                    req = req.header("If-Match", etag);
                }
                req
            })
            .await?;
        if response.status() == reqwest::StatusCode::PRECONDITION_FAILED {
            return Err(self.conflict_for(file_id).await);
        }
        let list: BoxListResponse = self.json_or_error(response).await?;
        let item = list
            .entries
            .into_iter()
            .next()
            .ok_or_else(|| CloudError::provider("Box accepted the upload but didn't return the file."))?;
        Ok(RemoteVersion {
            version: item.version_number.unwrap_or_default(),
            sha1: item.sha1,
            modified_at: item.modified_at,
        })
    }

    async fn create_folder(&self, parent_id: &str, name: &str) -> Result<RemoteEntry, CloudError> {
        let body = serde_json::json!({ "name": name, "parent": { "id": parent_id } });
        let response = self
            .send_authed(|http, token| http.post(format!("{BOX_API}/folders")).json(&body).bearer_auth(token))
            .await?;
        let item: BoxItem = self.json_or_error(response).await?;
        Ok(item.to_entry())
    }

    async fn move_item(&self, file_id: &str, new_parent_id: &str, is_folder: bool) -> Result<RemoteEntry, CloudError> {
        let body = serde_json::json!({ "parent": { "id": new_parent_id } });
        let kind = if is_folder { "folders" } else { "files" };
        let response = self
            .send_authed(|http, token| http.put(format!("{BOX_API}/{kind}/{file_id}")).json(&body).bearer_auth(token))
            .await?;
        let item: BoxItem = self.json_or_error(response).await?;
        Ok(item.to_entry())
    }

    async fn get_metadata(&self, file_id: &str) -> Result<RemoteEntry, CloudError> {
        Ok(self.get_item(file_id).await?.to_entry())
    }

    async fn list_revisions(&self, file_id: &str) -> Result<Vec<RemoteVersion>, CloudError> {
        let response = self
            .send_authed(|http, token| {
                http.get(format!("{BOX_API}/files/{file_id}/versions"))
                    .query(&[("fields", "id,sha1,modified_at")])
                    .bearer_auth(token)
            })
            .await?;
        let versions: BoxVersionsResponse = self.json_or_error(response).await?;
        Ok(versions
            .entries
            .into_iter()
            .map(|v| RemoteVersion { version: v.id, sha1: v.sha1, modified_at: v.modified_at })
            .collect())
    }

    async fn revoke(&self) -> Result<(), CloudError> {
        self.revoke_with(
            || load_byo_credentials("box"),
            || crate::cloud::delete_tokens("box", &self.account.id),
        )
        .await
    }
}

#[cfg(test)]
mod broker_tests {
    use super::*;
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::TcpListener;
    use std::sync::{Arc, Mutex};

    /// What the mock broker answers. Defaults are the happy path.
    #[derive(Clone)]
    struct MockBrokerBehavior {
        config_status: u16,
        exchange_status: u16,
        exchange_invalid_grant: bool,
        refresh_status: u16,
        refresh_invalid_grant: bool,
        refresh_unreachable_box: bool,
        revoke_status: u16,
    }

    impl Default for MockBrokerBehavior {
        fn default() -> Self {
            MockBrokerBehavior {
                config_status: 200,
                exchange_status: 200,
                exchange_invalid_grant: false,
                refresh_status: 200,
                refresh_invalid_grant: false,
                refresh_unreachable_box: false,
                revoke_status: 200,
            }
        }
    }

    /// A loopback port nothing listens on (bind, take the port, drop it).
    fn dead_port() -> u16 {
        let listener = TcpListener::bind(("127.0.0.1", 0)).expect("probe bind");
        let port = listener.local_addr().expect("probe addr").port();
        drop(listener);
        port
    }

    /// Starts a mock broker on an ephemeral loopback port, in a detached
    /// thread, and returns its base URL plus the requests it saw
    /// (`(method path, body)`). This mocks the BROKER, never Box: no real
    /// account, no real secret, no network beyond loopback.
    fn start_mock_broker(behavior: MockBrokerBehavior) -> (String, Arc<Mutex<Vec<(String, String)>>>) {
        let listener = TcpListener::bind(("127.0.0.1", 0)).expect("mock broker bind");
        let port = listener.local_addr().expect("mock broker addr").port();
        let seen: Arc<Mutex<Vec<(String, String)>>> = Arc::new(Mutex::new(Vec::new()));
        let seen_for_thread = Arc::clone(&seen);
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { continue };
                let mut reader = BufReader::new(stream.try_clone().expect("mock broker clone"));
                let mut request_line = String::new();
                if reader.read_line(&mut request_line).is_err() {
                    continue;
                }
                let mut content_length = 0usize;
                loop {
                    let mut line = String::new();
                    match reader.read_line(&mut line) {
                        Ok(0) | Err(_) => break,
                        Ok(_) => {
                            if line == "\r\n" {
                                break;
                            }
                            if let Some((k, v)) = line.split_once(':') {
                                if k.trim().eq_ignore_ascii_case("content-length") {
                                    content_length = v.trim().parse().unwrap_or(0);
                                }
                            }
                        }
                    }
                }
                let mut body = vec![0u8; content_length];
                if content_length > 0 {
                    let _ = reader.read_exact(&mut body);
                }
                let body_text = String::from_utf8_lossy(&body).into_owned();
                let parts: Vec<&str> = request_line.split_whitespace().collect();
                let (method, path) = (parts.first().copied().unwrap_or(""), parts.get(1).copied().unwrap_or(""));
                seen_for_thread
                    .lock()
                    .expect("mock broker seen lock")
                    .push((format!("{method} {path}"), body_text));
                let (status, payload) = match (method, path) {
                    ("GET", "/config") => (
                        behavior.config_status,
                        if behavior.config_status == 200 {
                            r#"{"client_id":"mock-client-id"}"#.to_string()
                        } else {
                            "{}".to_string()
                        },
                    ),
                    ("POST", "/exchange") => {
                        if behavior.exchange_invalid_grant {
                            (400, r#"{"error":"invalid_grant","error_description":"x"}"#.to_string())
                        } else {
                            (
                                behavior.exchange_status,
                                r#"{"access_token":"broker-access","refresh_token":"broker-refresh","expires_in":3600,"token_type":"bearer"}"#.to_string(),
                            )
                        }
                    }
                    ("POST", "/refresh") => {
                        if behavior.refresh_invalid_grant {
                            (400, r#"{"error":"invalid_grant","error_description":"x"}"#.to_string())
                        } else if behavior.refresh_unreachable_box {
                            (502, "{}".to_string())
                        } else {
                            (
                                behavior.refresh_status,
                                r#"{"access_token":"broker-access-2","refresh_token":"broker-refresh-2","expires_in":3600,"token_type":"bearer"}"#.to_string(),
                            )
                        }
                    }
                    ("POST", "/revoke") => (
                        behavior.revoke_status,
                        if behavior.revoke_status == 200 {
                            r#"{"revoked":true}"#.to_string()
                        } else {
                            r#"{"error":"invalid_client"}"#.to_string()
                        },
                    ),
                    _ => (404, "{}".to_string()),
                };
                let response = format!(
                    "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    payload.len(),
                    payload
                );
                let _ = stream.write_all(response.as_bytes());
            }
        });
        (format!("http://127.0.0.1:{port}"), seen)
    }

    #[tokio::test]
    async fn broker_config_returns_the_client_id() {
        let (base, _) = start_mock_broker(MockBrokerBehavior::default());
        let http = http_client().expect("http client");
        let config = broker_config(&http, &base).await.expect("config");
        assert_eq!(config.client_id, "mock-client-id");
    }

    #[tokio::test]
    async fn broker_exchange_sends_code_verifier_and_redirect_uri() {
        let (base, seen) = start_mock_broker(MockBrokerBehavior::default());
        let http = http_client().expect("http client");
        let tokens = exchange_token_broker(
            &http,
            &base,
            "exchange",
            serde_json::json!({
                "code": "CODE-1",
                "code_verifier": "VERIFIER-1",
                "redirect_uri": "http://127.0.0.1:9/callback",
            }),
        )
        .await
        .expect("exchange");
        assert_eq!(tokens.access_token, "broker-access");
        assert_eq!(tokens.refresh_token.as_deref(), Some("broker-refresh"));
        assert_eq!(tokens.expires_in, Some(3600));
        let seen = seen.lock().expect("seen lock");
        assert_eq!(seen.len(), 1);
        assert_eq!(seen[0].0, "POST /exchange");
        let body: serde_json::Value = serde_json::from_str(&seen[0].1).expect("exchange body json");
        assert_eq!(body["code"], "CODE-1");
        assert_eq!(body["code_verifier"], "VERIFIER-1");
        assert_eq!(body["redirect_uri"], "http://127.0.0.1:9/callback");
    }

    #[tokio::test]
    async fn broker_refresh_sends_only_the_refresh_token() {
        let (base, seen) = start_mock_broker(MockBrokerBehavior::default());
        let http = http_client().expect("http client");
        let tokens = exchange_token_broker(&http, &base, "refresh", serde_json::json!({ "refresh_token": "OLD" }))
            .await
            .expect("refresh");
        assert_eq!(tokens.access_token, "broker-access-2");
        assert_eq!(tokens.refresh_token.as_deref(), Some("broker-refresh-2"));
        let seen = seen.lock().expect("seen lock");
        assert_eq!(seen[0].0, "POST /refresh");
        let body: serde_json::Value = serde_json::from_str(&seen[0].1).expect("refresh body json");
        assert_eq!(body, serde_json::json!({ "refresh_token": "OLD" }));
    }

    #[tokio::test]
    async fn broker_exchange_invalid_grant_is_not_authenticated() {
        let (base, _) = start_mock_broker(MockBrokerBehavior {
            exchange_invalid_grant: true,
            ..Default::default()
        });
        let http = http_client().expect("http client");
        let err = exchange_token_broker(
            &http,
            &base,
            "exchange",
            serde_json::json!({"code": "BAD", "code_verifier": "V", "redirect_uri": "http://127.0.0.1:9/callback"}),
        )
        .await
        .expect_err("bad code must fail");
        assert!(matches!(err, CloudError::NotAuthenticated { .. }), "{err:?}");
    }

    #[tokio::test]
    async fn broker_refresh_invalid_grant_is_not_authenticated() {
        let (base, _) = start_mock_broker(MockBrokerBehavior {
            refresh_invalid_grant: true,
            ..Default::default()
        });
        let http = http_client().expect("http client");
        let err = exchange_token_broker(&http, &base, "refresh", serde_json::json!({ "refresh_token": "DEAD" }))
            .await
            .expect_err("dead refresh must fail");
        assert!(matches!(err, CloudError::NotAuthenticated { .. }), "{err:?}");
    }

    #[tokio::test]
    async fn broker_refresh_502_is_offline_not_signed_out() {
        let (base, _) = start_mock_broker(MockBrokerBehavior {
            refresh_unreachable_box: true,
            ..Default::default()
        });
        let http = http_client().expect("http client");
        let err = exchange_token_broker(&http, &base, "refresh", serde_json::json!({ "refresh_token": "OLD" }))
            .await
            .expect_err("502 must fail");
        assert!(matches!(err, CloudError::Offline { .. }), "{err:?}");
    }

    #[tokio::test]
    async fn broker_unreachable_is_offline() {
        // A port nothing listens on: connect refused, not a 400.
        let listener = TcpListener::bind(("127.0.0.1", 0)).expect("probe bind");
        let port = listener.local_addr().expect("probe addr").port();
        drop(listener);
        let http = http_client().expect("http client");
        let err = broker_config(&http, &format!("http://127.0.0.1:{port}")).await.expect_err("must fail");
        assert!(matches!(err, CloudError::Offline { .. }), "{err:?}");
        let err = exchange_token_broker(
            &http,
            &format!("http://127.0.0.1:{port}"),
            "refresh",
            serde_json::json!({ "refresh_token": "OLD" }),
        )
        .await
        .expect_err("must fail");
        assert!(matches!(err, CloudError::Offline { .. }), "{err:?}");
    }

    #[tokio::test]
    async fn resolve_prefers_the_broker_when_it_answers() {
        let (base, _) = start_mock_broker(MockBrokerBehavior::default());
        let http = http_client().expect("http client");
        let resolved = resolve_credentials_with(Some(base), &http, false, || load_byo_credentials("box"))
            .await
            .expect("resolve");
        assert_eq!(resolved, ResolvedCredentials::Broker { client_id: "mock-client-id".into() });
        assert_eq!(resolved.source(), SecretSource::Broker);
    }

    #[tokio::test]
    async fn resolve_prefer_byo_skips_the_broker() {
        // The mock broker answers, but the preference wins: the user's own
        // app is used, and the broker is never probed.
        let (base, seen) = start_mock_broker(MockBrokerBehavior::default());
        let http = http_client().expect("http client");
        let byo = ByoCredentials { client_id: "my-id".into(), client_secret: "my-secret".into() };
        let resolved = resolve_credentials_with(Some(base), &http, true, || Ok(Some(byo.clone())))
            .await
            .expect("resolve");
        assert_eq!(resolved, ResolvedCredentials::Byo(byo));
        assert_eq!(resolved.source(), SecretSource::Byo);
        assert!(seen.lock().expect("seen lock").is_empty(), "broker must not be probed");
    }

    #[tokio::test]
    async fn resolve_prefer_byo_without_credentials_errors() {
        let (base, _) = start_mock_broker(MockBrokerBehavior::default());
        let http = http_client().expect("http client");
        let err = resolve_credentials_with(Some(base), &http, true, || Ok(None))
            .await
            .expect_err("prefer-byo with no creds must fail");
        match err {
            CloudError::NotConfigured { message } => {
                assert!(message.contains("your own Box app"), "{message}");
            }
            other => panic!("expected NotConfigured, got {other:?}"),
        }
    }

    #[tokio::test]
    async fn broker_revoke_sends_the_token() {
        let (base, seen) = start_mock_broker(MockBrokerBehavior::default());
        let http = http_client().expect("http client");
        revoke_token_broker(&http, &base, "REFRESH-1").await.expect("revoke");
        let seen = seen.lock().expect("seen lock");
        assert_eq!(seen.len(), 1);
        assert_eq!(seen[0].0, "POST /revoke");
        let body: serde_json::Value = serde_json::from_str(&seen[0].1).expect("revoke body json");
        assert_eq!(body, serde_json::json!({ "token": "REFRESH-1" }));
    }

    #[tokio::test]
    async fn broker_revoke_400_is_a_provider_error() {
        let (base, _) = start_mock_broker(MockBrokerBehavior { revoke_status: 400, ..Default::default() });
        let http = http_client().expect("http client");
        let err = revoke_token_broker(&http, &base, "TOKEN-1").await.expect_err("400 must fail");
        assert!(matches!(err, CloudError::Provider { .. }), "{err:?}");
    }

    #[tokio::test]
    async fn broker_revoke_unreachable_is_offline() {
        let port = dead_port();
        let http = http_client().expect("http client");
        let err = revoke_token_broker(&http, &format!("http://127.0.0.1:{port}"), "TOKEN-1")
            .await
            .expect_err("must fail");
        assert!(matches!(err, CloudError::Offline { .. }), "{err:?}");
    }

    /// A broker-issued client, built directly (no keychain): the revoke
    /// path reads the stored pair, never the keychain, for the token.
    fn broker_issued_client() -> BoxClient {
        BoxClient {
            http: http_client().expect("http client"),
            account: CloudAccount { provider: "box".into(), id: "u1".into(), login: "u1@example.com".into(), name: "Test User".into() },
            tokens: Mutex::new(TokenSet {
                access_token: "ACCESS-1".into(),
                refresh_token: Some("REFRESH-1".into()),
                expires_at_unix: 0,
                scope: BOX_SCOPE_READWRITE.into(),
                issued_via_broker: true,
            }),
            refresh_lock: tokio::sync::Mutex::new(()),
        }
    }

    #[tokio::test]
    async fn broker_issued_revoke_revokes_at_the_broker() {
        let (base, seen) = start_mock_broker(MockBrokerBehavior::default());
        let client = broker_issued_client();
        client.revoke_broker_issued(Some(base)).await.expect("revoke");
        let seen = seen.lock().expect("seen lock");
        assert_eq!(seen.len(), 1);
        assert_eq!(seen[0].0, "POST /revoke");
        let body: serde_json::Value = serde_json::from_str(&seen[0].1).expect("revoke body json");
        // The refresh token goes (60-day life), not the access token.
        assert_eq!(body, serde_json::json!({ "token": "REFRESH-1" }));
    }

    #[tokio::test]
    async fn broker_issued_revoke_down_still_deletes_locally_but_warns() {
        let port = dead_port();
        let client = broker_issued_client();
        let err = client
            .revoke_broker_issued(Some(format!("http://127.0.0.1:{port}")))
            .await
            .expect_err("broker-down revoke must fail");
        match err {
            CloudError::Provider { message } => {
                assert!(message.contains("removed from this computer"), "{message}");
                assert!(message.contains("box.com"), "{message}");
                assert!(!message.contains("revoked and removed"), "{message}");
            }
            other => panic!("expected Provider warning, got {other:?}"),
        }
    }

    /// A BYO-issued client, built directly (no keychain): the revoke path
    /// reads the saved credentials, never the keychain, for the token.
    fn byo_issued_client() -> BoxClient {
        BoxClient {
            http: http_client().expect("http client"),
            account: CloudAccount { provider: "box".into(), id: "u1".into(), login: "u1@example.com".into(), name: "Test User".into() },
            tokens: Mutex::new(TokenSet {
                access_token: "ACCESS-1".into(),
                refresh_token: Some("REFRESH-1".into()),
                expires_at_unix: now_unix() + 3600,
                scope: BOX_SCOPE_READWRITE.into(),
                issued_via_broker: false,
            }),
            refresh_lock: tokio::sync::Mutex::new(()),
        }
    }

    /// BUG #10 remainder (1): a 401 retry must not clobber a freshly
    /// refreshed token's expiry. The stored pair is the FRESH one (another
    /// concurrent request already refreshed); expiring the STALE token
    /// that failed must leave it alone.
    #[test]
    fn expire_token_if_current_leaves_fresh_token_alone() {
        let client = byo_issued_client();
        let fresh_expiry = now_unix() + 3600;
        {
            let mut tokens = client.tokens.lock().expect("box token lock");
            tokens.access_token = "FRESH-ACCESS".into();
            tokens.expires_at_unix = fresh_expiry;
        }
        assert!(!client.expire_token_if_current("STALE-ACCESS"));
        let tokens = client.tokens.lock().expect("box token lock");
        assert_eq!(tokens.access_token, "FRESH-ACCESS");
        assert_eq!(tokens.expires_at_unix, fresh_expiry);
    }

    /// BUG #10 remainder (1), other half: when the stored token IS the one
    /// that got the 401, it is expired so the retry refreshes.
    #[test]
    fn expire_token_if_current_expires_the_failing_token() {
        let client = byo_issued_client();
        assert!(client.expire_token_if_current("ACCESS-1"));
        let tokens = client.tokens.lock().expect("box token lock");
        assert_eq!(tokens.expires_at_unix, 0);
    }

    /// BUG #10 remainder (2): when the BYO credentials can't even be
    /// loaded (keychain failure / damaged entry), `revoke` must STILL
    /// delete the local tokens — the old early `?` returned before
    /// `delete_tokens` and left a zombie token behind. The load error
    /// still surfaces; only the delete is no longer skipped.
    #[tokio::test]
    async fn byo_revoke_still_deletes_tokens_when_credential_load_fails() {
        use std::sync::atomic::{AtomicBool, Ordering};
        let client = byo_issued_client();
        let deleted = Arc::new(AtomicBool::new(false));
        let deleted_for_closure = Arc::clone(&deleted);
        let err = client
            .revoke_with(
                || {
                    Err(CloudError::Keychain { message: "keychain refused".into() })
                },
                move || {
                    deleted_for_closure.store(true, Ordering::SeqCst);
                    Ok(())
                },
            )
            .await
            .expect_err("credential-load failure must still surface");
        assert!(matches!(err, CloudError::Keychain { .. }), "{err:?}");
        assert!(deleted.load(Ordering::SeqCst), "delete_tokens must run even when credential load fails");
    }

    /// BUG #10 remainder (2), happy side: no saved BYO credentials means
    /// nothing to revoke at Box, and the local delete still runs.
    #[tokio::test]
    async fn byo_revoke_with_no_credentials_still_deletes_tokens() {
        use std::sync::atomic::{AtomicBool, Ordering};
        let client = byo_issued_client();
        let deleted = Arc::new(AtomicBool::new(false));
        let deleted_for_closure = Arc::clone(&deleted);
        client
            .revoke_with(
                || Ok(None),
                move || {
                    deleted_for_closure.store(true, Ordering::SeqCst);
                    Ok(())
                },
            )
            .await
            .expect("no credentials means nothing to revoke");
        assert!(deleted.load(Ordering::SeqCst), "delete_tokens must run when there are no credentials");
    }
    /// path against the deployed broker with a fake code. Expects a clean
    /// provider error (invalid_client from Box via the broker — the broker
    /// still runs the placeholder secret), no hang, no token stored (this
    /// fn stores nothing). Run: `cargo test --bin titer cloud
    /// live_exchange -- --ignored`. If the egress proxy blocks reqwest in
    /// tests, this fails at connect and the probe falls back to a curl
    /// POST /exchange (see the lane log).
    #[tokio::test]
    #[ignore]
    async fn live_exchange_invalid_client() {
        let base = std::env::var("TITER_BOX_BROKER_URL")
            .ok()
            .filter(|v| !v.trim().is_empty())
            .unwrap_or_else(|| "https://box-broker.smitpatel.net".to_string());
        let http = http_client().expect("http client");
        let err = exchange_token_broker(
            &http,
            &base,
            "exchange",
            serde_json::json!({
                "code": "INT-FAKE-CODE",
                "code_verifier": "INT-FAKE-VERIFIER",
                "redirect_uri": "http://127.0.0.1:9/callback",
            }),
        )
        .await
        .expect_err("a fake code must fail");
        assert!(matches!(err, CloudError::Provider { .. }), "{err:?}");
    }

    /// M2: the folder listing carries `total_count`, which `list()` pages
    /// against — without it a >1,000-item folder was silently truncated.
    #[test]
    fn list_response_carries_total_count() {
        let parsed: BoxListResponse = serde_json::from_str(
            r#"{"total_count": 2500, "entries": [{"id": "1", "type": "file", "name": "a.hlx"}]}"#,
        )
        .expect("list response must parse");
        assert_eq!(parsed.total_count, Some(2500));
        assert_eq!(parsed.entries.len(), 1);
    }

    /// M2: upload answers reuse `BoxListResponse` and carry no
    /// `total_count` — the field must default, not fail the parse.
    #[test]
    fn list_response_without_total_count_still_parses() {
        let parsed: BoxListResponse =
            serde_json::from_str(r#"{"entries": [{"id": "1", "type": "file", "name": "a.hlx"}]}"#)
                .expect("list response must parse");
        assert_eq!(parsed.total_count, None);
    }

    fn box_item_with_etag(etag: Option<&str>) -> BoxItem {
        BoxItem {
            id: "123".into(),
            kind: "file".into(),
            name: "a.hlx".into(),
            size: Some(10),
            modified_at: None,
            sha1: None,
            etag: etag.map(str::to_string),
            version_number: Some("1".into()),
            path_collection: None,
            parent: None,
        }
    }

    /// L1: a non-forced upload with no etag is refused, never sent
    /// unconditional — otherwise a racing edit is silently overwritten.
    #[test]
    fn conditional_upload_etag_refuses_a_missing_etag() {
        let meta = box_item_with_etag(None);
        let err = conditional_upload_etag(&meta, false).expect_err("a missing etag must refuse the upload");
        assert!(matches!(err, CloudError::Provider { .. }), "{err:?}");
    }

    /// L1, other sides: an etag is passed through, and a forced
    /// overwrite sends none by design.
    #[test]
    fn conditional_upload_etag_passes_an_etag_and_skips_on_force() {
        let meta = box_item_with_etag(Some("3"));
        assert_eq!(conditional_upload_etag(&meta, false).expect("etag present"), Some("3".to_string()));
        assert_eq!(conditional_upload_etag(&meta, true).expect("force skips the check"), None);
        let no_etag = box_item_with_etag(None);
        assert_eq!(conditional_upload_etag(&no_etag, true).expect("force skips the check"), None);
    }

    /// Starts a mock Box API on an ephemeral loopback port, in a detached
    /// thread, and returns its base URL plus the `offset` query values it
    /// saw. Each page holds 1,000 entries of a 2,500-entry folder, like
    /// the real API: page 0 (offset 0), page 1 (offset 1000), page 2
    /// (offset 2000, short — the last page). Same shape as
    /// `start_mock_broker` above; this mocks Box, never the broker.
    fn start_mock_box_api() -> (String, Arc<Mutex<Vec<String>>>) {
        let listener = TcpListener::bind(("127.0.0.1", 0)).expect("mock box bind");
        let port = listener.local_addr().expect("mock box addr").port();
        let seen: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
        let seen_for_thread = Arc::clone(&seen);
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { continue };
                let mut reader = BufReader::new(stream.try_clone().expect("mock box clone"));
                let mut request_line = String::new();
                if reader.read_line(&mut request_line).is_err() {
                    continue;
                }
                loop {
                    let mut line = String::new();
                    match reader.read_line(&mut line) {
                        Ok(0) | Err(_) => break,
                        Ok(_) => {
                            if line == "\r\n" {
                                break;
                            }
                        }
                    }
                }
                let parts: Vec<&str> = request_line.split_whitespace().collect();
                let path = parts.get(1).copied().unwrap_or("");
                let offset = path
                    .split("offset=")
                    .nth(1)
                    .and_then(|rest| rest.split('&').next())
                    .unwrap_or("")
                    .to_string();
                seen_for_thread.lock().expect("mock box seen lock").push(offset.clone());
                let offset_n: usize = offset.parse().unwrap_or(0);
                let remaining = 2500usize.saturating_sub(offset_n);
                let page_len = remaining.min(1000);
                let entries: Vec<String> = (0..page_len)
                    .map(|i| {
                        let n = offset_n + i;
                        format!(r#"{{"id":"f{n}","type":"file","name":"f{n}.hlx"}}"#)
                    })
                    .collect();
                let payload = format!(r#"{{"total_count":2500,"entries":[{}]}}"#, entries.join(","));
                let response = format!(
                    "HTTP/1.1 200\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    payload.len(),
                    payload
                );
                let _ = stream.write_all(response.as_bytes());
            }
        });
        (format!("http://127.0.0.1:{port}"), seen)
    }

    /// Sweep-baseline box-list: the `list()` paging loop must return all
    /// 2,500 entries of a folder, fetching pages at offsets 0 / 1000 /
    /// 2000 against the mock API — not just the first 1,000. Pre-fix
    /// FAIL: a single-page list returns 1,000 entries and never asks for
    /// offset 1000; post-fix PASS: all 2,500 arrive, in order.
    #[tokio::test]
    async fn list_pages_through_a_2500_entry_folder() {
        let (base, seen) = start_mock_box_api();
        std::env::set_var("TITER_BOX_API_BASE", &base);
        let result = byo_issued_client().list("0").await;
        std::env::remove_var("TITER_BOX_API_BASE");
        let entries = result.expect("mock Box list succeeds");
        assert_eq!(entries.len(), 2500, "a 2,500-entry folder must yield all entries, not one page");
        assert_eq!(entries.first().map(|e| e.id.as_str()), Some("f0"));
        assert_eq!(entries.get(1000).map(|e| e.id.as_str()), Some("f1000"));
        assert_eq!(entries.last().map(|e| e.id.as_str()), Some("f2499"));
        let seen = seen.lock().expect("seen lock");
        assert_eq!(
            seen.as_slice(),
            ["0", "1000", "2000"],
            "list must page at offsets 0 / 1000 / 2000, saw {seen:?}"
        );
    }
}
