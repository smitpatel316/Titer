use crate::{cloud, cloud_box, write_atomically};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use std::{fs, path::PathBuf};
use tauri::{AppHandle, Manager};

// ── Cloud storage (v2 item 75, Box first) ─────────────────────────────────
// The commands behind src/lib/cloud.ts. All provider HTTP and all tokens live
// in Rust (cloud.rs / cloud_box.rs); the page only ever sees account identity,
// folder listings, and file bytes — never a token. See cloud.rs /
// cloud_box.rs for the design and the Box PKCE verdict.

/// The connected accounts, as the page sees them: identity only, never
/// tokens. Kept in Titer's data folder (`cloud-accounts.json`); the tokens
/// themselves live in the OS keychain, keyed by provider + account id.
pub(crate) fn cloud_registry_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|dir| dir.join("cloud-accounts.json"))
}

pub(crate) fn load_cloud_registry(app: &AppHandle) -> Vec<cloud::CloudAccount> {
    cloud_registry_file(app)
        .and_then(|file| fs::read_to_string(file).ok())
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

pub(crate) fn save_cloud_registry(app: &AppHandle, accounts: &[cloud::CloudAccount]) -> Result<(), cloud::CloudError> {
    let Some(file) = cloud_registry_file(app) else {
        return Err(cloud::CloudError::provider("Couldn't find the app-data folder."));
    };
    let text = serde_json::to_string(accounts)
        .map_err(|e| cloud::CloudError::provider(format!("Couldn't record the cloud account: {e}")))?;
    if let Some(parent) = file.parent() {
        fs::create_dir_all(parent).map_err(|e| cloud::CloudError::provider(e.to_string()))?;
    }
    write_atomically(&file, text.as_bytes()).map_err(cloud::CloudError::provider)
}

/// "Always use my own Box app" (Settings → Connected Storage): a persisted
/// bool beside the registry (`cloud-settings.json`). When set, Box connects
/// skip the broker entirely and use the user's own app credentials — the
/// escape hatch for a tenant that hasn't enabled the shared Titer app.
/// Missing or unreadable file means "not set" (broker-first, as today).
pub(crate) fn cloud_settings_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|dir| dir.join("cloud-settings.json"))
}

pub(crate) fn load_box_prefer_byo(app: &AppHandle) -> bool {
    cloud_settings_file(app)
        .and_then(|file| fs::read_to_string(file).ok())
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .and_then(|v| v.get("boxPreferByo")?.as_bool())
        .unwrap_or(false)
}

pub(crate) fn save_box_prefer_byo(app: &AppHandle, prefer_byo: bool) -> Result<(), cloud::CloudError> {
    let Some(file) = cloud_settings_file(app) else {
        return Err(cloud::CloudError::provider("Couldn't find the app-data folder."));
    };
    let text = serde_json::to_string(&serde_json::json!({ "boxPreferByo": prefer_byo }))
        .map_err(|e| cloud::CloudError::provider(format!("Couldn't record the Box preference: {e}")))?;
    if let Some(parent) = file.parent() {
        fs::create_dir_all(parent).map_err(|e| cloud::CloudError::provider(e.to_string()))?;
    }
    write_atomically(&file, text.as_bytes()).map_err(cloud::CloudError::provider)
}

pub(crate) fn decode_base64(base64: &str) -> Result<Vec<u8>, cloud::CloudError> {
    BASE64.decode(base64).map_err(|_| cloud::CloudError::provider("That file's bytes couldn't be read."))
}

/// The provider client for one account: the real Box client, or the
/// in-memory mock (dev/QA only — the file layer, conflict dialog and offline
/// behaviour without network or real accounts).
/// The provider client for one `cloud_*` call. Box calls share ONE
/// client per account (see `cached_box_client` in cloud_box.rs): two
/// fresh clients racing a refresh each spend the same single-use refresh
/// token, and the loser used to delete the winner's fresh pair.
pub(crate) fn cloud_provider(
    app: &AppHandle,
    mock: &cloud::MockProvider,
    provider: &str,
    account_id: &str,
) -> Result<std::sync::Arc<dyn cloud::CloudProvider>, cloud::CloudError> {
    match provider {
        cloud::PROVIDER_MOCK => Ok(std::sync::Arc::new(mock.clone())),
        cloud::PROVIDER_BOX => {
            let accounts = load_cloud_registry(app);
            let account =
                accounts.iter().find(|a| a.provider == cloud::PROVIDER_BOX && a.id == account_id).ok_or_else(|| {
                    cloud::CloudError::NotAuthenticated { message: "That Box account isn't connected.".into() }
                })?;
            Ok(cloud_box::cached_box_client(&account.id, &account.login, &account.name)?)
        }
        _ => Err(cloud::CloudError::provider("Unknown cloud provider.")),
    }
}

/// What the Settings → Connected Storage page shows: the accounts, and
/// whether Box has credentials saved (BYO) or a broker to use. Booleans
/// only — no secrets cross the bridge, ever. `box_broker_reachable` is a
/// live probe (a short `/config` check): the broker can be configured but
/// down, and the page shows which path a connect would actually take.
/// `box_prefer_byo` is the persisted "Always use my own Box app" toggle.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CloudStatus {
    pub(crate) accounts: Vec<cloud::CloudAccount>,
    pub(crate) box_has_credentials: bool,
    pub(crate) box_has_broker: bool,
    pub(crate) box_broker_reachable: bool,
    pub(crate) box_prefer_byo: bool,
}

#[tauri::command]
pub(crate) async fn cloud_status(app: AppHandle) -> CloudStatus {
    CloudStatus {
        accounts: load_cloud_registry(&app),
        box_has_credentials: matches!(cloud::load_byo_credentials("box"), Ok(Some(_))),
        box_has_broker: cloud_box::broker_configured(),
        box_broker_reachable: cloud_box::broker_available().await,
        box_prefer_byo: load_box_prefer_byo(&app),
    }
}

/// Sets the persisted "Always use my own Box app" preference for Box
/// sign-in (skips the Titer broker; see `load_box_prefer_byo`). Async
/// (seq 248): the preference file is written on a blocking-pool thread,
/// like every other file-IO command.
#[tauri::command]
pub(crate) async fn cloud_set_box_prefer_byo(app: AppHandle, prefer_byo: bool) -> Result<(), cloud::CloudError> {
    tokio::task::spawn_blocking(move || save_box_prefer_byo(&app, prefer_byo))
        .await
        .map_err(|e| cloud::CloudError::provider(e.to_string()))?
}

/// Saves the user's own Box app credentials (client id + secret) to the OS
/// keychain. They are validated at connect time, not here — Box is the one
/// that can say whether they work.
#[tauri::command]
pub(crate) fn cloud_save_box_credentials(client_id: String, client_secret: String) -> Result<(), cloud::CloudError> {
    let client_id = client_id.trim().to_string();
    let client_secret = client_secret.trim().to_string();
    if client_id.is_empty() || client_secret.is_empty() {
        return Err(cloud::CloudError::provider("A client ID and a client secret are both needed."));
    }
    if client_id == cloud_box::BOX_CLIENT_ID_PLACEHOLDER {
        return Err(cloud::CloudError::provider("That is the placeholder, not a real client ID."));
    }
    cloud::save_byo_credentials("box", &cloud::ByoCredentials { client_id, client_secret })
}

/// The Box connect flow (loopback + system browser + immediate exchange).
/// Records the account in the registry on success. The persisted "Always
/// use my own Box app" preference is consulted here, so the connect takes
/// the user's own app when they asked for it.
#[tauri::command]
pub(crate) async fn cloud_connect_box(app: AppHandle) -> Result<cloud::CloudAccount, cloud::CloudError> {
    let account = cloud_box::connect_box(load_box_prefer_byo(&app)).await?;
    // The connect saved a fresh pair to the keychain: drop any cached
    // client from before the reconnect, which still holds the old pair
    // in memory.
    cloud_box::drop_cached_box_client(&account.id);
    let mut accounts = load_cloud_registry(&app);
    accounts.retain(|a| !(a.provider == account.provider && a.id == account.id));
    accounts.push(account.clone());
    save_cloud_registry(&app, &accounts)?;
    Ok(account)
}

/// Disconnect: drops the account from the registry, then revokes
/// server-side best-effort and deletes the keychain entry. The old order
/// (provider client first, `?` on failure) left a permanent zombie
/// account whenever the tokens were already gone — a failed refresh had
/// deleted them, or Box had revoked them — because the early return ran
/// before the registry removal. The open document and its cache stay; the
/// next save fails with a clear error and the local-copy escape hatch.
/// `revoke()` deletes the local tokens even when the server-side
/// revocation fails, so the revoke error is returned (not swallowed), and
/// the user sees the "token may still be valid at Box" warning instead of
/// a "revoked and removed" claim that isn't true.
#[tauri::command]
pub(crate) async fn cloud_disconnect(
    app: AppHandle,
    mock: tauri::State<'_, cloud::MockProvider>,
    provider: String,
    account_id: String,
) -> Result<(), cloud::CloudError> {
    // Build the client first (it needs the registry entry), but remove
    // the registry entry before ANY early return can skip it: a disconnect
    // must never leave a zombie account behind when there is nothing left
    // to revoke.
    let client = cloud_provider(&app, &mock, &provider, &account_id);
    let mut accounts = load_cloud_registry(&app);
    accounts.retain(|a| !(a.provider == provider && a.id == account_id));
    save_cloud_registry(&app, &accounts)?;
    cloud_box::drop_cached_box_client(&account_id);
    // Best-effort revoke: the account is already gone from the registry,
    // so "not authenticated" (tokens already deleted) is a clean
    // disconnect, not an error.
    match client {
        Ok(client) => client.revoke().await,
        Err(cloud::CloudError::NotAuthenticated { .. }) => Ok(()),
        Err(e) => Err(e),
    }
}

#[tauri::command]
pub(crate) async fn cloud_list(
    app: AppHandle,
    mock: tauri::State<'_, cloud::MockProvider>,
    provider: String,
    account_id: String,
    folder_id: String,
) -> Result<Vec<cloud::RemoteEntry>, cloud::CloudError> {
    cloud_provider(&app, &mock, &provider, &account_id)?.list(&folder_id).await
}

/// Downloads a remote file AND writes the local cache copy (the app-data
/// dir, keyed by provider + file id) the open document edits from.
#[tauri::command]
pub(crate) async fn cloud_download(
    app: AppHandle,
    mock: tauri::State<'_, cloud::MockProvider>,
    provider: String,
    account_id: String,
    file_id: String,
) -> Result<cloud::RemoteDownload, cloud::CloudError> {
    let downloaded = cloud_provider(&app, &mock, &provider, &account_id)?.download(&file_id).await?;
    let bytes = decode_base64(&downloaded.base64)?;
    let meta = cloud::CacheMeta::from(&downloaded);
    cloud::write_cache(&app, &provider, &file_id, &downloaded.name, &bytes, &meta)?;
    Ok(downloaded)
}

/// The cache copy of a remote file, for opening while offline. The version
/// comes from the cache sidecar (see `write_cache`): a legacy cache written
/// before the sidecar returns `version: None`, and a later save of it
/// conflicts rather than silently clobbering. Async (seq 248): the cache
/// read runs on a blocking-pool thread, like every other file-IO command.
#[tauri::command]
pub(crate) async fn cloud_read_cache(
    app: AppHandle,
    provider: String,
    file_id: String,
    name: String,
) -> Result<cloud::RemoteDownload, cloud::CloudError> {
    let cache_name = name.clone();
    let cached = tokio::task::spawn_blocking(move || cloud::read_cache(&app, &provider, &file_id, &cache_name))
        .await
        .map_err(|e| cloud::CloudError::provider(e.to_string()))?
        .ok_or_else(|| cloud::CloudError::NotFound {
            message: "No saved copy of that file is on this computer.".into(),
        })?;
    Ok(cloud::RemoteDownload {
        base64: BASE64.encode(&cached.bytes),
        name,
        version: cached.version,
        sha1: cached.sha1,
        modified_at: cached.modified_at,
    })
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub(crate) async fn cloud_upload(
    app: AppHandle,
    mock: tauri::State<'_, cloud::MockProvider>,
    provider: String,
    account_id: String,
    file_id: String,
    name: String,
    base64: String,
    expected_version: Option<String>,
    force: bool,
) -> Result<cloud::RemoteVersion, cloud::CloudError> {
    let bytes = decode_base64(&base64)?;
    let saved = cloud_provider(&app, &mock, &provider, &account_id)?
        .upload_version(&file_id, &bytes, expected_version.as_deref(), force)
        .await?;
    // The cache now holds what was just saved.
    let meta = cloud::CacheMeta::from(&saved);
    cloud::write_cache(&app, &provider, &file_id, &name, &bytes, &meta)?;
    Ok(saved)
}

#[tauri::command]
pub(crate) async fn cloud_upload_new(
    mock: tauri::State<'_, cloud::MockProvider>,
    app: AppHandle,
    provider: String,
    account_id: String,
    folder_id: String,
    name: String,
    base64: String,
) -> Result<cloud::RemoteEntry, cloud::CloudError> {
    let bytes = decode_base64(&base64)?;
    cloud_provider(&app, &mock, &provider, &account_id)?.upload_new(&folder_id, &name, &bytes).await
}

#[tauri::command]
pub(crate) async fn cloud_create_folder(
    app: AppHandle,
    mock: tauri::State<'_, cloud::MockProvider>,
    provider: String,
    account_id: String,
    parent_id: String,
    name: String,
) -> Result<cloud::RemoteEntry, cloud::CloudError> {
    cloud_provider(&app, &mock, &provider, &account_id)?.create_folder(&parent_id, &name).await
}

#[tauri::command]
pub(crate) async fn cloud_move(
    app: AppHandle,
    mock: tauri::State<'_, cloud::MockProvider>,
    provider: String,
    account_id: String,
    file_id: String,
    new_parent_id: String,
    is_folder: bool,
) -> Result<cloud::RemoteEntry, cloud::CloudError> {
    cloud_provider(&app, &mock, &provider, &account_id)?.move_item(&file_id, &new_parent_id, is_folder).await
}

#[tauri::command]
pub(crate) async fn cloud_metadata(
    app: AppHandle,
    mock: tauri::State<'_, cloud::MockProvider>,
    provider: String,
    account_id: String,
    file_id: String,
) -> Result<cloud::RemoteEntry, cloud::CloudError> {
    cloud_provider(&app, &mock, &provider, &account_id)?.get_metadata(&file_id).await
}

#[tauri::command]
pub(crate) async fn cloud_revisions(
    app: AppHandle,
    mock: tauri::State<'_, cloud::MockProvider>,
    provider: String,
    account_id: String,
    file_id: String,
) -> Result<Vec<cloud::RemoteVersion>, cloud::CloudError> {
    cloud_provider(&app, &mock, &provider, &account_id)?.list_revisions(&file_id).await
}

/// Dev/QA only: flips the mock provider offline (every operation fails as
/// if the network were gone) and back.
#[tauri::command]
pub(crate) fn cloud_mock_set_offline(mock: tauri::State<'_, cloud::MockProvider>, offline: bool) {
    mock.set_offline(offline);
}

/// Dev/QA only: empties the mock provider back to just the root folder.
#[tauri::command]
pub(crate) fn cloud_mock_reset(mock: tauri::State<'_, cloud::MockProvider>) {
    mock.reset();
}

/// Deployment settings come only from the process environment. A webview
/// cannot supply a path or turn this into a general file reader.
#[tauri::command]
pub(crate) fn managed_extension() -> Result<Option<serde_json::Value>, String> {
    use sha2::{Digest, Sha256};
    use std::io::Read;
    let var = |name: &str| std::env::var(name).map_err(|_| format!("Missing managed setting {name}"));
    let settings = ["TITER_MANAGED_ZIP", "TITER_MANAGED_SHA256", "TITER_MANAGED_VERSION", "TITER_MANAGED_GRANTS"];
    if settings.iter().all(|k| std::env::var_os(k).is_none()) {
        return Ok(None);
    }
    let file = fs::File::open(var(settings[0])?).map_err(|_| "Cannot open managed ZIP")?;
    let mut bytes = Vec::new();
    let limit = 8 * 1024 * 1024;
    file.take(limit + 1).read_to_end(&mut bytes).map_err(|_| "Cannot read managed ZIP")?;
    let digest = format!("{:x}", Sha256::digest(&bytes));
    if bytes.len() as u64 > limit || digest != var(settings[1])? {
        return Err("Managed ZIP exceeds 8 MiB or failed integrity verification".into());
    }
    let grants = var(settings[3])?;
    Ok(Some(serde_json::json!({
        "bytes": BASE64.encode(bytes), "sha256": digest, "appVersion": var(settings[2])?,
        "grants": grants.split(',').map(str::trim).collect::<Vec<_>>()
    })))
}

/// A fixed review route only. OAuth provider permissions stay separate.
#[tauri::command]
pub(crate) fn open_plugin_review(origin: String, review_id: String) -> Result<(), cloud::CloudError> {
    cloud::open_plugin_review(&origin, &review_id)
}

/// Opens a URL in the system browser. Only provider authorize hosts are
/// allowed (see cloud.rs) — the page can never open an arbitrary URL.
#[tauri::command]
pub(crate) fn open_url(url: String) -> Result<(), cloud::CloudError> {
    cloud::open_browser_url(&url)
}

