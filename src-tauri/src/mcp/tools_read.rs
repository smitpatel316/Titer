use super::*;
use rmcp::{handler::server::wrapper::Parameters, tool, tool_router, Json};
use std::time::Duration;

#[tool_router(router = tools_read, vis = "pub(super)")]
impl TiterMcpServer {
    /// What is open in Titer, and the tables, analyses, graphs and figures
    /// in each project — the ids the other tools take.
    #[tool(
        name = "titer_list_projects",
        description = "List the projects open in Titer, with their tables, analyses, graphs and figures (and the ids the other tools take).",
        annotations(
            title = "List projects",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn list_projects(&self) -> Result<Json<serde_json::Value>, String> {
        let out = project_listing(&self.state.snapshots());
        self.state.log_call("titer_list_projects", serde_json::json!({}), true, None);
        Ok(Json(out))
    }

    /// The same discovery as `titer_list_projects`, as a compact digest:
    /// per project, counts plus the names + ids (and kind) of every node.
    #[tool(
        name = "titer_project_summary",
        description = "Summarise the projects open in Titer: per project, counts of tables, analyses, graphs, figures and info sheets, plus every node's id, name and kind. The cheap discovery call — the ids are what the read tools take, so a client that only needs ids never pays for a second listing.",
        annotations(
            title = "Project summary",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn project_summary(&self) -> Result<Json<serde_json::Value>, String> {
        let out = project_summary(&self.state.snapshots());
        self.state.log_call("titer_project_summary", serde_json::json!({}), true, None);
        Ok(Json(out))
    }

    /// Find nodes by name: tables, analyses, graphs, figures and info
    /// sheets, without pulling the whole project listing.
    #[tool(
        name = "titer_search",
        description = "Search the open projects for nodes by name (case-insensitive substring; an analysis or graph also matches on its type and a table on its table type, so \"anova\" finds a One-way ANOVA node whatever it is named). Figures are not searched — find them through their graphs. Returns id, name, kind and parent per match, at most 100 (the answer says how many matched in total). Omit project_id to search every open project; kind narrows to table, analysis, graph or info. Set include_content=true to also search inside sheet notes, table data notes, Info Sheet constants (names, values and notes) and Info Sheet notes, and floating notes; each match then also carries matched_in naming where it matched — one of \"name\", \"type\", \"notes\", \"table_notes\", \"info_constant\", \"info_notes\" or \"floating_note\".",
        annotations(
            title = "Search nodes",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn search(&self, Parameters(args): Parameters<SearchArgs>) -> Result<Json<serde_json::Value>, String> {
        let search_args = serde_json::json!({
            "project_id": args.project_id,
            "query": args.query,
            "kind": args.kind,
            "include_content": args.include_content,
        });
        let result = (|| {
            const KINDS: &[&str] = &["table", "analysis", "graph", "info"];
            if let Some(kind) = &args.kind {
                if !KINDS.contains(&kind.as_str()) {
                    return Err(format!("Unknown kind “{kind}”. Valid kinds: {}.", KINDS.join(", ")));
                }
            }
            if args.query.trim().is_empty() {
                return Err("“query” must not be empty.".into());
            }
            let snapshots = self.state.snapshots();
            let mut ids: Vec<&String> = match &args.project_id {
                Some(id) => {
                    if !snapshots.contains_key(id) {
                        return Err(format!(
                            "No open project with id “{id}”. Ask titer_list_projects for the open projects."
                        ));
                    }
                    vec![id]
                }
                None => snapshots.keys().collect(),
            };
            ids.sort();
            let mut matches = Vec::new();
            let mut total = 0;
            for &id in &ids {
                let (mut found, count) = search_nodes_with_options(
                    &snapshots[id],
                    &args.query,
                    args.kind.as_deref(),
                    args.include_content,
                );
                total += count;
                for m in found.drain(..) {
                    let mut m = m;
                    if let Some(obj) = m.as_object_mut() {
                        obj.insert("project_id".to_string(), serde_json::Value::String(id.to_string()));
                    }
                    matches.push(m);
                }
            }
            Ok::<_, String>(search_payload(
                &args.query,
                args.kind.as_deref(),
                ids.iter().map(|id| id.to_string()).collect(),
                matches,
                total,
            ))
        })();
        match result {
            Ok(out) => {
                self.state.log_call("titer_search", search_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_search", search_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// The valid `params` for one analysis type: fields, types, ranges,
    /// defaults and the table types that offer it — so a caller can ask
    /// before it runs instead of guessing params and failing. Pass
    /// `table_id` (with `project_id` for a non-front project) to check
    /// the analysis is offered for that table: without it the params are
    /// returned for the type alone, and a run on an unsuitable table
    /// still refuses — with it, the lookup refuses instead (seq 606).
    #[tool(
        name = "titer_get_analysis_params",
        description = "Get the valid params for one analysis type: each field's type, allowed values, numeric range and default, which table types offer the analysis, and its data gates (e.g. three-way ANOVA needs at least 2 row bands). Required means the run errors without the param; omit any other param and its default applies. Ask this before titer_run_analysis instead of guessing params. Pass table_id (with project_id for a non-front project) to check the analysis is offered for that table — without it the params are returned for the type alone, and a run on an unsuitable table still refuses.",
        annotations(
            title = "Get analysis params",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn get_analysis_params(
        &self,
        Parameters(args): Parameters<GetAnalysisParamsArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let params_args = serde_json::json!({ "analysis_type": args.analysis_type, "table_id": args.table_id });
        let result = (|| {
            validate_analysis_type(&args.analysis_type)?;
            let mut entry = analysis_params_schema(&args.analysis_type)
                .ok_or_else(|| format!("No parameter schema for “{}”.", args.analysis_type))?;
            // Table-aware: a lookup for a table the analysis is not
            // offered on refuses here, with the table's offered list —
            // the same gate `titer_run_analysis` enforces — so the
            // blessing and the run can never disagree (seq 606).
            if let Some(table_id) = &args.table_id {
                let snapshots = self.state.snapshots();
                let last = self.state.lock().last_published.clone();
                let (_id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
                let node = snapshot_node(&snap, table_id, "table")?;
                let table_type = node.get("tableType").and_then(|v| v.as_str()).unwrap_or("column");
                let offered_on = entry
                    .get("offered_on")
                    .and_then(|v| v.as_array())
                    .map(|a| a.iter().filter_map(|v| v.as_str()).collect::<Vec<_>>())
                    .unwrap_or_default();
                if !offered_on.contains(&table_type) {
                    return Err(format!(
                        "“{}” is not offered for {table_type} tables. {table_type} tables offer: {}.",
                        args.analysis_type,
                        analysis_types_offered_on(table_type).join(", ")
                    ));
                }
            }
            if let Some(obj) = entry.as_object_mut() {
                obj.insert("analysis_type".to_string(), serde_json::Value::String(args.analysis_type.clone()));
            }
            Ok::<_, String>(entry)
        })();
        match result {
            Ok(out) => {
                self.state.log_call("titer_get_analysis_params", params_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_get_analysis_params", params_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// The tables in a project: id, name, type (Column, XY, Grouped,
    /// Multiple variables, Contingency, Survival, Nested) and size.
    #[tool(
        name = "titer_list_tables",
        description = "List the data tables in a project: id, name, table type and size. Omit project_id for the front project.",
        annotations(
            title = "List tables",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn list_tables(&self, Parameters(args): Parameters<ProjectArgs>) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let result = (|| {
            let (id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            Ok::<_, String>(list_tables(&id, &snap))
        })();
        match result {
            Ok(out) => {
                self.state.log_call(
                    "titer_list_tables",
                    serde_json::json!({ "project_id": args.project_id }),
                    true,
                    None,
                );
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call(
                    "titer_list_tables",
                    serde_json::json!({ "project_id": args.project_id }),
                    false,
                    Some(&e),
                );
                Err(e)
            }
        }
    }

    /// A table's shape: its columns (with roles and value ranges), row
    /// count, and units where recorded — a summary, not a data dump, unless
    /// include_values asks for the cells (capped at max_rows, paged by
    /// offset, byte-budgeted; `values.truncated` and `next_offset` say
    /// when more rows remain). The summary stats always cover every row.
    #[tool(
        name = "titer_read_table_summary",
        description = "Read a table's summary: columns with roles, row count, value ranges and a unit hint parsed from header brackets where present (tables record no units field). Optional release_source describes the original import without certifying current cells. Returns cell values only when include_values is true (capped at max_rows, default 100, at most 1000; page with offset — values.next_offset continues, values.truncated says when the table has more rows). The column counts and ranges always cover every row. Each data column also reports integer_only (whole-number-only entry, seq 337) and the summary reports row_titles_hidden (seq 338).",
        annotations(
            title = "Read table summary",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn read_table_summary(
        &self,
        Parameters(args): Parameters<TableSummaryArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let summary_args = serde_json::json!({ "project_id": args.project_id, "table_id": args.table_id, "include_values": args.include_values, "offset": args.offset });
        let result = (|| {
            let (id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            table_summary_at(&id, &snap, &args.table_id, args.include_values, args.max_rows.unwrap_or(DEFAULT_MAX_ROWS), args.offset.unwrap_or(0))
        })();
        match result {
            Ok(out) => {
                self.state.log_call("titer_read_table_summary", summary_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_read_table_summary", summary_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// The result of a named analysis: statistics, p-values, confidence
    /// intervals and notes — as computed in this Titer session. An analysis
    /// that has not been run since Titer opened reports that plainly
    /// (status "not_computed") instead of a stale or invented result.
    /// A result too large for one payload is truncated with
    /// `truncated: true` saying so (per-row arrays are cut first).
    #[tool(
        name = "titer_read_results",
        description = "Read the result of a named analysis (statistics, p-values, confidence intervals, notes) as computed in this Titer session. If the analysis has not been run since Titer opened, the result says so (status not_computed) — open the analysis in Titer to run it. Oversized results are truncated with truncated:true and a truncation_note.",
        annotations(
            title = "Read results",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn read_results(&self, Parameters(args): Parameters<ResultsArgs>) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let result_args = serde_json::json!({ "project_id": args.project_id, "analysis_id": args.analysis_id });
        let result = (|| {
            let (id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            let results = self.state.lock().results.clone();
            read_results(&id, &snap, &results, &args.analysis_id)
        })();
        match result {
            Ok(out) => {
                self.state.log_call("titer_read_results", result_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_read_results", result_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// What a graph shows: its type, its source table, its titles and
    /// labels, the analyses it draws from, and the figures it belongs to.
    #[tool(
        name = "titer_read_graph",
        description = "Read what a graph shows: its type, source table plus any extra source tables it also plots, titles and labels, the analyses it draws from, and the figures it belongs to, with a total for each list. Oversized answers are truncated with truncated:true.",
        annotations(
            title = "Read graph",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn read_graph(&self, Parameters(args): Parameters<GraphArgs>) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let graph_args = serde_json::json!({ "project_id": args.project_id, "graph_id": args.graph_id });
        let result = (|| {
            let (id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            read_graph(&id, &snap, &args.graph_id)
        })();
        match result {
            Ok(out) => {
                self.state.log_call("titer_read_graph", graph_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_read_graph", graph_args, false, Some(&e));
                Err(e)
            }
        }
    }

    // ── Job queue tools (L0 plumbing; the tools that *create* jobs land
    // with their groups — L4's titer_run_analysis first — but the queue
    // lives here). ────────────────────────────────────────────────────────

    /// One job's state: queued / running / done / error / cancelled, with
    /// its result when done (a run-analysis result is the full
    /// `AnalysisResult`) or its error when it failed or was cancelled.
    #[tool(
        name = "titer_read_job",
        description = "Read one dispatch job's state: queued, running, done, error or cancelled, with its result when done or its error when it failed or was cancelled. Pass project_id to bind the read to that project: a job belonging to another project refuses, and a saved-script job (its result carries script text) only reads for its own project.",
        annotations(
            title = "Read job",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn read_job(&self, Parameters(args): Parameters<JobArgs>) -> Result<Json<serde_json::Value>, String> {
        let job_args = serde_json::json!({ "job_id": args.job_id, "project_id": args.project_id });
        // Peek (no retention mark) until the boundary below passes:
        // a refused read must not start the eviction clock (sweep 170).
        match self.state.peek_job(&args.job_id) {
            // Saved-script job results carry script bodies: only the
            // job's own project may recover them (in-app chat is
            // pinned to its window, so another project's chat naming
            // this job id gets the generic miss, never the text).
            // Sweep 171: mirror titer_cancel_job — a named project
            // must own the job whatever its action, so a caller
            // pinned to one project cannot read another project's
            // ordinary job result by id either. Omitting project_id
            // for an ordinary job keeps the unbound read.
            Some(job)
                if (matches!(
                    job.action.as_str(),
                    "list-saved-scripts" | "save-saved-script" | "delete-saved-script"
                ) || args.project_id.is_some())
                    && args.project_id.as_deref() != Some(job.project_id.as_str()) =>
            {
                let e = format!(
                    "No job with id \u{201c}{}\u{201d} in that project. Read a job with its own project_id.",
                    args.job_id
                );
                self.state.log_call("titer_read_job", job_args, false, Some(&e));
                Err(e)
            }
            Some(job) => {
                // Allowed: now mark a terminal job read (retention).
                let job = self.state.read_job(&args.job_id).unwrap_or(job);
                self.state.log_call("titer_read_job", job_args, true, None);
                // The job's args stay out (they can hold whole tables —
                // `job_read_payload`); the frontend got them with
                // `mcp_take_jobs`. The result is payload-capped there too.
                Ok(Json(job_read_payload(&job)))
            }
            None => {
                let e = format!("No job with id “{}”. Ask titer_list_jobs for the jobs.", args.job_id);
                self.state.log_call("titer_read_job", job_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Active + recently finished jobs, so a client that disconnected can
    /// recover instead of re-running. Omit project_id for the front
    /// project; with no project published at all, every project's jobs.
    #[tool(
        name = "titer_list_jobs",
        description = "List dispatch jobs: active and recently finished, oldest first, so a disconnected client can recover instead of re-running. Omit project_id for the front project. total_jobs counts every job; an oversized list is truncated with truncated:true — page past it by passing offset = previous page's offset + jobs_shown (jobs_shown counts only the jobs actually returned), until offset + jobs_shown reaches total_jobs.",
        annotations(
            title = "List jobs",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn list_jobs(&self, Parameters(args): Parameters<ListJobsArgs>) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let list_args = serde_json::json!({ "project_id": args.project_id, "offset": args.offset });
        let result = (|| {
            let project = match args.project_id.as_deref() {
                Some(id) => Some(id.to_string()),
                // The front project, when one has published; every project
                // otherwise (a client recovering with nothing open yet).
                None => last.clone(),
            };
            let jobs = self.state.list_jobs(project.as_deref());
            if let Some(ref pid) = project {
                if !snapshots.contains_key(pid) {
                    return Err(format!(
                        "No open project with id “{pid}”. Ask titer_list_projects for the open projects."
                    ));
                }
            }
            Ok::<_, String>(jobs_payload(&jobs, args.offset.unwrap_or(0)))
        })();
        match result {
            Ok(out) => {
                self.state.log_call("titer_list_jobs", list_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_list_jobs", list_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Cancel a dispatch job. A job already done reports `done` instead of
    /// erroring; a running analysis is interrupted in its window (a
    /// run-analysis job's cancel maps to the `cancel_r` path there), but
    /// any other running job — an export, a table write, a script, a cloud
    /// upload — runs to completion and its effects still land.
    #[tool(
        name = "titer_cancel_job",
        description = "Cancel a dispatch job. A job already done reports done instead of erroring; a running analysis is interrupted in its window, but any other running job (an export, a table write, a script, a cloud upload) runs to completion and its effects still land. Pass project_id to bind the cancel to that project: a job belonging to another project refuses, and a saved-script job only cancels for its own project.",
        annotations(
            title = "Cancel job",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn cancel_job(&self, Parameters(args): Parameters<JobArgs>) -> Result<Json<serde_json::Value>, String> {
        let job_args = serde_json::json!({ "job_id": args.job_id, "project_id": args.project_id });
        // Sweep 170: JobArgs gained project_id for the saved-script
        // read boundary, but cancel ignored it — a caller pinned to
        // one project (in-app chat) could cancel another project's
        // job by id. A named project must own the job, and a
        // saved-script job requires its own project_id, mirroring
        // titer_read_job. Omitting project_id for an ordinary job
        // keeps the pre-existing unbound cancel.
        if let Some(job) = self.state.peek_job(&args.job_id) {
            let saved_script = matches!(
                job.action.as_str(),
                "list-saved-scripts" | "save-saved-script" | "delete-saved-script"
            );
            if (saved_script || args.project_id.is_some())
                && args.project_id.as_deref() != Some(job.project_id.as_str())
            {
                let e = format!(
                    "No job with id \u{201c}{}\u{201d} in that project. Cancel a job with its own project_id.",
                    args.job_id
                );
                self.state.log_call("titer_cancel_job", job_args, false, Some(&e));
                return Err(e);
            }
        }
        match self.state.cancel_job(&args.job_id) {
            Ok((job, _sent)) => {
                self.state.log_call("titer_cancel_job", job_args, true, None);
                Ok(Json(serde_json::json!({ "job_id": job.job_id, "status": job.status })))
            }
            Err(e) => {
                self.state.log_call("titer_cancel_job", job_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// What a figure lays out: its panels (which graph sits in each cell
    /// of the grid), the grid itself, and its title — so an export can be
    /// checked before it is made.
    #[tool(
        name = "titer_read_figure",
        description = "Read a figure's layout: its panels (graph id and grid cell for each), grid and title, with total_panels counting every panel. Omit project_id for the front project. Oversized answers are truncated with truncated:true.",
        annotations(
            title = "Read figure",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn read_figure(&self, Parameters(args): Parameters<FigureArgs>) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let figure_args = serde_json::json!({ "project_id": args.project_id, "figure_id": args.figure_id });
        let result = (|| {
            let (id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            read_figure(&id, &snap, &args.figure_id)
        })();
        match result {
            Ok(out) => {
                self.state.log_call("titer_read_figure", figure_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_read_figure", figure_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// An info sheet's constants and notes, and the table it belongs to
    /// (when it has one) — the values graphs hook their axes to.
    #[tool(
        name = "titer_read_info_sheet",
        description = "Read an info sheet: its constants and notes, and the table it is linked to (if any). Omit project_id for the front project.",
        annotations(
            title = "Read info sheet",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn read_info_sheet(
        &self,
        Parameters(args): Parameters<InfoSheetArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let info_args = serde_json::json!({ "project_id": args.project_id, "info_sheet_id": args.info_sheet_id });
        let result = (|| {
            let (id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            read_info_sheet(&id, &snap, &args.info_sheet_id)
        })();
        match result {
            Ok(out) => {
                self.state.log_call("titer_read_info_sheet", info_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_read_info_sheet", info_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Floating sticky notes pinned to one sheet or across the whole project.
    #[tool(
        name = "titer_read_floating_notes",
        description = "Read floating sticky notes pinned to a sheet (by node_id) or across all sheets in the project (omit node_id). Notes are on-screen review annotations and are never printed or exported. Omit project_id for the front project.",
        annotations(
            title = "Read floating notes",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn read_floating_notes_tool(
        &self,
        Parameters(args): Parameters<ReadFloatingNotesArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let note_args = serde_json::json!({ "project_id": args.project_id, "node_id": args.node_id });
        let result = (|| {
            let (id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            read_floating_notes(&id, &snap, args.node_id.as_deref())
        })();
        match result {
            Ok(out) => {
                self.state.log_call("titer_read_floating_notes", note_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_read_floating_notes", note_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// The Activity log: what this server has done (and what failed) —
    /// the agent's own audit trail, newest last, stored JSONL as-is.
    #[tool(
        name = "titer_read_activity",
        description = "Read the Activity log (what this server has done, newest last). Lines are the stored JSONL as-is. Limit defaults to 50, at most 500. total_lines counts the lines the limit selected; an oversized answer keeps the newest lines and says truncated:true.",
        annotations(
            title = "Read activity",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn read_activity(
        &self,
        Parameters(args): Parameters<ActivityArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let limit = args.limit.unwrap_or(DEFAULT_ACTIVITY_LIMIT).clamp(1, MAX_ACTIVITY_LIMIT);
        // Stored lines pass through as-is, but one pathological line
        // (an error echoing megabytes of data) must not reach the
        // model whole: cap each returned line.
        let lines: Vec<String> = self
            .state
            .dir()
            .map(|dir| activity_lines(&dir, limit as usize))
            .unwrap_or_default()
            .into_iter()
            // Low #174: JSON lines are cut by re-serializing a parsed,
            // field-trimmed copy, so every returned line still parses.
            .map(|line| truncate_activity_line(&line))
            .collect();
        self.state.log_call("titer_read_activity", serde_json::json!({ "limit": limit }), true, None);
        Ok(Json(activity_payload(lines)))
    }

    /// The local error log (seq 452): captured uncaught exceptions,
    /// unhandled rejections and Rust panics — scrubbed of paths and user
    /// data before they were stored, newest first. Local only: reading
    /// it never sends anything (sending is a separate, consent-gated
    /// step the shell does on capture and on startup flush).
    #[tool(
        name = "titer_read_error_log",
        description = "Read the local error log (captured uncaught exceptions, unhandled rejections and Rust panics — scrubbed of paths and user data, newest first). Local only: it never sends anything. Limit defaults to 50, at most 500. total_entries counts the whole log; an oversized answer is truncated with truncated:true.",
        annotations(
            title = "Read error log",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn read_error_log(
        &self,
        Parameters(args): Parameters<ActivityArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let limit = args.limit.unwrap_or(DEFAULT_ACTIVITY_LIMIT).clamp(1, MAX_ACTIVITY_LIMIT);
        let (entries, total_entries) = self
            .state
            .dir()
            .map(|dir| {
                let mut entries = error_log_entries(&dir);
                let total_entries = entries.len();
                entries.sort_by_key(|e| std::cmp::Reverse(e.ts));
                let entries = entries
                    .into_iter()
                    .take(limit as usize)
                    .map(|e| serde_json::to_value(e).unwrap_or(serde_json::Value::Null))
                    .collect::<Vec<_>>();
                (entries, total_entries)
            })
            .unwrap_or_default();
        self.state.log_call("titer_read_error_log", serde_json::json!({ "limit": limit }), true, None);
        Ok(Json(error_log_payload(entries, total_entries)))
    }

    /// The automatic backups (seq 226): the separate `.hlx` snapshots the
    /// app writes on a timer and on sheet switch, one per project, in
    /// Titer's data folder — the crash-recovery copies, not the project
    /// files themselves. Newest first; a backup is only listed while it is
    /// within the 4-day keep (stale ones are pruned on the read). Each entry
    /// carries the project name, the file it belongs to (null for untitled
    /// and cloud projects), when the snapshot was written, when the file
    /// itself was last written (null when there is no local file), and the
    /// snapshot's size. No project data values, no file contents — an agent
    /// that finds a backup here tells the user to reopen the project in
    /// Titer, which offers the restore; there is no restore tool.
    #[tool(
        name = "titer_list_backups",
        description = "List automatic backups (one separate snapshot per project, newest first): project name, the file it belongs to, when the snapshot was written and when the file itself was last written, and the snapshot size. A backup newer than its file is the crash recovery Titer offers on reopen — tell the user to reopen the project in Titer, which offers the restore; there is no restore tool.",
        annotations(
            title = "List backups",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    pub(super) async fn list_backups(
        &self,
        Parameters(_args): Parameters<BackupListArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let Some(mcp_dir) = self.state.dir() else {
            let e = "Backups couldn't be listed — the MCP directory isn't available. Turn the server off and on again in Settings → AI Connections.".to_string();
            self.state.log_call("titer_list_backups", serde_json::json!({}), false, Some(&e));
            return Err(e);
        };
        // Backups live in <app_data>/backups, beside <app_data>/mcp — the
        // Tauri commands in main.rs write them there. state.dir() is the
        // mcp directory itself, so step up one level: listing the mcp
        // directory would always come back empty.
        let Some(dir) = mcp_dir.parent().map(|p| p.to_path_buf()) else {
            let e = "Backups couldn't be listed — the MCP directory has no parent folder. Turn the server off and on again in Settings → AI Connections.".to_string();
            self.state.log_call("titer_list_backups", serde_json::json!({}), false, Some(&e));
            return Err(e);
        };
        match crate::backup::list_backups(&dir) {
            Ok(backups) => {
                self.state.log_call("titer_list_backups", serde_json::json!({}), true, None);
                Ok(Json(serde_json::json!({ "backups": backups })))
            }
            Err(e) => {
                self.state.log_call("titer_list_backups", serde_json::json!({}), false, Some(&e));
                Err(e)
            }
        }
    }

    /// Report a missing feature or a bug to the Titer team — in the
    /// agent's own words, always saved on this machine first. It appends
    /// one JSONL entry to <app_data>/mcp/feedback.jsonl (the same 0700
    /// directory as the token) and then, only if the user has turned on
    /// feedback sharing (first-run prompt, or Settings → AI Connections),
    /// POSTs the entry to the feedback server, which files a Plane issue
    /// and answers with its URL. Sharing off → the answer says so
    /// (`sent: false, sharing: "disabled"`) and no POST is attempted.
    /// Sharing on + server down → the answer still succeeds
    /// (`received: true, sent: false, sharing: "enabled"`, with a
    /// plain-words error); the entry stays saved locally either way. The
    /// user reviews the entries in Settings → AI Connections and sends one
    /// to GitHub only by clicking "Send to GitHub" there.
    ///
    /// Context is auto-attached and minimal: app version, OS, the
    /// tool/step that failed if any, and the last few Activity lines
    /// (tool names + ok flags only). No table data values, no file
    /// paths beyond the project file name. Not read-only: every call
    /// appends the report to `<app_data>/mcp/feedback.jsonl`, and it is
    /// `open_world_hint: true`, not a local-only read: with sharing on
    /// it POSTs the report to the feedback server. It never touches a
    /// snapshot, a job, or a file the project owns — but that is not
    /// what `read_only_hint` means, so it is annotated `false`.
    #[tool(
        name = "titer_send_feedback",
        description = "Report a missing feature or a bug to the Titer team (kind: \"bug\" | \"missing-feature\" | \"other\"; summary: one short line; details: what was tried, what happened, what was expected — no table data values). The report is always saved on this machine for the user to review in Settings → AI Connections. If the user has turned on feedback sharing there, it is also POSTed over the network to the Titer team's feedback server with its context (app version and OS, the failed tool if named, the current project file name if any, and recent Activity lines reduced to tool name, time and ok flag) — no table data values and no file contents; if sharing is off, it stays on this machine and nothing leaves the machine. Returns { feedback_id, received: true, sent: true/false, ... }.",
        annotations(
            title = "Send feedback",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = true
        )
    )]
    async fn send_feedback(
        &self,
        Parameters(args): Parameters<FeedbackArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let kind = args.kind.trim();
        // Every early failure is Activity-logged (kind only, never the
        // summary/details text), like the success path below.
        let fail = |e: String| -> String {
            self.state.log_call("titer_send_feedback", serde_json::json!({ "kind": kind }), false, Some(&e));
            e
        };
        if !matches!(kind, "bug" | "missing-feature" | "other") {
            return Err(fail("kind must be one of \"bug\", \"missing-feature\", \"other\".".into()));
        }
        let summary = args.summary.trim();
        if summary.is_empty() {
            return Err(fail("summary is required — one short line saying what is missing or broken.".into()));
        }
        if summary.chars().count() > MAX_FEEDBACK_SUMMARY_CHARS {
            return Err(fail(format!(
                "summary is too long ({0} characters) — keep it to {1} characters or fewer.",
                summary.chars().count(),
                MAX_FEEDBACK_SUMMARY_CHARS
            )));
        }
        let details = args.details.trim();
        if details.is_empty() {
            return Err(fail("details is required — say what was tried, what happened, and what was expected.".into()));
        }
        if details.chars().count() > MAX_FEEDBACK_DETAILS_CHARS {
            return Err(fail(format!(
                "details is too long ({0} characters) — keep it to {1} characters or fewer.",
                details.chars().count(),
                MAX_FEEDBACK_DETAILS_CHARS
            )));
        }
        let Some(dir) = self.state.dir() else {
            return Err(fail(
                "Feedback couldn't be saved — the MCP directory isn't available. Turn the server off and on again in Settings → AI Connections."
                    .into(),
            ));
        };
        let failed_tool = args.failed_tool.as_deref().map(str::trim).filter(|t| !t.is_empty());
        let mut context = serde_json::json!({
            "app_version": env!("CARGO_PKG_VERSION"),
            "os": std::env::consts::OS,
        });
        if let Some(failed) = failed_tool {
            context["failed_tool"] = serde_json::Value::String(failed.to_string());
        }
        if let Some(file) = self.state.front_project_file_name() {
            context["project_file"] = serde_json::Value::String(file);
        }
        context["recent_activity"] = serde_json::Value::Array(recent_activity_context(&dir));
        let feedback_id = new_feedback_id();
        let entry = serde_json::json!({
            "feedback_id": feedback_id,
            "ts": now_ts(),
            "kind": kind,
            "summary": summary,
            "details": details,
            "context": context,
        });
        if let Err(e) = append_feedback_entry(&dir, &entry) {
            return Err(fail(e));
        }
        // Log kind + id only — the details are the agent's words, not a
        // summary, and may quote what it saw.
        self.state.log_call(
            "titer_send_feedback",
            serde_json::json!({ "kind": kind, "feedback_id": feedback_id }),
            true,
            None,
        );
        // Local first, always; the server copy is gated on the user's
        // sharing choice and never fails this call.
        Ok(Json(feedback_share_result(&dir, &feedback_server_url(), &entry).await))
    }


    // ── Project / document tools (L2) ────────────────────────────────────
    // Create/open are Rust-side (the shell owns windows); save/import/close
    // run in the frontend through the L0 dispatch channel (GAP-4: the TS
    // writers build the bytes) and wait for the job's outcome — these tools
    // return their result, not a job id.

    /// Open a new project window — the agent's blank page. Pass `template`
    /// to start from a built-in template instead of a blank Column table
    /// (seq 167): blank-column, blank-xy, blank-grouped, blank-nested,
    /// blank-multiple, blank-contingency, blank-survival, or a worked
    /// example — example-dose-response, example-two-group, example-survival,
    /// example-contingency. The template replaces the new window's untouched
    /// table, so the project holds one table.
    #[tool(
        name = "titer_create_project",
        description = "Open a new project window and return its project_id (the window label, for the other tools). Without template, a blank Column table. With template, start from a built-in template instead: blank-column, blank-xy, blank-grouped, blank-nested, blank-multiple, blank-contingency, blank-survival, example-dose-response, example-two-group, example-survival or example-contingency.",
        annotations(
            title = "Create project",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn create_project(
        &self,
        Parameters(args): Parameters<CreateProjectArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let log_args = serde_json::json!({ "template": args.template });
        let result: Result<serde_json::Value, String> = async {
            let app = app_handle_or_err(&self.state)?;
            let label = create_blank_window_bounded(&app).await?;
            // Issue 47: a snapshot timeout or a failed template abandons
            // the blank window just made — it stays open and hijacks
            // `last_published` otherwise.
            let outcome: Result<serde_json::Value, String> = async {
                if !self.state.await_snapshot(&label, |_| true, Duration::from_secs(10)).await {
                    return Err(format!(
                        "The new project window ({label}) did not report back within 10s, so it was closed."
                    ));
                }
                match args.template.as_deref() {
                    None => Ok(serde_json::json!({ "project_id": label.clone(), "file_path": serde_json::Value::Null, "blank": true })),
                    Some(template) => {
                        // The template applies in the new window, through the
                        // same `apply-template` job the Welcome dialog's plan
                        // drives — no second implementation.
                        let job = self.state.enqueue_job(
                            &label,
                            "apply-template",
                            serde_json::json!({ "template_id": template }),
                            serde_json::json!({}),
                        )?;
                        let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
                        if done.status == JobStatus::Done {
                            done.result
                                .ok_or_else(|| "The template applied without reporting its table.".to_string())
                        } else {
                            Err(done
                                .error
                                .unwrap_or_else(|| "Applying the template failed.".to_string()))
                        }
                    }
                }
            }
            .await;
            match outcome {
                Ok(ok) => Ok(ok),
                Err(e) => {
                    abandon_window(&self.state, &label).await;
                    Err(e)
                }
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_create_project", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_create_project", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Open a project file in a new window: a `.hlx` / `.pzt` project opens
    /// as a project (a `.pzt` opens untitled); a `.prism` / `.pzfx` file is
    /// imported as a project, as File ▸ Import Prism File does. The path
    /// must be local — never a URL — and the file must exist.
    #[tool(
        name = "titer_open_project",
        description = "Open a project file in a new window: .hlx / .pzt opens as a project (.pzt opens untitled); .prism / .pzfx / .pzf is imported as a project, as File > Import Prism File does. The path must be a local file, never a URL.",
        annotations(
            title = "Open project",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn open_project(
        &self,
        Parameters(args): Parameters<OpenProjectArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let open_args = serde_json::json!({ "path": args.path });
        let result: Result<serde_json::Value, String> = async {
            let format = project_path_format(&args.path)?;
            if !std::path::Path::new(&args.path).is_file() {
                return Err(format!("No file at “{}” — check the path and ask again.", args.path));
            }
            let app = app_handle_or_err(&self.state)?;
            match format {
                "prism" | "pzfx" | "pzf" => {
                    let (label, _) = import_prism_in_new_window(&self.state, &app, &args.path).await?;
                    Ok(serde_json::json!({ "project_id": label, "file_path": args.path, "format": format }))
                }
                _ => {
                    let (label, created) = open_bounded(&app, crate::opening_for(&args.path)).await?;
                    let path = args.path.clone();
                    // 60 s, not 15 s: a 10 MB .hlx (capsanoicids, 12 tables)
                    // takes ~17.6 s to report loaded on a fresh open, so 15 s
                    // flakes under load; matches the driver's 60 s poll window.
                    match self
                        .state
                        .await_open_outcome(&label, &path, Duration::from_secs(60))
                        .await
                    {
                        OpenOutcome::Loaded => Ok(serde_json::json!({
                            "project_id": label,
                            "file_path": args.path,
                            "format": format
                        })),
                        // The frontend's own message — the same one the GUI
                        // shows for this file — so a damaged file errors
                        // instead of opening as a silently-truncated project.
                        // Issue 47: the failed open abandons the blank
                        // window — it stays open and hijacks
                        // `last_published` otherwise. TITER-468: only a
                        // window this open created is abandoned — a failed
                        // tab open already closed its own blank tab, and
                        // the front window (with its other tabs) stays.
                        OpenOutcome::Failed(err) => {
                            if created {
                                abandon_window(&self.state, &label).await;
                            }
                            Err(format!("Couldn’t open “{}”: {}", args.path, err))
                        }
                        OpenOutcome::Timeout => {
                            if created {
                                abandon_window(&self.state, &label).await;
                            }
                            Err(format!(
                                "Project {label} did not report the opened file within 60s{} — it may still have been loading. Ask titer_list_projects for the open projects.",
                                if created { ", so its window was closed" } else { "" }
                            ))
                        }
                    }
                }
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_open_project", open_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_open_project", open_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Save a project: the frontend builds the bytes (GAP-4) and writes
    /// them. `format` is explicit — the save-nudge prompt never appears to
    /// an agent. Default: save back in the project's current format (`.hlx`,
    /// or `.prism` / `.pzfx` for a project saved in one). `path` is Save As.
    /// A writer's failure is the error (a table mixing Y formats cannot go
    /// to `.pzfx`) — never a silent save as `.hlx`. The result includes
    /// `write_report` — tables/analyses written vs not written, plus
    /// warnings — for `.prism`/`.pzfx` saves; `null` for `.hlx`.
    #[tool(
        name = "titer_save_project",
        description = "Save a project: the frontend builds the bytes and writes them. format (hlx, prism or pzfx) is explicit — the save-nudge prompt never appears to an agent; omit it to save back in the project's current format. path is Save As. A writer's failure is the error, never a silent save as .hlx. The result includes write_report — tables/analyses written vs not written, plus warnings — for .prism/.pzfx saves; null for .hlx.",
        annotations(
            title = "Save project",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn save_project(
        &self,
        Parameters(args): Parameters<SaveProjectArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let save_args = serde_json::json!({ "project_id": args.project_id, "path": args.path, "format": args.format });
        let result: Result<serde_json::Value, String> = async {
            if let Some(format) = &args.format {
                parse_save_format(format)?;
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let mut job_args = serde_json::json!({});
            if let Some(path) = &args.path {
                job_args["path"] = serde_json::Value::String(path.clone());
            }
            if let Some(format) = &args.format {
                job_args["format"] = serde_json::Value::String(format.clone());
            }
            let job = self.state.enqueue_job(&project_id, "save-project", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The save finished without reporting where it saved.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The save failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_save_project", save_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_save_project", save_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Import a Prism file (`.prism` / `.pzfx` / `.pzf`) as a new untitled project in
    /// a new window — the same as `titer_open_project` for a Prism path,
    /// kept separate so the intent is explicit. `warnings` carries the
    /// import report (what the converter skipped). `regenerable_graphs` /
    /// `graphs_not_regenerable` say whether to offer the graph-regeneration
    /// step (`titer_list_regenerable_graphs` / `titer_regenerate_graphs`).
    #[tool(
        name = "titer_import_prism",
        description = "Import a Prism file (.prism / .pzfx / .pzf) as a new untitled project in a new window — the same as titer_open_project for a Prism path, kept separate so the intent is explicit. warnings carries the import report (what the converter skipped). regenerable_graphs / graphs_not_regenerable count the graphs the regen tools can / cannot rebuild.",
        annotations(
            title = "Import Prism file",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn import_prism(
        &self,
        Parameters(args): Parameters<OpenProjectArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let import_args = serde_json::json!({ "path": args.path });
        let result: Result<serde_json::Value, String> = async {
            let format = project_path_format(&args.path)?;
            if format != "prism" && format != "pzfx" && format != "pzf" {
                return Err(format!(
                    "“{}” is a Titer project file, not a Prism file — import a .prism, .pzfx or .pzf file, or open it with titer_open_project.",
                    args.path
                ));
            }
            if !std::path::Path::new(&args.path).is_file() {
                return Err(format!("No file at “{}” — check the path and ask again.", args.path));
            }
            let app = app_handle_or_err(&self.state)?;
            let (label, report) = import_prism_in_new_window(&self.state, &app, &args.path).await?;
            Ok(serde_json::json!({
                "project_id": label,
                "file_path": args.path,
                "imported_tables": report.get("imported_tables").cloned().unwrap_or(serde_json::Value::Null),
                "warnings": report.get("warnings").cloned().unwrap_or(serde_json::Value::Null),
                "regenerable_graphs": report.get("regenerable_graphs").cloned().unwrap_or(serde_json::Value::Null),
                "graphs_not_regenerable": report.get("graphs_not_regenerable").cloned().unwrap_or(serde_json::Value::Null),
            }))
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_import_prism", import_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_import_prism", import_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Import a data file (`.csv` / `.tsv` / `.txt` / `.dat` / `.prn` / `.xlsx`) as a new
    /// table in the open project — the same parsers as File ▸ Import Data
    /// File…, minus the dialog. Always makes a new table, never appends
    /// to the active table (MCP never prompts, so the append choice can't
    /// be asked). The table is named for the file (or `name`), numbered
    /// when a table already has it. `notes` carries the importer's
    /// assumptions (header row, row titles, skipped sheets). Pass
    /// `table_type` to choose the table type outright; omit it and the
    /// importer decides — only a first column headed "X" makes an XY
    /// table; a time column stays a Column table here (seq 612 — the
    /// Import dialog reads it as X, this tool does not).
    #[tool(
        name = "titer_import_data_file",
        description = "Import a data file (.csv, .tsv, .txt, .dat, .prn or .xlsx) as a new table in the open project — the same parsers as File ▸ Import Data File…, minus the dialog. Always makes a new table, never appends to the active table (MCP never prompts, so the append choice can't be asked). The table is named for the file (or name), numbered when a table already has it. notes carries the importer's assumptions (header row, row titles, skipped sheets). Pass table_type (column, xy, grouped, nested, multiple, contingency, survival or parts-of-whole) to choose the table type outright; omit it and the importer decides — only a first column headed X makes an XY table; a time column stays a Column table here (the Import dialog reads it as X, this tool does not). Excel: sheets names the workbook sheets to import, one table each (omit for the first sheet only; extra tables come back in tables). Microplate reader files import one row per well; several grids (kinetic or multi-wavelength) import every read as its own column (plate_multi_grid false keeps the first grid), plate_subtract_grid_index adds reference-subtracted Net columns, and plate_map_path merges a plate-map file (well assignments with groups/concentrations) into an XY dose-response or Grouped table (plate_output_type, plate_subtract_blanks, plate_grid_index).",
        annotations(
            title = "Import data file",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn import_data_file(
        &self,
        Parameters(args): Parameters<ImportDataFileArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({ "project_id": args.project_id, "path": args.path, "name": args.name, "table_type": args.table_type, "sheets": args.sheets, "plate_map_path": args.plate_map_path });
        let outcome: Result<serde_json::Value, String> = async {
            data_file_format(&args.path)?;
            if let Some(name) = &args.name {
                if name.trim().is_empty() {
                    return Err("The table name must not be empty.".into());
                }
            }
            if let Some(table_type) = &args.table_type {
                if !TABLE_TYPES.contains(&table_type.as_str()) {
                    return Err(format!("No table type “{table_type}” — the types are {}.", TABLE_TYPES.join(", ")));
                }
            }
            if let Some(sheets) = &args.sheets {
                if sheets.is_empty() || sheets.iter().any(|s| s.trim().is_empty()) {
                    return Err("sheets must name at least one sheet, with no blank names.".into());
                }
            }
            if let Some(output) = &args.plate_output_type {
                if output != "xy" && output != "grouped" {
                    return Err(format!("No plate output type “{output}” — the types are xy and grouped."));
                }
            }
            if !std::path::Path::new(&args.path).is_file() {
                return Err(format!("No file at “{}” — check the path and ask again.", args.path));
            }
            if let Some(map_path) = &args.plate_map_path {
                if !std::path::Path::new(map_path).is_file() {
                    return Err(format!("No plate map file at “{map_path}” — check the path and ask again."));
                }
            }
            let (id, _snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            self.run_table_job(
                &id,
                "import-data-file",
                serde_json::json!({
                    "path": args.path, "name": args.name, "table_type": args.table_type,
                    "sheets": args.sheets, "plate_map_path": args.plate_map_path,
                    "plate_output_type": args.plate_output_type,
                    "plate_subtract_blanks": args.plate_subtract_blanks,
                    "plate_grid_index": args.plate_grid_index,
                    "plate_subtract_grid_index": args.plate_subtract_grid_index,
                    "plate_multi_grid": args.plate_multi_grid,
                }),
            )
            .await
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_import_data_file", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_import_data_file", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Import an FCS file (2.0–3.2) as a new flow sample in the open project
    /// (FlowJo module, seq 443) — the reader parses it into the event store
    /// and the frontend adds the sample node. The result is a summary only
    /// (counts, parameter names, spillover presence, normalisations,
    /// warnings) — never event arrays. Opt-in: the frontend refuses while
    /// the flow toggle is off, and this tool is not in the default read
    /// set (it lives in the `flow` allowlist group). The sample is named
    /// for the file (or `name`); omit `sample_id` to generate a unique ID.
    #[tool(
        name = "titer_import_fcs",
        description = "Import an FCS file (2.0-3.2) as a new flow sample in the open project (FlowJo module, opt-in — off by default). The reader parses it into the event store and the frontend adds the sample node. The result is a summary only (event count, parameter names, spillover presence, normalisations, warnings) — never event arrays. The sample is named for the file (or name); omit sample_id to generate a unique ID. For a multi-dataset ($NEXTDATA) file, dataset selects the 0-based dataset to import (omit for the first dataset); a later dataset imports as its own sample.",
        annotations(
            title = "Import FCS file",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn import_fcs(
        &self,
        Parameters(args): Parameters<ImportFcsArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({ "project_id": args.project_id, "path": args.path, "sample_id": args.sample_id, "name": args.name, "dataset": args.dataset });
        let outcome: Result<serde_json::Value, String> = async {
            if let Some(name) = &args.name {
                if name.trim().is_empty() {
                    return Err("The sample name must not be empty.".into());
                }
            }
            if let Some(sample_id) = &args.sample_id {
                if sample_id.trim().is_empty() {
                    return Err("The sample id must not be empty.".into());
                }
            }
            // BUG-REPORT #125: URLs are never local paths — refuse
            // outright, never fetch (same guard as `project_path_format` /
            // `data_file_format`).
            if args.path.contains("://") || args.path.starts_with("http:") || args.path.starts_with("https:") {
                return Err(format!(
                    "“{}” is not a local file path — Titer opens files on this computer, not URLs.",
                    args.path
                ));
            }
            if !std::path::Path::new(&args.path).is_file() {
                return Err(format!("No file at “{}” — check the path and ask again.", args.path));
            }
            let (id, _snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            self.run_table_job(&id, "import-fcs", serde_json::json!({ "path": args.path, "sample_id": args.sample_id, "name": args.name, "dataset": args.dataset }))
                .await
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_import_fcs", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_import_fcs", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Apply a spillover (compensation) matrix to a flow sample's stored
    /// events (FlowJo module, seq 447) — the matrix is inverted and
    /// multiplied per event in the event store; the sample node records
    /// the applied matrix. The result is a summary only (sample id,
    /// fluorochromes, source, event count) — never event arrays. Opt-in:
    /// the frontend refuses while the flow toggle is off, and this tool
    /// is not in the default read set (it lives in the `flow` allowlist
    /// group). The matrix comes from the sample's own $SPILLOVER
    /// (`source: "file"`, the default), a FlowJo-style matrix text
    /// (`source: "csv"`, `matrix_csv`), or an explicit fluorochrome
    /// list + matrix (`source: "manual"`).
    #[tool(
        name = "titer_apply_flow_compensation",
        description = "Apply a spillover (compensation) matrix to a flow sample's stored events (FlowJo module, opt-in — off by default). The matrix is inverted and multiplied per event in the event store; the sample node records the applied matrix. The result is a summary only — never event arrays. The matrix comes from the sample's own $SPILLOVER (source \"file\", the default), a FlowJo-style matrix text (source \"csv\", matrix_csv), or an explicit fluorochrome list + matrix (source \"manual\").",
        annotations(
            title = "Apply flow compensation",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn apply_flow_compensation(
        &self,
        Parameters(args): Parameters<ApplyFlowCompensationArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({ "project_id": args.project_id, "sample_id": args.sample_id, "source": args.source });
        let outcome: Result<serde_json::Value, String> = async {
            if args.sample_id.trim().is_empty() {
                return Err("The sample id must not be empty.".into());
            }
            if let Some(source) = &args.source {
                if source != "file" && source != "csv" && source != "manual" {
                    return Err("The compensation source must be \"file\", \"csv\" or \"manual\".".into());
                }
            }
            let (id, _snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            self.run_table_job(
                &id,
                "apply-flow-compensation",
                serde_json::json!({
                    "sample_id": args.sample_id,
                    "source": args.source,
                    "fluorochromes": args.fluorochromes,
                    "matrix": args.matrix,
                    "matrix_csv": args.matrix_csv,
                }),
            )
            .await
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_apply_flow_compensation", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_apply_flow_compensation", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Apply a display transform to one parameter of a loaded flow sample
    /// (FlowJo module, seq 448) — the Rust store rewrites the column in
    /// place and the frontend records the transform on the sample node.
    /// The result is the before/after stats of the parameter — never event
    /// arrays. Opt-in: the frontend refuses while the flow toggle is off,
    /// and a parameter that already carries a transform is refused (the
    /// store keeps no raw copy); this tool is not in the default read set
    /// (it lives in the `flow` allowlist group). Kinds: log, logicle (=
    /// FlowJo biexponential, Parks et al. 2006), arcsinh, hyperlog,
    /// linear; params are the GatingML numbers (T, W, M, A, base, floor),
    /// omitted for the FlowJo defaults (T=262144, M=4.5, W=0.5, A=0).
    #[tool(
        name = "titer_transform_flow_parameter",
        description = "Apply a display transform to one parameter of a loaded flow sample (FlowJo module, opt-in — off by default): log, logicle (= FlowJo biexponential, Parks et al. 2006), arcsinh, hyperlog or linear. The store rewrites the column in place and the sample node records the transform; the result is the before/after stats — never event arrays. A parameter that already carries a transform is refused. Params are the GatingML numbers (T, W, M, A, base, floor); omit for the FlowJo defaults (T=262144, M=4.5, W=0.5, A=0).",
        annotations(
            title = "Transform flow parameter",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn transform_flow_parameter(
        &self,
        Parameters(args): Parameters<TransformFlowParameterArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({ "project_id": args.project_id, "sample_id": args.sample_id, "parameter": args.parameter, "kind": args.kind, "params": args.params });
        let outcome: Result<serde_json::Value, String> = async {
            if args.sample_id.trim().is_empty() {
                return Err("The sample id must not be empty.".into());
            }
            if args.parameter.trim().is_empty() {
                return Err("The parameter must not be empty.".into());
            }
            if args.kind.trim().is_empty() {
                return Err("The transform kind must not be empty.".into());
            }
            if let Some(params) = &args.params {
                if !params.is_object() {
                    return Err("Transform params must be an object of numbers.".into());
                }
            }
            let (id, _snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            self.run_table_job(
                &id,
                "transform-flow-parameter",
                serde_json::json!({ "sample_id": args.sample_id, "parameter": args.parameter, "kind": args.kind, "params": args.params }),
            )
            .await
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_transform_flow_parameter", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_transform_flow_parameter", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Per-population statistics for one flow sample (FlowJo module, seq
    /// 449) — counts, frequencies, medians/MFIs, geo-mean, CV, robust
    /// CV/SD and percentiles per gated population, as an ordinary Column
    /// table node. The result is the new table's id plus per-population
    /// counts — never event arrays. Opt-in: the frontend refuses while
    /// the flow toggle is off, and this tool is not in the default read
    /// set (it lives in the `flow` allowlist group). With no
    /// `populations`, the sample's own gating tree is used (or the root
    /// alone when it has none).
    #[tool(
        name = "titer_flow_population_stats",
        description = "Per-population statistics for one flow sample (FlowJo module, opt-in — off by default): counts, frequencies, medians/MFIs, geo-mean, CV, robust CV/SD and percentiles per gated population, as an ordinary table node. The result is the new table's id plus per-population counts — never event arrays. With no populations, the sample's own gating tree is used (or the root alone when it has none).",
        annotations(
            title = "Flow population statistics",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn flow_population_stats(
        &self,
        Parameters(args): Parameters<PopulationStatsArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({ "project_id": args.project_id, "sample_id": args.sample_id, "populations": args.populations, "name": args.name });
        let outcome: Result<serde_json::Value, String> = async {
            if args.sample_id.trim().is_empty() {
                return Err("The sample id must not be empty.".into());
            }
            if let Some(name) = &args.name {
                if name.trim().is_empty() {
                    return Err("The stats table name must not be empty.".into());
                }
            }
            let (id, _snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            self.run_table_job(
                &id,
                "flow-population-stats",
                serde_json::json!({ "sample_id": args.sample_id, "populations": args.populations, "name": args.name }),
            )
            .await
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_flow_population_stats", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_flow_population_stats", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Create one gate (population) on a flow sample's gating tree
    /// (FlowJo module, seq 450) — rect / polygon / ellipse / quadrant /
    /// range / boolean gates, in the sample's hierarchy. The result is
    /// the population id plus the tree size — never event arrays. Opt-in:
    /// the frontend refuses while the flow toggle is off, and this tool
    /// is not in the default read set (it lives in the `flow` allowlist
    /// group).
    #[tool(
        name = "titer_create_flow_gate",
        description = "Create one gate (population) on a flow sample's gating tree (FlowJo module, opt-in — off by default): rect, polygon, ellipse, quadrant, range or boolean gate, under a parent population. The result is the population id plus the tree size — never event arrays.",
        annotations(
            title = "Create flow gate",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn create_flow_gate(
        &self,
        Parameters(args): Parameters<CreateFlowGateArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({ "project_id": args.project_id, "sample_id": args.sample_id, "population": args.population });
        let outcome: Result<serde_json::Value, String> = async {
            if args.sample_id.trim().is_empty() {
                return Err("The sample id must not be empty.".into());
            }
            if !args.population.is_object() {
                return Err("The population must be an object { id, name, parent_id, predicate }.".into());
            }
            let (id, _snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            self.run_table_job(
                &id,
                "create-flow-gate",
                serde_json::json!({ "sample_id": args.sample_id, "population": args.population }),
            )
            .await
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_create_flow_gate", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_create_flow_gate", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// List a flow sample's gating tree (FlowJo module, seq 450) — every
    /// population with its parent and predicate, in tree order. Opt-in:
    /// the frontend refuses while the flow toggle is off, and this tool
    /// is not in the default read set (it lives in the `flow` allowlist
    /// group).
    #[tool(
        name = "titer_list_flow_gates",
        description = "List a flow sample's gating tree (FlowJo module, opt-in — off by default): every population with its parent and predicate, in tree order — never event arrays.",
        annotations(
            title = "List flow gates",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn list_flow_gates(
        &self,
        Parameters(args): Parameters<ListFlowGatesArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({ "project_id": args.project_id, "sample_id": args.sample_id });
        let outcome: Result<serde_json::Value, String> = async {
            if args.sample_id.trim().is_empty() {
                return Err("The sample id must not be empty.".into());
            }
            let (id, _snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            self.run_table_job(&id, "list-flow-gates", serde_json::json!({ "sample_id": args.sample_id })).await
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_list_flow_gates", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_list_flow_gates", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Apply a flow sample's gating tree (FlowJo module, seq 450) —
    /// evaluate every population over the event store and return
    /// per-population counts and frequencies. Opt-in: the frontend
    /// refuses while the flow toggle is off, and this tool is not in the
    /// default read set (it lives in the `flow` allowlist group).
    #[tool(
        name = "titer_apply_flow_gates",
        description = "Apply a flow sample's gating tree (FlowJo module, opt-in — off by default): evaluate every population over the event store's readable columns and return per-population counts and frequencies — never event arrays.",
        annotations(
            title = "Apply flow gates",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn apply_flow_gates(
        &self,
        Parameters(args): Parameters<ApplyFlowGatesArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({ "project_id": args.project_id, "sample_id": args.sample_id });
        let outcome: Result<serde_json::Value, String> = async {
            if args.sample_id.trim().is_empty() {
                return Err("The sample id must not be empty.".into());
            }
            let (id, _snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            self.run_table_job(&id, "apply-flow-gates", serde_json::json!({ "sample_id": args.sample_id })).await
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_apply_flow_gates", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_apply_flow_gates", log_args, false, Some(&e));
                Err(e)
            }
        }
    }
    /// Export flow samples as a FlowJo v10 `.wsp` workspace (FlowJo
    /// module, F3-wsp) — one group, the gating tree of every exported
    /// sample (all predicate kinds), compensation + transforms
    /// references, and per-population statistics when computable. The
    /// result is the written path plus per-sample stats flags and
    /// warnings (skipped statistics, omitted transforms) — never event
    /// arrays, never the XML. `path` omitted = beside the project file,
    /// else <Documents>/Titer Exports. Opt-in: the frontend refuses
    /// while the flow toggle is off, and this tool is not in the default
    /// read set (it lives in the `flow` allowlist group).
    #[tool(
        name = "titer_export_flow_workspace",
        description = "Export flow samples as a FlowJo v10 .wsp workspace (FlowJo module, opt-in — off by default): one group (\"All Samples\" unless group_name says otherwise), the gating tree of every exported sample (range, rect, polygon, ellipse, quadrant and boolean gates), compensation + transforms, and per-population statistics when computable. Samples with geometry gates or unloaded events export without statistics and say so in warnings instead of failing. sample_ids omitted = every flow sample in the project. path omitted = beside the project file, else <Documents>/Titer Exports. Returns the written path, per-sample stats flags, and warnings — never event arrays or the XML.",
        annotations(
            title = "Export FlowJo workspace",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn export_flow_workspace(
        &self,
        Parameters(args): Parameters<ExportFlowWorkspaceArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "sample_ids": args.sample_ids, "path": args.path, "group_name": args.group_name });
        let result: Result<serde_json::Value, String> = async {
            if let Some(p) = &args.path {
                if p.trim().is_empty() {
                    return Err("The export path must not be empty.".into());
                }
            }
            if let Some(ids) = &args.sample_ids {
                if ids.iter().any(|id| id.trim().is_empty()) {
                    return Err("The sample ids must not be empty.".into());
                }
            }
            if let Some(name) = &args.group_name {
                if name.trim().is_empty() {
                    return Err("The workspace group name must not be empty.".into());
                }
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let path = match &args.path {
                Some(p) if !p.trim().is_empty() => ensure_export_extension(p, "wsp"),
                _ => self
                    .default_export_path(&project_id, "", "flow-workspace", "wsp")?
                    .to_string_lossy()
                    .into_owned(),
            };
            let job_args = serde_json::json!({ "sample_ids": args.sample_ids, "path": path, "group_name": args.group_name });
            self.run_export_job(&project_id, "export-flow-workspace", job_args).await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_export_flow_workspace", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_export_flow_workspace", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Export one gated population (or the whole sample) of a flow
    /// sample as a new FCS 3.1 file (FlowJo module, seq 635) — the v1
    /// scope's Export row. The Rust writer writes the store's BASE
    /// columns for the population's events (compensated when a matrix
    /// is applied, else raw — never display-transformed values), with
    /// the source spillover preserved as $SPILLOVER. The result is the
    /// written path plus the gated / total event counts — never event
    /// arrays. `population_id` omitted = the whole sample; `path`
    /// omitted = beside the project file, else <Documents>/Titer
    /// Exports. Opt-in: the frontend refuses while the flow toggle is
    /// off, and this tool is not in the default read set (it lives in
    /// the `flow` allowlist group).
    #[tool(
        name = "titer_export_flow_fcs",
        description = "Export one gated population (or the whole sample) of a flow sample as a new FCS 3.1 file (FlowJo module, opt-in — off by default): the Rust writer writes the event store's base columns for the population's events — compensated when a spillover matrix is applied, else raw, never display-transformed values — with the source spillover preserved as $SPILLOVER. population_id omitted = the whole sample. path omitted = beside the project file, else <Documents>/Titer Exports. Returns the written path, the gated and total event counts, and the spillover flag — never event arrays.",
        annotations(
            title = "Export flow sample as FCS",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn export_flow_fcs(
        &self,
        Parameters(args): Parameters<ExportFlowFcsArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "sample_id": args.sample_id, "population_id": args.population_id, "path": args.path });
        let result: Result<serde_json::Value, String> = async {
            if args.sample_id.trim().is_empty() {
                return Err("The sample id must not be empty.".into());
            }
            if let Some(p) = &args.population_id {
                if p.trim().is_empty() {
                    return Err("The population id must not be empty.".into());
                }
            }
            if let Some(p) = &args.path {
                if p.trim().is_empty() {
                    return Err("The export path must not be empty.".into());
                }
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let path = match &args.path {
                Some(p) if !p.trim().is_empty() => ensure_export_extension(p, "fcs"),
                _ => self
                    .default_export_path(&project_id, &args.sample_id, "flow-export", "fcs")?
                    .to_string_lossy()
                    .into_owned(),
            };
            let job_args = serde_json::json!({ "sample_id": args.sample_id, "population_id": args.population_id, "path": path });
            self.run_export_job(&project_id, "export-flow-fcs", job_args).await
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_export_flow_fcs", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_export_flow_fcs", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Merge another project file into this project (File ▸ Merge, seq
    /// 180): a `.hlx` / `.pzt` file appends its sheets — each renamed with
    /// an asterisk in front, Prism-style; a `.prism` / `.pzfx` file is
    /// converted first, then merged. Links inside the merged sheets are
    /// remapped to the new copies; links to sheets missing from the file
    /// are dropped and named in `dropped`. The current project's sheets
    /// are untouched, and the merge is one undo step. The path must be
    /// local — never a URL — and the file must exist.
    #[tool(
        name = "titer_merge_project",
        description = "Merge another project file into this project (File > Merge): .hlx / .pzt appends its sheets, each renamed with an asterisk in front (Prism-style); .prism / .pzfx / .pzf is converted first, then merged. Links inside the merged sheets are remapped to the new copies; links to sheets missing from the file are dropped and named in dropped. The current project's sheets are untouched; one undo step. The path must be a local file, never a URL.",
        annotations(
            title = "Merge project",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn merge_project(
        &self,
        Parameters(args): Parameters<MergeProjectArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let merge_args = serde_json::json!({ "project_id": args.project_id, "path": args.path });
        let result: Result<serde_json::Value, String> = async {
            project_path_format(&args.path)?;
            if !std::path::Path::new(&args.path).is_file() {
                return Err(format!("No file at “{}” — check the path and ask again.", args.path));
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let job = self.state.enqueue_job(
                &project_id,
                "merge-project",
                serde_json::json!({ "path": args.path }),
                serde_json::json!({}),
            )?;
            // 60 s, not 30 s: a large `.prism` converts before it merges,
            // like the open path's 60 s window.
            let done = self.state.await_job(&job.job_id, Duration::from_secs(60)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The merge finished without reporting what it merged.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The merge failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_merge_project", merge_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_merge_project", merge_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Close a project window. `save` omitted refuses a window with dirty tabs.
    /// `save: "save"` saves the active tab and requires other tabs to be saved.
    /// `save: "discard"` drops unsaved edits in all tabs.
    /// Never prompts. Closes the window; the snapshot is dropped.
    #[tool(
        name = "titer_close_project",
        description = "Close a project window. Omitting save refuses a window with dirty tabs ({ needs_confirm: true, warning: \"unsaved changes\" }). Pass save \"discard\" to drop edits in every tab, or \"save\" to save the active tab after saving the other tabs. Never prompts.",
        annotations(
            title = "Close project",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn close_project(
        &self,
        Parameters(args): Parameters<CloseProjectArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let close_args = serde_json::json!({ "project_id": args.project_id, "save": args.save });
        let result: Result<serde_json::Value, String> = async {
            if let Some(save) = &args.save {
                if save != "save" && save != "discard" {
                    return Err(format!(
                        "Unknown save choice “{save}” — use \"save\" or \"discard\", or omit it to be asked."
                    ));
                }
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let mut job_args = serde_json::json!({});
            if let Some(save) = &args.save {
                job_args["save"] = serde_json::Value::String(save.clone());
            }
            let job = self.state.enqueue_job(&project_id, "close-project", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status != JobStatus::Done {
                return Err(done.error.unwrap_or_else(|| "Closing the project failed.".to_string()));
            }
            let report = done.result.ok_or_else(|| "The close finished without reporting.".to_string())?;
            // The job's answer is the tool's answer when it asks first
            // (a dirty project with no `save`); otherwise the window
            // closes now — the job armed the close bypass.
            if report.get("needs_confirm").and_then(|v| v.as_bool()).unwrap_or(false) {
                return Ok(report);
            }
            self.state.close_window(&project_id).await?;
            Ok(serde_json::json!({ "project_id": project_id, "closed": true }))
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_close_project", close_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_close_project", close_args, false, Some(&e));
                Err(e)
            }
        }
    }


    // ── Cloud tools (L9, v1.6.0) ───────────────────────────────────────
    // Thin wrappers over the existing Rust cloud commands (main.rs +
    // cloud.rs / cloud_box.rs). All nine touch the network by design
    // (`open_world_hint: true`) and say so. All nine return a plain error
    // when no account of that provider is connected — they never start a
    // connection themselves (GAP-5: OAuth stays human-only, BYO
    // credentials are never tool arguments, no disconnect tool). Only
    // `titer_cloud_download`'s open step uses the L0 dispatch (the
    // headless import-prism job for Prism remotes); the rest are
    // Rust-side. The remote version a project saw lives in `McpState`
    // (`remote_handles`), set by the download / upload-new and advanced
    // by a successful upload — that is what makes an upload conditional.

    /// The cloud accounts connected to Titer (Box only, today) and whether
    /// Box credentials are saved. No tokens in the output, ever.
    #[tool(
        name = "titer_cloud_status",
        description = "List the cloud accounts connected to Titer (Box only, today) and whether Box credentials are saved. No tokens are ever returned. When no account is connected, connect Box in Titer > Settings > Connected Storage first — these tools never start a sign-in themselves.",
        annotations(
            title = "Cloud status",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = true
        )
    )]
    async fn cloud_status(&self) -> Result<Json<serde_json::Value>, String> {
        let result: Result<serde_json::Value, String> = async {
            let app = app_handle_or_err(&self.state)?;
            let status = crate::cloud_status(app).await;
            let accounts: Vec<serde_json::Value> = status
                .accounts
                .iter()
                .map(|a| {
                    serde_json::json!({
                        "provider": a.provider,
                        "account_id": a.id,
                        "login": a.login,
                        "name": a.name,
                    })
                })
                .collect();
            Ok(serde_json::json!({ "accounts": accounts, "box_has_credentials": status.box_has_credentials }))
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_cloud_status", serde_json::json!({}), true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_cloud_status", serde_json::json!({}), false, Some(&e));
                Err(e)
            }
        }
    }

    /// List the files and folders in a cloud folder (the remote picker).
    #[tool(
        name = "titer_cloud_list",
        description = "List the files and folders in a cloud folder (Box only, today) — the remote picker. folder_id is a folder id from a previous list; omit it for the root (\"0\").",
        annotations(
            title = "List cloud folder",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = true
        )
    )]
    async fn cloud_list(&self, Parameters(args): Parameters<CloudListArgs>) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({
            "provider": args.provider,
            "account_id": args.account_id,
            "folder_id": args.folder_id,
        });
        let result: Result<serde_json::Value, String> = async {
            validate_cloud_provider(&args.provider)?;
            let app = app_handle_or_err(&self.state)?;
            require_cloud_account(&app, &args.provider, &args.account_id)?;
            let entries = crate::cloud_list(
                app.clone(),
                mock_provider(&app),
                args.provider.clone(),
                args.account_id.clone(),
                cloud_folder_id(&args.folder_id),
            )
            .await
            .map_err(|e| cloud_error_message(&e))?;
            Ok(serde_json::json!({
                "entries": entries
                    .iter()
                    .map(|e| serde_json::json!({
                        "id": e.id,
                        "name": e.name,
                        "path": e.path,
                        "kind": e.kind,
                    }))
                    .collect::<Vec<_>>(),
            }))
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_cloud_list", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_cloud_list", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Download a cloud file and open it in a new project window — the
    /// same as opening it from the cloud in the UI. `.hlx` / `.prism` /
    /// `.pzfx` remotes keep their format on save.
    #[tool(
        name = "titer_cloud_download",
        description = "Download a cloud file (Box only, today) and open it in a new project window, the same as opening it from the cloud in the UI: .hlx / .prism / .pzfx remotes keep their format on save. Only project files open (.hlx, .pzt, .prism, .pzfx).",
        annotations(
            title = "Download from cloud",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = true
        )
    )]
    async fn cloud_download(
        &self,
        Parameters(args): Parameters<CloudFileArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({
            "provider": args.provider,
            "account_id": args.account_id,
            "file_id": args.file_id,
        });
        let result: Result<serde_json::Value, String> = async {
            validate_cloud_provider(&args.provider)?;
            let app = app_handle_or_err(&self.state)?;
            require_cloud_account(&app, &args.provider, &args.account_id)?;
            // Metadata first: the name (hence the format) and the display
            // path — a non-project file is refused before any bytes move.
            let entry = crate::cloud_metadata(
                app.clone(),
                mock_provider(&app),
                args.provider.clone(),
                args.account_id.clone(),
                args.file_id.clone(),
            )
            .await
            .map_err(|e| cloud_error_message(&e))?;
            let format = cloud_project_format(&entry.name)?;
            let downloaded = crate::cloud_download(
                app.clone(),
                mock_provider(&app),
                args.provider.clone(),
                args.account_id.clone(),
                args.file_id.clone(),
            )
            .await
            .map_err(|e| cloud_error_message(&e))?;
            let cache = crate::cloud::cache_path(&app, &args.provider, &args.file_id, &downloaded.name)
                .ok_or_else(|| "Couldn't find the app-data folder for the cloud cache.".to_string())?;
            let cache_path = cache.to_string_lossy().into_owned();
            // The open step (L0 dispatch only for Prism remotes): a `.hlx`
            // opens from its cache path like any local file (L2 pattern);
            // a `.prism` / `.pzfx` / `.pzf` goes through the headless import-prism
            // job — the UI's local-import path pops a modal alert, so it
            // must not be used here.
            let label = match format {
                "prism" | "pzfx" | "pzf" => {
                    let (label, _) = import_prism_in_new_window(&self.state, &app, &cache_path).await?;
                    label
                }
                _ => {
                    let (label, created) = open_bounded(&app, crate::opening_for(&cache_path)).await?;
                    let path = cache_path.clone();
                    // 60 s, not 15 s: same as titer_open_project — a large
                    // .hlx can take ~17.6 s to report loaded, so 15 s flakes
                    // under load; matches the driver's 60 s poll window.
                    match self
                        .state
                        .await_open_outcome(&label, &path, Duration::from_secs(60))
                        .await
                    {
                        OpenOutcome::Loaded => label,
                        // Issue 47: the failed open abandons the blank
                        // window — it stays open and hijacks
                        // `last_published` otherwise. TITER-468: only a
                        // window this open created is abandoned — a failed
                        // tab open already closed its own blank tab.
                        OpenOutcome::Failed(err) => {
                            if created {
                                abandon_window(&self.state, &label).await;
                            }
                            return Err(format!("Couldn’t open “{cache_path}”: {err}"));
                        }
                        OpenOutcome::Timeout => {
                            if created {
                                abandon_window(&self.state, &label).await;
                            }
                            return Err(format!(
                                "Project {label} did not report the opened file within 60s{} — it may still have been loading. Ask titer_list_projects for the open projects.",
                                if created { ", so its window was closed" } else { "" }
                            ));
                        }
                    }
                }
            };
            // The version this window saw: the next upload is conditional
            // on it (see `titer_cloud_upload`).
            self.state.set_remote_handle(
                &label,
                RemoteHandle {
                    provider: args.provider.clone(),
                    account_id: args.account_id.clone(),
                    file_id: args.file_id.clone(),
                    name: downloaded.name.clone(),
                    version: downloaded.version.clone(),
                },
            );
            Ok(serde_json::json!({ "project_id": label, "file_path": cache_path, "format": format }))
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_cloud_download", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_cloud_download", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Upload a project to its existing remote file, conditional on the
    /// version seen when it was downloaded. A version mismatch is an
    /// error naming the conflict, never a silent overwrite. Refuses a
    /// dirty (unsaved) project — save first.
    #[tool(
        name = "titer_cloud_upload",
        description = "Upload a project's current on-disk bytes to its existing remote file (Box only, today), conditional on the version seen when it was downloaded — a version mismatch is an error naming the conflict, never a silent overwrite. Refuses a dirty (unsaved) project: save it with titer_save_project first. The project must have been opened from that remote file with titer_cloud_download (or uploaded as new with titer_cloud_upload_new).",
        annotations(
            title = "Upload to cloud",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = false,
            open_world_hint = true
        )
    )]
    async fn cloud_upload(
        &self,
        Parameters(args): Parameters<CloudUploadArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({
            "provider": args.provider,
            "account_id": args.account_id,
            "file_id": args.file_id,
            "project_id": args.project_id,
        });
        let result: Result<serde_json::Value, String> = async {
            validate_cloud_provider(&args.provider)?;
            let app = app_handle_or_err(&self.state)?;
            require_cloud_account(&app, &args.provider, &args.account_id)?;
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            // The settle wait: the snapshot lags edits by the 500 ms
            // publish debounce (see `await_settled_snapshot`).
            let snapshot = self.state.await_settled_snapshot(&project_id).await.ok_or_else(|| {
                format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
            })?;
            if snapshot.get("isDirty").and_then(|v| v.as_bool()).unwrap_or(false) {
                return Err(
                    "This project has unsaved changes — save it with titer_save_project first, then upload."
                        .into(),
                );
            }
            let record = self
                .state
                .remote_handle_for(&project_id)
                .filter(|r| {
                    r.provider == args.provider && r.account_id == args.account_id && r.file_id == args.file_id
                })
                .ok_or_else(|| {
                    format!(
                        "Project {project_id} wasn't opened from that remote file — download it with titer_cloud_download first, then upload (or upload it as a new file with titer_cloud_upload_new)."
                    )
                })?;
            let expected = record.version.clone().ok_or_else(|| {
                "The provider didn't report a version for this file — upload it as a new file with titer_cloud_upload_new instead."
                    .to_string()
            })?;
            let bytes = upload_project_bytes(&app, &snapshot, &record)?;
            let base64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
            let saved = crate::cloud_upload(
                app.clone(),
                mock_provider(&app),
                args.provider.clone(),
                args.account_id.clone(),
                args.file_id.clone(),
                record.name.clone(),
                base64,
                Some(expected),
                // Conditional upload, never a silent overwrite: a version
                // mismatch is an error (see the tool description). The
                // `force` parameter was added to cloud_upload by the
                // cloud-box fix (a999dbfd) without updating this call site.
                false,
            )
            .await
            .map_err(|e| cloud_error_message(&e))?;
            self.state.update_remote_version(&project_id, saved.version.clone());
            Ok(serde_json::json!({ "provider": args.provider, "file_id": args.file_id, "version": saved.version }))
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_cloud_upload", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_cloud_upload", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Upload a project as a new remote file. The project must be saved on
    /// disk first (its on-disk bytes are uploaded). Afterwards the project
    /// is tied to the new remote file, so `titer_cloud_upload` can update
    /// it.
    #[tool(
        name = "titer_cloud_upload_new",
        description = "Upload a project as a new remote file (Box only, today). The project must be saved on disk first — its on-disk bytes are uploaded, and a dirty (unsaved) project is refused: save it with titer_save_project first. Afterwards the project is tied to the new remote file, so titer_cloud_upload can update it.",
        annotations(
            title = "Upload new to cloud",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = true
        )
    )]
    async fn cloud_upload_new(
        &self,
        Parameters(args): Parameters<CloudUploadNewArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({
            "provider": args.provider,
            "account_id": args.account_id,
            "folder_id": args.folder_id,
            "project_id": args.project_id,
            "name": args.name,
        });
        let result: Result<serde_json::Value, String> = async {
            validate_cloud_provider(&args.provider)?;
            let app = app_handle_or_err(&self.state)?;
            require_cloud_account(&app, &args.provider, &args.account_id)?;
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let snapshot = self.state.await_settled_snapshot(&project_id).await.ok_or_else(|| {
                format!("No open project with id “{project_id}”. Ask titer_list_projects for the open projects.")
            })?;
            if snapshot.get("isDirty").and_then(|v| v.as_bool()).unwrap_or(false) {
                return Err(
                    "This project has unsaved changes — save it with titer_save_project first, then upload.".into()
                );
            }
            let path = snapshot
                .get("filePath")
                .and_then(|v| v.as_str())
                .ok_or_else(|| {
                    "This project has no file on disk yet — save it with titer_save_project first, then upload."
                        .to_string()
                })?
                .to_string();
            let bytes = std::fs::read(&path).map_err(|e| {
                format!("Couldn't read the project's file at “{path}” ({e}) — save it first, then upload.")
            })?;
            let name = match &args.name {
                Some(name) if !name.is_empty() => name.clone(),
                _ => std::path::Path::new(&path)
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("Project.hlx")
                    .to_string(),
            };
            let base64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
            let entry = crate::cloud_upload_new(
                mock_provider(&app),
                app.clone(),
                args.provider.clone(),
                args.account_id.clone(),
                cloud_folder_id(&args.folder_id),
                name,
                base64,
            )
            .await
            .map_err(|e| cloud_error_message(&e))?;
            // The UI's "save a copy" choice ties the window to the new
            // file; this does the same, so a later upload can update it.
            self.state.set_remote_handle(
                &project_id,
                RemoteHandle {
                    provider: args.provider.clone(),
                    account_id: args.account_id.clone(),
                    file_id: entry.id.clone(),
                    name: entry.name.clone(),
                    version: entry.version.clone(),
                },
            );
            Ok(serde_json::json!({
                "provider": args.provider,
                "file_id": entry.id,
                "name": entry.name,
                "path": entry.path,
            }))
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_cloud_upload_new", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_cloud_upload_new", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Create a folder in a cloud account.
    #[tool(
        name = "titer_cloud_create_folder",
        description = "Create a folder in a cloud account (Box only, today). folder_id is the parent folder; omit it for the root (\"0\").",
        annotations(
            title = "Create cloud folder",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = true
        )
    )]
    async fn cloud_create_folder(
        &self,
        Parameters(args): Parameters<CloudCreateFolderArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({
            "provider": args.provider,
            "account_id": args.account_id,
            "folder_id": args.folder_id,
            "name": args.name,
        });
        let result: Result<serde_json::Value, String> = async {
            if args.name.trim().is_empty() {
                return Err("Enter a name for the new folder — it can't be empty.".to_string());
            }
            validate_cloud_provider(&args.provider)?;
            let app = app_handle_or_err(&self.state)?;
            require_cloud_account(&app, &args.provider, &args.account_id)?;
            let entry = crate::cloud_create_folder(
                app.clone(),
                mock_provider(&app),
                args.provider.clone(),
                args.account_id.clone(),
                cloud_folder_id(&args.folder_id),
                args.name.clone(),
            )
            .await
            .map_err(|e| cloud_error_message(&e))?;
            Ok(serde_json::json!({
                "provider": args.provider,
                "file_id": entry.id,
                "name": entry.name,
                "path": entry.path,
            }))
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_cloud_create_folder", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_cloud_create_folder", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Move a cloud file or folder into another folder.
    #[tool(
        name = "titer_cloud_move",
        description = "Move a cloud file or folder into another folder (Box only, today). folder_id is the destination folder; omit it for the root (\"0\").",
        annotations(
            title = "Move in cloud",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = true
        )
    )]
    async fn cloud_move(&self, Parameters(args): Parameters<CloudMoveArgs>) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({
            "provider": args.provider,
            "account_id": args.account_id,
            "file_id": args.file_id,
            "folder_id": args.folder_id,
        });
        let result: Result<serde_json::Value, String> = async {
            validate_cloud_provider(&args.provider)?;
            let app = app_handle_or_err(&self.state)?;
            require_cloud_account(&app, &args.provider, &args.account_id)?;
            // The move command needs to know whether it moves a file or a
            // folder; the tool takes no such arg, so read it first.
            let entry = crate::cloud_metadata(
                app.clone(),
                mock_provider(&app),
                args.provider.clone(),
                args.account_id.clone(),
                args.file_id.clone(),
            )
            .await
            .map_err(|e| cloud_error_message(&e))?;
            let moved = crate::cloud_move(
                app.clone(),
                mock_provider(&app),
                args.provider.clone(),
                args.account_id.clone(),
                args.file_id.clone(),
                cloud_folder_id(&args.folder_id),
                entry.kind == "folder",
            )
            .await
            .map_err(|e| cloud_error_message(&e))?;
            Ok(serde_json::json!({ "provider": args.provider, "file_id": moved.id, "path": moved.path }))
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_cloud_move", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_cloud_move", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Read a cloud file's metadata: name, path, version, modified time.
    #[tool(
        name = "titer_cloud_metadata",
        description = "Read a cloud file's metadata (Box only, today): name, path, version, modified time.",
        annotations(
            title = "Cloud metadata",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = true
        )
    )]
    async fn cloud_metadata(
        &self,
        Parameters(args): Parameters<CloudFileArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({
            "provider": args.provider,
            "account_id": args.account_id,
            "file_id": args.file_id,
        });
        let result: Result<serde_json::Value, String> = async {
            validate_cloud_provider(&args.provider)?;
            let app = app_handle_or_err(&self.state)?;
            require_cloud_account(&app, &args.provider, &args.account_id)?;
            let entry = crate::cloud_metadata(
                app.clone(),
                mock_provider(&app),
                args.provider.clone(),
                args.account_id.clone(),
                args.file_id.clone(),
            )
            .await
            .map_err(|e| cloud_error_message(&e))?;
            Ok(serde_json::json!({
                "provider": args.provider,
                "file_id": entry.id,
                "name": entry.name,
                "path": entry.path,
                "version": entry.version,
                "modified": entry.modified_at,
            }))
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_cloud_metadata", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_cloud_metadata", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// List a cloud file's revisions (versions).
    #[tool(
        name = "titer_cloud_revisions",
        description = "List a cloud file's revisions (Box only, today): each version with its modified time.",
        annotations(
            title = "Cloud revisions",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = true
        )
    )]
    async fn cloud_revisions(
        &self,
        Parameters(args): Parameters<CloudFileArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({
            "provider": args.provider,
            "account_id": args.account_id,
            "file_id": args.file_id,
        });
        let result: Result<serde_json::Value, String> = async {
            validate_cloud_provider(&args.provider)?;
            let app = app_handle_or_err(&self.state)?;
            require_cloud_account(&app, &args.provider, &args.account_id)?;
            let revisions = crate::cloud_revisions(
                app.clone(),
                mock_provider(&app),
                args.provider.clone(),
                args.account_id.clone(),
                args.file_id.clone(),
            )
            .await
            .map_err(|e| cloud_error_message(&e))?;
            Ok(serde_json::json!({
                "revisions": revisions
                    .iter()
                    .map(|r| serde_json::json!({ "version": r.version, "modified": r.modified_at }))
                    .collect::<Vec<_>>(),
            }))
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_cloud_revisions", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_cloud_revisions", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

}
