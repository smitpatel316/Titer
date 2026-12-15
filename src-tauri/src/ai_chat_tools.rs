// MCP tools in the in-app AI chat (2.0.20).
//
// The chat backend offers a subset of the 108 MCP tools to the model and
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
/// code execution by the model is out of scope.
pub const CHAT_NEVER_OFFERED: &[&str] = &["titer_run_script"];

/// Read-only, but an external side effect (it files a Plane issue): never
/// in the default set. Available only when its group is enabled, and
/// still confirmed per call.
pub const CHAT_EXCLUDED_FROM_DEFAULT: &[&str] = &["titer_send_feedback"];

/// Cloud writes leave the machine; always Tier 4 even when not
/// annotated destructive.
const CHAT_CLOUD_WRITE_TOOLS: &[&str] =
    &["titer_cloud_upload_new", "titer_cloud_create_folder", "titer_cloud_move"];

/// The persisted chat-tool record: which allowlist groups the user
/// enabled for the chat (Tier 3/4 tools). Lives next to the MCP
/// allowlist, same `{"groups": [...], "ts": ...}` shape.
const CHAT_TOOLS_FILE: &str = "chat-tools.json";

/// The chat tool groups a fresh install starts with (seq 719: tools
/// available to the AI chat by default, always). Read + analyses on —
/// on top of the always-offered read/analysis default set, this
/// offers the analyses group's Tier 3 tools (freeze, clone, simulate,
/// apply method/wand, …), still confirmed per call. Destructive,
/// export, cloud, feedback and every other mutating group stay
/// opt-in: only an explicit Settings choice enables them, and Tier 4
/// calls are confirmed per call even then.
pub const CHAT_DEFAULT_GROUPS: &[&str] = &["read", "read_more", "discovery", "analyses"];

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
/// and 3 analysis), then 30 with titer_recommend_tests, now 28 read-only
/// and 3 analysis = 31 default tools with titer_read_floating_notes. The
/// computed set is authoritative.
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
/// tool in the groups the user enabled, minus `titer_run_script`
/// (never offered). Sorted.
pub fn chat_offered_tool_names(
    server: &TiterMcpServer,
    enabled_groups: &HashSet<String>,
) -> Vec<String> {
    let mut offered: HashSet<String> = chat_default_tool_names(server).into_iter().collect();
    for group in ALLOWLIST_GROUPS.iter().filter(|g| enabled_groups.contains(g.id)) {
        for tool in group.tools {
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
    let key_args = args
        .as_object()
        .map(|obj| {
            obj.iter()
                .filter(|(k, _)| *k != "project_id")
                .filter_map(|(_, v)| v.as_str())
                .take(2)
                .collect::<Vec<_>>()
                .join(", ")
        })
        .unwrap_or_default();
    let summary = match name {
        "titer_list_projects" => "List projects".to_string(),
        "titer_list_tables" => "List tables".to_string(),
        "titer_list_tabs" => "List tabs".to_string(),
        "titer_list_jobs" => "List jobs".to_string(),
        "titer_list_backups" => "List backups".to_string(),
        "titer_list_layouts" => "List layouts".to_string(),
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
        "titer_cloud_status" => "Check cloud status".to_string(),
        "titer_cloud_list" => "List cloud files".to_string(),
        "titer_cloud_metadata" => "Read cloud file details".to_string(),
        "titer_cloud_revisions" => "List cloud file revisions".to_string(),
        _ => {
            let display = name.strip_prefix("titer_").unwrap_or(name).replace('_', " ");
            if key_args.is_empty() { display } else { format!("{display} ({key_args})") }
        }
    };
    (summary, key_args)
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
/// note that it was truncated.
pub fn truncate_tool_result(text: &str) -> String {
    if text.chars().count() <= CHAT_TOOL_RESULT_TRUNCATE_CHARS {
        text.to_string()
    } else {
        let truncated: String = text.chars().take(CHAT_TOOL_RESULT_TRUNCATE_CHARS).collect();
        format!("{truncated}\n[…truncated to {CHAT_TOOL_RESULT_TRUNCATE_CHARS} characters]")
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

/// The enabled groups from the persisted record: the `groups` array,
/// with unknown ids dropped. No record yet (fresh install, or no
/// Settings visit) reads as `CHAT_DEFAULT_GROUPS` (seq 719); an
/// explicit record is honoured as written, empty included — a user
/// who turned every group off stays off. A malformed record reads as
/// empty rather than silently widening what the chat may do, and so
/// does a record that exists but cannot be read (sweep 117): only a
/// genuinely missing record is a fresh install, so only `NotFound`
/// earns the defaults — a permission error or invalid UTF-8 over an
/// explicit opt-out must not re-enable the analyses group.
fn read_chat_tool_groups(dir: &Path) -> HashSet<String> {
    let text = match std::fs::read_to_string(dir.join(CHAT_TOOLS_FILE)) {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            return CHAT_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect();
        }
        Err(_) => return HashSet::new(),
    };
    let Ok(value) = serde_json::from_str::<serde_json::Value>(&text) else {
        return HashSet::new();
    };
    let Some(groups) = value.get("groups").and_then(|v| v.as_array()) else {
        return HashSet::new();
    };
    groups
        .iter()
        .filter_map(|v| v.as_str())
        .filter(|id| ALLOWLIST_GROUPS.iter().any(|g| g.id == *id))
        .map(str::to_string)
        .collect()
}

fn write_chat_tool_groups(dir: &Path, groups: &HashSet<String>) -> Result<(), String> {
    let mut sorted: Vec<&String> = groups.iter().collect();
    sorted.sort();
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let record = serde_json::json!({ "groups": sorted, "ts": ts });
    let text = serde_json::to_string(&record).map_err(|e| e.to_string())?;
    std::fs::write(dir.join(CHAT_TOOLS_FILE), text).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(dir.join(CHAT_TOOLS_FILE), std::fs::Permissions::from_mode(0o600));
    }
    Ok(())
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

/// Read the chat tool settings (Settings → AI Connections).
#[tauri::command]
pub fn ai_chat_tools_settings(
    app: tauri::AppHandle,
    state: tauri::State<'_, McpState>,
) -> Result<ChatToolSettings, String> {
    let dir = state.ensure_dir(&app)?;
    let enabled = read_chat_tool_groups(&dir);
    let groups = ALLOWLIST_GROUPS
        .iter()
        .map(|g| ChatToolGroup {
            id: g.id.to_string(),
            label: g.label.to_string(),
            description: g.description.to_string(),
            tools: g.tools.iter().map(|t| t.to_string()).collect(),
            enabled: enabled.contains(g.id),
        })
        .collect();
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
        .filter(|id| ALLOWLIST_GROUPS.iter().any(|g| g.id == *id))
        .collect();
    write_chat_tool_groups(&dir, &enabled)?;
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
        // accident. (Design §2 says 28; the source has 27 read-only
        // tools, so the computed default is 29 — see the note on
        // chat_default_tool_names.)
        let names = chat_default_tool_names(&server());
        assert_eq!(
            names,
            vec![
                "titer_apply_flow_gates",
                "titer_cloud_list",
                "titer_cloud_metadata",
                "titer_cloud_revisions",
                "titer_cloud_status",
                "titer_get_analysis_params",
                "titer_list_backups",
                "titer_list_flow_gates",
                "titer_list_jobs",
                "titer_list_layouts",
                "titer_list_plugin_analyses",
                "titer_list_projects",
                "titer_list_regenerable_graphs",
                "titer_list_tables",
                "titer_list_tabs",
                "titer_project_summary",
                "titer_read_activity",
                "titer_read_error_log",
                "titer_read_figure",
                "titer_read_floating_notes",
                "titer_read_graph",
                "titer_read_info_sheet",
                "titer_read_job",
                "titer_read_results",
                "titer_read_table_summary",
                "titer_recommend_tests",
                "titer_rerun_analysis",
                "titer_run_analysis",
                "titer_run_plugin_analysis",
                "titer_sample_size_power",
                "titer_search",
            ]
        );
    }

    #[test]
    fn all_router_tools_convert_to_typed_genai_tools() {
        // Every one of the 108 converts, and every converted schema is
        // a JSON object with type "object" — the MCP side already pins
        // the output schemas; this pins the input side the model sees.
        let tools = chat_tools_for_request(&server(), &HashSet::new(), AiProvider::OpenAi);
        assert_eq!(tools.len(), 31, "the default set converts whole");
        for tool in &tools {
            let schema = tool.schema.as_ref().expect("every tool carries a schema");
            assert_eq!(schema.get("type").and_then(|v| v.as_str()), Some("object"), "{}", tool.name);
        }
        // The full router converts too, not just the default set.
        let all = server().tool_router().list_all();
        assert_eq!(all.len(), 108, "the router still carries 108 tools");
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
        let all_groups: HashSet<String> = ALLOWLIST_GROUPS.iter().map(|g| g.id.to_string()).collect();
        let tools = chat_tools_for_request(&server(), &all_groups, AiProvider::Gemini);
        assert_eq!(tools.len(), 107, "every offered tool converts for Gemini");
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
    fn run_script_is_never_offered_even_with_every_group_enabled() {
        let all_groups: HashSet<String> = ALLOWLIST_GROUPS.iter().map(|g| g.id.to_string()).collect();
        let offered = chat_offered_tool_names(&server(), &all_groups);
        assert!(!offered.contains(&"titer_run_script".to_string()), "run_script must never be offered");
        assert_eq!(offered.len(), 107, "every other tool is offered with all groups on");
        // And the default set never contains it either.
        assert!(!chat_default_tool_names(&server()).contains(&"titer_run_script".to_string()));
    }

    #[test]
    fn fresh_install_chat_groups_default_read_and_analyses_on_destructive_opt_in() {
        // Seq 719: no chat-tools record yet (fresh install) defaults
        // the read + analyses groups on; destructive/export/cloud and
        // the other mutating groups stay opt-in. An explicit record —
        // empty included — is honoured as written.
        let dir = std::env::temp_dir().join(format!("titer-chat-tools-719-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        let fresh = read_chat_tool_groups(&dir);
        assert_eq!(
            fresh,
            ["read", "read_more", "discovery", "analyses"].iter().map(|g| g.to_string()).collect::<HashSet<_>>(),
            "fresh install defaults read/analyses groups on"
        );
        for opt_in in ["destructive", "export", "cloud", "feedback", "project", "tables", "graphs", "tabs", "flow"] {
            assert!(!fresh.contains(opt_in), "{opt_in} must stay opt-in");
        }
        // The fresh-install offered set: the default read/analysis set
        // plus the analyses group's tools — and no Tier 4 tool at all,
        // so nothing destructive is offered without an explicit opt-in.
        let offered = chat_offered_tool_names(&server(), &fresh);
        let tiers = chat_tool_tiers(&server());
        for name in &offered {
            assert_ne!(tiers[name], ChatToolTier::Destructive, "{name} must not be offered by default");
        }
        assert!(!offered.contains(&"titer_run_script".to_string()));
        assert!(!offered.contains(&"titer_send_feedback".to_string()));
        assert!(!offered.contains(&"titer_delete_node".to_string()));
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
