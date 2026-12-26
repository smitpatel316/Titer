use super::*;
use rmcp::schemars;
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, time::Duration};
use tauri::AppHandle;

/// Deserialize an `Option<Option<T>>` field so JSON null is `Some(None)`
/// (clear) and a missing key is `None` (leave) — plain serde maps both
/// to the outer `None`, so "null clears" would never reach the frontend
/// (sweep 160). Pair with `#[serde(default, deserialize_with = ...)]`:
/// `default` covers the missing key, this covers a present one.
fn double_option<'de, T, D>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    T: Deserialize<'de>,
    D: serde::Deserializer<'de>,
{
    Option::<T>::deserialize(deserializer).map(Some)
}

// ── Project tools (L2, v1.6.0) ───────────────────────────────────────────
// The window-making half lives in the shell (crate root); the file-writing
// half lives in the frontend dispatcher — Rust never serialises a project
// (GAP-4). `titer_create_project` / `titer_open_project` need the app
// handle; `titer_save_project` / `titer_import_prism` /
// `titer_import_data_file` / `titer_close_project` enqueue a job and wait
// for its outcome (see `McpState::await_job`).

/// A project path's format, from its extension — or a plain refusal. URLs
/// are never local paths: a tool arg that looks like one is refused
/// outright, not fetched.
pub(super) fn project_path_format(path: &str) -> Result<&'static str, String> {
    if path.contains("://") || path.starts_with("http:") || path.starts_with("https:") {
        return Err(format!("“{path}” is not a local file path — Titer opens files on this computer, not URLs."));
    }
    let ext = std::path::Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    match ext.as_str() {
        "hlx" => Ok("hlx"),
        "pzt" => Ok("pzt"),
        "prism" => Ok("prism"),
        "pzfx" => Ok("pzfx"),
        "pzf" => Ok("pzf"),
        _ => Err(format!(
            "“{path}” is not a project file — open a .hlx or .pzt project, or import a .prism, .pzfx or .pzf Prism file."
        )),
    }
}

/// A data file's format, from its extension — or a plain refusal. URLs
/// are never local paths: a tool arg that looks like one is refused
/// outright, not fetched.
pub(super) fn data_file_format(path: &str) -> Result<(), String> {
    if path.contains("://") || path.starts_with("http:") || path.starts_with("https:") {
        return Err(format!("“{path}” is not a local file path — Titer opens files on this computer, not URLs."));
    }
    let ext = std::path::Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    match ext.as_str() {
        "csv" | "tsv" | "txt" | "dat" | "prn" | "xlsx" => Ok(()),
        _ => Err(format!("“{path}” is not a data file — import a .csv, .tsv, .txt, .dat, .prn or .xlsx file.")),
    }
}

/// A Word/PowerPoint document path, or a plain refusal (sweep 173 B1).
pub(super) fn office_document_format(path: &str) -> Result<(), String> {
    if path.contains("://") || path.starts_with("http:") || path.starts_with("https:") {
        return Err(format!("“{path}” is not a local file path — Titer opens files on this computer, not URLs."));
    }
    let ext = std::path::Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    match ext.as_str() {
        "docx" | "pptx" => Ok(()),
        _ => Err(format!("“{path}” is not a Word or PowerPoint document — pass a .docx or .pptx file.")),
    }
}

/// A save format the agent asked for, or a plain refusal naming the three.
pub(super) fn parse_save_format(format: &str) -> Result<&'static str, String> {
    match format.to_ascii_lowercase().as_str() {
        "hlx" => Ok("hlx"),
        "prism" => Ok("prism"),
        "pzfx" => Ok("pzfx"),
        _ => Err(format!("Unknown save format “{format}” — use \"hlx\", \"prism\" or \"pzfx\".")),
    }
}

/// A fresh blank project window, for the tools that open into one (create,
/// Prism open/import): reserves its label and builds it.
pub(super) fn create_blank_window(app: &AppHandle) -> Result<String, String> {
    let label = app.state::<crate::Projects>().0.lock().unwrap().reserve(None);
    crate::build_window(app, label.clone()).map_err(|e| e.to_string())?;
    Ok(label)
}

/// How long a window-making MCP call waits for the shell's main thread to
/// answer (seq 312): building a window blocks the calling thread on the
/// main thread's reply — Tauri's `build()` and the `is_focused` /
/// position getters all `recv()` with no timeout — so a stalled main
/// thread used to park the tokio worker for ever. The tool call then hung
/// to the client's 120 s timeout, and enough parked workers wedged the
/// whole endpoint while the app sat idle. 30 s is 30× a normal creation;
/// the whole import still fits under the client's 120 s (30 create + 10
/// snapshot + 60 job), as does an open (30 create + 60 outcome).
pub(super) const WINDOW_CREATE_TIMEOUT: Duration = Duration::from_secs(30);

/// Run a window-making step on the blocking pool with a timeout, so a
/// stalled main thread parks a blocking-pool thread — never an async
/// worker — and the tool answers with a plain error instead of hanging.
/// A timed-out creation keeps running in the background: the window may
/// still appear, so the error says to check `titer_list_projects`.
pub(super) async fn run_window_create<F, T>(op: F, timeout: Duration) -> Result<T, String>
where
    F: FnOnce() -> Result<T, String> + Send + 'static,
    T: Send + 'static,
{
    let joined = tokio::task::spawn_blocking(op);
    match tokio::time::timeout(timeout, joined).await {
        Ok(Ok(result)) => result,
        Ok(Err(join_err)) => Err(format!("Creating the project window failed: {join_err}")),
        Err(_) => Err(format!(
            "The new project window did not open within {}s — Titer's main thread may be waiting (a dialog, or a busy window). The window may still appear; ask titer_list_projects for the open projects and retry if it didn't.",
            timeout.as_secs()
        )),
    }
}

/// `create_blank_window` on the blocking pool, bounded (seq 312).
pub(super) async fn create_blank_window_bounded(app: &AppHandle) -> Result<String, String> {
    let app = app.clone();
    run_window_create(move || create_blank_window(&app), WINDOW_CREATE_TIMEOUT).await
}

/// `crate::open` on the blocking pool, bounded (seq 312). TITER-468: the
/// front window is passed as `into`, so an MCP open lands as a new tab
/// there (or fills it if blank) instead of a new window; with no project
/// window, `open` makes one. Returns the window label and whether the open
/// created that window — a failed open abandons only a window it created
/// (Issue 47), never the user's front window with its other tabs.
pub(super) async fn open_bounded(app: &AppHandle, opening: crate::Opening) -> Result<(String, bool), String> {
    let app = app.clone();
    let into = crate::front_window(&app).map(|w| w.label().to_string());
    let before: Vec<String> = app.webview_windows().keys().cloned().collect();
    run_window_create(
        move || {
            crate::open(&app, into, opening)
                .map(|label| (label.clone(), !before.contains(&label)))
                .map_err(|e| e.to_string())
        },
        WINDOW_CREATE_TIMEOUT,
    )
    .await
}

/// The app handle a window-making tool needs, or the plain error when the
/// server has none (the in-process smoke test: no Tauri app there).
pub(super) fn app_handle_or_err(state: &McpState) -> Result<AppHandle, String> {
    state.app_handle().ok_or_else(|| "Titer's project windows aren't available to this server right now.".to_string())
}

/// Best-effort cleanup of a window a failed open/import/create left
/// behind (Issue 47): close it, then drop everything the server holds
/// for it — the blank snapshot it published hijacked `last_published`
/// for every project-defaulted tool call after the failure. The close is
/// best-effort — a stuck window must not stop the state cleanup, which
/// is the leak that matters — so `clear_window` runs even when the close
/// fails. The close-project job (save: discard) arms the close bypass
/// first, so a blank window the failed step left dirty closes without a
/// save prompt.
pub(super) async fn abandon_window(state: &McpState, label: &str) {
    if let Ok(job) = state.enqueue_job(
        label,
        "close-project",
        serde_json::json!({ "save": "discard" }),
        serde_json::json!({}),
    ) {
        let _ = state.await_job_or_timeout(&job.job_id, Duration::from_secs(5)).await;
    }
    let _ = state.close_window(label).await;
    state.clear_window(label);
}

/// Open a Prism file in a fresh blank window via an `import-prism` dispatch
/// job: the window's dispatcher reads the file and loads it as an untitled
/// project. Returns the window label and the job's result
/// (`{ imported_tables, warnings }`), or the job's error.
pub(super) async fn import_prism_in_new_window(
    state: &McpState,
    app: &AppHandle,
    path: &str,
) -> Result<(String, serde_json::Value), String> {
    let label = create_blank_window_bounded(app).await?;
    // Issue 47: every failure below abandons the blank window just made —
    // it stays open and hijacks `last_published` otherwise.
    let outcome: Result<(String, serde_json::Value), String> = async {
        if !state.await_snapshot(&label, |_| true, Duration::from_secs(10)).await {
            return Err(format!(
                "The new project window ({label}) did not report back within 10s, so it was closed."
            ));
        }
        let job = state.enqueue_job(&label, "import-prism", serde_json::json!({ "path": path }), serde_json::json!({}))?;
        let done = state.await_job(&job.job_id, Duration::from_secs(60)).await?;
        if done.status == JobStatus::Done {
            done.result
                .map(|result| (label.clone(), result))
                .ok_or_else(|| "The import finished without reporting what it imported.".to_string())
        } else {
            Err(done.error.unwrap_or_else(|| format!("Importing “{path}” failed.")))
        }
    }
    .await;
    match outcome {
        Ok(ok) => Ok(ok),
        Err(e) => {
            abandon_window(state, &label).await;
            Err(e)
        }
    }
}

// ── Cloud tools (L9, v1.6.0) ────────────────────────────────────────────
// Thin wrappers over the existing Rust cloud commands (main.rs +
// cloud.rs / cloud_box.rs). No OAuth work (GAP-5): `cloud_connect_box`
// stays human-only, Box BYO credentials are never tool arguments, and
// there is no disconnect tool. The mock provider is the test provider —
// the inventory's "only box is live" is about real providers, and §6
// tests these nine tools against the mock. `validate_cloud_provider`
// below accepts it only in test builds, so a production server never
// serves the mock through the MCP tools.

/// The plain error every cloud tool returns when no account of that
/// provider is connected (inventory §3.6, verbatim).
pub(super) const CONNECT_BOX_MSG: &str = "Connect Box in Titer → Settings → Connected Storage first.";

pub(super) fn validate_cloud_provider(provider: &str) -> Result<(), String> {
    match provider {
        crate::cloud::PROVIDER_BOX => Ok(()),
        // Test builds only: the mock is the in-memory fake §6 drives
        // these tools against. A production server refuses it with the
        // same plain error as any other unconnected provider, so the
        // test double is never on the public tool surface.
        #[cfg(test)]
        crate::cloud::PROVIDER_MOCK => Ok(()),
        other => Err(format!("No {other} account is connected to Titer — only Box is live today.")),
    }
}

/// The account the tool names, or the plain error when it isn't connected.
/// Box accounts live in the registry (`cloud-accounts.json`); the mock
/// needs none. An empty account id is refused outright, not looked up.
pub(super) fn require_cloud_account(app: &AppHandle, provider: &str, account_id: &str) -> Result<(), String> {
    if account_id.is_empty() {
        return Err("account_id is required — pass the account id from titer_cloud_status.".into());
    }
    if provider == crate::cloud::PROVIDER_BOX {
        let connected = crate::load_cloud_registry(app)
            .iter()
            .any(|a| a.provider == crate::cloud::PROVIDER_BOX && a.id == account_id);
        if !connected {
            return Err(CONNECT_BOX_MSG.into());
        }
    }
    Ok(())
}

/// A `CloudError` as the plain-language tool error. A conflict names the
/// remote version the upload is conditional against, so the agent can say
/// what changed; everything else carries its own message (never a status
/// code or a provider body — those can echo tokens).
pub(super) fn cloud_error_message(err: &crate::cloud::CloudError) -> String {
    match err {
        crate::cloud::CloudError::Conflict { remote_version, remote_modified_at, message, .. } => {
            let when = remote_modified_at.as_deref().map(|at| format!(" (changed {at})")).unwrap_or_default();
            format!("{message} The remote version is now {remote_version}{when}. Download the latest version before uploading, or upload it as a new file.")
        }
        crate::cloud::CloudError::NotConfigured { message }
        | crate::cloud::CloudError::NotAuthenticated { message }
        | crate::cloud::CloudError::Offline { message }
        | crate::cloud::CloudError::NotFound { message }
        | crate::cloud::CloudError::TooLarge { message }
        | crate::cloud::CloudError::Provider { message }
        | crate::cloud::CloudError::Keychain { message }
        | crate::cloud::CloudError::Cancelled { message } => message.clone(),
    }
}

/// A remote file's project format, from its name's extension — or a plain
/// refusal. Only project files open in a window.
pub(super) fn cloud_project_format(name: &str) -> Result<&'static str, String> {
    let ext = std::path::Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    match ext.as_str() {
        "hlx" => Ok("hlx"),
        "pzt" => Ok("pzt"),
        "prism" => Ok("prism"),
        "pzfx" => Ok("pzfx"),
        "pzf" => Ok("pzf"),
        _ => Err(format!(
            "“{name}” is not a project file — download a .hlx, .pzt, .prism, .pzfx or .pzf file to open it as a project."
        )),
    }
}

/// A saved project has loaded once the active tab publishes its path.
/// Another tab in the same window can already have nodes and a nonzero
/// revision. Templates open untitled and still use the revision check.
pub(super) fn snapshot_shows_loaded_file(snap: &serde_json::Value, path: &str) -> bool {
    if snap.get("filePath").and_then(|v| v.as_str()) == Some(path) {
        return true;
    }
    if !crate::opening_for(path).untitled {
        return false;
    }
    let nodes_loaded = snap
        .get("nodes")
        .and_then(|n| n.as_object())
        .map(|n| !n.is_empty())
        .unwrap_or(false);
    let revision = snap.get("revision").and_then(|v| v.as_u64()).unwrap_or(0);
    nodes_loaded && revision > 0
}

/// The mock provider behind the cloud commands (managed state, as the
/// commands take it).
pub(super) fn mock_provider(app: &AppHandle) -> State<'_, crate::cloud::MockProvider> {
    app.state::<crate::cloud::MockProvider>()
}

/// A folder id, or the Box root when omitted.
pub(super) fn cloud_folder_id(folder_id: &Option<String>) -> String {
    folder_id.clone().filter(|id| !id.is_empty()).unwrap_or_else(|| "0".to_string())
}

/// The project's current on-disk bytes, for an upload: the file at the
/// snapshot's `filePath`, or the cloud-cache copy when the project has
/// none (a Prism-imported remote that was never saved locally — its
/// cache copy IS its on-disk bytes while it is clean). The dirty check
/// happens before this runs, so stale bytes can never get here.
pub(super) fn upload_project_bytes(
    app: &AppHandle,
    snapshot: &serde_json::Value,
    record: &RemoteHandle,
) -> Result<Vec<u8>, String> {
    if let Some(path) = snapshot.get("filePath").and_then(|v| v.as_str()) {
        return std::fs::read(path)
            .map_err(|e| format!("Couldn't read the project's file at “{path}” ({e}) — save it first, then upload."));
    }
    crate::cloud::read_cache(app, &record.provider, &record.file_id, &record.name)
        .map(|cached| cached.bytes)
        .ok_or_else(|| {
            "This project has no file on disk yet — save it with titer_save_project first, then upload.".to_string()
        })
}

// ── Analyses — run-analysis core (L4, v1.6.0) ───────────────────────────
// `titer_run_analysis` creates the analysis node and enqueues the run;
// `titer_freeze_analysis` flips a node's frozen flag. Both run through
// the L0 dispatch channel (GAP-1): node creation and freezing are store
// calls the frontend executes (`create-analysis` / `freeze-analysis` in
// src/store/mcp-dispatch.ts), and the run itself is the existing
// `run-analysis` action there. The run is async by design (GAP-6): the
// tool returns a job_id immediately, and `titer_read_job` polls it.

/// Every analysis type the app runs (`AnalysisType` in src/stats/types.ts
/// × the `ANALYSES` registry in src/stats/index.ts), in the inventory's
/// §2.1 order. The wizard values are deliberately absent:
/// "compare-many-groups" and "interpolate" are not analyses — see
/// `validate_analysis_type`.
pub(super) const ANALYSIS_TYPES: &[&str] = &[
    "descriptive-statistics",
    "frequency-distribution",
    "fraction-of-total",
    "transform-data",
    "transform-concentrations",
    "remove-baseline",
    "normalize",
    "transpose",
    "prune-rows",
    "compare-two-groups",
    "one-sample-t",
    "anova",
    "kruskal-wallis",
    "rm-anova",
    "friedman",
    "mixed-effects",
    "shapiro-wilk",
    "kolmogorov-smirnov",
    "one-sample-ks",
    "outliers",
    "p-value-stack",
    "monte-carlo",
    "bland-altman",
    "meta-analysis",
    "drug-synergy",
    "nca-pk",
    "icc",
    "kappa",
    "roc-curve",
    "plot-function",
    "correlation",
    "linear-regression",
    "compare-slopes",
    "deming-regression",
    "simple-logistic-regression",
    "area-under-curve",
    "row-means-totals",
    "nonlinear-regression",
    "dose-response-special",
    "binding-saturation",
    "binding-kinetics",
    "enzyme-inhibition",
    "spline-lowess",
    "smooth-differentiate-integrate",
    "two-way-anova",
    "three-way-anova",
    "multifactor-anova",
    "multiple-t-tests",
    "nested-t-test",
    "nested-anova",
    "correlation-matrix",
    "multiple-regression",
    "multiple-logistic-regression",
    "poisson-regression",
    "principal-component-analysis",
    "k-means",
    "hierarchical-clustering",
    "cox-proportional-hazards",
    "extract-rearrange",
    "select-transform",
    "survival",
    "competing-risks",
    "cox",
    "chi-square",
    "chi-square-gof",
    "binomial-test",
    "mcnemar",
];

/// An analysis type, or a plain refusal naming the valid choices. The two
/// wizard values get their own guidance: a concrete type for
/// "compare-many-groups", `nonlinear-regression` + `params.interpolate`
/// for "interpolate".
pub(super) fn validate_analysis_type(analysis_type: &str) -> Result<(), String> {
    if ANALYSIS_TYPES.contains(&analysis_type) {
        return Ok(());
    }
    if analysis_type == "compare-many-groups" {
        return Err(
            "“compare-many-groups” is the New Analysis picker's wizard value, not an analysis — pass a concrete type: \
            \"anova\", \"kruskal-wallis\", \"rm-anova\" or \"friedman\"."
                .into(),
        );
    }
    if analysis_type == "interpolate" {
        return Err("“interpolate” is the picker's wizard value, not an analysis — pass analysis_type \
            \"nonlinear-regression\" with params.interpolate set."
            .into());
    }
    Err(format!("Unknown analysis type “{analysis_type}”. Valid analysis types: {}.", ANALYSIS_TYPES.join(", ")))
}

/// A snapshot node of a given kind ("table", "analysis", …), or a plain
/// refusal naming what it is instead.
pub(super) fn snapshot_node<'a>(snapshot: &'a serde_json::Value, id: &str, kind: &str) -> Result<&'a serde_json::Value, String> {
    let node = find_node(snapshot, id)
        .ok_or_else(|| format!("No node with id “{id}” in this project. Ask titer_list_projects for the ids."))?;
    let actual = node.get("type").and_then(|v| v.as_str()).unwrap_or("node");
    if actual != kind {
        return Err(format!("“{id}” is not a {kind} (it is a {actual})."));
    }
    Ok(node)
}

/// A snapshot node that is a graph or a figure — drawing objects (seq 238)
/// live on either — or a plain refusal naming what it is instead.
pub(super) fn snapshot_sheet<'a>(snapshot: &'a serde_json::Value, id: &str) -> Result<&'a serde_json::Value, String> {
    let node = find_node(snapshot, id)
        .ok_or_else(|| format!("No node with id “{id}” in this project. Ask titer_list_projects for the ids."))?;
    let actual = node.get("type").and_then(|v| v.as_str()).unwrap_or("node");
    if actual != "graph" && actual != "figure" {
        return Err(format!("“{id}” is not a graph or a figure (it is a {actual})."));
    }
    Ok(node)
}

/// The per-type parameter schema `titer_get_analysis_params` returns.
/// Generated by scripts/generate-analysis-params-schema.py from the TS
/// sources of truth — do not edit by hand; re-run the generator after
/// any *Params interface, PARAMS table, ANALYSES entry or offered-table
/// change (tests/checks.ts pins the JSON against
/// PARAM_KEYS_BY_ANALYSIS, so drift fails the suite). The JSON is an
/// object keyed by analysis type; each entry carries the label,
/// min_columns, the table types that offer it, its data gates, and its
/// params (name, type, enum/min/max, required, default).
pub(super) const ANALYSIS_PARAMS_SCHEMA_JSON: &str = include_str!("../analysis-params-schema.json");

/// The whole generated params schema, parsed once.
pub(super) fn analysis_params_schema_map() -> &'static serde_json::Value {
    static SCHEMA: std::sync::OnceLock<serde_json::Value> = std::sync::OnceLock::new();
    SCHEMA
        .get_or_init(|| serde_json::from_str(ANALYSIS_PARAMS_SCHEMA_JSON).expect("analysis-params-schema.json parses"))
}

/// The schema entry for one analysis type, or `None` for an unknown type
/// (callers validate the type first with `validate_analysis_type`, so
/// this is a lookup, not a check).
pub(super) fn analysis_params_schema(analysis_type: &str) -> Option<serde_json::Value> {
    analysis_params_schema_map().get(analysis_type).cloned()
}

/// The concrete analysis types the schema offers on one table type, sorted
/// — the list a table-aware params refusal names (seq 606). The picker's
/// meta entries (compare-many-groups / interpolate) resolve to these, so
/// only concrete types are listed.
pub(super) fn analysis_types_offered_on(table_type: &str) -> Vec<String> {
    let mut out: Vec<String> = analysis_params_schema_map()
        .as_object()
        .map(|obj| {
            obj.iter()
                .filter(|(_, v)| {
                    v.get("offered_on")
                        .and_then(|o| o.as_array())
                        .is_some_and(|arr| arr.iter().any(|t| t.as_str() == Some(table_type)))
                })
                .map(|(k, _)| k.clone())
                .collect()
        })
        .unwrap_or_default();
    out.sort();
    out
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ProjectArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct TableSummaryArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table's id, as shown by titer_list_tables.
    pub table_id: String,
    /// Also return the cell values (default false: a summary, not a dump).
    #[serde(default)]
    pub include_values: bool,
    /// Rows returned when include_values is true (default 100, at most 1000).
    #[serde(default)]
    pub max_rows: Option<usize>,
    /// Row offset for include_values paging (default 0): values start
    /// at this row; the result's `next_offset` continues the page.
    #[serde(default)]
    pub offset: Option<usize>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ResultsArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The analysis node's id, as shown by titer_list_projects.
    pub analysis_id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct GraphArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The graph node's id, as shown by titer_list_projects.
    pub graph_id: String,
}

/// No arguments beyond the project: `titer_list_layouts` lists every
/// saved layout in the project.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ListLayoutsArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct SaveLayoutArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The graph whose style to save, as shown by titer_list_projects.
    pub graph_id: String,
    /// The layout's name (a duplicate is numbered, never refused).
    pub name: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ApplyLayoutArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The layout's id, as shown by titer_list_layouts.
    pub layout_id: String,
    /// The graph to apply it to, as shown by titer_list_projects.
    pub graph_id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct RenameLayoutArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The layout's id, as shown by titer_list_layouts.
    pub layout_id: String,
    /// The layout's new name (blank is refused).
    pub name: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateLayoutArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The layout's id, as shown by titer_list_layouts.
    pub layout_id: String,
    /// The graph whose current style re-captures the layout.
    pub graph_id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct DeleteLayoutArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The layout's id, as shown by titer_list_layouts.
    pub layout_id: String,
}


/// No arguments beyond the project: `titer_list_table_folders` lists
/// every table folder (seq 954/964).
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ListTableFoldersArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CreateTableFolderArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The folder's name (a duplicate is numbered, never refused).
    pub name: String,
    /// Folder colour: red, orange, yellow, green, blue or purple (default blue).
    #[serde(default)]
    pub color: Option<String>,
    /// A table to put in the new folder straight away.
    #[serde(default)]
    pub table_id: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateTableFolderArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The folder's id, as shown by titer_list_table_folders.
    pub folder_id: String,
    /// New name (blank or a duplicate of another folder is refused).
    #[serde(default)]
    pub name: Option<String>,
    /// New colour: red, orange, yellow, green, blue or purple.
    #[serde(default)]
    pub color: Option<String>,
    /// Fold (true) or unfold (false) the folder in the sidebar.
    #[serde(default)]
    pub collapsed: Option<bool>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct DeleteTableFolderArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The folder's id, as shown by titer_list_table_folders. Its tables
    /// are kept, ungrouped.
    pub folder_id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct SetTableFolderArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table's id, as shown by titer_list_tables.
    pub table_id: String,
    /// The folder to move it into; omit/null to ungroup it.
    #[serde(default)]
    pub folder_id: Option<String>,
}


#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateSheetMetadataArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The sheet's id (table, analysis, graph, figure or info sheet), as
    /// shown by titer_list_tables.
    pub node_id: String,
    /// The sheet's note (the sidebar note); null clears it. Omit to leave.
    #[serde(default, deserialize_with = "double_option")]
    pub note: Option<Option<String>>,
    /// Finder-style tag colours: red, orange, yellow, green, blue, purple
    /// or gray. An empty array clears the tags. Omit to leave.
    #[serde(default)]
    pub tags: Option<Vec<String>>,
    /// Navigator highlight colour: red, orange, yellow, green, blue or
    /// purple; null clears it. Omit to leave.
    #[serde(default, deserialize_with = "double_option")]
    pub highlight: Option<Option<String>>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ActivateNodeArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The sheet's id to make active, as shown by titer_list_tables.
    pub node_id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct MoveTabArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The tab's id, as shown by titer_list_tabs.
    pub tab_id: String,
    /// The 0-based tab-bar position to move it to (clamped to the bar).
    pub to_index: i64,
}

/// No arguments beyond the project: `titer_list_tabs` lists every open
/// tab in the window.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ListTabsArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
}

/// Open a blank tab or duplicate the active project into a new tab.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct OpenTabArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// Set true to copy the active project into the new tab.
    #[serde(default)]
    pub duplicate_active: bool,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CloseTabArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The tab's id, as shown by titer_list_tabs.
    pub tab_id: String,
    /// Omit to be asked about a dirty tab; "save" saves it first,
    /// "discard" drops the edits.
    #[serde(default)]
    pub save: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ActivateTabArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The tab's id, as shown by titer_list_tabs. Supply either this or direction.
    #[serde(default)]
    pub tab_id: Option<String>,
    /// Cycle in tab-bar order: "next" or "previous". Supply either this or tab_id.
    #[serde(default)]
    pub direction: Option<String>,
}

/// A job's id, as returned by the tool that queued it.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct JobArgs {
    pub job_id: String,
    /// Window label of the project ("project-1"). Required for a
    /// saved-script job (its result carries script text), and when
    /// given it binds the read/cancel to that project: a job
    /// belonging to another project refuses.
    #[serde(default)]
    pub project_id: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ListJobsArgs {
    /// Window label of the project ("project-1"); omit for the front
    /// project — or for every project's jobs when no project has published.
    #[serde(default)]
    pub project_id: Option<String>,
    /// Jobs to skip, oldest first (default 0): page past a truncated
    /// list by passing the previous page's `offset` + `jobs_shown`.
    #[serde(default)]
    pub offset: Option<usize>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct FigureArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The figure node's id, as shown by titer_list_projects.
    pub figure_id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct InfoSheetArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The info sheet node's id, as shown by titer_list_projects.
    pub info_sheet_id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ActivityArgs {
    /// Lines returned (default 50, at most 500), newest last.
    #[serde(default)]
    pub limit: Option<u32>,
}

/// No arguments: `titer_list_backups` lists every automatic backup.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct BackupListArgs {}

/// A feedback report for the Titer team, from the AI app: what is
/// missing or broken, in the agent's own words. No table data values —
/// only the tool or step that failed.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct FeedbackArgs {
    /// "bug" | "missing-feature" | "other".
    pub kind: String,
    /// Short summary of the gap (one line, at most 200 characters).
    pub summary: String,
    /// What was tried, what happened, what was expected (at most 4000
    /// characters). No table data values.
    pub details: String,
    /// The tool or step that failed, if any.
    #[serde(default)]
    pub failed_tool: Option<String>,
}

/// A local file path (.hlx, .pzt, .prism or .pzfx). Never a URL.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct OpenProjectArgs {
    pub path: String,
}

/// A local data file to import as a table (.csv, .tsv, .txt, .dat, .prn or .xlsx).
/// Never a URL.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ImportDataFileArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// A local file path (.csv, .tsv, .txt, .dat, .prn or .xlsx). Never a URL.
    pub path: String,
    /// The new table's name. Omit to name it for the file.
    #[serde(default)]
    pub name: Option<String>,
    /// The new table's type (column, xy, grouped, nested, multiple,
    /// contingency, survival or parts-of-whole). Omit and the importer
    /// decides: only a first column headed "X" makes an XY table; anything
    /// else — including a time column ("Time", "Time (s)", "Seconds", …),
    /// which the Import dialog reads as X (seq 606) — is a Column table
    /// here (seq 612: a time-course file needs a Column table for ANOVA
    /// as well as an XY table for regression).
    #[serde(default)]
    pub table_type: Option<String>,
    /// .xlsx sheet names to import, one table each (workbook order).
    /// Omit for the first sheet only.
    #[serde(default)]
    pub sheets: Option<Vec<String>>,
    /// A plate-map file (CSV/TSV well-assignment grid) to merge a
    /// microplate reader export through, pivoting it into an XY
    /// (dose-response) or Grouped table.
    #[serde(default)]
    pub plate_map_path: Option<String>,
    /// Plate-map output: "xy" or "grouped". Omit for automatic (XY
    /// when the map carries concentrations, else Grouped).
    #[serde(default)]
    pub plate_output_type: Option<String>,
    /// Subtract the mean Blank well in a plate-map merge (default true
    /// when blanks exist).
    #[serde(default)]
    pub plate_subtract_blanks: Option<bool>,
    /// Which detected plate grid the map reads (0-based, default 0).
    #[serde(default)]
    pub plate_grid_index: Option<u64>,
    /// Reference grid subtracted per well (e.g. OD570 from OD450):
    /// Net columns in a multi-grid table, per-well subtraction in a
    /// plate-map merge.
    #[serde(default)]
    pub plate_subtract_grid_index: Option<u64>,
    /// Import every plate grid as its own column (default true);
    /// false keeps the first grid only.
    #[serde(default)]
    pub plate_multi_grid: Option<bool>,
}

/// A Word/PowerPoint document to inspect for Titer graphs (sweep 173 B1).
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct InspectOfficeArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// A local .docx or .pptx file path. Never a URL.
    pub path: String,
}

/// An exported figure to inspect for journal print readiness (G3-1).
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ExportPreflightArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// A local .pdf, .eps or .tiff file path. Never a URL.
    pub path: String,
    /// Journal whose max figure width applies: nature, science, cell, pnas or plos.
    #[serde(default)]
    pub journal: Option<String>,
    /// Warn when PDF/EPS text is not outlined as paths (font references remain).
    #[serde(default)]
    pub require_outlined_text: Option<bool>,
}

/// A Word/PowerPoint document whose Titer graph pictures are updated
/// in place from the open project (sweep 173 B1).
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct RelinkOfficeArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// A local .docx or .pptx file path. Never a URL.
    pub path: String,
    /// Write the updated document here instead of overwriting `path`.
    #[serde(default)]
    pub out_path: Option<String>,
    /// "100" | "150" | "300" | "600" | "900" | "1200". Omit for "300".
    #[serde(default)]
    pub dpi: Option<String>,
}

/// A local FCS file to import as a flow sample (FlowJo module, seq 443).
/// Never a URL. The reader (flow-fcs 0.6.0) parses FCS 2.0–3.2 into the
/// event store; the result is a summary only — never event arrays.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ImportFcsArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// A local FCS file path (.fcs). Never a URL.
    pub path: String,
    /// The new sample's unique id. Omit to generate one.
    #[serde(default)]
    pub sample_id: Option<String>,
    /// The new sample's name. Omit to name it for the file.
    #[serde(default)]
    pub name: Option<String>,
    /// 0-based index of the dataset to import from a `$NEXTDATA` chain.
    /// Omit for the first dataset (0).
    #[serde(default)]
    pub dataset: Option<usize>,
}

/// Apply a spillover (compensation) matrix to a flow sample's stored
/// events (FlowJo module, seq 447) — the matrix is inverted and
/// multiplied per event in the event store; the sample node records the
/// applied matrix. The result is a summary only — never event arrays.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ApplyFlowCompensationArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The sample's id (== its sample node's id, by convention).
    pub sample_id: String,
    /// Where the matrix comes from: "file" (the sample's own $SPILLOVER,
    /// the default), "csv" (a FlowJo-style matrix text), or "manual" (an
    /// explicit fluorochrome list + matrix). Omit for "file".
    #[serde(default)]
    pub source: Option<String>,
    /// Fluorochromes, in the matrix's row/column order (manual only).
    #[serde(default)]
    pub fluorochromes: Option<Vec<String>>,
    /// The spillover matrix, rows in `fluorochromes` order (manual only).
    #[serde(default)]
    pub matrix: Option<Vec<Vec<f64>>>,
    /// A FlowJo-style matrix text: a header row then one row per
    /// fluorochrome (csv only).
    #[serde(default)]
    pub matrix_csv: Option<String>,
}

/// Apply a display transform to one parameter of a loaded flow sample
/// (FlowJo module, seq 448). The Rust store rewrites the column in place
/// (the data transform) and the sample node records it; the result is the
/// before/after stats — never event arrays. A parameter that already
/// carries a transform is refused (reload the sample to start from raw
/// values). Kinds: log, logicle (= FlowJo biexponential, Parks et al.
/// 2006), arcsinh, hyperlog, linear. Params are the GatingML numbers
/// (T, W, M, A, base, floor) — omit for the FlowJo defaults
/// (T=262144, M=4.5, W=0.5, A=0).
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct TransformFlowParameterArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The sample's id (= its sample node's id).
    pub sample_id: String,
    /// The parameter to transform, by name (e.g. "FL1-A").
    pub parameter: String,
    /// The transform kind: log, logicle, arcsinh, hyperlog or linear.
    pub kind: String,
    /// Kind-specific numbers (T, W, M, A, base, floor); omit for defaults.
    #[serde(default)]
    pub params: Option<serde_json::Value>,
}

/// Per-population statistics for one flow sample, as an ordinary table
/// node (FlowJo module, seq 449). The frontend computes the stats in pure
/// TS over the event store (counts, frequencies, medians/MFIs, geo-mean,
/// CV, robust CV/SD, percentiles per gated population); the result is the
/// new table's id plus per-population counts — never event arrays.
/// `populations` is an ad-hoc gating tree (same shape as the sample
/// node's): omit it to use the sample's own gates, or the root alone
/// when the sample has none.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct PopulationStatsArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The sample's id (== its sample node's id, by convention).
    pub sample_id: String,
    /// Ad-hoc populations: [{ id, name, parent_id, predicate: { kind:
    /// "range", param, min?, max? } }]. Omit to use the sample's gates.
    #[serde(default)]
    pub populations: Option<serde_json::Value>,
    /// The new table's name. Omit to name it for the sample.
    #[serde(default)]
    pub name: Option<String>,
}

/// Create one gate (population) on a flow sample's gating tree (FlowJo
/// module, seq 450). The frontend validates the population against the
/// existing tree and records the new tree on the sample node; the result
/// is the population id plus the tree size — never event arrays.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CreateFlowGateArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The sample's id (== its sample node's id, by convention).
    pub sample_id: String,
    /// The population to create: { id, name, parent_id, predicate: {
    /// kind: "range" | "rect" | "polygon" | "ellipse" | "quadrant" |
    /// "boolean", ... } }.
    pub population: serde_json::Value,
}

/// List a flow sample's gating tree (FlowJo module, seq 450): every
/// population with its parent and predicate, in tree order — never event
/// arrays.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ListFlowGatesArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The sample's id (== its sample node's id, by convention).
    pub sample_id: String,
}

/// Apply a flow sample's gating tree (FlowJo module, seq 450): evaluate
/// every population over the event store's readable columns (compensated and
/// transformed — the same values the plot shows) and return per-population
/// counts and frequencies — never event arrays.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ApplyFlowGatesArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The sample's id (== its sample node's id, by convention).
    pub sample_id: String,
}

/// Export flow samples as a FlowJo v10 `.wsp` workspace (FlowJo module,
/// F3-wsp). The frontend serializes the samples' gating trees (every
/// predicate kind), compensation + transforms, and per-population
/// statistics when computable, into one single-group workspace file.
/// `sample_ids` is the samples to export (omit for every flow sample in
/// the project); `path` is a local file path (omit for beside the project
/// file, else <Documents>/Titer Exports).
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ExportFlowWorkspaceArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// Sample ids to export. Omit for every flow sample in the project.
    #[serde(default)]
    pub sample_ids: Option<Vec<String>>,
    /// Local file path for the .wsp file. Never a URL.
    #[serde(default)]
    pub path: Option<String>,
    /// The workspace group name. Omit for "All Samples".
    #[serde(default)]
    pub group_name: Option<String>,
}

/// Export one gated population (or the whole sample) as a new FCS 3.1
/// file (FlowJo module, seq 635). The Rust writer writes the store's
/// BASE columns for the population's events — compensated when a matrix
/// is applied, else raw, never display-transformed values — with the
/// source spillover preserved as $SPILLOVER. `population_id` omitted =
/// the whole sample; `path` omitted = beside the project file, else
/// <Documents>/Titer Exports.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ExportFlowFcsArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The sample's id (== its sample node's id, by convention).
    pub sample_id: String,
    /// The gated population's id. Omit for the whole sample.
    #[serde(default)]
    pub population_id: Option<String>,
    /// Local file path for the .fcs file. Never a URL.
    #[serde(default)]
    pub path: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct MergeProjectArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// A local file path (.hlx, .pzt, .prism or .pzfx). Never a URL.
    pub path: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct SaveProjectArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// Save As path. Omit to save back to the project's current file.
    #[serde(default)]
    pub path: Option<String>,
    /// "hlx" | "prism" | "pzfx". Omit for the project's current format.
    #[serde(default)]
    pub format: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CloseProjectArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// "save" | "discard". Omit to refuse a dirty project instead of closing it.
    #[serde(default)]
    pub save: Option<String>,
}

// ── Data-table tools (L3) ────────────────────────────────────────────────
// Mutating tools run through the L0 dispatch: the handler validates from
// the snapshot, enqueues a job, and awaits its terminal state (a store
// dispatch is instant — the only wait is a busy dispatcher), then returns
// the job's result. `titer_run_analysis` stays async (L4, GAP-6); table
// jobs never touch R, so they answer directly.

/// One band of a grouped table's rows, carrying one level of a third
/// factor — the `row_groups` of `titer_write_table` / `titer_create_table`.
/// Serde enforces the shape (a name and a row count); the frontend
/// validates the bands tile the table's rows exactly.
#[derive(Debug, Deserialize, Serialize, schemars::JsonSchema)]
pub struct RowGroup {
    /// The band's name (shown in the Groups panel); must be non-empty.
    pub name: String,
    /// How many consecutive rows the band covers; must be at least 1.
    pub count: usize,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CreateTableArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table type: column, xy, grouped, nested, multiple, contingency, survival or parts-of-whole.
    pub table_type: String,
    /// The table's name; omit for the app's default ("Table", numbered).
    #[serde(default)]
    pub name: Option<String>,
    /// The columns, column 0 first (the row-title column); omit with rows
    /// for the empty table of that type. With rows, the whole table.
    #[serde(default)]
    pub columns: Option<Vec<String>>,
    /// The rows, one array per row, each no wider than columns (short rows
    /// pad with blanks). Cells are strings, numbers or null.
    #[serde(default)]
    pub rows: Option<Vec<Vec<serde_json::Value>>>,
    /// Grouped tables only: the row bands (factor-C levels), each a
    /// {"name", "count"} pair; the counts must tile the rows exactly.
    /// Omit for no third factor.
    #[serde(default)]
    pub row_groups: Option<Vec<RowGroup>>,
    /// Excluded-cell marks ("row,col") to set on the new table, as in
    /// titer_write_table; needs columns and rows. Omit for no exclusions.
    #[serde(default)]
    pub excluded: Option<Vec<String>>,
    /// Cell background colors, as "row,col" -> color-name pairs, as in
    /// titer_write_table; needs columns and rows. The colors are
    /// yellow, red, blue, green, purple, orange, tan or gray.
    #[serde(default)]
    pub cell_backgrounds: Option<BTreeMap<String, String>>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct WriteTableArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table's id, as shown by titer_list_tables.
    pub table_id: String,
    /// The columns, column 0 first (the row-title column): the whole table.
    pub columns: Vec<String>,
    /// The rows, one array per row, each no wider than columns (short rows
    /// pad with blanks). Cells are strings, numbers or null. Must be
    /// non-empty — a write with zero rows is refused (to empty a table use
    /// titer_edit_table delete-rows; to start an empty table use
    /// titer_create_table with no columns or rows).
    pub rows: Vec<Vec<serde_json::Value>>,
    /// The Undo label for the replace ("Edit Table" when omitted).
    #[serde(default)]
    pub label: Option<String>,
    /// Excluded-cell marks ("row,col") to set: when given they replace the
    /// table's marks; when omitted the marks are preserved.
    #[serde(default)]
    pub excluded: Option<Vec<String>>,
    /// Cell background colors (seq 325), as "row,col" -> color-name pairs:
    /// when given they replace the table's colors (an empty map clears
    /// them); when omitted the colors are preserved. The colors are
    /// yellow, red, blue, green, purple, orange, tan or gray.
    #[serde(default)]
    pub cell_backgrounds: Option<BTreeMap<String, String>>,
    /// Grouped tables only: the row bands (factor-C levels), each a
    /// {"name", "count"} pair; the counts must tile the rows exactly.
    /// When given they replace the table's bands (an empty list clears
    /// them); when omitted the bands are preserved.
    #[serde(default)]
    pub row_groups: Option<Vec<RowGroup>>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct EditTableArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table's id, as shown by titer_list_tables.
    pub table_id: String,
    /// The grid-menu op: insert-rows, delete-rows, insert-columns,
    /// delete-columns, rename-column, rename-group, rename-subgroup,
    /// paste-names, exclude-cells,
    /// include-cells, set-cell-background, freeze-title,
    /// convert-comma-decimals, convert-thousands-grouped, set-summary-format,
    /// set-x-format, add-calculated-variable,
    /// set-calculated-variable, remove-calculated-variable,
    /// set-variable-type, set-level-order, set-decimal-places, paste-link,
    /// remove-link, generate-series, paste-transposed (seq 230),
    /// add-data-set, reorder-data-set or remove-data-set (seq 309),
    /// sort-rows, rename-subcolumn, set-integer-column or
    /// set-row-titles-hidden (seq 334/335/337/338).
    pub op: String,
    /// insert/delete-rows, insert/delete-columns: the 0-based row or
    /// column to act at (rows and columns are 0-based; column 0 holds the
    /// row titles).
    #[serde(default)]
    pub at: Option<usize>,
    /// insert/delete-rows, insert/delete-columns: how many (default 1).
    #[serde(default)]
    pub count: Option<usize>,
    /// rename-column / rename-group / rename-subgroup: the column's
    /// index (same as `at`); rename-subgroup and paste-names take any
    /// sub-column of the subgroup at `column`.
    /// paste-link: the 0-based column to anchor the block at (default 0).
    #[serde(default)]
    pub column: Option<usize>,
    /// rename-column / rename-group / rename-subgroup: the new name.
    #[serde(default)]
    pub name: Option<String>,
    /// exclude-cells / include-cells: the cells, as "row,col" strings.
    #[serde(default)]
    pub cells: Option<Vec<String>>,
    /// set-cell-background: one of Prism's 8 cell colors — yellow, red,
    /// blue, green, purple, orange, tan or gray — or null to clear the
    /// cell. The field must be present for the op: absent is an error,
    /// null clears. (An `Option<Option<String>>`: JSON null is Some(None),
    /// a missing key is None — via `double_option`, sweep 160.)
    #[serde(default, deserialize_with = "double_option")]
    pub color: Option<Option<String>>,
    /// freeze-title: whether the row-title column stays visible scrolling.
    #[serde(default)]
    pub frozen: Option<bool>,
    /// add-calculated-variable / set-calculated-variable: the formula
    /// (with or without its leading `=`), e.g. `=Dose * 2`.
    #[serde(default)]
    pub formula: Option<String>,
    /// paste-names: the clipboard block of names (a tab-separated row
    /// or one name per row), pasted from `column` rightwards as
    /// column, group or data-set names — the grid menu's Paste Names.
    #[serde(default)]
    pub text: Option<String>,
    /// paste-transposed: the clipboard block, rows of strings, numbers or
    /// null; it lands with rows and columns swapped.
    #[serde(default)]
    pub rows: Option<Vec<Vec<serde_json::Value>>>,
    /// paste-transposed: the 0-based row / column to paste at (default 0, 0).
    #[serde(default)]
    pub at_row: Option<usize>,
    #[serde(default)]
    pub at_col: Option<usize>,
    /// paste-link: the source file's path (`.csv`, `.tsv`, `.txt` or
    /// `.xlsx`) — the block pasted stays linked to it.
    #[serde(default)]
    pub source_path: Option<String>,
    /// paste-link: the 0-based row to anchor the block at (default 0).
    #[serde(default)]
    pub row: Option<usize>,
    /// paste-link: whether the link updates itself when the source file
    /// changes (default true).
    #[serde(default)]
    pub auto_update: Option<bool>,
    /// generate-series: the first value (default 0). Omit for the dialog's
    /// default.
    #[serde(default)]
    pub first: Option<f64>,
    /// generate-series: the step added each time (arithmetic) or the factor
    /// multiplied by each time (geometric); default 1.
    #[serde(default)]
    pub step: Option<f64>,
    /// generate-series: "arithmetic" (default) or "geometric".
    #[serde(default)]
    pub mode: Option<String>,
    /// set-summary-format: the sub-column format — replicates, mean-sd-n,
    /// mean-sem-n, mean-sd, mean-sem, mean-cv-n, mean-cv, mean-plus-minus
    /// or mean-upper-lower (grouped, xy and nested tables only).
    #[serde(default)]
    pub format: Option<String>,
    /// remove-data-set: pass true once the dispatcher has warned that an
    /// analysis runs on the set, to remove it and orphan that analysis
    /// (seq 309). Without it the removal is refused and names the analysis.
    #[serde(default)]
    pub confirm: Option<bool>,
    /// set-variable-type: the variable type — categorical, continuous or
    /// label (Multiple Variables tables only); set by hand, auto-detect
    /// never overwrites it afterwards.
    #[serde(default)]
    pub variable_type: Option<String>,
    /// set-x-format: the X format — numbers, date or elapsed (XY tables only).
    #[serde(default)]
    pub x_format: Option<String>,
    /// set-x-format: the unit dates/elapsed times convert to — seconds,
    /// minutes, hours, days, weeks or years.
    #[serde(default)]
    pub x_units: Option<String>,
    /// set-x-format: the conversion's start date, "YYYY-MM-DD" (date X only;
    /// omitted = the earliest date in the column).
    #[serde(default)]
    pub x_start_date: Option<String>,
    /// set-x-format: read ambiguous slash dates day-first (date X only).
    #[serde(default)]
    pub x_day_first: Option<bool>,
    /// set-level-order (seq 340): the level order — a Multiple Variables
    /// categorical column's levels in display order, as a list of level
    /// names. A new level typed into the column later appends at the end.
    #[serde(default)]
    pub level_order: Option<Vec<String>>,
    /// set-decimal-places (seq 374): the decimal places — 0–6 — or null
    /// to clear back to Default (full precision). The field must be
    /// present for the op: absent is an error, null clears. (An
    /// `Option<Option<i64>>`: JSON null is Some(None), a missing key is
    /// None — via `double_option`, sweep 160.)
    #[serde(default, deserialize_with = "double_option")]
    pub places: Option<Option<i64>>,
    /// sort-rows: the sort direction — "asc" (default) or "desc".
    #[serde(default)]
    pub direction: Option<String>,
    /// set-integer-column: whether the column takes whole numbers only
    /// (seq 337). The field must be present for the op.
    #[serde(default)]
    pub integer: Option<bool>,
    /// set-row-titles-hidden: whether the row-title column is hidden
    /// (seq 338, display only). The field must be present for the op.
    #[serde(default)]
    pub hidden: Option<bool>,
}

/// Args for `titer_check_table_compatibility`: the table to preflight
/// (seq 328).
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CheckTableCompatibilityArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table's id, as shown by titer_list_tables.
    pub table_id: String,
}

/// Args for `titer_refresh_linked_data`: the table whose linked source file
/// to re-read (Prism 11, seq 168).
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct RefreshLinkedDataArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table's id, as shown by titer_list_tables.
    pub table_id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct TableArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table's id, as shown by titer_list_tables.
    pub table_id: String,
}

/// Args for `titer_convert_to_nested`: the Column table to rebuild as
/// Nested, and the factorization — how many subgroups each group splits
/// into, of how many replicates each, and what the subgroups are called
/// (one label per subgroup, the same labels in every group; omit for
/// "S1", "S2"…). The rows must tile into subgroups × replicates exactly.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ConvertToNestedArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table's id, as shown by titer_list_tables.
    pub table_id: String,
    /// Subgroups per group; at least 1.
    pub subgroups: usize,
    /// Replicates per subgroup; at least 1.
    pub replicates_per_subgroup: usize,
    /// The subgroup labels, one per subgroup; omit for "S1", "S2"….
    #[serde(default)]
    pub subgroup_labels: Option<Vec<String>>,
}

/// Args for `titer_convert_nested_import`: the Column table to rebuild as
/// Nested. The table must be shaped like an imported Prism nested table —
/// its data columns named "Group_1", "Group_2"… (the .prism importer's
/// flattening): the stem becomes the group, the numeric suffix the
/// subgroup, the rows the replicates. Nothing else to supply — the shape
/// comes from the importer's naming.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ConvertNestedImportArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table's id, as shown by titer_list_tables.
    pub table_id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct RenameNodeArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The node's id, as shown by titer_list_projects.
    pub node_id: String,
    /// The new name.
    pub name: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct DeleteNodeArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The node's id, as shown by titer_list_projects.
    pub node_id: String,
    /// Pass true to carry out a deletion the first call warned about.
    #[serde(default)]
    pub confirm: bool,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ReorderNodesArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table whose children to reorder; omit for the project root.
    #[serde(default)]
    pub parent_id: Option<String>,
    /// The new order: exactly the current children, in the new order
    /// (the whole root order when parent_id is omitted).
    pub order: Vec<String>,
}
// ── Analysis tools (L4) ──

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct RunAnalysisArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table to analyse, as shown by titer_list_tables.
    pub table_id: String,
    /// One of the 67 analysis types — never "compare-many-groups" or
    /// "interpolate" (pass a concrete type instead; see the tool text).
    pub analysis_type: String,
    /// Params for that analysis (the AnalysisParams member for the type);
    /// omit for the defaults.
    #[serde(default)]
    pub params: Option<serde_json::Value>,
    /// Display name for the new analysis node; omit for the test's own name.
    #[serde(default)]
    pub name: Option<String>,
    /// Wait for the run to finish (up to await_seconds) and return its
    /// result inline instead of just a job_id; a run still going at the
    /// window falls back to the queued shape (poll titer_read_job).
    /// Default false: the run returns immediately with a job_id.
    #[serde(default)]
    pub await_result: bool,
    /// Seconds to wait when await_result is true (default 30, 1–120).
    #[serde(default)]
    pub await_seconds: Option<u64>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ListPluginAnalysesArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    /// The list itself is app-wide (the plugin registry is not per-project),
    /// but the job that reads it runs in a project window, so a project must
    /// be open.
    #[serde(default)]
    pub project_id: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct RunPluginAnalysisArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table to analyse, as shown by titer_list_tables.
    pub table_id: String,
    /// A plugin analysis id (plugin:<plugin-id>:<analysis-id>), as shown by
    /// titer_list_plugin_analyses.
    pub analysis_id: String,
    /// Params for that analysis (the plugin's declared parameters); omit for
    /// the defaults. An unknown or out-of-range param is rejected with the
    /// valid choices, never silently defaulted.
    #[serde(default)]
    pub params: Option<serde_json::Value>,
    /// Display name for the new analysis node; omit for the plugin
    /// analysis's own name.
    #[serde(default)]
    pub name: Option<String>,
    /// Wait for the run to finish (up to await_seconds) and return its
    /// result inline instead of just a job_id; a run still going at the
    /// window falls back to the queued shape (poll titer_read_job).
    /// Default false: the run returns immediately with a job_id.
    #[serde(default)]
    pub await_result: bool,
    /// Seconds to wait when await_result is true (default 30, 1–120).
    #[serde(default)]
    pub await_seconds: Option<u64>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct RerunAnalysisArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The analysis node's id, as shown by titer_list_projects. The node
    /// is re-run as it stands — no new node is created.
    pub analysis_id: String,
    /// Param overrides for this run, merged over the node's stored params
    /// (and saved on the node, so the next run and the UI see them).
    /// Each key must be a param the analysis takes; an unknown or
    /// out-of-range override is rejected naming the valid choices.
    #[serde(default)]
    pub params: Option<serde_json::Value>,
    /// Wait for the run to finish (up to await_seconds) and return its
    /// result inline instead of just a job_id; a run still going at the
    /// window falls back to the queued shape (poll titer_read_job).
    /// Default false: the run returns immediately with a job_id.
    #[serde(default)]
    pub await_result: bool,
    /// Seconds to wait when await_result is true (default 30, 1–120).
    #[serde(default)]
    pub await_seconds: Option<u64>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct GetAnalysisParamsArgs {
    /// One of the 67 analysis types — never "compare-many-groups" or
    /// "interpolate" (pass a concrete type instead; see the tool text).
    pub analysis_type: String,
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table to check the analysis against: when given, the tool
    /// refuses when the analysis is not offered for that table's type —
    /// so a params lookup never blesses what a run would refuse (seq
    /// 606). Omit it and the params are returned for the type alone.
    #[serde(default)]
    pub table_id: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct SearchArgs {
    /// Window label of the project ("project-1"); omit to search every
    /// open project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// Text to find in a node's name (case-insensitive substring); an
    /// analysis or graph also matches on its type (e.g. "anova" finds a
    /// "One-way ANOVA" node whatever it is named).
    pub query: String,
    /// Only nodes of this kind: "table" | "analysis" | "graph" |
    /// "info". Omit for every kind. (Figures are not searched — find
    /// them through their graphs.)
    #[serde(default)]
    pub kind: Option<String>,
    /// When true, also search inside sheet notes, table data notes,
    /// Info Sheet constants (names, values and notes), Info Sheet
    /// notes, and floating notes; each match then carries `matched_in`
    /// — one of "name", "type", "notes", "table_notes",
    /// "info_constant", "info_notes" or "floating_note". Defaults to
    /// false (name and node type only, preserving existing results).
    #[serde(default)]
    pub include_content: bool,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct FreezeAnalysisArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The analysis node's id, as shown by titer_list_projects.
    pub analysis_id: String,
    /// true freezes (the result survives later data edits), false unfreezes
    /// (it re-runs on next read).
    pub frozen: bool,
}

/// Args for `titer_set_result_cell_background` (seq 325): paint one cell
/// of one results table with one of Prism's 8 cell colors, or clear it.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct SetResultCellBackgroundArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The analysis node's id, as shown by titer_list_projects.
    pub analysis_id: String,
    /// The results table's section: its title — or "Normality" and
    /// "Statistics" for the two untitled tables.
    pub section: String,
    /// The cell's 0-based row within that table.
    pub row: usize,
    /// The cell's 0-based column within that table.
    pub col: usize,
    /// One of Prism's 8 cell colors — yellow, red, blue, green, purple,
    /// orange, tan or gray — or null to clear the cell.
    pub color: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct FreezeTableArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table node's id, as shown by titer_list_tables.
    pub table_id: String,
    /// true freezes (the table can't be edited), false unfreezes it.
    pub frozen: bool,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CloneAnalysisArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The analysis node's id, as shown by titer_list_projects.
    pub analysis_id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CloneFigureArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The figure node's id, as shown by titer_list_projects.
    pub figure_id: String,
}

/// Move an orphaned analysis under another table (seq 242).
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct RepointAnalysisArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The orphaned analysis node's id, as shown by titer_list_projects.
    pub analysis_id: String,
    /// The table to move the analysis under — it must offer the
    /// analysis's test, or the error names the tables that do.
    pub table_id: String,
}

// ── Cloud tools (L9) ──

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CloudListArgs {
    /// The provider: \"box\" (only Box is live today).
    pub provider: String,
    /// The account id, as shown by titer_cloud_status.
    pub account_id: String,
    /// The folder to list; omit for the root (\"0\").
    #[serde(default)]
    pub folder_id: Option<String>,
}

/// One remote file, by provider + account + file id.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CloudFileArgs {
    /// The provider: \"box\" (only Box is live today).
    pub provider: String,
    /// The account id, as shown by titer_cloud_status.
    pub account_id: String,
    /// The remote file's id, as shown by titer_cloud_list.
    pub file_id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CloudUploadArgs {
    /// The provider: \"box\" (only Box is live today).
    pub provider: String,
    /// The account id, as shown by titer_cloud_status.
    pub account_id: String,
    /// The remote file's id, as shown by titer_cloud_list.
    pub file_id: String,
    /// Window label of the project to upload (\"project-1\"); omit for the
    /// front project.
    #[serde(default)]
    pub project_id: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CloudUploadNewArgs {
    /// The provider: \"box\" (only Box is live today).
    pub provider: String,
    /// The account id, as shown by titer_cloud_status.
    pub account_id: String,
    /// The folder to upload into; omit for the root (\"0\").
    #[serde(default)]
    pub folder_id: Option<String>,
    /// Window label of the project to upload (\"project-1\"); omit for the
    /// front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The new remote file's name; omit for the project's file name.
    #[serde(default)]
    pub name: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CloudCreateFolderArgs {
    /// The provider: \"box\" (only Box is live today).
    pub provider: String,
    /// The account id, as shown by titer_cloud_status.
    pub account_id: String,
    /// The folder to create it in; omit for the root (\"0\").
    #[serde(default)]
    pub folder_id: Option<String>,
    /// The new folder's name.
    pub name: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CloudMoveArgs {
    /// The provider: \"box\" (only Box is live today).
    pub provider: String,
    /// The account id, as shown by titer_cloud_status.
    pub account_id: String,
    /// The remote file or folder's id, as shown by titer_cloud_list.
    pub file_id: String,
    /// The folder to move it into; omit for the root (\"0\").
    #[serde(default)]
    pub folder_id: Option<String>,
}

// ── Graph / figure / info-sheet tools (L6) ─────────────────────────────

/// Build a graph on a table: the graph type, a partial GraphOptions
/// object, and an optional display name. The frontend dispatcher
/// validates the type against the table's offers and the options field
/// by field (unknown keys and out-of-range values are errors; a linked
/// analysis that isn't computed yet is a warning in the result).
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct BuildGraphArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table's id, as shown by titer_list_tables.
    pub table_id: String,
    /// e.g. "xy-scatter" — must be offered for the table's type.
    pub graph_type: String,
    /// Partial GraphOptions (titles, axis limits, linked analyses,
    /// palette by built-in name or { name, kind, colors }). Omit for the
    /// type's defaults.
    #[serde(default)]
    pub options: Option<serde_json::Value>,
    /// Display name for the graph. Omit for the type's label.
    #[serde(default)]
    pub name: Option<String>,
    /// Extra tables (by id, as shown by titer_list_tables) whose data sets
    /// this graph also plots (#48) — same table type as table_id. Omit
    /// for a single-table graph.
    #[serde(default)]
    pub source_table_ids: Option<Vec<String>>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateGraphArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The graph node's id, as shown by titer_list_projects.
    pub graph_id: String,
    /// Partial GraphOptions to merge over the graph's current options.
    /// Omit when only changing the source tables or the type.
    #[serde(default)]
    pub options: Option<serde_json::Value>,
    /// Extra tables (by id) this graph also plots (#48), replacing its
    /// current sources outright — same table type as the graph's table.
    /// Empty clears them. Omit to leave the sources alone.
    #[serde(default)]
    pub source_table_ids: Option<Vec<String>>,
    /// Change the graph's type (seq 244): must be offered for the graph's
    /// table. Omit to keep the type. With no `options` the new type's
    /// defaults apply, keeping the title and size.
    #[serde(default)]
    pub graph_type: Option<String>,
}

/// One decision in `titer_regenerate_graphs`' `decisions`: which proposal,
/// and whether to build it or skip it. `overrides` changes the proposal's
/// graph type, error bars, name or linked analysis (the same fields the
/// preview dialog's Adjust offers); omit it to build the proposal as
/// shown. `linked_analysis_id: null` clears the proposed link.
#[derive(Debug, Deserialize, Serialize, schemars::JsonSchema)]
pub struct RegenDecision {
    /// The proposal's id, as shown by titer_list_regenerable_graphs.
    pub proposal_id: String,
    /// "confirm" or "skip".
    pub action: String,
    /// { graph_type?, error?, name?, linked_analysis_id? }.
    #[serde(default)]
    pub overrides: Option<serde_json::Value>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ListRegenerableGraphsArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct RegenerateGraphsArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// One decision per proposal — no "create all", no undecided proposal.
    pub decisions: Vec<RegenDecision>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CloneGraphArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The graph node's id, as shown by titer_list_projects.
    pub graph_id: String,
    /// Which data and titles the clone clears ({ clearY?, clearX?,
    /// clearTitles? }, defaults clearY true, the rest false — Prism's
    /// clone defaults). Omit to clear the Y values only.
    #[serde(default)]
    pub options: Option<serde_json::Value>,
}

/// seq 633: the seq 458 graph-unify operation as an MCP tool — apply one
/// graph's style to other graphs and link them, so later style edits
/// propagate across the group.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UnifyGraphsArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The graph whose style the targets take, as shown by titer_list_projects.
    pub source_graph_id: String,
    /// The graphs to unify to the source's style, as shown by
    /// titer_list_projects. At least one; each listed once.
    pub target_graph_ids: Vec<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct FreezeGraphArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The graph node's id, as shown by titer_list_projects.
    pub graph_id: String,
    /// true freezes (the graph draws its snapshot while the data change),
    /// false unfreezes (it draws live again).
    pub frozen: bool,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct FreezeFigureArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The figure node's id, as shown by titer_list_projects.
    pub figure_id: String,
    /// true freezes (each panel draws its snapshot), false unfreezes.
    pub frozen: bool,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct AddDrawingObjectArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The graph or figure node's id, as shown by titer_list_projects.
    pub node_id: String,
    /// The object: { kind, x, y, width, height, text?, fontSize?,
    /// color?, fill?, strokeWidth?, src?, rotation?, locked?, crop? }.
    /// kind is text, rect, ellipse, line, arrow or picture; x/y/width/
    /// height are sheet px; rotation is clockwise degrees about the
    /// centre; crop is a picture's visible region as source fractions
    /// { left, top, width, height }; a picture needs src as an image
    /// data URL under 5 MB.
    pub object: serde_json::Value,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateDrawingObjectArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The graph or figure node's id, as shown by titer_list_projects.
    pub node_id: String,
    /// The drawing object's id, as shown by titer_add_drawing_object.
    pub object_id: String,
    /// The fields to change (x, y, width, height, text, fontSize, color,
    /// fill, strokeWidth, src, groupId, rotation, locked, crop). A locked
    /// object refuses placement changes until unlocked.
    pub patch: serde_json::Value,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct DeleteDrawingObjectArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The graph or figure node's id, as shown by titer_list_projects.
    pub node_id: String,
    /// The drawing object's id, as shown by titer_add_drawing_object.
    pub object_id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ArrangeDrawingObjectsArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The graph or figure node's id, as shown by titer_list_projects.
    pub node_id: String,
    /// What to do: bring-to-front, send-to-back, bring-forward,
    /// send-backward, duplicate, group, ungroup, delete,
    /// align-left/center/right/top/middle/bottom,
    /// distribute-horizontal/vertical, or lock/unlock.
    pub op: String,
    /// The drawing object ids to act on.
    pub object_ids: Vec<String>,
}

/// A multi-panel figure: the graphs, and the figure's grid/title shape.
/// `layout` is the figure's grid/title shape (grid, preset, figureSize,
/// labelStyle, figureTitle, sharedLegend, dpi) — the fields of the
/// figure editor, as `titer_update_figure` takes them (panels there).
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CreateFigureArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The graph ids, in panel order. Omit for all the project's graphs.
    #[serde(default)]
    pub graph_ids: Option<Vec<String>>,
    /// The figure's grid/title shape. Omit for the editor's defaults.
    #[serde(default)]
    pub layout: Option<serde_json::Value>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateFigureArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The figure node's id, as shown by titer_list_projects.
    pub figure_id: String,
    /// The figure fields to change (panels, grid, preset, figureSize,
    /// labelStyle, figureTitle, sharedLegend, dpi). `preset` is one of the
    /// 9 arrangement presets ("1x1" through "3x3") — it re-grids the
    /// figure and never deletes a graph (graphs that no longer fit are
    /// reported as unplaced).
    pub layout: serde_json::Value,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CreateInfoSheetArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table to link the sheet to. Omit for a project-level sheet.
    #[serde(default)]
    pub linked_table_id: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateInfoSheetArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The info sheet node's id, as shown by titer_list_projects.
    pub info_sheet_id: String,
    /// The sheet's fields to change (constants, notes, linkedTableId) —
    /// a partial InfoSheetData, merged over the current sheet.
    pub info: serde_json::Value,
}

// ── Analysis-composite tools (L5) ────────────────────────────────────────

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct SimulateDataArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The new table's shape: column, grouped or xy.
    pub table_type: String,
    /// gaussian, lognormal, uniform, binomial, poisson or exponential.
    pub distribution: String,
    /// Values per dataset (whole number, at least 2).
    pub n: serde_json::Value,
    /// Datasets / groups / Y series (whole number, at least 1).
    pub datasets: serde_json::Value,
    /// The R seed (whole number — the same seed + settings reproduce the table).
    pub seed: serde_json::Value,
    /// Gaussian mean.
    #[serde(default)]
    pub mean: Option<f64>,
    /// Gaussian standard deviation.
    #[serde(default)]
    pub sd: Option<f64>,
    /// Lognormal meanlog (mean of the LOGGED values).
    #[serde(default)]
    pub meanlog: Option<f64>,
    /// Lognormal sdlog (SD of the LOGGED values).
    #[serde(default)]
    pub sdlog: Option<f64>,
    /// Uniform minimum.
    #[serde(default)]
    pub min: Option<f64>,
    /// Uniform maximum.
    #[serde(default)]
    pub max: Option<f64>,
    /// Binomial number of trials.
    #[serde(default)]
    pub size: Option<f64>,
    /// Binomial probability of success, 0–1.
    #[serde(default)]
    pub prob: Option<f64>,
    /// Poisson mean (lambda).
    #[serde(default)]
    pub lambda: Option<f64>,
    /// Exponential rate (mean = 1 / rate).
    #[serde(default)]
    pub rate: Option<f64>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct SampleSizePowerArgs {
    /// Window label of the project ("project-1"); omit for the front
    /// project. A project must be open — the calculation runs as a job
    /// in a project window.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The test: one-sample-t, two-sample-t, welch-t, paired-t,
    /// one-way-anova, pearson-correlation, one-proportion,
    /// two-proportions or chi-square.
    pub test: String,
    /// What to solve for: n, power or effect.
    pub solve_for: String,
    /// Significance level (default 0.05).
    #[serde(default)]
    pub alpha: Option<f64>,
    /// two-sided (default) or one-sided. One-way ANOVA and chi-square are
    /// upper-tail tests, so the alternative does not change their power.
    #[serde(default)]
    pub alternative: Option<String>,
    /// Effect size: d (t tests), f (ANOVA), r (correlation), h (one or
    /// two proportions) or w (chi-square). Omit when solving for the
    /// effect — or pass p0/p1 instead, from which h is derived.
    #[serde(default)]
    pub effect: Option<f64>,
    /// Sample size: per-group n (t tests, ANOVA, two proportions), n
    /// (correlation, one proportion), total N (chi-square).
    #[serde(default)]
    pub n: Option<f64>,
    /// Target power (0-1).
    #[serde(default)]
    pub power: Option<f64>,
    /// One-way ANOVA group count k (whole number, at least 2).
    #[serde(default)]
    pub groups: Option<f64>,
    /// Chi-square degrees of freedom (1 for a 2x2 table).
    #[serde(default)]
    pub chi_square_df: Option<f64>,
    /// Goodness-of-fit categories (df = categories - 1).
    #[serde(default)]
    pub categories: Option<f64>,
    /// Welch SD ratio (group 1 / group 2; default 1).
    #[serde(default)]
    pub sd_ratio: Option<f64>,
    /// First proportion (with p1, derives Cohen's h).
    #[serde(default)]
    pub p0: Option<f64>,
    /// Second proportion (with p0, derives Cohen's h).
    #[serde(default)]
    pub p1: Option<f64>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct WorkbenchCalculatorArgs {
    /// Window label of the project ("project-1"); omit for the front project. A project must be open — the calculation runs as a job in a project window.
    #[serde(default)]
    pub project_id: Option<String>,
    /// Scientific Workbench tool id (e.g. serial-dilution, elisa-4pl, buffer-calculator), or "list" to list all 31 tools with example inputs.
    pub tool_id: String,
    /// JSON object mirroring the tool engine's input fields. Use tool_id "list" for per-tool example inputs.
    #[serde(default)]
    pub input: Option<serde_json::Value>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ApplyMethodArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table to apply the method to, as shown by titer_list_tables.
    pub table_id: String,
    /// Local path of the .pzm method file — never a URL.
    pub path: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ApplyWandArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table to analyse + graph, as shown by titer_list_tables.
    pub table_id: String,
    /// The example table to copy from, as shown by titer_list_tables.
    pub example_table_id: String,
    /// Prefix for the copied analyses' and graphs' names; omit for none.
    #[serde(default)]
    pub prefix: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct BatchRunAnalysisArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// One concrete analysis type to run on every target table (never a
    /// picker meta-type such as "compare-many-groups" — name the test).
    pub analysis_type: String,
    /// The tables to analyse, as shown by titer_list_tables.
    pub table_ids: Vec<String>,
    /// Params for that analysis; omit for the defaults.
    #[serde(default)]
    pub params: Option<serde_json::Value>,
    /// Display name for the created analyses; omit for the test's own name.
    #[serde(default)]
    pub name: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct RunWorkflowArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The workflow recipe ({ id, name, steps }) to run.
    pub workflow: serde_json::Value,
    /// Run-input tables ({ columns, rows, … }), consumed by import steps
    /// in order. Omit when the workflow needs no new data.
    #[serde(default)]
    pub inputs: Vec<serde_json::Value>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct DraftWorkflowArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The workflow recipe ({ id, name, steps }) to validate.
    pub workflow: serde_json::Value,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct RecommendTestsArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// Optional table id (as shown by titer_list_tables) to annotate recommendations with table compatibility.
    #[serde(default)]
    pub table_id: Option<String>,
    /// What you want to find out: compare, associate, predict, survival, distribution, curve, or reduce.
    pub goal: String,
    /// Kind of outcome values: continuous, categorical, time-to-event, or count.
    #[serde(default)]
    pub outcome: Option<String>,
    /// Number of groups or conditions compared (compare goal): 1, 2, or "many".
    #[serde(default)]
    pub groups: Option<serde_json::Value>,
    /// Observation design: independent, paired, repeated, or nested (subgroups within each group).
    #[serde(default)]
    pub design: Option<String>,
    /// Number of grouping factors when comparing many groups: 1, 2, or 3.
    #[serde(default)]
    pub factors: Option<u8>,
    /// Knowledge of the continuous outcome distribution: gaussian, not-gaussian, or unknown.
    #[serde(default)]
    pub distribution: Option<String>,
    /// Number of predictors (predict goal): 1 or "many".
    #[serde(default)]
    pub predictors: Option<serde_json::Value>,
    /// Whether the outcome is yes/no (predict or associate goals).
    #[serde(default)]
    pub binary_outcome: Option<bool>,
    /// Number of categories (compare + categorical, one group): 2 or "many".
    #[serde(default)]
    pub categories: Option<serde_json::Value>,
    /// Kind of curve (curve goal): dose-response, binding, enzyme, or general.
    #[serde(default)]
    pub curve_kind: Option<String>,
    /// Whether the question compares two measurement methods on the same subjects.
    #[serde(default)]
    pub method_comparison: Option<bool>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct RunScriptArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The Prism script text (one command per line; see the tool text).
    pub script: String,
    /// Pass true to carry out a run the first call warned about.
    #[serde(default)]
    pub confirm: bool,
}

/// The distributions "Simulate data" can draw from (`SimulationDistribution`
/// in src/stats/types.ts × the `simulate.ts` runners).
pub(super) const SIMULATION_DISTRIBUTIONS: &[&str] = &["gaussian", "lognormal", "uniform", "binomial", "poisson", "exponential"];

/// A simulate arg that must be a whole number — present, an integer, and
/// nothing else (20.0 is not a whole number here).
pub(super) fn simulate_int(value: &serde_json::Value, name: &str) -> Result<i64, String> {
    if let Some(n) = value.as_i64() {
        return Ok(n);
    }
    if let Some(n) = value.as_u64() {
        return i64::try_from(n).map_err(|_| format!("“{name}” is too large."));
    }
    Err(format!("“{name}” must be a whole number, not {value}."))
}

/// A `.pzm` method file's text, read Rust-side (local paths only — the same
/// URL rejection as `project_path_format`). The frontend parses the text;
/// Rust only reads it.
pub(super) fn read_method_file(path: &str) -> Result<String, String> {
    if path.contains("://") || path.starts_with("http:") || path.starts_with("https:") {
        return Err(format!(
            "“{path}” is not a local file path — Titer applies method files on this computer, not URLs."
        ));
    }
    let ext = std::path::Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    if ext != "pzm" {
        return Err(format!("“{path}” is not a .pzm method file — apply a .pzm file."));
    }
    let bytes = std::fs::read(path).map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            format!("No file at “{path}” — check the path and ask again.")
        } else {
            e.to_string()
        }
    })?;
    // Seq 702/329: a Prism-native .pzm is a binary Prism project, not
    // text. A ZIP-format one (Prism 10+) converts through the .prism
    // reader, so hand its bytes to the dispatcher base64-marked (the
    // marker is PRISM_METHOD_ZIP_PREFIX in src/lib/template.ts); a
    // legacy OLE2-container one has no reader — name it, with the way
    // in, instead of a generic encoding refusal.
    if crate::is_prism_container(&bytes) {
        const ZIP_MAGICS: [&[u8]; 3] = [b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08"];
        if ZIP_MAGICS.iter().any(|magic| bytes.starts_with(magic)) {
            use base64::Engine as _;
            return Ok(format!(
                "prism-zip-base64:{}",
                base64::engine::general_purpose::STANDARD.encode(&bytes)
            ));
        }
        return Err(format!(
            "“{path}” is a GraphPad Prism method file in the legacy binary format — Prism and Titer both use the .pzm extension, \
             but the files aren't interchangeable, and Titer can't apply legacy-format Prism method files. \
             To bring its contents into Titer, open it in Prism, re-save the method with Prism 10 or newer \
             (its ZIP-format .pzm files Titer can apply), or save the project as a .prism file and import \
             that with titer_import_prism."
        ));
    }
    let text =
        String::from_utf8(bytes).map_err(|_| format!("“{path}” is not UTF-8 text — a .pzm method file is text."))?;
    Ok(text.strip_prefix('\u{feff}').unwrap_or(&text).to_owned())
}

// ── Export tools (L8) ────────────────────────────────────────────────

/// Export one graph as an image file, rendered offscreen from its node
/// (GAP-2) — it need not be open on screen. SVG/EPS/PDF ignore `dpi`
/// (they are vector). `path` omitted = beside the project file, else
/// <Documents>/Titer Exports (the L8 default-path rule). `width_in` /
/// `height_in` override the graph's saved size, in inches (one alone
/// derives the other from the saved aspect ratio). `color_mode` is
/// color (default), grayscale, or cmyk — CMYK only for EPS, PDF and
/// TIFF. PDF is true vector, falling back to raster when the drawing
/// has content that can't be vectorised; EPS is true vector.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ExportGraphArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The graph node's id, as shown by titer_list_projects.
    pub graph_id: String,
    /// "png" | "jpeg" | "svg" | "pdf" | "tiff" | "eps" | "bmp". Omit when preset picks it.
    #[serde(default)]
    pub format: Option<String>,
    /// "publication" (TIFF at 300 DPI) — picks the format and resolution together. Omit for none; an explicit format/dpi wins over the preset.
    #[serde(default)]
    pub preset: Option<String>,
    /// "100" | "150" | "300" | "600" | "900" | "1200". Omit for "300".
    #[serde(default)]
    pub dpi: Option<String>,
    /// "color" | "grayscale" | "cmyk" | "monochrome". Omit for "color". CMYK only for EPS, PDF and TIFF (naive conversion, no ICC profile); monochrome only for TIFF.
    #[serde(default)]
    pub color_mode: Option<String>,
    /// Where to write the file. Omit for the default path (see above).
    #[serde(default)]
    pub path: Option<String>,
    /// The export width in inches. Omit to use the graph's saved width.
    #[serde(default)]
    pub width_in: Option<f64>,
    /// The export height in inches. Omit to use the graph's saved height.
    #[serde(default)]
    pub height_in: Option<f64>,
    /// Draw a clear (transparent) background for this export only (seq 216
    /// remainder, round 2) — the graph's own background is untouched.
    /// Omit for false. Refused for JPEG/BMP, which have no transparency.
    #[serde(default)]
    pub transparent_background: Option<bool>,
}

/// Export one figure as an image file, rendered offscreen from its
/// panels (GAP-2) — the figure need not be open on screen. Same
/// formats / resolutions / colour modes / default-path rule as
/// `titer_export_graph`. `missing` in the result counts panels whose
/// graph could not be drawn. `width_in` / `height_in` override the
/// figure's saved size, in inches (one alone derives the other from
/// the saved aspect ratio).
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ExportFigureArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The figure node's id, as shown by titer_list_projects.
    pub figure_id: String,
    /// "png" | "jpeg" | "svg" | "pdf" | "tiff" | "eps" | "bmp". Omit when preset picks it.
    #[serde(default)]
    pub format: Option<String>,
    /// "publication" (TIFF at 300 DPI) — picks the format and resolution together. Omit for none; an explicit format/dpi wins over the preset.
    #[serde(default)]
    pub preset: Option<String>,
    /// "100" | "150" | "300" | "600" | "900" | "1200". Omit for "300".
    #[serde(default)]
    pub dpi: Option<String>,
    /// "color" | "grayscale" | "cmyk" | "monochrome". Omit for "color". CMYK only for EPS, PDF and TIFF (naive conversion, no ICC profile); monochrome only for TIFF.
    #[serde(default)]
    pub color_mode: Option<String>,
    /// Where to write the file. Omit for the default path (see above).
    #[serde(default)]
    pub path: Option<String>,
    /// The export width in inches. Omit to use the figure's saved width.
    #[serde(default)]
    pub width_in: Option<f64>,
    /// The export height in inches. Omit to use the figure's saved height.
    #[serde(default)]
    pub height_in: Option<f64>,
}

/// Copy one graph (or a whole figure) to the system clipboard as a PNG
/// (seq 296): the GUI's one-click copy, driven headlessly — the same
/// offscreen render at `dpi`, written to the clipboard natively (the
/// `copy_png_to_clipboard` Tauri command: temp PNG + osascript as PNGf
/// on macOS — the webview clipboard refuses without a user gesture, and
/// the MCP path has none). Exactly one of `graph_id` / `figure_id`;
/// with neither, the active graph/figure is copied. PNG only: OS
/// clipboards vary, so a vector-PDF clipboard is best-effort on Mac only
/// and NOT offered by this tool.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CopyGraphImageArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The graph node's id, as shown by titer_list_projects. Omit for the
    /// active graph (or pass figure_id for a whole figure).
    #[serde(default)]
    pub graph_id: Option<String>,
    /// The figure node's id, as shown by titer_list_projects. Omit for a
    /// graph (graph_id, or the active graph/figure).
    #[serde(default)]
    pub figure_id: Option<String>,
    /// "100" | "150" | "300" | "600" | "900" | "1200". Omit for "300".
    #[serde(default)]
    pub dpi: Option<String>,
    /// "color" | "grayscale" | "cmyk" | "monochrome". Omit for "color".
    /// CMYK and monochrome fall back to colour (the clipboard has no
    /// CMYK or monochrome form, as the UI copy does).
    #[serde(default)]
    pub color_mode: Option<String>,
}

/// Copy one table to the system clipboard as a real table (seq 430,
/// Prism E3.5): the grid's TSV text plus the HTML-table form, on one
/// pasteboard item (the `copy_table_to_clipboard` Tauri command: temp
/// TSV + HTML files + osascript on macOS — the webview clipboard
/// refuses without a user gesture, and the MCP path has none). Whole
/// table only for v1, as the UI's one-click copy of a table is the
/// whole selection. `table_id` omitted = the active table.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CopyTableArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table node's id, as shown by titer_list_tables. Omit for the
    /// active table.
    #[serde(default)]
    pub table_id: Option<String>,
}

/// Export one graph or figure to Word / PowerPoint / Keynote — the GUI's
/// one-click Send to Office, driven headlessly: the same PNG render at
/// `dpi`, embedded at its physical size in a real .docx / .pptx, or handed
/// to Keynote on macOS for a real .key (seq 217: no file-side .key exists
/// — Keynote itself makes the presentation, so `keynote` refuses off
/// macOS). Exactly one of `graph_id` / `figure_id` / `graph_ids` /
/// `figure_ids`; several ids send one document with one page/slide per
/// graph. `insert` picks how the picture goes in — "picture" (the
/// default), "embed" (picture plus the source tables as embedded files),
/// or "link" (the PNG written next to the document and referenced);
/// `display` picks "color" (default), "grayscale" or "bw" (black and
/// white). Keynote takes picture only — link and embed refuse there.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ExportOfficeArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The graph node's id, as shown by titer_list_projects.
    #[serde(default)]
    pub graph_id: Option<String>,
    /// The figure node's id, as shown by titer_list_projects.
    #[serde(default)]
    pub figure_id: Option<String>,
    /// Graph node ids to send as one document, one page/slide each.
    #[serde(default)]
    pub graph_ids: Option<Vec<String>>,
    /// Figure node ids to send as one document, one page/slide each.
    #[serde(default)]
    pub figure_ids: Option<Vec<String>>,
    /// "word" | "powerpoint" | "keynote" (macOS only).
    pub target: String,
    /// "100" | "150" | "300" | "600" | "900" | "1200". Omit for "300".
    #[serde(default)]
    pub dpi: Option<String>,
    /// How the picture goes in: "picture" | "embed" | "link". Omit for "picture".
    #[serde(default)]
    pub insert: Option<String>,
    /// How the picture looks: "color" | "grayscale" | "bw". Omit for "color".
    #[serde(default)]
    pub display: Option<String>,
    /// Where to write the file. Omit for the default path (see above).
    #[serde(default)]
    pub path: Option<String>,
}

/// Export one table's data as a file: CSV (default), XLSX or TXT
/// (tab-separated). Excluded cells are written empty by default, matching
/// what analyses see; `excluded_values` can write the value instead, or
/// the value with an asterisk (Prism's Export dialog choices). No render
/// is involved.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ExportTableDataArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The table's id, as shown by titer_list_tables.
    pub table_id: String,
    /// "csv" | "xlsx" | "txt" | "xml". Omit for "csv".
    #[serde(default)]
    pub format: Option<String>,
    /// Where to write the file. Omit for the default path (see above).
    #[serde(default)]
    pub path: Option<String>,
    /// How excluded values are written to CSV/TXT/XLSX: "blank" (default,
    /// as if missing), "value", or "asterisk" (value followed by "*").
    /// Prism XML always keeps the marker and ignores this.
    #[serde(default)]
    pub excluded_values: Option<String>,
    /// Decimal separator for CSV/TXT/XLSX: "." (default) or ",".
    #[serde(default)]
    pub decimal_separator: Option<String>,
    /// Whether the first row holds the column titles (default true).
    /// CSV/TXT/XLSX only; Prism XML always includes the titles.
    #[serde(default)]
    pub include_column_titles: Option<bool>,
}

/// Export every graph and figure (layout) in the project, one image file
/// each, into one folder (seq 179, Prism's File > Export All Graphs).
/// `folder` omitted = a `<project-stem> Exports` folder beside the
/// project file, else <Documents>/Titer Exports. Figures with no panels
/// are skipped and reported, not failed; a graph that fails to render is
/// reported per item in `failed` while the rest of the batch still writes.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ExportAllGraphsArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// "png" | "jpeg" | "svg" | "pdf" | "tiff" | "eps" | "bmp". Omit when preset picks it.
    #[serde(default)]
    pub format: Option<String>,
    /// "publication" (TIFF at 300 DPI) — picks the format and resolution together. Omit for none; an explicit format/dpi wins over the preset.
    #[serde(default)]
    pub preset: Option<String>,
    /// "100" | "150" | "300" | "600" | "900" | "1200". Omit for "300".
    #[serde(default)]
    pub dpi: Option<String>,
    /// The folder to write into. Omit for the default folder (see above).
    #[serde(default)]
    pub folder: Option<String>,
    /// Export graphs (default true).
    #[serde(default)]
    pub include_graphs: Option<bool>,
    /// Export figures / layouts (default true).
    #[serde(default)]
    pub include_figures: Option<bool>,
    /// Export exactly these graph ids (default: all). When either list is
    /// given, only the listed items export.
    #[serde(default)]
    pub graph_ids: Option<Vec<String>>,
    /// Export exactly these figure ids (default: all).
    #[serde(default)]
    pub figure_ids: Option<Vec<String>>,
    /// Seq 600 — Prism's "All to one file": one multipage PDF instead of
    /// one file per sheet (PDF only).
    #[serde(default)]
    pub single_file: Option<bool>,
}

/// A built-in template id (seq 167). The list lives in
/// `src/lib/templates.ts` — the gallery, the Welcome dialog and this tool
/// all ride it; keep this doc comment in step with it.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct CreateProjectArgs {
    /// Start from a built-in template instead of a blank Column table:
    /// blank-column, blank-xy, blank-grouped, blank-nested,
    /// blank-multiple, blank-contingency, blank-survival,
    /// example-dose-response, example-two-group, example-survival or
    /// example-contingency. Omit for a blank Column table.
    #[serde(default)]
    pub template: Option<String>,
}

/// Read floating sticky notes on one sheet or across the whole project.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ReadFloatingNotesArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// Optional sheet id (table, analysis, graph, figure, info sheet, or
    /// flow sample). Omit to list floating notes across every sheet in the project.
    #[serde(default)]
    pub node_id: Option<String>,
}

/// Add a sticky review note (`FloatingNote`) to any sheet (table, analysis,
/// graph, figure, info sheet, or flow sample). On-screen only; never printed or exported.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct AddFloatingNoteArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// Target sheet id, as shown by titer_list_projects.
    pub node_id: String,
    /// Note body text.
    pub text: String,
    /// Sticky color: "yellow" (default), "gray", "green", "pink", or "blue".
    #[serde(default)]
    pub color: Option<String>,
    /// Optional sheet X coordinate in px, 0–100000 (default staggered near top-left).
    #[serde(default)]
    pub x: Option<f64>,
    /// Optional sheet Y coordinate in px, 0–100000 (default staggered near top-left).
    #[serde(default)]
    pub y: Option<f64>,
}

/// Edit, recolor, or reposition an existing floating note on a sheet.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateFloatingNoteArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// Sheet id carrying the note, as shown by titer_list_projects.
    pub node_id: String,
    /// Note id, as shown by titer_read_floating_notes or titer_add_floating_note.
    pub note_id: String,
    /// Updated note body text.
    #[serde(default)]
    pub text: Option<String>,
    /// Updated sticky color: "yellow", "gray", "green", "pink", or "blue".
    #[serde(default)]
    pub color: Option<String>,
    /// Updated sheet X coordinate in px, 0–100000.
    #[serde(default)]
    pub x: Option<f64>,
    /// Updated sheet Y coordinate in px, 0–100000.
    #[serde(default)]
    pub y: Option<f64>,
}

/// Delete one floating note from a sheet (reclaimable with titer_undo).
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct DeleteFloatingNoteArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// Sheet id carrying the note, as shown by titer_list_projects.
    pub node_id: String,
    /// Note id, as shown by titer_read_floating_notes or titer_add_floating_note.
    pub note_id: String,
}


/// No arguments beyond the project: `titer_get_preferences` and
/// `titer_update_status` read app-level state, not project data.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct GetPreferencesArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct SetPreferenceArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The preference key, as listed by titer_get_preferences.
    pub key: String,
    /// The new value: a boolean, an enum string, the P-value digit
    /// count, or — for the object preferences (printSettings,
    /// newGraphDefaults, defaultLocations, clipboardOptions) — a
    /// partial object naming only the fields to change (validated by
    /// the dispatcher).
    pub value: serde_json::Value,
}

/// `titer_set_feedback_sharing`: the sharing choice itself.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct SetFeedbackSharingArgs {
    /// True to share feedback with the Titer team, false to keep it
    /// on this computer only.
    pub sharing: bool,
}

/// `titer_manage_template_folders`: register/unregister one folder.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ManageTemplateFoldersArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// "add" registers the folder, "remove" unregisters it.
    pub action: String,
    /// The template folder's local path.
    pub path: String,
    /// Add only: whether this is a shared (team) folder.
    #[serde(default)]
    pub shared: Option<bool>,
}

/// `titer_save_as_template`: write the project as template/example/method.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct SaveAsTemplateArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// "template" or "example" (.pzt), or "method" (.pzm).
    pub kind: String,
    /// The local file path to write; its extension must match the kind.
    pub path: String,
    /// The name shown when the file is opened (metadata, not the file name).
    #[serde(default)]
    pub name: Option<String>,
    /// Description shown when the file is opened.
    #[serde(default)]
    pub description: Option<String>,
    /// Instructions shown when the file is opened.
    #[serde(default)]
    pub instructions: Option<String>,
}

/// `titer_save_saved_script`: create or update a script saved in the
/// project (the Run Script dialog's saved-scripts panel).
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct SaveSavedScriptArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The saved script to update, by id (see titer_list_saved_scripts).
    /// Omit to save under `name`: an existing script of that name is
    /// updated in place, a new name creates a script.
    #[serde(default)]
    pub script_id: Option<String>,
    /// The script's name, as shown in the Run Script dialog.
    pub name: String,
    /// The Prism script text (one command per line, as titer_run_script takes).
    pub text: String,
    /// Run this script automatically when the project opens. Omit to
    /// keep the saved value (off for a new script).
    #[serde(default)]
    pub run_on_open: Option<bool>,
    /// Run this script automatically when the project closes. Omit to
    /// keep the saved value (off for a new script).
    #[serde(default)]
    pub run_on_close: Option<bool>,
    /// Pass true to carry out a save the first call warned about.
    #[serde(default)]
    pub confirm: bool,
}

/// `titer_delete_saved_script`: remove one saved script by id.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct DeleteSavedScriptArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The saved script to delete, by id (see titer_list_saved_scripts).
    pub script_id: String,
    /// Pass true to carry out a delete the first call warned about.
    #[serde(default)]
    pub confirm: bool,
}

/// `titer_duplicate_gallery_graphs`: the gallery graphs to duplicate.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct DuplicateGalleryGraphsArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// Gallery graph ids, as listed by titer_list_gallery.
    pub graph_ids: Vec<String>,
}

/// `titer_export_ro_crate`: write the FAIR RO-Crate archive.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ExportRoCrateArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The local .zip path to write. Omit for beside the project file,
    /// else <Documents>/Titer Exports (a taken name gets " (2)", …).
    #[serde(default)]
    pub path: Option<String>,
    /// The archive's title (the Dataset name in ro-crate-metadata.json).
    /// Omit for the project name.
    #[serde(default)]
    pub title: Option<String>,
    /// A description recorded in the archive metadata.
    #[serde(default)]
    pub description: Option<String>,
}

/// `titer_diff_project`: compare against another .hlx file.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct DiffProjectArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The other project file's local path (.hlx only). Never a URL.
    pub path: String,
}

/// `titer_apply_selective_merge`: apply chosen diff decisions.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ApplySelectiveMergeArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    /// The confirmed repeat must repeat the project_id from the
    /// needs_confirm response.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The other project file's local path (.hlx only, as diffed).
    pub path: String,
    /// Sheet id -> "accept" | "reject", from titer_diff_project's
    /// changed sheets. Sheets not named are rejected.
    pub decisions: BTreeMap<String, String>,
    /// Pass true to carry out a merge the first call warned about.
    #[serde(default)]
    pub confirm: bool,
}

/// `titer_preview_script`: dry-run a Prism script.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct PreviewScriptArgs {
    /// Window label of the project ("project-1"); omit for the front project.
    #[serde(default)]
    pub project_id: Option<String>,
    /// The Prism script text (one command per line, as titer_run_script takes).
    pub script: String,
    /// Import file contents inline, name -> text. The preview never
    /// reads the disk; a script Importing a file not supplied here
    /// previews as stopped, naming the file.
    #[serde(default)]
    pub files: Option<BTreeMap<String, String>>,
}

#[cfg(test)]
mod tests {
    use super::*;

    // Sweep 160: "null clears" must survive deserialization as
    // Some(None), distinct from an omitted field's None — plain serde
    // collapsed both to the outer None.
    #[test]
    fn double_option_distinguishes_null_from_absent() {
        let cleared: UpdateSheetMetadataArgs = serde_json::from_value(
            serde_json::json!({ "node_id": "t1", "note": null, "highlight": null }),
        )
        .expect("null note/highlight deserialize");
        assert_eq!(cleared.note, Some(None));
        assert_eq!(cleared.highlight, Some(None));

        let omitted: UpdateSheetMetadataArgs =
            serde_json::from_value(serde_json::json!({ "node_id": "t1" }))
                .expect("omitted note/highlight deserialize");
        assert_eq!(omitted.note, None);
        assert_eq!(omitted.highlight, None);

        let set: UpdateSheetMetadataArgs = serde_json::from_value(
            serde_json::json!({ "node_id": "t1", "note": "assay 3", "highlight": "green" }),
        )
        .expect("set note/highlight deserialize");
        assert_eq!(set.note, Some(Some("assay 3".to_string())));
        assert_eq!(set.highlight, Some(Some("green".to_string())));

        let edit_cleared: EditTableArgs = serde_json::from_value(serde_json::json!({
            "table_id": "t1", "op": "set-cell-background", "color": null, "places": null
        }))
        .expect("null color/places deserialize");
        assert_eq!(edit_cleared.color, Some(None));
        assert_eq!(edit_cleared.places, Some(None));

        let edit_omitted: EditTableArgs = serde_json::from_value(
            serde_json::json!({ "table_id": "t1", "op": "set-cell-background" }),
        )
        .expect("omitted color/places deserialize");
        assert_eq!(edit_omitted.color, None);
        assert_eq!(edit_omitted.places, None);
    }
}
