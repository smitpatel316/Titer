use super::*;
use rmcp::{handler::server::wrapper::Parameters, tool, tool_router, Json};
use std::time::Duration;

impl TiterMcpServer {
    // ── Analyses — run-analysis core (L4) ────────────────────────────────
    // `titer_run_analysis` creates the node (a `create-analysis` dispatch
    // job, awaited — creation is synchronous store work, so a bad param
    // surfaces here as a tool error) and enqueues the run (a `run-analysis`
    // job, returned immediately with its job_id: GAP-6, a run can outlast
    // the bridge's 300 s timeout). `titer_rerun_analysis` enqueues the
    // same run job for an existing node — no new node, and optional param
    // overrides the frontend merges over the node's stored params (see
    // `run-analysis` in src/store/mcp-dispatch.ts). Both offer
    // `await_result`: wait up to `await_seconds` for the run and return
    // its result inline, falling back to the queued shape when the run
    // is still going at the window.

    /// The await window for an `await_result` run: the default 30 s, or
    /// the caller's seconds — rejected outside 1–120, never silently
    /// clamped (an out-of-range window is a caller error, like any other
    /// out-of-range param).
    pub(super) fn await_window(await_seconds: Option<u64>) -> Result<u64, String> {
        match await_seconds {
            None => Ok(30),
            Some(s) if (1..=120).contains(&s) => Ok(s),
            Some(s) => Err(format!("“await_seconds” must be between 1 and 120 — got {s}.")),
        }
    }

    /// Enqueue a `run-analysis` job for an existing analysis node and,
    /// when `await_result` is set, wait up to `await_seconds` for it: a
    /// finished run returns its result inline (`status: "done"`,
    /// `result` is the full AnalysisResult); a run still going at the
    /// window returns the queued shape, so the client polls
    /// `titer_read_job`. A run that finishes in error — a failed job, a
    /// cancelled job, or a result carrying an error — surfaces as a tool
    /// error either way. `params` are overrides for the run-analysis job
    /// (rerun only); `None` runs the node as stored.
    async fn enqueue_run(
        &self,
        project_id: &str,
        analysis_id: &str,
        analysis_type: &str,
        params: Option<serde_json::Value>,
        await_result: bool,
        await_seconds: u64,
    ) -> Result<serde_json::Value, String> {
        let mut job_args = serde_json::json!({ "analysis_id": analysis_id });
        if let Some(params) = params {
            job_args["params"] = params;
        }
        let run = self.state.enqueue_job(
            project_id,
            "run-analysis",
            job_args,
            serde_json::json!({ "analysis_id": analysis_id, "analysis_type": analysis_type }),
        )?;
        let queued = serde_json::json!({
            "job_id": run.job_id,
            "status": "queued",
            "analysis_id": analysis_id,
            "project_id": project_id,
        });
        if !await_result {
            return Ok(queued);
        }
        match self.state.await_job_or_timeout(&run.job_id, Duration::from_secs(await_seconds)).await? {
            None => {
                let mut out = queued;
                out["note"] = serde_json::Value::String(format!(
                    "The run did not finish within {await_seconds} s; poll titer_read_job for {} instead of re-running.",
                    run.job_id
                ));
                Ok(out)
            }
            Some(done) => {
                if done.status == JobStatus::Done {
                    let result =
                        done.result.ok_or_else(|| "The run finished without reporting a result.".to_string())?;
                    if let Some(err) = result.get("error").and_then(|v| v.as_str()) {
                        return Err(err.to_string());
                    }
                    Ok(serde_json::json!({
                        "job_id": run.job_id,
                        "status": "done",
                        "analysis_id": analysis_id,
                        "project_id": project_id,
                        "result": result,
                    }))
                } else if done.status == JobStatus::Cancelled {
                    Err(done.error.unwrap_or_else(|| "The run was cancelled.".to_string()))
                } else {
                    Err(done.error.unwrap_or_else(|| "The run failed.".to_string()))
                }
            }
        }
    }
}

#[tool_router(router = tools_analyses, vis = "pub(super)")]
impl TiterMcpServer {
    /// Run an analysis on a table: creates the analysis node and enqueues
    /// the run, returning immediately with a job_id to poll (titer_read_job)
    /// — unless await_result is set, in which case a run that finishes
    /// within await_seconds returns its result inline instead.
    /// params must match the AnalysisParams member for the analysis_type;
    /// an unknown or out-of-range param is rejected with the valid choices,
    /// never silently defaulted. compare-many-groups is not a type — pass a
    /// concrete one (anova, kruskal-wallis, rm-anova, friedman);
    /// interpolation is analysis_type nonlinear-regression with
    /// params.interpolate.
    #[tool(
        name = "titer_run_analysis",
        description = "Run an analysis on a table: creates the analysis node and enqueues the run, returning immediately with a job_id to poll (titer_read_job). With await_result true, a run that finishes within await_seconds (default 30, 1-120) returns its result inline instead (status done); a slower run falls back to the queued shape. params must match the AnalysisParams member for the analysis_type; an unknown or out-of-range param is rejected with the valid choices, never silently defaulted. Ask titer_get_analysis_params for the valid params first. Pass a concrete type, never compare-many-groups (use anova, kruskal-wallis, rm-anova or friedman); interpolation is analysis_type nonlinear-regression with params.interpolate.",
        annotations(
            title = "Run analysis",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn run_analysis(
        &self,
        Parameters(args): Parameters<RunAnalysisArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let run_args = serde_json::json!({
            "project_id": args.project_id,
            "table_id": args.table_id,
            "analysis_type": args.analysis_type,
            "params": args.params,
            "name": args.name,
            "await_result": args.await_result,
            "await_seconds": args.await_seconds,
        });
        let result: Result<serde_json::Value, String> = async {
            validate_analysis_type(&args.analysis_type)?;
            if let Some(params) = &args.params {
                if !params.is_object() {
                    return Err("“params” must be an object of named parameters.".into());
                }
            }
            let window = Self::await_window(args.await_seconds)?;
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            // The table must exist before anything is created: a run with no
            // table to run on is refused here, not after a node is made.
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_node(snap, &args.table_id, "table")?;
            }
            let mut create_args = serde_json::json!({
                "table_id": args.table_id,
                "analysis_type": args.analysis_type,
            });
            if let Some(params) = &args.params {
                create_args["params"] = params.clone();
            }
            if let Some(name) = &args.name {
                if name.is_empty() {
                    return Err("“name” must not be empty.".into());
                }
                create_args["name"] = serde_json::Value::String(name.clone());
            }
            let created = self.state.enqueue_job(&project_id, "create-analysis", create_args, serde_json::json!({}))?;
            let done = self.state.await_job(&created.job_id, Duration::from_secs(30)).await?;
            if done.status != JobStatus::Done {
                return Err(done.error.unwrap_or_else(|| "Creating the analysis failed.".to_string()));
            }
            let analysis_id = done
                .result
                .as_ref()
                .and_then(|r| r.get("analysis_id"))
                .and_then(|v| v.as_str())
                .ok_or_else(|| "The analysis was created without reporting its id.".to_string())?
                .to_string();
            self.enqueue_run(&project_id, &analysis_id, &args.analysis_type, None, args.await_result, window)
                .await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_run_analysis", run_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_run_analysis", run_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// List the installed plugin analyses: every registered plugin
    /// analysis with its label and the table types it applies to — the
    /// discovery call before `titer_run_plugin_analysis`. The list is
    /// app-wide (the registry is not per-project), but the job that reads
    /// it runs in a project window, so a project must be open.
    #[tool(
        name = "titer_list_plugin_analyses",
        description = "List the installed plugin analyses: each one's namespaced id (plugin:<plugin-id>:<analysis-id>), label, and the table types it applies to. Ask this before titer_run_plugin_analysis instead of guessing an id. A project must be open (the list is read through a project window).",
        annotations(
            title = "List plugin analyses",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn list_plugin_analyses(
        &self,
        Parameters(args): Parameters<ListPluginAnalysesArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let list_args = serde_json::json!({ "project_id": args.project_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job = self.state.enqueue_job(
                &project_id,
                "list-plugin-analyses",
                serde_json::json!({}),
                serde_json::json!({}),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status != JobStatus::Done {
                return Err(done.error.unwrap_or_else(|| "Listing the plugin analyses failed.".to_string()));
            }
            done.result.ok_or_else(|| "The list finished without reporting a result.".to_string())
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_list_plugin_analyses", list_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_list_plugin_analyses", list_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Run a plugin analysis on a table: creates the analysis node and
    /// enqueues the run, returning immediately with a job_id to poll
    /// (titer_read_job) — unless await_result is set, in which case a run
    /// that finishes within await_seconds returns its result inline
    /// instead. params must match the plugin's declared parameters; an
    /// unknown or out-of-range param is rejected with the valid choices,
    /// never silently defaulted. Ask titer_list_plugin_analyses for the
    /// installed ids first.
    #[tool(
        name = "titer_run_plugin_analysis",
        description = "Run a plugin analysis on a table: creates the analysis node and enqueues the run, returning immediately with a job_id to poll (titer_read_job). With await_result true, a run that finishes within await_seconds (default 30, 1-120) returns its result inline instead (status done); a slower run falls back to the queued shape. params must match the plugin analysis's declared parameters; an unknown or out-of-range param is rejected with the valid choices, never silently defaulted. Ask titer_list_plugin_analyses for the installed ids first.",
        annotations(
            title = "Run plugin analysis",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn run_plugin_analysis(
        &self,
        Parameters(args): Parameters<RunPluginAnalysisArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let run_args = serde_json::json!({
            "project_id": args.project_id,
            "table_id": args.table_id,
            "analysis_id": args.analysis_id,
            "params": args.params,
            "name": args.name,
            "await_result": args.await_result,
            "await_seconds": args.await_seconds,
        });
        let result: Result<serde_json::Value, String> = async {
            if !args.analysis_id.starts_with("plugin:") || args.analysis_id.split(':').count() != 3 {
                return Err(format!(
                    "“{}” is not a plugin analysis id — pass a namespaced id (plugin:<plugin-id>:<analysis-id>). Ask titer_list_plugin_analyses for the installed ones.",
                    args.analysis_id
                ));
            }
            if let Some(params) = &args.params {
                if !params.is_object() {
                    return Err("“params” must be an object of named parameters.".into());
                }
            }
            let window = Self::await_window(args.await_seconds)?;
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_node(snap, &args.table_id, "table")?;
            }
            let mut create_args = serde_json::json!({
                "table_id": args.table_id,
                "analysis_id": args.analysis_id,
            });
            if let Some(params) = &args.params {
                create_args["params"] = params.clone();
            }
            if let Some(name) = &args.name {
                if name.is_empty() {
                    return Err("“name” must not be empty.".into());
                }
                create_args["name"] = serde_json::Value::String(name.clone());
            }
            let created = self
                .state
                .enqueue_job(&project_id, "create-plugin-analysis", create_args, serde_json::json!({}))?;
            let done = self.state.await_job(&created.job_id, Duration::from_secs(30)).await?;
            if done.status != JobStatus::Done {
                return Err(done.error.unwrap_or_else(|| "Creating the plugin analysis failed.".to_string()));
            }
            let analysis_id = done
                .result
                .as_ref()
                .and_then(|r| r.get("analysis_id"))
                .and_then(|v| v.as_str())
                .ok_or_else(|| "The plugin analysis was created without reporting its id.".to_string())?
                .to_string();
            self.enqueue_run(&project_id, &analysis_id, &args.analysis_id, None, args.await_result, window)
                .await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_run_plugin_analysis", run_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_run_plugin_analysis", run_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Re-run an existing analysis node: no new node is created, so a
    /// method/wand-created analysis becomes runnable without duplicating
    /// it, and re-running after a data edit stops requiring a brand-new
    /// node each time. Optional param overrides merge over the node's
    /// stored params (and are saved on the node); each override must be
    /// a param the analysis takes — an unknown or out-of-range override
    /// is rejected naming the valid choices, never silently defaulted.
    /// Same async job shape as titer_run_analysis, including await_result.
    #[tool(
        name = "titer_rerun_analysis",
        description = "Re-run an existing analysis node (no new node is created): enqueues the run, returning immediately with a job_id to poll (titer_read_job). With await_result true, a run that finishes within await_seconds (default 30, 1-120) returns its result inline instead (status done); a slower run falls back to the queued shape. Optional params overrides merge over the node's stored params (and are saved on the node); an unknown or out-of-range override is rejected naming the valid choices. A frozen analysis must be unfrozen first; an orphaned analysis cannot run.",
        annotations(
            title = "Re-run analysis",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn rerun_analysis(
        &self,
        Parameters(args): Parameters<RerunAnalysisArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let rerun_args = serde_json::json!({
            "project_id": args.project_id,
            "analysis_id": args.analysis_id,
            "params_given": args.params.is_some(),
            "await_result": args.await_result,
            "await_seconds": args.await_seconds,
        });
        let result: Result<serde_json::Value, String> = async {
            if let Some(params) = &args.params {
                if !params.is_object() {
                    return Err("“params” must be an object of named parameters.".into());
                }
            }
            let window = Self::await_window(args.await_seconds)?;
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            // The node must be an analysis, runnable, and not frozen or
            // orphaned — refused here, plainly, instead of after a job is
            // queued. The snapshot is retried (v1.6 race fix): a node
            // created a moment ago may not be in the snapshot cloned at
            // entry yet.
            let analysis_type = {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                let snap = self.state.snapshot_for_node(&project_id, snap.clone(), &args.analysis_id).await;
                let node = snapshot_node(&snap, &args.analysis_id, "analysis")?;
                if node.get("frozen").and_then(|v| v.as_bool()).unwrap_or(false) {
                    return Err(format!(
                        "Analysis “{}” is frozen — unfreeze it with titer_freeze_analysis before running it again.",
                        node_name(node)
                    ));
                }
                if node.get("orphaned").and_then(|v| v.as_bool()).unwrap_or(false) {
                    return Err(format!(
                        "Analysis “{}” is orphaned (its table was deleted) — orphaned analyses can't run.",
                        node_name(node)
                    ));
                }
                node.get("analysisType")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| format!("Analysis “{}” has no analysis type recorded.", node_name(node)))?
                    .to_string()
            };
            self.enqueue_run(
                &project_id,
                &args.analysis_id,
                &analysis_type,
                args.params.clone(),
                args.await_result,
                window,
            )
            .await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_rerun_analysis", rerun_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_rerun_analysis", rerun_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Freeze (or unfreeze) an analysis: a frozen result survives later
    /// data edits; unfreezing re-runs on next read.
    #[tool(
        name = "titer_freeze_analysis",
        description = "Freeze (or unfreeze) an analysis: a frozen result survives later data edits; unfreezing re-runs on next read.",
        annotations(
            title = "Freeze analysis",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn freeze_analysis(
        &self,
        Parameters(args): Parameters<FreezeAnalysisArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let freeze_args = serde_json::json!({ "project_id": args.project_id, "analysis_id": args.analysis_id, "frozen": args.frozen });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_node(snap, &args.analysis_id, "analysis")?;
            }
            let job = self.state.enqueue_job(
                &project_id,
                "freeze-analysis",
                serde_json::json!({ "analysis_id": args.analysis_id, "frozen": args.frozen }),
                serde_json::json!({ "analysis_id": args.analysis_id }),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The freeze finished without reporting.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Freezing the analysis failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_freeze_analysis", freeze_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_freeze_analysis", freeze_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Paint one cell of one results table with one of Prism's 8 cell
    /// colors (seq 325 — the paint-bucket menu), or clear it with null.
    /// The color is presentation only: it never re-runs the analysis and
    /// never changes a value, and it survives a recompute while the
    /// table's shape holds. A frozen or orphaned analysis can be painted.
    #[tool(
        name = "titer_set_result_cell_background",
        description = "Paint one cell of one results table with one of Prism's 8 cell colors (yellow, red, blue, green, purple, orange, tan, gray), or clear it with null: { analysis_id, section, row, col, color }. section is the results table's title (\"Normality\" or \"Statistics\" for the two untitled tables); row and col are 0-based within that table. The color is presentation only — it never re-runs the analysis, never changes a value, and survives a recompute while the table's shape holds.",
        annotations(
            title = "Set result cell background",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn set_result_cell_background(
        &self,
        Parameters(args): Parameters<SetResultCellBackgroundArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let paint_args = serde_json::json!({ "project_id": args.project_id, "analysis_id": args.analysis_id, "section": args.section, "row": args.row, "col": args.col, "color": args.color });
        let result: Result<serde_json::Value, String> = async {
            if let Some(color) = &args.color {
                if !CELL_BACKGROUND_COLORS.contains(&color.as_str()) {
                    return Err(format!(
                        "color “{color}” is not one of Prism's 8 cell colors: {}.",
                        CELL_BACKGROUND_COLORS.join(", ")
                    ));
                }
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_node(snap, &args.analysis_id, "analysis")?;
            }
            let job = self.state.enqueue_job(
                &project_id,
                "set-result-cell-background",
                serde_json::json!({ "analysis_id": args.analysis_id, "section": args.section, "row": args.row, "col": args.col, "color": args.color }),
                serde_json::json!({ "analysis_id": args.analysis_id }),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The paint finished without reporting.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Painting the results cell failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_set_result_cell_background", paint_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_set_result_cell_background", paint_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Freeze (or unfreeze) a data table: a frozen table can't be edited
    /// until unfrozen (seq 165 — Prism's Edit ▸ Freeze Sheet).
    #[tool(
        name = "titer_freeze_table",
        description = "Freeze (or unfreeze) a data table: a frozen table can't be edited until unfrozen.",
        annotations(
            title = "Freeze table",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn freeze_table(
        &self,
        Parameters(args): Parameters<FreezeTableArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let freeze_args =
            serde_json::json!({ "project_id": args.project_id, "table_id": args.table_id, "frozen": args.frozen });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_node(snap, &args.table_id, "table")?;
            }
            let job = self.state.enqueue_job(
                &project_id,
                "freeze-table",
                serde_json::json!({ "table_id": args.table_id, "frozen": args.frozen }),
                serde_json::json!({ "table_id": args.table_id }),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The freeze finished without reporting.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Freezing the table failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_freeze_table", freeze_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_freeze_table", freeze_args, false, Some(&e));
                Err(e)
            }
        }
    }


    /// Clone an analysis: the sheet and nothing else (seq 236) — the
    /// clone takes a fresh id and a uniquified name and lands right after
    /// its source. A table's children are not copied; Duplicate Family is
    /// the tool for that.
    #[tool(
        name = "titer_clone_analysis",
        description = "Clone an analysis: the sheet and nothing else, right after its source with a fresh id and a uniquified name.",
        annotations(
            title = "Clone analysis",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn clone_analysis(
        &self,
        Parameters(args): Parameters<CloneAnalysisArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "analysis_id": args.analysis_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_node(snap, &args.analysis_id, "analysis")?;
            }
            let job = self.state.enqueue_job(
                &project_id,
                "clone-analysis",
                serde_json::json!({ "analysis_id": args.analysis_id }),
                serde_json::json!({ "analysis_id": args.analysis_id }),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The analysis clone finished without reporting its analysis.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Cloning the analysis failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_clone_analysis", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_clone_analysis", call_args, false, Some(&e));
                Err(e)
            }
        }
    }


    /// Move an orphaned analysis under another table that offers its test
    /// (seq 242): the saved results stay until the re-run lands, and the
    /// orphan flag + source name go away. The table must offer the
    /// analysis's test, or the error names the tables that do; a live
    /// (non-orphaned) analysis cannot be re-pointed.
    #[tool(
        name = "titer_repoint_analysis",
        description = "Move an orphaned analysis under another table that offers its test: the saved results stay until the re-run lands. The table must offer the analysis's test (otherwise the error names the tables that do); a live (non-orphaned) analysis cannot be re-pointed.",
        annotations(
            title = "Re-point analysis",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn repoint_analysis(
        &self,
        Parameters(args): Parameters<RepointAnalysisArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "analysis_id": args.analysis_id, "table_id": args.table_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_node(snap, &args.analysis_id, "analysis")?;
                snapshot_node(snap, &args.table_id, "table")?;
            }
            let job = self.state.enqueue_job(
                &project_id,
                "repoint-analysis",
                serde_json::json!({ "analysis_id": args.analysis_id, "table_id": args.table_id }),
                serde_json::json!({ "analysis_id": args.analysis_id }),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The re-point finished without reporting.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Re-pointing the analysis failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_repoint_analysis", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_repoint_analysis", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Clone a figure: the sheet and nothing else (seq 236) — the clone
    /// takes a fresh id and a uniquified name and lands right after its
    /// source, its panels still pointing at the same graphs.
    #[tool(
        name = "titer_clone_figure",
        description = "Clone a figure: the sheet and nothing else, right after its source with a fresh id and a uniquified name; its panels still point at the same graphs.",
        annotations(
            title = "Clone figure",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn clone_figure(
        &self,
        Parameters(args): Parameters<CloneFigureArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "figure_id": args.figure_id });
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
                "clone-figure",
                serde_json::json!({ "figure_id": args.figure_id }),
                serde_json::json!({ "figure_id": args.figure_id }),
            )?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The figure clone finished without reporting its figure.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "Cloning the figure failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_clone_figure", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_clone_figure", call_args, false, Some(&e));
                Err(e)
            }
        }
    }


    // ── Analysis composites (L5, v1.6.0) ────────────────────────────────
    // Four tools on the L0 dispatch: simulate-data draws a table through
    // webR (one round-trip, so the tool awaits the job like the table
    // tools); apply-method / apply-wand create analysis + graph nodes (not
    // runs, as in the UI); run-script replaces the whole project via the
    // Prism-script engine, with the two-step confirm of `delete-node`.

    /// Simulate data: draw a new table of simulated values from a
    /// distribution (Analysis ▸ Simulate data…). distribution is gaussian
    /// (mean, sd), lognormal (meanlog, sdlog — the LOGGED values' mean/SD),
    /// uniform (min, max), binomial (size trials, prob 0–1), poisson
    /// (lambda) or exponential (rate, mean 1/rate). Only the fields its
    /// distribution needs are read. n is values per dataset, datasets how
    /// many columns/groups/Y series, seed the R seed (same seed + settings
    /// reproduce the table exactly). table_type is column, grouped or xy.
    #[tool(
        name = "titer_simulate_data",
        description = "Simulate data: draw a new table of simulated values from a distribution (gaussian with mean/sd, lognormal with meanlog/sdlog of the LOGGED values, uniform with min/max, binomial with size trials and prob 0-1, poisson with lambda, exponential with rate). Only the fields its distribution needs are read. n is values per dataset, datasets how many columns/groups/Y series, seed the R seed (same seed + settings reproduce the table). table_type is column, grouped or xy.",
        annotations(
            title = "Simulate data",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn simulate_data(
        &self,
        Parameters(args): Parameters<SimulateDataArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let sim_args = serde_json::json!({
            "project_id": args.project_id,
            "table_type": args.table_type,
            "distribution": args.distribution,
            "n": args.n,
            "datasets": args.datasets,
            "seed": args.seed,
            "mean": args.mean,
            "sd": args.sd,
            "meanlog": args.meanlog,
            "sdlog": args.sdlog,
            "min": args.min,
            "max": args.max,
            "size": args.size,
            "prob": args.prob,
            "lambda": args.lambda,
            "rate": args.rate,
        });
        let result: Result<serde_json::Value, String> = async {
            if !["column", "grouped", "xy"].contains(&args.table_type.as_str()) {
                return Err(format!(
                    "Unknown simulated table type “{}” — simulate builds column, grouped or xy tables.",
                    args.table_type
                ));
            }
            if !SIMULATION_DISTRIBUTIONS.contains(&args.distribution.as_str()) {
                return Err(format!(
                    "Unknown distribution “{}”. The distributions are {}.",
                    args.distribution,
                    SIMULATION_DISTRIBUTIONS.join(", ")
                ));
            }
            let n = simulate_int(&args.n, "n")?;
            let datasets = simulate_int(&args.datasets, "datasets")?;
            let seed = simulate_int(&args.seed, "seed")?;
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            self.run_table_job(
                &project_id,
                "simulate-data",
                serde_json::json!({
                    "table_type": args.table_type,
                    "distribution": args.distribution,
                    "n": n,
                    "datasets": datasets,
                    "seed": seed,
                    "mean": args.mean,
                    "sd": args.sd,
                    "meanlog": args.meanlog,
                    "sdlog": args.sdlog,
                    "min": args.min,
                    "max": args.max,
                    "size": args.size,
                    "prob": args.prob,
                    "lambda": args.lambda,
                    "rate": args.rate,
                }),
            )
            .await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_simulate_data", sim_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_simulate_data", sim_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Sample size & power (Analysis ▸ Sample size & power…): how many
    /// subjects a test needs, how much power a sample size gives, or the
    /// smallest effect it can detect — the R pwr package's job, computed
    /// locally in the frontend (noncentral t / F / chi-square CDFs, no
    /// server, no data table). A project must be open: the calculation runs
    /// as a job in a project window, so with no project open the tool errors
    /// — the engine is the frontend's, and there is no Rust-side copy. test is one-sample-t, two-sample-t,
    /// welch-t, paired-t, one-way-anova, pearson-correlation,
    /// one-proportion, two-proportions or chi-square; solve_for is n, power or effect.
    /// n is per-group n for the t tests, ANOVA and two proportions, plain n for
    /// correlation / one proportion, total N for chi-square. effect is d
    /// (t tests), f (ANOVA), r (correlation), h (one or two proportions) or w
    /// (chi-square); a one-proportion effect can be given as p0/p1
    /// instead, from which h is derived. groups is the ANOVA group count
    /// k; chi_square_df is 1 for a 2x2 table, or categories gives the
    /// goodness-of-fit df (categories - 1); sd_ratio is the Welch SD
    /// ratio. alpha defaults to 0.05, alternative to two-sided (ANOVA and
    /// chi-square are upper-tail tests, so it does not change their
    /// power). The answer is the exact n (as R pwr reports it) plus its
    /// rounded-up whole number, the power curve (power vs n, through the
    /// solved point) and the plain-language line — the same numbers the
    /// dialog returns, from the same engine.
    #[tool(
        name = "titer_sample_size_power",
        description = "Sample size & power: how many subjects a test needs, how much power a sample size gives, or the smallest effect it can detect (the R pwr package's job, computed locally, no data table). A project must be open (the calculation runs as a job in a project window). test is one-sample-t, two-sample-t, welch-t, paired-t, one-way-anova, pearson-correlation, one-proportion, two-proportions (two independent proportions, equal n per group — the 2x2 power question; p0/p1 give Cohen's h) or chi-square; solve_for is n, power or effect. n is per-group n for the t tests, ANOVA and two proportions, plain n for correlation / one proportion, total N for chi-square. effect is d (t tests), f (ANOVA), r (correlation), h (one or two proportions) or w (chi-square); a one-proportion effect can be given as p0/p1 instead. groups is the ANOVA group count k; chi_square_df is 1 for a 2x2 table, or categories gives the goodness-of-fit df; sd_ratio is the Welch SD ratio. alpha defaults to 0.05, alternative to two-sided.",
        annotations(
            title = "Sample size & power",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn sample_size_power(
        &self,
        Parameters(args): Parameters<SampleSizePowerArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        const TESTS: &[&str] = &[
            "one-sample-t",
            "two-sample-t",
            "welch-t",
            "paired-t",
            "one-way-anova",
            "pearson-correlation",
            "one-proportion",
            "two-proportions",
            "chi-square",
        ];
        let call_args = serde_json::json!({
            "project_id": args.project_id,
            "test": args.test,
            "solve_for": args.solve_for,
            "alpha": args.alpha,
            "alternative": args.alternative,
            "effect": args.effect,
            "n": args.n,
            "power": args.power,
            "groups": args.groups,
            "chi_square_df": args.chi_square_df,
            "categories": args.categories,
            "sd_ratio": args.sd_ratio,
            "p0": args.p0,
            "p1": args.p1,
        });
        let result: Result<serde_json::Value, String> = async {
            if !TESTS.contains(&args.test.as_str()) {
                return Err(format!("Unknown sample-size test “{}”. The tests are {}.", args.test, TESTS.join(", ")));
            }
            if !["n", "power", "effect"].contains(&args.solve_for.as_str()) {
                return Err(format!("Unknown solve_for “{}” — solve for n, power or effect.", args.solve_for));
            }
            if let Some(alternative) = &args.alternative {
                if alternative != "two-sided" && alternative != "one-sided" {
                    return Err(format!("Unknown alternative “{alternative}” — two-sided or one-sided."));
                }
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            self.run_table_job(
                &project_id,
                "sample-size-power",
                serde_json::json!({
                    "test": args.test,
                    "solve_for": args.solve_for,
                    "alpha": args.alpha,
                    "alternative": args.alternative,
                    "effect": args.effect,
                    "n": args.n,
                    "power": args.power,
                    "groups": args.groups,
                    "chi_square_df": args.chi_square_df,
                    "categories": args.categories,
                    "sd_ratio": args.sd_ratio,
                    "p0": args.p0,
                    "p1": args.p1,
                }),
            )
            .await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_sample_size_power", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_sample_size_power", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Scientific Workbench calculators: one read-only tool for all
    /// 31 hub engines (ELISA, serial dilution, buffer, qPCR, power,
    /// ROC, plate layout, manuscript stats, ...), dispatched to the
    /// same pure TypeScript engines the panels/dialogs use.
    #[tool(
        name = "titer_run_workbench_calculator",
        description = "Run a Scientific Workbench & Calculators engine (31 tools: enzyme-kinetics, receptor-binding, growth-kinetics, bioequivalence, elisa-4pl, dose-response-quick, protein-assay, buffer-calculator, oligo-pcr, cell-seeding, serial-dilution, bio-unit-converter, qpcr-ddct, western-blot, plate-layout, passing-bablok, method-agreement, roc-cutoff, diagnostic-accuracy, risk-ratios, noninferiority-tost, power-suite, survival-power, effect-sizes, bootstrap-ci, km-logrank, meta-diagnostics, volcano-hits, outlier-suite, plate-qc, manuscript-stats). Pass tool_id and input (a JSON object mirroring the engine input; multi-mode tools take input.mode). Call with tool_id \"list\" first to get every tool with an example_input. Read-only pure computation; a project must be open because it runs as a job in a project window.",
        annotations(
            title = "Run workbench calculator",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn run_workbench_calculator(
        &self,
        Parameters(args): Parameters<WorkbenchCalculatorArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "tool_id": args.tool_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            self.run_table_job(
                &project_id,
                "workbench-calculator",
                serde_json::json!({ "tool_id": args.tool_id, "input": args.input.unwrap_or_else(|| serde_json::json!({})) }),
            )
            .await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_run_workbench_calculator", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_run_workbench_calculator", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Guided statistical test advisor ("Which test should I run?"):
    /// evaluates the guidance decision engine in TypeScript and optionally
    /// checks compatibility against an open table's type and data.
    #[tool(
        name = "titer_recommend_tests",
        description = "Guided statistical test advisor ('Which test should I run?'): recommends ranked statistical tests for a research goal (goal: compare, associate, predict, survival, distribution, curve, reduce), shaped by the design inputs you pass (outcome, groups, design, factors, predictors, binary_outcome, categories, curve_kind, method_comparison, distribution), with plain-language rationales, caveats, normality pre-checks, and optional table_id compatibility checks against an open table.",
        annotations(
            title = "Recommend statistical tests",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn recommend_tests(
        &self,
        Parameters(args): Parameters<RecommendTestsArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        const GOALS: &[&str] = &["compare", "associate", "predict", "survival", "distribution", "curve", "reduce"];
        const OUTCOMES: &[&str] = &["continuous", "categorical", "time-to-event", "count"];
        const DESIGNS: &[&str] = &["independent", "paired", "repeated", "nested"];
        const DISTRIBUTIONS: &[&str] = &["gaussian", "not-gaussian", "unknown"];
        const CURVE_KINDS: &[&str] = &["dose-response", "binding", "enzyme", "general"];
        let call_args = serde_json::json!({
            "project_id": args.project_id,
            "table_id": args.table_id,
            "goal": args.goal,
            "outcome": args.outcome,
            "groups": args.groups,
            "design": args.design,
            "factors": args.factors,
            "distribution": args.distribution,
            "predictors": args.predictors,
            "binary_outcome": args.binary_outcome,
            "categories": args.categories,
            "curve_kind": args.curve_kind,
            "method_comparison": args.method_comparison,
        });
        let result: Result<serde_json::Value, String> = async {
            if !GOALS.contains(&args.goal.as_str()) {
                return Err(format!("Unknown guidance goal “{}”. Expected one of: {}.", args.goal, GOALS.join(", ")));
            }
            if let Some(outcome) = &args.outcome {
                if !OUTCOMES.contains(&outcome.as_str()) {
                    return Err(format!(
                        "Unknown guidance outcome “{outcome}”. Expected one of: {}.",
                        OUTCOMES.join(", ")
                    ));
                }
            }
            if let Some(design) = &args.design {
                if !DESIGNS.contains(&design.as_str()) {
                    return Err(format!(
                        "Unknown guidance design “{design}”. Expected one of: {}.",
                        DESIGNS.join(", ")
                    ));
                }
            }
            if let Some(factors) = args.factors {
                if !(1..=3).contains(&factors) {
                    return Err(format!("Invalid guidance factors {factors}. Expected 1, 2, or 3."));
                }
            }
            if let Some(distribution) = &args.distribution {
                if !DISTRIBUTIONS.contains(&distribution.as_str()) {
                    return Err(format!(
                        "Unknown guidance distribution “{distribution}”. Expected one of: {}.",
                        DISTRIBUTIONS.join(", ")
                    ));
                }
            }
            if let Some(curve_kind) = &args.curve_kind {
                if !CURVE_KINDS.contains(&curve_kind.as_str()) {
                    return Err(format!(
                        "Unknown guidance curve_kind “{curve_kind}”. Expected one of: {}.",
                        CURVE_KINDS.join(", ")
                    ));
                }
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            if let Some(table_id) = &args.table_id {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_node(snap, table_id, "table")?;
            }
            self.run_table_job(
                &project_id,
                "recommend-tests",
                serde_json::json!({
                    "table_id": args.table_id,
                    "goal": args.goal,
                    "outcome": args.outcome,
                    "groups": args.groups,
                    "design": args.design,
                    "factors": args.factors,
                    "distribution": args.distribution,
                    "predictors": args.predictors,
                    "binary_outcome": args.binary_outcome,
                    "categories": args.categories,
                    "curve_kind": args.curve_kind,
                    "method_comparison": args.method_comparison,
                }),
            )
            .await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_recommend_tests", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_recommend_tests", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Apply a .pzm method file's analyses + graphs to a table (Analysis ▸
    /// Apply Method…). Only what the table offers is applied; the rest is
    /// reported under skipped with its reason, and a graph link to an
    /// analysis that wasn't applied is dropped and named. The created
    /// analyses are nodes with params, not runs — run them with
    /// titer_run_analysis.
    #[tool(
        name = "titer_apply_method",
        description = "Apply a .pzm method file's analyses and graphs to a table (Analysis > Apply Method). Only what the table offers is applied; the rest is reported under skipped with its reason, and a graph link to an analysis that wasn't applied is dropped and named. The created analyses are nodes with params, not runs. path must be a local .pzm file, never a URL.",
        annotations(
            title = "Apply method",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn apply_method(
        &self,
        Parameters(args): Parameters<ApplyMethodArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        // The log carries the path, never the file's text.
        let method_args =
            serde_json::json!({ "project_id": args.project_id, "table_id": args.table_id, "path": args.path });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_node(snap, &args.table_id, "table")?;
            }
            let text = read_method_file(&args.path)?;
            self.run_table_job(
                &project_id,
                "apply-method",
                serde_json::json!({ "table_id": args.table_id, "text": text }),
            )
            .await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_apply_method", method_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_apply_method", method_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Use the Wand: analyse + graph this table like another table
    /// (Analysis ▸ Use Wand…). Copies the example table's analyses and
    /// graphs that apply to this table's type, in sidebar order, as one
    /// undo step. report is the Wand report (what was copied where, and
    /// what was skipped with its reason). The copied analyses are nodes
    /// with params, not runs.
    #[tool(
        name = "titer_apply_wand",
        description = "Use the Wand: analyse and graph this table like another table (Analysis > Use Wand). Copies the example table's analyses and graphs that apply to this table's type, in sidebar order, as one undo step. report is the Wand report (what was copied where, and what was skipped with its reason). The copied analyses are nodes with params, not runs.",
        annotations(
            title = "Apply Wand",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn apply_wand(&self, Parameters(args): Parameters<ApplyWandArgs>) -> Result<Json<serde_json::Value>, String> {
        let wand_args = serde_json::json!({ "project_id": args.project_id, "table_id": args.table_id, "example_table_id": args.example_table_id, "prefix": args.prefix });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                snapshot_node(snap, &args.table_id, "table")?;
                snapshot_node(snap, &args.example_table_id, "table")?;
            }
            self.run_table_job(
                &project_id,
                "apply-wand",
                serde_json::json!({ "table_id": args.table_id, "example_table_id": args.example_table_id, "prefix": args.prefix }),
            )
            .await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_apply_wand", wand_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_apply_wand", wand_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Run one analysis on many tables at once (batch analyze): creates
    /// the named analysis on every target table that offers it, as one
    /// undo step. analysis_type must name a concrete test (never a picker
    /// meta-type). report names every created analysis and every skipped
    /// table with its reason. The created analyses are nodes, not runs —
    /// read their results with titer_read_results / titer_rerun_analysis.
    #[tool(
        name = "titer_batch_run_analysis",
        description = "Run one analysis on many tables at once (batch analyze): creates the named analysis on every target table that offers it, as one undo step. analysis_type must name a concrete test (never a picker meta-type). report names every created analysis and every skipped table with its reason. The created analyses are nodes, not runs — read their results with titer_read_results / titer_rerun_analysis.",
        annotations(
            title = "Batch run analysis",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn batch_run_analysis(
        &self,
        Parameters(args): Parameters<BatchRunAnalysisArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let log_args = serde_json::json!({ "project_id": args.project_id, "analysis_type": args.analysis_type, "table_ids": args.table_ids, "name": args.name });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            {
                let snapshots = self.state.snapshots();
                let snap = snapshots.get(&project_id).ok_or_else(|| {
                    format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
                })?;
                for table_id in &args.table_ids {
                    snapshot_node(snap, table_id, "table")?;
                }
            }
            self.run_table_job(
                &project_id,
                "batch-run-analysis",
                serde_json::json!({ "analysis_type": args.analysis_type, "table_ids": args.table_ids, "params": args.params, "name": args.name }),
            )
            .await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_batch_run_analysis", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_batch_run_analysis", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Validate a workflow recipe and return its canonical
    /// `.titer-workflow` file text (seq 94 draft). Nothing is created or
    /// saved: drafting is pure. A project must be open (validation runs
    /// as a job in a project window). An invalid recipe returns
    /// valid: false with its issues (path + message; total_issues
    /// counts them all), never a tool error — fix and re-draft. A valid
    /// draft returns file (the serialised workflow) ready to save to
    /// the library or run with titer_run_workflow. Like every read, the
    /// answer is capped at the tool size limit (truncated: true past
    /// it), so a huge recipe's file/issues come back cut, not whole.
    #[tool(
        name = "titer_draft_workflow",
        description = "Validate a workflow recipe and return its canonical .titer-workflow file text (seq 94 draft). Nothing is created or saved: drafting is pure. A project must be open (the validation runs as a job in a project window). An invalid recipe returns valid: false with its issues (path + message; total_issues counts them all), never a tool error — fix and re-draft. A valid draft returns file (the serialised workflow) ready to save to the library or run with titer_run_workflow. Like every read, the answer is capped at the tool size limit (truncated: true past it), so a huge recipe's file/issues come back cut, not whole.",
        annotations(
            title = "Draft workflow",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn draft_workflow(
        &self,
        Parameters(args): Parameters<DraftWorkflowArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let log_args = serde_json::json!({ "project_id": args.project_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            self.run_table_job(&project_id, "draft-workflow", serde_json::json!({ "workflow": args.workflow }))
                .await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_draft_workflow", log_args, true, None);
                Ok(Json(draft_workflow_payload(out)))
            }
            Err(e) => {
                self.state.log_call("titer_draft_workflow", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Run a workflow recipe against run-input tables (seq 94): each
    /// step creates real nodes through the store (import / clean /
    /// analyze / graph / figure), visible in the sidebar. inputs are
    /// whole tables ({ columns, rows, … }) consumed by import steps in
    /// order. report names every step's outcome — completed-with-
    /// failures is reported, not an error. Export steps fail loudly
    /// (no export writer on the MCP path) and say so in the report.
    #[tool(
        name = "titer_run_workflow",
        description = "Run a workflow recipe against run-input tables (seq 94): each step creates real nodes through the store (import / clean / analyze / graph / figure), visible in the sidebar. inputs are whole tables ({ columns, rows, … }) consumed by import steps in order. report names every step's outcome — completed-with-failures is reported, not an error. Export steps fail loudly (no export writer on the MCP path) and say so in the report.",
        annotations(
            title = "Run workflow",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn run_workflow(
        &self,
        Parameters(args): Parameters<RunWorkflowArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let log_args = serde_json::json!({ "project_id": args.project_id, "inputs": args.inputs.len() });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            self.run_table_job(
                &project_id,
                "run-workflow",
                serde_json::json!({ "workflow": args.workflow, "inputs": args.inputs }),
            )
            .await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_run_workflow", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_run_workflow", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Run a Prism script against the whole project (File ▸ Run Script…).
    /// script is the script TEXT (Prism-script format: one command per
    /// line, // and /* */ comments, ForEach loops, GoTo/SetInfo/InsertData/
    /// ExportTable and the rest — no path form). The run replaces the
    /// current project content with what the script builds, as one undo
    /// step; a run that hits an error changes nothing. The script's file
    /// writes, graph exports, save and print effects are reported under
    /// effects, not executed. The first call (without confirm) returns
    /// needs_confirm with a warning and changes nothing; repeat with
    /// confirm true to run it.
    #[tool(
        name = "titer_run_script",
        description = "Run a Prism script against the whole project (File > Run Script). script is the script TEXT (Prism-script format: one command per line, // and /* */ comments, ForEach loops). The run replaces the current project content with what the script builds, as one undo step; a run that hits an error changes nothing. The script's file writes, graph exports, save and print effects are reported under effects, not executed. The first call (without confirm) returns needs_confirm with a warning and changes nothing; repeat with confirm true to run it.",
        annotations(
            title = "Run script",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn run_script(&self, Parameters(args): Parameters<RunScriptArgs>) -> Result<Json<serde_json::Value>, String> {
        // The log carries the script's length, never its text.
        let script_args = serde_json::json!({ "project_id": args.project_id, "script_chars": args.script.chars().count(), "confirm": args.confirm });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            if args.script.trim().is_empty() {
                return Err("“script” is empty — pass the Prism script text to run.".into());
            }
            if !args.confirm {
                return Ok(serde_json::json!({
                    "project_id": project_id,
                    "needs_confirm": true,
                    "warning": "Running this script replaces the current project's content — its tables, analyses, graphs and figures — with what the script builds. The current content is kept as one Undo step in Titer, but nothing is saved to disk until you save. File writes and graph exports the script asks for are reported, not run. Repeat with confirm: true to run it.",
                }));
            }
            let done =
                self.run_table_job(&project_id, "run-script", serde_json::json!({ "script": args.script })).await?;
            // Issue 33: a script can rewrite any table, so every
            // non-frozen analysis goes stale together.
            self.state.invalidate_all_results(&project_id);
            Ok(done)
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_run_script", script_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_run_script", script_args, false, Some(&e));
                Err(e)
            }
        }
    }
}
