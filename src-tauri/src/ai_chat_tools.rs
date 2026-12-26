// MCP tools in the in-app AI chat (2.0.20).
//
// The chat backend offers a subset of the 142 MCP tools to the model and
// executes the model's calls in-process against the shared `McpState` —
// no HTTP round-trip to the MCP server. The dispatch question from the
// design (MCP-TOOLS-IN-CHAT-DESIGN.md §3, "the one implementation
// risk") is settled by the spike test in `mcp.rs`
// (`chat_spike_can_call_the_read_only_tool_router_in_process`): a
// `ToolRouter::call` needs a `RequestContext`, which needs a `Peer`,
// which comes from serving the server in-memory over a duplex transport
// (`serve_directly`). The `ChatToolRunner` below owns that in-memory
// service for one chat turn.
//
// Safety (design §4): the default set is computed from the MCP
// annotations at runtime — every `read_only_hint=true` tool except
// `titer_send_feedback`, plus the three analysis-run tools. Tiers are
// derived from the same annotations. `titer_run_script` is never
// offered. Every gated call (Tier 2/3/4) waits for the user's per-call
// decision; there is no "always allow".
use crate::ai::write_private_record;
use crate::ai_provider::{sanitize_schema_for_gemini, AiProvider};
use crate::mcp::{McpState, TiterMcpServer, ALLOWLIST_GROUPS};
use genai::chat::{Tool as GenaiTool, ToolCall, ToolResponse};
use rmcp::{
    handler::server::tool::ToolCallContext,
    model::{CallToolRequestParams, CallToolResponse, ContentBlock, NumberOrString},
    service::{RequestContext, RoleServer, RunningService},
};
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    path::Path,
    sync::{Mutex, OnceLock},
    time::Duration,
};
use tokio::sync::oneshot;
use tokio_util::sync::CancellationToken;

/// At most this many tool round-trips per user message. After the cap
/// the loop streams one final text-only reply.
pub const CHAT_TOOL_LOOP_CAP: usize = 5;

/// A tool result longer than this is truncated before it is fed back to
/// the model — a full table dump must never blow up the context.
pub const CHAT_TOOL_RESULT_TRUNCATE_CHARS: usize = 8000;

/// A gated call the user never answers is not run after this long. A
/// timeout is not a decline (seq 691): the model is told the user did
/// not respond, so it never reports "you declined" for a call nobody
/// saw. The confirm row shows this deadline counting down.
pub const CHAT_TOOL_CONFIRM_TIMEOUT_SECS: u64 = 60;

/// The three analysis-run tools: in the default set, but every call is
/// confirmed (Tier 2).
pub const CHAT_ANALYSIS_TOOLS: &[&str] =
    &["titer_run_analysis", "titer_rerun_analysis", "titer_run_plugin_analysis"];

/// Never offered to the chat, even when its group is enabled: arbitrary
/// code execution by the model is out of scope — running a script now,
/// persisting/deleting one saved in the project (a saved script
/// with a run-on-open/close hook is deferred code execution), or even
/// dry-run previewing one (sweep 173 B1: a preview still executes the
/// script engine on a clone, so it stays with the script tools).
pub const CHAT_NEVER_OFFERED: &[&str] = &[
    "titer_run_script",
    "titer_save_saved_script",
    "titer_delete_saved_script",
    "titer_preview_script",
];

/// Read-only, but an external side effect: never in the default set.
/// Available only when its group is enabled, and still confirmed per
/// call. `titer_send_feedback` files a Plane issue;
/// `titer_diff_project` (sweep 173 B1) reads another project file
/// from a path the model names, `titer_inspect_office_document`
/// (sweep 175 C3) reads an arbitrary Word/PowerPoint path the model
/// names, and `titer_inspect_export_preflight` (sweep 176 D1) reads
/// an arbitrary PDF/EPS/TIFF path the model names — all three live
/// in the opt-in project group and join the chat only when that
/// group is enabled, confirmed per call.
pub const CHAT_EXCLUDED_FROM_DEFAULT: &[&str] = &[
    "titer_send_feedback",
    "titer_diff_project",
    "titer_inspect_office_document",
    "titer_inspect_export_preflight",
];

/// Cloud writes leave the machine; always Tier 4 even when not
/// annotated destructive.
const CHAT_CLOUD_WRITE_TOOLS: &[&str] =
    &["titer_cloud_upload_new", "titer_cloud_create_folder", "titer_cloud_move"];

/// File writes and consent flips whose names carry no export_/copy_
/// prefix for `tier_for` to catch: saving a template writes a file to
/// disk, and feedback sharing flips a sharing consent — both always
/// Tier 4, confirmed per call even when their group is enabled.
const CHAT_TIER4_TOOLS: &[&str] = &["titer_save_as_template", "titer_set_feedback_sharing"];

/// The persisted chat-tool record: which allowlist groups the user
/// enabled for the chat (Tier 3/4 tools). Lives next to the MCP
/// allowlist, `{"groups": [...], "ts": ..., "version": ...}` shape.
/// Records written before the Dec 14 2026 migration carry no
/// `version` (or version 1); every write now stamps
/// `CHAT_TOOLS_VERSION`, which is what makes each migration
/// one-time: a version-3 record is honoured exactly as written, so
/// an opt-out after the migration is never re-merged away. Version
/// 3 (sweep 163) exists because `settings` joined the defaults
/// while the version was still 2, so version-2 records holding
/// exactly the previous default never gained it.
pub(crate) const CHAT_TOOLS_FILE: &str = "chat-tools.json";
const CHAT_TOOLS_VERSION: u64 = 3;

/// The fresh-install defaults before Dec 14 2026. A saved record
/// holding exactly these groups is an old-default record — the user
/// never chose anything beyond what a fresh install started with —
/// so the one-time migration merges the new in-app groups into it.
/// Any other saved set is an explicit custom choice and is preserved
/// as written (only the version marker is added).
const CHAT_OLD_DEFAULT_GROUPS: &[&str] = &["read", "read_more", "discovery", "analyses"];

/// The groups the one-time migration adds to an old-default record:
/// the in-app creation/editing groups, flow gating included. The
/// external-effect groups (destructive, export, cloud, feedback,
/// project open/save, flow files) are never merged in.
const CHAT_MIGRATION_GROUPS: &[&str] = &["tables", "graphs", "tabs", "flow", "settings"];

/// The version-2 fresh-install defaults: the current defaults
/// without `settings`, which joined after version 2 shipped. A
/// version-2 record holding exactly these groups never chose
/// anything beyond the then-default, so the version-3 migration
/// adds `settings` to it; any other version-2 set is an explicit
/// custom choice (including one with `settings` deliberately off
/// alongside another change) and is preserved as written.
const CHAT_V2_DEFAULT_GROUPS: &[&str] = &[
    "read",
    "read_more",
    "discovery",
    "analyses",
    "tables",
    "graphs",
    "tabs",
    "flow",
];

/// The chat-only split of the shared `flow` allowlist group. The
/// allowlist group bundles `titer_import_fcs` (reads a file from
/// disk) and `titer_export_flow_workspace` / `titer_export_flow_fcs`
/// (write files to disk) with the in-app gating tools, so offering
/// `flow` by default leaked export tools past the export opt-in.
/// In the chat, `flow` therefore means the gating/read tools only,
/// and the file tools are their own opt-in group, `flow_files`.
/// The external-MCP allowlist keeps the single `flow` group as
/// before — this split is chat-only.
const CHAT_FLOW_FILES_GROUP: &str = "flow_files";
const CHAT_FLOW_FILE_TOOLS: &[&str] = &[
    "titer_import_fcs",
    "titer_export_flow_workspace",
    "titer_export_flow_fcs",
];

/// The chat tool groups a fresh install starts with (seq 719: tools
/// available to the AI chat by default, always). Read, analyses and
/// the in-app creation/editing groups (tables, graphs/figures, tabs,
/// flow gating) on — every Tier 3/4 call is still confirmed per
/// call, so offering a tool never auto-runs it. Without
/// graphs/tables here the chat could read a project but not build a
/// graph or figure in it (Smit, Dec 14 2026). The nine Tier 4
/// tools inside those groups (write/edit table, refresh linked
/// data, delete/arrange drawing objects, delete floating
/// note/layout/table-folder, close tab) are offered fresh as a
/// recorded decision, each call confirmed per call — the exact
/// list is pinned in the test below, so a tenth Tier 4 tool
/// cannot join silently. Eight have in-app effects only (deleting
/// a table folder keeps its tables, like deleting a layout; sweep
/// 159 gave it the destructive hint its delete peers carry); the
/// exception is
/// `titer_close_tab` with `save: "save"`, which writes the tab's
/// project back to its file before closing. That save is not
/// hidden behind the tab label: the Settings tabs description
/// names it, and the per-call confirmation summary says "Save
/// the project and close tab …" so the approval the user gives
/// is an approval of the save itself. Groups with effects
/// outside the app otherwise stay opt-in: destructive (delete
/// node, run script), export to disk, cloud, feedback, the
/// project open/save/close tools, and flow files (FCS import
/// and the flow exports — see the `flow` split above). Only an
/// explicit Settings choice enables any of them.
pub const CHAT_DEFAULT_GROUPS: &[&str] = &[
    "read",
    "read_more",
    "discovery",
    "analyses",
    "tables",
    "graphs",
    "tabs",
    "flow",
    "settings",
];

/// Whether `id` is a group the chat record may hold: a shared
/// allowlist group, or the chat-only `flow_files` split.
fn is_chat_tool_group(id: &str) -> bool {
    id == CHAT_FLOW_FILES_GROUP || ALLOWLIST_GROUPS.iter().any(|g| g.id == id)
}

/// The tools a chat group offers. Identical to the allowlist group
/// except for the `flow` split: `flow` offers the gating/read tools
/// only, `flow_files` the import/export tools. Unknown ids offer
/// nothing.
fn chat_group_tools(id: &str) -> Vec<&'static str> {
    if id == CHAT_FLOW_FILES_GROUP {
        return CHAT_FLOW_FILE_TOOLS.to_vec();
    }
    match ALLOWLIST_GROUPS.iter().find(|g| g.id == id) {
        Some(group) if id == "flow" => group
            .tools
            .iter()
            .copied()
            .filter(|tool| !CHAT_FLOW_FILE_TOOLS.contains(tool))
            .collect(),
        Some(group) => group.tools.to_vec(),
        None => Vec::new(),
    }
}

/// The safety tier of one tool call (design §4).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ChatToolTier {
    /// Read-only: runs immediately, no confirmation.
    Read,
    /// Run an analysis: in the default set, confirmed per call.
    Analyze,
    /// Any other mutating tool: off by default, confirmed per call once enabled.
    Change,
    /// Destructive, export-to-disk, cloud write, or external side
    /// effect: off by default, always confirmed per call even when enabled.
    Destructive,
}

impl ChatToolTier {
    /// Whether the tier needs the user's per-call decision.
    pub fn needs_confirmation(self) -> bool {
        self != ChatToolTier::Read
    }
}

/// The tier of a tool, from its name and its MCP annotations (design
/// §4). The annotations are the authority: a new read-only tool joins
/// Tier 1 automatically, a new destructive tool lands in Tier 4.
pub fn tier_for(name: &str, annotations: Option<&rmcp::model::ToolAnnotations>) -> ChatToolTier {
    let read_only = annotations.and_then(|a| a.read_only_hint).unwrap_or(false);
    let destructive = annotations.and_then(|a| a.destructive_hint).unwrap_or(false);
    if CHAT_ANALYSIS_TOOLS.contains(&name) {
        ChatToolTier::Analyze
    } else if read_only && !CHAT_EXCLUDED_FROM_DEFAULT.contains(&name) {
        ChatToolTier::Read
    } else if destructive
        || CHAT_EXCLUDED_FROM_DEFAULT.contains(&name)
        || CHAT_CLOUD_WRITE_TOOLS.contains(&name)
        || CHAT_TIER4_TOOLS.contains(&name)
        || name.starts_with("titer_export_")
        || name.starts_with("titer_copy_")
    {
        ChatToolTier::Destructive
    } else {
        ChatToolTier::Change
    }
}

/// The chat's default tool set, computed from the router's annotations:
/// every read-only tool except `titer_send_feedback`, plus the three
/// analysis-run tools. Sorted. A new read-only tool joins automatically;
/// the exact set is pinned by the test below, so it cannot widen
/// silently.
///
/// NOTE (Dec 2, 2026): historical baseline was 29 default tools (26 read-only
/// and 3 analysis), then 30 with titer_recommend_tests, 31 with
/// titer_read_floating_notes, 32 with titer_draft_workflow, now 41
/// default tools (sweep 176 D1 moved the path-reading preflight
/// inspection out of the default set). The computed
/// set is authoritative.
pub fn chat_default_tool_names(server: &TiterMcpServer) -> Vec<String> {
    let mut names: Vec<String> = server
        .tool_router()
        .list_all()
        .iter()
        .filter(|tool| {
            let name = tool.name.as_ref();
            !CHAT_NEVER_OFFERED.contains(&name)
                && (tier_for(name, tool.annotations.as_ref()) == ChatToolTier::Read
                    || CHAT_ANALYSIS_TOOLS.contains(&name))
        })
        .map(|tool| tool.name.to_string())
        .collect();
    names.sort();
    names
}

/// The tools the chat offers on this turn: the default set plus every
/// tool in the groups the user enabled, minus the script tools
/// (never offered). Sorted.
pub fn chat_offered_tool_names(
    server: &TiterMcpServer,
    enabled_groups: &HashSet<String>,
) -> Vec<String> {
    let mut offered: HashSet<String> = chat_default_tool_names(server).into_iter().collect();
    for id in enabled_groups {
        for tool in chat_group_tools(id) {
            offered.insert(tool.to_string());
        }
    }
    offered.retain(|name| !CHAT_NEVER_OFFERED.contains(&name.as_str()));
    let mut names: Vec<String> = offered.into_iter().collect();
    names.sort();
    names
}

/// Convert the offered MCP tools to genai `Tool`s for the request: name,
/// description, and the input schema straight from the router — never a
/// hand-maintained copy. Gemini is the one exception to "straight from
/// the router": its stricter function schema rejects full-JSON-Schema
/// keywords the schemars output carries, so its schemas pass through
/// `sanitize_schema_for_gemini` (seq 735). Every other provider gets
/// the raw schema.
pub fn chat_tools_for_request(
    server: &TiterMcpServer,
    enabled_groups: &HashSet<String>,
    provider: AiProvider,
) -> Vec<GenaiTool> {
    let offered: HashSet<String> = chat_offered_tool_names(server, enabled_groups).into_iter().collect();
    server
        .tool_router()
        .list_all()
        .into_iter()
        .filter(|tool| offered.contains(tool.name.as_ref()))
        .map(|tool| {
            let mut genai_tool = GenaiTool::new(tool.name.to_string());
            genai_tool.description = tool.description.map(|d| d.to_string());
            let schema = serde_json::Value::Object((*tool.input_schema).clone());
            genai_tool.schema = Some(if provider == AiProvider::Gemini {
                sanitize_schema_for_gemini(&schema)
            } else {
                schema
            });
            genai_tool
        })
        .collect()
}

/// The tiers of the offered tools, by name — the loop's tier check.
pub fn chat_tool_tiers(server: &TiterMcpServer) -> HashMap<String, ChatToolTier> {
    server
        .tool_router()
        .list_all()
        .into_iter()
        .map(|tool| (tool.name.to_string(), tier_for(tool.name.as_ref(), tool.annotations.as_ref())))
        .collect()
}

fn arg_str<'a>(args: &'a serde_json::Value, key: &str) -> Option<&'a str> {
    args.get(key).and_then(|v| v.as_str())
}

/// A plain-language summary of a tool call plus its key arguments —
///
/// what the activity row and the confirmation dialog show, never the
/// raw JSON blob. Unknown tools fall back to their name plus the first
/// string argument.
pub fn summarize_tool_call(name: &str, args: &serde_json::Value) -> (String, String) {
    // A preference set is approved on its value, and the value is
    // often not a string (a boolean, the P-value digit count), so the
    // generic string-only key args would hide exactly what the user
    // is confirming: name it as `key=<json value>` (sweep161).
    // Sweep 162: key args are model-supplied and pre-validation, and
    // they render verbatim in the confirmation row (and its sr-only
    // alert) — bound them like the result summaries below. Valid
    // preference key=value pairs and ordinary ids are far under 120.
    let key_args = if name == "titer_set_preference" {
        match (arg_str(args, "key"), args.get("value")) {
            (Some(key), Some(value)) => format!("{key}={value}"),
            _ => String::new(),
        }
    } else {
        args.as_object()
            .map(|obj| {
                obj.iter()
                    .filter(|(k, _)| *k != "project_id")
                    .filter_map(|(_, v)| v.as_str())
                    .take(2)
                    .collect::<Vec<_>>()
                    .join(", ")
            })
            .unwrap_or_default()
    };
    let key_args = truncate_str(&key_args, 120);
    let summary = match name {
        "titer_list_projects" => "List projects".to_string(),
        "titer_list_tables" => "List tables".to_string(),
        "titer_list_tabs" => "List tabs".to_string(),
        // Close tab is Tier 4 and its `save` mode writes the project
        // file, so the confirmation label names that effect plainly
        // instead of the generic "close tab (id, save)" fallback: the
        // user approves the save (or the discard), not just a close.
        "titer_close_tab" => {
            let tab = arg_str(args, "tab_id").unwrap_or("");
            match arg_str(args, "save") {
                Some("save") => format!("Save the project and close tab {tab}"),
                Some("discard") => {
                    format!("Close tab {tab} and discard unsaved changes")
                }
                _ => format!("Close tab {tab}"),
            }
        }
        "titer_list_jobs" => "List jobs".to_string(),
        "titer_list_backups" => "List backups".to_string(),
        "titer_list_ai_providers" => "List AI providers".to_string(),
        "titer_list_templates" => "List templates".to_string(),
        "titer_list_gallery" => "List gallery".to_string(),
        "titer_list_saved_scripts" => "List saved scripts".to_string(),
        "titer_read_provenance" => "Read provenance manifest".to_string(),
        "titer_diff_project" => {
            format!("Diff against {}", arg_str(args, "path").unwrap_or("another project file"))
        }
        "titer_apply_selective_merge" => {
            format!("Apply selective merge from {}", arg_str(args, "path").unwrap_or("another project file"))
        }
        "titer_export_ro_crate" => {
            format!("Export RO-Crate archive {}", arg_str(args, "path").unwrap_or(""))
        }
        "titer_set_feedback_sharing" => {
            if args.get("sharing").and_then(|v| v.as_bool()) == Some(true) {
                "Turn feedback sharing on".to_string()
            } else {
                "Turn feedback sharing off".to_string()
            }
        }
        "titer_save_as_template" => format!(
            "Save as {} {}",
            arg_str(args, "kind").unwrap_or("template"),
            arg_str(args, "path").unwrap_or("")
        ),
        "titer_manage_template_folders" => format!(
            "{} template folder {}",
            if arg_str(args, "action") == Some("remove") { "Remove" } else { "Add" },
            arg_str(args, "path").unwrap_or("")
        ),
        "titer_duplicate_gallery_graphs" => "Duplicate gallery graphs".to_string(),
        "titer_list_layouts" => "List layouts".to_string(),
        "titer_list_table_folders" => "List table folders".to_string(),
        "titer_list_plugin_analyses" => "List plugin analyses".to_string(),
        "titer_list_flow_gates" => "List flow gates".to_string(),
        "titer_read_table_summary" => {
            format!("Read {} summary", arg_str(args, "table_id").unwrap_or("table"))
        }
        "titer_read_results" => {
            format!("Read {} results", arg_str(args, "analysis_id").unwrap_or("analysis"))
        }
        "titer_read_graph" => format!("Read {} graph", arg_str(args, "graph_id").unwrap_or("graph")),
        "titer_read_figure" => format!("Read figure {}", arg_str(args, "figure_id").unwrap_or("")),
        "titer_read_info_sheet" => {
            format!("Read info sheet {}", arg_str(args, "info_sheet_id").unwrap_or(""))
        }
        "titer_read_floating_notes" => {
            match arg_str(args, "node_id") {
                Some(id) => format!("Read floating notes on {id}"),
                None => "Read all floating notes".to_string(),
            }
        }
        "titer_add_floating_note" => {
            format!("Add floating note on {}", arg_str(args, "node_id").unwrap_or("sheet"))
        }
        "titer_update_floating_note" => {
            format!("Update floating note {}", arg_str(args, "note_id").unwrap_or(""))
        }
        "titer_delete_floating_note" => {
            format!("Delete floating note {}", arg_str(args, "note_id").unwrap_or(""))
        }
        "titer_read_job" => format!("Check job {}", arg_str(args, "job_id").unwrap_or("")),
        "titer_read_activity" => "Read the activity log".to_string(),
        "titer_read_error_log" => "Read the error log".to_string(),
        "titer_project_summary" => "Summarise the project".to_string(),
        "titer_search" => format!("Search for “{}”", arg_str(args, "query").unwrap_or("")),
        "titer_get_analysis_params" => {
            format!("Look up {} params", arg_str(args, "analysis_type").unwrap_or("analysis"))
        }
        "titer_sample_size_power" => {
            format!("Compute sample size / power ({})", arg_str(args, "test").unwrap_or("test"))
        }
        "titer_run_workbench_calculator" => {
            format!("Run workbench calculator ({})", arg_str(args, "tool_id").unwrap_or("list"))
        }
        "titer_recommend_tests" => {
            format!("Recommend tests ({})", arg_str(args, "goal").unwrap_or("goal"))
        }
        "titer_run_analysis" => format!(
            "Run {} on {}",
            arg_str(args, "analysis_type").unwrap_or("analysis").replace('-', " "),
            arg_str(args, "table_id").unwrap_or("table")
        ),
        "titer_rerun_analysis" => {
            format!("Re-run analysis {}", arg_str(args, "analysis_id").unwrap_or("analysis"))
        }
        "titer_run_plugin_analysis" => format!(
            "Run plugin analysis {} on {}",
            arg_str(args, "analysis_id").unwrap_or("analysis"),
            arg_str(args, "table_id").unwrap_or("table")
        ),
        // The graph type rides the label (PR #95 review): this summary
        // is also the confirmation row, so two graph types on the same
        // table must be distinguishable before the user approves one.
        "titer_build_graph" => match arg_str(args, "graph_type") {
            Some(graph_type) => format!(
                "Build {graph_type} graph on {}",
                arg_str(args, "table_id").unwrap_or("table")
            ),
            None => format!("Build graph on {}", arg_str(args, "table_id").unwrap_or("table")),
        },
        // Alias of titer_build_graph (seq 763): same plain label shape.
        "titer_create_graph" => match arg_str(args, "graph_type") {
            Some(graph_type) => format!(
                "Create {graph_type} graph on {}",
                arg_str(args, "table_id").unwrap_or("table")
            ),
            None => format!("Create graph on {}", arg_str(args, "table_id").unwrap_or("table")),
        },
        // The key=value rides the label (sweep161): the confirmation
        // row must distinguish pValueDigits=3 from graphAlerts=false.
        "titer_set_preference" => {
            if key_args.is_empty() {
                "Set preference".to_string()
            } else {
                format!("Set preference {key_args}")
            }
        }
        "titer_cloud_status" => "Check cloud status".to_string(),
        "titer_cloud_list" => "List cloud files".to_string(),
        "titer_cloud_metadata" => "Read cloud file details".to_string(),
        "titer_cloud_revisions" => "List cloud file revisions".to_string(),
        _ => {
            let display = name.strip_prefix("titer_").unwrap_or(name).replace('_', " ");
            if key_args.is_empty() { display } else { format!("{display} ({key_args})") }
        }
    };
    // Sweep 162: the summary embeds model-supplied strings too
    // (search query, ids, the preference key=value above).
    (truncate_str(&summary, 120), key_args)
}

/// The partial-outcome part of a JSON-object result, if it carries
/// one: a top-level `error`, non-empty `warnings`, or `sent: false`
/// (feedback saved locally but not delivered — sharing off, or the
/// POST failed). These must reach the row summary instead of being
/// flattened to "Done" (PR #95 review); the raw JSON still rides the
/// expandable detail.
fn object_attention_summary(value: &serde_json::Value) -> Option<String> {
    let error = value
        .get("error")
        .and_then(|v| {
            v.as_str()
                .or_else(|| v.get("message").and_then(|m| m.as_str()))
        })
        .map(str::trim)
        .filter(|e| !e.is_empty());
    let mut parts: Vec<String> = Vec::new();
    if value.get("sent").and_then(|v| v.as_bool()) == Some(false) {
        match error {
            Some(error) => parts.push(format!("Not sent — {error}")),
            None if value.get("sharing").and_then(|v| v.as_str()) == Some("disabled") => {
                parts.push("Saved locally, not sent (sharing off)".to_string())
            }
            None => parts.push("Not sent".to_string()),
        }
    } else if let Some(error) = error {
        parts.push(format!("Error: {error}"));
    }
    let warnings: Vec<&str> = match value.get("warnings") {
        Some(serde_json::Value::Array(items)) => items
            .iter()
            .filter_map(|w| w.as_str())
            .map(str::trim)
            .filter(|w| !w.is_empty())
            .collect(),
        Some(serde_json::Value::String(warning)) if !warning.trim().is_empty() => {
            vec![warning.trim()]
        }
        _ => Vec::new(),
    };
    if let Some(first) = warnings.first() {
        let label = if warnings.len() == 1 { "Warning" } else { "Warnings" };
        let more = if warnings.len() > 1 {
            format!(" (+{} more)", warnings.len() - 1)
        } else {
            String::new()
        };
        parts.push(format!("{label}: {first}{more}"));
    }
    if parts.is_empty() {
        None
    } else {
        Some(truncate_str(&parts.join(" · "), 200))
    }
}

/// The one-line outcome an activity row resolves to. A failed call shows
/// the error; a table summary shows its shape; a queued analysis shows
/// its job; anything else shows the first line of the result. A
/// partial outcome (error / warnings / not sent) is appended to — or
/// replaces — the plain outcome, never flattened to "Done".
pub fn summarize_tool_result(name: &str, ok: bool, text: &str) -> String {
    let first_line = text.lines().next().unwrap_or("").trim();
    if !ok {
        let error = if first_line.is_empty() { "failed" } else { first_line };
        return truncate_str(&format!("Failed: {error}"), 120);
    }
    if let Ok(value) = serde_json::from_str::<serde_json::Value>(text) {
        let attention = if value.is_object() {
            object_attention_summary(&value)
        } else {
            None
        };
        let base = if name == "titer_read_table_summary" {
            let rows = value.get("rows").and_then(|v| v.as_u64());
            let cols = value.get("columns").and_then(|v| v.as_array()).map(|a| a.len());
            match (rows, cols) {
                (Some(rows), Some(cols)) => Some(format!("{rows} rows × {cols} columns")),
                _ => None,
            }
        } else {
            None
        }
        .or_else(|| {
            value.get("job_id").and_then(|v| v.as_str()).map(|job_id| {
                let status = value.get("status").and_then(|v| v.as_str()).unwrap_or("queued");
                format!("{status} — {job_id}")
            })
        })
        .or_else(|| value.as_array().map(|items| format!("{} items", items.len())))
        .or_else(|| {
            value
                .get("count")
                .and_then(|v| v.as_u64())
                .map(|count| format!("{count} items"))
        })
        // A JSON object with no plain outcome above: the row says
        // "Done" and the raw JSON rides the expandable detail instead
        // of leaking into the activity row (seq 763).
        .or_else(|| value.is_object().then(|| "Done".to_string()));
        if let Some(base) = base {
            return match attention {
                Some(attention) if base == "Done" => attention,
                Some(attention) => truncate_str(&format!("{base} · {attention}"), 200),
                None => base,
            };
        }
    }
    if first_line.is_empty() { "Done".to_string() } else { truncate_str(first_line, 120) }
}

fn truncate_str(text: &str, max_chars: usize) -> String {
    if text.chars().count() <= max_chars {
        text.to_string()
    } else {
        let truncated: String = text.chars().take(max_chars).collect();
        format!("{truncated}…")
    }
}

/// Truncate a tool result before it is fed back to the model, with a
/// note that it was truncated — including how large the full result
/// was and how to ask narrower, so the model does not treat the cut
/// text as the whole answer (stress/ai-mcp-scale).
pub fn truncate_tool_result(text: &str) -> String {
    let total = text.chars().count();
    if total <= CHAT_TOOL_RESULT_TRUNCATE_CHARS {
        text.to_string()
    } else if let Some(structured) = truncate_table_page(text) {
        structured
    } else {
        let truncated: String = text.chars().take(CHAT_TOOL_RESULT_TRUNCATE_CHARS).collect();
        format!(
            "{truncated}\n[…truncated to {CHAT_TOOL_RESULT_TRUNCATE_CHARS} characters; the full result was {total} characters. Ask for a narrower read — specific stats, search, or fewer rows — instead of the whole payload.]"
        )
    }
}

/// Structured cut for a `titer_read_table` page (Low #170): a wide
/// table's column summaries can exceed the chat cap before `values`
/// even starts, so the plain head-cut removed the values for EVERY
/// offset and the chat paging entry point could never retrieve them.
/// When the payload is a table read carrying a values page, shrink the
/// column summaries to their names, trim the page's rows from the end,
/// and recompute the paging metadata (`rows_returned`, `next_offset`,
/// `truncated`, the note) so the result is still valid JSON within the
/// cap and the next page stays reachable by offset. Returns `None` for
/// anything that is not such a payload (the plain cut applies).
fn truncate_table_page(text: &str) -> Option<String> {
    let mut value: serde_json::Value = serde_json::from_str(text).ok()?;
    let serialize = |v: &serde_json::Value| serde_json::to_string(v).unwrap_or_default();
    let (shown, offset, rows_total, prior_note, mut columns_reduced) = {
        let obj = value.as_object_mut()?;
        let values = obj.get_mut("values")?;
        let rows = values.get_mut("rows")?.as_array_mut()?;
        let shown = rows.len();
        if shown == 0 {
            return None;
        }
        let offset = values.get("offset").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
        let rows_total = values
            .get("rows_total")
            .and_then(|v| v.as_u64())
            .map(|n| n as usize)
            .unwrap_or(offset + shown);
        let prior_note = values
            .get("truncation_note")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let mut reduced = false;
        if let Some(cols) = obj.get_mut("columns").and_then(|c| c.as_array_mut()) {
            for col in cols.iter_mut() {
                if let Some(map) = col.as_object_mut() {
                    let before = map.len();
                    map.retain(|k, _| k == "name");
                    reduced |= map.len() < before;
                }
            }
        }
        (shown, offset, rows_total, prior_note, reduced)
    };
    let _ = &mut columns_reduced;
    fn path(v: &mut serde_json::Value) -> Option<&mut Vec<serde_json::Value>> {
        let obj = v.as_object_mut()?;
        obj.get_mut("values")?.get_mut("rows")?.as_array_mut()
    }
    // Sweep 131 Low #10: choose how many rows fit from per-row
    // serialized lengths measured ONCE (prefix sums), instead of
    // re-serializing the whole payload after every pop — quadratic
    // on a page of many rows. The envelope is measured with the rows
    // taken out; a reserve covers the paging metadata/note the final
    // loop below inserts (that loop then pops at most a row or two).
    {
        let rows = path(&mut value).map(std::mem::take).unwrap_or_default();
        let envelope_chars = serialize(&value).chars().count();
        let row_chars: Vec<usize> = rows
            .iter()
            .map(|row| serialize(row).chars().count() + 1) // + comma
            .collect();
        const METADATA_RESERVE: usize = 1024;
        let budget = CHAT_TOOL_RESULT_TRUNCATE_CHARS.saturating_sub(envelope_chars).saturating_sub(METADATA_RESERVE);
        let mut kept = 0usize;
        let mut used = 0usize;
        while kept < rows.len() && used + row_chars[kept] <= budget {
            used += row_chars[kept];
            kept += 1;
        }
        // Keep at least one row when one was shown: the gigantic-row
        // cell cut below shrinks it, and the final loop can still
        // drop it if even that does not fit.
        let kept = kept.max(1).min(rows.len());
        if let Some(slot) = path(&mut value) {
            *slot = rows.into_iter().take(kept).collect();
        }
    }
    // One gigantic row: cut its cell strings pass by pass.
    for max in [500usize, 200, 50] {
        if serialize(&value).chars().count() <= CHAT_TOOL_RESULT_TRUNCATE_CHARS {
            break;
        }
        if let Some(rows) = path(&mut value) {
            if let Some(cells) = rows
                .first_mut()
                .and_then(|r| r.get_mut("cells"))
                .and_then(|c| c.as_array_mut())
            {
                for cell in cells.iter_mut() {
                    if let serde_json::Value::String(s) = cell {
                        if s.chars().count() > max {
                            let cut: String = s.chars().take(max).collect();
                            *s = format!("{cut}…[truncated]");
                        }
                    }
                }
            }
        }
    }
    if serialize(&value).chars().count() > CHAT_TOOL_RESULT_TRUNCATE_CHARS {
        // Last resort within the structured contract: keep the page
        // metadata and say the row itself did not fit (offset unchanged,
        // so a narrower read can still be asked for).
        if let Some(rows) = path(&mut value) {
            rows.clear();
        }
    }
    // Apply the page metadata, then measure the COMPLETED payload:
    // the note itself can push a nearly-fitting page over the cap
    // (CR on #229), so rows keep dropping — metadata recomputed each
    // pass — until the final JSON fits or no rows remain. The counts
    // are recomputed from the retained rows (`cells_returned` counts
    // every emitted cell, as the producer does), never carried stale.
    loop {
        let kept = path(&mut value).map(|r| r.len()).unwrap_or(0);
        let cells_kept = path(&mut value)
            .map(|rows| {
                rows.iter()
                    .map(|row| {
                        row.get("cells")
                            .and_then(|c| c.as_array())
                            .map(|a| a.len())
                            .unwrap_or(0)
                    })
                    .sum::<usize>()
            })
            .unwrap_or(0);
        {
            let obj = value.as_object_mut()?;
            let values = obj.get_mut("values")?;
            if let Some(map) = values.as_object_mut() {
                map.insert("rows_returned".to_string(), serde_json::json!(kept));
                map.insert("cells_returned".to_string(), serde_json::json!(cells_kept));
                let mut note = String::new();
                if columns_reduced {
                    note.push_str("Chat cut: column summaries are reduced to names only (ask for include_values=false for the full summaries). ");
                }
                if kept == 0 {
                    // Sweep 131 Low #10: no row fit at all. Emitting
                    // next_offset == offset here sent the caller back
                    // to the same page forever; say the row itself is
                    // too wide for the chat cap instead, with no
                    // next_offset to loop on.
                    map.insert("truncated".to_string(), serde_json::Value::Bool(true));
                    map.remove("next_offset");
                    note.push_str(
                        "No row fits within the chat size limit at this offset; the row itself is too wide. Ask for specific columns or stats instead of the values page.",
                    );
                } else if offset + kept < rows_total {
                    map.insert("truncated".to_string(), serde_json::Value::Bool(true));
                    map.insert("next_offset".to_string(), serde_json::json!(offset + kept));
                    note.push_str(&format!(
                        "Showing rows {offset}..{} of {rows_total}. Call again with offset={} for the next rows.",
                        offset + kept,
                        offset + kept
                    ));
                } else if kept < shown {
                    map.insert("truncated".to_string(), serde_json::Value::Bool(true));
                    map.remove("next_offset");
                    note.push_str("Every row is shown, but the values page was trimmed to fit the chat size limit.");
                }
                if !prior_note.is_empty() {
                    note = format!("{prior_note} {note}");
                }
                if !note.is_empty() {
                    map.insert(
                        "truncation_note".to_string(),
                        serde_json::Value::String(note.trim().to_string()),
                    );
                }
            }
        }
        let out = serialize(&value);
        if out.chars().count() <= CHAT_TOOL_RESULT_TRUNCATE_CHARS {
            return Some(out);
        }
        match path(&mut value) {
            Some(rows) if !rows.is_empty() => {
                rows.pop();
            }
            _ => return None,
        }
    }
}

/// Identity of a tool call within one round, for duplicate collapse
/// (seq 691): the tool name plus its arguments with object keys sorted
/// recursively, so two emissions of the same call key alike even if a
/// provider serialises the argument object in a different key order.
/// Distinct call ids with identical name + arguments are one logical
/// call — the Dec 10 proof emitted `titer_send_feedback` five times
/// and each copy asked (and timed out) separately.
pub fn tool_call_dedupe_key(name: &str, args: &serde_json::Value) -> String {
    fn canonical(value: &serde_json::Value, out: &mut String) {
        match value {
            serde_json::Value::Object(map) => {
                let mut keys: Vec<&String> = map.keys().collect();
                keys.sort();
                out.push('{');
                for (i, key) in keys.iter().enumerate() {
                    if i > 0 {
                        out.push(',');
                    }
                    out.push_str(&serde_json::to_string(key).unwrap_or_default());
                    out.push(':');
                    canonical(&map[*key], out);
                }
                out.push('}');
            }
            serde_json::Value::Array(items) => {
                out.push('[');
                for (i, item) in items.iter().enumerate() {
                    if i > 0 {
                        out.push(',');
                    }
                    canonical(item, out);
                }
                out.push(']');
            }
            other => out.push_str(&other.to_string()),
        }
    }
    // The build/create graph alias is one operation (seq 763): a
    // consecutive repeat under the other name collapses to the first
    // outcome — including a decline — instead of asking again or
    // enqueueing a second graph. Only the key canonicalises; dispatch
    // and the activity log keep the name actually called.
    let canonical_name = if name == "titer_create_graph" { "titer_build_graph" } else { name };
    let mut key = String::with_capacity(canonical_name.len() + 64);
    key.push_str(canonical_name);
    key.push('\u{0}');
    canonical(args, &mut key);
    key
}

/// The text of a tool result: its text blocks joined, falling back to
/// the structured content when a tool returns no text.
fn tool_result_text(result: &rmcp::model::CallToolResult) -> String {
    let mut texts: Vec<String> = Vec::new();
    for block in &result.content {
        if let ContentBlock::Text(text) = block {
            texts.push(text.text.clone());
        }
    }
    if !texts.is_empty() {
        return texts.join("\n");
    }
    if let Some(structured) = &result.structured_content {
        return serde_json::to_string(structured).unwrap_or_else(|_| "[no text result]".to_string());
    }
    "[no text result]".to_string()
}

/// In-process MCP dispatch for one chat turn: the `TiterMcpServer` run
/// over a duplex transport, so `ToolRouter::call` gets the `Peer` its
/// `RequestContext` needs — the spike's answer to the design's
/// implementation risk. One runner per turn; shut it down at the end.
pub struct ChatToolRunner {
    running: RunningService<RoleServer, TiterMcpServer>,
    /// The duplex half that keeps the in-memory service alive for the
    /// turn. Never read from; dropping it ends the service.
    _peer_io: tokio::io::DuplexStream,
    next_request_id: u64,
}

impl ChatToolRunner {
    pub fn new(state: McpState) -> Self {
        let (transport, peer_io) = tokio::io::duplex(4096);
        let running = rmcp::service::serve_directly::<RoleServer, _, _, _, _>(
            TiterMcpServer::new(state),
            transport,
            None,
        );
        Self { running, _peer_io: peer_io, next_request_id: 1 }
    }

    /// Dispatch one tool call and return (ok, result text). The call is
    /// pinned to the chat window's project: `project_id` is always the
    /// window label, so a tool never acts on a different open project.
    /// Non-object arguments (a non-conforming model emission — every
    /// tool schema declares type object) are replaced by the pin alone
    /// rather than dispatched with no arguments, which would resolve
    /// to the most recently published project instead of this window's.
    /// A tool-level error comes back as ok=false with the error text —
    /// a tool error never fails the whole reply.
    pub async fn call(&mut self, name: &str, args: serde_json::Value, window_label: &str) -> (bool, String) {
        let mut args = args;
        if let Some(obj) = args.as_object_mut() {
            obj.insert("project_id".to_string(), serde_json::Value::String(window_label.to_string()));
        } else {
            args = serde_json::json!({ "project_id": window_label });
        }
        let arguments = args.as_object().cloned();
        let id = self.next_request_id;
        self.next_request_id += 1;
        let server = self.running.service();
        let context = RequestContext::new(NumberOrString::Number(id as i64), self.running.peer().clone());
        let mut request = CallToolRequestParams::new(name.to_string());
        if let Some(arguments) = arguments {
            request = request.with_arguments(arguments);
        }
        match server.tool_router().call(ToolCallContext::new(server, request, context)).await {
            Ok(CallToolResponse::Complete(result)) => {
                (result.is_error != Some(true), tool_result_text(&result))
            }
            Ok(_) => (false, "The tool returned an incomplete result.".to_string()),
            Err(err) => (false, err.to_string()),
        }
    }

    /// Stop the in-memory service. Best-effort: dropping the runner ends
    /// it anyway when the duplex closes.
    pub async fn shutdown(self) {
        let _ = self.running.cancel().await;
    }
}

// ── Per-call confirmation ──────────────────────────────────────────────

/// Pending gated-call decisions, keyed by (request_id, tool_call_id).
/// The backend inserts a sender when it asks, the frontend answers via
/// `ai_chat_tool_confirm`, and a Drop guard below removes the entry
/// when the wait ends any other way (timeout, Stop, task dropped).
type PendingConfirmations = Mutex<HashMap<(String, String), oneshot::Sender<bool>>>;

fn tool_confirmations() -> &'static PendingConfirmations {
    static CONFIRMATIONS: OnceLock<PendingConfirmations> = OnceLock::new();
    CONFIRMATIONS.get_or_init(Default::default)
}

struct ConfirmGuard {
    key: (String, String),
}

impl Drop for ConfirmGuard {
    fn drop(&mut self) {
        if let Ok(mut confirmations) = tool_confirmations().lock() {
            confirmations.remove(&self.key);
        }
    }
}

/// How a gated call's confirmation wait ended (seq 691). Only
/// `Declined` is the user saying no: a timeout means nobody answered
/// and Stop means the reply was abandoned, and the model must be told
/// which — collapsing all three into "declined" made it report "you
/// declined to share" after a call the user had approved once and
/// never saw again.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ToolConfirmOutcome {
    Approved,
    Declined,
    TimedOut,
    Stopped,
}

/// Ask the frontend for a gated call's decision and wait for it.
pub async fn wait_for_tool_confirm(
    request_id: &str,
    tool_call_id: &str,
    cancel: &CancellationToken,
) -> ToolConfirmOutcome {
    wait_for_tool_confirm_with_timeout(
        request_id,
        tool_call_id,
        cancel,
        Duration::from_secs(CHAT_TOOL_CONFIRM_TIMEOUT_SECS),
    )
    .await
}

async fn wait_for_tool_confirm_with_timeout(
    request_id: &str,
    tool_call_id: &str,
    cancel: &CancellationToken,
    timeout: Duration,
) -> ToolConfirmOutcome {
    let (tx, rx) = oneshot::channel();
    let key = (request_id.to_string(), tool_call_id.to_string());
    if let Ok(mut confirmations) = tool_confirmations().lock() {
        confirmations.insert(key.clone(), tx);
    }
    // The guard removes the entry on every exit path — including the
    // task being dropped by Stop — so a late answer never resolves a
    // dead wait.
    let _guard = ConfirmGuard { key };
    tokio::select! {
        biased;
        _ = cancel.cancelled() => ToolConfirmOutcome::Stopped,
        result = tokio::time::timeout(timeout, rx) => {
            match result {
                Ok(Ok(true)) => ToolConfirmOutcome::Approved,
                // An explicit Cancel, or the sender dropped without an
                // answer: the wait was answered "no" either way.
                Ok(_) => ToolConfirmOutcome::Declined,
                Err(_) => ToolConfirmOutcome::TimedOut,
            }
        }
    }
}

/// Answer a pending gated call: true runs it, false declines it. A
/// decision for a wait that already ended (timeout, Stop) is a no-op.
pub fn resolve_tool_confirm(request_id: &str, tool_call_id: &str, approved: bool) {
    if let Ok(mut confirmations) = tool_confirmations().lock() {
        if let Some(tx) = confirmations.remove(&(request_id.to_string(), tool_call_id.to_string())) {
            let _ = tx.send(approved);
        }
    }
}

/// Whether a gated call is still waiting for its decision (test hook:
/// a confirm that arrives after the wait ended must be a no-op, and a
/// wait that was answered must not linger).
#[cfg(test)]
fn pending_confirmations() -> usize {
    tool_confirmations().lock().map(|c| c.len()).unwrap_or(0)
}

// ── Chat tool settings (Tier 3/4 enablement) ───────────────────────────

/// The one-time migrations of a pre-version-3 record. A
/// version-2 record holding exactly the version-2 defaults gains
/// `settings` (sweep 163); any other version-2 record is custom
/// and preserved. A pre-version-2 record (Dec 14 2026,
/// Smit-approved) holding exactly the groups a fresh install used
/// to start with gains the in-app creation/editing groups
/// (`CHAT_MIGRATION_GROUPS`, flow gating only: the flow file
/// tools stay opt-in under `flow_files`), so an existing user who
/// once visited Settings gets the same tools a fresh install now
/// starts with. An explicit custom record is preserved as written
/// — empty included, and no group is merged into it — with one
/// exception that preserves rather than widens: a pre-version-2
/// custom record with `flow` on meant the whole shared flow
/// group, file tools included, so it gains `flow_files` to keep
/// exactly the tools it already offered under the chat split.
fn migrate_chat_tool_groups(groups: HashSet<String>, version: Option<u64>) -> HashSet<String> {
    if version == Some(2) {
        let v2_default: HashSet<String> =
            CHAT_V2_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect();
        if groups == v2_default {
            let mut migrated = groups;
            migrated.insert("settings".to_string());
            return migrated;
        }
        return groups;
    }
    let old_default: HashSet<String> =
        CHAT_OLD_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect();
    if groups == old_default {
        let mut migrated = groups;
        migrated.extend(CHAT_MIGRATION_GROUPS.iter().map(|g| g.to_string()));
        migrated
    } else if groups.contains("flow") && !groups.contains(CHAT_FLOW_FILES_GROUP) {
        let mut migrated = groups;
        migrated.insert(CHAT_FLOW_FILES_GROUP.to_string());
        migrated
    } else {
        groups
    }
}

/// Serialises every chat-tools record read-modify-write in this
/// process: the migration inside `read_chat_tool_groups` and the
/// Settings save in `set_chat_tool_groups` hold it, so a first chat
/// load migrating an unversioned record can never overwrite a
/// Settings opt-out saved at the same moment (and vice versa).
static CHAT_TOOLS_LOCK: Mutex<()> = Mutex::new(());

fn chat_tools_guard() -> std::sync::MutexGuard<'static, ()> {
    // A poisoned lock only means some holder panicked; the record on
    // disk is still the authority, so keep going rather than wedging
    // every later chat turn and Settings read.
    CHAT_TOOLS_LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

/// Cross-process companion to `CHAT_TOOLS_LOCK`: a lockfile beside
/// the record, created with `create_new` (atomic on the filesystems
/// the app profile lives on), held across the migration's
/// recheck-and-write and across a Settings save, so a second app
/// instance on the same profile cannot swap the record between the
/// recheck and the write and have its opt-out overwritten by the
/// migrated defaults (Low #104). Best-effort by design: if the lock
/// cannot be taken within the wait — contention past any plausible
/// critical section, or a stale lockfile from a crashed instance
/// younger than the stale bound — the caller proceeds unlocked
/// (exactly today's recheck-loop behaviour) rather than wedging
/// every chat read; a lockfile older than the stale bound is stolen
/// (removed and re-created), since no live holder keeps one that
/// long. The critical section is a few small file reads/writes, so
/// the bounds are generous.
struct ChatToolsFileLock {
    path: std::path::PathBuf,
    held: bool,
    /// Ownership token written into the lockfile on create (sweep
    /// 132): `Drop` claims the file by rename and removes it only
    /// while the claimed copy still carries this token (sweep 133),
    /// so a holder stolen from after the stale bound cannot delete
    /// the stealer's fresh lockfile and admit a third holder.
    /// Empty when unheld.
    token: String,
}

const CHAT_TOOLS_FILE_LOCK_WAIT: Duration = Duration::from_millis(500);
const CHAT_TOOLS_FILE_LOCK_STALE: Duration = Duration::from_secs(10);

/// A token no other holder mints: pid + a process counter + the
/// wall-clock nanosecond. Uniqueness is all that matters — it is
/// compared, never parsed.
fn chat_tools_lock_token() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!(
        "{}-{}-{}",
        std::process::id(),
        COUNTER.fetch_add(1, Ordering::Relaxed),
        nanos
    )
}

fn chat_tools_lock_is_stale(path: &Path, stale_after: Duration) -> bool {
    std::fs::metadata(path)
        .and_then(|m| m.modified())
        .map(|modified| modified.elapsed().is_ok_and(|age| age > stale_after))
        .unwrap_or(false)
}

fn acquire_chat_tools_file_lock(dir: &Path, max_wait: Duration) -> ChatToolsFileLock {
    acquire_chat_tools_file_lock_with_stale(dir, max_wait, CHAT_TOOLS_FILE_LOCK_STALE)
}

/// The claim name a lockfile is renamed to while its ownership is
/// checked (steal / release): unique per attempt via the attempter's
/// token, beside the lockfile so the rename stays on one filesystem.
fn chat_tools_lock_claim_path(path: &Path, kind: &str, token: &str) -> std::path::PathBuf {
    let mut claim = path.as_os_str().to_owned();
    claim.push(format!(".{kind}-{token}"));
    std::path::PathBuf::from(claim)
}

/// Remove a claim file, retrying briefly (a just-renamed file can be
/// momentarily busy on Windows). Every claim path ends here or in
/// `restore_chat_tools_lock_claim`, so claim files never leak on a
/// completed steal/release (sweep 133).
fn remove_chat_tools_lock_claim(claim: &Path) {
    for attempt in 0..20 {
        match std::fs::remove_file(claim) {
            Ok(()) => return,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return,
            Err(_) if attempt < 19 => std::thread::sleep(Duration::from_millis(5)),
            Err(_) => return,
        }
    }
}

/// Put a claimed lockfile back at `path` without overwriting
/// anything newer, then remove the claim copy (sweep 133). The
/// hard-link fails while the path is taken — a third holder may
/// have created its lockfile in the gap between our claim-by-rename
/// and this restore (the steal-restore gap: the old code removed
/// the claim copy anyway, deleting the fresh holder's lockfile
/// from under it and admitting the third holder alongside it).
/// Retry briefly instead: the third holder's critical section is a
/// few small file writes, so it releases and the claimed file goes
/// back before its owner's `Drop` looks for it. The claim copy is
/// removed on every exit — restored, un-restorable, or timed out —
/// so no claim file leaks.
fn restore_chat_tools_lock_claim(claim: &Path, path: &Path) {
    for attempt in 0..100 {
        match std::fs::hard_link(claim, path) {
            Ok(()) => {
                remove_chat_tools_lock_claim(claim);
                return;
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists && attempt < 99 => {
                std::thread::sleep(Duration::from_millis(5));
            }
            Err(_) => break,
        }
    }
    // Hard-link unavailable (or the path stayed taken past the
    // bound): restore by copying through a `create_new` file, which
    // is atomic no-overwrite — the old exists-check-then-rename
    // fallback (sweep 134) could overwrite a third holder that
    // created its lockfile between the check and the rename, the
    // exact gap this restore exists to close. If the path is taken
    // (or the copy fails) the claim copy is removed rather than
    // leaked, and whatever holds the path is left untouched.
    let _ = restore_chat_tools_lock_claim_by_copy(claim, path);
    remove_chat_tools_lock_claim(claim);
}

/// The copy fallback of `restore_chat_tools_lock_claim`, split out
/// so its mtime preservation is unit-testable without forcing a
/// hard-link failure. Returns true when the claim's contents are
/// back at `path`.
///
/// Sweep 135: the copy is a NEW inode, unlike the hard-link — a
/// holder that created the lockfile but has not yet written its
/// token writes into the renamed claim inode, leaving an empty
/// lockfile at `path` no Drop can prove ownership of (waiters
/// proceed unlocked after their bound; the stale bound reclaims
/// it — the documented best-effort). What the copy must not do is
/// also reset the stale clock: the claim's mtime is restored on
/// the new file, so a lock already near/past the stale bound is
/// stealable on its original schedule, not a full bound later.
fn restore_chat_tools_lock_claim_by_copy(claim: &Path, path: &Path) -> bool {
    use std::io::Write as _;
    let Ok(contents) = std::fs::read(claim) else {
        return false;
    };
    let claim_modified = std::fs::metadata(claim).and_then(|m| m.modified()).ok();
    let Ok(mut restored) = std::fs::OpenOptions::new().write(true).create_new(true).open(path)
    else {
        return false;
    };
    if restored.write_all(&contents).is_err() {
        // A failed copy leaves at most a partial-token file at the
        // path; removing it here could delete a replacement
        // holder's lockfile, so the stale bound reclaims it.
        return false;
    }
    if let Some(modified) = claim_modified {
        // Best-effort: the contents are restored either way; a
        // filesystem that refuses the timestamp keeps the fresh
        // mtime and the stale bound still reclaims the lock.
        let _ = restored.set_modified(modified);
    }
    true
}

/// Release the lockfile at `path` if it is still `token`'s, by
/// claiming it first (sweep 133 Low): rename to a unique claim
/// name, verify the token on the CLAIMED copy, then remove it — or
/// restore it untouched when it belongs to someone else. The old
/// read-compare-remove `Drop` had a TOCTOU window between the read
/// and the remove in which a stealer could replace the file and
/// have its fresh lockfile deleted by the stolen-from holder. The
/// rename is atomic, so exactly the file verified is the file
/// removed/restored. `allow_unwritten` is for the create path whose
/// token write just failed: an empty/partial prefix of our token is
/// our own just-created file, not a stealer's.
fn release_chat_tools_lockfile(path: &Path, token: &str, allow_unwritten: bool) {
    if token.is_empty() {
        return;
    }
    let claim = chat_tools_lock_claim_path(path, "release", token);
    if std::fs::rename(path, &claim).is_err() {
        // Already gone (stolen and released, or never created):
        // nothing claimed, no claim file created.
        return;
    }
    let contents = std::fs::read_to_string(&claim).unwrap_or_default();
    let contents = contents.trim();
    // Sweep 134: an EMPTY claimed file is not proof of ownership on
    // the unwritten path — a foreign holder's just-created lockfile
    // (created, token not yet written) is empty too, and deleting it
    // would admit a second holder beside it. Only a non-empty
    // proper prefix of our token reads as our partial write; an
    // empty file is restored and the stale bound reclaims it if it
    // really was ours.
    if contents == token
        || (allow_unwritten && !contents.is_empty() && token.starts_with(contents))
    {
        remove_chat_tools_lock_claim(&claim);
    } else {
        restore_chat_tools_lock_claim(&claim, path);
    }
}

fn acquire_chat_tools_file_lock_with_stale(
    dir: &Path,
    max_wait: Duration,
    stale_after: Duration,
) -> ChatToolsFileLock {
    use std::io::Write as _;
    let path = dir.join(format!("{CHAT_TOOLS_FILE}.lock"));
    let token = chat_tools_lock_token();
    let deadline = std::time::Instant::now() + max_wait;
    // Steals are bounded as well as waited (sweep 132): a stale
    // lockfile that cannot be claimed must not spin the loop at
    // 100% CPU holding `CHAT_TOOLS_LOCK` — the documented contract
    // is to proceed unlocked rather than wedge.
    let mut steals = 0u32;
    loop {
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                if file.write_all(token.as_bytes()).is_err() {
                    // Our own just-created file: remove it rather
                    // than leave a tokenless lockfile no Drop can
                    // prove ownership of, and proceed unlocked.
                    // Claim-by-rename (sweep 133), so a stealer's
                    // replacement in the meantime is restored, not
                    // deleted.
                    drop(file);
                    release_chat_tools_lockfile(&path, &token, true);
                    return ChatToolsFileLock { path, held: false, token: String::new() };
                }
                return ChatToolsFileLock { path, held: true, token };
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
                if steals < 3 && chat_tools_lock_is_stale(&path, stale_after) {
                    steals += 1;
                    // Claim the stale file by renaming it to a name
                    // only this attempt uses (sweep 132): the rename
                    // is atomic, so of two waiters judging the lock
                    // stale exactly one claims the file at the path,
                    // and the other's rename fails (or claims a
                    // later file, caught by the age re-check) instead
                    // of blindly deleting the winner's fresh
                    // lockfile. A failed rename (read-only profile
                    // dir, sharing violation) falls through to the
                    // deadline/sleep below — never a spin.
                    let claim = chat_tools_lock_claim_path(&path, "steal", &token);
                    if std::fs::rename(&path, &claim).is_ok() {
                        if chat_tools_lock_is_stale(&claim, stale_after) {
                            remove_chat_tools_lock_claim(&claim);
                        } else {
                            // The file claimed is fresh — it was
                            // re-created after our stale check and
                            // belongs to a live holder. Put it back
                            // (sweep 133: waiting out a third holder
                            // that slipped into the restore gap, and
                            // removing the claim copy either way).
                            restore_chat_tools_lock_claim(&claim, &path);
                        }
                        continue;
                    }
                }
                if std::time::Instant::now() >= deadline {
                    return ChatToolsFileLock { path, held: false, token: String::new() };
                }
                std::thread::sleep(Duration::from_millis(10));
            }
            // Any other failure (missing dir, permissions): proceed
            // unlocked — the record read/write surfaces it as before.
            Err(_) => return ChatToolsFileLock { path, held: false, token: String::new() },
        }
    }
}

impl Drop for ChatToolsFileLock {
    fn drop(&mut self) {
        // Remove only our own lockfile, claimed by rename first
        // (sweep 132 ownership + sweep 133 TOCTOU): if this holder
        // outlived the stale bound and was stolen from, the file at
        // the path is the stealer's and is restored untouched.
        if self.held {
            release_chat_tools_lockfile(&self.path, &self.token, false);
        }
    }
}

/// Parse a persisted record into its enabled groups (unknown ids
/// dropped), whether it still needs a one-time migration, and its
/// numeric version (`None` when absent or not a number — the
/// migration flag tells those apart). `None` for a malformed
/// record or one without a `groups` array.
fn parse_chat_tool_record(text: &str) -> Option<(HashSet<String>, bool, Option<u64>)> {
    let value = serde_json::from_str::<serde_json::Value>(text).ok()?;
    let groups = value.get("groups").and_then(|v| v.as_array())?;
    let groups: HashSet<String> = groups
        .iter()
        .filter_map(|v| v.as_str())
        .filter(|id| is_chat_tool_group(id))
        .map(str::to_string)
        .collect();
    let version = value.get("version").and_then(|v| v.as_u64());
    let needs_migration = match value.get("version") {
        None => true,
        Some(_) => matches!(version, Some(v) if v < CHAT_TOOLS_VERSION),
    };
    Some((groups, needs_migration, version))
}

/// The enabled groups from the persisted record: the `groups` array,
/// with unknown ids dropped. No record yet (fresh install, or no
/// Settings visit) reads as `CHAT_DEFAULT_GROUPS` (seq 719). A
/// pre-version-3 record goes through the one-time migration above
/// and is rewritten stamped with `CHAT_TOOLS_VERSION` (best effort:
/// if the rewrite fails, the migrated groups still apply this turn
/// and the next read migrates again — the merge is a set union, and
/// any Settings write stamps the version, so an opt-out is still
/// respected). A version-3-or-later record is honoured exactly as
/// written, empty included — a user who turned a migrated group
/// back off stays off, and a user who turned every group off stays
/// off. A record whose `version` is present but not a number is
/// honoured as written and never widened or rewritten. A malformed
/// record reads as empty rather than silently widening what the
/// chat may do, and so does a record that exists but cannot be read
/// (sweep 117): only a genuinely missing record is a fresh install,
/// so only `NotFound` earns the defaults — a permission error or
/// invalid UTF-8 over an explicit opt-out must not re-enable the
/// analyses group. The whole read-migrate-write holds
/// `CHAT_TOOLS_LOCK`, and the migration rechecks that the record is
/// still the one it read before stamping it, so a concurrent
/// Settings opt-out is never clobbered.
fn read_chat_tool_groups(dir: &Path) -> HashSet<String> {
    let _guard = chat_tools_guard();
    // Held across the whole read-migrate-write below (Low #104): the
    // in-process guard cannot exclude another app instance, so the
    // recheck loop alone still left the window between the recheck
    // read and the migration write open to a cross-process swap.
    let _file_lock = acquire_chat_tools_file_lock(dir, CHAT_TOOLS_FILE_LOCK_WAIT);
    // Bounded re-read loop for the migration recheck: the lock
    // serialises writers in this process, but another process sharing
    // the profile could still swap the record between our read and
    // the migration write. If it did, honour the newer record
    // (re-applying the rules to it) instead of clobbering it.
    for _ in 0..3 {
        let text = match std::fs::read_to_string(dir.join(CHAT_TOOLS_FILE)) {
            Ok(text) => text,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                return CHAT_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect();
            }
            Err(_) => return HashSet::new(),
        };
        let Some((groups, needs_migration, version)) = parse_chat_tool_record(&text) else {
            return HashSet::new();
        };
        if !needs_migration {
            // Current (or future) version, or an unrecognised
            // version shape: honoured exactly as written.
            return groups;
        }
        // Pre-migration record: migrate once and stamp the version
        // so the merge never runs again over a later opt-out — but
        // only if the record is still the one we read. A failed
        // re-read must not stamp either (sweep 127): a record deleted
        // between the reads stays deleted (fresh-install defaults,
        // as on the first read), and any other read error applies
        // the migrated groups in memory only, leaving the unverified
        // record untouched for the next read to retry.
        let migrated = migrate_chat_tool_groups(groups, version);
        match std::fs::read_to_string(dir.join(CHAT_TOOLS_FILE)) {
            Ok(current) if current == text => {
                let _ = write_chat_tool_groups(dir, &migrated);
                return migrated;
            }
            Ok(_) => continue,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                return CHAT_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect();
            }
            Err(_) => return migrated,
        }
    }
    // The record kept changing under us: honour the latest read
    // (migrating in memory only if it is still pre-version) without
    // stamping it, and let the next read retry the write. A record
    // deleted in the meantime is a fresh install, as above.
    match std::fs::read_to_string(dir.join(CHAT_TOOLS_FILE)) {
        Ok(text) => match parse_chat_tool_record(&text) {
            Some((groups, true, version)) => migrate_chat_tool_groups(groups, version),
            Some((groups, false, _)) => groups,
            None => HashSet::new(),
        },
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            CHAT_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect()
        }
        Err(_) => HashSet::new(),
    }
}

/// Write the record atomically (temp file + rename via
/// `write_private_record`, mode 0600): a failed or interrupted write
/// leaves the previous record intact instead of truncating it, so a
/// migration rewrite that fails can simply be retried on the next
/// read. Callers hold `CHAT_TOOLS_LOCK` (tests excepted).
fn write_chat_tool_groups(dir: &Path, groups: &HashSet<String>) -> Result<(), String> {
    let mut sorted: Vec<&String> = groups.iter().collect();
    sorted.sort();
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let record = serde_json::json!({ "groups": sorted, "ts": ts, "version": CHAT_TOOLS_VERSION });
    let text = serde_json::to_string(&record).map_err(|e| e.to_string())?;
    write_private_record(&dir.join(CHAT_TOOLS_FILE), text.as_bytes()).map_err(|e| e.to_string())
}

/// Record the user's Settings choice under `CHAT_TOOLS_LOCK`, so it
/// cannot interleave with a migration read-modify-write.
fn set_chat_tool_groups(dir: &Path, groups: &HashSet<String>) -> Result<(), String> {
    let _guard = chat_tools_guard();
    // The save side of the cross-process lock (Low #104): held for
    // the write so a migrating instance in another process waits
    // (then re-reads and honours this opt-out) instead of racing it.
    let _file_lock = acquire_chat_tools_file_lock(dir, CHAT_TOOLS_FILE_LOCK_WAIT);
    write_chat_tool_groups(dir, groups)
}

/// The groups the user enabled for the chat, from the persisted record.
/// An unresolved `mcp/` directory (sweep 117) is NOT a fresh install:
/// `ensure_dir` runs before every chat turn and Settings read, so
/// `None` here means resolving/creating it failed — the record, and
/// any explicit opt-out in it, simply could not be read. That reads
/// as empty (the always-on default tool set still applies), never as
/// the seq-719 fresh-install groups.
pub fn load_chat_tool_groups(state: &McpState) -> HashSet<String> {
    match state.dir() {
        Some(dir) => read_chat_tool_groups(&dir),
        None => HashSet::new(),
    }
}

/// One allowlist group as Settings shows it, with its current on/off
/// state for the chat. Tier 4 tools inside an enabled group are still
/// confirmed per call — the toggle never buys auto-run.
#[derive(Serialize)]
pub struct ChatToolGroup {
    pub id: String,
    pub label: String,
    pub description: String,
    pub tools: Vec<String>,
    pub enabled: bool,
}

/// The chat tool settings for Settings: the groups with their on/off
/// state, and the default set the model always gets.
#[derive(Serialize)]
pub struct ChatToolSettings {
    pub groups: Vec<ChatToolGroup>,
    pub default_tools: Vec<String>,
}

/// The chat groups as Settings shows them: the shared allowlist
/// groups, with `flow` split into the in-app gating group and the
/// opt-in `flow_files` group (import/export), each listing exactly
/// the tools its toggle offers the chat. The `tabs` description is
/// chat-specific too: closing a tab can save its project to disk,
/// and the toggle that offers that must say so.
fn chat_tool_groups_for_settings(enabled: &HashSet<String>) -> Vec<ChatToolGroup> {
    let mut groups = Vec::new();
    for g in ALLOWLIST_GROUPS {
        if g.id == "flow" {
            groups.push(ChatToolGroup {
                id: "flow".to_string(),
                label: "Flow cytometry gating (FlowJo)".to_string(),
                description: "Compensate spillover, transform and gate populations, and compute statistics.".to_string(),
                tools: chat_group_tools("flow").iter().map(|t| t.to_string()).collect(),
                enabled: enabled.contains("flow"),
            });
            groups.push(ChatToolGroup {
                id: CHAT_FLOW_FILES_GROUP.to_string(),
                label: "Flow files (import and export)".to_string(),
                description: "Import FCS files as flow samples, and export FlowJo workspaces and FCS files to disk.".to_string(),
                tools: chat_group_tools(CHAT_FLOW_FILES_GROUP).iter().map(|t| t.to_string()).collect(),
                enabled: enabled.contains(CHAT_FLOW_FILES_GROUP),
            });
        } else {
            groups.push(ChatToolGroup {
                id: g.id.to_string(),
                label: g.label.to_string(),
                description: if g.id == "tabs" {
                    "List, open, close and switch the window's tabs. Closing a tab can save its project to its file first, confirmed per call.".to_string()
                } else {
                    g.description.to_string()
                },
                tools: chat_group_tools(g.id).iter().map(|t| t.to_string()).collect(),
                enabled: enabled.contains(g.id),
            });
        }
    }
    groups
}

/// Read the chat tool settings (Settings → AI Connections).
#[tauri::command]
pub fn ai_chat_tools_settings(
    app: tauri::AppHandle,
    state: tauri::State<'_, McpState>,
) -> Result<ChatToolSettings, String> {
    let dir = state.ensure_dir(&app)?;
    let enabled = read_chat_tool_groups(&dir);
    let groups = chat_tool_groups_for_settings(&enabled);
    let default_tools = chat_default_tool_names(&TiterMcpServer::new((*state).clone()));
    Ok(ChatToolSettings { groups, default_tools })
}

/// Record the user's chat-tool group choice (Settings → AI Connections).
/// Unknown group ids are dropped; an empty list is a valid explicit
/// choice (default set only). Takes effect on the next chat turn: the
/// loop reads the record live per turn.
#[tauri::command]
pub fn ai_chat_tools_set_groups(
    app: tauri::AppHandle,
    state: tauri::State<'_, McpState>,
    groups: Vec<String>,
) -> Result<ChatToolSettings, String> {
    let dir = state.ensure_dir(&app)?;
    let enabled: HashSet<String> = groups
        .into_iter()
        .filter(|id| is_chat_tool_group(id))
        .collect();
    set_chat_tool_groups(&dir, &enabled)?;
    ai_chat_tools_settings(app, state)
}

/// Build one tool-call response for the model: the (possibly truncated)
/// result text, or the decline note when the user said no.
pub fn tool_response_for(call: &ToolCall, content: &str) -> ToolResponse {
    ToolResponse::from_tool_call(call, truncate_tool_result(content))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mcp::McpState;

    // The confirmation registry is process-global and the tests run in
    // parallel, so the three confirmation tests serialise on this lock:
    // without it their pending-count assertions see each other's waits.
    static CONFIRM_TEST_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

    fn server() -> TiterMcpServer {
        TiterMcpServer::new(McpState::default())
    }

    #[test]
    fn chat_default_tool_set_is_exactly_the_pinned_tools() {
        // The computed default: every read-only tool except
        // titer_send_feedback, plus the three analysis-run tools. A new
        // read-only tool joins automatically — this pin fails loudly
        // when the set widens, so the widening is a decision, not an
        // accident. (2.4.0: titer_draft_workflow joined with the
        // batch/workflow tools — 41 names below; seq 964 added the
        // read-only preference/update-status/AI-provider/template/gallery tools.)
        let names = chat_default_tool_names(&server());
        assert_eq!(
            names,
            vec![
                "titer_apply_flow_gates",
                "titer_check_table_compatibility",
                "titer_cloud_list",
                "titer_cloud_metadata",
                "titer_cloud_revisions",
                "titer_cloud_status",
                "titer_draft_workflow",
                "titer_get_analysis_params",
                "titer_get_preferences",
                "titer_list_ai_providers",
                "titer_list_backups",
                "titer_list_flow_gates",
                "titer_list_gallery",
                "titer_list_jobs",
                "titer_list_layouts",
                "titer_list_plugin_analyses",
                "titer_list_projects",
                "titer_list_regenerable_graphs",
                "titer_list_saved_scripts",
                "titer_list_table_folders",
                "titer_list_tables",
                "titer_list_tabs",
                "titer_list_templates",
                "titer_project_summary",
                "titer_read_activity",
                "titer_read_error_log",
                "titer_read_figure",
                "titer_read_floating_notes",
                "titer_read_graph",
                "titer_read_info_sheet",
                "titer_read_job",
                "titer_read_provenance",
                "titer_read_results",
                "titer_read_table_summary",
                "titer_recommend_tests",
                "titer_rerun_analysis",
                "titer_run_analysis",
                "titer_run_plugin_analysis",
                "titer_run_workbench_calculator",
                "titer_sample_size_power",
                "titer_search",
                "titer_update_status",
            ]
        );
    }

    #[test]
    fn all_router_tools_convert_to_typed_genai_tools() {
        // Every one of the 142 converts (138 offered with every group on:
        // the four script tools are never offered), and every converted schema is
        // a JSON object with type "object" — the MCP side already pins
        // the output schemas; this pins the input side the model sees.
        let tools = chat_tools_for_request(&server(), &HashSet::new(), AiProvider::OpenAi);
        assert_eq!(tools.len(), 42, "the default set converts whole (plane4 lane B draft_workflow + plane5 compat preflight + seq964 preferences/update-status/AI-provider/template/gallery)");
        for tool in &tools {
            let schema = tool.schema.as_ref().expect("every tool carries a schema");
            assert_eq!(schema.get("type").and_then(|v| v.as_str()), Some("object"), "{}", tool.name);
        }
        // The full router converts too, not just the default set.
        let all = server().tool_router().list_all();
        assert_eq!(all.len(), 142, "the router still carries 142 tools");
        for tool in &all {
            assert!(tool.input_schema.get("type").and_then(|v| v.as_str()) == Some("object"), "{}", tool.name);
        }
    }

    #[test]
    fn gemini_tool_schemas_carry_no_rejected_keywords() {
        // Seq 735: the raw schemars schemas went to Gemini
        // unsanitized, and its stricter function schema rejects
        // keywords like `additionalProperties` / `$schema` and
        // `format` values outside its own list — every tool turn
        // errored. Walk every offered tool's real router schema as
        // Gemini would receive it: no rejected keyword anywhere, at
        // any depth. A non-Gemini provider still gets the raw schema.
        fn assert_gemini_clean(value: &serde_json::Value, tool: &str) {
            match value {
                serde_json::Value::Object(map) => {
                    for (key, inner) in map {
                        // Name maps (properties/$defs/...): keys are
                        // argument names, not keywords — an argument
                        // literally named `format` (titer_edit_table)
                        // is not the format keyword. Recurse into the
                        // subschemas only, mirroring the sanitizer.
                        if ["properties", "patternProperties", "$defs", "definitions"]
                            .contains(&key.as_str())
                        {
                            if let serde_json::Value::Object(named) = inner {
                                for subschema in named.values() {
                                    assert_gemini_clean(subschema, tool);
                                }
                            }
                            continue;
                        }
                        assert!(
                            !["$schema", "$id", "$comment", "additionalProperties", "unevaluatedProperties"]
                                .contains(&key.as_str()),
                            "{tool}: Gemini schema must not carry {key}"
                        );
                        if key == "format" {
                            let format = inner.as_str().unwrap_or_default();
                            assert!(
                                ["int32", "int64", "float", "double", "date", "date-time", "byte", "duration"]
                                    .contains(&format),
                                "{tool}: Gemini schema must not carry format {format:?}"
                            );
                        }
                        if key == "type" {
                            let nullable_pair = inner.as_array().is_some_and(|types| {
                                types.len() == 2 && types.iter().any(|t| t.as_str() == Some("null"))
                            });
                            assert!(
                                !nullable_pair,
                                "{tool}: nullable type pair must collapse for Gemini, got {inner}"
                            );
                        }
                        if !["default", "const", "enum", "examples"].contains(&key.as_str()) {
                            assert_gemini_clean(inner, tool);
                        }
                    }
                }
                serde_json::Value::Array(items) => {
                    for item in items {
                        assert_gemini_clean(item, tool);
                    }
                }
                _ => {}
            }
        }
        let all_groups: HashSet<String> = ALLOWLIST_GROUPS
            .iter()
            .map(|g| g.id.to_string())
            .chain([CHAT_FLOW_FILES_GROUP.to_string()])
            .collect();
        let tools = chat_tools_for_request(&server(), &all_groups, AiProvider::Gemini);
        assert_eq!(tools.len(), 138, "every offered tool converts for Gemini");
        for tool in &tools {
            let schema = tool.schema.as_ref().expect("every tool carries a schema");
            assert_eq!(schema.get("type").and_then(|v| v.as_str()), Some("object"), "{}", tool.name);
            assert_gemini_clean(schema, tool.name.as_str());
        }
        // The sanitizer is Gemini-only: another provider's schema is
        // the router's, byte for byte.
        let raw = chat_tools_for_request(&server(), &HashSet::new(), AiProvider::Anthropic);
        let router = server().tool_router().list_all();
        for tool in &raw {
            let source = router.iter().find(|t| t.name.as_ref() == tool.name.as_str()).expect("router tool");
            assert_eq!(
                tool.schema.as_ref().expect("schema"),
                &serde_json::Value::Object((*source.input_schema).clone()),
                "{}: non-Gemini schema must stay raw",
                tool.name
            );
        }
    }

    #[test]
    fn no_path_reading_tool_is_default_on_or_in_the_chat_default_set() {
        // Sweep 176 D1 (the sweep 175 C3 class): a tool that reads a
        // file from a path the model names must not be default-on
        // for external MCP clients, and must never auto-run in the
        // chat default set. The disclosed exceptions are mutating
        // tools whose path argument is the point of the call and
        // which the chat confirms per call (apply a .pzm method,
        // register a template folder, paste-link a data file) —
        // none of them is read-only or in the chat default set.
        const EXCEPTIONS: &[&str] = &[
            "titer_apply_method",
            "titer_manage_template_folders",
            "titer_edit_table",
        ];
        const DEFAULT_GROUPS: &[&str] = &[
            "read", "read_more", "discovery", "tabs", "tables", "analyses", "graphs", "settings",
        ];
        let default_on: HashSet<&str> = ALLOWLIST_GROUPS
            .iter()
            .filter(|g| DEFAULT_GROUPS.contains(&g.id))
            .flat_map(|g| g.tools.iter().copied())
            .collect();
        let chat_default: HashSet<String> = chat_default_tool_names(&server()).into_iter().collect();
        for tool in server().tool_router().list_all() {
            let name = tool.name.as_ref();
            let properties = tool
                .input_schema
                .get("properties")
                .and_then(|p| p.as_object());
            let takes_path = properties.is_some_and(|props| {
                ["path", "out_path", "source_path", "folder"]
                    .iter()
                    .any(|key| props.contains_key(*key))
            });
            if !takes_path {
                continue;
            }
            assert!(
                !chat_default.contains(name),
                "{name} takes a filesystem path but is in the chat default set"
            );
            assert!(
                !default_on.contains(name) || EXCEPTIONS.contains(&name),
                "{name} takes a filesystem path but is default-on; move it to an opt-in group or disclose it as an exception"
            );
        }
        // The preflight inspector specifically: opt-in project group,
        // chat-excluded, confirmed per call when enabled.
        assert!(!default_on.contains("titer_inspect_export_preflight"));
        assert!(CHAT_EXCLUDED_FROM_DEFAULT.contains(&"titer_inspect_export_preflight"));
    }

    #[test]
    fn run_script_is_never_offered_even_with_every_group_enabled() {
        let all_groups: HashSet<String> = ALLOWLIST_GROUPS
            .iter()
            .map(|g| g.id.to_string())
            .chain([CHAT_FLOW_FILES_GROUP.to_string()])
            .collect();
        let offered = chat_offered_tool_names(&server(), &all_groups);
        for never in ["titer_run_script", "titer_save_saved_script", "titer_delete_saved_script", "titer_preview_script"] {
            assert!(!offered.contains(&never.to_string()), "{never} must never be offered");
            assert!(!chat_default_tool_names(&server()).contains(&never.to_string()));
        }
        assert_eq!(offered.len(), 138, "every other tool is offered with all groups on");
    }

    #[test]
    fn fresh_install_chat_groups_default_in_app_tools_on_external_opt_in() {
        // Seq 719 + Dec 14 2026: no chat-tools record yet (fresh
        // install) defaults read, analyses and the in-app
        // creation/editing groups on, so the chat can build graphs
        // and figures, not just read them. Destructive/export/cloud/
        // feedback/project/flow-files stay opt-in — in the chat the
        // flow group is split, so `flow` offers the gating tools
        // only and import_fcs plus the flow exports (disk read/write)
        // sit in the opt-in `flow_files` group. An explicit
        // version-3 record — empty included — is honoured as
        // written; pre-version records migrate (pinned below).
        let dir = std::env::temp_dir().join(format!("titer-chat-tools-719-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        let fresh = read_chat_tool_groups(&dir);
        assert_eq!(
            fresh,
            ["read", "read_more", "discovery", "analyses", "tables", "graphs", "tabs", "settings", "flow"].iter().map(|g| g.to_string()).collect::<HashSet<_>>(),
            "fresh install defaults in-app tool groups on"
        );
        for opt_in in ["destructive", "export", "cloud", "feedback", "project", "flow_files"] {
            assert!(!fresh.contains(opt_in), "{opt_in} must stay opt-in");
        }
        // The fresh-install offered set includes graph/figure/table
        // creation (the Dec 14 2026 gap: chat could read graphs but
        // not build them). The external-effect tools stay unoffered
        // without an explicit opt-in (exhaustive pin below).
        let offered = chat_offered_tool_names(&server(), &fresh);
        for name in [
            "titer_build_graph",
            "titer_create_figure",
            "titer_clone_graph",
            "titer_clone_figure",
            "titer_update_graph",
            "titer_update_figure",
            "titer_create_table",
            // Flow gating is in-app work, offered fresh; its file
            // tools stay opt-in below.
            "titer_create_flow_gate",
            "titer_apply_flow_compensation",
            "titer_transform_flow_parameter",
            "titer_flow_population_stats",
            "titer_list_flow_gates",
            "titer_apply_flow_gates",
        ] {
            assert!(offered.contains(&name.to_string()), "{name} must be offered fresh");
        }
        // Opt-in means unoffered, exhaustively — every export/copy
        // tool (including the flow exports that leaked in when the
        // unsplit "flow" group defaulted on), every cloud
        // download/write, every project open/save tool, feedback,
        // delete-node and run-script. The four cloud reads and
        // list/apply flow gates are Tier 1 read-only in the pinned
        // default set, not opt-in writes, so they are not listed.
        for name in [
            "titer_export_graph",
            "titer_export_figure",
            "titer_export_office",
            "titer_export_table_data",
            "titer_export_all_graphs",
            "titer_export_flow_workspace",
            "titer_export_flow_fcs",
            "titer_copy_graph_image",
            "titer_copy_table",
            "titer_cloud_download",
            "titer_cloud_upload",
            "titer_cloud_upload_new",
            "titer_cloud_create_folder",
            "titer_cloud_move",
            "titer_create_project",
            "titer_open_project",
            "titer_save_project",
            "titer_close_project",
            "titer_import_prism",
            "titer_import_data_file",
            "titer_merge_project",
            "titer_import_fcs",
            "titer_send_feedback",
            "titer_export_ro_crate",
            "titer_diff_project",
            "titer_apply_selective_merge",
            "titer_delete_node",
            "titer_relink_office_document",
            "titer_run_script",
            "titer_save_saved_script",
            "titer_delete_saved_script",
        ] {
            assert!(!offered.contains(&name.to_string()), "{name} must stay opt-in");
        }
        // And dynamically, so a future tool cannot leak past the list
        // above: nothing in an opt-in group is offered fresh (beyond
        // the Tier 1 default reads), and no export/copy tool is
        // offered fresh whatever group it lands in.
        let default_set: HashSet<String> = chat_default_tool_names(&server()).into_iter().collect();
        for group in ALLOWLIST_GROUPS
            .iter()
            .filter(|g| ["destructive", "export", "cloud", "feedback", "project"].contains(&g.id))
        {
            for name in group.tools {
                if !default_set.contains(*name) {
                    assert!(
                        !offered.contains(&name.to_string()),
                        "{name} ({}) must stay opt-in",
                        group.id
                    );
                }
            }
        }
        let tiers = chat_tool_tiers(&server());
        for name in tiers.keys() {
            if name.starts_with("titer_export_") || name.starts_with("titer_copy_") {
                assert!(!offered.contains(name), "{name} must stay opt-in");
            }
        }
        // Recorded decision (Dec 14 2026, ninth added sweep 159):
        // exactly these nine Tier 4 tools are offered on a fresh
        // install, each call confirmed per call, so offering never
        // auto-runs one. Eight are in-app effects only (deleting a
        // table folder keeps its tables, like deleting a layout);
        // titer_close_tab's save mode writes the project file,
        // named in its confirmation summary and the Settings tabs
        // description (pinned below). A tenth Tier 4 tool offered
        // fresh fails this pin and needs its own recorded decision,
        // not a silent widening.
        let mut tier4_offered: Vec<&str> = offered
            .iter()
            .map(String::as_str)
            .filter(|name| tiers[*name] == ChatToolTier::Destructive)
            .collect();
        tier4_offered.sort_unstable();
        assert_eq!(
            tier4_offered,
            vec![
                "titer_arrange_drawing_objects",
                "titer_close_tab",
                "titer_delete_drawing_object",
                "titer_delete_floating_note",
                "titer_delete_layout",
                "titer_delete_table_folder",
                "titer_edit_table",
                "titer_refresh_linked_data",
                "titer_write_table",
            ],
            "the fresh-install Tier 4 offered set is exactly the recorded nine"
        );
        for name in &tier4_offered {
            assert!(tiers[*name].needs_confirmation(), "{name} must be confirmed per call");
        }
        for name in chat_default_tool_names(&server()) {
            assert!(offered.contains(&name), "default tool {name} must be offered fresh");
        }
        assert!(offered.contains(&"titer_freeze_analysis".to_string()), "analyses group tools offered fresh");
        // Explicit empty record honoured; explicit choice honoured;
        // malformed record never widens.
        std::fs::write(dir.join(CHAT_TOOLS_FILE), r#"{"groups":[],"ts":1}"#).expect("write record");
        assert!(read_chat_tool_groups(&dir).is_empty(), "explicit empty stays off");
        std::fs::write(dir.join(CHAT_TOOLS_FILE), r#"{"groups":["destructive"],"ts":1}"#).expect("write record");
        assert_eq!(
            read_chat_tool_groups(&dir),
            ["destructive".to_string()].into_iter().collect::<HashSet<_>>()
        );
        std::fs::write(dir.join(CHAT_TOOLS_FILE), "not json").expect("write record");
        assert!(read_chat_tool_groups(&dir).is_empty(), "malformed record reads empty, never wider");
        // Sweep 117: a record that exists but cannot be read (here a
        // directory in its place) is not a fresh install — it reads
        // empty, never the seq-719 defaults over an explicit opt-out.
        std::fs::remove_file(dir.join(CHAT_TOOLS_FILE)).expect("remove record");
        std::fs::create_dir(dir.join(CHAT_TOOLS_FILE)).expect("record as directory");
        assert!(read_chat_tool_groups(&dir).is_empty(), "unreadable record reads empty, never wider");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn old_default_chat_record_migrates_once_custom_records_preserved() {
        // Dec 14 2026 one-time migration: a saved record holding
        // exactly the old fresh-install defaults gains tables,
        // graphs, tabs, flow gating and settings once, stamped
        // version 3;
        // destructive/export/cloud/feedback/project/flow-files stay
        // opt-in, confirmations untouched. An opt-out after the
        // migration is respected (the version marker prevents any
        // re-merge), and an explicit custom record is preserved as
        // written rather than merged into.
        let dir = std::env::temp_dir().join(format!("titer-chat-tools-migration-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        let record_path = dir.join(CHAT_TOOLS_FILE);
        let read_record = |dir: &Path| -> serde_json::Value {
            serde_json::from_str(&std::fs::read_to_string(dir.join(CHAT_TOOLS_FILE)).expect("record"))
                .expect("record json")
        };

        // Old-default record (no version): merged once, stamped.
        std::fs::write(
            &record_path,
            r#"{"groups":["read","read_more","discovery","analyses"],"ts":1}"#,
        )
        .expect("old record");
        let migrated = read_chat_tool_groups(&dir);
        assert_eq!(
            migrated,
            CHAT_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect::<HashSet<_>>(),
            "old-default record migrates to the new fresh-install groups"
        );
        for opt_in in ["destructive", "export", "cloud", "feedback", "project", "flow_files"] {
            assert!(!migrated.contains(opt_in), "{opt_in} must stay opt-in after migration");
        }
        assert_eq!(
            read_record(&dir).get("version").and_then(|v| v.as_u64()),
            Some(CHAT_TOOLS_VERSION),
            "migration stamps the version marker"
        );
        // Offered set: in-app creation + flow gating on, every
        // external-effect tool still unoffered, and the newly
        // offered mutating tools still confirmed per call.
        let offered = chat_offered_tool_names(&server(), &migrated);
        for name in [
            "titer_build_graph",
            "titer_create_figure",
            "titer_create_table",
            "titer_create_flow_gate",
            "titer_apply_flow_compensation",
        ] {
            assert!(offered.contains(&name.to_string()), "{name} offered after migration");
        }
        for name in [
            "titer_export_flow_workspace",
            "titer_export_flow_fcs",
            "titer_import_fcs",
            "titer_export_graph",
            "titer_cloud_upload",
            "titer_open_project",
            "titer_save_project",
            "titer_delete_node",
            "titer_send_feedback",
        ] {
            assert!(!offered.contains(&name.to_string()), "{name} stays opt-in after migration");
        }
        let tiers = chat_tool_tiers(&server());
        for name in ["titer_build_graph", "titer_create_table", "titer_create_flow_gate"] {
            assert!(tiers[name].needs_confirmation(), "{name} still confirmed per call");
        }
        // Reading again changes nothing (added once, not per read).
        assert_eq!(read_chat_tool_groups(&dir), migrated);

        // Explicit opt-out after migration: respected, never
        // re-merged, because the record now carries the version.
        let mut opted_out = migrated.clone();
        opted_out.remove("graphs");
        opted_out.remove("flow");
        write_chat_tool_groups(&dir, &opted_out).expect("opt-out record");
        assert_eq!(read_chat_tool_groups(&dir), opted_out, "post-migration opt-out respected");
        assert_eq!(read_chat_tool_groups(&dir), opted_out, "and stays respected on re-read");
        let offered = chat_offered_tool_names(&server(), &opted_out);
        assert!(!offered.contains(&"titer_build_graph".to_string()));
        assert!(!offered.contains(&"titer_create_flow_gate".to_string()));

        // Explicit custom record: preserved as written, nothing
        // merged in — only the version marker is added.
        std::fs::write(&record_path, r#"{"groups":["tables"],"ts":1}"#).expect("custom record");
        assert_eq!(
            read_chat_tool_groups(&dir),
            ["tables".to_string()].into_iter().collect::<HashSet<_>>(),
            "custom record is not merged into"
        );
        assert_eq!(read_record(&dir).get("version").and_then(|v| v.as_u64()), Some(CHAT_TOOLS_VERSION));
        // Explicit empty custom record stays empty.
        std::fs::write(&record_path, r#"{"groups":[],"ts":1}"#).expect("empty record");
        assert!(read_chat_tool_groups(&dir).is_empty(), "explicit empty stays off through migration");

        // Custom record with the old unsplit `flow` on: that opt-in
        // covered the file tools too, so migration preserves it as
        // flow + flow_files — and merges nothing else in. Turning
        // flow_files back off afterwards is respected.
        std::fs::write(&record_path, r#"{"groups":["export","flow"],"ts":1}"#).expect("flow record");
        let preserved = read_chat_tool_groups(&dir);
        assert_eq!(
            preserved,
            ["export".to_string(), "flow".to_string(), "flow_files".to_string()]
                .into_iter()
                .collect::<HashSet<_>>(),
            "explicit flow opt-in keeps its file tools, nothing else merged"
        );
        let offered = chat_offered_tool_names(&server(), &preserved);
        assert!(offered.contains(&"titer_export_flow_fcs".to_string()));
        assert!(offered.contains(&"titer_import_fcs".to_string()));
        let gating_only: HashSet<String> =
            ["export".to_string(), "flow".to_string()].into_iter().collect();
        write_chat_tool_groups(&dir, &gating_only).expect("flow-files opt-out");
        assert_eq!(read_chat_tool_groups(&dir), gating_only);
        let offered = chat_offered_tool_names(&server(), &gating_only);
        assert!(offered.contains(&"titer_create_flow_gate".to_string()), "gating stays on");
        assert!(!offered.contains(&"titer_export_flow_fcs".to_string()), "flow export opted out");
        assert!(!offered.contains(&"titer_import_fcs".to_string()), "flow import opted out");

        // Settings shows the split honestly: flow lists gating tools
        // only, flow_files lists exactly the file tools.
        let settings = chat_tool_groups_for_settings(&gating_only);
        let flow = settings.iter().find(|g| g.id == "flow").expect("flow group");
        assert!(flow.enabled);
        assert!(flow.tools.contains(&"titer_create_flow_gate".to_string()));
        for name in CHAT_FLOW_FILE_TOOLS {
            assert!(!flow.tools.contains(&name.to_string()), "{name} not in the gating toggle");
        }
        let flow_files = settings.iter().find(|g| g.id == "flow_files").expect("flow_files group");
        assert!(!flow_files.enabled);
        assert_eq!(
            flow_files.tools,
            CHAT_FLOW_FILE_TOOLS.iter().map(|t| t.to_string()).collect::<Vec<_>>()
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn v2_default_chat_record_gains_settings_custom_v2_preserved() {
        // Sweep 163: `settings` joined the defaults while the
        // record version was still 2, so a version-2 record holding
        // exactly the previous (8-group) default never gained it.
        // The version-3 migration adds it once and stamps v3; a
        // custom v2 record (settings absent alongside another
        // change) is an explicit choice and is preserved; turning
        // settings back off after the migration is respected.
        let dir = std::env::temp_dir().join(format!("titer-chat-tools-v3-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        let record_path = dir.join(CHAT_TOOLS_FILE);
        let read_version = |dir: &Path| -> Option<u64> {
            serde_json::from_str::<serde_json::Value>(
                &std::fs::read_to_string(dir.join(CHAT_TOOLS_FILE)).expect("record"),
            )
            .expect("record json")
            .get("version")
            .and_then(|v| v.as_u64())
        };

        std::fs::write(
            &record_path,
            r#"{"groups":["read","read_more","discovery","analyses","tables","graphs","tabs","flow"],"ts":1,"version":2}"#,
        )
        .expect("v2 default record");
        let migrated = read_chat_tool_groups(&dir);
        assert_eq!(
            migrated,
            CHAT_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect::<HashSet<_>>(),
            "v2 previous-default gains settings"
        );
        assert_eq!(read_version(&dir), Some(3), "migration stamps version 3");
        assert_eq!(read_chat_tool_groups(&dir), migrated, "added once, not per read");

        // Post-migration opt-out of settings: respected forever.
        let mut opted_out = migrated.clone();
        opted_out.remove("settings");
        write_chat_tool_groups(&dir, &opted_out).expect("settings opt-out");
        assert_eq!(read_chat_tool_groups(&dir), opted_out, "post-migration opt-out respected");
        assert_eq!(read_chat_tool_groups(&dir), opted_out, "and stays respected on re-read");

        // Custom v2: settings absent AND another group off — an
        // explicit choice, preserved exactly (only stamped v3).
        let custom: HashSet<String> =
            ["read", "tables", "flow"].iter().map(|g| g.to_string()).collect();
        std::fs::write(
            &record_path,
            r#"{"groups":["read","tables","flow"],"ts":1,"version":2}"#,
        )
        .expect("custom v2 record");
        assert_eq!(read_chat_tool_groups(&dir), custom, "custom v2 record unchanged");
        assert_eq!(read_version(&dir), Some(3), "custom v2 stamped version 3");
        assert_eq!(read_chat_tool_groups(&dir), custom, "custom v2 stays unchanged");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn chat_tools_record_write_is_atomic_and_migration_keeps_a_concurrent_opt_out() {
        // The record write is temp-file + rename: a successful write
        // leaves no temp behind and the record is private (0600 on
        // Unix); a failed write leaves the previous record untouched
        // instead of truncating it, so a failed migration stamp can
        // be retried on the next read. And the migration's
        // read-modify-write is serialised with the Settings save, so
        // an opt-out saved while a first chat load migrates an
        // unversioned record is never clobbered by the migration.
        let dir = std::env::temp_dir().join(format!("titer-chat-tools-atomic-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        let record_path = dir.join(CHAT_TOOLS_FILE);
        let temp_leftovers = |dir: &Path| -> Vec<String> {
            std::fs::read_dir(dir)
                .expect("read dir")
                .filter_map(|entry| entry.ok())
                .map(|entry| entry.file_name().to_string_lossy().into_owned())
                .filter(|name| name.contains(".tmp"))
                .collect()
        };

        let groups: HashSet<String> = ["tables".to_string()].into_iter().collect();
        write_chat_tool_groups(&dir, &groups).expect("write record");
        assert_eq!(read_chat_tool_groups(&dir), groups);
        assert!(temp_leftovers(&dir).is_empty(), "no temp file left after a write");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(&record_path).expect("record metadata").permissions().mode();
            assert_eq!(mode & 0o777, 0o600, "record stays private");
        }

        // Failed write (a directory where the record belongs, so the
        // rename cannot land): the existing entry survives and the
        // temp file is cleaned up.
        std::fs::remove_file(&record_path).expect("remove record");
        std::fs::create_dir(&record_path).expect("record as directory");
        assert!(write_chat_tool_groups(&dir, &groups).is_err(), "rename over a directory fails");
        assert!(record_path.is_dir(), "previous record entry untouched by the failed write");
        assert!(temp_leftovers(&dir).is_empty(), "no temp file left after a failed write");
        std::fs::remove_dir(&record_path).expect("remove record directory");

        // Concurrent migration vs Settings opt-out, repeated: either
        // order is fine, but the opt-out must be what survives.
        let opt_out: HashSet<String> = ["read".to_string()].into_iter().collect();
        for _ in 0..20 {
            std::fs::write(
                &record_path,
                r#"{"groups":["read","read_more","discovery","analyses"],"ts":1}"#,
            )
            .expect("old record");
            let barrier = std::sync::Arc::new(std::sync::Barrier::new(2));
            let reader = {
                let dir = dir.clone();
                let barrier = barrier.clone();
                std::thread::spawn(move || {
                    barrier.wait();
                    read_chat_tool_groups(&dir)
                })
            };
            let writer = {
                let dir = dir.clone();
                let opt_out = opt_out.clone();
                std::thread::spawn(move || {
                    barrier.wait();
                    set_chat_tool_groups(&dir, &opt_out).expect("settings opt-out");
                })
            };
            let read_groups = reader.join().expect("reader thread");
            writer.join().expect("writer thread");
            assert!(
                read_groups == opt_out
                    || read_groups
                        == CHAT_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect::<HashSet<_>>(),
                "reader sees the migrated set or the opt-out, never a torn mix: {read_groups:?}"
            );
            assert_eq!(
                read_chat_tool_groups(&dir),
                opt_out,
                "the Settings opt-out survives a concurrent migration"
            );
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn chat_tools_file_lock_excludes_a_second_holder_and_releases_on_drop() {
        // Low #104: the lockfile is the cross-process half of the
        // record lock. While one holder has it, a second acquire
        // (what another app instance would do) must not enter; on
        // drop the file is removed so the next holder proceeds. And
        // the ordinary read/save paths leave no lockfile behind.
        let dir = std::env::temp_dir().join(format!("titer-chat-tools-lock-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        let lock_path = dir.join(format!("{CHAT_TOOLS_FILE}.lock"));

        let first = acquire_chat_tools_file_lock(&dir, Duration::from_millis(50));
        assert!(first.held, "first holder takes the lockfile");
        assert!(lock_path.exists(), "lockfile present while held");
        let second = acquire_chat_tools_file_lock(&dir, Duration::ZERO);
        assert!(!second.held, "second holder is excluded while the lock is held");
        drop(second);
        assert!(lock_path.exists(), "an unheld acquisition never removes another holder's lockfile");
        drop(first);
        assert!(!lock_path.exists(), "drop releases the lockfile");

        let again = acquire_chat_tools_file_lock(&dir, Duration::ZERO);
        assert!(again.held, "the lock is free again after release");
        drop(again);

        let groups: HashSet<String> = ["read".to_string()].into_iter().collect();
        set_chat_tool_groups(&dir, &groups).expect("settings save");
        assert!(!lock_path.exists(), "a Settings save leaves no lockfile behind");
        assert_eq!(read_chat_tool_groups(&dir), groups);
        assert!(!lock_path.exists(), "a record read leaves no lockfile behind");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn chat_tools_file_lock_steal_and_drop_are_ownership_aware() {
        // Sweep 132 Low: steal/drop were ownership-blind — a holder
        // stolen from after the stale bound deleted the stealer's
        // fresh lockfile on drop, admitting a third holder. With a
        // zero stale bound the first holder is instantly stealable:
        // the second acquire claims it by rename, and the first
        // holder's drop must leave the second's lockfile in place.
        let dir = std::env::temp_dir().join(format!("titer-chat-tools-steal-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        let lock_path = dir.join(format!("{CHAT_TOOLS_FILE}.lock"));

        let first = acquire_chat_tools_file_lock(&dir, Duration::ZERO);
        assert!(first.held, "first holder takes the lockfile");
        let first_token = std::fs::read_to_string(&lock_path).expect("lockfile token");
        assert!(!first_token.is_empty(), "the lockfile carries an ownership token");
        std::thread::sleep(Duration::from_millis(2));
        let second =
            acquire_chat_tools_file_lock_with_stale(&dir, Duration::from_millis(50), Duration::ZERO);
        assert!(second.held, "a stale lockfile is stolen");
        let second_token = std::fs::read_to_string(&lock_path).expect("lockfile token after steal");
        assert_ne!(first_token, second_token, "the stealer's token replaces the stale one");
        drop(first);
        assert!(lock_path.exists(), "the stolen-from holder's drop deletes nothing");
        assert_eq!(
            std::fs::read_to_string(&lock_path).expect("lockfile after first drop"),
            second_token,
            "the stealer's lockfile survives the first holder's drop"
        );
        drop(second);
        assert!(!lock_path.exists(), "the owning holder's drop releases the lockfile");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn chat_tools_file_lock_unclaimable_stale_lockfile_does_not_spin() {
        // Sweep 132 Med: a stale lockfile that cannot be removed
        // (read-only profile dir) spun the steal loop forever at
        // 100% CPU holding the in-process lock. The acquire must
        // return — unheld, or held if the test runs as root and the
        // rename succeeds despite the permissions — within its wait.
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("titer-chat-tools-spin-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        let lock_path = dir.join(format!("{CHAT_TOOLS_FILE}.lock"));
        std::fs::write(&lock_path, "crashed-holder").expect("stale lockfile");
        std::thread::sleep(Duration::from_millis(2));
        std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o555)).expect("read-only dir");
        let started = std::time::Instant::now();
        let lock =
            acquire_chat_tools_file_lock_with_stale(&dir, Duration::from_millis(100), Duration::ZERO);
        let elapsed = started.elapsed();
        let held = lock.held;
        drop(lock);
        std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o755)).expect("restore dir");
        assert!(
            elapsed < Duration::from_secs(5),
            "unclaimable stale lockfile wedged the acquire for {elapsed:?} (held={held})"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn chat_tools_file_lock_drop_claims_by_rename_and_restores_a_foreign_lockfile() {
        // Sweep 133 Low: Drop's read-compare-remove could delete a
        // stealer's fresh lockfile replaced between the read and the
        // remove. Drop now claims by rename and verifies the token
        // on the claimed copy: a foreign lockfile is restored
        // byte-for-byte, our own is removed, an already-gone one is
        // a no-op — and no claim file is left behind on any path.
        let dir = std::env::temp_dir().join(format!("titer-chat-tools-dropclaim-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        let lock_path = dir.join(format!("{CHAT_TOOLS_FILE}.lock"));
        let dir_names = |dir: &Path| {
            let mut names: Vec<String> = std::fs::read_dir(dir)
                .expect("read temp dir")
                .map(|entry| entry.expect("dir entry").file_name().to_string_lossy().into_owned())
                .collect();
            names.sort();
            names
        };

        // Foreign (stealer's) lockfile: restored untouched.
        std::fs::write(&lock_path, "stealer-token").expect("foreign lockfile");
        drop(ChatToolsFileLock {
            path: lock_path.clone(),
            held: true,
            token: "stolen-from-token".to_string(),
        });
        assert_eq!(
            std::fs::read_to_string(&lock_path).expect("lockfile after foreign drop"),
            "stealer-token",
            "a foreign lockfile survives the stolen-from holder's drop"
        );
        assert_eq!(
            dir_names(&dir),
            vec![format!("{CHAT_TOOLS_FILE}.lock")],
            "no claim file leaks after a restore"
        );

        // Our own lockfile: removed, nothing left behind.
        std::fs::write(&lock_path, "our-token").expect("own lockfile");
        drop(ChatToolsFileLock { path: lock_path.clone(), held: true, token: "our-token".to_string() });
        assert!(!lock_path.exists(), "the owning holder's drop removes its lockfile");
        assert!(dir_names(&dir).is_empty(), "no claim file leaks after a release");

        // Already gone: no-op, still nothing left behind.
        drop(ChatToolsFileLock { path: lock_path.clone(), held: true, token: "our-token".to_string() });
        assert!(dir_names(&dir).is_empty(), "dropping over a missing lockfile creates nothing");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn chat_tools_lock_claim_restore_waits_out_a_third_holder() {
        // Sweep 133 Low (steal-restore gap): a third holder creating
        // its lockfile between our claim-by-rename and the restore
        // used to make the hard-link fail and the claim copy get
        // deleted — the fresh holder's lockfile gone from under it.
        // The restore now waits for the path to free, puts the
        // claimed file back, and removes the claim copy.
        let dir = std::env::temp_dir().join(format!("titer-chat-tools-restore-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        let lock_path = dir.join(format!("{CHAT_TOOLS_FILE}.lock"));
        let claim = chat_tools_lock_claim_path(&lock_path, "steal", "waiter-token");
        std::fs::write(&claim, "fresh-holder-token").expect("claimed fresh lockfile");
        std::fs::write(&lock_path, "third-holder-token").expect("third holder lockfile");
        let third_path = lock_path.clone();
        let third = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(50));
            let _ = std::fs::remove_file(&third_path);
        });
        restore_chat_tools_lock_claim(&claim, &lock_path);
        third.join().expect("third holder thread panicked");
        assert_eq!(
            std::fs::read_to_string(&lock_path).expect("restored lockfile"),
            "fresh-holder-token",
            "the claimed fresh lockfile is restored once the path frees"
        );
        assert!(!claim.exists(), "no claim file leaks after a waited restore");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn chat_tools_lock_claim_copy_restore_preserves_mtime() {
        // Sweep 135: the copy fallback must not reset the stale
        // clock — a claim already past the stale bound restores
        // with its original mtime, so the next waiter can steal it
        // on schedule instead of a full bound later.
        let dir = std::env::temp_dir().join(format!("titer-chat-tools-copy-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        let lock_path = dir.join(format!("{CHAT_TOOLS_FILE}.lock"));
        let claim = chat_tools_lock_claim_path(&lock_path, "steal", "copy-token");
        std::fs::write(&claim, "holder-token").expect("claimed lockfile");
        let old = std::time::SystemTime::now() - Duration::from_secs(3600);
        std::fs::OpenOptions::new()
            .write(true)
            .open(&claim)
            .expect("open claim")
            .set_modified(old)
            .expect("backdate claim");
        assert!(
            restore_chat_tools_lock_claim_by_copy(&claim, &lock_path),
            "copy restore succeeds on a free path"
        );
        assert_eq!(
            std::fs::read_to_string(&lock_path).expect("restored lockfile"),
            "holder-token"
        );
        let restored_modified = std::fs::metadata(&lock_path)
            .and_then(|m| m.modified())
            .expect("restored mtime");
        let drift = restored_modified
            .duration_since(old)
            .unwrap_or_else(|e| e.duration());
        assert!(
            drift < Duration::from_secs(2),
            "restored mtime {restored_modified:?} must track the claim's {old:?}, drift {drift:?}"
        );
        // A taken path is never overwritten by the copy fallback.
        assert!(
            !restore_chat_tools_lock_claim_by_copy(&claim, &lock_path),
            "copy restore refuses a taken path"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn tier_classification_matches_the_design() {
        let tiers = chat_tool_tiers(&server());
        assert_eq!(tiers["titer_list_projects"], ChatToolTier::Read);
        assert_eq!(tiers["titer_read_table_summary"], ChatToolTier::Read);
        assert_eq!(tiers["titer_apply_flow_gates"], ChatToolTier::Read);
        assert_eq!(tiers["titer_run_analysis"], ChatToolTier::Analyze);
        assert_eq!(tiers["titer_rerun_analysis"], ChatToolTier::Analyze);
        assert_eq!(tiers["titer_run_plugin_analysis"], ChatToolTier::Analyze);
        // Read-only but an external side effect: not Tier 1, never default.
        assert_eq!(tiers["titer_send_feedback"], ChatToolTier::Destructive);
        assert!(!chat_default_tool_names(&server()).contains(&"titer_send_feedback".to_string()));
        // Destructive annotations stay Tier 4.
        assert_eq!(tiers["titer_write_table"], ChatToolTier::Destructive);
        assert_eq!(tiers["titer_delete_node"], ChatToolTier::Destructive);
        // Seq 744: deleting a floating note is destructive like its
        // delete peers (layout / drawing object), so Tier 4.
        assert_eq!(tiers["titer_delete_floating_note"], ChatToolTier::Destructive);
        assert_eq!(tiers["titer_delete_drawing_object"], ChatToolTier::Destructive);
        assert_eq!(tiers["titer_delete_layout"], ChatToolTier::Destructive);
        assert_eq!(tiers["titer_run_script"], ChatToolTier::Destructive);
        assert_eq!(tiers["titer_save_saved_script"], ChatToolTier::Destructive);
        assert_eq!(tiers["titer_delete_saved_script"], ChatToolTier::Destructive);
        assert_eq!(tiers["titer_list_saved_scripts"], ChatToolTier::Read);
        assert_eq!(tiers["titer_read_provenance"], ChatToolTier::Read);
        // Sweep 173 B1: the diff reads a file from disk (excluded
        // from the default set, confirmed per call), the selective
        // merge can delete sheets, the RO-Crate export writes a file.
        assert_eq!(tiers["titer_diff_project"], ChatToolTier::Destructive);
        assert_eq!(tiers["titer_apply_selective_merge"], ChatToolTier::Destructive);
        assert_eq!(tiers["titer_export_ro_crate"], ChatToolTier::Destructive);
        assert_eq!(tiers["titer_cloud_upload"], ChatToolTier::Destructive);
        // Exports and cloud writes are Tier 4 even without the annotation.
        assert_eq!(tiers["titer_export_graph"], ChatToolTier::Destructive);
        assert_eq!(tiers["titer_copy_table"], ChatToolTier::Destructive);
        assert_eq!(tiers["titer_cloud_upload_new"], ChatToolTier::Destructive);
        assert_eq!(tiers["titer_cloud_move"], ChatToolTier::Destructive);
        // Ordinary mutating tools are Tier 3: off by default, confirmed.
        assert_eq!(tiers["titer_create_table"], ChatToolTier::Change);
        assert_eq!(tiers["titer_build_graph"], ChatToolTier::Change);
        // The alias tiers exactly like its target (seq 763).
        assert_eq!(tiers["titer_create_graph"], ChatToolTier::Change);
        assert_eq!(tiers["titer_open_project"], ChatToolTier::Change);
        assert!(!ChatToolTier::Read.needs_confirmation());
        assert!(ChatToolTier::Analyze.needs_confirmation());
        assert!(ChatToolTier::Change.needs_confirmation());
        assert!(ChatToolTier::Destructive.needs_confirmation());
    }

    #[test]
    fn enabled_groups_offer_their_tools_but_never_widen_the_default() {
        let tables: HashSet<String> = ["tables".to_string()].into_iter().collect();
        let offered = chat_offered_tool_names(&server(), &tables);
        assert!(offered.contains(&"titer_create_table".to_string()));
        assert!(offered.contains(&"titer_undo".to_string()));
        assert!(!offered.contains(&"titer_build_graph".to_string()), "graphs group stays off");
        // Unknown group ids change nothing.
        let unknown: HashSet<String> = ["no-such-group".to_string()].into_iter().collect();
        assert_eq!(chat_offered_tool_names(&server(), &unknown), chat_default_tool_names(&server()));
    }

    #[test]
    fn tool_call_summaries_are_human_readable() {
        let (summary, _) =
            summarize_tool_call("titer_read_table_summary", &serde_json::json!({ "table_id": "table-1" }));
        assert_eq!(summary, "Read table-1 summary");
        let (summary, _) = summarize_tool_call(
            "titer_run_analysis",
            &serde_json::json!({ "table_id": "table-1", "analysis_type": "one-way-anova" }),
        );
        assert_eq!(summary, "Run one way anova on table-1");
        let (summary, key) = summarize_tool_call(
            "titer_search",
            &serde_json::json!({ "query": "dose" }),
        );
        assert_eq!(summary, "Search for “dose”");
        assert_eq!(key, "dose");
        let (summary, _) = summarize_tool_call("titer_list_projects", &serde_json::json!({}));
        assert_eq!(summary, "List projects");
        // Close tab's save mode writes the project file: the
        // confirmation label must name the save (or the discard),
        // never hide it behind a plain "close tab".
        let (summary, _) = summarize_tool_call(
            "titer_close_tab",
            &serde_json::json!({ "tab_id": "tab-1", "save": "save" }),
        );
        assert_eq!(summary, "Save the project and close tab tab-1");
        let (summary, _) = summarize_tool_call(
            "titer_close_tab",
            &serde_json::json!({ "tab_id": "tab-1", "save": "discard" }),
        );
        assert_eq!(summary, "Close tab tab-1 and discard unsaved changes");
        let (summary, _) =
            summarize_tool_call("titer_close_tab", &serde_json::json!({ "tab_id": "tab-1" }));
        assert_eq!(summary, "Close tab tab-1");
        // And the Settings tabs toggle says closing can save.
        let tabs = chat_tool_groups_for_settings(&HashSet::new())
            .into_iter()
            .find(|g| g.id == "tabs")
            .expect("tabs group");
        assert!(
            tabs.description.contains("save its project to its file"),
            "tabs description must disclose the close-tab save: {}",
            tabs.description
        );
        // Seq 744 secondary: the floating-note writes summarise by name,
        // not the generic fallback.
        let (summary, _) = summarize_tool_call(
            "titer_add_floating_note",
            &serde_json::json!({ "node_id": "g1", "text": "check" }),
        );
        assert_eq!(summary, "Add floating note on g1");
        let (summary, _) = summarize_tool_call(
            "titer_update_floating_note",
            &serde_json::json!({ "node_id": "g1", "note_id": "note_1", "text": "done" }),
        );
        assert_eq!(summary, "Update floating note note_1");
        let (summary, _) = summarize_tool_call(
            "titer_delete_floating_note",
            &serde_json::json!({ "node_id": "g1", "note_id": "note_1" }),
        );
        assert_eq!(summary, "Delete floating note note_1");
        // Seq 763: build/create graph rows read as plain labels, not
        // the generic fallback with raw key args. The graph type
        // rides the label (PR #95 review): the same summary is the
        // confirmation row, so graph types on one table must differ
        // before approval.
        let (summary, _) = summarize_tool_call(
            "titer_build_graph",
            &serde_json::json!({ "table_id": "t1", "graph_type": "xy-scatter" }),
        );
        assert_eq!(summary, "Build xy-scatter graph on t1");
        let (summary, _) = summarize_tool_call(
            "titer_create_graph",
            &serde_json::json!({ "table_id": "t1", "graph_type": "column-bar" }),
        );
        assert_eq!(summary, "Create column-bar graph on t1");
        let (summary, _) =
            summarize_tool_call("titer_build_graph", &serde_json::json!({ "table_id": "t1" }));
        assert_eq!(summary, "Build graph on t1");
        let (summary, _) = summarize_tool_call(
            "titer_read_graph",
            &serde_json::json!({ "graph_id": "g-viab" }),
        );
        assert_eq!(summary, "Read g-viab graph");
        // Sweep161: a preference set names key=<json value> in both
        // the summary and the key args — numeric and boolean values
        // included, not just enum strings — so the confirmation row
        // shows exactly what will change.
        let (summary, key) = summarize_tool_call(
            "titer_set_preference",
            &serde_json::json!({ "key": "pValueDigits", "value": 3 }),
        );
        assert_eq!(summary, "Set preference pValueDigits=3");
        assert_eq!(key, "pValueDigits=3");
        let (summary, key) = summarize_tool_call(
            "titer_set_preference",
            &serde_json::json!({ "key": "graphAlerts", "value": false }),
        );
        assert_eq!(summary, "Set preference graphAlerts=false");
        assert_eq!(key, "graphAlerts=false");
        let (summary, key) = summarize_tool_call(
            "titer_set_preference",
            &serde_json::json!({ "key": "noteFont", "value": "arial" }),
        );
        assert_eq!(summary, "Set preference noteFont=\"arial\"");
        assert_eq!(key, "noteFont=\"arial\"");
        // Sweep 162: an overlong (invalid, pre-validation) key/value
        // must not render unbounded in the confirmation row — both
        // the summary and the key args are truncated (120 chars +
        // the ellipsis truncate_str appends).
        let long = "x".repeat(500);
        let (summary, key) = summarize_tool_call(
            "titer_set_preference",
            &serde_json::json!({ "key": long, "value": long }),
        );
        assert!(summary.chars().count() <= 121, "summary bounded: {}", summary.len());
        assert!(key.chars().count() <= 121, "key args bounded: {}", key.len());
        assert!(summary.ends_with('…') && key.ends_with('…'));
        // The generic string-arg path is bounded the same way.
        let (summary, key) = summarize_tool_call(
            "titer_no_such_tool",
            &serde_json::json!({ "query": "y".repeat(500) }),
        );
        assert!(summary.chars().count() <= 121, "generic summary bounded");
        assert!(key.chars().count() <= 121, "generic key args bounded");
        assert!(summary.ends_with('…') && key.ends_with('…'));
        // The MCP activity log records the same value: call_args is
        // built inline in the async tool handler (no unit seam), so
        // pin its source — dropping `value` would log which key
        // changed but not to what (sweep161).
        let tools_graphs = include_str!("mcp/tools_graphs.rs");
        assert!(
            tools_graphs.contains(
                "let call_args = serde_json::json!({ \"project_id\": args.project_id, \"key\": args.key, \"value\": args.value });"
            ),
            "titer_set_preference call_args must log the value"
        );
    }

    #[test]
    fn tool_result_summaries_show_the_outcome() {
        assert_eq!(
            summarize_tool_result(
                "titer_read_table_summary",
                true,
                r#"{"table_id":"t1","rows":12,"columns":[{},{},{},{}]}"#
            ),
            "12 rows × 4 columns"
        );
        assert_eq!(
            summarize_tool_result("titer_run_analysis", true, r#"{"job_id":"job-1","status":"queued"}"#),
            "queued — job-1"
        );
        assert_eq!(
            summarize_tool_result("titer_list_projects", true, r#"[{"id":"project-1"},{"id":"project-2"}]"#),
            "2 items"
        );
        assert_eq!(
            summarize_tool_result("titer_list_projects", false, "No project is open in Titer yet."),
            "Failed: No project is open in Titer yet."
        );
        assert_eq!(summarize_tool_result("titer_list_projects", true, ""), "Done");
        // Seq 763: a JSON-object result with no plain outcome never
        // leaks raw JSON into the activity row — the row says "Done"
        // and the raw text rides the expandable detail.
        assert_eq!(
            summarize_tool_result(
                "titer_read_graph",
                true,
                r#"{"id":"g-viab","graph_type":"xy-scatter","options":{"title":"Viability"}}"#
            ),
            "Done"
        );
        // Plain-text results keep their first line.
        assert_eq!(
            summarize_tool_result("titer_build_graph", true, "Built graph g1\nmore"),
            "Built graph g1"
        );
        // PR #95 review: a partial outcome never flattens to "Done" —
        // feedback saved locally but not sent keeps its error, the
        // sharing-off shape says so, and graph/import warnings ride
        // the summary (appended to a plain outcome when there is one).
        assert_eq!(
            summarize_tool_result(
                "titer_send_feedback",
                true,
                r#"{"feedback_id":"fb-1","received":true,"sent":false,"sharing":"enabled","error":"The feedback server refused the report (HTTP 500)."}"#
            ),
            "Not sent — The feedback server refused the report (HTTP 500)."
        );
        assert_eq!(
            summarize_tool_result(
                "titer_send_feedback",
                true,
                r#"{"feedback_id":"fb-1","received":true,"sent":false,"sharing":"disabled","note":"sharing is off"}"#
            ),
            "Saved locally, not sent (sharing off)"
        );
        assert_eq!(
            summarize_tool_result(
                "titer_build_graph",
                true,
                r#"{"graph_id":"g1","warnings":["Linked analysis a1 is not computed yet."]}"#
            ),
            "Warning: Linked analysis a1 is not computed yet."
        );
        assert_eq!(
            summarize_tool_result(
                "titer_run_analysis",
                true,
                r#"{"job_id":"job-1","status":"queued","warnings":["first","second"]}"#
            ),
            "queued — job-1 · Warnings: first (+1 more)"
        );
        assert_eq!(
            summarize_tool_result("titer_read_graph", true, r#"{"error":{"message":"no such graph"}}"#),
            "Error: no such graph"
        );
        // Empty/absent partial-outcome fields stay plain "Done".
        assert_eq!(
            summarize_tool_result("titer_build_graph", true, r#"{"graph_id":"g1","warnings":[],"error":null}"#),
            "Done"
        );
    }

    #[test]
    fn create_graph_alias_cross_references_build_graph() {
        // Seq 763: both descriptions name each other, and the alias
        // carries the same input schema as its target.
        let tools = server().tool_router().list_all();
        let build = tools.iter().find(|t| t.name == "titer_build_graph").expect("build tool");
        let create = tools.iter().find(|t| t.name == "titer_create_graph").expect("alias tool");
        let build_desc = build.description.as_deref().unwrap_or("");
        let create_desc = create.description.as_deref().unwrap_or("");
        assert!(build_desc.contains("titer_create_graph"), "{build_desc}");
        assert!(create_desc.contains("Alias of titer_build_graph"), "{create_desc}");
        assert_eq!(build.input_schema, create.input_schema, "alias schema matches target");
        assert_eq!(
            build.annotations.as_ref().and_then(|a| a.read_only_hint),
            create.annotations.as_ref().and_then(|a| a.read_only_hint),
        );
    }

    #[test]
    fn wide_table_page_survives_the_chat_cut_structured() {
        // Low #170: 100 columns of summaries blow past the chat cap
        // before `values` starts; the cut must keep the page (valid
        // JSON, rows present, next_offset recomputed), not the head.
        let columns: Vec<serde_json::Value> = (0..100)
            .map(|i| {
                serde_json::json!({
                    "name": format!("Column {i}"),
                    "role": "y",
                    "numeric_values": 1000,
                    "missing_values": 0,
                    "range": {"min": 0.0, "max": 1.0, "mean": 0.5},
                    "pad": "x".repeat(120),
                })
            })
            .collect();
        let rows: Vec<serde_json::Value> = (0..5)
            .map(|r| {
                serde_json::json!({
                    "row": r,
                    "cells": ["r", "1.5", "2.5"],
                })
            })
            .collect();
        let payload = serde_json::json!({
            "table_id": "t1",
            "name": "Wide",
            "columns": columns,
            "values": {
                "rows_returned": 5,
                "rows_total": 50,
                "offset": 0,
                "truncated": true,
                "next_offset": 5,
                "rows": rows,
            },
        })
        .to_string();
        assert!(payload.chars().count() > CHAT_TOOL_RESULT_TRUNCATE_CHARS);
        let out = truncate_tool_result(&payload);
        assert!(out.chars().count() <= CHAT_TOOL_RESULT_TRUNCATE_CHARS, "{}", out.len());
        let parsed: serde_json::Value = serde_json::from_str(&out).expect("valid JSON");
        let kept = parsed["values"]["rows"].as_array().expect("rows kept");
        assert!(!kept.is_empty(), "{out}");
        assert_eq!(parsed["columns"][0]["name"], "Column 0", "{out}");
        assert!(parsed["columns"][0].get("range").is_none(), "summaries reduced: {out}");
        assert_eq!(
            parsed["values"]["rows_returned"].as_u64().unwrap() as usize,
            kept.len(),
            "{out}"
        );
        assert_eq!(
            parsed["values"]["next_offset"].as_u64().unwrap() as usize,
            kept.len(),
            "next page must start at the first omitted row: {out}"
        );
        // CR on #229: cells_returned is recomputed from the retained
        // rows (3 cells each), never the producer's stale count.
        assert_eq!(
            parsed["values"]["cells_returned"].as_u64().unwrap() as usize,
            kept.len() * 3,
            "{out}"
        );
    }

    #[test]
    fn table_page_with_no_fitting_row_emits_no_next_offset() {
        // Sweep 131 Low #10: a row too wide for the cap at any cell
        // cut must not emit next_offset == offset (the caller would
        // re-read the same page forever).
        let cells: Vec<serde_json::Value> = (0..500).map(|_| serde_json::json!("x".repeat(100))).collect();
        let payload = serde_json::json!({
            "table_id": "t1",
            "columns": [{"name": "A"}],
            "values": {
                "rows_returned": 1,
                "rows_total": 10,
                "offset": 3,
                "truncated": true,
                "next_offset": 4,
                "rows": [{"row": 3, "cells": cells}],
            },
        })
        .to_string();
        let out = truncate_tool_result(&payload);
        let parsed: serde_json::Value = serde_json::from_str(&out).expect("valid JSON");
        assert_eq!(parsed["values"]["rows_returned"], 0, "{out}");
        assert_eq!(parsed["values"]["truncated"], true, "{out}");
        assert!(parsed["values"].get("next_offset").is_none(), "no looping cursor: {out}");
    }

    #[test]
    fn tool_results_truncate_at_the_cap_with_a_note() {
        let long = "x".repeat(CHAT_TOOL_RESULT_TRUNCATE_CHARS + 100);
        let truncated = truncate_tool_result(&long);
        assert!(truncated.chars().count() > CHAT_TOOL_RESULT_TRUNCATE_CHARS);
        assert!(truncated.contains("truncated to 8000 characters"));
        assert_eq!(truncate_tool_result("short"), "short");
    }

    #[tokio::test]
    async fn chat_tool_runner_dispatches_a_read_only_tool_in_process() {
        // The spike, through the chat's own runner: a snapshot in, the
        // project list out — no HTTP, no MCP server running.
        let state = McpState::default();
        state.seed_snapshot_for_test(
            "project-1",
            serde_json::json!({
                "filePath": "/tmp/Dose.hlx",
                "revision": 1,
                "nodes": {
                    "t1": {
                        "id": "t1", "type": "table", "name": "Dose", "parentId": null, "tableType": "xy",
                        "data": {
                            "columns": ["", "Dose [nM]", "Response"],
                            "rows": [["1", "0.1", "12"], ["2", "1", "45"], ["3", "10", "88"]],
                        }
                    },
                    "a1": {
                        "id": "a1", "type": "analysis", "name": "Dose-response fit",
                        "parentId": "t1", "analysisType": "nonlinear-regression"
                    },
                }
            }),
        );
        let mut runner = ChatToolRunner::new(state);
        let (ok, text) = runner.call("titer_list_projects", serde_json::json!({}), "project-1").await;
        assert!(ok, "{text}");
        assert!(text.contains("project-1"), "{text}");
        assert!(text.contains("Dose-response fit"), "{text}");
        // The call is pinned to the chat window: a project_id naming
        // another window is overridden, never acted on.
        let (ok, text) = runner
            .call("titer_list_tables", serde_json::json!({ "project_id": "project-2" }), "project-1")
            .await;
        assert!(ok, "{text}");
        assert!(text.contains("Dose"), "{text}");
        // A read against a table id returns its shape. The leading ""
        // column is the row-label column, not a data column, so a
        // 3-wide table reads as 2 columns.
        let (ok, text) = runner
            .call("titer_read_table_summary", serde_json::json!({ "table_id": "t1" }), "project-1")
            .await;
        assert!(ok, "{text}");
        assert_eq!(summarize_tool_result("titer_read_table_summary", ok, &text), "3 rows × 2 columns");
        // An unknown tool is a tool-level error, never a dispatch.
        let (ok, text) = runner.call("titer_no_such_tool", serde_json::json!({}), "project-1").await;
        assert!(!ok);
        assert!(text.contains("tool not found"), "{text}");
        runner.shutdown().await;
    }

    #[tokio::test]
    async fn chat_tool_runner_without_a_snapshot_reports_no_project() {
        // No snapshot published: the listing succeeds and answers with
        // an empty list instead of failing the dispatch.
        let mut runner = ChatToolRunner::new(McpState::default());
        let (ok, text) = runner.call("titer_list_projects", serde_json::json!({}), "project-1").await;
        assert!(ok, "{text}");
        let value = serde_json::from_str::<serde_json::Value>(&text).expect("json listing");
        assert_eq!(value.get("projects").and_then(|v| v.as_array()).map(|a| a.len()), Some(0));
        runner.shutdown().await;
    }

    #[tokio::test]
    async fn tool_confirmation_resolves_and_a_late_answer_is_a_no_op() {
        let _lock = CONFIRM_TEST_LOCK.lock().await;
        let cancel = CancellationToken::new();
        let request_id = "req-1";
        let call_id = "call-1";
        // Approve: the waiter returns true and the entry is gone.
        let waiter = tokio::spawn(async move { wait_for_tool_confirm(request_id, call_id, &cancel).await });
        // Give the waiter a moment to register.
        tokio::time::sleep(Duration::from_millis(100)).await;
        assert_eq!(pending_confirmations(), 1);
        resolve_tool_confirm(request_id, call_id, true);
        assert_eq!(waiter.await.expect("waiter joins"), ToolConfirmOutcome::Approved);
        assert_eq!(pending_confirmations(), 0);
        // A second answer for the same call is a no-op, not a panic.
        resolve_tool_confirm(request_id, call_id, false);
        assert_eq!(pending_confirmations(), 0);
    }

    #[tokio::test]
    async fn tool_confirmation_times_out_as_timed_out_not_declined_and_cleans_up() {
        let _lock = CONFIRM_TEST_LOCK.lock().await;
        // Seq 691: an unanswered confirm is TimedOut, never Declined —
        // the model must not report a decline nobody made. The 60 s
        // production wait is shortened here via the timeout parameter.
        let cancel = CancellationToken::new();
        let waiter = tokio::spawn(async move {
            wait_for_tool_confirm_with_timeout("req-2", "call-2", &cancel, Duration::from_millis(50)).await
        });
        assert_eq!(waiter.await.expect("waiter joins"), ToolConfirmOutcome::TimedOut);
        assert_eq!(pending_confirmations(), 0, "the timed-out wait must not linger");
        // A late answer after the timeout is a no-op.
        resolve_tool_confirm("req-2", "call-2", true);
        assert_eq!(pending_confirmations(), 0);
        // Dropping a waiter (task abandoned) also removes the entry.
        let cancel = CancellationToken::new();
        let waiter =
            tokio::spawn(async move { wait_for_tool_confirm("req-2b", "call-2b", &cancel).await });
        tokio::time::sleep(Duration::from_millis(100)).await;
        assert_eq!(pending_confirmations(), 1);
        waiter.abort();
        let _ = waiter.await;
        tokio::time::sleep(Duration::from_millis(100)).await;
        assert_eq!(pending_confirmations(), 0);
    }

    #[tokio::test]
    async fn tool_confirmation_explicit_cancel_is_declined() {
        let _lock = CONFIRM_TEST_LOCK.lock().await;
        let cancel = CancellationToken::new();
        let waiter = tokio::spawn(async move { wait_for_tool_confirm("req-4", "call-4", &cancel).await });
        tokio::time::sleep(Duration::from_millis(100)).await;
        resolve_tool_confirm("req-4", "call-4", false);
        assert_eq!(waiter.await.expect("waiter joins"), ToolConfirmOutcome::Declined);
        assert_eq!(pending_confirmations(), 0);
    }

    #[tokio::test]
    async fn tool_confirmation_stop_cancels_the_wait_as_stopped_not_declined() {
        let _lock = CONFIRM_TEST_LOCK.lock().await;
        let cancel = CancellationToken::new();
        let canceller = cancel.clone();
        let waiter = tokio::spawn(async move { wait_for_tool_confirm("req-3", "call-3", &canceller).await });
        tokio::time::sleep(Duration::from_millis(100)).await;
        cancel.cancel();
        assert_eq!(
            waiter.await.expect("waiter joins"),
            ToolConfirmOutcome::Stopped,
            "Stop must end the wait as stopped, not declined"
        );
        assert_eq!(pending_confirmations(), 0);
    }

    #[test]
    fn tool_call_dedupe_key_collapses_identical_calls_only() {
        // Seq 691: five emissions of the same call (distinct call ids,
        // same name + arguments) are one logical call. Key order in
        // the arguments object must not matter; different arguments,
        // different tools, and different array order must.
        let a = tool_call_dedupe_key(
            "titer_send_feedback",
            &serde_json::json!({ "summary": "hi", "detail": { "x": 1, "y": [1, 2] } }),
        );
        let b = tool_call_dedupe_key(
            "titer_send_feedback",
            &serde_json::json!({ "detail": { "y": [1, 2], "x": 1 }, "summary": "hi" }),
        );
        assert_eq!(a, b, "same name + arguments collapse regardless of key order");
        let other_args = tool_call_dedupe_key(
            "titer_send_feedback",
            &serde_json::json!({ "summary": "different", "detail": { "x": 1, "y": [1, 2] } }),
        );
        assert_ne!(a, other_args, "different arguments are a different call");
        let other_tool = tool_call_dedupe_key(
            "titer_list_tables",
            &serde_json::json!({ "summary": "hi", "detail": { "x": 1, "y": [1, 2] } }),
        );
        assert_ne!(a, other_tool, "a different tool is a different call");
        let reordered_array = tool_call_dedupe_key(
            "titer_send_feedback",
            &serde_json::json!({ "summary": "hi", "detail": { "x": 1, "y": [2, 1] } }),
        );
        assert_ne!(a, reordered_array, "array order is significant");
        assert_eq!(
            tool_call_dedupe_key("titer_list_tables", &serde_json::json!({})),
            tool_call_dedupe_key("titer_list_tables", &serde_json::json!({})),
            "argument-free duplicates collapse too"
        );
        // PR #95 review: build/create graph are one operation, so a
        // consecutive repeat under the alias keys alike (a decline
        // covers both names); different arguments still differ.
        let graph_args = serde_json::json!({ "table_id": "t1", "graph_type": "xy-scatter" });
        assert_eq!(
            tool_call_dedupe_key("titer_build_graph", &graph_args),
            tool_call_dedupe_key("titer_create_graph", &graph_args),
            "the graph alias canonicalises for dedupe"
        );
        assert_ne!(
            tool_call_dedupe_key("titer_build_graph", &graph_args),
            tool_call_dedupe_key(
                "titer_create_graph",
                &serde_json::json!({ "table_id": "t1", "graph_type": "column-bar" })
            ),
            "a different graph type under the alias is a different call"
        );
    }

    #[test]
    fn chat_tool_group_records_round_trip_through_the_file_format() {
        // The persistence shape: a missing record is a fresh install
        // and reads as the default groups (seq 719); a malformed
        // record reads as empty; unknown groups are dropped; an
        // explicit empty list is honoured.
        let dir = std::env::temp_dir().join(format!("titer-chat-tools-{}-round-trip", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("scratch dir");
        assert_eq!(
            read_chat_tool_groups(&dir),
            CHAT_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect::<HashSet<_>>(),
            "missing record defaults read/analyses groups on"
        );
        std::fs::write(dir.join(CHAT_TOOLS_FILE), "not json").expect("garbage record");
        assert!(read_chat_tool_groups(&dir).is_empty());
        let groups: HashSet<String> = ["tables".to_string(), "no-such-group".to_string()].into_iter().collect();
        write_chat_tool_groups(&dir, &groups).expect("write record");
        assert_eq!(read_chat_tool_groups(&dir), ["tables".to_string()].into_iter().collect());
        let empty: HashSet<String> = HashSet::new();
        write_chat_tool_groups(&dir, &empty).expect("write empty record");
        assert!(read_chat_tool_groups(&dir).is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
