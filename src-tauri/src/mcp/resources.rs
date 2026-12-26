// Read-only MCP resources exposed via `resources/list` & `resources/read` (Roadmap A5-1).
// Never exposes API keys, telemetry consent, user filesystem paths, or raw table cells.
use rmcp::{
    model::{
        ListResourcesResult, ReadResourceRequestParams, ReadResourceResponse, ReadResourceResult,
        Resource, ResourceContents,
    },
    ErrorData,
};
use serde_json::json;

use super::{load_allowlist, project_listing, McpState};

pub(super) const URI_CAPABILITIES: &str = "titer://app/capabilities";
pub(super) const URI_CITATION: &str = "titer://app/citation";
pub(super) const URI_PROJECTS_LIST: &str = "titer://projects/list";
const TITER_DOI: &str = "10.5281/zenodo.24569160";
const TITER_LICENSE: &str = "GPL-3.0-or-later";

/// Sweep 175 C2: the projects resource is gated on the same
/// allowlist as `titer_list_projects` (the read group) — resources
/// must not bypass the toggle the user turned off. The static
/// capability/citation resources carry no project data and stay listed.
fn projects_resource_allowed(state: &McpState) -> bool {
    load_allowlist(state).contains("titer_list_projects")
}

pub(super) fn list_resources(state: &McpState) -> ListResourcesResult {
    let mut items = vec![
        Resource::new(URI_CAPABILITIES, "capabilities")
            .with_title("Titer Capabilities")
            .with_description("App version, license, allowlist model, and MCP resource/prompt support.")
            .with_mime_type("application/json"),
        Resource::new(URI_CITATION, "citation")
            .with_title("Cite Titer")
            .with_description("Versioned citation metadata, Zenodo DOI, and BibTeX entry.")
            .with_mime_type("application/json"),
    ];
    if projects_resource_allowed(state) {
        items.push(
            Resource::new(URI_PROJECTS_LIST, "open-projects")
                .with_title("Open Projects")
                .with_description("Read-only summary of currently open project IDs and sheet names.")
                .with_mime_type("application/json"),
        );
    }
    ListResourcesResult::with_all_items(items)
}

/// Strip every `file_path` key (recursively) from a resource payload:
/// the header promise is that resources never expose user filesystem
/// paths, but `project_listing` (shared with the read-group tool)
/// carries each project's path (sweep 175 C2).
fn strip_file_paths(value: &mut serde_json::Value) {
    match value {
        serde_json::Value::Object(map) => {
            map.remove("file_path");
            for inner in map.values_mut() {
                strip_file_paths(inner);
            }
        }
        serde_json::Value::Array(items) => {
            for inner in items {
                strip_file_paths(inner);
            }
        }
        _ => {}
    }
}

pub(super) fn read_resource(
    state: &McpState,
    request: &ReadResourceRequestParams,
) -> Result<ReadResourceResponse, ErrorData> {
    let version = env!("CARGO_PKG_VERSION");
    let payload = match request.uri.as_str() {
        URI_CAPABILITIES => json!({
            "name": "Titer",
            "version": version,
            "license": TITER_LICENSE,
            "doi": TITER_DOI,
            "mcp": {
                "resources": true,
                "prompts": true,
                "tools": true,
                "allowlistEnforced": true,
            }
        }),
        URI_CITATION => {
            let bibtex = format!(
                "@software{{titer_{},\n  title = {{Titer: Open-source scientific data analysis and graphing}},\n  version = {{{version}}},\n  doi = {{{TITER_DOI}}},\n  license = {{{TITER_LICENSE}}},\n  url = {{https://titer.smitpatel.net}}\n}}",
                version.replace('.', "_")
            );
            json!({
                "name": "Titer",
                "version": version,
                "license": TITER_LICENSE,
                "doi": TITER_DOI,
                "url": "https://titer.smitpatel.net",
                "bibtex": bibtex,
            })
        }
        URI_PROJECTS_LIST => {
            if !projects_resource_allowed(state) {
                return Err(ErrorData::resource_not_found(
                    "The open-projects resource is not enabled: it belongs to the \u{201c}Read project data\u{201d} tool group, which is off. Turn it on in Titer \u{2192} Settings \u{2192} AI Connections.".to_string(),
                    None,
                ));
            }
            let mut listing = project_listing(&state.snapshots());
            strip_file_paths(&mut listing);
            listing
        }
        other => {
            return Err(ErrorData::resource_not_found(
                format!("Unknown MCP resource URI: {other}"),
                None,
            ));
        }
    };

    let text = serde_json::to_string_pretty(&payload)
        .map_err(|e| ErrorData::internal_error(format!("Failed to serialize resource: {e}"), None))?;
    Ok(ReadResourceResult::new(vec![
        ResourceContents::text(text, request.uri.clone()).with_mime_type("application/json"),
    ])
    .into())
}
