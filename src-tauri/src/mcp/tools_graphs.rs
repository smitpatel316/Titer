use super::*;
use rmcp::{handler::server::wrapper::Parameters, tool, tool_router, Json};
use std::time::Duration;

/// Largest floating-note sheet coordinate (px) the tools accept: past
/// it the overflow-hidden notes layer would pin the note unreachable
/// (sweep 114). Mirrors `FLOATING_NOTE_COORD_MAX` in mcp-graphs.ts.
const FLOATING_NOTE_COORD_MAX: f64 = 100_000.0;

#[tool_router(router = tools_graphs, vis = "pub(super)")]
impl TiterMcpServer {
    // ── Graphs, figures, info sheets (L6, inventory §3.4) ──────────
    // Each tool enqueues a job for the target window's frontend
    // dispatcher (`build-graph`, `update-graph`, …) and waits for its
    // outcome — the dispatcher is the authority (it has the live store
    // and `GRAPH_OPTIONS_BY_TABLE`), so Rust passes the free-form
    // `options` / `layout` / `info` through as job args. The Activity
    // log records the ids and whether those objects were given, never
    // their contents (a title is the user's text).

    /// Build a graph on a table. `graph_type` must be offered for the
    /// table's type, or the error names the valid types. `options` is a
    /// partial GraphOptions over the type's defaults. Synchronous — the
    /// builders are pure TS over table data + cached results. `warnings`
    /// says when a linked analysis is not computed yet. `source_table_ids`
    /// adds further tables of the same type, whose data sets the graph
    /// also plots (one graph from multiple tables).
    #[tool(
        name = "titer_build_graph",
        description = "Build a graph on a table: graph_type must be offered for the table's type (otherwise the error names the valid types); options is a partial GraphOptions over the type's defaults (titles, axis limits, linked analyses, palette by built-in name or { name, kind, colors }); name overrides the display name; source_table_ids adds further tables of the same type whose data sets the graph also plots. A flow graph (flow-dot-plot, flow-density-plot, flow-contour-plot, flow-pseudocolor-plot, flow-histogram) takes a flow sample's id as table_id instead — the graph is parented under the sample it plots (FlowJo must be on); options names its parameters (flowXParam, flowYParam) and populations (flowPopulationId, flowPopulationIds for histogram overlays), defaulting to the sample's first two parameters. Warnings says when a linked analysis is not computed yet. Also available as titer_create_graph, an identical alias.",
        annotations(
            title = "Build graph",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn build_graph(
        &self,
        Parameters(args): Parameters<BuildGraphArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        self.build_graph_named("titer_build_graph", args).await
    }

    /// Alias of `titer_build_graph` (seq 763): models reach for the
    /// "create" verb, so both names build the same graph with the
    /// same arguments, validation, and result. The activity log
    /// records the name actually called.
    #[tool(
        name = "titer_create_graph",
        description = "Alias of titer_build_graph — identical arguments, validation, and result: build a graph on a table (graph_type must be offered for the table's type; options is a partial GraphOptions over the type's defaults; source_table_ids adds further tables of the same type). Prefer either name; titer_build_graph carries the full description, including flow graphs.",
        annotations(
            title = "Create graph",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn create_graph(
        &self,
        Parameters(args): Parameters<BuildGraphArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        self.build_graph_named("titer_create_graph", args).await
    }

    /// List the graphs a Prism import can regenerate (seq 291): the
    /// import-time proposals for this project — the same plans the
    /// "Regenerate graphs…" preview shows. Read-only. Errors when the
    /// project has no plans (not a Prism import, or already consumed by
    /// a regenerate run). In the graphs allowlist group.
    #[tool(
        name = "titer_list_regenerable_graphs",
        description = "List the graphs a Prism import can regenerate: the import-time proposals for this project (proposal_id, Prism title, source table, proposed graph type, error bars, linked analysis, origin sidecar/heuristic, Prism layouts the graph is linked into, whether reconstructible and why not). Read-only; errors when the project has no import-time plans (not a Prism import, or already consumed by a regenerate run).",
        annotations(
            title = "List regenerable graphs",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn list_regenerable_graphs(
        &self,
        Parameters(args): Parameters<ListRegenerableGraphsArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job = self.state.enqueue_job(&project_id, "list-regenerable-graphs", serde_json::json!({}), serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "Listing the regenerable graphs finished without reporting them.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Listing the regenerable graphs failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_list_regenerable_graphs", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_list_regenerable_graphs", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Regenerate the graphs a Prism import can rebuild (seq 291): one
    /// decision per proposal is REQUIRED — no "create all", no undecided
    /// proposal, unknown ids rejected. Synchronous — the builders are
    /// pure TS. In the graphs allowlist group (write tool).
    #[tool(
        name = "titer_regenerate_graphs",
        description = "Regenerate the graphs a Prism import can rebuild: decisions is one { proposal_id, action confirm|skip, overrides? } per proposal from titer_list_regenerable_graphs — no create-all, no undecided proposal, unknown ids rejected. overrides changes the proposal's graph_type, error, name or linked_analysis_id (null clears the link). Prism layouts whose graphs are confirmed rebuild as figures (returned under figures). Synchronous. A completed run consumes the plans.",
        annotations(
            title = "Regenerate graphs",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn regenerate_graphs(
        &self,
        Parameters(args): Parameters<RegenerateGraphsArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "decisions": args.decisions });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "decisions": args.decisions });
            let job = self.state.enqueue_job(&project_id, "regenerate-graphs", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "Regenerating the graphs finished without reporting what it built.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Regenerating the graphs failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_regenerate_graphs", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_regenerate_graphs", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// List the project's saved graph layouts (seq 459, surfaced seq
    /// 634): each layout's id, name and the style it carries, in saved
    /// order. The discovery call before `titer_apply_layout` /
    /// `titer_rename_layout` / `titer_update_layout` / `titer_delete_layout`.
    #[tool(
        name = "titer_list_layouts",
        description = "List the project's saved graph layouts: each one's id, name and the style it carries (colours, fonts, axis labels, legend position, symbol/line styles), in saved order. Ask this before titer_apply_layout, titer_rename_layout, titer_update_layout or titer_delete_layout instead of guessing an id. Layouts are per-project, never global.",
        annotations(
            title = "List layouts",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn list_layouts(
        &self,
        Parameters(args): Parameters<ListLayoutsArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let list_args = serde_json::json!({ "project_id": args.project_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job = self.state.enqueue_job(&project_id, "list-layouts", serde_json::json!({}), serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status != JobStatus::Done {
                return Err(done.error.unwrap_or_else(|| "Listing the saved layouts failed.".to_string()));
            }
            done.result.ok_or_else(|| "The list finished without reporting a result.".to_string())
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_list_layouts", list_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_list_layouts", list_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Save a graph's style as a named layout in this project (seq 459,
    /// surfaced seq 634): the colours, fonts, axis labels, legend
    /// position and symbol/line styles of the graph, as a copy — editing
    /// the graph later never changes the layout. A duplicate name is
    /// numbered ("Journal (2)"), never refused; the result carries the
    /// stored name and the new layout's id.
    #[tool(
        name = "titer_save_layout",
        description = "Save a graph's style as a named layout in this project: the colours, fonts, axis labels, legend position and symbol/line styles of the graph, as a copy. A duplicate name is numbered (\"Journal (2)\"), never refused; the result carries the stored name and the new layout's id.",
        annotations(
            title = "Save layout",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn save_layout(
        &self,
        Parameters(args): Parameters<SaveLayoutArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "graph_id": args.graph_id, "name": args.name });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "graph_id": args.graph_id, "name": args.name });
            let job = self.state.enqueue_job(&project_id, "save-layout", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The layout save finished without reporting its layout.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Saving the layout failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_save_layout", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_save_layout", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Apply a saved layout to a graph (seq 459, surfaced seq 634): the
    /// graph takes the layout's style, axis labels included; everything
    /// else (data sets, scales, ranges, fits, title) stays as it was.
    #[tool(
        name = "titer_apply_layout",
        description = "Apply a saved layout to a graph: the graph takes the layout's style (colours, fonts, axis labels, legend position, symbol/line styles). Everything else — data sets, scales, ranges, fits, title — stays as it was. Ask titer_list_layouts for the layout's id first. Built-in layouts are also accepted by id (builtin:publication, builtin:grayscale-print, builtin:presentation); applying one keeps the graph's axis labels, and built-ins cannot be renamed, re-captured or deleted.",
        annotations(
            title = "Apply layout",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn apply_layout(
        &self,
        Parameters(args): Parameters<ApplyLayoutArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "layout_id": args.layout_id, "graph_id": args.graph_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "layout_id": args.layout_id, "graph_id": args.graph_id });
            let job = self.state.enqueue_job(&project_id, "apply-layout", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The layout apply finished without reporting its graph.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Applying the layout failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_apply_layout", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_apply_layout", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Rename a saved layout (seq 459, surfaced seq 634). A blank name
    /// is refused; the graphs that used the layout keep their style —
    /// a rename never touches them.
    #[tool(
        name = "titer_rename_layout",
        description = "Rename a saved layout. A blank name is refused. Renaming never touches the graphs that used the layout.",
        annotations(
            title = "Rename layout",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn rename_layout(
        &self,
        Parameters(args): Parameters<RenameLayoutArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "layout_id": args.layout_id, "name": args.name });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "layout_id": args.layout_id, "name": args.name });
            let job = self.state.enqueue_job(&project_id, "rename-layout", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The layout rename finished without reporting its layout.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Renaming the layout failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_rename_layout", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_rename_layout", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Re-capture a saved layout from a graph's current style (seq 459,
    /// surfaced seq 634): the layout takes the graph's style as it is
    /// now; graphs that already used the layout keep their old style.
    #[tool(
        name = "titer_update_layout",
        description = "Re-capture a saved layout from a graph's current style: the layout takes the graph's style as it is now. Graphs that already used the layout keep their old style — re-apply it to refresh them.",
        annotations(
            title = "Update layout",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn update_layout(
        &self,
        Parameters(args): Parameters<UpdateLayoutArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "layout_id": args.layout_id, "graph_id": args.graph_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "layout_id": args.layout_id, "graph_id": args.graph_id });
            let job = self.state.enqueue_job(&project_id, "update-layout", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The layout update finished without reporting its layout.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Updating the layout failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_update_layout", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_update_layout", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Delete a saved layout (seq 459, surfaced seq 634): the graphs
    /// that used it keep their style.
    #[tool(
        name = "titer_delete_layout",
        description = "Delete a saved layout. The graphs that used it keep their style.",
        annotations(
            title = "Delete layout",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn delete_layout(
        &self,
        Parameters(args): Parameters<DeleteLayoutArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "layout_id": args.layout_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "layout_id": args.layout_id });
            let job = self.state.enqueue_job(&project_id, "delete-layout", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The layout delete finished without reporting its layout.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Deleting the layout failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_delete_layout", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_delete_layout", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    // ── Tabs (TITER-468, surfaced seq 468) ──────────────────────────
    // One tab holds one project; the tools address the window through
    // the resolved project, like the layout tools. The list is the
    // discovery call before `titer_close_tab` / `titer_activate_tab`.

    /// List the window's open tabs (TITER-468, surfaced seq 468): each
    /// tab's id, title, file path and dirty flag, in tab-bar order, with
    /// the active tab named. The discovery call before `titer_close_tab`
    /// / `titer_activate_tab`.
    #[tool(
        name = "titer_list_tabs",
        description = "List the window's open tabs: each one's id, title, file path and dirty flag, in tab-bar order, with the active tab named. Ask this before titer_close_tab or titer_activate_tab instead of guessing an id. One tab holds one project; tabs are per-window.",
        annotations(
            title = "List tabs",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn list_tabs(&self, Parameters(args): Parameters<ListTabsArgs>) -> Result<Json<serde_json::Value>, String> {
        let list_args = serde_json::json!({ "project_id": args.project_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job = self.state.enqueue_job(&project_id, "list-tabs", serde_json::json!({}), serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status != JobStatus::Done {
                return Err(done.error.unwrap_or_else(|| "Listing the tabs failed.".to_string()));
            }
            done.result.ok_or_else(|| "The list finished without reporting a result.".to_string())
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_list_tabs", list_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_list_tabs", list_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Open a new blank tab (TITER-468, surfaced seq 468) and make it
    /// active: the tab bar, the sidebar and the next tool call's project
    /// switch to it. Open a project into it with `titer_open_project` —
    /// it lands in the active tab — or start a blank table there.
    #[tool(
        name = "titer_open_tab",
        description = "Open a new tab and make it active. Set duplicate_active to copy the active project into it. Otherwise the new tab is blank. Returns the new tab's id and title.",
        annotations(
            title = "Open tab",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn open_tab(&self, Parameters(args): Parameters<OpenTabArgs>) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "duplicate_active": args.duplicate_active });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "duplicate_active": args.duplicate_active });
            let job = self.state.enqueue_job(&project_id, "open-tab", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The tab open finished without reporting its tab.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Opening the tab failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_open_tab", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_open_tab", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Close a tab (TITER-468, surfaced seq 468): the tab bar's ×, with
    /// the same save question `titer_close_project` asks at window
    /// granularity. `save` omitted refuses a dirty tab
    /// (`{ needs_confirm: true, warning: "unsaved changes" }`); pass
    /// `save: "save"` to save it first, or `"discard"` to drop the edits.
    /// Closing the last tab leaves a fresh blank tab.
    #[tool(
        name = "titer_close_tab",
        description = "Close a tab. save omitted refuses a dirty tab ({ needs_confirm: true, warning: \"unsaved changes\" }); pass save \"save\" to save it first, or \"discard\" to drop the edits. Never prompts. Closing the last tab leaves a fresh blank tab. Ask titer_list_tabs for the tab's id first.",
        annotations(
            title = "Close tab",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn close_tab(&self, Parameters(args): Parameters<CloseTabArgs>) -> Result<Json<serde_json::Value>, String> {
        let close_args = serde_json::json!({ "project_id": args.project_id, "tab_id": args.tab_id, "save": args.save });
        let result: Result<serde_json::Value, String> = async {
            if let Some(save) = &args.save {
                if save != "save" && save != "discard" {
                    return Err(format!(
                        "Unknown save choice “{save}” — use \"save\" or \"discard\", or omit it to be asked."
                    ));
                }
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let mut job_args = serde_json::json!({ "tab_id": args.tab_id });
            if let Some(save) = &args.save {
                job_args["save"] = serde_json::Value::String(save.clone());
            }
            let job = self.state.enqueue_job(&project_id, "close-tab", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status != JobStatus::Done {
                return Err(done.error.unwrap_or_else(|| "Closing the tab failed.".to_string()));
            }
            done.result.ok_or_else(|| "The close finished without reporting.".to_string())
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_close_tab", close_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_close_tab", close_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Make a tab active (TITER-468, surfaced seq 468): the tab bar, the
    /// sidebar and the next tool call's project switch to its project.
    /// Activating the tab that is already active is a no-op success.
    #[tool(
        name = "titer_activate_tab",
        description = "Make a tab active: supply its tab_id from titer_list_tabs, or supply direction as next or previous to cycle through the open tabs.",
        annotations(
            title = "Activate tab",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn activate_tab(
        &self,
        Parameters(args): Parameters<ActivateTabArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "tab_id": args.tab_id, "direction": args.direction });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "tab_id": args.tab_id, "direction": args.direction });
            let job = self.state.enqueue_job(&project_id, "activate-tab", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The tab activate finished without reporting its tab.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Activating the tab failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_activate_tab", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_activate_tab", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Change a graph's options: a partial GraphOptions merged over its
    /// current options. Same validation as the build. `source_table_ids`
    /// replaces the graph's extra tables outright (empty clears them).
    /// Pass `graph_type` (seq 244) to change the graph's type instead: it
    /// must be offered for the graph's table, the new type's defaults apply
    /// (title and size kept), and `options`, when given with it, merge over the
    /// current options and apply to the new type.
    #[tool(
        name = "titer_update_graph",
        description = "Change a graph's options: a partial GraphOptions merged over its current options (titles, axis limits, linked analyses, display choices). Same validation as titer_build_graph. source_table_ids replaces the graph's extra source tables outright (empty clears them); omit options when only changing sources. Pass graph_type (a type offered for the graph's table) to change the graph's type instead: the new type's defaults apply, keeping the title and size; options, when given with graph_type, merge over the current options and apply to the new type. A flow graph (under a sample) changes between flow types only, and its options name the sample's parameters (flowXParam, flowYParam) and populations (flowPopulationId, flowPopulationIds).",
        annotations(
            title = "Update graph",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn update_graph(
        &self,
        Parameters(args): Parameters<UpdateGraphArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "graph_id": args.graph_id, "graph_type": args.graph_type });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let mut job_args = serde_json::json!({ "graph_id": args.graph_id });
            if let Some(options) = &args.options {
                job_args["options"] = options.clone();
            }
            if let Some(source_table_ids) = &args.source_table_ids {
                job_args["source_table_ids"] = serde_json::json!(source_table_ids);
            }
            if let Some(graph_type) = &args.graph_type {
                job_args["graph_type"] = serde_json::Value::String(graph_type.clone());
            }
            let job = self.state.enqueue_job(&project_id, "update-graph", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The graph update finished without reporting.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Updating the graph failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_update_graph", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_update_graph", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Clone a graph: Prism's clone — the graph, its data table and the
    /// analyses shown on it. By default the Y values are cleared and the
    /// X values and titles kept (a formatted, empty frame); pass
    /// `options` ({ clearY?, clearX?, clearTitles? }) to change that.
    #[tool(
        name = "titer_clone_graph",
        description = "Clone a graph with its data table and the analyses shown on it (Prism's Clone Graph). By default the Y values are cleared and the X values and titles kept; options { clearY?, clearX?, clearTitles? } changes that.",
        annotations(
            title = "Clone graph",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn clone_graph(
        &self,
        Parameters(args): Parameters<CloneGraphArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "graph_id": args.graph_id, "options_given": args.options.is_some() });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let mut job_args = serde_json::json!({ "graph_id": args.graph_id });
            if let Some(options) = &args.options {
                job_args["options"] = options.clone();
            }
            let job = self.state.enqueue_job(&project_id, "clone-graph", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The graph clone finished without reporting its graph.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Cloning the graph failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_clone_graph", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_clone_graph", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Unify graphs to one graph's style (seq 633, the seq 458 operation
    /// as an MCP tool): the targets take the source graph's appearance —
    /// colours, fonts, axis labels, legend position, symbol/line styles,
    /// size and axis scales — and join its unify group, so a later style
    /// edit to any member propagates to the rest. Data, titles, axis
    /// ranges, reference lines and per-point styles never copy. A target
    /// nothing maps to is a no-op with its reasons, never fatal.
    #[tool(
        name = "titer_unify_graphs",
        description = "Unify graphs to one graph's style: the target graphs take the source graph's appearance (colours, fonts, axis labels, legend position, symbol/line styles, size, axis scales) and join its unify group, so later style edits to any member propagate to the rest. Data sets, titles, axis ranges, reference lines and per-point styles never copy. Returns the shared unify_group_id, the graphs that joined, and per target what applied, what did not map and why, and what was a no-op.",
        annotations(
            title = "Unify graphs",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn unify_graphs(
        &self,
        Parameters(args): Parameters<UnifyGraphsArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "source_graph_id": args.source_graph_id, "target_graph_ids": args.target_graph_ids });
        let result: Result<serde_json::Value, String> = async {
            if args.target_graph_ids.is_empty() {
                return Err("Pass at least one target graph id in target_graph_ids.".to_string());
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_node(snap, &args.source_graph_id, "graph")?;
                for target_id in &args.target_graph_ids {
                    snapshot_node(snap, target_id, "graph")?;
                }
            }
            let job = self.state.enqueue_job(
                &project_id,
                "unify-graphs",
                serde_json::json!({ "source_graph_id": args.source_graph_id, "target_graph_ids": args.target_graph_ids }),
                serde_json::json!({}),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The graph unify finished without reporting its group.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Unifying the graphs failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_unify_graphs", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_unify_graphs", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Freeze (or unfreeze) a graph (seq 237): a frozen graph draws its
    /// snapshot while the data change; unfreezing draws live again.
    #[tool(
        name = "titer_freeze_graph",
        description = "Freeze (or unfreeze) a graph: a frozen graph draws its snapshot while the data change; unfreezing draws live again.",
        annotations(
            title = "Freeze graph",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn freeze_graph(
        &self,
        Parameters(args): Parameters<FreezeGraphArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "graph_id": args.graph_id, "frozen": args.frozen });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_node(snap, &args.graph_id, "graph")?;
            }
            let job = self.state.enqueue_job(
                &project_id,
                "freeze-graph",
                serde_json::json!({ "graph_id": args.graph_id, "frozen": args.frozen }),
                serde_json::json!({ "graph_id": args.graph_id }),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The graph freeze finished without reporting.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Freezing the graph failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_freeze_graph", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_freeze_graph", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Freeze (or unfreeze) a figure (seq 237): a frozen figure draws
    /// each panel from its snapshot.
    #[tool(
        name = "titer_freeze_figure",
        description = "Freeze (or unfreeze) a figure: a frozen figure draws each panel from its snapshot; unfreezing draws live again.",
        annotations(
            title = "Freeze figure",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn freeze_figure(
        &self,
        Parameters(args): Parameters<FreezeFigureArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "figure_id": args.figure_id, "frozen": args.frozen });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_node(snap, &args.figure_id, "figure")?;
            }
            let job = self.state.enqueue_job(
                &project_id,
                "freeze-figure",
                serde_json::json!({ "figure_id": args.figure_id, "frozen": args.frozen }),
                serde_json::json!({ "figure_id": args.figure_id }),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The figure freeze finished without reporting.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Freezing the figure failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_freeze_figure", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_freeze_figure", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Add a text/drawing/picture object to a graph or figure sheet
    /// (seq 238). The id is assigned by the frontend and returned.
    #[tool(
        name = "titer_add_drawing_object",
        description = "Add a text/drawing/picture object to a graph or figure sheet: object is { kind, x, y, width, height, text?, fontSize?, color?, fill?, strokeWidth?, src?, rotation?, locked?, crop? }; kind is text, rect, ellipse, line, arrow or picture; x/y/width/height are sheet px; rotation is clockwise degrees about the centre; crop is a picture's visible region as source fractions { left, top, width, height }; a picture needs src as an image data URL under 5 MB. Returns the new object_id.",
        annotations(
            title = "Add drawing object",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn add_drawing_object(
        &self,
        Parameters(args): Parameters<AddDrawingObjectArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "node_id": args.node_id, "object_given": true });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_sheet(snap, &args.node_id)?;
            }
            let job = self.state.enqueue_job(
                &project_id,
                "add-drawing-object",
                serde_json::json!({ "node_id": args.node_id, "object": args.object }),
                serde_json::json!({ "node_id": args.node_id }),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "Adding the drawing object finished without reporting it.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Adding the drawing object failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_add_drawing_object", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_add_drawing_object", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Change one drawing object (seq 238): `patch` is the fields to
    /// change (x, y, width, height, text, fontSize, color, fill,
    /// strokeWidth, src, groupId, rotation, locked, crop). A locked
    /// object refuses placement changes until unlocked.
    #[tool(
        name = "titer_update_drawing_object",
        description = "Change one drawing object on a graph or figure sheet: patch is the fields to change (x, y, width, height, text, fontSize, color, fill, strokeWidth, src, groupId, rotation, locked, crop). A locked object refuses placement changes until unlocked.",
        annotations(
            title = "Update drawing object",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn update_drawing_object(
        &self,
        Parameters(args): Parameters<UpdateDrawingObjectArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "node_id": args.node_id, "object_id": args.object_id, "patch_given": true });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_sheet(snap, &args.node_id)?;
            }
            let job = self.state.enqueue_job(
                &project_id,
                "update-drawing-object",
                serde_json::json!({ "node_id": args.node_id, "object_id": args.object_id, "patch": args.patch }),
                serde_json::json!({ "node_id": args.node_id, "object_id": args.object_id }),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "Updating the drawing object finished without reporting.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Updating the drawing object failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_update_drawing_object", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_update_drawing_object", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Delete one drawing object (seq 238).
    #[tool(
        name = "titer_delete_drawing_object",
        description = "Delete one drawing object from a graph or figure sheet.",
        annotations(
            title = "Delete drawing object",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn delete_drawing_object(
        &self,
        Parameters(args): Parameters<DeleteDrawingObjectArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "node_id": args.node_id, "object_id": args.object_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_sheet(snap, &args.node_id)?;
            }
            let job = self.state.enqueue_job(
                &project_id,
                "delete-drawing-object",
                serde_json::json!({ "node_id": args.node_id, "object_id": args.object_id }),
                serde_json::json!({ "node_id": args.node_id, "object_id": args.object_id }),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "Deleting the drawing object finished without reporting.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Deleting the drawing object failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_delete_drawing_object", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_delete_drawing_object", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Rearrange drawing objects (seq 238): bring-to-front, send-to-back,
    /// bring-forward, send-backward, duplicate, group, ungroup, delete,
    /// align-left/center/right/top/middle/bottom,
    /// distribute-horizontal/vertical, or lock/unlock (seq 419).
    #[tool(
        name = "titer_arrange_drawing_objects",
        description = "Arrange drawing objects on a graph or figure sheet: op is bring-to-front, send-to-back, bring-forward, send-backward, duplicate, group, ungroup, delete, align-left, align-center, align-right, align-top, align-middle, align-bottom, distribute-horizontal, distribute-vertical, lock or unlock; object_ids are the objects to act on.",
        annotations(
            title = "Arrange drawing objects",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn arrange_drawing_objects(
        &self,
        Parameters(args): Parameters<ArrangeDrawingObjectsArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "node_id": args.node_id, "op": args.op, "object_ids": args.object_ids });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_sheet(snap, &args.node_id)?;
            }
            let job = self.state.enqueue_job(
                &project_id,
                "arrange-drawing-objects",
                serde_json::json!({ "node_id": args.node_id, "op": args.op, "object_ids": args.object_ids }),
                serde_json::json!({ "node_id": args.node_id, "op": args.op }),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "Arranging the drawing objects finished without reporting.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Arranging the drawing objects failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_arrange_drawing_objects", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_arrange_drawing_objects", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Make a multi-panel figure over the given graphs — all the
    /// project's graphs when `graph_ids` is omitted. `layout` is the
    /// figure's grid/title shape (grid, figureSize, labelStyle,
    /// figureTitle, sharedLegend, dpi).
    #[tool(
        name = "titer_create_figure",
        description = "Make a multi-panel figure over the given graphs (all the project's graphs when graph_ids is omitted). layout is the figure's grid/title shape: grid, preset (one of the 9 arrangement presets, \"1x1\" through \"3x3\" — re-grids the figure, never deletes a graph; graphs that no longer fit are reported as unplaced), figureSize, labelStyle, figureTitle, sharedLegend, backgroundColor (#rrggbb page colour), dpi.",
        annotations(
            title = "Create figure",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn create_figure(
        &self,
        Parameters(args): Parameters<CreateFigureArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "graph_ids": args.graph_ids, "layout_given": args.layout.is_some() });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let mut job_args = serde_json::json!({});
            if let Some(graph_ids) = &args.graph_ids {
                job_args["graph_ids"] = serde_json::json!(graph_ids);
            }
            if let Some(layout) = &args.layout {
                job_args["layout"] = layout.clone();
            }
            let job = self.state.enqueue_job(&project_id, "create-figure", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The figure finished without reporting its panels.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Creating the figure failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_create_figure", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_create_figure", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Change a figure: panels, grid, titles — `layout` is the figure
    /// fields to change (panels, grid, preset, figureSize, labelStyle,
    /// figureTitle, sharedLegend, backgroundColor, dpi). `preset` is one
    /// of the 9 arrangement presets ("1x1" through "3x3") — it re-grids
    /// the figure and never deletes a graph (graphs that no longer fit
    /// are reported as unplaced). A panel is a graph
    /// ({ graphId }), a blank cell ({ kind: "blank" }) for layout, a
    /// picture ({ kind: "image", imageData or a linked image { path },
    /// imageName? }), or a live results table
    /// ({ kind: "results", analysisId }) bound to an analysis node;
    /// preserved compat fields from a read (image,
    /// unknownKind, graph, x/y/width/height) may be sent back and are
    /// kept (sweep 117).
    #[tool(
        name = "titer_update_figure",
        description = "Change a figure: layout is the figure fields to change — panels, grid, preset (one of the 9 arrangement presets, \"1x1\" through \"3x3\" — re-grids the figure, never deletes a graph; graphs that no longer fit are reported as unplaced), figureSize, labelStyle, figureTitle, sharedLegend, backgroundColor (#rrggbb page colour), dpi. Panels are graphs ({ graphId }), blank cells ({ kind: \"blank\" }), or pictures ({ kind: \"image\", imageData or a linked image { path }, imageName? }), or live results tables ({ kind: \"results\", analysisId }) bound to an analysis node; preserved compat fields from a read (image, unknownKind, graph, x/y/width/height, analysisId on results panels) may be sent back and are kept.",
        annotations(
            title = "Update figure",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn update_figure(
        &self,
        Parameters(args): Parameters<UpdateFigureArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "figure_id": args.figure_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "figure_id": args.figure_id, "layout": args.layout });
            let job = self.state.enqueue_job(&project_id, "update-figure", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The figure update finished without reporting.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Updating the figure failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_update_figure", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_update_figure", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Make an info sheet at the project root, optionally linked to one
    /// table (as the UI allows). A new sheet starts with Prism's six
    /// default constants, empty.
    #[tool(
        name = "titer_create_info_sheet",
        description = "Make an info sheet at the project root, optionally linked to one table (linked_table_id). A new sheet starts with Prism's six default constants, empty.",
        annotations(
            title = "Create info sheet",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn create_info_sheet(
        &self,
        Parameters(args): Parameters<CreateInfoSheetArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "linked_table_id": args.linked_table_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let mut job_args = serde_json::json!({});
            if let Some(linked_table_id) = &args.linked_table_id {
                job_args["linked_table_id"] = serde_json::Value::String(linked_table_id.clone());
            }
            let job = self.state.enqueue_job(&project_id, "create-info-sheet", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The info sheet finished without reporting.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Creating the info sheet failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_create_info_sheet", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_create_info_sheet", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Change an info sheet: the sheet's constants/fields — a partial
    /// InfoSheetData (constants, notes, linkedTableId), merged over the
    /// current sheet. Constants set here are what graphs hook axes to.
    #[tool(
        name = "titer_update_info_sheet",
        description = "Change an info sheet: info is a partial InfoSheetData (constants, notes, linkedTableId) merged over the current sheet. Constants set here are what graphs hook axes to.",
        annotations(
            title = "Update info sheet",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn update_info_sheet(
        &self,
        Parameters(args): Parameters<UpdateInfoSheetArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "info_sheet_id": args.info_sheet_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "info_sheet_id": args.info_sheet_id, "info": args.info });
            let job = self.state.enqueue_job(&project_id, "update-info-sheet", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The info sheet update finished without reporting.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Updating the info sheet failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_update_info_sheet", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_update_info_sheet", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Pin a floating sticky note onto any sheet (table, analysis, graph,
    /// figure, info sheet, or sample). On-screen only; never printed or exported.
    #[tool(
        name = "titer_add_floating_note",
        description = "Pin a floating sticky note to any sheet (table, analysis, graph, figure, info sheet, or flow sample): text is required, color is yellow (default)/gray/green/pink/blue, optional x/y sheet px coordinates (0–100000). Returns note_id.",
        annotations(
            title = "Add floating note",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn add_floating_note(
        &self,
        Parameters(args): Parameters<AddFloatingNoteArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({
            "project_id": args.project_id,
            "node_id": args.node_id,
            "color": args.color,
        });
        let result: Result<serde_json::Value, String> = async {
            if args.text.trim().is_empty() {
                return Err("Floating note text must not be empty.".to_string());
            }
            if let Some(color) = &args.color {
                if !matches!(color.as_str(), "yellow" | "gray" | "green" | "pink" | "blue") {
                    return Err(format!(
                        "Unknown floating note color “{color}” — use yellow, gray, green, pink, or blue."
                    ));
                }
            }
            if let Some(x) = args.x {
                if !x.is_finite() || x < 0.0 || x > FLOATING_NOTE_COORD_MAX {
                    return Err("Floating note coordinate x must be a finite number between 0 and 100000.".to_string());
                }
            }
            if let Some(y) = args.y {
                if !y.is_finite() || y < 0.0 || y > FLOATING_NOTE_COORD_MAX {
                    return Err("Floating note coordinate y must be a finite number between 0 and 100000.".to_string());
                }
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                if find_node(snap, &args.node_id).is_none() {
                    return Err(format!(
                        "No sheet with id “{}” in project {project_id}. Ask titer_list_projects for the ids.",
                        args.node_id
                    ));
                }
            }
            let mut job_args = serde_json::json!({ "node_id": args.node_id, "text": args.text });
            if let Some(color) = &args.color {
                job_args["color"] = serde_json::json!(color);
            }
            if let Some(x) = args.x {
                job_args["x"] = serde_json::json!(x);
            }
            if let Some(y) = args.y {
                job_args["y"] = serde_json::json!(y);
            }
            let job = self.state.enqueue_job(
                &project_id,
                "add-floating-note",
                job_args,
                serde_json::json!({ "node_id": args.node_id }),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "Adding the floating note finished without reporting it.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Adding the floating note failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_add_floating_note", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_add_floating_note", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Edit, recolor, or reposition one floating sticky note on a sheet.
    #[tool(
        name = "titer_update_floating_note",
        description = "Update a floating sticky note on a sheet: pass text, color (yellow/gray/green/pink/blue), x, and/or y (sheet px, 0–100000).",
        annotations(
            title = "Update floating note",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn update_floating_note(
        &self,
        Parameters(args): Parameters<UpdateFloatingNoteArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({
            "project_id": args.project_id,
            "node_id": args.node_id,
            "note_id": args.note_id,
        });
        let result: Result<serde_json::Value, String> = async {
            if args.text.is_none() && args.color.is_none() && args.x.is_none() && args.y.is_none() {
                return Err("Pass at least one of text, color, x, or y to update a floating note.".to_string());
            }
            if let Some(text) = &args.text {
                if text.trim().is_empty() {
                    return Err("Floating note text must not be empty — delete the note instead.".to_string());
                }
            }
            if let Some(color) = &args.color {
                if !matches!(color.as_str(), "yellow" | "gray" | "green" | "pink" | "blue") {
                    return Err(format!(
                        "Unknown floating note color “{color}” — use yellow, gray, green, pink, or blue."
                    ));
                }
            }
            if let Some(x) = args.x {
                if !x.is_finite() || x < 0.0 || x > FLOATING_NOTE_COORD_MAX {
                    return Err("Floating note coordinate x must be a finite number between 0 and 100000.".to_string());
                }
            }
            if let Some(y) = args.y {
                if !y.is_finite() || y < 0.0 || y > FLOATING_NOTE_COORD_MAX {
                    return Err("Floating note coordinate y must be a finite number between 0 and 100000.".to_string());
                }
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                if find_node(snap, &args.node_id).is_none() {
                    return Err(format!(
                        "No sheet with id “{}” in project {project_id}. Ask titer_list_projects for the ids.",
                        args.node_id
                    ));
                }
            }
            let mut job_args = serde_json::json!({ "node_id": args.node_id, "note_id": args.note_id });
            if let Some(text) = &args.text {
                job_args["text"] = serde_json::json!(text);
            }
            if let Some(color) = &args.color {
                job_args["color"] = serde_json::json!(color);
            }
            if let Some(x) = args.x {
                job_args["x"] = serde_json::json!(x);
            }
            if let Some(y) = args.y {
                job_args["y"] = serde_json::json!(y);
            }
            let job = self.state.enqueue_job(
                &project_id,
                "update-floating-note",
                job_args,
                serde_json::json!({ "node_id": args.node_id, "note_id": args.note_id }),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "Updating the floating note finished without reporting it.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Updating the floating note failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_update_floating_note", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_update_floating_note", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Delete one floating sticky note from a sheet. Destructive like
    /// its delete peers (`titer_delete_layout`,
    /// `titer_delete_drawing_object`) — seq 744: the hint was false,
    /// which also kept it out of the chat's destructive tier.
    #[tool(
        name = "titer_delete_floating_note",
        description = "Delete a floating sticky note from a sheet by node_id and note_id.",
        annotations(
            title = "Delete floating note",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn delete_floating_note(
        &self,
        Parameters(args): Parameters<DeleteFloatingNoteArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({
            "project_id": args.project_id,
            "node_id": args.node_id,
            "note_id": args.note_id,
        });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                if find_node(snap, &args.node_id).is_none() {
                    return Err(format!(
                        "No sheet with id “{}” in project {project_id}. Ask titer_list_projects for the ids.",
                        args.node_id
                    ));
                }
            }
            let job = self.state.enqueue_job(
                &project_id,
                "delete-floating-note",
                serde_json::json!({ "node_id": args.node_id, "note_id": args.note_id }),
                serde_json::json!({ "node_id": args.node_id, "note_id": args.note_id }),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "Deleting the floating note finished without reporting it.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Deleting the floating note failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_delete_floating_note", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_delete_floating_note", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    // ── Export (L8, inventory §3.5) ───────────────────────────────────
    // Each tool resolves its output path (explicit, or the L8 default
    // rule), enqueues a job for the target window's frontend dispatcher
    // (`export-graph`, …) and waits for the render + write — the
    // dispatcher is the authority (it has the live store and the Plotly
    // render path), so Rust passes the resolved path and the validated
    // format/dpi through as job args. The tool returns the job's result
    // (path, pixel size, capped) — never the bytes.

    /// Export one graph as an image file (PNG, JPEG, SVG, PDF, TIFF,
    /// EPS or BMP at 100–1200 DPI, default 300), rendered offscreen —
    /// the graph need not be open on screen. SVG/EPS/PDF ignore dpi
    /// (they are vector). PDF is true vector, falling back to raster
    /// when the drawing has content that can't be vectorised; EPS is
    /// true vector. `color_mode` color/grayscale/cmyk/monochrome (default color;
    /// CMYK only for EPS/PDF/TIFF, monochrome only for TIFF). `width_in` / `height_in` override
    /// the graph's saved size in inches. `preset` publication picks
    /// TIFF at 300 DPI (an explicit format/dpi wins over the preset).
    #[tool(
        name = "titer_export_graph",
        description = "Export one graph as an image file: format png/jpeg/svg/pdf/tiff/eps/bmp, dpi 100/150/300/600/900/1200 (default 300, ignored for SVG/EPS/PDF); preset publication = TIFF at 300 DPI (an explicit format/dpi wins over the preset). PDF is true vector (falls back to raster when the drawing has content that can't be vectorised); EPS is true vector. color_mode color/grayscale/cmyk/monochrome (default color; CMYK only for EPS/PDF/TIFF, monochrome only for TIFF, naive conversion, no ICC profile). transparent_background (default false) draws a clear background for this export only — the graph's own background is untouched; refused for JPEG/BMP, which have no transparency. Rendered offscreen — the graph need not be open on screen. path omitted = beside the project file, else <Documents>/Titer Exports. width_in/height_in override the graph's saved size in inches (one alone derives the other from the aspect ratio). Returns the written path, pixel size, vector flag, and capped/reason when the export was shrunk to the largest image Titer draws.",
        annotations(
            title = "Export graph",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn export_graph(
        &self,
        Parameters(args): Parameters<ExportGraphArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "graph_id": args.graph_id, "format": args.format, "preset": args.preset, "dpi": args.dpi, "color_mode": args.color_mode, "transparent_background": args.transparent_background, "path": args.path });
        let result: Result<serde_json::Value, String> = async {
            let (format, dpi) = resolve_export_preset(args.format.as_deref(), args.dpi.as_deref(), args.preset.as_deref())?;
            if !EXPORT_FORMATS.contains(&format.as_str()) {
                return Err(format!(
                    "Unknown export format “{format}” — the formats are png, jpeg, svg, pdf, tiff, eps, bmp."
                ));
            }
            if !EXPORT_DPIS.contains(&dpi.as_str()) {
                return Err(format!(
                    "Unknown resolution “{dpi}” — the resolutions are 100, 150, 300, 600, 900, 1200 DPI."
                ));
            }
            let color_mode = args.color_mode.as_deref().unwrap_or("color");
            validate_color_mode(&format, color_mode)?;
            let transparent_background = args.transparent_background.unwrap_or(false);
            if transparent_background && (format == "jpeg" || format == "bmp") {
                return Err(format!(
                    "transparent_background has no meaning for {format} — {format} has no transparency. Choose eps, pdf, tiff, png or svg."
                ));
            }
            if let Some(w) = args.width_in {
                if !w.is_finite() || w <= 0.0 {
                    return Err("width_in must be greater than 0 and finite.".to_string());
                }
            }
            if let Some(h) = args.height_in {
                if !h.is_finite() || h <= 0.0 {
                    return Err("height_in must be greater than 0 and finite.".to_string());
                }
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let ext = export_extension(&format);
            let path = match &args.path {
                Some(p) if !p.trim().is_empty() => ensure_export_extension(p, ext),
                _ => self
                    .default_export_path(&project_id, &args.graph_id, "graph", ext)?
                    .to_string_lossy()
                    .into_owned(),
            };
            let mut job_args = serde_json::json!({ "graph_id": args.graph_id, "format": format, "dpi": dpi, "color_mode": color_mode, "path": path });
            if transparent_background {
                job_args["transparent_background"] = serde_json::json!(true);
            }
            if let Some(w) = args.width_in {
                job_args["width_in"] = serde_json::json!(w);
            }
            if let Some(h) = args.height_in {
                job_args["height_in"] = serde_json::json!(h);
            }
            self.run_export_job(&project_id, "export-graph", job_args).await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_export_graph", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_export_graph", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Export one figure as an image file (PNG, JPEG, SVG, PDF, TIFF,
    /// EPS or BMP at 100–1200 DPI, default 300), rendered offscreen —
    /// the figure need not be open on screen. SVG/EPS/PDF ignore dpi
    /// (they are vector). PDF is true vector, falling back to raster
    /// when a panel has content that can't be vectorised; EPS is true
    /// vector. `color_mode` color/grayscale/cmyk/monochrome (default color;
    /// CMYK only for EPS/PDF/TIFF, monochrome only for TIFF). `width_in` / `height_in` override the
    /// figure's saved size in inches. `missing` counts panels whose
    /// graph could not be drawn. `preset` publication picks TIFF at
    /// 300 DPI (an explicit format/dpi wins over the preset).
    #[tool(
        name = "titer_export_figure",
        description = "Export one figure as an image file: format png/jpeg/svg/pdf/tiff/eps/bmp, dpi 100/150/300/600/900/1200 (default 300, ignored for SVG/EPS/PDF); preset publication = TIFF at 300 DPI (an explicit format/dpi wins over the preset). PDF is true vector (falls back to raster when a panel has content that can't be vectorised); EPS is true vector. color_mode color/grayscale/cmyk/monochrome (default color; CMYK only for EPS/PDF/TIFF, monochrome only for TIFF, naive conversion, no ICC profile). Rendered offscreen — the figure need not be open on screen. width_in/height_in override the figure's saved size in inches (one alone derives the other from the aspect ratio). path omitted = beside the project file, else <Documents>/Titer Exports. Returns the written path, pixel size, vector flag, missing-panel count, and capped/reason when the export was shrunk.",
        annotations(
            title = "Export figure",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn export_figure(
        &self,
        Parameters(args): Parameters<ExportFigureArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "figure_id": args.figure_id, "format": args.format, "preset": args.preset, "dpi": args.dpi, "color_mode": args.color_mode, "path": args.path });
        let result: Result<serde_json::Value, String> = async {
            let (format, dpi) = resolve_export_preset(args.format.as_deref(), args.dpi.as_deref(), args.preset.as_deref())?;
            if !EXPORT_FORMATS.contains(&format.as_str()) {
                return Err(format!(
                    "Unknown export format “{format}” — the formats are png, jpeg, svg, pdf, tiff, eps, bmp."
                ));
            }
            if !EXPORT_DPIS.contains(&dpi.as_str()) {
                return Err(format!(
                    "Unknown resolution “{dpi}” — the resolutions are 100, 150, 300, 600, 900, 1200 DPI."
                ));
            }
            let color_mode = args.color_mode.as_deref().unwrap_or("color");
            validate_color_mode(&format, color_mode)?;
            if let Some(w) = args.width_in {
                if !w.is_finite() || w <= 0.0 {
                    return Err("width_in must be greater than 0 and finite.".to_string());
                }
            }
            if let Some(h) = args.height_in {
                if !h.is_finite() || h <= 0.0 {
                    return Err("height_in must be greater than 0 and finite.".to_string());
                }
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let ext = export_extension(&format);
            let path = match &args.path {
                Some(p) if !p.trim().is_empty() => ensure_export_extension(p, ext),
                _ => self
                    .default_export_path(&project_id, &args.figure_id, "figure", ext)?
                    .to_string_lossy()
                    .into_owned(),
            };
            let mut job_args = serde_json::json!({ "figure_id": args.figure_id, "format": format, "dpi": dpi, "color_mode": color_mode, "path": path });
            if let Some(w) = args.width_in {
                job_args["width_in"] = serde_json::json!(w);
            }
            if let Some(h) = args.height_in {
                job_args["height_in"] = serde_json::json!(h);
            }
            self.run_export_job(&project_id, "export-figure", job_args).await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_export_figure", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_export_figure", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Copy one graph (or a whole figure) to the system clipboard as a PNG
    /// at dpi 100/150/300/600/900/1200 (default 300), rendered offscreen —
    /// the graph/figure need not be open on screen. The GUI's one-click
    /// copy, driven headlessly: the same PNG render, written to the
    /// clipboard natively (temp PNG + osascript as PNGf on macOS — the
    /// webview clipboard refuses without a user gesture, and the MCP
    /// path has none). Exactly one of `graph_id` / `figure_id`;
    /// with neither, the active graph/figure is copied. `color_mode`
    /// color/grayscale (default color; cmyk falls back to colour — the
    /// clipboard has no CMYK form). PNG only: a vector-PDF clipboard is
    /// best-effort on Mac only and is NOT offered here. An error (unknown
    /// id, nothing plotted) leaves the clipboard untouched. Returns the
    /// copied id, dpi, colour mode and pixel size.
    #[tool(
        name = "titer_copy_graph_image",
        description = "Copy one graph (or a whole figure) to the system clipboard as a PNG at dpi 100/150/300/600/900/1200 (default 300), rendered offscreen — the graph/figure need not be open on screen. The GUI's one-click copy, driven headlessly (native pasteboard write: temp PNG + osascript as PNGf on macOS). Exactly one of graph_id / figure_id; with neither, the active graph/figure is copied. color_mode color/grayscale (default color; cmyk falls back to colour — the clipboard has no CMYK form). PNG only: a vector-PDF clipboard is best-effort on Mac only and is NOT offered here. An error (unknown id, nothing plotted) leaves the clipboard untouched. Returns the copied id, dpi, colour mode and pixel size.",
        annotations(
            title = "Copy graph image",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn copy_graph_image(
        &self,
        Parameters(args): Parameters<CopyGraphImageArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "graph_id": args.graph_id, "figure_id": args.figure_id, "dpi": args.dpi, "color_mode": args.color_mode });
        let result: Result<serde_json::Value, String> = async {
            let graph_id = args.graph_id.as_deref().filter(|s| !s.trim().is_empty());
            let figure_id = args.figure_id.as_deref().filter(|s| !s.trim().is_empty());
            if graph_id.is_some() && figure_id.is_some() {
                return Err(
                    "Pass exactly one of graph_id and figure_id — one image per clipboard write, as the UI's one-click copy."
                        .to_string(),
                );
            }
            let dpi = args.dpi.as_deref().unwrap_or("300");
            if !EXPORT_DPIS.contains(&dpi) {
                return Err(format!(
                    "Unknown resolution “{dpi}” — the resolutions are 100, 150, 300, 600, 900, 1200 DPI."
                ));
            }
            let color_mode = args.color_mode.as_deref().unwrap_or("color");
            if !EXPORT_COLOR_MODES.contains(&color_mode) {
                return Err(format!(
                    "Unknown colour mode “{color_mode}” — the colour modes are color, grayscale, cmyk, monochrome."
                ));
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let mut job_args = serde_json::json!({ "dpi": dpi, "color_mode": color_mode });
            if let Some(g) = graph_id {
                job_args["graph_id"] = serde_json::json!(g);
            }
            if let Some(f) = figure_id {
                job_args["figure_id"] = serde_json::json!(f);
            }
            self.run_export_job(&project_id, "copy-graph-image", job_args).await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_copy_graph_image", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_copy_graph_image", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Copy one table to the system clipboard as a real table (seq 430,
    /// Prism E3.5) — the grid's TSV text plus the HTML-table form, on
    /// one pasteboard item, so Word and Excel paste a table instead of
    /// unformatted text. The GUI's Cmd+C on a data table, driven
    /// headlessly: the same serializers, written to the clipboard
    /// natively (temp TSV + HTML files + osascript on macOS — the
    /// webview clipboard refuses without a user gesture, and the MCP
    /// path has none). `table_id` omitted = the active table. Whole
    /// table only for v1. An error (unknown id, active node not a
    /// table) leaves the clipboard untouched. Returns the copied id,
    /// row and column counts.
    #[tool(
        name = "titer_copy_table",
        description = "Copy one table to the system clipboard as a real table: the TSV text plus the HTML-table form, on one pasteboard item, so Word and Excel paste a table instead of unformatted text. The GUI's Cmd+C on a data table, driven headlessly (native pasteboard write: temp TSV + HTML files + osascript on macOS). table_id omitted = the active table. Whole table only for v1. An error (unknown id, active node not a table) leaves the clipboard untouched. Returns the copied id, row and column counts.",
        annotations(
            title = "Copy table",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn copy_table(
        &self,
        Parameters(args): Parameters<CopyTableArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "table_id": args.table_id });
        let result: Result<serde_json::Value, String> = async {
            let table_id = args.table_id.as_deref().filter(|s| !s.trim().is_empty());
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let mut job_args = serde_json::json!({});
            if let Some(t) = table_id {
                job_args["table_id"] = serde_json::json!(t);
            }
            self.run_export_job(&project_id, "copy-table", job_args).await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_copy_table", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_copy_table", call_args, false, Some(&e));
                Err(e)
            }
        }
    }


    /// Export graphs or figures to Word / PowerPoint / Keynote — the GUI's
    /// one-click Send to Office, driven headlessly. Exactly one of
    /// `graph_id` / `figure_id` / `graph_ids` / `figure_ids`; several ids
    /// send one document with one page/slide per graph. `insert` picks
    /// picture (default), embed (picture plus the source tables as
    /// embedded files) or link (PNG written next to the document and
    /// referenced); `display` picks color (default), grayscale or bw.
    /// Keynote takes picture only.
    #[tool(
        name = "titer_export_office",
        description = "Export graphs or figures to Word (.docx), PowerPoint (.pptx) or Keynote (.key, macOS only — the presentation is created in Keynote itself): the same PNG render at dpi 100/150/300/600/900/1200 (default 300), embedded at its physical size — the GUI's one-click Send to Office, driven headlessly. Exactly one of graph_id / figure_id / graph_ids / figure_ids; several ids send one document with one page/slide per graph. insert (picture|embed|link, default picture): embed adds the source tables as embedded files, link writes the PNG next to the document and references it. display (color|grayscale|bw, default color). Keynote takes picture only. path omitted = beside the project file, else <Documents>/Titer Exports.",
        annotations(
            title = "Export to Office",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn export_office(
        &self,
        Parameters(args): Parameters<ExportOfficeArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "graph_id": args.graph_id, "figure_id": args.figure_id, "graph_ids": args.graph_ids, "figure_ids": args.figure_ids, "target": args.target, "dpi": args.dpi, "insert": args.insert, "display": args.display, "path": args.path });
        let result: Result<serde_json::Value, String> = async {
            let target = args.target.as_str();
            if target != "word" && target != "powerpoint" && target != "keynote" {
                return Err(format!(
                    "Unknown office target “{target}” — the targets are word, powerpoint and keynote."
                ));
            }
            let insert = args.insert.as_deref().unwrap_or("picture");
            if insert != "picture" && insert != "embed" && insert != "link" {
                return Err(format!(
                    "Unknown office insert “{insert}” — the inserts are picture, embed and link."
                ));
            }
            let display = args.display.as_deref().unwrap_or("color");
            if display != "color" && display != "grayscale" && display != "bw" {
                return Err(format!(
                    "Unknown office display “{display}” — the displays are color, grayscale and bw."
                ));
            }
            if target == "keynote" && insert != "picture" {
                return Err(
                    "Keynote places the picture and always embeds it — linked and embedded objects are for Word and PowerPoint. Send it as a picture, or pick word or powerpoint."
                        .to_string(),
                );
            }
            // Exactly one of the four id fields: one image per document, or
            // several ids for one document with one page/slide each.
            let graph_ids: Vec<String> = args
                .graph_ids
                .clone()
                .unwrap_or_default()
                .into_iter()
                .filter(|id| !id.trim().is_empty())
                .collect();
            let figure_ids: Vec<String> = args
                .figure_ids
                .clone()
                .unwrap_or_default()
                .into_iter()
                .filter(|id| !id.trim().is_empty())
                .collect();
            let (node_id, fallback) = match (&args.graph_id, &args.figure_id, graph_ids.first(), figure_ids.first()) {
                (Some(g), None, None, None) if !g.trim().is_empty() => (g.as_str(), "graph"),
                (None, Some(f), None, None) if !f.trim().is_empty() => (f.as_str(), "figure"),
                (None, None, Some(g), None) => (g.as_str(), "graph"),
                (None, None, None, Some(f)) => (f.as_str(), "figure"),
                _ => {
                    return Err(
                        "Pass exactly one of graph_id, figure_id, graph_ids and figure_ids — one graph or figure per send, or several ids for one document with one page or slide each."
                            .to_string(),
                    );
                }
            };
            let dpi = args.dpi.as_deref().unwrap_or("300");
            if !EXPORT_DPIS.contains(&dpi) {
                return Err(format!(
                    "Unknown resolution “{dpi}” — the resolutions are 100, 150, 300, 600, 900, 1200 DPI."
                ));
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let ext = if target == "word" {
                "docx"
            } else if target == "powerpoint" {
                "pptx"
            } else {
                "key"
            };
            let path = match &args.path {
                Some(p) if !p.trim().is_empty() => ensure_export_extension(p, ext),
                _ => self
                    .default_export_path(&project_id, node_id, fallback, ext)?
                    .to_string_lossy()
                    .into_owned(),
            };
            let mut job_args = serde_json::json!({ "target": target, "dpi": dpi, "insert": insert, "display": display, "path": path });
            if let Some(g) = &args.graph_id {
                job_args["graph_id"] = serde_json::Value::String(g.clone());
            }
            if let Some(f) = &args.figure_id {
                job_args["figure_id"] = serde_json::Value::String(f.clone());
            }
            if !graph_ids.is_empty() {
                job_args["graph_ids"] = serde_json::Value::Array(graph_ids.into_iter().map(serde_json::Value::String).collect());
            }
            if !figure_ids.is_empty() {
                job_args["figure_ids"] = serde_json::Value::Array(figure_ids.into_iter().map(serde_json::Value::String).collect());
            }
            self.run_export_job(&project_id, "export-office", job_args).await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_export_office", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_export_office", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Inspect a Word/PowerPoint document for the Titer graphs it
    /// carries (its relink manifest) — read-only, the file is untouched.
    #[tool(
        name = "titer_inspect_office_document",
        description = "Inspect a Word (.docx) or PowerPoint (.pptx) document for the Titer graphs it carries: whether it has a Titer relink manifest and an embedded project snapshot, each graph's media slot, graph_id and title, and any recorded-hash mismatches (pictures changed since export). Read-only — the file is untouched. Documents sent from Titer (Send to Word/PowerPoint, titer_export_office) carry the manifest; titer_relink_office_document updates their pictures in place.",
        annotations(
            title = "Inspect Office document",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn inspect_office_document(
        &self,
        Parameters(args): Parameters<InspectOfficeArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "path": args.path });
        let result: Result<serde_json::Value, String> = async {
            office_document_format(&args.path)?;
            if !std::path::Path::new(&args.path).is_file() {
                return Err(format!("No file at “{}” — check the path and ask again.", args.path));
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            self.run_export_job(&project_id, "inspect-office", serde_json::json!({ "path": args.path })).await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_inspect_office_document", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_inspect_office_document", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Inspect an exported PDF/EPS/TIFF for journal print readiness
    /// (G3-1) — read-only, the file is untouched.
    #[tool(
        name = "titer_inspect_export_preflight",
        description = "Inspect an exported figure file (.pdf, .eps or .tiff) for journal print readiness: dimensions in mm, DPI, colour space, embedded/referenced fonts and whether text is outlined as paths. Optional journal (nature, science, cell, pnas, plos) checks the journal's max figure width; require_outlined_text warns when font references remain; TIFF below 300 DPI always warns. Read-only — the file is untouched. Returns the report with ok and warnings.",
        annotations(
            title = "Inspect export preflight",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn inspect_export_preflight(
        &self,
        Parameters(args): Parameters<ExportPreflightArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "path": args.path, "journal": args.journal });
        let result: Result<serde_json::Value, String> = async {
            let lower = args.path.to_lowercase();
            if !(lower.ends_with(".pdf") || lower.ends_with(".eps") || lower.ends_with(".tif") || lower.ends_with(".tiff")) {
                return Err(format!("Export preflight needs a .pdf, .eps or .tiff file — \u{201c}{}\u{201d} is none of those.", args.path));
            }
            if let Some(journal) = &args.journal {
                if !["nature", "science", "cell", "pnas", "plos"].contains(&journal.as_str()) {
                    return Err(format!("Unknown journal \u{201c}{journal}\u{201d} — use nature, science, cell, pnas or plos."));
                }
            }
            if !std::path::Path::new(&args.path).is_file() {
                return Err(format!("No file at \u{201c}{}\u{201d} — check the path and ask again.", args.path));
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let mut job_args = serde_json::json!({ "path": args.path });
            if let Some(journal) = &args.journal {
                job_args["journal"] = serde_json::Value::String(journal.clone());
            }
            if let Some(require) = args.require_outlined_text {
                job_args["require_outlined_text"] = serde_json::Value::Bool(require);
            }
            self.run_export_job(&project_id, "export-preflight", job_args).await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_inspect_export_preflight", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_inspect_export_preflight", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Update a Word/PowerPoint document's Titer graph pictures in
    /// place from the open project. Destructive: it overwrites the
    /// document (unless out_path names a copy).
    #[tool(
        name = "titer_relink_office_document",
        description = "Update the Titer graph pictures inside a Word (.docx) or PowerPoint (.pptx) document in place, re-rendered from the open project at dpi 100/150/300/600/900/1200 (default 300): only the matching media parts change (plus the embedded project snapshot when the document carries one) — user prose, styles, comments and slides are untouched. The document must carry a Titer relink manifest (sent from Titer via Send to Word/PowerPoint or titer_export_office); graphs not in this project are reported in unmatched and left as they were. Overwrites path unless out_path names where to write instead.",
        annotations(
            title = "Update graphs in Office document",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn relink_office_document(
        &self,
        Parameters(args): Parameters<RelinkOfficeArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "path": args.path, "out_path": args.out_path, "dpi": args.dpi });
        let result: Result<serde_json::Value, String> = async {
            office_document_format(&args.path)?;
            if let Some(out_path) = &args.out_path {
                office_document_format(out_path)?;
            }
            let dpi = args.dpi.as_deref().unwrap_or("300");
            if !EXPORT_DPIS.contains(&dpi) {
                return Err(format!(
                    "Unknown resolution “{dpi}” — the resolutions are 100, 150, 300, 600, 900, 1200 DPI."
                ));
            }
            if !std::path::Path::new(&args.path).is_file() {
                return Err(format!("No file at “{}” — check the path and ask again.", args.path));
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let mut job_args = serde_json::json!({ "path": args.path, "dpi": dpi });
            if let Some(out_path) = &args.out_path {
                job_args["out_path"] = serde_json::Value::String(out_path.clone());
            }
            self.run_export_job(&project_id, "relink-office", job_args).await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_relink_office_document", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_relink_office_document", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Export one table's data as CSV (default), XLSX, TXT or Prism XML. Excluded
    /// cells are written empty by default, matching what analyses see; the
    /// `excluded_values` option can write the value instead, or the value
    /// with an asterisk (Prism's Export dialog choices), `decimal_separator`
    /// picks "." or ",", and `include_column_titles` drops the header row
    /// — all three for CSV/TXT/XLSX only. Prism XML keeps subcolumns,
    /// excluded values and row titles; a Nested or Multiple-variables
    /// table has no Prism counterpart and the export fails naming the table.
    #[tool(
        name = "titer_export_table_data",
        description = "Export one table's data as a file: format csv (default), xlsx, txt (tab-separated), or xml (Prism XML — keeps subcolumns, excluded values and row titles). Excluded cells are written empty by default, matching what analyses see; excluded_values \"blank\" (default), \"value\" or \"asterisk\", decimal_separator \".\" (default) or \",\", and include_column_titles (default true) apply to csv/xlsx/txt. path omitted = beside the project file, else <Documents>/Titer Exports. Returns the written path and row count.",
        annotations(
            title = "Export table data",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn export_table_data(
        &self,
        Parameters(args): Parameters<ExportTableDataArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "table_id": args.table_id, "format": args.format, "path": args.path, "excluded_values": args.excluded_values, "decimal_separator": args.decimal_separator, "include_column_titles": args.include_column_titles });
        let result: Result<serde_json::Value, String> = async {
            let format = args.format.as_deref().unwrap_or("csv");
            if !TABLE_DATA_FORMATS.contains(&format) {
                return Err(format!(
                    "Unknown table format “{format}” — the formats are csv, xlsx, txt, xml."
                ));
            }
            if let Some(excluded_values) = args.excluded_values.as_deref() {
                if !["blank", "value", "asterisk"].contains(&excluded_values) {
                    return Err(format!(
                        "Unknown excluded_values “{excluded_values}” — the choices are blank, value, asterisk."
                    ));
                }
            }
            if let Some(decimal_separator) = args.decimal_separator.as_deref() {
                if decimal_separator != "." && decimal_separator != "," {
                    return Err(format!(
                        "Unknown decimal_separator “{decimal_separator}” — the choices are \".\" and \",\"."
                    ));
                }
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let path = match &args.path {
                Some(p) if !p.trim().is_empty() => ensure_export_extension(p, format),
                _ => self
                    .default_export_path(&project_id, &args.table_id, "table", format)?
                    .to_string_lossy()
                    .into_owned(),
            };
            let job_args = serde_json::json!({ "table_id": args.table_id, "format": format, "path": path, "excluded_values": args.excluded_values, "decimal_separator": args.decimal_separator, "include_column_titles": args.include_column_titles });
            self.run_export_job(&project_id, "export-table-data", job_args).await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_export_table_data", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_export_table_data", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Export every graph and figure (layout) in the project, one image
    /// file each, into one folder (PNG, JPEG, SVG, PDF or TIFF at
    /// 150–1200 DPI, default 300), rendered offscreen. `folder` omitted
    /// = a `<project-stem> Exports` folder beside the project file, else
    /// <Documents>/Titer Exports.
    /// Returns the folder, per-item paths, and the skipped / failed lists
    /// (a figure with no panels is skipped; a failed render never stops
    /// the batch). A big project can outrun the 120 s job wait — the
    /// error then names the job id to check with titer_read_job.
    #[tool(
        name = "titer_export_all_graphs",
        description = "Export every graph and figure (layout) in the project, one image file each, into one folder: format png/jpeg/svg/pdf/tiff/eps/bmp, dpi 100/150/300/600/900/1200 (default 300, ignored for SVG/EPS/PDF); preset publication = TIFF at 300 DPI (an explicit format/dpi wins over the preset). Rendered offscreen — nothing need be open on screen. folder omitted = a '<project-stem> Exports' folder beside the project file, else <Documents>/Titer Exports. include_graphs/include_figures default true; graph_ids/figure_ids export exactly those (when either list is given, only the listed items export). single_file = true with format pdf writes the batch as ONE multipage PDF (combined.pdf) instead of one file per sheet. Returns the folder, per-item paths, and skipped/failed lists — a figure with no panels is skipped, a failed render is reported per item and never stops the batch.",
        annotations(
            title = "Export all graphs",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn export_all_graphs(
        &self,
        Parameters(args): Parameters<ExportAllGraphsArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "format": args.format, "preset": args.preset, "dpi": args.dpi, "folder": args.folder, "include_graphs": args.include_graphs, "include_figures": args.include_figures, "graph_ids": args.graph_ids, "figure_ids": args.figure_ids, "single_file": args.single_file });
        let result: Result<serde_json::Value, String> = async {
            let (format, dpi) = resolve_export_preset(args.format.as_deref(), args.dpi.as_deref(), args.preset.as_deref())?;
            if !EXPORT_FORMATS.contains(&format.as_str()) {
                return Err(format!(
                    "Unknown export format “{format}” — the formats are png, jpeg, svg, pdf, tiff, eps, bmp."
                ));
            }
            if !EXPORT_DPIS.contains(&dpi.as_str()) {
                return Err(format!(
                    "Unknown resolution “{dpi}” — the resolutions are 100, 150, 300, 600, 900, 1200 DPI."
                ));
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let folder = match &args.folder {
                Some(f) if !f.trim().is_empty() => f.trim().to_string(),
                _ => self
                    .default_export_dir(&project_id)?
                    .to_string_lossy()
                    .into_owned(),
            };
            let mut job_args = serde_json::json!({ "folder": folder, "format": format, "dpi": dpi });
            if let Some(v) = args.include_graphs {
                job_args["include_graphs"] = serde_json::json!(v);
            }
            if let Some(v) = args.include_figures {
                job_args["include_figures"] = serde_json::json!(v);
            }
            if let Some(v) = &args.graph_ids {
                job_args["graph_ids"] = serde_json::json!(v);
            }
            if let Some(v) = &args.figure_ids {
                job_args["figure_ids"] = serde_json::json!(v);
            }
            if let Some(v) = args.single_file {
                job_args["single_file"] = serde_json::json!(v);
            }
            self.run_export_job(&project_id, "export-all-graphs", job_args).await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_export_all_graphs", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_export_all_graphs", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// List the project's table folders (named, coloured sidebar groups): each folder's id, name, colour, collapsed state and table ids, plus the ungrouped table ids. Ask this before creating, updating, deleting or assigning a folder instead of guessing an id.
    #[tool(
        name = "titer_list_table_folders",
        description = "List the project's table folders (named, coloured sidebar groups): each folder's id, name, colour, collapsed state and table ids, plus the ungrouped table ids. Ask this before creating, updating, deleting or assigning a folder instead of guessing an id.",
        annotations(
            title = "List table folders",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn list_table_folders(
        &self,
        Parameters(args): Parameters<ListTableFoldersArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({});
            let job = self.state.enqueue_job(&project_id, "list-table-folders", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The folder job finished without reporting a result.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The folder job failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_list_table_folders", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_list_table_folders", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Create a table folder (a named, coloured sidebar group of tables), optionally with a table in it straight away. A duplicate name is numbered, never refused. Colour is red, orange, yellow, green, blue or purple (default blue).
    #[tool(
        name = "titer_create_table_folder",
        description = "Create a table folder (a named, coloured sidebar group of tables), optionally with a table in it straight away. A duplicate name is numbered, never refused. Colour is red, orange, yellow, green, blue or purple (default blue).",
        annotations(
            title = "Create table folder",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn create_table_folder(
        &self,
        Parameters(args): Parameters<CreateTableFolderArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "name": args.name, "color": args.color, "table_id": args.table_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "name": args.name, "color": args.color, "table_id": args.table_id });
            let job = self.state.enqueue_job(&project_id, "create-table-folder", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The folder job finished without reporting a result.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The folder job failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_create_table_folder", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_create_table_folder", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Rename, recolour and/or fold/unfold a table folder. Pass at least one of name, color, collapsed. Folder names stay unique.
    #[tool(
        name = "titer_update_table_folder",
        description = "Rename, recolour and/or fold/unfold a table folder. Pass at least one of name, color, collapsed. Folder names stay unique.",
        annotations(
            title = "Update table folder",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn update_table_folder(
        &self,
        Parameters(args): Parameters<UpdateTableFolderArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "folder_id": args.folder_id, "name": args.name, "color": args.color, "collapsed": args.collapsed });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "folder_id": args.folder_id, "name": args.name, "color": args.color, "collapsed": args.collapsed });
            let job = self.state.enqueue_job(&project_id, "update-table-folder", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The folder job finished without reporting a result.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The folder job failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_update_table_folder", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_update_table_folder", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Delete a table folder. Its tables are kept and return to the ungrouped list; no data is deleted. Undoable.
    /// Destructive like its delete peers (`titer_delete_layout`,
    /// `titer_delete_drawing_object`, `titer_delete_floating_note`):
    /// the folder itself is deleted, so the hint keeps it in the
    /// chat's destructive tier.
    #[tool(
        name = "titer_delete_table_folder",
        description = "Delete a table folder. Its tables are kept and return to the ungrouped list; no data is deleted. Undoable.",
        annotations(
            title = "Delete table folder",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn delete_table_folder(
        &self,
        Parameters(args): Parameters<DeleteTableFolderArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "folder_id": args.folder_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "folder_id": args.folder_id });
            let job = self.state.enqueue_job(&project_id, "delete-table-folder", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The folder job finished without reporting a result.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The folder job failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_delete_table_folder", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_delete_table_folder", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Move a table into a table folder, or ungroup it by omitting folder_id. The table's analyses and graphs travel with it.
    #[tool(
        name = "titer_set_table_folder",
        description = "Move a table into a table folder, or ungroup it by omitting folder_id. The table's analyses and graphs travel with it.",
        annotations(
            title = "Set table folder",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn set_table_folder(
        &self,
        Parameters(args): Parameters<SetTableFolderArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "table_id": args.table_id, "folder_id": args.folder_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "table_id": args.table_id, "folder_id": args.folder_id });
            let job = self.state.enqueue_job(&project_id, "set-table-folder", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The folder job finished without reporting a result.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The folder job failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_set_table_folder", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_set_table_folder", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Set a sheet's note, Finder-style tags and/or Navigator highlight (the sidebar metadata). Pass at least one of note, tags, highlight; null note/highlight or an empty tags array clears that field, omitting it leaves it. Tag colours: red, orange, yellow, green, blue, purple, gray. Highlight colours: red, orange, yellow, green, blue, purple.
    #[tool(
        name = "titer_update_sheet_metadata",
        description = "Set a sheet's note, Finder-style tags and/or Navigator highlight (the sidebar metadata). Pass at least one of note, tags, highlight; null note/highlight or an empty tags array clears that field, omitting it leaves it. Tag colours: red, orange, yellow, green, blue, purple, gray. Highlight colours: red, orange, yellow, green, blue, purple.",
        annotations(
            title = "Update sheet metadata",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn update_sheet_metadata(
        &self,
        Parameters(args): Parameters<UpdateSheetMetadataArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        // The activity log records which fields were given, never the
        // note text itself.
        let call_args = serde_json::json!({ "project_id": args.project_id, "node_id": args.node_id, "note": args.note.as_ref().map(|n| n.is_some()), "tags": args.tags, "highlight": args.highlight });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let mut job_args = serde_json::json!({ "node_id": args.node_id });
            if let Some(note) = &args.note {
                job_args["note"] = serde_json::json!(note);
            }
            if let Some(tags) = &args.tags {
                job_args["tags"] = serde_json::json!(tags);
            }
            if let Some(highlight) = &args.highlight {
                job_args["highlight"] = serde_json::json!(highlight);
            }
            let job = self.state.enqueue_job(&project_id, "update-sheet-metadata", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The sheet job finished without reporting a result.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The sheet job failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_update_sheet_metadata", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_update_sheet_metadata", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Make a sheet (table, analysis, graph, figure or info sheet) the active one in the window, as clicking it in the sidebar does.
    #[tool(
        name = "titer_activate_node",
        description = "Make a sheet (table, analysis, graph, figure or info sheet) the active one in the window, as clicking it in the sidebar does.",
        annotations(
            title = "Activate sheet",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn activate_node(
        &self,
        Parameters(args): Parameters<ActivateNodeArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "node_id": args.node_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "node_id": args.node_id });
            let job = self.state.enqueue_job(&project_id, "activate-node", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The sheet job finished without reporting a result.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The sheet job failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_activate_node", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_activate_node", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Move a tab to a 0-based tab-bar position (clamped to the bar). The active tab does not change; ask titer_list_tabs for the current order first.
    #[tool(
        name = "titer_move_tab",
        description = "Move a tab to a 0-based tab-bar position (clamped to the bar). The active tab does not change; ask titer_list_tabs for the current order first.",
        annotations(
            title = "Move tab",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn move_tab(
        &self,
        Parameters(args): Parameters<MoveTabArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "tab_id": args.tab_id, "to_index": args.to_index });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "tab_id": args.tab_id, "to_index": args.to_index });
            let job = self.state.enqueue_job(&project_id, "move-tab", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The sheet job finished without reporting a result.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The sheet job failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_move_tab", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_move_tab", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Read the Preferences-dialog settings an agent may see (autosave, theme, fonts, units, decimal separator, FlowJo module, print settings, new-graph defaults, default folders, clipboard options, …) plus the feedback-sharing choice read-only. Telemetry consent is not exposed.
    #[tool(
        name = "titer_get_preferences",
        description = "Read the Preferences-dialog settings: autosave, zoom reset, theme, note/default font, measurement unit, decimal separator, category/title autocomplete, graph alerts, FlowJo module, auto-update check, P-value format and digits, auto-create info sheet, extended log, and the object settings printSettings, newGraphDefaults, defaultLocations and clipboardOptions, plus feedbackSharing read-only (set it with titer_set_feedback_sharing, feedback group). Telemetry consent is never exposed to agents.",
        annotations(
            title = "Get preferences",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn get_preferences(
        &self,
        Parameters(args): Parameters<GetPreferencesArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job = self.state.enqueue_job(&project_id, "get-preferences", serde_json::json!({}), serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The preferences job finished without reporting a result.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The preferences job failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_get_preferences", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_get_preferences", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Set one preference by key (see titer_get_preferences for the keys and values); object preferences take a partial object naming only the fields to change. Takes effect immediately, like the Preferences dialog.
    #[tool(
        name = "titer_set_preference",
        description = "Set one preference by key: autosave, zoomResetOnSwitch, categoryAutocomplete, autocompleteTitles, graphAlerts, flowJoModule, autoUpdateCheck, autoCreateInfo, extendedLog (booleans); theme (system/light/dark), noteFont (system/arial/times/courier), defaultFont (arial/helvetica/times/courier), measurementUnit (in/cm), decimalSeparator (. or ,), pValueFormat (p<0.0001/p<0.001/exact); pValueDigits (integer 0-6); or an object preference — printSettings, newGraphDefaults, defaultLocations, clipboardOptions — as a partial object naming only the fields to change (unknown fields and out-of-range values refuse by name). Takes effect immediately. Telemetry consent cannot be changed by an agent, and feedbackSharing is set only via titer_set_feedback_sharing (feedback group).",
        annotations(
            title = "Set preference",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn set_preference(
        &self,
        Parameters(args): Parameters<SetPreferenceArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "key": args.key, "value": args.value });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job_args = serde_json::json!({ "key": args.key, "value": args.value });
            let job = self.state.enqueue_job(&project_id, "set-preference", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The preferences job finished without reporting a result.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The preferences job failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_set_preference", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_set_preference", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Read-only update status: running version, the channel's latest for this platform, and whether an update is optional, forced, or paused. Never downloads or installs — that stays the user's Update Now click.
    #[tool(
        name = "titer_update_status",
        description = "Read-only update status: the running version, the update channel's latest version for this platform, and the state (quiet, optional, forced, disabled, or unknown when the channel did not answer). Never downloads or installs an update.",
        annotations(
            title = "Update status",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = true
        )
    )]
    async fn update_status(
        &self,
        Parameters(args): Parameters<GetPreferencesArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job = self.state.enqueue_job(&project_id, "update-status", serde_json::json!({}), serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The update-status job finished without reporting a result.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The update-status job failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_update_status", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_update_status", call_args, false, Some(&e));
                Err(e)
            }
        }
    }
}
