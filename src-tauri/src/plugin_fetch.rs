//! Single-hop HTTP transport for the plugin host fetch broker
//! (`titer.fetch`, Med #31).
//!
//! The renderer broker (`src/plugins/host-fetch.ts`) owns every policy
//! decision — declared-origin allowlist, redirect-hop revalidation,
//! hop bound, cross-origin Authorization stripping, method rewriting —
//! but WKWebView's `fetch` with `redirect: "manual"` returns an opaque
//! redirect (no status, no Location), so a declared `/start` → 302 →
//! `/final` could not be followed through the broker at all. This
//! command performs exactly ONE request with redirects disabled and
//! hands the raw status/Location/body back to the broker loop, which
//! revalidates the hop before issuing the next one.
//!
//! Reachability: plugins run in a Tauri Isolation frame with no Tauri
//! bridge, so plugin code cannot invoke this command directly — it
//! arrives only through the broker after the capability guard and the
//! manifest allowlist have passed. The checks mirrored here (fetchable
//! scheme/host, no URL userinfo, method and header blocklists, 25 MiB
//! body cap) are defence in depth for the app-window caller, matching
//! `isFetchableOrigin` / `BLOCKED_HEADERS` on the TS side.

use base64::{engine::general_purpose::STANDARD, Engine as _};
use std::sync::OnceLock;
use std::time::Duration;

/// Largest response body handed back across the bridge (mirrors
/// `HOST_FETCH_MAX_BODY_BYTES` on the TS side). The request body is
/// capped at the same bound before it is decoded.
const MAX_BODY_BYTES: usize = 25 * 1024 * 1024;

/// Default per-hop timeout when the broker passes none (mirrors
/// `HOST_FETCH_TIMEOUT_MS` on the TS side), and the ceiling a passed
/// timeout is clamped to (sweep 131 Med #5: no timeout at all meant
/// a stalled server parked the hop — and the plugin — forever).
const DEFAULT_TIMEOUT_MS: u64 = 60_000;
const MAX_TIMEOUT_MS: u64 = 300_000;

/// The effective hop timeout: the broker's value clamped to
/// `1..=MAX_TIMEOUT_MS`, or the default when it passes none.
fn effective_timeout_ms(timeout_ms: Option<u64>) -> u64 {
    timeout_ms.map(|ms| ms.clamp(1, MAX_TIMEOUT_MS)).unwrap_or(DEFAULT_TIMEOUT_MS)
}

/// Methods the broker may use (mirrors `ALLOWED_METHODS`).
const ALLOWED_METHODS: [&str; 7] = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

/// Headers never forwarded (mirrors `BLOCKED_HEADERS`).
const BLOCKED_HEADERS: [&str; 9] = [
    "host",
    "content-length",
    "connection",
    "cookie",
    "set-cookie",
    "transfer-encoding",
    "upgrade",
    "proxy-authorization",
    "te",
];

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginFetchHop {
    pub status: u16,
    pub location: Option<String>,
    pub content_type: Option<String>,
    pub body_base64: String,
    /// The body ran past the cap and stopped early; the broker turns a
    /// final-hop truncation into its plain "larger than 25 MB" error.
    pub body_truncated: bool,
}

/// Whether a status is a redirect the broker may follow (mirrors
/// `REDIRECT_STATUSES` on the TS side). Redirect bodies are never
/// read (see `plugin_fetch_hop`).
fn is_redirect_status(status: u16) -> bool {
    matches!(status, 301 | 302 | 303 | 307 | 308)
}

fn client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            // Sweep 131 Med #5: a default timeout on the client itself
            // (the per-request timeout below overrides it), so no hop
            // can park forever on a stalled server.
            .timeout(Duration::from_millis(DEFAULT_TIMEOUT_MS))
            .connect_timeout(Duration::from_secs(15))
            // No automatic decompression: `chunk()` would allocate a
            // whole decompressed chunk before the body cap could be
            // checked, so a small gzip/brotli/deflate bomb expanded
            // unbounded in memory first. Identity encoding keeps
            // every chunk network-sized and the cap check ahead of
            // the allocation it guards.
            .gzip(false)
            .brotli(false)
            .deflate(false)
            .build()
            .expect("plugin fetch client builds (no TLS config to fail)")
    })
}

/// Whether a URL is fetchable at all: https anywhere, or http only for
/// a loopback host (mirrors `isFetchableOrigin`).
fn is_fetchable(url: &reqwest::Url) -> bool {
    match url.scheme() {
        "https" => true,
        "http" => matches!(url.host_str(), Some("localhost") | Some("127.0.0.1") | Some("[::1]") | Some("::1")),
        _ => false,
    }
}

#[tauri::command]
pub async fn plugin_fetch_hop(
    url: String,
    method: String,
    headers: Vec<(String, String)>,
    body_base64: Option<String>,
    timeout_ms: Option<u64>,
) -> Result<PluginFetchHop, String> {
    let parsed = reqwest::Url::parse(&url).map_err(|_| "plugin fetch: not a URL".to_string())?;
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("plugin fetch: URLs with credentials are refused".to_string());
    }
    if !is_fetchable(&parsed) {
        return Err("plugin fetch: unfetchable URL".to_string());
    }
    let method_upper = method.trim().to_ascii_uppercase();
    if !ALLOWED_METHODS.contains(&method_upper.as_str()) {
        return Err("plugin fetch: method not allowed".to_string());
    }
    let is_head = method_upper == "HEAD";
    let method =
        reqwest::Method::from_bytes(method_upper.as_bytes()).map_err(|_| "plugin fetch: bad method".to_string())?;

    let mut request = client().request(method, parsed);
    request = request.timeout(Duration::from_millis(effective_timeout_ms(timeout_ms)));
    for (name, value) in &headers {
        let lower = name.trim().to_ascii_lowercase();
        if BLOCKED_HEADERS.contains(&lower.as_str()) {
            continue;
        }
        let header_name = reqwest::header::HeaderName::from_bytes(lower.as_bytes())
            .map_err(|_| "plugin fetch: bad header name".to_string())?;
        let header_value =
            reqwest::header::HeaderValue::from_str(value).map_err(|_| "plugin fetch: bad header value".to_string())?;
        request = request.header(header_name, header_value);
    }
    if let Some(encoded) = body_base64 {
        // Cap before decoding: base64 expands ~4/3, so an encoded
        // body past that bound cannot decode within the cap — refuse
        // it without allocating the decoded bytes (sweep 131 Med #5).
        if encoded.trim().len() > MAX_BODY_BYTES / 3 * 4 + 4 {
            return Err("plugin fetch: request body larger than 25 MB".to_string());
        }
        let bytes =
            STANDARD.decode(encoded.trim()).map_err(|_| "plugin fetch: body was not valid base64".to_string())?;
        if bytes.len() > MAX_BODY_BYTES {
            return Err("plugin fetch: request body larger than 25 MB".to_string());
        }
        request = request.body(bytes);
    }

    let mut response = request.send().await.map_err(|e| {
        if e.is_timeout() {
            "plugin fetch: timed out".to_string()
        } else if let Some(status) = e.status() {
            format!("plugin fetch: request failed with status {status}")
        } else {
            "plugin fetch: request failed".to_string()
        }
    })?;
    let status = response.status().as_u16();
    let location =
        response.headers().get(reqwest::header::LOCATION).and_then(|v| v.to_str().ok()).map(|s| s.to_string());
    let content_type =
        response.headers().get(reqwest::header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).map(|s| s.to_string());

    // CR on #229: a redirect hop's body is never read — the broker
    // cancels it unread before following Location. Returning the
    // status + Location immediately means a server that stalls its
    // redirect body cannot starve the follow-up hop, and no body
    // bytes cross the bridge for responses nobody consumes.
    if is_redirect_status(status) && location.is_some() {
        return Ok(PluginFetchHop {
            status,
            location,
            content_type,
            body_base64: String::new(),
            body_truncated: false,
        });
    }

    // A declared Content-Length past the cap truncates without
    // reading a byte (identity encoding, above, makes the header
    // describe the bytes that would actually arrive).
    if !is_head && response.content_length().is_some_and(|len| len > MAX_BODY_BYTES as u64) {
        return Ok(PluginFetchHop { status, location, content_type, body_base64: String::new(), body_truncated: true });
    }
    let mut body: Vec<u8> = Vec::new();
    let mut truncated = false;
    while let Some(chunk) =
        response.chunk().await.map_err(|_| "plugin fetch: response body could not be read".to_string())?
    {
        // Stream-cap: keep only the slice that fits, never extend by
        // a whole over-cap chunk first.
        let remaining = MAX_BODY_BYTES - body.len();
        if chunk.len() > remaining {
            body.extend_from_slice(&chunk[..remaining]);
            truncated = true;
            break;
        }
        body.extend_from_slice(&chunk);
    }

    Ok(PluginFetchHop {
        status,
        location,
        content_type,
        body_base64: STANDARD.encode(&body),
        body_truncated: truncated,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redirect_statuses_mirror_the_broker_set() {
        // CR on #229: these (with a Location) skip the body read; the
        // broker cancels redirect bodies unread before following.
        for status in [301, 302, 303, 307, 308] {
            assert!(is_redirect_status(status), "{status}");
        }
        for status in [200, 300, 304, 404, 500] {
            assert!(!is_redirect_status(status), "{status}");
        }
    }

    #[test]
    fn fetchable_mirrors_scheme_and_loopback_rules() {
        let ok = |s: &str| is_fetchable(&reqwest::Url::parse(s).unwrap());
        assert!(ok("https://example.com/x"));
        assert!(ok("http://localhost:8080/x"));
        assert!(ok("http://127.0.0.1/x"));
        assert!(!ok("http://example.com/x"));
        assert!(!ok("ftp://example.com/x"));
    }

    #[test]
    fn timeout_defaults_and_clamps() {
        assert_eq!(effective_timeout_ms(None), DEFAULT_TIMEOUT_MS);
        assert_eq!(effective_timeout_ms(Some(0)), 1);
        assert_eq!(effective_timeout_ms(Some(5_000)), 5_000);
        assert_eq!(effective_timeout_ms(Some(u64::MAX)), MAX_TIMEOUT_MS);
    }
}
